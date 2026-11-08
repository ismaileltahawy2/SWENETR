/**
 * Product-display quote freshness. This is deliberately separate from the
 * deprecated legacy financial FX freshness helper.
 */
export type FxDisplayFreshnessInput = {
  asOf: string;
  sourceId: string;
  nowMs: number;
  maxAgeMs: number;
  maxFutureSkewMs?: number;
};

export function isFxDisplayQuoteFresh(input: FxDisplayFreshnessInput): boolean {
  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) return false;
    const { asOf, sourceId, nowMs, maxAgeMs, maxFutureSkewMs = 0 } = input;
    if (typeof sourceId !== "string" || sourceId.trim() === "" || sourceId !== sourceId.trim()) return false;
    if (!Number.isSafeInteger(nowMs) || nowMs < 0
      || !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0
      || !Number.isSafeInteger(maxFutureSkewMs) || maxFutureSkewMs < 0) return false;
    if (typeof asOf !== "string") return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(asOf);
    if (!match) return false;
    const year=Number(match[1]), month=Number(match[2]), day=Number(match[3]);
    const hour=Number(match[4]), minute=Number(match[5]), second=Number(match[6]);
    const offsetHour=match[8] ? Number(match[9]) : 0;
    const offsetMinute=match[8] ? Number(match[10]) : 0;
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;
    if (match[8] === "-" && offsetHour === 0 && offsetMinute === 0) return false;
    const leap=year%4===0&&(year%100!==0||year%400===0);
    const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
    if (day>days[month-1] || hour>23 || minute>59 || second>59) return false;
    if (offsetHour>14 || offsetMinute>59 || (offsetHour===14&&offsetMinute!==0)) return false;
    const timestamp=Date.parse(asOf);
    if (!Number.isFinite(timestamp)) return false;
    const age=nowMs-timestamp;
    return age >= -maxFutureSkewMs && age <= maxAgeMs;
  } catch {
    return false;
  }
}

/** Validates both source publication and retrieval instants and their ordering. */
export function isFxDisplayQuoteTimestampPairValid(input: {
  publishedAt: string;
  retrievedAt: string;
  sourceId: string;
  nowMs: number;
  maxAgeMs: number;
}): boolean {
  if (!input || typeof input !== "object") return false;
  if (!isFxDisplayQuoteFresh({
    asOf: input.publishedAt,
    sourceId: input.sourceId,
    nowMs: input.nowMs,
    maxAgeMs: input.maxAgeMs,
  })) return false;
  if (!isFxDisplayQuoteFresh({
    asOf: input.retrievedAt,
    sourceId: input.sourceId,
    nowMs: input.nowMs,
    maxAgeMs: Number.MAX_SAFE_INTEGER,
  })) return false;
  return Date.parse(input.retrievedAt) >= Date.parse(input.publishedAt);
}
