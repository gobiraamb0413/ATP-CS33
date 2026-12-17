import { z } from "zod";
import type { ServerConfig } from "../config/env";
import { redactSecrets } from "../config/env";
import { AppError } from "../utils/errors";
import { logEvent } from "../utils/logger";

export interface ChatMessageInput {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmJsonCallOptions {
  messages: ChatMessageInput[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface LlmCompletionResult<T> {
  data: T;
  providerMode: "openrouter" | "openai_compatible";
  modelUsed: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  attempts: number;
}

export interface LlmProviderClient {
  readonly isConfigured: boolean;
  readonly providerType: "openrouter" | "openai_compatible" | "unconfigured";
  readonly model: string;
  readonly fallbackMode: "deterministic" | "strict";
  completeJson<T>(schema: z.ZodType<T>, options: LlmJsonCallOptions): Promise<LlmCompletionResult<T>>;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function extractJsonFromLlmText(rawText: string): unknown {
  const trimmed = rawText.trim();
  // Strip optional ```json ... ``` markdown fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Attempt extracting outermost JSON object
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      return JSON.parse(sliced);
    }
    throw new Error("Model output did not contain valid JSON.");
  }
}

export type FetchLike = typeof fetch;

export function createOpenRouterCompatibleClient(
  config: ServerConfig,
  fetchImpl: FetchLike = fetch
): LlmProviderClient {
  const { llm } = config;

  return {
    isConfigured: llm.isConfigured,
    providerType: llm.providerType,
    model: llm.model,
    fallbackMode: llm.fallbackMode,

    async completeJson<T>(
      schema: z.ZodType<T>,
      options: LlmJsonCallOptions
    ): Promise<LlmCompletionResult<T>> {
      if (!llm.isConfigured || llm.providerType === "unconfigured") {
        throw new AppError(
          "LLM_NOT_CONFIGURED",
          "No LLM provider API key is configured on the server (set OPENROUTER_API_KEY in .env).",
          503
        );
      }

      const endpoint = `${llm.baseUrl}/chat/completions`;
      const maxAttempts = Math.max(1, llm.maxRetries + 1);
      let lastError: AppError | null = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (options.signal?.aborted) {
          throw new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409);
        }

        const timeoutController = new AbortController();
        const timeoutTimer = setTimeout(() => timeoutController.abort(), llm.timeoutMs);

        const onParentAbort = () => timeoutController.abort();
        options.signal?.addEventListener("abort", onParentAbort, { once: true });

        try {
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (llm.apiKey) {
            headers["Authorization"] = `Bearer ${llm.apiKey}`;
          }
          if (llm.providerType === "openrouter") {
            headers["HTTP-Referer"] = llm.siteUrl;
            headers["X-Title"] = llm.appName;
          }

          const body = JSON.stringify({
            model: llm.model,
            temperature: options.temperature ?? 0.2,
            max_tokens: options.maxTokens ?? 1800,
            response_format: { type: "json_object" },
            messages: options.messages,
          });

          const response = await fetchImpl(endpoint, {
            method: "POST",
            headers,
            body,
            signal: timeoutController.signal,
          });

          if (!response.ok) {
            const rawErrText = await response.text().catch(() => "");
            const safeErr = redactSecrets(rawErrText.slice(0, 300), llm.apiKey);

            if (response.status === 401 || response.status === 403) {
              throw new AppError(
                "LLM_AUTH_ERROR",
                `Model provider rejected credentials (HTTP ${response.status}). Check OPENROUTER_API_KEY.`,
                502
              );
            }

            if (response.status === 429) {
              const retryAfterSec = Number(response.headers.get("retry-after") || "0");
              lastError = new AppError(
                "LLM_RATE_LIMITED",
                `Model provider rate limit reached (HTTP 429). ${safeErr}`,
                502
              );
              if (attempt < maxAttempts) {
                const waitMs = retryAfterSec > 0 ? Math.min(retryAfterSec * 1000, 5000) : 400 * attempt;
                await sleep(waitMs, options.signal);
                continue;
              }
              throw lastError;
            }

            if (response.status >= 500) {
              lastError = new AppError(
                "LLM_UPSTREAM_ERROR",
                `Model provider returned HTTP ${response.status}: ${safeErr}`,
                502
              );
              if (attempt < maxAttempts) {
                await sleep(350 * attempt, options.signal);
                continue;
              }
              throw lastError;
            }

            throw new AppError(
              "LLM_BAD_REQUEST",
              `Model provider rejected request (HTTP ${response.status}): ${safeErr}`,
              502
            );
          }

          const payload = (await response.json()) as any;
          const content = payload?.choices?.[0]?.message?.content;
          if (typeof content !== "string" || !content.trim()) {
            throw new AppError(
              "LLM_EMPTY_RESPONSE",
              "Model provider returned an empty completion payload.",
              502
            );
          }

          const parsedRaw = extractJsonFromLlmText(content);
          const validated = schema.safeParse(parsedRaw);
          if (!validated.success) {
            lastError = new AppError(
              "LLM_SCHEMA_VALIDATION_ERROR",
              `Model JSON response failed contract validation: ${validated.error.issues
                .map((i) => `${i.path.join(".")}: ${i.message}`)
                .join("; ")}`,
              502
            );
            if (attempt < maxAttempts) {
              await sleep(250 * attempt, options.signal);
              continue;
            }
            throw lastError;
          }

          return {
            data: validated.data,
            providerMode: llm.providerType,
            modelUsed: typeof payload?.model === "string" ? payload.model : llm.model,
            usage: payload?.usage
              ? {
                  promptTokens: payload.usage.prompt_tokens,
                  completionTokens: payload.usage.completion_tokens,
                  totalTokens: payload.usage.total_tokens,
                }
              : undefined,
            attempts: attempt,
          };
        } catch (err: any) {
          if (err instanceof AppError) {
            if (err.code === "LLM_AUTH_ERROR" || err.code === "RUN_CANCELLED" || err.code === "LLM_BAD_REQUEST") {
              throw err;
            }
            lastError = err;
          } else if (err?.name === "AbortError") {
            if (options.signal?.aborted) {
              throw new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409);
            }
            lastError = new AppError(
              "LLM_TIMEOUT",
              `Model provider request timed out after ${llm.timeoutMs}ms.`,
              504
            );
            if (attempt < maxAttempts) {
              await sleep(250 * attempt, options.signal);
              continue;
            }
          } else {
            const safeMsg = redactSecrets(err?.message || "Network failure", llm.apiKey);
            lastError = new AppError(
              "LLM_NETWORK_ERROR",
              `Failed to reach model provider: ${safeMsg}`,
              502
            );
            if (attempt < maxAttempts) {
              await sleep(300 * attempt, options.signal);
              continue;
            }
          }
        } finally {
          clearTimeout(timeoutTimer);
          options.signal?.removeEventListener("abort", onParentAbort);
        }
      }

      logEvent(
        "warn",
        "llm_provider_failed",
        {
          code: lastError?.code || "LLM_ERROR",
          message: lastError?.message || "Unknown LLM failure",
          model: llm.model,
        },
        llm.apiKey
      );

      throw lastError ?? new AppError("LLM_ERROR", "Model provider failed after retries.", 502);
    },
  };
}
