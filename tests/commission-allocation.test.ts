import { describe, expect, test } from "bun:test";
import {
  calculateCommissionAllocation,
  calculateCurrentCommissionFee,
  calculateFixedCommissionComponents,
  distributeAssociationPool,
} from "../src/lib/commerce/commission-allocation";

describe("SWENETR 1% commission allocation", () => {
  test("splits a 1,000 EGP sale into 5 EGP project, 4 EGP referral and 1 EGP association", () => {
    // EGP uses piastres: gross 100,000 piastres; 1% commission = 1,000 piastres.
    expect(calculateCommissionAllocation(100_000)).toEqual({
      grossMinor: 100_000,
      commissionMinor: 1_000,
      projectShareMinor: 500,
      referralShareMinor: 400,
      associationPoolMinor: 100,
      ruleVersion: "commission-split-v1-50-40-10",
    });
  });

  test("uses integer minor units and conserves odd commission amounts", () => {
    for (let grossMinor = 0; grossMinor <= 100_000; grossMinor += 1) {
      const allocation = calculateCommissionAllocation(grossMinor);
      expect(
        allocation.projectShareMinor +
          allocation.referralShareMinor +
          allocation.associationPoolMinor,
      ).toBe(allocation.commissionMinor);
      for (const amount of [
        allocation.commissionMinor,
        allocation.projectShareMinor,
        allocation.referralShareMinor,
        allocation.associationPoolMinor,
      ]) {
        expect(Number.isSafeInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThanOrEqual(0);
      }
    }
  });


  test("rounds the 1% fee to the nearest piastre with half-up ties", () => {
    expect(calculateCommissionAllocation(49).commissionMinor).toBe(0);
    expect(calculateCommissionAllocation(50).commissionMinor).toBe(1);
    expect(calculateCommissionAllocation(149).commissionMinor).toBe(1);
    expect(calculateCommissionAllocation(150).commissionMinor).toBe(2);
  });


  test("rejects non-finite gross amounts", () => {
    expect(() => calculateCommissionAllocation(Number.NaN)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
  });

  test("rejects negative, fractional and unsafe monetary inputs", () => {
    expect(() => calculateCommissionAllocation(-1)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(1.5)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(Number.NaN)).toThrow(RangeError);
    expect(() => calculateCommissionAllocation(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  test("conserves the commission at the largest accepted gross amount", () => {
    const allocation = calculateCommissionAllocation(Number.MAX_SAFE_INTEGER);
    expect(Number.isSafeInteger(allocation.commissionMinor)).toBe(true);
    expect(
      allocation.projectShareMinor +
        allocation.referralShareMinor +
        allocation.associationPoolMinor,
    ).toBe(allocation.commissionMinor);
  });

  test("allocates indivisible commission minor units deterministically by largest remainder", () => {
    // A 1-piastre commission has equal fractional remainders; stable share order breaks ties.
    expect(calculateCommissionAllocation(50)).toEqual({
      grossMinor: 50,
      commissionMinor: 1,
      projectShareMinor: 1,
      referralShareMinor: 0,
      associationPoolMinor: 0,
      ruleVersion: "commission-split-v1-50-40-10",
    });
    // A 3-piastre commission distributes remainder units without losing any value.
    expect(calculateCommissionAllocation(250)).toEqual({
      grossMinor: 250,
      commissionMinor: 3,
      projectShareMinor: 2,
      referralShareMinor: 1,
      associationPoolMinor: 0,
      ruleVersion: "commission-split-v1-50-40-10",
    });
  });
});

describe("current 2.5% gross-sale commission fee", () => {
  test("calculates 250 basis points from eligible gross minor units", () => {
    expect(calculateCurrentCommissionFee(100_000)).toEqual({
      grossMinor: 100_000,
      commissionMinor: 2_500,
      rateBasisPoints: 250,
      rateVersion: "commission-rate-v2-250bp",
    });
  });

  test("feeds the rounded 2.5% fee into the approved 50/20/20/10 component split", () => {
    const fee = calculateCurrentCommissionFee(100_000);
    expect(fee.commissionMinor).toBe(2_500);
    expect(calculateFixedCommissionComponents(fee.commissionMinor)).toEqual({
      commissionMinor: 2_500,
      projectShareMinor: 1_250,
      referralTreeShareMinor: 500,
      transactionReferralShareMinor: 500,
      associationPoolMinor: 250,
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
  });

  test("uses half-up rounding at the minor-unit boundary", () => {
    expect(calculateCurrentCommissionFee(19).commissionMinor).toBe(0);
    expect(calculateCurrentCommissionFee(20).commissionMinor).toBe(1);
    expect(calculateCurrentCommissionFee(59).commissionMinor).toBe(1);
    expect(calculateCurrentCommissionFee(60).commissionMinor).toBe(2);
  });

  test("preserves exact bounded integer arithmetic and rejects invalid gross values", () => {
    const maximum = calculateCurrentCommissionFee(Number.MAX_SAFE_INTEGER);
    expect(Number.isSafeInteger(maximum.commissionMinor)).toBe(true);
    expect(maximum.rateBasisPoints).toBe(250);
    for (const amount of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => calculateCurrentCommissionFee(amount)).toThrow(RangeError);
    }
  });
});

describe("owner-approved four-component 50/20/20/10 commission split", () => {
  test("splits a 1,000-minor-unit commission into 500/200/200/100", () => {
    expect(calculateFixedCommissionComponents(1_000)).toEqual({
      commissionMinor: 1_000,
      projectShareMinor: 500,
      referralTreeShareMinor: 200,
      transactionReferralShareMinor: 200,
      associationPoolMinor: 100,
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


test("uses exact largest-remainder arithmetic at the largest accepted gross amount", () => {
  const grossMinor = Number.MAX_SAFE_INTEGER;
  const allocation = calculateCommissionAllocation(grossMinor);
  const commissionMinor = Number(
    (BigInt(grossMinor) * 100n + 5_000n) / 10_000n,
  );
  const weights = [50n, 40n, 10n];
  const exact = weights.map((weight) => {
    const numerator = BigInt(commissionMinor) * weight;
    return { amount: Number(numerator / 100n), remainder: Number(numerator % 100n) };
  });
  let remaining = commissionMinor - exact.reduce((sum, share) => sum + share.amount, 0);
  const priority = exact.map((share, index) => ({ ...share, index }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; remaining > 0; i += 1, remaining -= 1) {
    exact[priority[i % priority.length].index].amount += 1;
  }

  expect([
    allocation.projectShareMinor,
    allocation.referralShareMinor,
    allocation.associationPoolMinor,
  ]).toEqual(exact.map((share) => share.amount));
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
  test("allocates a 1,000 EGP sale as project 5 EGP, tree 2 EGP, transaction referral 2 EGP, Association 1 EGP", () => {
    const commissionMinor = calculateCommissionAllocation(100_000).commissionMinor;
    expect(calculateFixedCommissionComponents(commissionMinor)).toEqual({
      commissionMinor: 1_000,
      projectShareMinor: 500,
      referralTreeShareMinor: 200,
      transactionReferralShareMinor: 200,
      associationPoolMinor: 100,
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
