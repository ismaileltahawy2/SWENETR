import { describe, expect, test } from "bun:test";
import { isCbeRateDateFresh } from "../src/lib/commerce/cbe-official-rates-freshness";

describe("isCbeRateDateFresh", () => {
  const base = {
    publishedOn: "2026-11-05",
    todayEgyptLocalDate: "2026-11-07",
    maxAgeDays: 4,
  };

  test("accepts a publication date inside an explicit age window", () => {
    expect(isCbeRateDateFresh(base)).toBe(true);
  });

  test("accepts the exact age boundary and rejects one day beyond it", () => {
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 2 })).toBe(true);
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 1 })).toBe(false);
  });

  test("supports a four-calendar-day policy candidate without making it the default", () => {
    expect(isCbeRateDateFresh({
      publishedOn: "2026-11-05",
      todayEgyptLocalDate: "2026-11-09",
      maxAgeDays: 4,
    })).toBe(true);
  });

  test("rejects future and impossible calendar dates", () => {
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-11-08" })).toBe(false);
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-02-30" })).toBe(false);
  });

  test("rejects invalid freshness thresholds", () => {
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: -1 })).toBe(false);
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 31 })).toBe(false);
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 1.5 })).toBe(false);
  });
});
