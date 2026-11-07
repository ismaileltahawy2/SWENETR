import { describe, expect, test } from "bun:test";
import { isCbeRateDateFresh } from "../src/lib/commerce/cbe-official-rates-freshness";

describe("isCbeRateDateFresh", () => {
  const base = {
    publishedOn: "2026-11-05",
    todayEgyptLocalDate: "2026-11-07",
    maxAgeDays: 4,
  };

  test("accepts a publication date inside the explicitly supplied calendar-age window", () => {
    expect(isCbeRateDateFresh(base)).toBe(true);
  });

  test("accepts the exact age boundary and rejects one day beyond it", () => {
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 2 })).toBe(true);
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 1 })).toBe(false);
  });

  test("does not infer a default freshness threshold", () => {
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: undefined as unknown as number })).toBe(false);
  });

  test("rejects future, malformed, and impossible calendar dates", () => {
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-11-08" })).toBe(false);
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-02-30" })).toBe(false);
    expect(isCbeRateDateFresh({ ...base, todayEgyptLocalDate: "2026-13-01" })).toBe(false);
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-11-05T00:00:00Z" })).toBe(false);
  });

  test("uses Gregorian leap-year rules for date-only values", () => {
    expect(isCbeRateDateFresh({
      publishedOn: "2024-02-29",
      todayEgyptLocalDate: "2024-03-01",
      maxAgeDays: 1,
    })).toBe(true);
    expect(isCbeRateDateFresh({
      publishedOn: "1900-02-29",
      todayEgyptLocalDate: "1900-03-01",
      maxAgeDays: 1,
    })).toBe(false);
  });

  test("rejects invalid thresholds and malformed runtime objects", () => {
    for (const maxAgeDays of [-1, 31, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isCbeRateDateFresh({ ...base, maxAgeDays })).toBe(false);
    }
    expect(isCbeRateDateFresh(null as unknown as Parameters<typeof isCbeRateDateFresh>[0])).toBe(false);
    expect(isCbeRateDateFresh([] as unknown as Parameters<typeof isCbeRateDateFresh>[0])).toBe(false);
  });
});
