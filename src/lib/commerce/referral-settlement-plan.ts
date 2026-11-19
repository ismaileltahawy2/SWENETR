import {
  distributeRegistrationReferralMinor,
  REGISTRATION_TREE_RULE_V1,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";
import {
  distributeTransactionReferralPool,
  type EqualReferralShare,
} from "./referral-distribution";
import { resolveReferralSubpathMinorShares } from "./referral-channel-allocation";

export type ReferralSurplusReason =
  | "no_referral_attribution"
  | "referral_minor_unit_remainder";

export type ReferralSettlementPlanInput = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  /** Historical single-chain input. New consolidated callers provide both role paths below. */
  verifiedRootToLeafUserIds?: readonly string[];
  verifiedMerchantRootToLeafUserIds?: readonly string[];
  verifiedCustomerRootToLeafUserIds?: readonly string[];
  verifiedEligibleMerchantIds: readonly string[];
  merchantPathEvidenceState?: "verified_present" | "verified_absent" | "unverified";
  customerPathEvidenceState?: "verified_present" | "verified_absent" | "unverified";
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
    /** Present on consolidated dual-path plans; omitted on historical single-chain plans. */
    treePath?: "merchant" | "customer";
  }>;
  transactionRewards: EqualReferralShare[];
  treeSurplusMinor: number;
  treeHeldMinor: number;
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

  const hasMerchantPath = input.verifiedMerchantRootToLeafUserIds !== undefined;
  const hasCustomerPath = input.verifiedCustomerRootToLeafUserIds !== undefined;
  if (hasMerchantPath !== hasCustomerPath) {
    throw new TypeError("consolidated vertical settlement requires both merchant and customer ancestry inputs");
  }
  if (!hasMerchantPath && (input.merchantPathEvidenceState !== undefined
    || input.customerPathEvidenceState !== undefined)) {
    throw new TypeError("role-bound vertical evidence states require both consolidated ancestry paths");
  }

  let treeRewards: ReferralSettlementPlan["treeRewards"];
  let treeSurplusMinor: number;
  let treeHeldMinor = 0;
  if (hasMerchantPath && hasCustomerPath) {
    const merchantIds = input.verifiedMerchantRootToLeafUserIds!;
    const customerIds = input.verifiedCustomerRootToLeafUserIds!;
    const merchantState = input.merchantPathEvidenceState
      ?? (merchantIds.length > 0 ? "verified_present" : "verified_absent");
    const customerState = input.customerPathEvidenceState
      ?? (customerIds.length > 0 ? "verified_present" : "verified_absent");
    if ((merchantState === "verified_present") !== (merchantIds.length > 0)
      || (customerState === "verified_present") !== (customerIds.length > 0)) {
      throw new TypeError("vertical ancestry identities must agree with their authoritative evidence states");
    }
    const vertical = resolveReferralSubpathMinorShares(
      referralTreeShareMinor, merchantState, customerState,
    );
    const merchantDistribution = distributeRegistrationReferralMinor(
      vertical.merchantShareMinor, merchantIds, treeWeightingRuleVersion,
    );
    const customerDistribution = distributeRegistrationReferralMinor(
      vertical.customerShareMinor, customerIds, treeWeightingRuleVersion,
    );
    treeRewards = [
      ...merchantDistribution.shares.filter((share) => share.amountMinor > 0)
        .map((share) => ({ ...share, treePath: "merchant" as const })),
      ...customerDistribution.shares.filter((share) => share.amountMinor > 0)
        .map((share) => ({ ...share, treePath: "customer" as const })),
    ];
    treeSurplusMinor = vertical.surplusMinor
      + merchantDistribution.undistributedMinor
      + customerDistribution.undistributedMinor;
    treeHeldMinor = vertical.heldMinor;
  } else {
    const treeDistribution = distributeRegistrationReferralMinor(
      referralTreeShareMinor, verifiedRootToLeafUserIds ?? [], treeWeightingRuleVersion,
    );
    treeRewards = treeDistribution.shares.filter((share) => share.amountMinor > 0);
    treeSurplusMinor = treeDistribution.undistributedMinor;
  }
  const transactionDistribution = distributeTransactionReferralPool(
    transactionReferralShareMinor, verifiedEligibleMerchantIds,
  );
  const transactionRewards = transactionDistribution.shares.filter((share) => share.amountMinor > 0);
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
  const treeAccounted = treeRewardTotal + treeSurplusMinor + treeHeldMinor;
  const transactionAccounted = transactionRewardTotal + transactionSurplusMinor;
  const totalReclassifiedMinor = treeRewardTotal + treeSurplusMinor
    + transactionRewardTotal + transactionSurplusMinor;
  const totalAccountedMinor = totalReclassifiedMinor + treeHeldMinor;

  if (
    treeAccounted !== referralTreeShareMinor
    || transactionAccounted !== transactionReferralShareMinor
    || totalAccountedMinor !== allocationReferralShareMinor
    || !Number.isSafeInteger(totalReclassifiedMinor)
    || !Number.isSafeInteger(totalAccountedMinor)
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
    treeHeldMinor,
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
