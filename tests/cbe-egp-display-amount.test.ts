import { describe, expect, test } from "bun:test";
import { calculateCbeEgpToForeignDisplayMinor } from "../src/lib/commerce/cbe-egp-display-amount";
import type { CbeOfficialRate } from "../src/lib/commerce/cbe-official-rates-parser";

const usd: CbeOfficialRate = {
  currencyCode: "USD",
  currencyName: "US Dollar",
  buyEgpPerQuoteUnit: "48.1250",
  sellEgpPerQuoteUnit: "48.2750",
  quoteUnits: 1,
};

const jpy: CbeOfficialRate = {
  currencyCode: "JPY",
  currencyName: "Japanese Yen 100",
  buyEgpPerQuoteUnit: "0.3215",
  sellEgpPerQuoteUnit: "0.3225",
  quoteUnits: 100,
};

describe("calculateCbeEgpToForeignDisplayMinor", () => {
  test("uses the direct CBE Sell quote for EGP-to-foreign display", () => {
    expect(calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "USD",
      targetMinorDigits: 2,
      rate: usd,
    })).toBe(207n);
  });

  test("preserves a 100-unit CBE quote denomination", () => {
    expect(calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "JPY",
      targetMinorDigits: 0,
      rate: jpy,
    })).toBe(31_008n);
  });

  test("rounds half-up using integer arithmetic", () => {
    const half = {
      ...usd,
      sellEgpPerQuoteUnit: "50.0000",
    };
    expect(calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 25n,
      targetCurrency: "USD",
      targetMinorDigits: 2,
      rate: half,
    })).toBe(1n);
  });

  test("returns zero for a zero source amount without inventing a quote", () => {
    expect(calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 0n,
      targetCurrency: "USD",
      targetMinorDigits: 2,
      rate: usd,
    })).toBe(0n);
  });

  test("rejects a target that does not match the direct CBE rate", () => {
    expect(() => calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "EUR",
      targetMinorDigits: 2,
      rate: usd,
    })).toThrow(RangeError);
  });

  test("rejects EGP identity and malformed target currency", () => {
    expect(() => calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "EGP",
      targetMinorDigits: 2,
      rate: usd,
    })).toThrow(RangeError);
    expect(() => calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "usd",
      targetMinorDigits: 2,
      rate: usd,
    })).toThrow(RangeError);
  });

  test("rejects invalid precision, amount, quote scale, and denomination", () => {
    expect(() => calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "USD",
      targetMinorDigits: 5,
      rate: usd,
    })).toThrow(RangeError);
    expect(() => calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: -1n,
      targetCurrency: "USD",
      targetMinorDigits: 2,
      rate: usd,
    })).toThrow(RangeError);
    expect(() => calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "USD",
      targetMinorDigits: 2,
      rate: { ...usd, sellEgpPerQuoteUnit: "48.275" },
    })).toThrow(RangeError);
    expect(() => calculateCbeEgpToForeignDisplayMinor({
      sourceAmountMinor: 10_000n,
      targetCurrency: "JPY",
      targetMinorDigits: 0,
      rate: { ...jpy, quoteUnits: 10 as 1 | 100 },
    })).toThrow(RangeError);
  });
});
