import { describe, expect, test } from "bun:test";
import { majorAmountToInternalUnits, minorToInternalUnits, splitInternalUnitsEqually } from "../src/lib/commerce/precision-units";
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


describe("precision-aware internal currency units", () => {
  test("converts whole minor units exactly at 100 million internal units per minor unit", () => {
    expect(minorToInternalUnits(1)).toBe("100000000");
    expect(minorToInternalUnits("100")).toBe("10000000000");
    expect(minorToInternalUnits(-1)).toBe("-100000000");
  });

  test("uses explicit currency exponents for EGP/USD/EUR-style and zero/three-decimal currencies", () => {
    expect(majorAmountToInternalUnits("1.23", 2)).toBe("12300000000");
    expect(majorAmountToInternalUnits("1", 2)).toBe("10000000000");
    expect(majorAmountToInternalUnits("123", 0)).toBe("12300000000");
    expect(majorAmountToInternalUnits("1.234", 3)).toBe("123400000000");
    expect(majorAmountToInternalUnits("-1.23", 2)).toBe("-12300000000");
  });

  test("rejects amounts that exceed currency precision or use floating-point inputs", () => {
    expect(() => majorAmountToInternalUnits("1.234", 2)).toThrow(RangeError);
    expect(() => majorAmountToInternalUnits("1.0", 0)).toThrow(RangeError);
    expect(() => majorAmountToInternalUnits("01.00", 2)).toThrow(TypeError);
    expect(() => majorAmountToInternalUnits("1e3", 2)).toThrow(TypeError);
    expect(() => majorAmountToInternalUnits("1.00", 5)).toThrow(RangeError);
  });

  test("preserves values larger than Number.MAX_SAFE_INTEGER when provided as decimal strings", () => {
    expect(minorToInternalUnits("9007199254740993")).toBe("900719925474099300000000");
    expect(() => minorToInternalUnits(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });

  test("rejects fractional, non-canonical and malformed inputs", () => {
    expect(() => minorToInternalUnits(1.25)).toThrow(RangeError);
    expect(() => minorToInternalUnits("01")).toThrow(TypeError);
    expect(() => minorToInternalUnits("1.0")).toThrow(TypeError);
    expect(() => minorToInternalUnits("1e6")).toThrow(TypeError);
  });

  test("splits internal units exactly and conserves odd-unit remainders", () => {
    expect(splitInternalUnitsEqually("100000000")).toEqual({
      generationTreeUnits: "50000000",
      merchantRerouteUnits: "50000000",
      remainderUnits: "0",
    });
    const odd = splitInternalUnitsEqually("101");
    expect(odd).toEqual({
      generationTreeUnits: "51",
      merchantRerouteUnits: "50",
      remainderUnits: "1",
    });
    expect(BigInt(odd.generationTreeUnits) + BigInt(odd.merchantRerouteUnits)).toBe(101n);
  });

  test("rejects negative split amounts", () => {
    expect(() => splitInternalUnitsEqually("-1")).toThrow(RangeError);
  });
});


describe("dual referral split conservation across minor-unit edge cases", () => {
  test("preserves the exact existing referral bucket for every amount from 0 through 10,000 minor units", () => {
    for (let referralShareMinor = 0; referralShareMinor <= 10_000; referralShareMinor += 1) {
      const split = splitReferralShareForDualAttribution(referralShareMinor, true, true);
      expect(split.generationTreeMinor + split.merchantRerouteMinor).toBe(referralShareMinor);
      expect(split.roundingRemainderMinor).toBeGreaterThanOrEqual(0);
      expect(split.roundingRemainderMinor).toBeLessThanOrEqual(1);
    }
  });

  test("dual attribution never changes the platform commission or creates a second referral bucket", () => {
    const allocation = calculateCommissionAllocation(100_000);
    const split = splitReferralShareForDualAttribution(allocation.referralShareMinor, true, true);
    expect(allocation.commissionMinor).toBe(1_000);
    expect(allocation.projectShareMinor).toBe(500);
    expect(split.generationTreeMinor + split.merchantRerouteMinor).toBe(400);
    expect(allocation.projectShareMinor + split.generationTreeMinor + split.merchantRerouteMinor + allocation.associationPoolMinor).toBe(allocation.commissionMinor);
  });
});
