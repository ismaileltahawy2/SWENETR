import { describe, expect, test } from "bun:test";
import { FX_RATE_SCALE } from "../src/lib/commerce/currency-conversion";
import { convertTahawy, convertTahawyExact } from "../src/lib/commerce/tahawy-fx-conversion";

describe("convertTahawy", () => {
  test("converts TAHAWY across currencies using the major-unit quote convention", () => {
    expect(convertTahawy({
      amountTahawy: 100n * 100_000_000n,
      sourceCurrency: "USD",
      targetCurrency: "EGP",
      rateScaled: 5_000_000_000n,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toBe(5_000n * 100_000_000n);
  });

  test("preserves fractional target TAHAWY as an exact carry remainder", () => {
    const result = convertTahawyExact({
      amountTahawy: 1n,
      sourceCurrency: "USD",
      targetCurrency: "EUR",
      rateScaled: 50_000_000n,
      sourceMinorDigits: 0,
      targetMinorDigits: 0,
    });
    expect(result).toEqual({
      amountTahawy: 0n,
      remainderNumerator: 50_000_000n,
      remainderDenominator: 100_000_000n,
    });
    expect(result.remainderNumerator + result.amountTahawy * result.remainderDenominator)
      .toBe(50_000_000n);
  });

  test("conserves exact conversion numerator across whole units and fractional carry", () => {
    const cases = [
      { amountTahawy: 123_456_789n, sourceCurrency: "USD", targetCurrency: "JPY", rateScaled: 151_234_567n, sourceMinorDigits: 2, targetMinorDigits: 0 },
      { amountTahawy: 987_654_321n, sourceCurrency: "JPY", targetCurrency: "KWD", rateScaled: 125_000_000n, sourceMinorDigits: 0, targetMinorDigits: 3 },
      { amountTahawy: 1n, sourceCurrency: "EUR", targetCurrency: "USD", rateScaled: 33_333_333n, sourceMinorDigits: 3, targetMinorDigits: 2 },
    ] as const;

    for (const input of cases) {
      const result = convertTahawyExact(input);
      const numerator = input.amountTahawy * input.rateScaled * 10n ** BigInt(input.targetMinorDigits);
      const denominator = FX_RATE_SCALE * 10n ** BigInt(input.sourceMinorDigits);
      expect(result.remainderDenominator).toBe(denominator);
      expect(result.remainderNumerator).toBeGreaterThanOrEqual(0n);
      expect(result.remainderNumerator).toBeLessThan(denominator);
      expect(result.amountTahawy * denominator + result.remainderNumerator).toBe(numerator);
    }
  });

  test("keeps very large internal amounts exact with BigInt", () => {
    const amount = 9_007_199_254_740_991n * 100_000_000n + 123n;
    expect(convertTahawy({
      amountTahawy: amount,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      rateScaled: FX_RATE_SCALE,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toBe(amount);
  });

  test("rounds internal TAHAWY conversion using the requested rule", () => {
    const tie = {
      amountTahawy: 1n,
      sourceCurrency: "USD",
      targetCurrency: "EUR",
      rateScaled: 50_000_000n,
      sourceMinorDigits: 0,
      targetMinorDigits: 0,
    } as const;
    expect(convertTahawy({ ...tie, roundingRule: "half_up" })).toBe(1n);
    expect(convertTahawy({ ...tie, roundingRule: "half_even" })).toBe(0n);
    expect(convertTahawy({ ...tie, roundingRule: "down" })).toBe(0n);
  });

  test("uses half-even parity at exact ties and rounds values above half upward", () => {
    const base = {
      amountTahawy: 1n,
      sourceCurrency: "USD",
      targetCurrency: "EUR",
      sourceMinorDigits: 0,
      targetMinorDigits: 0,
    } as const;

    // A quotient of one is odd, so a tie rounds up to the even integer two.
    expect(convertTahawy({ ...base, rateScaled: 150_000_000n, roundingRule: "half_even" })).toBe(2n);
    // A value above one half rounds up for every supported rounding mode except "down".
    expect(convertTahawy({ ...base, rateScaled: 151_000_000n, roundingRule: "half_even" })).toBe(2n);
    expect(convertTahawy({ ...base, rateScaled: 151_000_000n, roundingRule: "down" })).toBe(1n);
  });

  test("preserves zero balances exactly across currencies", () => {
    expect(convertTahawy({
      amountTahawy: 0n,
      sourceCurrency: "USD",
      targetCurrency: "EGP",
      rateScaled: 3_000_000_000n,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toBe(0n);
  });

  test("accounts for different source and target minor-unit precision", () => {
    expect(convertTahawy({
      amountTahawy: 3n * 100_000_000n,
      sourceCurrency: "JPY",
      targetCurrency: "KWD",
      rateScaled: 125_000_000n,
      sourceMinorDigits: 0,
      targetMinorDigits: 3,
    })).toBe(3_750n * 100_000_000n);
  });

  test("requires identity quote and precision for same-currency conversion", () => {
    expect(() => convertTahawy({
      amountTahawy: 100n,
      sourceCurrency: "EGP",
      targetCurrency: "EGP",
      rateScaled: 99_000_000n,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    })).toThrow(RangeError);
  });

  test("rejects invalid inputs and rounding modes", () => {
    const base = {
      amountTahawy: 1n,
      sourceCurrency: "USD",
      targetCurrency: "EUR",
      rateScaled: 100_000_000n,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
    } as const;
    expect(() => convertTahawy({ ...base, amountTahawy: -1n })).toThrow(RangeError);
    expect(() => convertTahawy({ ...base, sourceCurrency: "usd" })).toThrow(TypeError);
    expect(() => convertTahawy({ ...base, rateScaled: 0n })).toThrow(RangeError);
    expect(() => convertTahawy({ ...base, sourceMinorDigits: 5 })).toThrow(RangeError);
    expect(() => convertTahawy({ ...base, roundingRule: "bankers" as never })).toThrow(TypeError);
    expect(() => convertTahawyExact({ ...base, roundingRule: "bankers" as never })).toThrow(TypeError);
  });
});
