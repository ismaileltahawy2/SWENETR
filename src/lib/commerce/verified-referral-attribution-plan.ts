import {
  buildReferralSettlementPlan,
  type ReferralSettlementPlan,
} from "./referral-settlement-plan";
import {
  deriveHorizontalRouteReferrers,
  type StockoutJourneyHopAttributionInput,
} from "./stockout-route-referral-attribution";
import type { VerifiedReferralAncestry } from "./referral-ancestry-resolver";

export type VerifiedReferralAttributionInput = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  ancestry: VerifiedReferralAncestry;
  /** Ordered facts loaded from the same fulfilled order's persisted journey. */
  fulfilledJourneyHops: readonly StockoutJourneyHopAttributionInput[];
};

/**
 * Compose the two independent referral channels from already verified,
 * order-bound database evidence. This is a pure planning function: it does not
 * load identity facts, write reward rows, reclassify reserves, or enable payout.
 *
 * Invalid/unverified ancestry fails closed; only a proven absence of an edge
 * is treated as no registration-referral attribution. Horizontal beneficiaries
 * are derived from the persisted journey, never caller-supplied merchant IDs.
 */
export function buildVerifiedReferralAttributionPlan(
  input: VerifiedReferralAttributionInput,
): ReferralSettlementPlan {
  if (!input.ancestry || typeof input.ancestry !== "object" || typeof input.ancestry.ok !== "boolean") {
    throw new TypeError("verified referral ancestry result is required");
  }
  if (!input.ancestry.ok && input.ancestry.reason !== "no_referral_attribution") {
    throw new TypeError("unverified or invalid registration ancestry cannot be settled");
  }

  const rootToLeafUserIds = input.ancestry.ok
    ? input.ancestry.rootToLeafUserIds
    : [];
  // Ordinary fulfilled orders have no stockout journey. An empty persisted-hop
  // set means no horizontal beneficiaries; a non-empty set must pass the full
  // ordered-chain validator.
  const horizontalReferrers = input.fulfilledJourneyHops.length === 0
    ? []
    : deriveHorizontalRouteReferrers(input.fulfilledJourneyHops);
  const verifiedEligibleMerchantIds = horizontalReferrers.map((item) => item.merchantId);

  return buildReferralSettlementPlan({
    allocationReferralShareMinor: input.allocationReferralShareMinor,
    referralTreeShareMinor: input.referralTreeShareMinor,
    transactionReferralShareMinor: input.transactionReferralShareMinor,
    verifiedRootToLeafUserIds: rootToLeafUserIds,
    verifiedEligibleMerchantIds,
  });
}
