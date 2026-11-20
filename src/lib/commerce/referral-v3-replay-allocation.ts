export type ReferralV3ReplayEnrollment = {
  policy_version: string;
  currency: string;
  vertical_source_pool_minor: number;
  horizontal_source_pool_minor: number;
  vertical_source_pool_tahawy: string;
  horizontal_source_pool_tahawy: string;
  tree_weighting_rule_version: string;
  horizontal_referral_rule_version: string;
  horizontal_eligibility_snapshot_sha256: string;
};

export type ReferralV3ReplayExpectedSourcePools = {
  currency: string;
  treeWeightingRuleVersion: string;
  verticalSourcePoolMinor: number;
  horizontalSourcePoolMinor: number;
  verticalSourcePoolTahawy: string;
  horizontalSourcePoolTahawy: string;
  horizontalReferralRuleVersion: string;
  horizontalEligibilitySnapshotSha256: string;
};

const canonicalTahawy = (value: unknown): value is string =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);

/**
 * A V3 enrollment stores the original source pools, not the post-transfer
 * effective destinations. On an idempotent fulfillment retry, compare those
 * immutable pools with the original commission split and never re-run V2's
 * sole-available-path transfer over them.
 */
export function resolveReferralV3ReplaySourcePools(
  enrollment: ReferralV3ReplayEnrollment,
  expected: ReferralV3ReplayExpectedSourcePools,
): {
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  referralTreeShareTahawy: string;
  transactionReferralShareTahawy: string;
} | null {
  if (enrollment.policy_version !== "referral-channel-v3-sole-available-mechanism-transfer"
    || enrollment.currency !== expected.currency
    || enrollment.tree_weighting_rule_version !== expected.treeWeightingRuleVersion
    || enrollment.horizontal_referral_rule_version !== expected.horizontalReferralRuleVersion
    || enrollment.horizontal_eligibility_snapshot_sha256 !== expected.horizontalEligibilitySnapshotSha256
    || !Number.isSafeInteger(enrollment.vertical_source_pool_minor)
    || !Number.isSafeInteger(enrollment.horizontal_source_pool_minor)
    || enrollment.vertical_source_pool_minor < 0
    || enrollment.horizontal_source_pool_minor < 0
    || enrollment.vertical_source_pool_minor !== expected.verticalSourcePoolMinor
    || enrollment.horizontal_source_pool_minor !== expected.horizontalSourcePoolMinor
    || !canonicalTahawy(enrollment.vertical_source_pool_tahawy)
    || !canonicalTahawy(enrollment.horizontal_source_pool_tahawy)
    || enrollment.vertical_source_pool_tahawy !== expected.verticalSourcePoolTahawy
    || enrollment.horizontal_source_pool_tahawy !== expected.horizontalSourcePoolTahawy) {
    return null;
  }
  return {
    referralTreeShareMinor: enrollment.vertical_source_pool_minor,
    transactionReferralShareMinor: enrollment.horizontal_source_pool_minor,
    referralTreeShareTahawy: enrollment.vertical_source_pool_tahawy,
    transactionReferralShareTahawy: enrollment.horizontal_source_pool_tahawy,
  };
}


export type ReferralV3ReplayAllocationSnapshot = {
  referral_tree_share_minor: number;
  transaction_referral_share_minor: number;
  referral_tree_share_tahawy: string;
  transaction_referral_share_tahawy: string;
};

/**
 * Resolve immutable V3 source pools and require the allocation row to preserve
 * the same source-pool values. A mismatch is a replay-integrity failure.
 */
export function resolveAndValidateReferralV3ReplayAllocation(
  enrollment: ReferralV3ReplayEnrollment,
  expected: ReferralV3ReplayExpectedSourcePools,
  allocation: ReferralV3ReplayAllocationSnapshot,
): ReturnType<typeof resolveReferralV3ReplaySourcePools> {
  const pools = resolveReferralV3ReplaySourcePools(enrollment, expected);
  if (!pools
    || allocation.referral_tree_share_minor !== pools.referralTreeShareMinor
    || allocation.transaction_referral_share_minor !== pools.transactionReferralShareMinor
    || allocation.referral_tree_share_tahawy !== pools.referralTreeShareTahawy
    || allocation.transaction_referral_share_tahawy !== pools.transactionReferralShareTahawy) {
    return null;
  }
  return pools;
}
