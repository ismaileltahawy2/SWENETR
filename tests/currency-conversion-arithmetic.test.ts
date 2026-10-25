import { describe, expect, test } from "bun:test";
import { calculateTargetMinorUnits } from "../src/lib/commerce/currency-conversion-arithmetic";

const rateScale = 100_000_000n;

describe("calculateTargetMinorUnits", () => {
  test("converts between two-decimal currencies using exact integer arithmetic", () => {
    expect(calculateTargetMinorUnits({
      sourceAmountMinor: 1000n, sourceMinorDigits: 2, targetMinorDigits: 2,
      rateScaled: 5_000_000_000n, rateScale,
    })).toBe(50000n);
  });

  test("accounts for different source and target currency precision", () => {
    // 1 JPY at 0 decimals * 0.0067 USD/JPY => 0.67 cents, half-up to 1 cent.
    expect(calculateTargetMinorUnits({
      sourceAmountMinor: 1n, sourceMinorDigits: 0, targetMinorDigits: 2,
      rateScaled: 670_000n, rateScale,
    })).toBe(1n);
    // 1.00 USD at 2 decimals * 150 JPY/USD => 150 JPY (zero decimals).
    expect(calculateTargetMinorUnits({
      sourceAmountMinor: 100n, sourceMinorDigits: 2, targetMinorDigits: 0,
      rateScaled: 15_000_000_000n, rateScale,
    })).toBe(150n);
  });

  test("rounds exact half ties up", () => {
    expect(calculateTargetMinorUnits({
      sourceAmountMinor: 1n, sourceMinorDigits: 0, targetMinorDigits: 0,
      rateScaled: 150_000_000n, rateScale,
    })).toBe(2n);
  });

  test("rounds below-half down and above-half up without floating-point arithmetic", () => {
    const base = { sourceAmountMinor: 1n, sourceMinorDigits: 0, targetMinorDigits: 0, rateScale };
    expect(calculateTargetMinorUnits({ ...base, rateScaled: 149_999_999n, rateScale })).toBe(1n);
    expect(calculateTargetMinorUnits({ ...base, rateScaled: 150_000_001n, rateScale })).toBe(2n);
  });

  test("preserves zero source amounts even with a valid non-identity rate", () => {
    expect(calculateTargetMinorUnits({
      sourceAmountMinor: 0n, sourceMinorDigits: 2, targetMinorDigits: 3,
      rateScaled: 7_250_000_000n, rateScale,
    })).toBe(0n);
  });

  test("rejects negative amounts, unsupported precision, invalid rate, and invalid scale", () => {
    const base = { sourceAmountMinor: 1n, sourceMinorDigits: 2, targetMinorDigits: 2, rateScaled: 100_000_000n, rateScale };
    expect(() => calculateTargetMinorUnits({ ...base, sourceAmountMinor: -1n })).toThrow(/Source amount/);
    expect(() => calculateTargetMinorUnits({ ...base, targetMinorDigits: 5 })).toThrow(/targetMinorDigits/);
    expect(() => calculateTargetMinorUnits({ ...base, rateScaled: 0n })).toThrow(/invalid rate or scale/);
    expect(() => calculateTargetMinorUnits({ ...base, rateScaled: 1n << 63n })).toThrow(/invalid rate or scale/);
    expect(() => calculateTargetMinorUnits({ ...base, rateScale: 1n })).toThrow(/invalid rate or scale/);
  });

  test("accepts the maximum signed 64-bit source amount when the conversion remains in range", () => {
    const max = (1n << 63n) - 1n;
    expect(calculateTargetMinorUnits({
      sourceAmountMinor: max, sourceMinorDigits: 2, targetMinorDigits: 2,
      rateScaled: rateScale, rateScale,
    })).toBe(max);
  });

  test("rejects source amounts above the signed 64-bit database range", () => {
    expect(() => calculateTargetMinorUnits({
      sourceAmountMinor: 1n << 63n, sourceMinorDigits: 2, targetMinorDigits: 2,
      rateScaled: rateScale, rateScale,
    })).toThrow(/Source amount/);
  });

  test("rejects target amounts outside the signed 64-bit database range", () => {
    expect(() => calculateTargetMinorUnits({
      sourceAmountMinor: (1n << 63n) - 1n, sourceMinorDigits: 0, targetMinorDigits: 4,
      rateScaled: 100_000_000n, rateScale,
    })).toThrow(/Target amount/);
  });

  test("accepts the exact SQLite signed-integer ceiling as a converted target amount", () => {
    const maxSqliteInteger = (1n << 63n) - 1n;
    expect(calculateTargetMinorUnits({
      sourceAmountMinor: maxSqliteInteger,
      sourceMinorDigits: 2,
      targetMinorDigits: 2,
      rateScaled: rateScale,
      rateScale,
    })).toBe(maxSqliteInteger);
  });

  test("rejects a conversion that rounds or scales beyond the SQLite signed-integer ceiling", () => {
    const maxSqliteInteger = (1n << 63n) - 1n;
    expect(() => calculateTargetMinorUnits({
      sourceAmountMinor: maxSqliteInteger,
      sourceMinorDigits: 0,
      targetMinorDigits: 0,
      rateScaled: rateScale + 1n,
      rateScale,
    })).toThrow(/Target amount is outside the supported database integer range/);
  });

});