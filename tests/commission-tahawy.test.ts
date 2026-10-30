import { describe, expect, test } from "bun:test";
import {
  TAHAWY_PER_MINOR_UNIT,
  calculateCommissionTahawy,
  calculateCommissionPolicyTahawy,
  minorUnitsToTahawy,
  settleTahawy,
  splitCommissionTahawy,
} from "../src/lib/commerce/commission-tahawy";

describe("TAHAWY commission arithmetic", () => {
  test("converts the smallest currency unit exactly", () => {
    expect(minorUnitsToTahawy(1n)).toBe(100_000_000n);
    expect(minorUnitsToTahawy(0n)).toBe(0n);
    expect(() => minorUnitsToTahawy(-1n)).toThrow(RangeError);
  });

  test("calculates 1% and splits a 1,000 EGP sale into 5/2/2/1 EGP", () => {
    // EGP 1,000 = 100,000 piastres; 1% = 1,000 piastres.
    const commission = calculateCommissionTahawy(100_000n);
    expect(commission).toBe(1_000n * TAHAWY_PER_MINOR_UNIT);
    expect(splitCommissionTahawy(commission)).toMatchObject({
      commissionTahawy: 100_000_000_000n,
      projectTahawy: 50_000_000_000n,
      referralTreeTahawy: 20_000_000_000n,
      transactionReferralTahawy: 20_000_000_000n,
      associationTahawy: 10_000_000_000n,
    });
  });

  test("conserves even odd TAHAWY values without losing precision", () => {
    for (let amount = 0n; amount <= 1_000n; amount += 1n) {
      const split = splitCommissionTahawy(amount);
      expect(split.projectTahawy + split.referralTreeTahawy + split.transactionReferralTahawy + split.associationTahawy).toBe(amount);
    }
  });

  test("preserves fractions until a full smallest currency unit is reached", () => {
    const first = settleTahawy(99_999_999n);
    expect(first).toEqual({ settledMinorUnits: 0n, remainderTahawy: 99_999_999n });
    const accumulated = first.remainderTahawy + 1n;
    expect(settleTahawy(accumulated)).toEqual({ settledMinorUnits: 1n, remainderTahawy: 0n });
  });

  test("conserves TAHAWY for many sale amounts and rejects negative values", () => {
    for (let grossMinor = 0n; grossMinor <= 10_000n; grossMinor += 1n) {
      const commission = calculateCommissionTahawy(grossMinor);
      const split = splitCommissionTahawy(commission);
      expect(split.projectTahawy + split.referralTreeTahawy + split.transactionReferralTahawy + split.associationTahawy).toBe(commission);
    }
    expect(() => calculateCommissionTahawy(-1n)).toThrow(RangeError);
    expect(() => splitCommissionTahawy(-1n)).toThrow(RangeError);
    expect(() => settleTahawy(-1n)).toThrow(RangeError);
  });
});


test("new commission policy rates accrue exact ordinary-sale and auction TAHAWY", () => {
  // EGP 1,000 = 100,000 piastres; 2.5% = 2,500 piastres.
  expect(calculateCommissionPolicyTahawy(100_000n, 250))
    .toBe(2_500n * TAHAWY_PER_MINOR_UNIT);
  // The auction's 10% commission is kept exact in the same source-currency context.
  expect(calculateCommissionPolicyTahawy(100_000n, 1_000))
    .toBe(10_000n * TAHAWY_PER_MINOR_UNIT);
  expect(() => calculateCommissionPolicyTahawy(-1n, 250)).toThrow(RangeError);
  expect(() => calculateCommissionPolicyTahawy(100n, 100)).toThrow(RangeError);
});
