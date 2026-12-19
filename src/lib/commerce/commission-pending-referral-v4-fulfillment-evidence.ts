import type { ReferralV3OrderEvidence, ReferralV3Evidence } from "./referral-v3-order-evidence";
import type { ReferralV3RoleAncestryResult } from "./referral-v3-role-ancestry-loader";
import type { ReferralV3HorizontalMerchantPreflightResult } from "./referral-v3-horizontal-merchant-preflight";
import type { HorizontalReferralEligibilityDecision } from "./horizontal-referral-eligibility-evidence";
import {
  HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
  type HorizontalReferralEligibilityReason,
} from "./horizontal-referral-eligibility";
import { deriveHorizontalRouteReferrers } from "./stockout-route-referral-attribution";
import { buildStockoutRouteJourneySnapshot } from "./stockout-route-journey-snapshot";

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

const horizontalEligibilityReasons = new Set<HorizontalReferralEligibilityReason>([
  "eligible_in_stock",
  "eligible_within_post_stockout_allowance",
  "insufficient_sales",
  "product_identity_unverified",
  "product_identity_mismatch",
  "stock_invalid",
  "entitlement_count_invalid",
  "stockout_episode_missing",
  "post_stockout_allowance_exhausted",
]);

export type PendingReferralV4FulfillmentEvidenceInput = {
  orderId: string;
  orderProductId: string;
  merchantId: string;
  customerId: string | null;
  merchantPath: ReferralV3RoleAncestryResult;
  customerPath: ReferralV3RoleAncestryResult | null;
  routePreflight: ReferralV3HorizontalMerchantPreflightResult;
  horizontalEvidenceVerified: boolean;
  canonicalProductId: string | null;
  eligibilitySnapshotJson: string | null;
  eligibilitySnapshotSha256: string;
  eligibilityDecisions: readonly (HorizontalReferralEligibilityDecision & { id: string })[];
  fulfilledEvidenceId: string | null;
  fulfilledEventId: string | null;
};

export type PendingReferralV4FulfillmentEvidence = {
  orderEvidence: ReferralV3OrderEvidence;
  verticalMerchantRecipients: { id: string; depthFromRoot: number }[];
  verticalCustomerRecipients: { id: string; depthFromRoot: number }[];
  horizontalMerchantRecipients: { id: string }[];
};

/**
 * Build V4 evidence from the accepted-order preflight that is about to be
 * committed atomically with the order transition and the exact route IDs.
 * The evidence is not sufficient by itself: callers must insert the route
 * evidence/event statements before the V4 plan commit in the same D1 batch.
 */
