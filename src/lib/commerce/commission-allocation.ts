/**
 * Pure, deterministic accounting helpers for SWENETR's approved commission split.
 * Amounts are integer minor currency units (piastres for EGP); never pass floats.
 *
 * This module deliberately does not settle money or infer referral/product eligibility.
 */
export const COMMISSION_RULE_VERSION = "commission-split-v1-50-40-10";
export const COMMISSION_RATE_BASIS_POINTS = 100; // 1.00% of gross eligible sale value
export const BASIS_POINTS_DENOMINATOR = 10_000;

export type CommissionAllocation = {
  grossMinor: number;
  commissionMinor: number;
  projectShareMinor: number;
  referralShareMinor: number;
  associationPoolMinor: number;
  ruleVersion: typeof COMMISSION_RULE_VERSION;
};

type Share = {
  key: "projectShareMinor" | "referralShareMinor" | "associationPoolMinor";
  weight: number;
};

const SHARES: readonly Share[] = [
  { key: "projectShareMinor", weight: 50 },
  { key: "referralShareMinor", weight: 40 },
  { key: "associationPoolMinor", weight: 10 },
] as const;

function assertMinorAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer in minor units`);
  }
}

/** Round the 1% gross-sale commission to the nearest minor unit, ties upward. */
export function calculateCommissionAllocation(grossMinor: number): CommissionAllocation {
  assertMinorAmount(grossMinor, "grossMinor");
  const gross = BigInt(grossMinor);
  const commissionBig = (gross * BigInt(COMMISSION_RATE_BASIS_POINTS) +
    BigInt(BASIS_POINTS_DENOMINATOR / 2)) / BigInt(BASIS_POINTS_DENOMINATOR);
  const commissionMinor = Number(commissionBig);
  assertMinorAmount(commissionMinor, "commissionMinor");

  // Use BigInt for the weighted products too: a valid safe-integer commission multiplied
  // by 50 can exceed Number.MAX_SAFE_INTEGER before division, corrupting large allocations.
  const allocated = SHARES.map((share, order) => {
    const numerator = commissionBig * BigInt(share.weight);
    return {
      ...share,
      order,
      amount: Number(numerator / 100n),
      remainder: Number(numerator % 100n),
    };
  });

  // Largest-remainder apportionment guarantees exact conservation for odd minor units.
  let unallocated = commissionMinor - allocated.reduce((sum, share) => sum + share.amount, 0);
  const priority = [...allocated].sort(
    (a, b) => b.remainder - a.remainder || a.order - b.order,
  );
  for (let i = 0; unallocated > 0; i += 1, unallocated -= 1) {
    priority[i % priority.length].amount += 1;
  }

  const result = Object.fromEntries(
    allocated.map((share) => [share.key, share.amount]),
  ) as Pick<CommissionAllocation, Share["key"]>;

  if (
    result.projectShareMinor + result.referralShareMinor + result.associationPoolMinor !==
    commissionMinor
  ) {
    throw new Error("Commission allocation conservation invariant failed");
  }

  return {
    grossMinor,
    commissionMinor,
    ...result,
    ruleVersion: COMMISSION_RULE_VERSION,
  };
}

export type ReferralMechanismSplit = {
  generationTreeMinor: number;
  merchantRerouteMinor: number;
  roundingRemainderMinor: number;
};

/**
 * Split the already-calculated 40% referral bucket when BOTH approved mechanisms
 * qualify for the same deal. The amounts are integer minor units. If the bucket
 * contains an indivisible minor unit, assign that unit deterministically to the
 * generation-tree side and expose the one-unit difference for audit.
 *
 * This is an arithmetic helper only: callers must establish both entitlements,
 * persist separate attribution evidence/ledger facts, and preserve the overall
 * referral bucket. It does not verify eligibility or authorize settlement.
 */
export function splitReferralShareForDualAttribution(
  referralShareMinor: number,
  generationTreeQualifies: boolean,
  merchantRerouteQualifies: boolean,
): ReferralMechanismSplit {
  assertMinorAmount(referralShareMinor, "referralShareMinor");
  if (!generationTreeQualifies || !merchantRerouteQualifies) {
    throw new Error("Dual-attribution split requires both mechanisms to qualify");
  }
  const merchantRerouteMinor = Math.floor(referralShareMinor / 2);
  const generationTreeMinor = referralShareMinor - merchantRerouteMinor;
  return {
    generationTreeMinor,
    merchantRerouteMinor,
    roundingRemainderMinor: generationTreeMinor - merchantRerouteMinor,
  };
}

export type AssociationDistribution = {
  eligibleMerchantIds: string[];
  rewardPerMerchantMinor: number;
  rewards: Array<{ merchantId: string; amountMinor: number }>;
  undistributedMinor: number;
};

/**
 * Split an association pool equally among distinct eligible merchants other than the seller.
 * Indivisible minor-unit remainder stays explicitly undistributed; callers must ledger it.
 * This helper does not determine whether a product match or merchant is truly eligible.
 */
export function distributeAssociationPool(
  poolMinor: number,
  sellerMerchantId: string,
  candidateMerchantIds: readonly string[],
): AssociationDistribution {
  assertMinorAmount(poolMinor, "poolMinor");
  if (!sellerMerchantId.trim()) throw new TypeError("sellerMerchantId is required");

  const eligibleMerchantIds = [...new Set(candidateMerchantIds)]
    .filter((id) => typeof id === "string" && id.trim().length > 0 && id !== sellerMerchantId)
    .sort();

  if (eligibleMerchantIds.length === 0) {
    return {
      eligibleMerchantIds,
      rewardPerMerchantMinor: 0,
      rewards: [],
      undistributedMinor: poolMinor,
    };
  }

  const rewardPerMerchantMinor = Math.floor(poolMinor / eligibleMerchantIds.length);
  const rewards = eligibleMerchantIds.map((merchantId) => ({
    merchantId,
    amountMinor: rewardPerMerchantMinor,
  }));
  const distributedMinor = rewards.reduce((sum, reward) => sum + reward.amountMinor, 0);

  return {
    eligibleMerchantIds,
    rewardPerMerchantMinor,
    rewards,
    undistributedMinor: poolMinor - distributedMinor,
  };
}
