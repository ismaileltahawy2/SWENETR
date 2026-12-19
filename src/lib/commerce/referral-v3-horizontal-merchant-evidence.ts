import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "./stockout-route-referral-attribution";
import { buildStockoutRouteJourneySnapshot } from "./stockout-route-journey-snapshot";
import type { ReferralV3Evidence } from "./referral-v3-order-evidence";
import { evaluateHorizontalReferralEligibility, HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "./horizontal-referral-eligibility";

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
      fulfilledEventId: string;
      hops: readonly (StockoutJourneyHopAttributionInput & {
        hopId: string;
        journeyId: string;
        predecessorHopId: string | null;
        routeId: string;
      })[];
      eligibilitySnapshotSha256: string;
      eligibilityEvidenceIds: readonly string[];
      eligibleRecipientIds: readonly string[];
    }
  | {
      state: "verified_absent";
      orderId: string;
      allocationId: string;
      executingMerchantId: string;
      routeIntentCount: 0;
      journeyCount: 0;
      queryEvidenceId: string;
      eligibilitySnapshotSha256?: string;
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

export async function buildReferralV3HorizontalMerchantEvidence(input: ReferralV3PersistedMerchantJourney): Promise<{
  evidence: ReferralV3Evidence;
  recipientIdsInJourneyOrder: string[];
  journeyId: string | null;
  pathSnapshotSha256: string | null;
}> {
  const identityValid = [input.orderId, input.allocationId, input.executingMerchantId]
    .every((value) => typeof value === "string" && value.length > 0 && value.trim() === value);
  if (!identityValid) {
    throw new TypeError("V3 horizontal merchant evidence requires order, allocation, and executing merchant identities");
  }
  const source = input.state === "verified_absent"
    ? "stockout_route_order_intents.accepted_order_preflight"
    : "stockout_route_chain_sessions.order_bound_fulfillment_evidence";
  if (input.state === "unverified") {
    return {
      evidence: {
        state: "unverified", orderId: input.orderId, subjectId: input.executingMerchantId,
        source, evidenceIds: input.queryEvidenceId ? [input.queryEvidenceId] : [],
        beneficiaryIds: [], snapshotDigest: null, authoritativeComplete: false,
      },
      recipientIdsInJourneyOrder: [],
      journeyId: null,
      pathSnapshotSha256: null,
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
      pathSnapshotSha256: null,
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
  if (!/^[0-9a-f]{64}$/.test(input.eligibilitySnapshotSha256)
    || !Array.isArray(input.eligibilityEvidenceIds)
    || input.eligibilityEvidenceIds.length !== input.hops.length
    || input.eligibilityEvidenceIds.some((id) => typeof id !== "string" || !id || id.trim() !== id)
    || new Set(input.eligibilityEvidenceIds).size !== input.eligibilityEvidenceIds.length
    || !Array.isArray(input.eligibleRecipientIds)
    || input.eligibleRecipientIds.some((id) => typeof id !== "string" || !id || id.trim() !== id)
    || new Set(input.eligibleRecipientIds).size !== input.eligibleRecipientIds.length) {
    throw new TypeError("V3 horizontal evidence requires complete persisted eligibility decisions");
  }
  const eligibleSet = new Set(input.eligibleRecipientIds);
  if (input.eligibleRecipientIds.some((id) => !referrers.some((item) => item.merchantId === id))) {
    throw new TypeError("V3 eligible horizontal recipients must belong to the persisted route");
  }
  const eligibleReferrers = referrers.filter((item) => eligibleSet.has(item.merchantId));
  if (eligibleReferrers.length !== input.eligibleRecipientIds.length) {
    throw new TypeError("V3 eligible horizontal recipients must be unique route participants");
  }
  const evidenceIds = [
    input.queryEvidenceId, input.journeyId, input.fulfilledEvidenceId, input.fulfilledEventId, input.intentId,
    ...input.eligibilityEvidenceIds,
    ...input.hops.flatMap((hop) => [hop.hopId, hop.routeId]),
  ];
  if (evidenceIds.some((value) => typeof value !== "string" || value.length === 0 || value.trim() !== value)
    || new Set(evidenceIds).size !== evidenceIds.length) {
    throw new TypeError("V3 horizontal merchant evidence identifiers must be non-empty and unique");
  }
  const combinedDigest = await sha256Hex(JSON.stringify({
    routeSnapshotSha256: input.pathSnapshotSha256,
    eligibilitySnapshotSha256: input.eligibilitySnapshotSha256,
    eligibilityEvidenceIds: input.eligibilityEvidenceIds,
    eligibleRecipientIds: eligibleReferrers.map((item) => item.merchantId),
  }));
  if (eligibleReferrers.length === 0) {
    return {
      evidence: {
        state: "verified_absent", orderId: input.orderId, subjectId: input.executingMerchantId,
        source, evidenceIds, beneficiaryIds: [], snapshotDigest: combinedDigest,
        authoritativeComplete: true,
      },
      recipientIdsInJourneyOrder: [],
      journeyId: input.journeyId,
      pathSnapshotSha256: input.pathSnapshotSha256,
    };
  }
  return {
    evidence: {
      state: "verified_present", orderId: input.orderId, subjectId: input.executingMerchantId,
      source, evidenceIds, beneficiaryIds: eligibleReferrers.map((item) => item.merchantId),
      snapshotDigest: combinedDigest,
      authoritativeComplete: true,
    },
    recipientIdsInJourneyOrder: eligibleReferrers.map((item) => item.merchantId),
    journeyId: input.journeyId,
    pathSnapshotSha256: input.pathSnapshotSha256,
  };
}


type ReferralV3HorizontalMerchantDbRow = {
  orderId: string;
  orderStatus: string;
  orderMerchantId: string;
  orderProductId: string;
  orderCanonicalProductId: string | null;
  allocationId: string;
  routeIntentCount: number;
  journeyCount: number;
  fulfilledEventCount: number;
  fulfilledEventId: string | null;
  journeyId: string | null;
  resolutionPolicyVersion: string | null;
  pathSnapshotSha256: string | null;
  sessionPathSnapshotJson: string | null;
  sessionOrderId: string | null;
  sessionStatus: string | null;
  sessionStartingRouteId: string | null;
  sessionTerminalHopId: string | null;
  intentId: string | null;
  intentRouteId: string | null;
  intentJourneyId: string | null;
  intentTerminalHopId: string | null;
  intentSnapshotSha256: string | null;
  fulfilledEvidenceId: string | null;
  fulfilledEvidenceOrderId: string | null;
  fulfilledEvidenceAllocationId: string | null;
  fulfilledEvidenceJourneyId: string | null;
  fulfilledEvidenceRouteId: string | null;
  fulfilledEvidenceRouteIntentId: string | null;
  fulfilledEvidenceTerminalHopId: string | null;
  fulfilledEvidenceSnapshotSha256: string | null;
  hopId: string | null;
  hopIndex: number | null;
  routeId: string | null;
  predecessorHopId: string | null;
  originalProductId: string | null;
  originalMerchantId: string | null;
  originalMerchantRole: string | null;
  receivingProductId: string | null;
  receivingMerchantId: string | null;
  receivingMerchantRole: string | null;
  canonicalProductId: string | null;
  manufacturingYear: string | null;
  routeStatus: "restock_notified" | "listing_hidden" | null;
};

type ReferralV3HorizontalMerchantDbStatement = {
  bind(...values: unknown[]): ReferralV3HorizontalMerchantDbStatement;
  all<T>(): Promise<{ success: boolean; results?: T[] }>;
};
export type ReferralV3HorizontalMerchantDb = {
  prepare(sql: string): ReferralV3HorizontalMerchantDbStatement;
};



type PersistedEligibilityDecision = {
  id: string; order_id: string; allocation_id: string; merchant_id: string;
  canonical_product_id: string; route_hop_id: string; policy_version: string;
  prior_fulfilled_sales: number; stock_at_decision: number; stockout_episode_id: string | null;
  route_stockout_episode_id: string | null;
  route_episode_id: string | null;
  route_episode_merchant_id: string | null;
  route_episode_canonical_product_id: string | null;
  entitlement_count_before: number; entitlement_sequence: number | null; eligible: number;
  reason: string; snapshot_json: string; idempotency_key: string; hop_index: number;
};
type HorizontalEligibilitySnapshot = {
  policyVersion: string; canonicalProductId: string | null; executingMerchantId: string;
  decisions: Array<{
    policyVersion: string; merchantId: string; hopIndex: number; routeHopId: string;
    canonicalProductId: string; priorFulfilledSales: number; stockAtDecision: number;
    stockoutEpisodeId: string | null; entitlementCountBefore: number;
    entitlementSequence: number | null; eligible: boolean; reason: string;
  }>;
};
async function loadPersistedEligibility(
  db: ReferralV3HorizontalMerchantDb, orderId: string, allocationId: string,
  executingMerchantId: string,
  expectedCanonicalProductId: string | null,
  participants: readonly { merchantId: string; hopIndex: number; routeHopId: string; canonicalProductId: string }[],
): Promise<{ snapshotSha256: string; evidenceIds: string[]; eligibleRecipientIds: string[] } | null> {
  const allocations = await db.prepare(
    "SELECT horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE id=? AND order_id=? LIMIT 2",
  ).bind(allocationId, orderId).all<{
    horizontal_referral_rule_version: string; horizontal_referral_eligibility_snapshot: string | null;
    horizontal_referral_eligibility_snapshot_sha256: string | null;
  }>();
  if (allocations.success !== true || !Array.isArray(allocations.results) || allocations.results.length !== 1) return null;
  const allocation = allocations.results[0];
  if (!allocation || allocation.horizontal_referral_rule_version !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
    || !allocation.horizontal_referral_eligibility_snapshot || !allocation.horizontal_referral_eligibility_snapshot_sha256) return null;
  const snapshotSha256 = await sha256Hex(allocation.horizontal_referral_eligibility_snapshot);
  if (snapshotSha256 !== allocation.horizontal_referral_eligibility_snapshot_sha256) return null;
  let snapshot: HorizontalEligibilitySnapshot;
  try { snapshot = JSON.parse(allocation.horizontal_referral_eligibility_snapshot) as HorizontalEligibilitySnapshot; }
  catch { return null; }
  if (snapshot.policyVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
    || snapshot.executingMerchantId !== executingMerchantId
    || snapshot.canonicalProductId !== expectedCanonicalProductId
    || !Array.isArray(snapshot.decisions) || snapshot.decisions.length !== participants.length
    || (participants.length === 0 && snapshot.decisions.length !== 0)) return null;
  const result = await db.prepare(`
    SELECT decision.*,hop.hop_index,route.stockout_episode_id AS route_stockout_episode_id,
      route_episode.id AS route_episode_id,
      route_episode.merchant_id AS route_episode_merchant_id,
      route_episode.canonical_product_id AS route_episode_canonical_product_id
    FROM horizontal_referral_eligibility_decisions decision
    JOIN stockout_route_chain_hops hop ON hop.id=decision.route_hop_id
    JOIN stockout_referral_routes route ON route.id=hop.route_id
      AND route.original_merchant_id=decision.merchant_id
      AND route.canonical_product_id=decision.canonical_product_id
    LEFT JOIN merchant_product_stockout_episodes route_episode
      ON route_episode.id=route.stockout_episode_id
    WHERE decision.order_id=? AND decision.allocation_id=? ORDER BY hop.hop_index ASC
  `).bind(orderId, allocationId).all<PersistedEligibilityDecision>();
  if (result.success !== true || !Array.isArray(result.results) || result.results.length !== participants.length) return null;
  const eligibleRecipientIds: string[] = [];
  const evidenceIds: string[] = [];
  for (let index = 0; index < participants.length; index += 1) {
    const participant = participants[index], decision = result.results[index], snap = snapshot.decisions[index];
    if (!participant || !decision || !snap || decision.order_id !== orderId || decision.allocation_id !== allocationId
      || decision.policy_version !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      || decision.idempotency_key !== `horizontal-referral-eligibility:${orderId}:${participant.merchantId}`
      || decision.merchant_id !== participant.merchantId || decision.hop_index !== participant.hopIndex
      || decision.route_hop_id !== participant.routeHopId || decision.canonical_product_id !== participant.canonicalProductId
      || decision.stockout_episode_id !== decision.route_stockout_episode_id
      // Legacy routes without an immutable episode remain unbound; never infer a later episode.
      // Legacy routes may have no immutable episode binding; preserve their
      // historical in-stock decision without inferring a later episode.
      || (decision.route_stockout_episode_id !== null
        && (typeof decision.route_stockout_episode_id !== "string"
          || decision.route_stockout_episode_id.trim() !== decision.route_stockout_episode_id
          || decision.route_stockout_episode_id.length === 0
          || decision.route_episode_id !== decision.route_stockout_episode_id
          || decision.route_episode_merchant_id !== decision.merchant_id
          || decision.route_episode_canonical_product_id !== decision.canonical_product_id))
      || (decision.route_stockout_episode_id === null && decision.route_episode_id !== null)
      || decision.snapshot_json !== JSON.stringify(snap) || snap.policyVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      || snap.merchantId !== decision.merchant_id || snap.hopIndex !== decision.hop_index
      || snap.routeHopId !== decision.route_hop_id || snap.canonicalProductId !== decision.canonical_product_id
      || snap.priorFulfilledSales !== decision.prior_fulfilled_sales || snap.stockAtDecision !== decision.stock_at_decision
      || snap.stockoutEpisodeId !== decision.stockout_episode_id
      || snap.entitlementCountBefore !== decision.entitlement_count_before
      || snap.entitlementSequence !== decision.entitlement_sequence || snap.eligible !== (decision.eligible === 1)
      || snap.reason !== decision.reason || !Number.isSafeInteger(decision.prior_fulfilled_sales)
      || !Number.isSafeInteger(decision.stock_at_decision) || decision.stock_at_decision < 0
      || !Number.isSafeInteger(decision.entitlement_count_before)
      || decision.entitlement_count_before < 0 || decision.entitlement_count_before > 3
      || decision.prior_fulfilled_sales < 0 || ![0, 1].includes(decision.eligible)
      || (decision.stockout_episode_id === null && decision.entitlement_count_before !== 0)
      || !decision.id || decision.id.trim() !== decision.id) return null;
    const evaluated = evaluateHorizontalReferralEligibility({
      stock: decision.stock_at_decision,
      confirmedFulfilledSalesForExactProduct: decision.prior_fulfilled_sales,
      stockoutEpisodeBound: decision.stockout_episode_id !== null,
      postStockoutEntitlementsInRouteEpisode: decision.entitlement_count_before,
      productIdentityVerified: true, exactCanonicalProductMatch: true,
    });
    if (evaluated.eligible !== (decision.eligible === 1) || evaluated.reason !== decision.reason) return null;
    if (decision.eligible === 1) {
      if (decision.prior_fulfilled_sales < 3
        || (decision.stockout_episode_id === null && decision.entitlement_sequence !== null)
        || (decision.stockout_episode_id !== null
          && decision.entitlement_sequence !== decision.entitlement_count_before + 1)) return null;
      eligibleRecipientIds.push(decision.merchant_id);
    } else if (decision.entitlement_sequence !== null) return null;
    evidenceIds.push(decision.id);
  }
  return { snapshotSha256, evidenceIds, eligibleRecipientIds };
}

/**
 * Read the complete persisted stockout-rescue journey for one fulfilled order.
 * A single SELECT supplies the order, allocation, authoritative absence counts,
 * immutable intent/evidence links, fulfillment event count, and ordered hops.
 * Any partial join, count mismatch, or read failure is unverified, never absent.
 */
export async function loadReferralV3HorizontalMerchantEvidence(
  db: ReferralV3HorizontalMerchantDb,
  orderId: string,
  allocationId: string,
  executingMerchantId: string,
): Promise<{
  evidence: ReferralV3Evidence;
  recipientIdsInJourneyOrder: string[];
  journeyId: string | null;
  pathSnapshotSha256: string | null;
}> {
  const queryEvidenceId = `stockout-route-query:${orderId}:${allocationId}`;
  const unverifiedResult = () => buildReferralV3HorizontalMerchantEvidence({
    state: "unverified",
    orderId,
    allocationId,
    executingMerchantId,
    queryEvidenceId,
  });
  if ([orderId, allocationId, executingMerchantId].some(
    (value) => typeof value !== "string" || value.length === 0 || value.trim() !== value,
  )) {
    return unverifiedResult();
  }

  try {
    const response = await db.prepare(`
      SELECT
        o.id AS orderId,
        o.status AS orderStatus,
        o.merchant_id AS orderMerchantId,
        o.product_id AS orderProductId,
        o.canonical_product_id AS orderCanonicalProductId,
        a.id AS allocationId,
        (SELECT COUNT(*) FROM stockout_route_order_intents ix WHERE ix.order_id=o.id) AS routeIntentCount,
        (SELECT COUNT(*) FROM stockout_route_chain_sessions sx WHERE sx.order_id=o.id) AS journeyCount,
        (SELECT COUNT(*) FROM stockout_route_chain_events ex
          WHERE ex.order_id=o.id AND ex.journey_id=s.id AND ex.to_status='fulfilled') AS fulfilledEventCount,
        (SELECT MIN(ex.id) FROM stockout_route_chain_events ex
          WHERE ex.order_id=o.id AND ex.journey_id=s.id AND ex.to_status='fulfilled') AS fulfilledEventId,
        s.id AS journeyId,
        s.resolution_policy_version AS resolutionPolicyVersion,
        s.path_snapshot_sha256 AS pathSnapshotSha256,
        s.path_snapshot_json AS sessionPathSnapshotJson,
        s.order_id AS sessionOrderId,
        s.status AS sessionStatus,
        s.starting_route_id AS sessionStartingRouteId,
        s.terminal_hop_id AS sessionTerminalHopId,
        i.id AS intentId,
        i.route_id AS intentRouteId,
        i.journey_id AS intentJourneyId,
        i.terminal_hop_id AS intentTerminalHopId,
        i.path_snapshot_sha256 AS intentSnapshotSha256,
        fe.id AS fulfilledEvidenceId,
        fe.order_id AS fulfilledEvidenceOrderId,
        fe.allocation_id AS fulfilledEvidenceAllocationId,
        fe.journey_id AS fulfilledEvidenceJourneyId,
        fe.route_id AS fulfilledEvidenceRouteId,
        fe.route_intent_id AS fulfilledEvidenceRouteIntentId,
        fe.terminal_hop_id AS fulfilledEvidenceTerminalHopId,
        fe.path_snapshot_sha256 AS fulfilledEvidenceSnapshotSha256,
        h.id AS hopId,
        h.hop_index AS hopIndex,
        h.route_id AS routeId,
        h.predecessor_hop_id AS predecessorHopId,
        h.original_product_id AS originalProductId,
        h.original_merchant_id AS originalMerchantId,
        original_user.role AS originalMerchantRole,
        h.receiving_product_id AS receivingProductId,
        h.receiving_merchant_id AS receivingMerchantId,
        receiving_user.role AS receivingMerchantRole,
        h.canonical_product_id AS canonicalProductId,
        h.manufacturing_year AS manufacturingYear,
        h.route_status_snapshot AS routeStatus
      FROM orders o
      JOIN commission_allocations a ON a.id=? AND a.order_id=o.id
      LEFT JOIN stockout_route_chain_sessions s ON s.order_id=o.id
      LEFT JOIN stockout_route_order_intents i ON i.order_id=o.id
      LEFT JOIN stockout_route_fulfilled_evidence fe ON fe.order_id=o.id
      LEFT JOIN stockout_route_chain_hops h ON h.journey_id=s.id
      LEFT JOIN users original_user ON original_user.id=h.original_merchant_id
      LEFT JOIN users receiving_user ON receiving_user.id=h.receiving_merchant_id
      WHERE o.id=? AND o.status='fulfilled' AND o.merchant_id=?
      ORDER BY h.hop_index ASC, h.id ASC
    `).bind(allocationId, orderId, executingMerchantId).all<ReferralV3HorizontalMerchantDbRow>();

    const rows = response.results;
    if (response.success !== true || !Array.isArray(rows) || rows.length === 0) return unverifiedResult();
    const first = rows[0];
    if (!first || first.orderId !== orderId || first.orderStatus !== "fulfilled"
      || first.orderMerchantId !== executingMerchantId || first.allocationId !== allocationId
      || !Number.isSafeInteger(first.routeIntentCount) || !Number.isSafeInteger(first.journeyCount)
      || !Number.isSafeInteger(first.fulfilledEventCount)) {
      return unverifiedResult();
    }

    if (first.routeIntentCount === 0 && first.journeyCount === 0) {
      if (rows.length !== 1 || first.fulfilledEventCount !== 0 || first.fulfilledEventId !== null
        || first.journeyId !== null || first.intentId !== null || first.fulfilledEvidenceId !== null
        || first.hopId !== null) return unverifiedResult();
      const eligibility = await loadPersistedEligibility(
        db, orderId, allocationId, executingMerchantId, first.orderCanonicalProductId, [],
      );
      if (!eligibility) return unverifiedResult();
      return buildReferralV3HorizontalMerchantEvidence({
        state: "verified_absent",
        orderId,
        allocationId,
        executingMerchantId,
        routeIntentCount: 0,
        journeyCount: 0,
        queryEvidenceId,
        eligibilitySnapshotSha256: eligibility.snapshotSha256,
      });
    }

    if (first.routeIntentCount !== 1 || first.journeyCount !== 1 || first.fulfilledEventCount !== 1
      || !first.journeyId || !first.resolutionPolicyVersion || !first.pathSnapshotSha256
      || !first.sessionPathSnapshotJson || !first.sessionOrderId || !first.sessionStatus || !first.sessionStartingRouteId
      || !first.sessionTerminalHopId || !first.intentId || !first.intentRouteId
      || !first.intentJourneyId || !first.intentTerminalHopId
      || !first.intentSnapshotSha256 || !first.fulfilledEvidenceId || !first.fulfilledEventId
      || !first.fulfilledEvidenceOrderId || !first.fulfilledEvidenceAllocationId
      || !first.fulfilledEvidenceJourneyId || !first.fulfilledEvidenceRouteId
      || !first.fulfilledEvidenceRouteIntentId || !first.fulfilledEvidenceTerminalHopId
      || !first.fulfilledEvidenceSnapshotSha256 || !first.orderCanonicalProductId
      || first.intentJourneyId !== first.journeyId
      || first.intentTerminalHopId !== first.sessionTerminalHopId) {
      return unverifiedResult();
    }

    const unique = (selector: (row: ReferralV3HorizontalMerchantDbRow) => string | null) =>
      new Set(rows.map(selector)).size === 1;
    if (!unique((row) => row.journeyId) || !unique((row) => row.intentId)
      || !unique((row) => row.fulfilledEvidenceId) || !unique((row) => row.pathSnapshotSha256)
      || !unique((row) => row.sessionTerminalHopId) || !unique((row) => row.sessionStartingRouteId)) {
      return unverifiedResult();
    }

    const hops = rows.map((row) => {
      if (!row.hopId || !row.routeId || !row.originalProductId || !row.originalMerchantId
        || row.originalMerchantRole !== "merchant" || !row.receivingProductId
        || !row.receivingMerchantId || row.receivingMerchantRole !== "merchant" || !row.canonicalProductId
        || !row.manufacturingYear || !row.routeStatus || !Number.isSafeInteger(row.hopIndex)) {
        throw new TypeError("persisted route hop is incomplete");
      }
      return {
        hopId: row.hopId,
        journeyId: first.journeyId!,
        predecessorHopId: row.predecessorHopId,
        routeId: row.routeId,
        hopIndex: row.hopIndex!,
        originalProductId: row.originalProductId,
        originalMerchantId: row.originalMerchantId,
        receivingProductId: row.receivingProductId,
        receivingMerchantId: row.receivingMerchantId,
        canonicalProductId: row.canonicalProductId,
        manufacturingYear: row.manufacturingYear,
        routeStatus: row.routeStatus,
      };
    });

    const canonicalSnapshot = buildStockoutRouteJourneySnapshot(first.resolutionPolicyVersion, hops.map((hop) => ({
      hopIndex: hop.hopIndex, routeId: hop.routeId,
      originalProductId: hop.originalProductId, originalMerchantId: hop.originalMerchantId,
      receivingProductId: hop.receivingProductId, receivingMerchantId: hop.receivingMerchantId,
      canonicalProductId: hop.canonicalProductId, manufacturingYear: hop.manufacturingYear,
      routeStatus: hop.routeStatus,
    })));
    if (canonicalSnapshot !== first.sessionPathSnapshotJson) return unverifiedResult();

    const routeReferrers = deriveHorizontalRouteReferrers(hops);
    const eligibility = await loadPersistedEligibility(db, orderId, allocationId, executingMerchantId,
      first.orderCanonicalProductId,
      routeReferrers.map((referrer) => {
        const hop = hops[referrer.hopIndex - 1];
        if (!hop) throw new TypeError("horizontal eligibility participant is missing its route hop");
        return {
          merchantId: referrer.merchantId, hopIndex: referrer.hopIndex,
          routeHopId: hop.hopId, canonicalProductId: hop.canonicalProductId,
        };
      }));
    if (!eligibility) return unverifiedResult();
    return await buildReferralV3HorizontalMerchantEvidence({
      state: "verified_present",
      orderId,
      allocationId,
      executingMerchantId,
      journeyId: first.journeyId,
      resolutionPolicyVersion: first.resolutionPolicyVersion,
      pathSnapshotSha256: first.pathSnapshotSha256,
      queryEvidenceId,
      sessionOrderId: first.sessionOrderId,
      sessionStatus: first.sessionStatus as "fulfilled",
      sessionStartingRouteId: first.sessionStartingRouteId,
      sessionTerminalHopId: first.sessionTerminalHopId,
      intentId: first.intentId,
      intentRouteId: first.intentRouteId,
      intentSnapshotSha256: first.intentSnapshotSha256,
      fulfilledEvidenceRouteId: first.fulfilledEvidenceRouteId,
      fulfilledEvidenceRouteIntentId: first.fulfilledEvidenceRouteIntentId,
      fulfilledEvidenceTerminalHopId: first.fulfilledEvidenceTerminalHopId,
      orderProductId: first.orderProductId,
      orderCanonicalProductId: first.orderCanonicalProductId,
      routeIntentCount: 1,
      journeyCount: 1,
      fulfilledEvidenceId: first.fulfilledEvidenceId,
      fulfilledEvidenceOrderId: first.fulfilledEvidenceOrderId,
      fulfilledEvidenceAllocationId: first.fulfilledEvidenceAllocationId,
      fulfilledEvidenceJourneyId: first.fulfilledEvidenceJourneyId,
      fulfilledEvidenceSnapshotSha256: first.fulfilledEvidenceSnapshotSha256,
      fulfilledEventCount: 1,
      fulfilledEventId: first.fulfilledEventId,
      eligibleRecipientIds: eligibility.eligibleRecipientIds,
      eligibilitySnapshotSha256: eligibility.snapshotSha256,
      eligibilityEvidenceIds: eligibility.evidenceIds,
      hops,
    });
  } catch {
    return unverifiedResult();
  }
}
