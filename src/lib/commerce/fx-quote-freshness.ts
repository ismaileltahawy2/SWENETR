export type FxQuoteFreshnessInput = {
  /** Timestamp supplied by the quote provider, not the time this function runs. */
  asOf: string;
  /** Name or identifier of the documented quote source. */
  source: string;
  /** Current time in Unix milliseconds, injected to keep tests deterministic. */
  nowMs: number;
  /** Maximum accepted quote age in milliseconds. */
  maxAgeMs: number;
  /** Optional tolerated provider clock skew into the future. Defaults to zero. */
  maxFutureSkewMs?: number;
};

/**
 * Checks whether a quote has auditable source metadata and an acceptable timestamp.
 * Call before marking a direct, gold, or cross-rate quote as available to the
 * priority selector. This is an eligibility check, not a quote fetch or validation
 * of the provider's authenticity.
 */
export function isFxQuoteFresh(input: FxQuoteFreshnessInput): boolean {
  const { asOf, source, nowMs, maxAgeMs, maxFutureSkewMs = 0 } = input;

  if (typeof source !== "string" || source.trim().length === 0) return false;
  if (!Number.isFinite(nowMs) || nowMs < 0) return false;
  if (!Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0) return false;
  if (!Number.isSafeInteger(maxFutureSkewMs) || maxFutureSkewMs < 0) return false;
  if (typeof asOf !== "string" || asOf.trim().length === 0) return false;

  // Financial evidence must identify an instant, not an ambiguous date or local time.
  // Require an explicit UTC marker or numeric timezone offset before parsing.
  const timestampMatch = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(asOf);
  if (!timestampMatch) return false;
  const year = Number(timestampMatch[1]);
  const month = Number(timestampMatch[2]);
  const day = Number(timestampMatch[3]);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth) return false;
  const quoteTime = Date.parse(asOf);
  if (!Number.isFinite(quoteTime)) return false;

  const ageMs = nowMs - quoteTime;
  if (ageMs < -maxFutureSkewMs) return false;
  return ageMs <= maxAgeMs;
}
