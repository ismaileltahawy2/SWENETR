import { describe, expect, test } from "bun:test";
import { convertCurrencyMinor } from "../src/lib/commerce/currency-conversion";

describe("convertCurrencyMinor", () => {
  test("converts USD cents to EGP piastres without floating point", () => {
    expect(convertCurrencyMinor({
      amountMinor: 100,
      sourceCurrency: "USD",
      targetCurrency: "EGP",
      rateScaled: 5_000_000_000,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toBe(5000);
  });

  test("supports the inverse quote independently", () => {
    expect(convertCurrencyMinor({
      amountMinor: 5000,
      sourceCurrency: "EGP",
      targetCurrency: "USD",
      rateScaled: 2_000_000,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toBe(100);
  });

  test("handles currencies with different minor-unit precision", () => {
    // One unit with zero decimals converts at 1.25 target major units.
    expect(convertCurrencyMinor({
      amountMinor: 3,
      sourceCurrency: "JPY",
      targetCurrency: "KWD",
      rateScaled: 125_000_000,
      sourceMinorDigits: 0,
      targetMinorDigits: 3,
    })).toBe(3750);
  });

  test("applies half-up, half-even and down rounding deterministically", () => {
    const base = {
      amountMinor: 1,
      sourceCurrency: "USD",
      targetCurrency: "EUR",
      rateScaled: 50_000_000,
      sourceMinorDigits: 0,
      targetMinorDigits: 0,
    } as const;
    expect(convertCurrencyMinor({ ...base, roundingRule: "half_up" })).toBe(1);
    expect(convertCurrencyMinor({ ...base, roundingRule: "half_even" })).toBe(0);
    expect(convertCurrencyMinor({ ...base, roundingRule: "down" })).toBe(0);

    expect(convertCurrencyMinor({
      ...base,
      amountMinor: 3,
      roundingRule: "half_even",
    })).toBe(2);
  });

  test("same currency is an exact identity only with matching precision and rate", () => {
    expect(convertCurrencyMinor({
      amountMinor: 1234,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      rateScaled: 100_000_000,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toBe(1234);
    expect(() => convertCurrencyMinor({
      amountMinor: 1234,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      rateScaled: 99_000_000,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toThrow(RangeError);
  });

  test("accepts the largest safe identity amount without changing a minor unit", () => {
    expect(convertCurrencyMinor({
      amountMinor: Number.MAX_SAFE_INTEGER,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      rateScaled: 100_000_000,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toBe(Number.MAX_SAFE_INTEGER);
  });

  test("rounds ties away from zero for half-up and to even for half-even", () => {
    const tie = {
      amountMinor: 1,
      sourceCurrency: "USD",
      targetCurrency: "EUR",
      rateScaled: 50_000_000,
      sourceMinorDigits: 0,
      targetMinorDigits: 0,
    } as const;
    expect(convertCurrencyMinor({ ...tie, roundingRule: "half_up" })).toBe(1);
    expect(convertCurrencyMinor({ ...tie, roundingRule: "half_even" })).toBe(0);
    expect(convertCurrencyMinor({ ...tie, amountMinor: 3, roundingRule: "half_even" })).toBe(2);
  });

  test("rejects invalid currency precision, unsafe rates, and unknown rounding rules", () => {
    const base = {
      amountMinor: 100,
      sourceCurrency: "USD",
      targetCurrency: "EGP",
      rateScaled: 5_000_000_000,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    } as const;
    expect(() => convertCurrencyMinor({ ...base, sourceMinorDigits: 5 })).toThrow(RangeError);
    expect(() => convertCurrencyMinor({ ...base, rateScaled: Number.MAX_SAFE_INTEGER + 1 })).toThrow(RangeError);
    expect(() => convertCurrencyMinor({ ...base, roundingRule: "bankers" as never })).toThrow(TypeError);
  });

  test("rejects invalid inputs and unsafe output amounts", () => {
    const base = {
      amountMinor: 100,
      sourceCurrency: "USD",
      targetCurrency: "EGP",
      rateScaled: 5_000_000_000,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    } as const;
    expect(() => convertCurrencyMinor({ ...base, amountMinor: -1 })).toThrow(RangeError);
    expect(() => convertCurrencyMinor({ ...base, amountMinor: 1.5 })).toThrow(RangeError);
    expect(() => convertCurrencyMinor({ ...base, rateScaled: 0 })).toThrow(RangeError);
    expect(() => convertCurrencyMinor({ ...base, sourceCurrency: "usd" })).toThrow(TypeError);
    expect(() => convertCurrencyMinor({ ...base, sourceCurrency: 123 as unknown as string })).toThrow(TypeError);
    expect(() => convertCurrencyMinor({
      ...base,
      amountMinor: Number.MAX_SAFE_INTEGER,
      rateScaled: Number.MAX_SAFE_INTEGER,
    })).toThrow(RangeError);
  });
});


test("cross-currency conversion accepts the exact safe output ceiling and rejects the next value", () => {
  const maxSafeInteger = Number.MAX_SAFE_INTEGER;
  const base = {
    amountMinor: maxSafeInteger,
    sourceCurrency: "USD",
    targetCurrency: "EUR",
    sourceMinorDigits: 2,
    targetMinorDigits: 2,
  } as const;

  expect(convertCurrencyMinor({
    ...base,
    rateScaled: 100_000_000,
  })).toBe(maxSafeInteger);

  expect(() => convertCurrencyMinor({
    ...base,
    rateScaled: 100_000_001,
  })).toThrow(/Converted amount exceeds the safe integer range/);
});
