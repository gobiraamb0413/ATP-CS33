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

export interface LlmTextCallOptions {
  messages: ChatMessageInput[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface LlmCompletionResult<T> {
  data: T;
  providerMode: "openrouter" | "openai_compatible" | "mock";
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
  readonly providerType: "openrouter" | "openai_compatible" | "mock" | "unconfigured";
  readonly model: string;
  readonly fallbackMode: "deterministic" | "strict";
  completeJson<T>(schema: z.ZodType<T>, options: LlmJsonCallOptions): Promise<LlmCompletionResult<T>>;
  completeText?(options: LlmTextCallOptions): Promise<LlmCompletionResult<string>>;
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

interface RawCompletionParams<T> {
  config: ServerConfig;
  fetchImpl: FetchLike;
  messages: ChatMessageInput[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  expectJson: boolean;
  parseContent: (content: string) => T;
}

async function performChatCompletion<T>(
  params: RawCompletionParams<T>
): Promise<LlmCompletionResult<T>> {
  const { llm } = params.config;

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
    if (params.signal?.aborted) {
      throw new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409);
    }

    const timeoutController = new AbortController();
    const timeoutTimer = setTimeout(() => timeoutController.abort(), llm.timeoutMs);

    const onParentAbort = () => timeoutController.abort();
    params.signal?.addEventListener("abort", onParentAbort, { once: true });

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

      const bodyPayload: Record<string, unknown> = {
        model: llm.model,
        temperature: params.temperature ?? 0.2,
        max_tokens: params.maxTokens ?? 1800,
        messages: params.messages,
      };
      if (params.expectJson) {
        bodyPayload.response_format = { type: "json_object" };
      }

      const response = await params.fetchImpl(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(bodyPayload),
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
            const waitMs =
              retryAfterSec > 0 ? Math.min(retryAfterSec * 1000, 5000) : 400 * attempt;
            await sleep(waitMs, params.signal);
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
            await sleep(350 * attempt, params.signal);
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

      let parsedData: T;
      try {
        parsedData = params.parseContent(content);
      } catch (parseErr: any) {
        lastError =
          parseErr instanceof AppError
            ? parseErr
            : new AppError(
                "LLM_SCHEMA_VALIDATION_ERROR",
                parseErr?.message || "Model output failed response parsing.",
                502
              );
        if (attempt < maxAttempts) {
          await sleep(250 * attempt, params.signal);
          continue;
        }
        throw lastError;
      }

      const effectiveProviderMode: "openrouter" | "openai_compatible" =
        llm.providerType === "openrouter" ? "openrouter" : "openai_compatible";

      return {
        data: parsedData,
        providerMode: effectiveProviderMode,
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
        if (
          err.code === "LLM_AUTH_ERROR" ||
          err.code === "RUN_CANCELLED" ||
          err.code === "LLM_BAD_REQUEST"
        ) {
          throw err;
        }
        lastError = err;
      } else if (err?.name === "AbortError") {
        if (params.signal?.aborted) {
          throw new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409);
        }
        lastError = new AppError(
          "LLM_TIMEOUT",
          `Model provider request timed out after ${llm.timeoutMs}ms.`,
          504
        );
        if (attempt < maxAttempts) {
          await sleep(250 * attempt, params.signal);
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
          await sleep(300 * attempt, params.signal);
          continue;
        }
      }
    } finally {
      clearTimeout(timeoutTimer);
      params.signal?.removeEventListener("abort", onParentAbort);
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
}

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

    completeJson<T>(
      schema: z.ZodType<T>,
      options: LlmJsonCallOptions
    ): Promise<LlmCompletionResult<T>> {
      return performChatCompletion({
        config,
        fetchImpl,
        messages: options.messages,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
        signal: options.signal,
        expectJson: true,
        parseContent: (content) => {
          const parsedRaw = extractJsonFromLlmText(content);
          const validated = schema.safeParse(parsedRaw);
          if (!validated.success) {
            throw new AppError(
              "LLM_SCHEMA_VALIDATION_ERROR",
              `Model JSON response failed contract validation: ${validated.error.issues
                .map((i) => `${i.path.join(".")}: ${i.message}`)
                .join("; ")}`,
              502
            );
          }
          return validated.data;
        },
      });
    },

    completeText(options: LlmTextCallOptions): Promise<LlmCompletionResult<string>> {
      return performChatCompletion({
        config,
        fetchImpl,
        messages: options.messages,
        temperature: options.temperature ?? 0.25,
        maxTokens: options.maxTokens ?? 900,
        signal: options.signal,
        expectJson: false,
        parseContent: (content) => content.trim(),
      });
    },
  };
}

function extractPromptEvidenceSummary(userText: string): Array<{
  evidenceId: string;
  category: string;
  title: string;
  measuredFact: string;
}> {
  const marker = "Verified Deterministic EvidenceRecords:\n";
  const idx = userText.indexOf(marker);
  if (idx !== -1) {
    const rest = userText.slice(idx + marker.length);
    const jsonEnd = rest.indexOf("\n\nPREVIOUS ATTEMPT");
    const jsonSlice = jsonEnd !== -1 ? rest.slice(0, jsonEnd) : rest;
    try {
      const parsed = JSON.parse(jsonSlice.trim());
      if (Array.isArray(parsed)) {
        return parsed.filter((r) => typeof r?.evidenceId === "string");
      }
    } catch {
      // fall through to regex fallback
    }
  }
  const evdMatches = Array.from(new Set(userText.match(/\bEVD-[A-Z0-9-]+\b/g) || []));
  return evdMatches.map((id) => ({
    evidenceId: id,
    category: "kpi_summary",
    title: `Evidence ${id}`,
    measuredFact: `Verified observation recorded under ${id}.`,
  }));
}

/**
 * Deterministic local mock LLM provider implementing the full `LlmProviderClient` interface.
 * Exercises schema validation, Stage 8 verification, retries, timeouts, and Copilot grounding
 * cleanly without making any external or paid API calls.
 */
export function createDeterministicMockProvider(
  config: ServerConfig,
  scenarioOverride?: ServerConfig["llm"]["mockScenario"]
): LlmProviderClient {
  const scenario = scenarioOverride ?? config.llm.mockScenario;
  const maxAttempts = Math.max(1, config.llm.maxRetries + 1);
  const modelName = `devconcord-deterministic-mock (${scenario})`;

  return {
    isConfigured: true,
    providerType: "mock",
    model: modelName,
    fallbackMode: config.llm.fallbackMode,

    async completeJson<T>(
      schema: z.ZodType<T>,
      options: LlmJsonCallOptions
    ): Promise<LlmCompletionResult<T>> {
      const userPrompt =
        options.messages.find((m) => m.role === "user")?.content || "";

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (options.signal?.aborted) {
          throw new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409);
        }

        if (scenario === "timeout") {
          if (attempt < maxAttempts) {
            await sleep(5, options.signal);
            continue;
          }
          throw new AppError(
            "LLM_TIMEOUT",
            `Mock LLM simulated request timeout after ${config.llm.timeoutMs}ms.`,
            504
          );
        }

        if (scenario === "rate_limit") {
          if (attempt < maxAttempts) {
            await sleep(5, options.signal);
            continue;
          }
          throw new AppError(
            "LLM_RATE_LIMITED",
            "Mock LLM simulated HTTP 429 rate limit exhaustion.",
            502
          );
        }

        if (scenario === "invalid_json") {
          try {
            extractJsonFromLlmText("This is intentionally malformed non-JSON mock output");
          } catch {
            if (attempt < maxAttempts) {
              await sleep(5, options.signal);
              continue;
            }
            throw new AppError(
              "LLM_SCHEMA_VALIDATION_ERROR",
              "Mock LLM returned invalid JSON that failed contract validation.",
              502
            );
          }
        }

        const evidenceRecords = extractPromptEvidenceSummary(userPrompt);
        const isRetryAttempt = userPrompt.includes("PREVIOUS ATTEMPT FAILED STAGE 8 CRITIQUE");

        let candidateObj: unknown;
        if (scenario === "ungrounded_claim" && !isRetryAttempt) {
          candidateObj = {
            executiveHeadline: "Initial Unverified Hypothesis (Mock Self-Correction Test)",
            hypotheses: [
              {
                hypothesisId: "HYP-MOCK-BAD",
                title: "Fabricated metric claim pending Stage 8 audit",
                interpretation: "Revenue dropped by -987654 due to unverified factor.",
                confidenceLevel: "high",
                evidenceRefs: ["EVD-999-MISSING"],
                causalCaveat: "Unverified test claim.",
              },
            ],
            recommendations: [
              {
                recommendationId: "REC-MOCK-BAD",
                priority: "P1",
                action: "Investigate EVD-999-MISSING anomaly.",
                expectedImpact: "Save -987654 in fabricated MRR.",
                targetSegmentOrMetric: "mock_metric",
                supportingEvidenceRefs: ["EVD-999-MISSING"],
              },
            ],
            limitations: ["Initial mock pass intentionally includes ungrounded claim for Stage 8 test."],
          };
        } else {
          const primaryEvd =
            evidenceRecords.find((e) => e.evidenceId.startsWith("EVD-PER")) ||
            evidenceRecords.find((e) => e.evidenceId.startsWith("EVD-KPI")) ||
            evidenceRecords[0];
          const secondaryEvd =
            evidenceRecords.find((e) => e.evidenceId.startsWith("EVD-DRV")) ||
            evidenceRecords.find((e) => e.evidenceId.startsWith("EVD-SEG")) ||
            primaryEvd;

          const hypotheses = [];
          const recommendations = [];

          if (primaryEvd) {
            hypotheses.push({
              hypothesisId: "HYP-01",
              title: `Primary Verified Finding (${primaryEvd.title})`,
              interpretation: `${primaryEvd.measuredFact}`,
              confidenceLevel: "high" as const,
              evidenceRefs: [primaryEvd.evidenceId],
              causalCaveat: "Reflects measured dataset association rather than controlled causation.",
            });
            recommendations.push({
              recommendationId: "REC-01",
              priority: "P1" as const,
              action: `Audit accounts and cohorts highlighted by ${primaryEvd.evidenceId} (${primaryEvd.title}).`,
              expectedImpact: `Directly addresses the variance measured in ${primaryEvd.evidenceId}.`,
              targetSegmentOrMetric: primaryEvd.title,
              supportingEvidenceRefs: [primaryEvd.evidenceId],
            });
          }

          if (secondaryEvd && secondaryEvd.evidenceId !== primaryEvd?.evidenceId) {
            hypotheses.push({
              hypothesisId: "HYP-02",
              title: `Supporting Driver Signal (${secondaryEvd.title})`,
              interpretation: `${secondaryEvd.measuredFact}`,
              confidenceLevel: "medium" as const,
              evidenceRefs: [secondaryEvd.evidenceId],
              causalCaveat: "Observational statistical relationship requiring operational triage.",
            });
            recommendations.push({
              recommendationId: "REC-02",
              priority: "P2" as const,
              action: `Track operational leading indicators aligned with ${secondaryEvd.evidenceId}.`,
              expectedImpact: `Supports targeted mitigation across cohorts surfaced in ${secondaryEvd.evidenceId}.`,
              targetSegmentOrMetric: secondaryEvd.title,
              supportingEvidenceRefs: [secondaryEvd.evidenceId],
            });
          }

          candidateObj = {
            executiveHeadline: primaryEvd
              ? `Mock RootCause Synthesis: ${primaryEvd.title}`
              : "Mock RootCause Diagnostic Summary",
            hypotheses,
            recommendations,
            limitations: [
              "Synthesized by DevConcord local deterministic mock provider without paid API calls.",
            ],
          };
        }

        const validated = schema.safeParse(candidateObj);
        if (!validated.success) {
          throw new AppError(
            "LLM_SCHEMA_VALIDATION_ERROR",
            `Mock LLM output failed schema validation: ${validated.error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ")}`,
            502
          );
        }

        return {
          data: validated.data,
          providerMode: "mock",
          modelUsed: modelName,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          attempts: attempt,
        };
      }

      throw new AppError("LLM_ERROR", "Mock LLM exhausted attempts.", 502);
    },

