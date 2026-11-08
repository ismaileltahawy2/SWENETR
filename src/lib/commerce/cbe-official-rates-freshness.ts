export const CBE_OFFICIAL_RATE_MAX_AGE_DAYS = 4;

export type CbeRateDateFreshnessInput = {
  /** CBE's published rate date, interpreted as an Egypt-local calendar date. */
  publishedOn: string;
  /** Current Egypt-local calendar date, supplied by the caller. */
  todayEgyptLocalDate: string;
  /** Fixed owner-approved calendar-day limit; weekends/holidays do not extend it. */
  maxAgeDays?: number;
};

function isValidIsoCalendarDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

/**
 * Date-only freshness predicate for the CBE daily publication.
 * The threshold is mandatory and must come from an explicit reviewed policy.
 * This helper does not infer weekends or public holidays.
 */
export function isCbeRateDateFresh(input: CbeRateDateFreshnessInput): boolean {
  try {
    if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
    const { publishedOn, todayEgyptLocalDate } = input;
    const maxAgeDays = CBE_OFFICIAL_RATE_MAX_AGE_DAYS;
    if (!isValidIsoCalendarDate(publishedOn) || !isValidIsoCalendarDate(todayEgyptLocalDate)) return false;
    if (!Number.isSafeInteger(maxAgeDays) || maxAgeDays < 0 || maxAgeDays > 30) return false;

    const publishedYear = Number(publishedOn.slice(0, 4));
    const publishedMonth = Number(publishedOn.slice(5, 7));
    const publishedDay = Number(publishedOn.slice(8, 10));
    const todayYear = Number(todayEgyptLocalDate.slice(0, 4));
    const todayMonth = Number(todayEgyptLocalDate.slice(5, 7));
    const todayDay = Number(todayEgyptLocalDate.slice(8, 10));
    const publishedMs = Date.UTC(publishedYear, publishedMonth - 1, publishedDay);
    const todayMs = Date.UTC(todayYear, todayMonth - 1, todayDay);
    const ageDays = (todayMs - publishedMs) / 86_400_000;
    return Number.isInteger(ageDays) && ageDays >= 0 && ageDays <= maxAgeDays;
  } catch {
    return false;
  }
}
