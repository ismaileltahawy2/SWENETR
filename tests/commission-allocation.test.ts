import { describe, expect, test } from "bun:test";
import {
  calculateCommissionAllocation,
  distributeAssociationPool,
  splitReferralShareForDualAttribution,
} from "../src/lib/commerce/commission-allocation";

describe("SWENETR 1% commission allocation", () => {
  test("splits a 1,000 EGP sale into 5 EGP project, 4 EGP referral and 1 EGP association", () => {
    expect(calculateCommissionAllocation(100_000)).toEqual({
      grossMinor: 100_000, commissionMinor: 1_000, projectShareMinor: 500,
      referralShareMinor: 400, associationPoolMinor: 100,
      ruleVersion: "commission-split-v1-50-40-10",
    });
  });

  test("uses integer minor units and conserves odd commission amounts", () => {
    for (let grossMinor = 0; grossMinor <= 100_000; grossMinor += 1) {
      const allocation = calculateCommissionAllocation(grossMinor);
      expect(allocation.projectShareMinor + allocation.referralShareMinor + allocation.associationPoolMinor).toBe(allocation.commissionMinor);
      for (const amount of [allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor]) {
        expect(Number.isSafeInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test("rejects negative, fractional and unsafe monetary inputs", () => {
    expect(() => calculateCommissionAllocation(-1)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(1.5)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });
});

describe("dual referral attribution split", () => {
  test("splits the referral bucket evenly when both mechanisms qualify", () => {
    expect(splitReferralShareForDualAttribution(400, true, true)).toEqual({
      generationTreeMinor: 200,
      merchantRerouteMinor: 200,
      roundingRemainderMinor: 0,
    });
  });

  test("conserves an odd minor unit and exposes the deterministic rounding difference", () => {
    const split = splitReferralShareForDualAttribution(101, true, true);
    expect(split.generationTreeMinor + split.merchantRerouteMinor).toBe(101);
    expect(split.generationTreeMinor).toBe(51);
    expect(split.merchantRerouteMinor).toBe(50);
    expect(split.roundingRemainderMinor).toBe(1);
  });

  test("refuses a dual split unless both mechanisms qualify", () => {
    expect(() => splitReferralShareForDualAttribution(100, true, false)).toThrow("both mechanisms");
    expect(() => splitReferralShareForDualAttribution(100, false, true)).toThrow("both mechanisms");
  });

  test("rejects invalid referral bucket amounts", () => {
    expect(() => splitReferralShareForDualAttribution(-1, true, true)).toThrow(RangeError);
    expect(() => splitReferralShareForDualAttribution(1.5, true, true)).toThrow(RangeError);
  });
});

describe("equal merchant association distribution", () => {
  test("splits one EGP equally among 20 distinct merchants (5 piastres each)", () => {
    const candidates = Array.from({ length: 20 }, (_, i) => `merchant-${String(i + 1).padStart(2, "0")}`);
    const distribution = distributeAssociationPool(100, "selling-merchant", candidates);
    expect(distribution.rewards).toHaveLength(20);
    expect(distribution.rewards.every((reward) => reward.amountMinor === 5)).toBe(true);
    expect(distribution.undistributedMinor).toBe(0);
    expect(distribution.rewards.reduce((sum, reward) => sum + reward.amountMinor, 0)).toBe(100);
  });

  test("excludes the seller and deduplicates multiple listings for one merchant", () => {
    const distribution = distributeAssociationPool(100, "seller", ["seller", "merchant-b", "merchant-a", "merchant-a", "merchant-b"]);
    expect(distribution.eligibleMerchantIds).toEqual(["merchant-a", "merchant-b"]);
    expect(distribution.rewards).toEqual([{ merchantId: "merchant-a", amountMinor: 50 }, { merchantId: "merchant-b", amountMinor: 50 }]);
    expect(distribution.undistributedMinor).toBe(0);
  });

  test("keeps the entire pool undistributed when no eligible merchants exist", () => {
    expect(distributeAssociationPool(100, "seller", [])).toEqual({
      eligibleMerchantIds: [], rewardPerMerchantMinor: 0, rewards: [], undistributedMinor: 100,
    });
  });

  test("keeps indivisible minor-unit remainder visible rather than losing it", () => {
    const distribution = distributeAssociationPool(101, "seller", ["merchant-a", "merchant-b"]);
    expect(distribution.rewards).toEqual([{ merchantId: "merchant-a", amountMinor: 50 }, { merchantId: "merchant-b", amountMinor: 50 }]);
    expect(distribution.undistributedMinor).toBe(1);
    expect(distribution.rewards.reduce((sum, reward) => sum + reward.amountMinor, 0) + distribution.undistributedMinor).toBe(101);
  });

  test("rejects invalid pool values and missing seller identity", () => {
    expect(() => distributeAssociationPool(-1, "seller", ["merchant-a"])).toThrow(RangeError);
    expect(() => distributeAssociationPool(100, " ", ["merchant-a"])).toThrow(TypeError);
  });
});

test("preserves exact allocation for the largest safe gross minor-unit amount", () => {
  const grossMinor = Number.MAX_SAFE_INTEGER;
  const allocation = calculateCommissionAllocation(grossMinor);
  const expectedCommission = Number((BigInt(grossMinor) * 100n + 5_000n) / 10_000n);
  expect(allocation.commissionMinor).toBe(expectedCommission);
  expect(allocation.projectShareMinor + allocation.referralShareMinor + allocation.associationPoolMinor).toBe(expectedCommission);
  expect(allocation.projectShareMinor).toBeGreaterThan(0);
  expect(allocation.referralShareMinor).toBeGreaterThan(0);
  expect(allocation.associationPoolMinor).toBeGreaterThan(0);
  for (const amount of [allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor]) {
    expect(Number.isSafeInteger(amount)).toBe(true);
  }
});
