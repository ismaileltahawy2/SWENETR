import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  TAHAWY_PER_MINOR_UNIT,
  calculateCommissionTahawy,
  calculateCurrentCommissionTahawy,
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

  test("retains the deprecated 1% TAHAWY calculation for historical compatibility only", () => {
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

  test("calculates the owner-approved 2.5% rate exactly in TAHAWY", () => {
    const commission = calculateCurrentCommissionTahawy(100_000n);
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
});


test("current TAHAWY rate and split carry independently versioned 250bp and 50/20/20/10 rules", () => {
  const source = readFileSync(
    join(process.cwd(), "src/lib/commerce/commission-tahawy.ts"),
    "utf8",
  );
  expect(source).toContain('CURRENT_TAHAWY_COMMISSION_RATE_VERSION = "commission-tahawy-v2-250bp"');
  expect(source).toContain('TAHAWY_COMMISSION_RULE_VERSION = "commission-tahawy-v1-50-20-20-10"');
  expect(source).toContain("CURRENT_COMMISSION_RATE_BASIS_POINTS_TAHAWY = 2_500_000n");
  expect(source).toContain("TAHAWY_PER_MINOR_UNIT = 100_000_000n");
  expect(source).toContain("return grossMinor * CURRENT_COMMISSION_RATE_BASIS_POINTS_TAHAWY");
});
