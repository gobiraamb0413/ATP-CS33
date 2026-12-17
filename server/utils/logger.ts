import { redactSecrets } from "../config/env";

export type LogLevel = "info" | "warn" | "error";

export function logEvent(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {},
  secretToRedact?: string | null
): void {
  if (process.env.NODE_ENV === "test" && level === "info") {
    return;
  }
  const payload = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    ...meta,
  });
  const safePayload = redactSecrets(payload, secretToRedact);
  if (level === "error") {
    console.error(safePayload);
  } else if (level === "warn") {
    console.warn(safePayload);
  } else {
    console.log(safePayload);
  }
}
