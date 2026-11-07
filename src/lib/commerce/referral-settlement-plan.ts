import {
  distributeRegistrationReferralMinor,
  REGISTRATION_TREE_RULE_V1,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";
import {
  distributeTransactionReferralPool,
  type EqualReferralShare,
} from "./referral-distribution";

export type ReferralSurplusReason =
  | "no_referral_attribution"
  | "referral_minor_unit_remainder";

export type ReferralSettlementPlanInput = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  verifiedRootToLeafUserIds: readonly string[];
  verifiedEligibleMerchantIds: readonly string[];
};

export type VersionedReferralSettlementPlanInput = ReferralSettlementPlanInput & {
  /** Must be copied from the immutable order/allocation tree-weighting snapshot. */
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
};

export type ReferralSettlementPlan = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
  treeRewards: Array<{
    userId: string;
    depthFromRoot: number;
    weight: bigint;
    amountMinor: number;
  }>;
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

function buildReferralSettlementPlanForVersion(
  input: ReferralSettlementPlanInput,
  treeWeightingRuleVersion: RegistrationTreeRuleVersion,
): ReferralSettlementPlan {
  const {
    allocationReferralShareMinor,
    referralTreeShareMinor,
    transactionReferralShareMinor,
    verifiedRootToLeafUserIds,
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

  const treeDistribution = distributeRegistrationReferralMinor(
    referralTreeShareMinor, verifiedRootToLeafUserIds, treeWeightingRuleVersion,
  );
  const transactionDistribution = distributeTransactionReferralPool(
    transactionReferralShareMinor, verifiedEligibleMerchantIds,
  );

  const treeRewards = treeDistribution.shares.filter((share) => share.amountMinor > 0);
  const transactionRewards = transactionDistribution.shares.filter((share) => share.amountMinor > 0);
  const treeSurplusMinor = treeDistribution.undistributedMinor;
  const transactionSurplusMinor = transactionDistribution.undistributedMinor;

  const surplusReclassifications: ReferralSettlementPlan["surplusReclassifications"] = [];
  if (treeSurplusMinor > 0) {
    surplusReclassifications.push({
      componentKey: "referral_tree",
      reason: "no_referral_attribution",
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

  const treeRewardTotal = treeRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  const transactionRewardTotal = transactionRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  const treeAccounted = treeRewardTotal + treeSurplusMinor;
  const transactionAccounted = transactionRewardTotal + transactionSurplusMinor;
  const totalReclassifiedMinor = treeAccounted + transactionAccounted;

  if (
    treeAccounted !== referralTreeShareMinor
    || transactionAccounted !== transactionReferralShareMinor
    || totalReclassifiedMinor !== allocationReferralShareMinor
    || !Number.isSafeInteger(totalReclassifiedMinor)
  ) {
    throw new Error("referral settlement plan does not conserve the aggregate referral share");
  }

  return {
    allocationReferralShareMinor,
    referralTreeShareMinor,
    transactionReferralShareMinor,
    treeWeightingRuleVersion,
    treeRewards,
    transactionRewards,
    treeSurplusMinor,
    transactionSurplusMinor,
    surplusByReason,
    surplusReclassifications,
    totalReclassifiedMinor,
  };
}

/** Historical compatibility entry point. New orders must call the explicit versioned entry point. */
export function buildReferralSettlementPlan(input: ReferralSettlementPlanInput): ReferralSettlementPlan {
  return buildReferralSettlementPlanForVersion(input, REGISTRATION_TREE_RULE_V1);
}

/** Version-explicit settlement plan; the caller must supply the persisted order/allocation version. */
export function buildVersionedReferralSettlementPlan(
  input: VersionedReferralSettlementPlanInput,
): ReferralSettlementPlan {
  return buildReferralSettlementPlanForVersion(input, input.treeWeightingRuleVersion);
}
