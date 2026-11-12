import {
  distributeReferralTreePool,
  distributeTransactionReferralPool,
  type TreeReferralShare,
  type EqualReferralShare,
} from "./referral-distribution";

export type ReferralSurplusReason =
  | "no_referral_attribution"
  | "referral_minor_unit_remainder";

export type VerifiedMerchantReferralAncestry = {
  merchantId: string;
  /** Verified upstream referrers only; the merchant subject is excluded. */
  rootToLeafUserIds: readonly string[];
};

export type MerchantTreePathAllocation = {
  merchantId: string;
  shareMinor: number;
  rewards: TreeReferralShare[];
};

export type TreeBeneficiaryPathContribution = {
  pathKind: "merchant";
  merchantId: string;
  depthFromRoot: number;
  weight: bigint;
  amountMinor: number;
};

export type TreeBeneficiaryAggregate = {
  userId: string;
  totalAmountMinor: number;
  /** Independent path contributions are retained; never deduplicate by user alone. */
  pathContributions: TreeBeneficiaryPathContribution[];
};

export type ReferralSettlementPlanInput = {
  allocationReferralShareMinor: number;
  /** Combined vertical registration-code share (20% of platform commission). */
  referralTreeShareMinor: number;
  /** Horizontal sale-route share (20% of platform commission). */
  transactionReferralShareMinor: number;
  /**
   * One independently verified ancestry per distinct horizontal-route merchant.
   * Empty ancestry is retained as evidence but does not count as an active path.
   */
  verifiedMerchantAncestries: readonly VerifiedMerchantReferralAncestry[];
  /** Distinct source/referring merchants derived from server-verified route evidence; terminal executor excluded. */
  verifiedEligibleMerchantIds: readonly string[];
};

export type ReferralSettlementPlan = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  /** Legacy compatibility projection; permanently zero because customers cannot earn referral commission. */
  customerTreeShareMinor: number;
  merchantTreeShareMinor: number;
  /** Legacy compatibility projection; permanently empty because customers cannot earn referral commission. */
  customerTreeRewards: TreeReferralShare[];
  /** Path-preserving allocations; do not collapse duplicate users across chains here. */
  merchantTreePaths: MerchantTreePathAllocation[];
  /** One aggregate amount per beneficiary plus every source path contribution. */
  treeBeneficiaryAggregates: TreeBeneficiaryAggregate[];
  transactionRewards: EqualReferralShare[];
  treeSurplusMinor: number;
  transactionSurplusMinor: number;
  surplusByReason: Array<{ reason: ReferralSurplusReason; amountMinor: number }>;
  surplusReclassifications: Array<{
    componentKey: "referral_tree" | "transaction_referral";
    reason: ReferralSurplusReason;
    amountMinor: number;
  }>;
  totalReclassifiedMinor: number;
};

/**
 * Build a pure, deterministic plan for a fully held referral pool.
 *
 * The vertical 20% is merchant-only. Eligible merchant ancestry receives the
 * full pool, split equally across active merchant chains and distributed with
 * root-to-leaf weights 1:2:4:8... .
 *
 * Customer accounts are never referral beneficiaries.
 * Any indivisible side/chain split remainder remains in Budget Surplus.
 * Inputs must already be resolved and verified by the server. No database
 * writes, eligibility resolution, settlement commit, reserve release, or payout.
 */
