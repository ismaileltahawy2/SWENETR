import {
  distributeReferralTreePool,
  distributeTransactionReferralPool,
  type TreeReferralShare,
  type EqualReferralShare,
} from "./referral-distribution";

export type ReferralSurplusReason =
  | "no_referral_attribution"
  | "referral_minor_unit_remainder";

export type ReferralSettlementPlanInput = {
  allocationReferralShareMinor: number;
  /** Combined vertical registration-code share (20% of platform commission). */
  referralTreeShareMinor: number;
  /** Horizontal sale-route share (20% of platform commission). */
  transactionReferralShareMinor: number;
  verifiedCustomerRootToLeafUserIds: readonly string[];
  verifiedMerchantRootToLeafUserIds: readonly string[];
  /**
   * Distinct merchant beneficiaries derived only from server-verified sale-route
   * evidence. Never derive this cohort from either registration-code ancestry.
   */
  verifiedEligibleMerchantIds: readonly string[];
};

export type ReferralSettlementPlan = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  customerTreeShareMinor: number;
  merchantTreeShareMinor: number;
  customerTreeRewards: TreeReferralShare[];
  merchantTreeRewards: TreeReferralShare[];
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
 * The vertical 20% is split into two independently verified paths:
 * customer ancestry and selling-merchant ancestry. If both exist, each gets
 * half; an odd minor unit is assigned to the customer path deterministically.
 * If only one exists, it receives the full vertical pool. If neither exists,
 * the full vertical pool is classified as no-attribution surplus.
 *
 * Inputs must already be resolved and verified by the server. This function
 * performs no database writes, does not resolve beneficiary eligibility, and
 * does not enable settlement or payout.
 */
export function buildReferralSettlementPlan(
  input: ReferralSettlementPlanInput,
): ReferralSettlementPlan {
  const {
    allocationReferralShareMinor,
    referralTreeShareMinor,
    transactionReferralShareMinor,
    verifiedCustomerRootToLeafUserIds,
    verifiedMerchantRootToLeafUserIds,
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

  const hasCustomerPath = verifiedCustomerRootToLeafUserIds.length > 0;
  const hasMerchantPath = verifiedMerchantRootToLeafUserIds.length > 0;
  let customerTreeShareMinor = 0;
  let merchantTreeShareMinor = 0;
  if (hasCustomerPath && hasMerchantPath) {
    customerTreeShareMinor = Math.floor(referralTreeShareMinor / 2);
    merchantTreeShareMinor = customerTreeShareMinor;
  } else if (hasCustomerPath) {
    customerTreeShareMinor = referralTreeShareMinor;
  } else if (hasMerchantPath) {
    merchantTreeShareMinor = referralTreeShareMinor;
  }

  const customerTreeDistribution = distributeReferralTreePool(
    customerTreeShareMinor,
    verifiedCustomerRootToLeafUserIds,
  );
  const merchantTreeDistribution = distributeReferralTreePool(
    merchantTreeShareMinor,
    verifiedMerchantRootToLeafUserIds,
  );
  const transactionDistribution = distributeTransactionReferralPool(
    transactionReferralShareMinor,
    verifiedEligibleMerchantIds,
  );

  const customerTreeRewards = customerTreeDistribution.shares.filter((share) => share.amountMinor > 0);
  const merchantTreeRewards = merchantTreeDistribution.shares.filter((share) => share.amountMinor > 0);
  const transactionRewards = transactionDistribution.shares.filter((share) => share.amountMinor > 0);
  const unassignedTreeMinor = referralTreeShareMinor - customerTreeShareMinor - merchantTreeShareMinor;
  const treeSurplusMinor = customerTreeDistribution.undistributedMinor
    + merchantTreeDistribution.undistributedMinor
    + unassignedTreeMinor;
  const transactionSurplusMinor = transactionDistribution.undistributedMinor;

  const surplusReclassifications: ReferralSettlementPlan["surplusReclassifications"] = [];
  if (treeSurplusMinor > 0) {
    surplusReclassifications.push({
      componentKey: "referral_tree",
      reason: hasCustomerPath || hasMerchantPath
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
  const merchantRewardTotal = merchantTreeRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  const transactionRewardTotal = transactionRewards.reduce((sum, share) => sum + share.amountMinor, 0);
  const customerAccounted = customerRewardTotal + customerTreeDistribution.undistributedMinor;
  const merchantAccounted = merchantRewardTotal + merchantTreeDistribution.undistributedMinor;
  const transactionAccounted = transactionRewardTotal + transactionSurplusMinor;
  const totalReclassifiedMinor = customerAccounted + merchantAccounted
    + unassignedTreeMinor + transactionAccounted;

  if (
    customerAccounted !== customerTreeShareMinor
    || merchantAccounted !== merchantTreeShareMinor
    || customerTreeShareMinor + merchantTreeShareMinor !== referralTreeShareMinor
    || transactionAccounted !== transactionReferralShareMinor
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
    merchantTreeRewards,
    transactionRewards,
    treeSurplusMinor,
    transactionSurplusMinor,
    surplusByReason,
    surplusReclassifications,
    totalReclassifiedMinor,
  };
}
