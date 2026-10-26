/**
 * Pure, deterministic accounting helpers for SWENETR's approved commission split.
 * Amounts are integer minor currency units (piastres for EGP); never pass floats.
 *
 * This module deliberately does not settle money or infer referral/product eligibility.
 */
export const COMMISSION_RULE_VERSION = "commission-split-v1-50-40-10";
export const COMMISSION_RATE_BASIS_POINTS = 100; // 1.00% of merchant-listed product subtotal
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

export type CommissionShares = {
  commissionMinor: number;
  projectShareMinor: number;
  referralShareMinor: number;
  associationPoolMinor: number;
  ruleVersion: typeof COMMISSION_RULE_VERSION;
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

/**
 * @deprecated Legacy basis-only helper. Current orders must use calculateProjectPrice()
 * and allocateCommissionAmount() with the saved commission snapshot.
 * Legacy basis calculator: round 1% of the supplied amount, ties upward.
 * Never pass a customer payable total that already includes SWENETR commission.
 * The current order flow calculates the fee from the merchant-listed unit price and then
 * passes the saved commission snapshot to allocateCommissionAmount().
 */
export function calculateCommissionAllocation(grossMinor: number): CommissionAllocation {
  assertMinorAmount(grossMinor, "grossMinor");
  const commissionMinor = Number(
    (BigInt(grossMinor) * BigInt(COMMISSION_RATE_BASIS_POINTS) +
      BigInt(BASIS_POINTS_DENOMINATOR / 2)) /
      BigInt(BASIS_POINTS_DENOMINATOR),
  );
  assertMinorAmount(commissionMinor, "commissionMinor");

  return { grossMinor, ...allocateCommissionAmount(commissionMinor) };
}

/**
 * Allocate an already-calculated SWENETR commission snapshot across the 50/40/10 shares.
 * Callers pass the saved order-level commission amount, rounded once from the merchant-listed
 * subtotal; this helper never derives a fee from the product price or customer payable total.
 */
export function allocateCommissionAmount(commissionAmountMinor: number): CommissionShares {
  assertMinorAmount(commissionAmountMinor, "commissionAmountMinor");
  const commissionMinor = commissionAmountMinor;
  const allocated = SHARES.map((share, order) => {
    // BigInt avoids precision loss when a valid safe-integer amount is multiplied by a share weight.
    const numerator = BigInt(commissionMinor) * BigInt(share.weight);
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
  ) as Pick<CommissionShares, Share["key"]>;

  if (
    result.projectShareMinor + result.referralShareMinor + result.associationPoolMinor !==
    commissionMinor
  ) {
    throw new Error("Commission allocation conservation invariant failed");
  }

  return {
    commissionMinor,
    ...result,
    ruleVersion: COMMISSION_RULE_VERSION,
  };
}

/** @deprecated Use allocateCommissionAmount; retained for compatibility with earlier drafts. */
export const allocateIncludedUplift = allocateCommissionAmount;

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
  if (!sellerMerchantId.trim() || sellerMerchantId.trim() !== sellerMerchantId) {
    throw new TypeError("sellerMerchantId must be a canonical, non-empty identity");
  }

  // Identity values are keys, not display labels: reject padded candidates rather than
  // silently treating them as distinct merchants or allowing a padded seller to self-reward.
  const eligibleMerchantIds = [...new Set(candidateMerchantIds)]
    .filter((id) => typeof id === "string" && id.length > 0 && id.trim() === id && id !== sellerMerchantId)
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
