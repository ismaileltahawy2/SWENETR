import { describe, expect, test } from "bun:test";
import { calculateIndicativeFxDisplayMinorAmount } from "../src/lib/commerce/fx-display-minor-amount";

describe("exact indicative FX display minor-unit arithmetic", () => {
  test("converts EGP minor units using target major units per one EGP", () => {
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: 10_000n,
      targetMinorDigits: 2,
      rateNumerator: 1n,
      rateDenominator: 50n,
    })).toBe(2_000n);
  });

  test("supports zero-digit target currencies without inventing decimals", () => {
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: 10_000n,
      targetMinorDigits: 0,
      rateNumerator: 1n,
      rateDenominator: 50n,
    })).toBe(20n);
  });

  test("supports three-digit target currencies", () => {
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: 10_000n,
      targetMinorDigits: 3,
      rateNumerator: 1n,
      rateDenominator: 50n,
    })).toBe(20_000n);
  });

  test("uses integer half-up rounding at the target display precision", () => {
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: 1n,
      targetMinorDigits: 2,
      rateNumerator: 1n,
      rateDenominator: 200n,
    })).toBe(1n);
  });

  test("preserves amounts larger than JavaScript safe integers", () => {
    const source = 9_007_199_254_740_993n;
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: source,
      targetMinorDigits: 2,
      rateNumerator: 1n,
      rateDenominator: 1n,
    })).toBe(source);
  });

  test("fails closed for malformed or out-of-range arithmetic inputs", () => {
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: -1n,
      targetMinorDigits: 2,
      rateNumerator: 1n,
      rateDenominator: 1n,
    })).toBeNull();
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: 1n,
      targetMinorDigits: 4,
      rateNumerator: 1n,
      rateDenominator: 1n,
    })).toBeNull();
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: 1n,
      targetMinorDigits: 2,
      rateNumerator: 0n,
      rateDenominator: 1n,
    })).toBeNull();
    expect(calculateIndicativeFxDisplayMinorAmount({
      sourceAmountMinor: 1n,
      targetMinorDigits: 2,
      rateNumerator: 1n,
      rateDenominator: 0n,
    })).toBeNull();
  });
});