    async completeText(options: LlmTextCallOptions): Promise<LlmCompletionResult<string>> {
      if (options.signal?.aborted) {
        throw new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409);
      }
      if (scenario === "timeout") {
        throw new AppError(
          "LLM_TIMEOUT",
          `Mock LLM text completion timed out after ${config.llm.timeoutMs}ms.`,
          504
        );
      }
      if (scenario === "rate_limit") {
        throw new AppError("LLM_RATE_LIMITED", "Mock LLM text completion rate limited.", 502);
      }
      if (scenario === "invalid_json") {
        throw new AppError("LLM_UPSTREAM_ERROR", "Mock LLM text completion simulated failure.", 502);
      }

      const systemText = options.messages.find((m) => m.role === "system")?.content || "";
      const userQuestion = options.messages.find((m) => m.role === "user")?.content || "";
      const evidenceLines = systemText
        .split("\n")
        .filter((l) => l.trim().startsWith("- EVD-") || l.trim().startsWith("- FACT-"))
        .slice(0, 4);

      const summary =
        evidenceLines.length > 0
          ? `[Deterministic Mock AI] Grounded answer for "${userQuestion}":\n\n${evidenceLines.join("\n")}`
          : `[Deterministic Mock AI] Workspace context verified for "${userQuestion}". Upload datasets and run the 9-stage RootCause pipeline in /workspace for EVD-* metrics.`;

      return {
        data: summary,
        providerMode: "mock",
        modelUsed: modelName,
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        attempts: 1,
      };
    },
  };
}

/**
 * Unified application-wide factory resolving either the deterministic mock provider
 * (`AI_PROVIDER_MODE=mock`) or the replaceable OpenRouter / OpenAI-compatible HTTP client.
 */
export function createLlmProviderClient(
  config: ServerConfig,
  fetchImpl: FetchLike = fetch
): LlmProviderClient {
  if (config.llm.providerType === "mock") {
    return createDeterministicMockProvider(config);
  }
  return createOpenRouterCompatibleClient(config, fetchImpl);
}
