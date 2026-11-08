import { describe, expect, test } from "bun:test";
import {
  CBE_OFFICIAL_RATE_MAX_AGE_DAYS,
  isCbeRateDateFresh,
} from "../src/lib/commerce/cbe-official-rates-freshness";

describe("isCbeRateDateFresh", () => {
  const base = {
    publishedOn: "2026-11-05",
    todayEgyptLocalDate: "2026-11-07",
  };

  test("accepts a publication date inside an explicit age window", () => {
    expect(isCbeRateDateFresh(base)).toBe(true);
  });

  test("accepts the exact age boundary and rejects one day beyond it", () => {
    expect(CBE_OFFICIAL_RATE_MAX_AGE_DAYS).toBe(4);
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-11-03" })).toBe(true);
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-11-02" })).toBe(false);
  });

  test("rejects future and impossible calendar dates", () => {
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-11-08" })).toBe(false);
    expect(isCbeRateDateFresh({ ...base, publishedOn: "2026-02-30" })).toBe(false);
  });

  test("rejects invalid freshness thresholds", () => {
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: -1 })).toBe(true);
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 31 })).toBe(true);
    expect(isCbeRateDateFresh({ ...base, maxAgeDays: 1.5 })).toBe(true);
  });
});
