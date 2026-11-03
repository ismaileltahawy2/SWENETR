/**
 * Pure, deterministic accounting helpers for SWENETR's approved commission split.
 * Amounts are integer minor currency units (piastres for EGP); never pass floats.
 *
 * This module deliberately does not settle money or infer referral/product eligibility.
 */
export const COMMISSION_RULE_VERSION = "commission-split-v1-50-40-10";
export const COMMISSION_RATE_BASIS_POINTS = 100; // 1.00% of gross eligible sale value
export const BASIS_POINTS_DENOMINATOR = 10_000;

/** Current owner-approved gross-sale commission rate: 2.5% (250 basis points). */
export const CURRENT_COMMISSION_RATE_BASIS_POINTS = 250;
export const CURRENT_COMMISSION_RATE_VERSION = "commission-rate-v2-250bp" as const;

export type CommissionFee = {
  grossMinor: number;
  commissionMinor: number;
  rateBasisPoints: typeof CURRENT_COMMISSION_RATE_BASIS_POINTS;
  rateVersion: typeof CURRENT_COMMISSION_RATE_VERSION;
};

/** Calculate the current 2.5% fee with exact integer arithmetic and half-up minor-unit rounding. */
export function calculateCurrentCommissionFee(grossMinor: number): CommissionFee {
  assertMinorAmount(grossMinor, "grossMinor");
  const numerator = BigInt(grossMinor) * BigInt(CURRENT_COMMISSION_RATE_BASIS_POINTS);
  const commissionMinor = Number(
    (numerator + BigInt(BASIS_POINTS_DENOMINATOR / 2)) /
      BigInt(BASIS_POINTS_DENOMINATOR),
  );
  assertMinorAmount(commissionMinor, "commissionMinor");
  return {
    grossMinor,
    commissionMinor,
    rateBasisPoints: CURRENT_COMMISSION_RATE_BASIS_POINTS,
    rateVersion: CURRENT_COMMISSION_RATE_VERSION,
  };
}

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

/** @deprecated Historical 1% / 50-40-10 compatibility only. New orders must use calculateCurrentCommissionFee and calculateFixedCommissionComponents. */
export function calculateCommissionAllocation(grossMinor: number): CommissionAllocation {
  assertMinorAmount(grossMinor, "grossMinor");
  const commissionMinor = Number(
    (BigInt(grossMinor) * BigInt(COMMISSION_RATE_BASIS_POINTS) +
      BigInt(BASIS_POINTS_DENOMINATOR / 2)) /
      BigInt(BASIS_POINTS_DENOMINATOR),
  );
  assertMinorAmount(commissionMinor, "commissionMinor");

  const allocated = SHARES.map((share, order) => {
    // Keep intermediate apportionment arithmetic exact even near MAX_SAFE_INTEGER.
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
 * Owner-approved four-component commission split. This is the authoritative
 * 50/20/20/10 target for new commission paths; legacy 50/40/10 allocation
 * remains available only for existing persisted schema until its migration
 * and all consumers are switched atomically.
 *
 * Amounts are integer minor units. Largest-remainder apportionment conserves
 * every unit; ties are resolved in the fixed order project, referral tree,
 * transaction referral, Association. The project target weight is never edited
 * by runtime policy or automated code.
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
