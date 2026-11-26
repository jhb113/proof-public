export type QualityFailureCode = "capacity" | "rate_limit" | "auth" | "schema" | "timeout" | "transport" | "upstream" | "request";

export function classifyQualityFailure(reason: string, status?: number): QualityFailureCode {
  if (status === 503) return "capacity";
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (status !== undefined) return status >= 500 || status === 408 ? "upstream" : "request";
  if (reason === "schema" || reason === "timeout" || reason === "transport") return reason;
  return "request";
}

export function qualityRetryDelay(code: QualityFailureCode, attempt: number, retryAfter: number | null, jitter = Math.random()) {
  const base = code === "rate_limit" ? 120 : 60;
  const backoff = base * 2 ** Math.max(0, Math.min(4, attempt - 1));
  return Math.min(3600, Math.max(Math.ceil(backoff * (1 + 0.25 * jitter)), retryAfter ?? 0));
}

export function parseQualityRetryAfter(value: string | null, now = Date.now()) {
  if (!value) return null;
  const seconds = /^\d+$/.test(value.trim()) ? Number(value) : Math.ceil((Date.parse(value) - now) / 1000);
  return Number.isFinite(seconds) ? Math.max(0, Math.min(3600, seconds)) : null;
}
