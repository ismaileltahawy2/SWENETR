/**
 * Eligibility policy for ordinary horizontal transaction-referral rewards.
 *
 * This is separate from stockout route-attempt eligibility, Association eligibility,
 * and vertical registration referrals. It does not load evidence or persist counters.
 */

export const HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION = "horizontal-referral-eligibility-v1";
export const REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL = 3;
export const MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS = 3;

export const LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION = "horizontal-referral-eligibility-legacy";

/**
 * A route is not an available reward channel merely because it has prior hops:
 * at least one prior merchant must pass the persisted eligibility policy.
 * Historical allocations without eligibility snapshots retain their legacy
 * route-presence interpretation; malformed/current snapshots fail closed.
 */
export function hasEligibleHorizontalReferralChannel(input: {
  ruleVersion: string;
  routeParticipantCount: number;
  decisions: readonly { eligible: boolean }[];
}): boolean {
  if (!Number.isSafeInteger(input.routeParticipantCount) || input.routeParticipantCount < 0
    || !Array.isArray(input.decisions)) return false;
  if (input.ruleVersion === LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION) {
    return input.routeParticipantCount > 0 && input.decisions.length === 0;
  }
  if (input.ruleVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
    || input.decisions.length !== input.routeParticipantCount
    || input.decisions.some((decision) => !decision || typeof decision.eligible !== "boolean")) {
    return false;
  }
  return input.decisions.some((decision) => decision.eligible);
}

export type HorizontalReferralEligibilityInput = {
  /** Current authoritative stock for the merchant's exact canonical product listing. */
  stock: number;
  /** Persisted fulfilled sales by this merchant across the exact canonical product. */
  confirmedFulfilledSalesForExactProduct: number;
  /** Whether this route carries an immutable stockout episode snapshot. The binding remains authoritative
   * after closure while historical orders using this route are settled. */
  stockoutEpisodeBound: boolean;
  /**
   * Qualifying horizontal referral entitlements already committed in the exact episode
   * captured by this route. The cursor is independent of route-attempt numbering and
   * remains bound to the closed historical episode for later order settlement.
   */
  postStockoutEntitlementsInRouteEpisode: number;
  productIdentityVerified: boolean;
  exactCanonicalProductMatch: boolean;
};

export type HorizontalReferralEligibilityReason =
  | "eligible_in_stock"
  | "eligible_within_post_stockout_allowance"
  | "insufficient_sales"
  | "product_identity_unverified"
  | "product_identity_mismatch"
  | "stock_invalid"
  | "entitlement_count_invalid"
  | "stockout_episode_missing"
  | "post_stockout_allowance_exhausted";

/**
 * Evaluate whether a prior merchant in the verified horizontal route can receive
 * this order's horizontal referral reward. The executing merchant exclusion and
 * persisted route membership must be enforced by the caller independently.
 */
export function evaluateHorizontalReferralEligibility(
  input: HorizontalReferralEligibilityInput,
): { eligible: boolean; reason: HorizontalReferralEligibilityReason } {
  if (input.productIdentityVerified !== true) {
    return { eligible: false, reason: "product_identity_unverified" };
  }
  if (input.exactCanonicalProductMatch !== true) {
    return { eligible: false, reason: "product_identity_mismatch" };
  }
  if (
    !Number.isSafeInteger(input.stock)
    || input.stock < 0
  ) {
    return { eligible: false, reason: "stock_invalid" };
  }
  if (
    !Number.isSafeInteger(input.confirmedFulfilledSalesForExactProduct)
    || input.confirmedFulfilledSalesForExactProduct < 0
  ) {
    return { eligible: false, reason: "insufficient_sales" };
  }
  if (
    !Number.isSafeInteger(input.postStockoutEntitlementsInRouteEpisode)
    || input.postStockoutEntitlementsInRouteEpisode < 0
  ) {
    return { eligible: false, reason: "entitlement_count_invalid" };
  }
  if (typeof input.stockoutEpisodeBound !== "boolean") {
    return { eligible: false, reason: "stockout_episode_missing" };
  }
  if (
    input.confirmedFulfilledSalesForExactProduct
    < REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL
  ) {
    return { eligible: false, reason: "insufficient_sales" };
  }

  // A route with no captured episode is treated as unbound legacy/in-stock evidence.
  // Bound routes continue to use their original episode's allowance after that episode closes.
  if (!input.stockoutEpisodeBound) {
    if (input.stock > 0 && input.postStockoutEntitlementsInRouteEpisode === 0) {
      return { eligible: true, reason: "eligible_in_stock" };
    }
    return { eligible: false, reason: "stockout_episode_missing" };
  }

  // Exhaustion remains attached to this immutable route episode after restock closes it.
  // Cancellation stock restoration also cannot reset the captured episode's cursor.
  if (
    input.postStockoutEntitlementsInRouteEpisode
    >= MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS
  ) {
    return { eligible: false, reason: "post_stockout_allowance_exhausted" };
  }

  if (input.stock > 0) {
    return { eligible: true, reason: "eligible_in_stock" };
  }

  return { eligible: true, reason: "eligible_within_post_stockout_allowance" };
}


