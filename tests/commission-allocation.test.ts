import { describe, expect, test } from "bun:test";
import {
  allocateIncludedUplift,
  calculateCommissionAllocation,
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


  test("keeps each split within the floor/ceiling of its exact 50/40/10 share", () => {
    for (let commissionMinor = 0; commissionMinor <= 5_000; commissionMinor += 1) {
      const allocation = allocateIncludedUplift(commissionMinor);
      const shares = [
        { amount: allocation.projectShareMinor, weight: 50 },
        { amount: allocation.referralShareMinor, weight: 40 },
        { amount: allocation.associationPoolMinor, weight: 10 },
      ];

      for (const { amount, weight } of shares) {
        const numerator = BigInt(commissionMinor) * BigInt(weight);
        const floor = Number(numerator / 100n);
        const ceiling = Number((numerator + 99n) / 100n);
        expect([floor, ceiling]).toContain(amount);
      }

      expect(shares.reduce((sum, share) => sum + share.amount, 0)).toBe(commissionMinor);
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
});

describe("legacy uplift-splitting compatibility helper (not used by current pricing)", () => {
  test("splits an explicitly supplied legacy uplift snapshot exactly", () => {
    expect(allocateIncludedUplift(1_500)).toEqual({
      commissionMinor: 1_500,
      projectShareMinor: 750,
      referralShareMinor: 600,
      associationPoolMinor: 150,
      ruleVersion: "commission-split-v1-50-40-10",
    });
  });

  test("keeps legacy uplift splitting separate from the current merchant-set sale calculation", () => {
    // Merchant base: 50,000 piastres (500 EGP); quantity 3.
    // The 1% uplift is 500 piastres per unit, so 1,500 piastres total.
    const baseUnitMinor = 50_000;
    const quantity = 3;
    const upliftPerUnitMinor = 500;
    const displayedTotalMinor = (baseUnitMinor + upliftPerUnitMinor) * quantity;
    const includedUpliftMinor = upliftPerUnitMinor * quantity;

    expect(displayedTotalMinor).toBe(151_500);
    expect(allocateIncludedUplift(includedUpliftMinor).commissionMinor).toBe(1_500);
    // Current commission calculation uses the merchant-set gross sale amount; it does not consume this helper snapshot.
    expect(calculateCommissionAllocation(displayedTotalMinor).commissionMinor).toBe(1_515);
    expect(allocateIncludedUplift(includedUpliftMinor).commissionMinor).not.toBe(
      calculateCommissionAllocation(displayedTotalMinor).commissionMinor,
    );
  });

  test("conserves small and odd historical uplift snapshots", () => {
    for (let upliftMinor = 0; upliftMinor <= 1_000; upliftMinor += 1) {
      const allocation = allocateIncludedUplift(upliftMinor);
      expect(
        allocation.projectShareMinor +
          allocation.referralShareMinor +
          allocation.associationPoolMinor,
      ).toBe(upliftMinor);
    }
  });

  test("rejects invalid historical uplift snapshots", () => {
    expect(() => allocateIncludedUplift(-1)).toThrow(RangeError);
    expect(() => allocateIncludedUplift(1.5)).toThrow(RangeError);
    expect(() => allocateIncludedUplift(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });

  test("conserves a maximum safe-integer historical snapshot without floating-point share drift", () => {
    const allocation = allocateIncludedUplift(Number.MAX_SAFE_INTEGER);
    expect(allocation.projectShareMinor + allocation.referralShareMinor + allocation.associationPoolMinor).toBe(Number.MAX_SAFE_INTEGER);
    expect(Number.isSafeInteger(allocation.projectShareMinor)).toBe(true);
    expect(Number.isSafeInteger(allocation.referralShareMinor)).toBe(true);
    expect(Number.isSafeInteger(allocation.associationPoolMinor)).toBe(true);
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

  test("rejects invalid pool values and missing seller identity", () => {
    expect(() => distributeAssociationPool(-1, "seller", ["merchant-a"])).toThrow(RangeError);
    expect(() => distributeAssociationPool(100, " ", ["merchant-a"])).toThrow(TypeError);
  });
});
