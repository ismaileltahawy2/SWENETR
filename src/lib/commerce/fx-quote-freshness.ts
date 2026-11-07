/**
 * @deprecated Legacy financial FX freshness predicate. Freshness alone does not
 * establish provider authenticity, commercial reuse rights, or display eligibility.
 * Do not wire this helper into production financial flows or a product-display
 * quote path; the latter requires a separately approved read-only contract.
 */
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
  try {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const { asOf, source, nowMs, maxAgeMs, maxFutureSkewMs = 0 } = input;

  if (typeof source !== "string" || source.length === 0 || source !== source.trim()) return false;
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return false;
  if (!Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0) return false;
  if (!Number.isSafeInteger(maxFutureSkewMs) || maxFutureSkewMs < 0) return false;
  if (typeof asOf !== "string" || asOf.trim().length === 0) return false;

  // Financial evidence must identify an instant, not an ambiguous date or local time.
  // Require an explicit UTC marker or numeric timezone offset before parsing.
  const timestampMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(asOf);
  if (!timestampMatch) return false;
  const year = Number(timestampMatch[1]);
  const month = Number(timestampMatch[2]);
  const day = Number(timestampMatch[3]);
  const hour = Number(timestampMatch[4]);
  const minute = Number(timestampMatch[5]);
  const second = Number(timestampMatch[6]);
  const offsetHour = timestampMatch[8] ? Number(timestampMatch[9]) : 0;
  const offsetMinute = timestampMatch[8] ? Number(timestampMatch[10]) : 0;
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  // RFC 3339 uses -00:00 to mean the local offset is unknown, not UTC.
  if (timestampMatch[8] === "-" && offsetHour === 0 && offsetMinute === 0) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysByMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day > daysByMonth[month - 1]) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  // ISO 8601 civil timezone offsets are bounded by ±14:00; +14:01 and larger are invalid.
  if (offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0)) return false;
  const quoteTime = Date.parse(asOf);
  if (!Number.isFinite(quoteTime)) return false;

  const ageMs = nowMs - quoteTime;
  if (ageMs < -maxFutureSkewMs) return false;
  return ageMs <= maxAgeMs;
  } catch {
    // Malformed runtime objects (including throwing accessors) are never fresh evidence.
    return false;
  }
}
