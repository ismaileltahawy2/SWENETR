import type { ReferralV3OrderEvidence, ReferralV3Evidence } from "./referral-v3-order-evidence";
import type { ReferralV3RoleAncestryResult } from "./referral-v3-role-ancestry-loader";
import type { ReferralV3HorizontalMerchantPreflightResult } from "./referral-v3-horizontal-merchant-preflight";
import type { HorizontalReferralEligibilityDecision } from "./horizontal-referral-eligibility-evidence";

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

export type PendingReferralV4FulfillmentEvidenceInput = {
  orderId: string;
  merchantId: string;
  customerId: string | null;
  merchantPath: ReferralV3RoleAncestryResult;
  customerPath: ReferralV3RoleAncestryResult | null;
  routePreflight: ReferralV3HorizontalMerchantPreflightResult;
  horizontalEvidenceVerified: boolean;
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
  if (!clean(input.orderId) || !clean(input.merchantId)
    || (input.customerId !== null && !clean(input.customerId))
    || input.merchantPath.evidence.orderId !== input.orderId
    || input.merchantPath.evidence.subjectId !== input.merchantId
    || !input.merchantPath.evidence.authoritativeComplete
    || !/^[0-9a-f]{64}$/.test(input.merchantPath.evidence.snapshotDigest ?? "")) {
    throw new TypeError("V4 fulfillment evidence lacks a complete order-bound merchant ancestry");
  }

  const guestPrincipalId = "guest-order:" + input.orderId;
  let customerEvidence: ReferralV3Evidence;
  if (input.customerId) {
    const path = input.customerPath;
    if (!path || path.evidence.orderId !== input.orderId
      || path.evidence.subjectId !== input.customerId
      || !path.evidence.authoritativeComplete
      || !/^[0-9a-f]{64}$/.test(path.evidence.snapshotDigest ?? "")) {
      throw new TypeError("V4 fulfillment evidence lacks a complete order-bound customer ancestry");
    }
    customerEvidence = {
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

  const merchantEvidence: ReferralV3Evidence = {
    ...input.merchantPath.evidence,
    source: "referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound",
  };

  const route = input.routePreflight;
  let horizontalEvidence: ReferralV3Evidence;
  if (route.evidence.state === "unverified") {
    if (input.horizontalEvidenceVerified) {
      throw new TypeError("V4 horizontal evidence cannot be verified when the route preflight is unverified");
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
    if (route.journeyId !== null || route.intentId !== null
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
      || !route.evidence.authoritativeComplete
      || !/^[0-9a-f]{64}$/.test(route.evidence.snapshotDigest ?? "")
      || route.evidence.snapshotDigest !== await sha256Hex(JSON.stringify({
        orderId: input.orderId,
        executingMerchantId: input.merchantId,
        routeIntentCount: 0,
        journeyCount: 0,
        fulfilledEvidenceCount: 0,
        queryEvidenceId: "stockout-route-preflight:" + input.orderId,
      }))
      || input.fulfilledEvidenceId !== null || input.fulfilledEventId !== null
      || input.eligibilityDecisions.length !== 0) {
      throw new TypeError("V4 verified-absent route evidence contains unexpected route material");
    }
    if (input.horizontalEvidenceVerified) {
      if (!/^[0-9a-f]{64}$/.test(input.eligibilitySnapshotSha256)) {
        throw new TypeError("V4 verified-absent horizontal eligibility lacks its canonical snapshot");
      }
      horizontalEvidence = {
        state: "verified_absent",
        orderId: input.orderId,
        subjectId: input.merchantId,
        source: "stockout_route_order_intents.accepted_order_preflight",
        evidenceIds: route.evidence.evidenceIds,
        beneficiaryIds: [],
        snapshotDigest: route.evidence.snapshotDigest,
        authoritativeComplete: true,
      };
    } else {
      if (input.eligibilitySnapshotSha256 !== "") {
        throw new TypeError("Unverified V4 horizontal evidence cannot carry a verified eligibility digest");
      }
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
  } else {
    if (!clean(input.fulfilledEvidenceId) || !clean(input.fulfilledEventId)
      || !route.journeyId || !route.intentId || !route.pathSnapshotJson || !route.pathSnapshotSha256
      || !/^[0-9a-f]{64}$/.test(route.pathSnapshotSha256)
      || route.evidence.orderId !== input.orderId
      || route.evidence.subjectId !== input.merchantId
      || route.evidence.source !== "stockout_route_order_intents.accepted_order_preflight"
      || !route.evidence.authoritativeComplete
      || !/^[0-9a-f]{64}$/.test(route.evidence.snapshotDigest ?? "")
      || route.evidence.snapshotDigest !== route.pathSnapshotSha256
      || await sha256Hex(route.pathSnapshotJson) !== route.pathSnapshotSha256
      || route.hops.length === 0
      || route.evidence.evidenceIds.length === 0
      || route.evidence.evidenceIds.some((id) => !clean(id))
      || new Set(route.evidence.evidenceIds).size !== route.evidence.evidenceIds.length
      || route.evidence.beneficiaryIds.length !== route.recipientIdsInJourneyOrder.length
      || route.evidence.beneficiaryIds.some((id,index) => id !== route.recipientIdsInJourneyOrder[index])
      || new Set(route.recipientIdsInJourneyOrder).size !== route.recipientIdsInJourneyOrder.length) {
      throw new TypeError("V4 horizontal route proof is not complete for the pending-vault fulfillment batch");
    }
    if (!input.horizontalEvidenceVerified) {
      if (input.eligibilitySnapshotSha256 !== "" || input.eligibilityDecisions.length !== 0) {
        throw new TypeError("Unverified V4 horizontal evidence cannot carry partial eligibility decisions");
      }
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
      if (!/^[0-9a-f]{64}$/.test(input.eligibilitySnapshotSha256)
        || input.eligibilityDecisions.length !== route.hops.length) {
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
          || decision.merchantId !== route.hops[index]?.originalMerchantId)) {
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
