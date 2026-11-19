import {
  buildVersionedReferralSettlementPlan,
  type ReferralSettlementPlan,
  type VersionedReferralSettlementPlanInput,
} from "./referral-settlement-plan";
import {
  deriveHorizontalRouteReferrers,
  type StockoutJourneyHopAttributionInput,
} from "./stockout-route-referral-attribution";
import type { VerifiedReferralAncestry } from "./referral-ancestry-resolver";
import { REGISTRATION_TREE_RULE_V1, type RegistrationTreeRuleVersion } from "./registration-referral-weighting";
import type { ReferralV3Evidence } from "./referral-v3-order-evidence";

export type VerifiedReferralAttributionInput = {
  allocationReferralShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  /** Customer-side ancestry retained under the legacy property name. */
  ancestry: VerifiedReferralAncestry;
  /** Optional merchant-side ancestry activates the consolidated dual-vertical planner. */
  merchantAncestry?: VerifiedReferralAncestry;
  /** Role-bound immutable evidence retained in the settlement attribution snapshot. */
  merchantAncestryEvidence?: ReferralV3Evidence | null;
  customerAncestryEvidence?: ReferralV3Evidence | null;
  /** Ordered facts loaded from the same fulfilled order's persisted journey. */
  fulfilledJourneyHops: readonly StockoutJourneyHopAttributionInput[];
  /** Persisted fulfillment-time eligibility filter; omitted only for legacy allocations. */
  eligibleHorizontalMerchantIds?: readonly string[];
  /** Both order principals, excluded from every referral beneficiary channel. */
  excludedPrincipalUserIds?: readonly string[];
};

export type VersionedVerifiedReferralAttributionInput = VerifiedReferralAttributionInput & {
  /** Must be copied from the immutable order/allocation tree-weighting snapshot. */
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
};

function buildVerifiedReferralAttributionPlanForVersion(
  input: VerifiedReferralAttributionInput,
  treeWeightingRuleVersion: RegistrationTreeRuleVersion,
): ReferralSettlementPlan {
  if (!input.ancestry || typeof input.ancestry !== "object" || typeof input.ancestry.ok !== "boolean") {
    throw new TypeError("verified referral ancestry result is required");
  }
  const customerEvidenceState = input.customerAncestryEvidence?.state;
  const customerUnverified = customerEvidenceState === "unverified";
  if (!input.ancestry.ok && input.ancestry.reason !== "no_referral_attribution" && !customerUnverified) {
    throw new TypeError("unverified or invalid registration ancestry cannot be settled without explicit unverified order evidence");
  }

  const rootToLeafUserIds = input.ancestry.ok
    ? input.ancestry.rootToLeafUserIds
    : [];
  let merchantRootToLeafUserIds: readonly string[] | undefined;
  if (input.merchantAncestry !== undefined) {
    if (!input.merchantAncestry || typeof input.merchantAncestry !== "object"
      || typeof input.merchantAncestry.ok !== "boolean"
      || (!input.merchantAncestry.ok && input.merchantAncestry.reason !== "no_referral_attribution"
        && input.merchantAncestryEvidence?.state !== "unverified")) {
      throw new TypeError("merchant-side ancestry is unverified or invalid without explicit unverified order evidence");
    }
    merchantRootToLeafUserIds = input.merchantAncestry.ok
      ? input.merchantAncestry.rootToLeafUserIds
      : [];
  }
  // Ordinary fulfilled orders have no stockout journey. An empty persisted-hop
  // set means no horizontal beneficiaries; a non-empty set must pass the full
  // ordered-chain validator.
  let horizontalReferrers = input.fulfilledJourneyHops.length === 0
    ? []
    : deriveHorizontalRouteReferrers(input.fulfilledJourneyHops);
  if (input.eligibleHorizontalMerchantIds !== undefined) {
    const eligibleIds = new Set(input.eligibleHorizontalMerchantIds);
    if (eligibleIds.size !== input.eligibleHorizontalMerchantIds.length
      || input.eligibleHorizontalMerchantIds.some((merchantId) =>
        !horizontalReferrers.some((referrer) => referrer.merchantId === merchantId))) {
      throw new Error("horizontal eligibility filter is not a unique subset of verified route referrers");
    }
    horizontalReferrers = horizontalReferrers.filter((referrer) => eligibleIds.has(referrer.merchantId));
  }
  const verifiedEligibleMerchantIds = horizontalReferrers.map((item) => item.merchantId);
  if (input.excludedPrincipalUserIds !== undefined) {
    const excluded = input.excludedPrincipalUserIds;
    if (excluded.length < 1 || excluded.length > 2
      || excluded.some((id) => typeof id !== "string" || !id.trim() || id.trim() !== id)
      || new Set(excluded).size !== excluded.length) {
      throw new TypeError("available order principals must be distinct valid identities for cross-channel exclusion");
    }
    const excludedSet = new Set(excluded);
    if (rootToLeafUserIds.some((id) => excludedSet.has(id))
      || (merchantRootToLeafUserIds ?? []).some((id) => excludedSet.has(id))
      || verifiedEligibleMerchantIds.some((id) => excludedSet.has(id))) {
      throw new TypeError("neither order principal may receive a vertical or horizontal referral reward");
    }
  }

  const versionedInput: VersionedReferralSettlementPlanInput = {
    allocationReferralShareMinor: input.allocationReferralShareMinor,
    referralTreeShareMinor: input.referralTreeShareMinor,
    transactionReferralShareMinor: input.transactionReferralShareMinor,
    ...(merchantRootToLeafUserIds === undefined
      ? { verifiedRootToLeafUserIds: rootToLeafUserIds }
      : {
          verifiedMerchantRootToLeafUserIds: merchantRootToLeafUserIds,
          verifiedCustomerRootToLeafUserIds: rootToLeafUserIds,
          merchantPathEvidenceState: input.merchantAncestryEvidence?.state
            ?? (merchantRootToLeafUserIds.length > 0 ? "verified_present" : "verified_absent"),
          customerPathEvidenceState: input.customerAncestryEvidence?.state
            ?? (rootToLeafUserIds.length > 0 ? "verified_present" : "verified_absent"),
        }),
    verifiedEligibleMerchantIds,
    treeWeightingRuleVersion,
  };
  return buildVersionedReferralSettlementPlan(versionedInput);
}

/** Historical compatibility entry point; preserves v1 until order-bound snapshots are wired. */
export function buildVerifiedReferralAttributionPlan(
  input: VerifiedReferralAttributionInput,
): ReferralSettlementPlan {
  return buildVerifiedReferralAttributionPlanForVersion(input, REGISTRATION_TREE_RULE_V1);
}

/** Version-explicit attribution planner for callers holding the immutable order/allocation version. */
export function buildVersionedVerifiedReferralAttributionPlan(
  input: VersionedVerifiedReferralAttributionInput,
): ReferralSettlementPlan {
  return buildVerifiedReferralAttributionPlanForVersion(input, input.treeWeightingRuleVersion);
}