export function buildReferralSettlementPlan(
  input: ReferralSettlementPlanInput,
): ReferralSettlementPlan {
  const {
    allocationReferralShareMinor,
    referralTreeShareMinor,
    transactionReferralShareMinor,
    verifiedMerchantAncestries,
    verifiedEligibleMerchantIds,
  } = input;

  for (const [name, amount] of [
    ["allocationReferralShareMinor", allocationReferralShareMinor],
    ["referralTreeShareMinor", referralTreeShareMinor],
    ["transactionReferralShareMinor", transactionReferralShareMinor],
  ] as const) {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new RangeError(`${name} must be a non-negative safe integer`);
    }
  }

  const totalReferralMinor = referralTreeShareMinor + transactionReferralShareMinor;
  if (!Number.isSafeInteger(totalReferralMinor) || totalReferralMinor !== allocationReferralShareMinor) {
    throw new RangeError("referral subcomponents must exactly equal the aggregate referral share");
  }

  if (!Array.isArray(verifiedMerchantAncestries)) {
    throw new TypeError("verifiedMerchantAncestries must be an array");
  }
  const merchantIds = verifiedMerchantAncestries.map((item) => item.merchantId);
  if (merchantIds.some((id) => typeof id !== "string" || !id.trim() || id !== id.trim())) {
    throw new TypeError("merchant ancestry ids must be non-empty trimmed strings");
  }
  if (new Set(merchantIds).size !== merchantIds.length) {
    throw new TypeError("merchant ancestry ids must be distinct");
  }
  for (const ancestry of verifiedMerchantAncestries) {
    if (!Array.isArray(ancestry.rootToLeafUserIds) || ancestry.rootToLeafUserIds.length > 53) {
      throw new RangeError("merchant ancestry exceeds the persisted maximum depth of 53 beneficiary positions");
    }
  }
  const activeMerchantAncestries = [...verifiedMerchantAncestries]
    .filter((item) => item.rootToLeafUserIds.length > 0)
    .sort((a, b) => a.merchantId.localeCompare(b.merchantId));

  const hasMerchantPath = activeMerchantAncestries.length > 0;
  const customerTreeShareMinor = 0;
  const merchantTreeShareMinor = hasMerchantPath ? referralTreeShareMinor : 0;
  const sideRemainderMinor = 0;

  const customerTreeDistribution = { shares: [] as TreeReferralShare[], undistributedMinor: 0 };

  const merchantPathShareMinor = activeMerchantAncestries.length > 0
    ? Math.floor(merchantTreeShareMinor / activeMerchantAncestries.length)
    : 0;
  const merchantChainRemainderMinor = merchantTreeShareMinor
    - merchantPathShareMinor * activeMerchantAncestries.length;
  const merchantTreePaths: MerchantTreePathAllocation[] = activeMerchantAncestries.map((ancestry) => {
    const distribution = distributeReferralTreePool(
      merchantPathShareMinor,
      ancestry.rootToLeafUserIds,
    );
    return {
      merchantId: ancestry.merchantId,
      shareMinor: merchantPathShareMinor,
      rewards: distribution.shares.filter((share) => share.amountMinor > 0),
    };
  });

  const transactionDistribution = distributeTransactionReferralPool(
    transactionReferralShareMinor,
    verifiedEligibleMerchantIds,
  );

  const customerTreeRewards = customerTreeDistribution.shares.filter((share) => share.amountMinor > 0);
  const transactionRewards = transactionDistribution.shares.filter((share) => share.amountMinor > 0);

  const beneficiaryContributions = new Map<string, TreeBeneficiaryPathContribution[]>();
  const addBeneficiaryContribution = (userId: string, contribution: TreeBeneficiaryPathContribution) => {
    const current = beneficiaryContributions.get(userId) ?? [];
    current.push(contribution);
    beneficiaryContributions.set(userId, current);
  };
  for (const path of merchantTreePaths) {
    for (const reward of path.rewards) {
      addBeneficiaryContribution(reward.userId, {
        pathKind: "merchant",
        merchantId: path.merchantId,
        depthFromRoot: reward.depthFromRoot,
        weight: reward.weight,
        amountMinor: reward.amountMinor,
      });
    }
  }
  const treeBeneficiaryAggregates: TreeBeneficiaryAggregate[] = [...beneficiaryContributions.entries()]
    .map(([userId, pathContributions]) => ({
      userId,
      totalAmountMinor: pathContributions.reduce((sum, contribution) => sum + contribution.amountMinor, 0),
      pathContributions,
    }))
    .sort((a, b) => a.userId.localeCompare(b.userId));
  const treeBeneficiaryAggregateTotal = treeBeneficiaryAggregates.reduce(
    (sum, beneficiary) => sum + beneficiary.totalAmountMinor,
    0,
  );
  const merchantDistributedMinor = merchantTreePaths.reduce(
    (sum, path) => sum + path.rewards.reduce((pathSum, share) => pathSum + share.amountMinor, 0),
    0,
  );
  const merchantDistributionRemainderMinor = merchantTreePaths.reduce(
    (sum, path) => sum + path.shareMinor
      - path.rewards.reduce((pathSum, share) => pathSum + share.amountMinor, 0),
    0,
  );
  const unassignedTreeMinor = referralTreeShareMinor - customerTreeShareMinor - merchantTreeShareMinor;
  const treeSurplusMinor = customerTreeDistribution.undistributedMinor
    + merchantChainRemainderMinor
    + merchantDistributionRemainderMinor
    + sideRemainderMinor
    + unassignedTreeMinor;
  const transactionSurplusMinor = transactionDistribution.undistributedMinor;

  const surplusReclassifications: ReferralSettlementPlan["surplusReclassifications"] = [];
  if (treeSurplusMinor > 0) {
    surplusReclassifications.push({
      componentKey: "referral_tree",
      reason: hasMerchantPath
        ? "referral_minor_unit_remainder"
        : "no_referral_attribution",
      amountMinor: treeSurplusMinor,
    });
  }
  if (transactionSurplusMinor > 0) {
    surplusReclassifications.push({
      componentKey: "transaction_referral",
      reason: verifiedEligibleMerchantIds.length === 0
        ? "no_referral_attribution"
        : "referral_minor_unit_remainder",
      amountMinor: transactionSurplusMinor,
    });
  }

  const surplusTotals = new Map<ReferralSurplusReason, number>();
  for (const item of surplusReclassifications) {
    surplusTotals.set(item.reason, (surplusTotals.get(item.reason) ?? 0) + item.amountMinor);
  }
  const surplusByReason = [...surplusTotals.entries()]
    .filter(([, amountMinor]) => amountMinor > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([reason, amountMinor]) => ({ reason, amountMinor }));

  const customerRewardTotal = customerTreeRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  const customerAccounted = customerRewardTotal + customerTreeDistribution.undistributedMinor;
  const transactionRewardTotal = transactionRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  const transactionAccounted = transactionRewardTotal + transactionSurplusMinor;
  const totalReclassifiedMinor = customerAccounted + merchantDistributedMinor
    + merchantDistributionRemainderMinor + merchantChainRemainderMinor
    + sideRemainderMinor + unassignedTreeMinor + transactionAccounted;

  if (
    customerAccounted !== customerTreeShareMinor
    || merchantDistributedMinor + merchantDistributionRemainderMinor + merchantChainRemainderMinor
      !== merchantTreeShareMinor
    || customerTreeShareMinor + merchantTreeShareMinor + unassignedTreeMinor + sideRemainderMinor !== referralTreeShareMinor
    || transactionAccounted !== transactionReferralShareMinor
    || treeBeneficiaryAggregateTotal !== customerRewardTotal + merchantDistributedMinor
    || !Number.isSafeInteger(treeBeneficiaryAggregateTotal)
    || totalReclassifiedMinor !== allocationReferralShareMinor
    || !Number.isSafeInteger(totalReclassifiedMinor)
  ) {
    throw new Error("referral settlement plan does not conserve the aggregate 40% pool");
  }

  return {
    allocationReferralShareMinor,
    referralTreeShareMinor,
    transactionReferralShareMinor,
    customerTreeShareMinor,
    merchantTreeShareMinor,
    customerTreeRewards,
    merchantTreePaths,
    treeBeneficiaryAggregates,
    transactionRewards,
    treeSurplusMinor,
    transactionSurplusMinor,
    surplusByReason,
    surplusReclassifications,
    totalReclassifiedMinor,
  };
}