export type HorizontalReferralRouteParticipant = {
  merchantId: string;
  hopIndex: number;
};

export type HorizontalReferralParticipantEvidence = {
  merchantId: string;
  eligibility: HorizontalReferralEligibilityInput;
};

export type HorizontalReferralParticipantDecision = {
  merchantId: string;
  hopIndex: number;
  eligible: boolean;
  reason: HorizontalReferralEligibilityReason;
};

/**
 * Apply per-merchant eligibility to the already-verified ordered prior merchants
 * from a fulfilled journey. Missing, duplicate, reordered, or executor identities
 * fail closed instead of silently dropping or inventing beneficiaries.
 */
export function resolveEligibleHorizontalRouteReferrers(input: {
  routeParticipants: readonly HorizontalReferralRouteParticipant[];
  participantEvidence: readonly HorizontalReferralParticipantEvidence[];
  executingMerchantId: string;
}): {
  eligibleMerchantIds: string[];
  decisions: HorizontalReferralParticipantDecision[];
} {
  if (!input || typeof input !== "object"
    || typeof input.executingMerchantId !== "string"
    || !input.executingMerchantId.trim()
    || input.executingMerchantId !== input.executingMerchantId.trim()
    || !Array.isArray(input.routeParticipants)
    || !Array.isArray(input.participantEvidence)
    || input.routeParticipants.length > 4
    || input.participantEvidence.length !== input.routeParticipants.length) {
    throw new TypeError("horizontal referral route and participant evidence are incomplete");
  }

  const routeIds = new Set<string>();
  const evidenceByMerchant = new Map<string, HorizontalReferralEligibilityInput>();
  for (let index = 0; index < input.routeParticipants.length; index += 1) {
    const participant = input.routeParticipants[index];
    if (!participant.merchantId.trim()
      || participant.merchantId !== participant.merchantId.trim()
      || participant.merchantId === input.executingMerchantId
      || !Number.isSafeInteger(participant.hopIndex)
      || participant.hopIndex !== index + 1
      || routeIds.has(participant.merchantId)) {
      throw new TypeError("horizontal route participants are duplicated, unordered, or include the executor");
    }
    routeIds.add(participant.merchantId);
  }

  for (const evidence of input.participantEvidence) {
    if (!evidence.merchantId.trim()
      || evidence.merchantId !== evidence.merchantId.trim()
      || !routeIds.has(evidence.merchantId)
      || evidenceByMerchant.has(evidence.merchantId)) {
      throw new TypeError("horizontal eligibility evidence does not map one-to-one to route participants");
    }
    evidenceByMerchant.set(evidence.merchantId, evidence.eligibility);
  }

  const decisions = input.routeParticipants.map((participant) => {
    const eligibility = evidenceByMerchant.get(participant.merchantId);
    if (!eligibility) {
      throw new TypeError("horizontal participant eligibility evidence is missing");
    }
    const result = evaluateHorizontalReferralEligibility(eligibility);
    return {
      merchantId: participant.merchantId,
      hopIndex: participant.hopIndex,
      eligible: result.eligible,
      reason: result.reason,
    };
  });

  return {
    eligibleMerchantIds: decisions.filter((decision) => decision.eligible)
      .map((decision) => decision.merchantId),
    decisions,
  };
}