export async function buildPendingReferralV4FulfillmentEvidence(
  input: PendingReferralV4FulfillmentEvidenceInput,
): Promise<PendingReferralV4FulfillmentEvidence> {
  const validRolePath = (
    path: ReferralV3RoleAncestryResult,
    subjectId: string,
  ): boolean => {
    const evidence = path.evidence;
    if (evidence.orderId !== input.orderId || evidence.subjectId !== subjectId
      || !Array.isArray(evidence.evidenceIds) || evidence.evidenceIds.some((id) => !clean(id))
      || new Set(evidence.evidenceIds).size !== evidence.evidenceIds.length
      || !Array.isArray(evidence.beneficiaryIds) || evidence.beneficiaryIds.some((id) => !clean(id))
      || new Set(evidence.beneficiaryIds).size !== evidence.beneficiaryIds.length
      || !Array.isArray(path.beneficiaryIdsRootToLeaf)
      || evidence.beneficiaryIds.length !== path.beneficiaryIdsRootToLeaf.length
      || evidence.beneficiaryIds.some((id, index) => id !== path.beneficiaryIdsRootToLeaf[index])) {
      return false;
    }
    if (evidence.state === "unverified") {
      return evidence.authoritativeComplete === false && evidence.snapshotDigest === null
        && evidence.beneficiaryIds.length === 0 && path.beneficiaryIdsRootToLeaf.length === 0;
    }
    if (evidence.state !== "verified_present" && evidence.state !== "verified_absent") return false;
    if (evidence.state === "verified_present" && evidence.beneficiaryIds.length === 0) return false;
    if (evidence.state === "verified_absent" && evidence.beneficiaryIds.length !== 0) return false;
    return evidence.authoritativeComplete === true
      && /^[0-9a-f]{64}$/.test(evidence.snapshotDigest ?? "")
      && evidence.evidenceIds.length > 0;
  };
  if (!clean(input.orderId) || !clean(input.orderProductId) || !clean(input.merchantId)
    || (input.customerId !== null && !clean(input.customerId))
    || (input.customerId === null && input.customerPath !== null)
    || (input.canonicalProductId !== null && !clean(input.canonicalProductId))
    || typeof input.horizontalEvidenceVerified !== "boolean"
    || !validRolePath(input.merchantPath, input.merchantId)) {
    throw new TypeError("V4 fulfillment evidence lacks a valid order-bound merchant ancestry state");
  }

  const guestPrincipalId = "guest-order:" + input.orderId;
  let customerEvidence: ReferralV3Evidence;
  if (input.customerId) {
    const path = input.customerPath;
    if (!path || !validRolePath(path, input.customerId)) {
      throw new TypeError("V4 fulfillment evidence lacks a valid order-bound customer ancestry state");
    }
    customerEvidence = path.evidence.state === "unverified"
      ? { ...path.evidence }
      : {
          ...path.evidence,
          source: "referral_tree_edges.role_bound.customer.accepted_preflight_vault_bound",
        };
  } else {
    const evidenceId = "guest-customer-absence:" + input.orderId;
    const canonical = JSON.stringify({
      orderId: input.orderId,
      customerUserId: null,
      source: "orders.customer_user_id",
      reason: "guest_order_has_no_authenticated_customer_principal",
    });
    customerEvidence = {
      state: "verified_absent",
      orderId: input.orderId,
      subjectId: guestPrincipalId,
      source: "orders.customer_user_id.null_guest_order",
      evidenceIds: [evidenceId],
      beneficiaryIds: [],
      snapshotDigest: await sha256Hex(canonical),
      authoritativeComplete: true,
    };
  }

  const merchantEvidence: ReferralV3Evidence = input.merchantPath.evidence.state === "unverified"
    ? { ...input.merchantPath.evidence }
    : {
        ...input.merchantPath.evidence,
        source: "referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound",
      };

  if (!input.horizontalEvidenceVerified) {
    if (input.eligibilitySnapshotJson !== null || input.eligibilitySnapshotSha256 !== ""
      || input.eligibilityDecisions.length !== 0) {
      throw new TypeError("Unverified V4 horizontal evidence cannot carry partial eligibility snapshot material");
    }
  } else {
    if (!input.eligibilitySnapshotJson
      || !/^[0-9a-f]{64}$/.test(input.eligibilitySnapshotSha256)
      || await sha256Hex(input.eligibilitySnapshotJson) !== input.eligibilitySnapshotSha256) {
      throw new TypeError("V4 horizontal eligibility snapshot digest does not match its canonical JSON");
    }
    let parsedSnapshot: {
      policyVersion?: unknown;
      canonicalProductId?: unknown;
      executingMerchantId?: unknown;
      decisions?: unknown;
    };
    try {
      parsedSnapshot = JSON.parse(input.eligibilitySnapshotJson);
    } catch {
      throw new TypeError("V4 horizontal eligibility snapshot is not valid JSON");
    }
    if (!parsedSnapshot || typeof parsedSnapshot !== "object" || Array.isArray(parsedSnapshot)
      || parsedSnapshot.policyVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      || parsedSnapshot.canonicalProductId !== input.canonicalProductId
      || parsedSnapshot.executingMerchantId !== input.merchantId
      || !Array.isArray(parsedSnapshot.decisions)
      || parsedSnapshot.decisions.length !== input.eligibilityDecisions.length) {
      throw new TypeError("V4 horizontal eligibility snapshot is not bound to the order, merchant, and decision set");
    }
    const snapshotDecisions = input.eligibilityDecisions.map((decision) => {
      const reasonIsEligible = decision.reason === "eligible_in_stock"
        || decision.reason === "eligible_within_post_stockout_allowance";
      if (!clean(decision.id) || !clean(decision.merchantId) || !clean(decision.routeHopId)
        || !clean(decision.canonicalProductId) || !clean(decision.stockoutEpisodeId)
        || !clean(decision.snapshotJson)
        || !Number.isSafeInteger(decision.hopIndex) || decision.hopIndex < 1
        || !Number.isSafeInteger(decision.priorFulfilledSales) || decision.priorFulfilledSales < 0
        || !Number.isSafeInteger(decision.stockAtDecision) || decision.stockAtDecision < 0
        || !Number.isSafeInteger(decision.entitlementCountBefore) || decision.entitlementCountBefore < 0
        || typeof decision.eligible !== "boolean"
        || !horizontalEligibilityReasons.has(decision.reason)
        || (decision.eligible !== reasonIsEligible)
        || (decision.eligible
          ? decision.entitlementSequence !== decision.entitlementCountBefore + 1
          : decision.entitlementSequence !== null)
        || (decision.entitlementSequence !== null
          && (!Number.isSafeInteger(decision.entitlementSequence) || decision.entitlementSequence < 1))) {
        throw new TypeError("V4 horizontal eligibility decision contains invalid typed or policy-bound fields");
      }
      let snapshotDecision: unknown;
      try {
        snapshotDecision = JSON.parse(decision.snapshotJson);
      } catch {
        throw new TypeError("V4 horizontal eligibility decision snapshot is not valid JSON");
      }
      if (!snapshotDecision || typeof snapshotDecision !== "object" || Array.isArray(snapshotDecision)) {
        throw new TypeError("V4 horizontal eligibility decision snapshot must be an object");
      }
      const row = snapshotDecision as Record<string, unknown>;
      if (row.policyVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
        || row.merchantId !== decision.merchantId
        || row.hopIndex !== decision.hopIndex
        || row.routeHopId !== decision.routeHopId
        || row.canonicalProductId !== decision.canonicalProductId
        || row.priorFulfilledSales !== decision.priorFulfilledSales
        || row.stockAtDecision !== decision.stockAtDecision
        || row.stockoutEpisodeId !== decision.stockoutEpisodeId
        || row.entitlementCountBefore !== decision.entitlementCountBefore
        || row.entitlementSequence !== decision.entitlementSequence
        || row.eligible !== decision.eligible
        || row.reason !== decision.reason) {
        throw new TypeError("V4 horizontal eligibility decision fields do not match their immutable snapshot");
      }
      const canonicalDecision = {
        policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        merchantId: decision.merchantId,
        hopIndex: decision.hopIndex,
        routeHopId: decision.routeHopId,
        canonicalProductId: decision.canonicalProductId,
        priorFulfilledSales: decision.priorFulfilledSales,
        stockAtDecision: decision.stockAtDecision,
        stockoutEpisodeId: decision.stockoutEpisodeId,
        entitlementCountBefore: decision.entitlementCountBefore,
        entitlementSequence: decision.entitlementSequence,
        eligible: decision.eligible,
        reason: decision.reason,
      };
      if (JSON.stringify(canonicalDecision) !== decision.snapshotJson) {
        throw new TypeError("V4 horizontal eligibility decision snapshot is not canonical");
      }
      return canonicalDecision;
    });
    const canonicalSnapshot = JSON.stringify({
      policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      canonicalProductId: input.canonicalProductId,
      executingMerchantId: input.merchantId,
      decisions: snapshotDecisions,
    });
    if (canonicalSnapshot !== input.eligibilitySnapshotJson) {
      throw new TypeError("V4 horizontal eligibility snapshot is not canonical or does not match its decision snapshots");
    }
  }

  const route = input.routePreflight;
  let horizontalEvidence: ReferralV3Evidence;
  if (route.evidence.state === "unverified") {
    if (input.horizontalEvidenceVerified
      || route.journeyId !== null || route.orderPendingEventJourneyId !== null
      || route.intentId !== null || route.intentRouteId !== null || route.intentTerminalHopId !== null
      || route.resolutionPolicyVersion !== null || route.startingRouteId !== null
      || route.terminalHopId !== null || route.pathSnapshotJson !== null
      || route.pathSnapshotSha256 !== null || route.hops.length !== 0
      || route.recipientIdsInJourneyOrder.length !== 0
      || route.evidence.orderId !== input.orderId
      || route.evidence.subjectId !== input.merchantId
      || route.evidence.source !== "stockout_route_order_intents.accepted_order_preflight"
      || route.evidence.authoritativeComplete !== false
      || route.evidence.snapshotDigest !== null
      || route.evidence.beneficiaryIds.length !== 0
      || route.evidence.evidenceIds.length !== 1
      || route.evidence.evidenceIds[0] !== "stockout-route-preflight:" + input.orderId
      || input.fulfilledEvidenceId !== null || input.fulfilledEventId !== null
      || input.eligibilityDecisions.length !== 0) {
      throw new TypeError("V4 unverified route preflight contains partial or mismatched route material");
    }
    horizontalEvidence = {
      state: "unverified",
      orderId: input.orderId,
      subjectId: input.merchantId,
      source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
      evidenceIds: [...route.evidence.evidenceIds, "route-preflight-unverified:" + input.orderId],
      beneficiaryIds: [],
      snapshotDigest: null,
      authoritativeComplete: false,
    };
  } else if (route.evidence.state === "verified_absent") {
    if (route.journeyId !== null || route.orderPendingEventJourneyId !== null
      || route.intentId !== null || route.intentRouteId !== null || route.intentTerminalHopId !== null
      || route.resolutionPolicyVersion !== null || route.startingRouteId !== null
      || route.terminalHopId !== null || route.pathSnapshotJson !== null
      || route.pathSnapshotSha256 !== null || route.hops.length !== 0
      || route.recipientIdsInJourneyOrder.length !== 0
      || route.evidence.beneficiaryIds.length !== 0
      || route.evidence.evidenceIds.length !== 1
      || route.evidence.evidenceIds[0] !== "stockout-route-preflight:" + input.orderId
      || route.evidence.evidenceIds.some((id) => !clean(id))
      || route.evidence.orderId !== input.orderId
      || route.evidence.subjectId !== input.merchantId
      || route.evidence.source !== "stockout_route_order_intents.accepted_order_preflight"
      || route.evidence.authoritativeComplete !== true
      || !/^[0-9a-f]{64}$/.test(route.evidence.snapshotDigest ?? "")
      || route.evidence.snapshotDigest !== await sha256Hex(JSON.stringify({
        orderId: input.orderId,
        orderStatus: "accepted",
        orderMerchantId: input.merchantId,
        orderProductId: input.orderProductId,
        canonicalProductId: input.canonicalProductId,
        executingMerchantId: input.merchantId,
        routeIntentCount: 0,
        journeyCount: 0,
        fulfilledEvidenceCount: 0,
        resolvedEventCount: 0,
        orderPendingEventCount: 0,
        journeyEventCount: 0,
        queryEvidenceId: "stockout-route-preflight:" + input.orderId,
      }))
      || input.fulfilledEvidenceId !== null || input.fulfilledEventId !== null
      || input.eligibilityDecisions.length !== 0) {
      throw new TypeError("V4 verified-absent route evidence contains unexpected route material");
    }
    if (input.horizontalEvidenceVerified) {
      if (input.eligibilityDecisions.length !== 0) {
        throw new TypeError("V4 verified-absent route cannot contain horizontal eligibility decisions");
      }
      horizontalEvidence = {
        state: "verified_absent",
        orderId: input.orderId,
        subjectId: input.merchantId,
        source: "horizontal_referral_eligibility.accepted_order_preflight",
        evidenceIds: [...route.evidence.evidenceIds, "horizontal-eligibility-preflight:" + input.orderId],
        beneficiaryIds: [],
        snapshotDigest: input.eligibilitySnapshotSha256,
        authoritativeComplete: true,
      };
    } else {
      horizontalEvidence = {
        state: "unverified",
        orderId: input.orderId,
        subjectId: input.merchantId,
        source: "horizontal_referral_eligibility.accepted_order_preflight",
        evidenceIds: [...route.evidence.evidenceIds, "horizontal-eligibility-unverified:" + input.orderId],
        beneficiaryIds: [],
        snapshotDigest: null,
        authoritativeComplete: false,
      };
    }
  } else if (route.evidence.state === "verified_present") {
    if (!clean(input.fulfilledEvidenceId) || !clean(input.fulfilledEventId)
      || !clean(route.journeyId) || route.orderPendingEventJourneyId !== route.journeyId
      || !clean(route.intentId) || !clean(route.intentRouteId) || !clean(route.intentTerminalHopId)
      || !clean(route.resolutionPolicyVersion) || !clean(route.startingRouteId)
      || !clean(route.terminalHopId) || !route.pathSnapshotJson || !route.pathSnapshotSha256
      || !/^[0-9a-f]{64}$/.test(route.pathSnapshotSha256)
      || route.evidence.orderId !== input.orderId
      || route.evidence.subjectId !== input.merchantId
      || route.evidence.source !== "stockout_route_order_intents.accepted_order_preflight"
      || route.evidence.authoritativeComplete !== true
      || !/^[0-9a-f]{64}$/.test(route.evidence.snapshotDigest ?? "")
      || route.evidence.snapshotDigest !== route.pathSnapshotSha256
      || await sha256Hex(route.pathSnapshotJson) !== route.pathSnapshotSha256
      || route.hops.length === 0
      || route.evidence.evidenceIds.length !== 5 + (2 * route.hops.length)
      || route.evidence.evidenceIds.some((id) => !clean(id))
      || new Set(route.evidence.evidenceIds).size !== route.evidence.evidenceIds.length
      || route.evidence.beneficiaryIds.length !== route.recipientIdsInJourneyOrder.length
      || route.evidence.beneficiaryIds.some((id,index) => id !== route.recipientIdsInJourneyOrder[index])
      || new Set(route.recipientIdsInJourneyOrder).size !== route.recipientIdsInJourneyOrder.length) {
      throw new TypeError("V4 horizontal route proof is not complete for the pending-vault fulfillment batch");
    }
    const canonicalRouteSnapshot = buildStockoutRouteJourneySnapshot(
      route.resolutionPolicyVersion!,
      route.hops.map((hop) => ({
        hopIndex: hop.hopIndex,
        routeId: hop.routeId,
        originalProductId: hop.originalProductId,
        originalMerchantId: hop.originalMerchantId,
        receivingProductId: hop.receivingProductId,
        receivingMerchantId: hop.receivingMerchantId,
        canonicalProductId: hop.canonicalProductId,
        manufacturingYear: hop.manufacturingYear,
        routeStatus: hop.routeStatus,
      })),
    );
    const routeReferrers = deriveHorizontalRouteReferrers(route.hops);
    const expectedRecipientIds = routeReferrers.map((item) => item.merchantId);
    const firstHop = route.hops[0];
    const lastHop = route.hops[route.hops.length - 1];
    const expectedRouteEvidenceIds = [
      "stockout-route-preflight:" + input.orderId,
      route.journeyId!,
      route.intentId!,
      route.evidence.evidenceIds[3],
      route.evidence.evidenceIds[4],
      ...route.hops.flatMap((hop) => [hop.hopId, hop.routeId]),
    ];
    if (route.evidence.evidenceIds[0] !== "stockout-route-preflight:" + input.orderId
      || route.evidence.evidenceIds[1] !== route.journeyId
      || route.evidence.evidenceIds[2] !== route.intentId
      || !clean(route.evidence.evidenceIds[3])
      || !clean(route.evidence.evidenceIds[4])
      || route.evidence.evidenceIds.some((id, index) => id !== expectedRouteEvidenceIds[index])
      || canonicalRouteSnapshot !== route.pathSnapshotJson
      || await sha256Hex(canonicalRouteSnapshot) !== route.pathSnapshotSha256
      || !firstHop || !lastHop
      || firstHop.routeId !== route.startingRouteId
      || firstHop.predecessorHopId !== null
      || lastHop.hopId !== route.terminalHopId
      || lastHop.hopId !== route.intentTerminalHopId
      || lastHop.routeId !== route.intentRouteId
      || lastHop.receivingMerchantId !== input.merchantId
      || lastHop.receivingProductId !== input.orderProductId
      || lastHop.canonicalProductId !== input.canonicalProductId
      || route.hops.some((hop, index) => !clean(hop.hopId) || !clean(hop.journeyId)
        || !clean(hop.routeId) || (hop.stockoutEpisodeId !== null && !clean(hop.stockoutEpisodeId))
        || hop.journeyId !== route.journeyId
        || hop.predecessorHopId !== (index === 0 ? null : route.hops[index - 1]?.hopId))
      || expectedRecipientIds.length !== route.recipientIdsInJourneyOrder.length
      || expectedRecipientIds.some((id, index) => id !== route.recipientIdsInJourneyOrder[index])
      || expectedRecipientIds.length !== route.evidence.beneficiaryIds.length
      || expectedRecipientIds.some((id, index) => id !== route.evidence.beneficiaryIds[index])
      || expectedRouteEvidenceIds.length !== route.evidence.evidenceIds.length) {
      throw new TypeError("V4 route hops, terminal recipient, and evidence identifiers do not match the canonical journey snapshot");
    }
    if (!input.horizontalEvidenceVerified) {
      const evidenceIds = [
        ...route.evidence.evidenceIds,
        input.fulfilledEvidenceId,
        input.fulfilledEventId,
        "horizontal-eligibility-unverified:" + input.orderId,
      ];
      if (evidenceIds.some((id) => !clean(id)) || new Set(evidenceIds).size !== evidenceIds.length) {
        throw new TypeError("Unverified V4 horizontal evidence identifiers must be unique");
      }
      horizontalEvidence = {
        state: "unverified",
        orderId: input.orderId,
        subjectId: input.merchantId,
        source: "horizontal_referral_eligibility.accepted_order_preflight",
        evidenceIds,
        beneficiaryIds: [],
        snapshotDigest: null,
        authoritativeComplete: false,
      };
    } else {
      if (input.eligibilityDecisions.length !== route.hops.length
        || input.canonicalProductId === null
        || route.hops.some((hop) => hop.canonicalProductId !== input.canonicalProductId)) {
        throw new TypeError("V4 horizontal eligibility snapshot is incomplete for the immutable route");
      }
      const eligible = input.eligibilityDecisions
        .filter((decision) => decision.eligible)
        .map((decision) => decision.merchantId);
      const routeParticipants = new Set(route.evidence.beneficiaryIds);
      if (eligible.some((id) => !routeParticipants.has(id))
        || new Set(eligible).size !== eligible.length
        || input.eligibilityDecisions.some((decision, index) =>
          decision.routeHopId !== route.hops[index]?.hopId
          || decision.hopIndex !== route.hops[index]?.hopIndex
          || decision.merchantId !== route.hops[index]?.originalMerchantId
          || decision.canonicalProductId !== input.canonicalProductId
          || !clean(decision.stockoutEpisodeId)
          || decision.stockoutEpisodeId !== route.hops[index]?.stockoutEpisodeId)) {
        throw new TypeError("V4 horizontal eligibility rows do not match the immutable ordered route hops");
      }
      const evidenceIds = [
        ...route.evidence.evidenceIds,
        input.fulfilledEvidenceId,
        input.fulfilledEventId,
        ...input.eligibilityDecisions.map((decision) => decision.id),
      ];
      if (evidenceIds.some((id) => !clean(id)) || new Set(evidenceIds).size !== evidenceIds.length) {
        throw new TypeError("V4 horizontal evidence identifiers must be unique and complete");
      }
      const snapshotDigest = await sha256Hex(JSON.stringify({
        orderId: input.orderId,
        journeyId: route.journeyId,
        intentId: route.intentId,
        pathSnapshotSha256: route.pathSnapshotSha256,
        fulfilledEvidenceId: input.fulfilledEvidenceId,
        fulfilledEventId: input.fulfilledEventId,
        eligibilitySnapshotSha256: input.eligibilitySnapshotSha256,
        eligibilityDecisions: input.eligibilityDecisions.map((decision) => ({
          id: decision.id,
          merchantId: decision.merchantId,
          routeHopId: decision.routeHopId,
          hopIndex: decision.hopIndex,
          eligible: decision.eligible,
          reason: decision.reason,
          snapshotJson: decision.snapshotJson,
        })),
        eligibleBeneficiaryIds: eligible,
      }));
      horizontalEvidence = {
        state: eligible.length > 0 ? "verified_present" : "verified_absent",
        orderId: input.orderId,
        subjectId: input.merchantId,
        source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
        evidenceIds,
        beneficiaryIds: eligible,
        snapshotDigest,
        authoritativeComplete: true,
      };
    }
  } else {
    throw new TypeError("V4 route preflight state is not recognized");
  }

  const orderEvidence: ReferralV3OrderEvidence = {
    orderId: input.orderId,
    merchantId: input.merchantId,
    customerId: input.customerId ?? guestPrincipalId,
    verticalMerchant: merchantEvidence,
    verticalCustomer: customerEvidence,
    horizontalMerchant: horizontalEvidence,
  };
  return {
    orderEvidence,
    verticalMerchantRecipients: input.merchantPath.beneficiaryIdsRootToLeaf
      .map((id, depthFromRoot) => ({ id, depthFromRoot })),
    verticalCustomerRecipients: input.customerPath?.beneficiaryIdsRootToLeaf
      .map((id, depthFromRoot) => ({ id, depthFromRoot })) ?? [],
    horizontalMerchantRecipients: horizontalEvidence.beneficiaryIds.map((id) => ({ id })),
  };
}
