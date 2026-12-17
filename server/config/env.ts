import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

dotenv.config();

const PLACEHOLDER_API_KEYS = new Set([
  "",
  "your_openrouter_api_key_here",
  "your_api_key_here",
  "changeme",
  "replace_me",
]);

const RawEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  DATA_STORAGE_DIR: z.string().min(1).default(".data"),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(250).default(25),
  MAX_DATASET_ROWS: z.coerce.number().int().min(100).max(500000).default(100000),
  AI_PROVIDER_MODE: z.enum(["auto", "mock", "openrouter", "deterministic"]).default("auto"),
  MOCK_LLM_SCENARIO: z
    .enum(["valid", "invalid_json", "timeout", "rate_limit", "ungrounded_claim"])
    .default("valid"),
  OPENROUTER_API_KEY: z.string().optional().default(""),
  OPENROUTER_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  OPENROUTER_MODEL: z.string().min(1).default("openai/gpt-4o-mini"),
  OPENROUTER_APP_NAME: z.string().default("DevConcord"),
  OPENROUTER_SITE_URL: z.string().default("https://devconcord.vercel.app"),
  LLM_FALLBACK_MODE: z.enum(["deterministic", "strict"]).default("deterministic"),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(30000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
});

export interface ServerConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  dataStorageDir: string;
  maxUploadMb: number;
  maxUploadBytes: number;
  maxDatasetRows: number;
  llm: {
    requestedMode: "auto" | "mock" | "openrouter" | "deterministic";
    mockScenario: "valid" | "invalid_json" | "timeout" | "rate_limit" | "ungrounded_claim";
    apiKey: string | null;
    isConfigured: boolean;
    providerType: "openrouter" | "openai_compatible" | "mock" | "unconfigured";
    baseUrl: string;
    baseUrlHost: string;
    model: string;
    appName: string;
    siteUrl: string;
    fallbackMode: "deterministic" | "strict";
    timeoutMs: number;
    maxRetries: number;
  };
}

export function loadServerConfig(envSource: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = RawEnvSchema.parse(envSource);
  const trimmedKey = (parsed.OPENROUTER_API_KEY || "").trim();
  const hasRealKey = trimmedKey.length > 0 && !PLACEHOLDER_API_KEYS.has(trimmedKey.toLowerCase());

  let baseUrlHost = "openrouter.ai";
  try {
    baseUrlHost = new URL(parsed.OPENROUTER_BASE_URL).host;
  } catch {
    baseUrlHost = "unknown";
  }

  const isLocalKeylessEndpoint =
    baseUrlHost.startsWith("localhost") || baseUrlHost.startsWith("127.0.0.1");

  let providerType: ServerConfig["llm"]["providerType"];
  let isConfigured: boolean;
  let model = parsed.OPENROUTER_MODEL;

  if (parsed.AI_PROVIDER_MODE === "mock") {
    providerType = "mock";
    isConfigured = true;
    model = `devconcord-deterministic-mock (${parsed.MOCK_LLM_SCENARIO})`;
    baseUrlHost = "local-mock-provider";
  } else if (parsed.AI_PROVIDER_MODE === "deterministic") {
    providerType = "unconfigured";
    isConfigured = false;
  } else {
    isConfigured = hasRealKey || isLocalKeylessEndpoint;
    providerType = !isConfigured
      ? "unconfigured"
      : baseUrlHost.includes("openrouter.ai")
        ? "openrouter"
        : "openai_compatible";
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    dataStorageDir: path.resolve(process.cwd(), parsed.DATA_STORAGE_DIR),
    maxUploadMb: parsed.MAX_UPLOAD_MB,
    maxUploadBytes: Math.floor(parsed.MAX_UPLOAD_MB * 1024 * 1024),
    maxDatasetRows: parsed.MAX_DATASET_ROWS,
    llm: {
      requestedMode: parsed.AI_PROVIDER_MODE,
      mockScenario: parsed.MOCK_LLM_SCENARIO,
      apiKey: parsed.AI_PROVIDER_MODE === "mock" || parsed.AI_PROVIDER_MODE === "deterministic"
        ? null
        : hasRealKey
          ? trimmedKey
          : null,
      isConfigured,
      providerType,
      baseUrl: parsed.OPENROUTER_BASE_URL.replace(/\/+$/, ""),
      baseUrlHost,
      model,
      appName: parsed.OPENROUTER_APP_NAME,
      siteUrl: parsed.OPENROUTER_SITE_URL,
      fallbackMode: parsed.LLM_FALLBACK_MODE,
      timeoutMs: parsed.LLM_TIMEOUT_MS,
      maxRetries: parsed.LLM_MAX_RETRIES,
    },
  };
}

export function redactSecrets(input: string, extraSecret?: string | null): string {
  if (!input) return input;
  let output = input
    .replace(/sk-or-v1-[a-zA-Z0-9_-]+/g, "[REDACTED_OPENROUTER_KEY]")
    .replace(/sk-[a-zA-Z0-9_-]{16,}/g, "[REDACTED_API_KEY]")
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, "Bearer [REDACTED_TOKEN]");

  if (extraSecret && extraSecret.length >= 6) {
    output = output.split(extraSecret).join("[REDACTED_SECRET]");
  }
  return output;
}
