import { describe, expect, test } from "bun:test";
import { calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";

describe("owner-approved 50/20/20/10 commission components", () => {
  test("splits a 10 EGP commission into 5/2/2/1 EGP", () => {
    expect(calculateFixedCommissionComponents(1_000)).toEqual({
      commissionMinor: 1_000,
      projectShareMinor: 500,
      referralTreeShareMinor: 200,
      transactionReferralShareMinor: 200,
      associationPoolMinor: 100,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
  });

  test("conserves every minor unit without changing the project priority", () => {
    for (let commissionMinor = 0; commissionMinor <= 10_000; commissionMinor += 1) {
      const result = calculateFixedCommissionComponents(commissionMinor);
      expect(
        result.projectShareMinor + result.referralTreeShareMinor +
        result.transactionReferralShareMinor + result.associationPoolMinor,
      ).toBe(commissionMinor);
      expect(result.projectShareMinor).toBeGreaterThanOrEqual(0);
      expect(result.projectShareMinor).toBeLessThanOrEqual(commissionMinor);
      for (const amount of [
        result.projectShareMinor, result.referralTreeShareMinor,
        result.transactionReferralShareMinor, result.associationPoolMinor,
      ]) {
        expect(Number.isSafeInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test("keeps project at exactly 50 when the commission is divisible by 100", () => {
    for (let commissionMinor = 0; commissionMinor <= 100_000; commissionMinor += 100) {
      const result = calculateFixedCommissionComponents(commissionMinor);
      expect(result.projectShareMinor).toBe(commissionMinor / 2);
      expect(result.referralTreeShareMinor).toBe(commissionMinor / 5);
      expect(result.transactionReferralShareMinor).toBe(commissionMinor / 5);
      expect(result.associationPoolMinor).toBe(commissionMinor / 10);
    }
  });

  test("rejects invalid commission amounts", () => {
    expect(() => calculateFixedCommissionComponents(-1)).toThrow(RangeError);
    expect(() => calculateFixedCommissionComponents(1.5)).toThrow(RangeError);
    expect(() => calculateFixedCommissionComponents(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });


  test("uses deterministic component-order tie breaks for indivisible minor units", () => {
    expect(calculateFixedCommissionComponents(1)).toEqual({
      commissionMinor: 1,
      projectShareMinor: 1,
      referralTreeShareMinor: 0,
      transactionReferralShareMinor: 0,
      associationPoolMinor: 0,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    expect(calculateFixedCommissionComponents(3)).toEqual({
      commissionMinor: 3,
      projectShareMinor: 1,
      referralTreeShareMinor: 1,
      transactionReferralShareMinor: 1,
      associationPoolMinor: 0,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
  });

  test("conserves the maximum safe integer commission with exact BigInt apportionment", () => {
    const commissionMinor = Number.MAX_SAFE_INTEGER;
    const result = calculateFixedCommissionComponents(commissionMinor);
    expect(
      result.projectShareMinor + result.referralTreeShareMinor +
      result.transactionReferralShareMinor + result.associationPoolMinor,
    ).toBe(commissionMinor);
    for (const amount of [
      result.projectShareMinor,
      result.referralTreeShareMinor,
      result.transactionReferralShareMinor,
      result.associationPoolMinor,
    ]) {
      expect(Number.isSafeInteger(amount)).toBe(true);
      expect(amount).toBeGreaterThanOrEqual(0);
    }
    expect(result.ruleVersion).toBe("commission-split-v2-50-20-20-10");
  });
});
