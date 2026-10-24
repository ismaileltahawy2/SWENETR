import { describe, expect, test } from "bun:test";
import { convertCurrencyViaGoldReference } from "../src/lib/commerce/gold-reference-conversion";

const base = {
  amountMinor: 100,
  sourceCurrency: "USD",
  targetCurrency: "EGP",
  // Illustrative fixture only: $100/g and EGP 5,000/g, both expressed in minor units.
  sourceGoldPriceMinorPerGramScaled: 10_000 * 100_000_000,
  targetGoldPriceMinorPerGramScaled: 500_000 * 100_000_000,
  sourceMinorDigits: 2,
  targetMinorDigits: 2,
  sourceEffectiveAt: "2026-10-24T00:00:00Z",
  targetEffectiveAt: "2026-10-24T00:00:00Z",
  sourceRateSource: "fixture-source-usd",
  targetRateSource: "fixture-source-egp",
} as const;

describe("convertCurrencyViaGoldReference", () => {
  test("converts using the ratio of documented gold prices at the same effective instant", () => {
    expect(convertCurrencyViaGoldReference(base)).toBe(5000);
  });

  test("does not depend on the order's product category or manufacture country", () => {
    // The function intentionally accepts only monetary facts and quote snapshots.
    expect(convertCurrencyViaGoldReference({ ...base, amountMinor: 250 })).toBe(12500);
  });

  test("uses deterministic rounding and handles half-even ties", () => {
    const tie = {
      ...base,
      amountMinor: 1,
      sourceGoldPriceMinorPerGramScaled: 2,
      targetGoldPriceMinorPerGramScaled: 1,
    };
    expect(convertCurrencyViaGoldReference({ ...tie, roundingRule: "half_up" })).toBe(1);
    expect(convertCurrencyViaGoldReference({ ...tie, roundingRule: "half_even" })).toBe(0);
    expect(convertCurrencyViaGoldReference({ ...tie, roundingRule: "down" })).toBe(0);
    expect(convertCurrencyViaGoldReference({
      ...tie,
      amountMinor: 3,
      roundingRule: "half_even",
    })).toBe(2);
  });

  test("fails closed for missing, mismatched, or undocumented reference data", () => {
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      targetEffectiveAt: "2026-10-24T00:01:00Z",
    })).toThrow(RangeError);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceRateSource: " ",
    })).toThrow(TypeError);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceRateSource: " fixture-source-usd",
    })).toThrow(TypeError);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      targetRateSource: "fixture-source-egp ",
    })).toThrow(TypeError);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      targetGoldPriceMinorPerGramScaled: 0,
    })).toThrow(RangeError);
  });

  test("rejects invalid timestamps and accepts equivalent timestamp offsets", () => {
    expect(convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00+00:00",
      targetEffectiveAt: "2026-10-24T03:00:00+03:00",
    })).toBe(5000);
    expect(convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00-05:00",
      targetEffectiveAt: "2026-10-24T05:00:00Z",
    })).toBe(5000);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "not-a-timestamp",
    })).toThrow(TypeError);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00",
    })).toThrow(/explicit timezone/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24",
    })).toThrow(/explicit timezone/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-02-30T00:00:00Z",
    })).toThrow(/valid ISO-8601 calendar timestamp/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T25:00:00Z",
    })).toThrow(/valid ISO-8601 calendar timestamp/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      targetEffectiveAt: "2026-10-24T25:00:00Z",
    })).toThrow(/valid ISO-8601 calendar timestamp/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00+14:01",
    })).toThrow(/valid ISO-8601 calendar timestamp/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00+15:00",
    })).toThrow(/valid ISO-8601 calendar timestamp/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00+05:60",
    })).toThrow(/valid ISO-8601 calendar timestamp/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00-00:00",
    })).toThrow(/valid ISO-8601 calendar timestamp/);

    expect(() => convertCurrencyViaGoldReference({
      ...base,
      targetEffectiveAt: "2026-10-24T00:00:00-00:00",
    })).toThrow(/valid ISO-8601 calendar timestamp/);

    expect(() => convertCurrencyViaGoldReference({
      ...base,
      targetEffectiveAt: "2026-10-24T00:00:00-14:01",
    })).toThrow(/valid ISO-8601 calendar timestamp/);
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      sourceEffectiveAt: "2026-10-24T00:00:00.1234Z",
    })).toThrow(/ISO-8601 timestamp with an explicit timezone/);
  });

  test("accepts the largest safe identity amount without loss", () => {
    expect(convertCurrencyViaGoldReference({
      ...base,
      amountMinor: Number.MAX_SAFE_INTEGER,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      sourceGoldPriceMinorPerGramScaled: 500_000,
      targetGoldPriceMinorPerGramScaled: 500_000,
    })).toBe(Number.MAX_SAFE_INTEGER);
  });

  test("rejects malformed currency codes and invalid precision", () => {
    expect(() => convertCurrencyViaGoldReference({ ...base, sourceCurrency: "egp" })).toThrow(TypeError);
    expect(() => convertCurrencyViaGoldReference({ ...base, targetMinorDigits: 5 })).toThrow(RangeError);
  });

  test("rejects unsafe output amounts", () => {
    expect(() => convertCurrencyViaGoldReference({
      ...base,
      amountMinor: Number.MAX_SAFE_INTEGER,
      targetGoldPriceMinorPerGramScaled: Number.MAX_SAFE_INTEGER,
      sourceGoldPriceMinorPerGramScaled: 1,
    })).toThrow(RangeError);
  });
});
