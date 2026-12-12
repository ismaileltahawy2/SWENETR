/**
 * Pure, deterministic accounting helpers for SWENETR's approved commission split.
 * Amounts are integer minor currency units (piastres for EGP); never pass floats.
 *
 * This module deliberately does not settle money or infer referral/product eligibility.
 */
export const COMMISSION_RATE_BASIS_POINTS = 250; // 2.50% of gross eligible sale value
export const COMMISSION_RATE_RULE_VERSION = "commission-rate-v2-250bp" as const;
export const BASIS_POINTS_DENOMINATOR = 10_000;

function assertMinorAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer in minor units`);
  }
}

/** Calculate only the approved 2.5% gross-sale fee; split identity is separate. */
export function calculateCommissionMinor(grossMinor: number): number {
  assertMinorAmount(grossMinor, "grossMinor");
  const commissionMinor = Number(
    (BigInt(grossMinor) * BigInt(COMMISSION_RATE_BASIS_POINTS) +
      BigInt(BASIS_POINTS_DENOMINATOR / 2)) /
      BigInt(BASIS_POINTS_DENOMINATOR),
  );
  assertMinorAmount(commissionMinor, "commissionMinor");
  return commissionMinor;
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
  if (
    typeof sellerMerchantId !== "string" ||
    sellerMerchantId.length === 0 ||
    sellerMerchantId !== sellerMerchantId.trim()
  ) {
    throw new TypeError("sellerMerchantId must be a non-empty, trimmed identity");
  }

  const eligibleMerchantIds = [...new Set(candidateMerchantIds)]
    .filter(
      (id) =>
        typeof id === "string" &&
        id.length > 0 &&
        id === id.trim() &&
        id !== sellerMerchantId,
    )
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


/**
 * Historical 50/20/20/10 component projection retained for legacy allocation
 * replay and audit compatibility only. Do not use it for new pending-vault
 * destination plans: the active policy is 50/10/20/20 and is implemented by
 * commission-destination-allocation-v2.ts with its own approved tie order:
 * project, Association, vertical, horizontal.
 *
 * Amounts are integer minor units. This legacy projection preserves its original
 * largest-remainder order (project, referral tree, transaction referral,
 * Association) so persisted historical allocation evidence remains reproducible.
 */
export const FIXED_COMMISSION_RULE_VERSION = "commission-split-v2-50-20-20-10" as const;

export type FixedCommissionComponents = {
  commissionMinor: number;
  projectShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  associationPoolMinor: number;
  ruleVersion: typeof FIXED_COMMISSION_RULE_VERSION;
};

const FIXED_COMPONENT_WEIGHTS = [
  { key: "projectShareMinor", weight: 50 },
  { key: "referralTreeShareMinor", weight: 20 },
  { key: "transactionReferralShareMinor", weight: 20 },
  { key: "associationPoolMinor", weight: 10 },
] as const;

export function calculateFixedCommissionComponents(
  commissionMinor: number,
): FixedCommissionComponents {
  assertMinorAmount(commissionMinor, "commissionMinor");

  const parts = FIXED_COMPONENT_WEIGHTS.map((component, order) => {
    const numerator = BigInt(commissionMinor) * BigInt(component.weight);
    return {
      ...component,
      order,
      amount: Number(numerator / 100n),
      remainder: Number(numerator % 100n),
    };
  });

  let unallocated = commissionMinor - parts.reduce((sum, part) => sum + part.amount, 0);
  const priority = [...parts].sort(
    (a, b) => b.remainder - a.remainder || a.order - b.order,
  );
  for (let i = 0; unallocated > 0; i += 1, unallocated -= 1) {
    priority[i % priority.length].amount += 1;
  }

  const byKey = Object.fromEntries(parts.map((part) => [part.key, part.amount])) as
    Pick<FixedCommissionComponents,
      "projectShareMinor" | "referralTreeShareMinor" |
      "transactionReferralShareMinor" | "associationPoolMinor">;

  if (
    byKey.projectShareMinor + byKey.referralTreeShareMinor +
      byKey.transactionReferralShareMinor + byKey.associationPoolMinor !== commissionMinor
  ) {
    throw new Error("Fixed 50/20/20/10 commission conservation invariant failed");
  }

  return {
    commissionMinor,
    ...byKey,
    ruleVersion: FIXED_COMMISSION_RULE_VERSION,
  };
}
