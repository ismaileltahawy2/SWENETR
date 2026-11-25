import { describe, expect, test } from "bun:test";
import {
  calculateCommissionMinor,
  calculateFixedCommissionComponents,
  distributeAssociationPool,
} from "../src/lib/commerce/commission-allocation";

describe("SWENETR 2.5% commission calculation", () => {
  test("calculates the gross commission independently from the approved split", () => {
    expect(calculateCommissionMinor(100_000)).toBe(2_500);
    expect(calculateCommissionMinor(20)).toBe(1);
    expect(calculateCommissionMinor(19)).toBe(0);
    expect(() => calculateCommissionMinor(-1)).toThrow(RangeError);
  });

  test("rounds the 2.5% fee to the nearest minor unit with half-up ties", () => {
    expect(calculateCommissionMinor(19)).toBe(0);
    expect(calculateCommissionMinor(20)).toBe(1);
    expect(calculateCommissionMinor(59)).toBe(1);
    expect(calculateCommissionMinor(60)).toBe(2);
  });

  test("rejects non-finite, negative, fractional and unsafe gross amounts", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => calculateCommissionMinor(value)).toThrow(RangeError);
    }
  });

  test("conserves the fee across the approved 50/20/20/10 components", () => {
    for (let grossMinor = 0; grossMinor <= 100_000; grossMinor += 1) {
      const fee = calculateCommissionMinor(grossMinor);
      const allocation = calculateFixedCommissionComponents(fee);
      expect(allocation.projectShareMinor + allocation.referralTreeShareMinor +
        allocation.transactionReferralShareMinor + allocation.associationPoolMinor).toBe(fee);
      expect(allocation.ruleVersion).toBe("commission-split-v2-50-20-20-10");
    }
  });

  test("calculates 1,000 EGP gross as 25 EGP commission and 12.50/5/5/2.50 EGP shares", () => {
    const fee = calculateCommissionMinor(100_000);
    expect(fee).toBe(2_500);
    expect(calculateFixedCommissionComponents(fee)).toEqual({
      commissionMinor: 2_500,
      projectShareMinor: 1_250,
      referralTreeShareMinor: 500,
      transactionReferralShareMinor: 500,
      associationPoolMinor: 250,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
  });

  test("preserves exact arithmetic at the largest accepted gross amount", () => {
    const fee = calculateCommissionMinor(Number.MAX_SAFE_INTEGER);
    const allocation = calculateFixedCommissionComponents(fee);
    expect(allocation.projectShareMinor + allocation.referralTreeShareMinor +
      allocation.transactionReferralShareMinor + allocation.associationPoolMinor).toBe(fee);
    for (const amount of [allocation.projectShareMinor, allocation.referralTreeShareMinor,
      allocation.transactionReferralShareMinor, allocation.associationPoolMinor]) {
      expect(Number.isSafeInteger(amount)).toBe(true);
    }
  });
});

