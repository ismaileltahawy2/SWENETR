import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "./stockout-route-referral-attribution";
import { buildStockoutRouteJourneySnapshot } from "./stockout-route-journey-snapshot";
import type { ReferralV3Evidence } from "./referral-v3-order-evidence";

export type ReferralV3PersistedMerchantJourney =
  | {
      state: "verified_present";
      orderId: string;
      allocationId: string;
      executingMerchantId: string;
      journeyId: string;
      resolutionPolicyVersion: string;
      pathSnapshotSha256: string;
      queryEvidenceId: string;
      sessionOrderId: string;
      sessionStatus: "fulfilled";
      sessionStartingRouteId: string;
      sessionTerminalHopId: string;
      intentId: string;
      intentRouteId: string;
      intentSnapshotSha256: string;
      fulfilledEvidenceRouteId: string;
      fulfilledEvidenceRouteIntentId: string;
      fulfilledEvidenceTerminalHopId: string;
      orderProductId: string;
      orderCanonicalProductId: string;
      routeIntentCount: 1;
      journeyCount: 1;
      fulfilledEvidenceId: string;
      fulfilledEvidenceOrderId: string;
      fulfilledEvidenceAllocationId: string;
      fulfilledEvidenceJourneyId: string;
      fulfilledEvidenceSnapshotSha256: string;
      fulfilledEventCount: number;
      hops: readonly (StockoutJourneyHopAttributionInput & {
        hopId: string;
        journeyId: string;
        predecessorHopId: string | null;
        routeId: string;
      })[];
    }
  | {
      state: "verified_absent";
      orderId: string;
      allocationId: string;
      executingMerchantId: string;
      routeIntentCount: 0;
      journeyCount: 0;
      queryEvidenceId: string;
    }
  | {
      state: "unverified";
      orderId: string;
      allocationId: string;
      executingMerchantId: string;
      queryEvidenceId?: string;
    };

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildReferralV3HorizontalMerchantEvidence(input: ReferralV3PersistedMerchantJourney): {
  evidence: ReferralV3Evidence;
  recipientIdsInJourneyOrder: string[];
  journeyId: string | null;
} {
  const identityValid = [input.orderId, input.allocationId, input.executingMerchantId]
    .every((value) => typeof value === "string" && value.length > 0 && value.trim() === value);
  if (!identityValid) {
    throw new TypeError("V3 horizontal merchant evidence requires order, allocation, and executing merchant identities");
  }
  const source = "stockout_route_chain_sessions.order_bound_fulfillment_evidence";
  if (input.state === "unverified") {
    return {
      evidence: {
        state: "unverified", orderId: input.orderId, subjectId: input.executingMerchantId,
        source, evidenceIds: input.queryEvidenceId ? [input.queryEvidenceId] : [],
        beneficiaryIds: [], snapshotDigest: null, authoritativeComplete: false,
      },
      recipientIdsInJourneyOrder: [],
      journeyId: null,
    };
  }
  if (input.state === "verified_absent") {
    if (input.routeIntentCount !== 0 || input.journeyCount !== 0) {
      throw new TypeError("verified horizontal merchant absence requires zero route intents and zero journeys");
    }
    if (!input.queryEvidenceId || input.queryEvidenceId.trim() !== input.queryEvidenceId) {
      throw new TypeError("verified horizontal merchant absence requires an authoritative query evidence ID");
    }
    const canonical = JSON.stringify({
      orderId: input.orderId, allocationId: input.allocationId,
      executingMerchantId: input.executingMerchantId,
      routeIntentCount: input.routeIntentCount, journeyCount: input.journeyCount,
      queryEvidenceId: input.queryEvidenceId,
    });
    return {
      evidence: {
        state: "verified_absent", orderId: input.orderId, subjectId: input.executingMerchantId,
        source, evidenceIds: [input.queryEvidenceId],
        beneficiaryIds: [], snapshotDigest: await sha256Hex(canonical), authoritativeComplete: true,
      },
      recipientIdsInJourneyOrder: [],
      journeyId: null,
    };
  }

  const digestPattern = /^[0-9a-f]{64}$/;
  const requiredIds = [
    input.journeyId, input.queryEvidenceId, input.fulfilledEvidenceId,
    input.fulfilledEvidenceOrderId, input.fulfilledEvidenceAllocationId,
    input.fulfilledEvidenceJourneyId, input.sessionOrderId, input.sessionStartingRouteId,
    input.sessionTerminalHopId, input.intentId, input.intentRouteId, input.intentSnapshotSha256,
    input.fulfilledEvidenceRouteId, input.fulfilledEvidenceRouteIntentId,
    input.fulfilledEvidenceTerminalHopId, input.orderProductId, input.orderCanonicalProductId,
  ];
  if (requiredIds.some((value) => typeof value !== "string" || value.length === 0 || value.trim() !== value)
    || !digestPattern.test(input.pathSnapshotSha256)
    || typeof input.resolutionPolicyVersion !== "string" || !input.resolutionPolicyVersion.trim()
    || input.sessionOrderId !== input.orderId || input.sessionStatus !== "fulfilled"
    || input.routeIntentCount !== 1 || input.journeyCount !== 1
    || input.fulfilledEventCount !== 1
    || input.fulfilledEvidenceOrderId !== input.orderId
    || input.fulfilledEvidenceAllocationId !== input.allocationId
    || input.fulfilledEvidenceJourneyId !== input.journeyId
    || input.intentSnapshotSha256 !== input.pathSnapshotSha256
    || input.fulfilledEvidenceSnapshotSha256 !== input.pathSnapshotSha256
    || input.fulfilledEvidenceRouteId !== input.intentRouteId
    || input.fulfilledEvidenceRouteIntentId !== input.intentId
    || input.fulfilledEvidenceTerminalHopId !== input.sessionTerminalHopId
    || !digestPattern.test(input.fulfilledEvidenceSnapshotSha256)) {
    throw new TypeError("V3 horizontal merchant journey is not bound to the fulfilled order, allocation, and immutable path digest");
  }

  const canonicalSnapshot = buildStockoutRouteJourneySnapshot(
    input.resolutionPolicyVersion,
    input.hops.map((hop) => ({
      hopIndex: hop.hopIndex, routeId: hop.routeId,
      originalProductId: hop.originalProductId, originalMerchantId: hop.originalMerchantId,
      receivingProductId: hop.receivingProductId, receivingMerchantId: hop.receivingMerchantId,
      canonicalProductId: hop.canonicalProductId, manufacturingYear: hop.manufacturingYear,
      routeStatus: hop.routeStatus,
    })),
  );
  if (await sha256Hex(canonicalSnapshot) !== input.pathSnapshotSha256) {
    throw new TypeError("V3 horizontal merchant path digest does not match its canonical persisted hops");
  }
  const firstHop = input.hops[0];
  const lastHop = input.hops[input.hops.length - 1];
  if (!firstHop || !lastHop || firstHop.routeId !== input.sessionStartingRouteId
    || lastHop.hopId !== input.sessionTerminalHopId
    || lastHop.routeId !== input.intentRouteId
    || lastHop.receivingProductId !== input.orderProductId
    || lastHop.canonicalProductId !== input.orderCanonicalProductId
    || input.hops.some((hop, index) => hop.journeyId !== input.journeyId
      || (index === 0 ? hop.predecessorHopId !== null : hop.predecessorHopId !== input.hops[index - 1]?.hopId))) {
    throw new TypeError("V3 horizontal merchant journey hops are not bound to the session, intent, terminal hop, or order product");
  }
  const referrers = deriveHorizontalRouteReferrers(input.hops);
  if (lastHop.receivingMerchantId !== input.executingMerchantId
    || referrers.some((item) => item.merchantId === input.executingMerchantId)) {
    throw new TypeError("V3 horizontal merchant journey does not terminate at the executing merchant or includes self-referral");
  }
  const evidenceIds = [
    input.queryEvidenceId, input.journeyId, input.fulfilledEvidenceId, input.intentId,
    ...input.hops.flatMap((hop) => [hop.hopId, hop.routeId]),
  ];
  if (evidenceIds.some((value) => typeof value !== "string" || value.length === 0 || value.trim() !== value)
    || new Set(evidenceIds).size !== evidenceIds.length) {
    throw new TypeError("V3 horizontal merchant evidence identifiers must be non-empty and unique");
  }
  return {
    evidence: {
      state: "verified_present", orderId: input.orderId, subjectId: input.executingMerchantId,
      source, evidenceIds, beneficiaryIds: referrers.map((item) => item.merchantId),
      snapshotDigest: input.pathSnapshotSha256,
      authoritativeComplete: true,
    },
    recipientIdsInJourneyOrder: referrers.map((item) => item.merchantId),
    journeyId: input.journeyId,
  };
}
