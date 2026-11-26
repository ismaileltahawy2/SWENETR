import { describe, expect, test } from "bun:test";
import {
  TAHAWY_PER_MINOR_UNIT,
  calculateCommissionTahawy,
  minorUnitsToTahawy,
  settleTahawy,
  splitCommissionTahawy,
  splitCommissionPayersTahawy,
} from "../src/lib/commerce/commission-tahawy";

describe("TAHAWY commission arithmetic", () => {
  test("converts the smallest currency unit exactly", () => {
    expect(minorUnitsToTahawy(1n)).toBe(100_000_000n);
    expect(minorUnitsToTahawy(0n)).toBe(0n);
    expect(() => minorUnitsToTahawy(-1n)).toThrow(RangeError);
  });

  test("calculates 2.5% and splits a 1,000 EGP sale into 12.5/5/5/2.5 EGP", () => {
    // EGP 1,000 = 100,000 piastres; 2.5% = 2,500 piastres.
    const commission = calculateCommissionTahawy(100_000n);
    expect(commission).toBe(2_500n * TAHAWY_PER_MINOR_UNIT);
    expect(splitCommissionTahawy(commission)).toMatchObject({
      commissionTahawy: 250_000_000_000n,
      projectTahawy: 125_000_000_000n,
      referralTreeTahawy: 50_000_000_000n,
      transactionReferralTahawy: 50_000_000_000n,
      associationTahawy: 25_000_000_000n,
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

  test("splits commission equally in TAHAWY and sends only indivisible TAHAWY to Budget Surplus", () => {
    expect(splitCommissionPayersTahawy(100n)).toEqual({
      commissionTahawy: 100n,
      buyerCommissionTahawy: 50n,
      sellerCommissionTahawy: 50n,
      budgetSurplusRemainderTahawy: 0n,
      ruleVersion: "commission-payer-split-v2-tahawy-equal",
    });
    expect(splitCommissionPayersTahawy(101n)).toEqual({
      commissionTahawy: 101n,
      buyerCommissionTahawy: 50n,
      sellerCommissionTahawy: 50n,
      budgetSurplusRemainderTahawy: 1n,
      ruleVersion: "commission-payer-split-v2-tahawy-equal",
    });
    expect(splitCommissionPayersTahawy(1n)).toEqual({
      commissionTahawy: 1n,
      buyerCommissionTahawy: 0n,
      sellerCommissionTahawy: 0n,
      budgetSurplusRemainderTahawy: 1n,
      ruleVersion: "commission-payer-split-v2-tahawy-equal",
    });
    for (let amount = 0n; amount <= 10_000n; amount += 1n) {
      const split = splitCommissionPayersTahawy(amount);
      expect(
        split.buyerCommissionTahawy
        + split.sellerCommissionTahawy
        + split.budgetSurplusRemainderTahawy,
      ).toBe(amount);
      expect(split.buyerCommissionTahawy).toBe(split.sellerCommissionTahawy);
      expect(split.budgetSurplusRemainderTahawy).toBe(amount % 2n);
    }
    expect(() => splitCommissionPayersTahawy(-1n)).toThrow(RangeError);
  });
});