describe("owner-approved four-component 50/20/20/10 commission split", () => {
  test("splits a 2,500-minor-unit commission into 1,250/500/500/250", () => {
    expect(calculateFixedCommissionComponents(2_500)).toEqual({
      commissionMinor: 2_500,
      projectShareMinor: 1_250,
      referralTreeShareMinor: 500,
      transactionReferralShareMinor: 500,
      associationPoolMinor: 250,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
  });

  test("conserves every commission minor unit across zero, odd, and varied amounts", () => {
    for (let commissionMinor = 0; commissionMinor <= 10_000; commissionMinor += 1) {
      const allocation = calculateFixedCommissionComponents(commissionMinor);
      expect(
        allocation.projectShareMinor +
          allocation.referralTreeShareMinor +
          allocation.transactionReferralShareMinor +
          allocation.associationPoolMinor,
      ).toBe(commissionMinor);
      expect(allocation.ruleVersion).toBe("commission-split-v2-50-20-20-10");
      for (const amount of [
        allocation.projectShareMinor,
        allocation.referralTreeShareMinor,
        allocation.transactionReferralShareMinor,
        allocation.associationPoolMinor,
      ]) {
        expect(Number.isSafeInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test("assigns odd minor-unit remainders deterministically and rejects invalid inputs", () => {
    expect(calculateFixedCommissionComponents(1)).toEqual({
      commissionMinor: 1,
      projectShareMinor: 1,
      referralTreeShareMinor: 0,
      transactionReferralShareMinor: 0,
      associationPoolMinor: 0,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    expect(() => calculateFixedCommissionComponents(-1)).toThrow(RangeError);
    expect(() => calculateFixedCommissionComponents(1.5)).toThrow(RangeError);
    expect(() =>
      calculateFixedCommissionComponents(Number.MAX_SAFE_INTEGER + 1),
    ).toThrow(RangeError);
  });

  test("conserves the maximum safe integer without floating-point allocation drift", () => {
    const amount = Number.MAX_SAFE_INTEGER;
    const allocation = calculateFixedCommissionComponents(amount);
    expect(
      allocation.projectShareMinor +
        allocation.referralTreeShareMinor +
        allocation.transactionReferralShareMinor +
        allocation.associationPoolMinor,
    ).toBe(amount);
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
    const distribution = distributeAssociationPool(100, "seller", [
      "seller",
      "merchant-b",
      "merchant-a",
      "merchant-a",
      "merchant-b",
    ]);
    expect(distribution.eligibleMerchantIds).toEqual(["merchant-a", "merchant-b"]);
    expect(distribution.rewards).toEqual([
      { merchantId: "merchant-a", amountMinor: 50 },
      { merchantId: "merchant-b", amountMinor: 50 },
    ]);
    expect(distribution.undistributedMinor).toBe(0);
  });

  test("keeps the entire pool reserved when no eligible merchants exist", () => {
    expect(distributeAssociationPool(100, "seller", [])).toEqual({
      eligibleMerchantIds: [],
      rewardPerMerchantMinor: 0,
      rewards: [],
      undistributedMinor: 100,
    });
  });

  test("keeps indivisible minor-unit remainder visible rather than losing it", () => {
    const distribution = distributeAssociationPool(101, "seller", ["merchant-a", "merchant-b"]);
    expect(distribution.rewards).toEqual([
      { merchantId: "merchant-a", amountMinor: 50 },
      { merchantId: "merchant-b", amountMinor: 50 },
    ]);
    expect(distribution.undistributedMinor).toBe(1);
    expect(
      distribution.rewards.reduce((sum, reward) => sum + reward.amountMinor, 0) +
        distribution.undistributedMinor,
    ).toBe(101);
  });

  test("conserves every association-pool unit across varied pool sizes and merchant counts", () => {
    for (let poolMinor = 0; poolMinor <= 500; poolMinor += 1) {
      for (let merchantCount = 0; merchantCount <= 20; merchantCount += 1) {
        const candidates = Array.from(
          { length: merchantCount },
          (_, index) => `merchant-${String(index).padStart(2, "0")}`,
        );
        const distribution = distributeAssociationPool(poolMinor, "seller", [
          ...candidates,
          ...candidates.slice(0, 3),
          "seller",
        ]);
        const rewarded = distribution.rewards.reduce((sum, reward) => sum + reward.amountMinor, 0);
        expect(rewarded + distribution.undistributedMinor).toBe(poolMinor);
        expect(new Set(distribution.eligibleMerchantIds).size).toBe(
          distribution.eligibleMerchantIds.length,
        );
        expect(distribution.eligibleMerchantIds).not.toContain("seller");
        expect(distribution.rewards.every((reward) => reward.amountMinor >= 0)).toBe(true);
      }
    }
  });

  test("rejects invalid pool values and non-canonical seller identities", () => {
    expect(() => distributeAssociationPool(-1, "seller", ["merchant-a"])).toThrow(RangeError);
    expect(() => distributeAssociationPool(100, "", ["merchant-a"])).toThrow(TypeError);
    expect(() => distributeAssociationPool(100, "   ", ["merchant-a"])).toThrow(TypeError);
    expect(() => distributeAssociationPool(100, " seller ", ["seller"])).toThrow(TypeError);
  });

  test("does not allocate an association reward to blank, duplicate, seller, or malformed identities", () => {
    const candidates = [
      "merchant-a",
      "merchant-a",
      "",
      "   ",
      "seller",
      " seller ",
      " merchant-a ",
      null,
      42,
    ] as unknown as string[];

    expect(distributeAssociationPool(100, "seller", candidates)).toEqual({
      eligibleMerchantIds: ["merchant-a"],
      rewardPerMerchantMinor: 100,
      rewards: [{ merchantId: "merchant-a", amountMinor: 100 }],
      undistributedMinor: 0,
    });
  });
});


test("conserves an association pool at the largest accepted safe integer", () => {
  const poolMinor = Number.MAX_SAFE_INTEGER;
  const distribution = distributeAssociationPool(poolMinor, "seller", [
    "merchant-c",
    "merchant-a",
    "merchant-b",
  ]);
  const rewardedMinor = distribution.rewards.reduce((sum, reward) => sum + reward.amountMinor, 0);

  expect(distribution.eligibleMerchantIds).toEqual(["merchant-a", "merchant-b", "merchant-c"]);
  expect(distribution.rewards.every((reward) => Number.isSafeInteger(reward.amountMinor))).toBe(true);
  expect(Number.isSafeInteger(distribution.undistributedMinor)).toBe(true);
  expect(rewardedMinor + distribution.undistributedMinor).toBe(poolMinor);
  expect(distribution.undistributedMinor).toBe(1);
});


describe("owner-approved fixed 50/20/20/10 commission components", () => {
  test("allocates a 1,000 EGP sale as project 12.50 EGP, tree 5 EGP, transaction referral 5 EGP, Association 2.50 EGP", () => {
    const commissionMinor = calculateCommissionMinor(100_000);
    expect(calculateFixedCommissionComponents(commissionMinor)).toEqual({
      commissionMinor: 2_500,
      projectShareMinor: 1_250,
      referralTreeShareMinor: 500,
      transactionReferralShareMinor: 500,
      associationPoolMinor: 250,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
  });

  test("conserves every minor unit and rejects invalid inputs", () => {
    for (let commissionMinor = 0; commissionMinor <= 20_000; commissionMinor += 1) {
      const allocation = calculateFixedCommissionComponents(commissionMinor);
      expect(allocation.projectShareMinor + allocation.referralTreeShareMinor +
        allocation.transactionReferralShareMinor + allocation.associationPoolMinor)
        .toBe(commissionMinor);
    }
    expect(() => calculateFixedCommissionComponents(-1)).toThrow(RangeError);
    expect(() => calculateFixedCommissionComponents(1.25)).toThrow(RangeError);
  });
});
