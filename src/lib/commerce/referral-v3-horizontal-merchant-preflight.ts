import {
  deriveHorizontalRouteReferrers,
  type StockoutJourneyHopAttributionInput,
} from "./stockout-route-referral-attribution";
import { buildStockoutRouteJourneySnapshot } from "./stockout-route-journey-snapshot";
import type { ReferralV3Evidence } from "./referral-v3-order-evidence";
import type { ReferralV3HorizontalMerchantDb } from "./referral-v3-horizontal-merchant-evidence";

type PreflightRow = {
  orderId: string;
  orderStatus: string;
  orderMerchantId: string;
  orderProductId: string;
  orderCanonicalProductId: string | null;
  routeIntentCount: number;
  journeyCount: number;
  fulfilledEvidenceCount: number;
  resolvedEventCount: number;
  orderPendingEventCount: number;
  journeyEventCount: number;
  resolvedEventId: string | null;
  orderPendingEventId: string | null;
  orderPendingEventJourneyId: string | null;
  journeyId: string | null;
  sessionOrderId: string | null;
  sessionStatus: string | null;
  resolutionPolicyVersion: string | null;
  startingRouteId: string | null;
  terminalHopId: string | null;
  pathSnapshotJson: string | null;
  pathSnapshotSha256: string | null;
  intentId: string | null;
  intentOrderId: string | null;
  intentRouteId: string | null;
  intentJourneyId: string | null;
  intentTerminalHopId: string | null;
  intentSnapshotSha256: string | null;
  hopId: string | null;
  hopIndex: number | null;
  routeId: string | null;
  persistedRouteId: string | null;
  stockoutEpisodeId: string | null;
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

export type ReferralV3HorizontalMerchantPreflightResult = {
  evidence: ReferralV3Evidence;
  journeyId: string | null;
  orderPendingEventJourneyId: string | null;
  intentId: string | null;
  intentRouteId: string | null;
  intentTerminalHopId: string | null;
  resolutionPolicyVersion: string | null;
  startingRouteId: string | null;
  terminalHopId: string | null;
  pathSnapshotJson: string | null;
  pathSnapshotSha256: string | null;
  recipientIdsInJourneyOrder: string[];
  hops: readonly (StockoutJourneyHopAttributionInput & {
    hopId: string;
    journeyId: string;
    predecessorHopId: string | null;
    routeId: string;
    stockoutEpisodeId: string | null;
  })[];
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Read-only preflight for an accepted order with an order_pending stockout route.
 * It captures the exact immutable route evidence needed by the future atomic
 * fulfillment writer. It cannot authorize or release any commission.
 */
export async function loadReferralV3HorizontalMerchantPreflight(
  db: ReferralV3HorizontalMerchantDb,
  orderId: string,
  executingMerchantId: string,
): Promise<ReferralV3HorizontalMerchantPreflightResult> {
  const queryEvidenceId = `stockout-route-preflight:${orderId}`;
  const unverified = (): ReferralV3HorizontalMerchantPreflightResult => ({
    evidence: {
      state: "unverified", orderId, subjectId: executingMerchantId,
      source: "stockout_route_order_intents.accepted_order_preflight",
      evidenceIds: [queryEvidenceId], beneficiaryIds: [],
      snapshotDigest: null, authoritativeComplete: false,
    },
    journeyId: null, orderPendingEventJourneyId: null,
    intentId: null, intentRouteId: null, intentTerminalHopId: null,
    resolutionPolicyVersion: null,
    startingRouteId: null, terminalHopId: null,
    pathSnapshotJson: null, pathSnapshotSha256: null,
    recipientIdsInJourneyOrder: [], hops: [],
  });
  if (!clean(orderId) || !clean(executingMerchantId)) return unverified();

  try {
    const response = await db.prepare(`
      SELECT
        o.id AS orderId, o.status AS orderStatus, o.merchant_id AS orderMerchantId,
        o.product_id AS orderProductId, o.canonical_product_id AS orderCanonicalProductId,
        (SELECT COUNT(*) FROM stockout_route_order_intents ix WHERE ix.order_id=o.id) AS routeIntentCount,
        (SELECT COUNT(*) FROM stockout_route_chain_sessions sx WHERE sx.order_id=o.id) AS journeyCount,
        (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence fx WHERE fx.order_id=o.id) AS fulfilledEvidenceCount,
        (SELECT COUNT(*) FROM stockout_route_chain_events ex
          WHERE ex.journey_id=s.id AND ex.to_status='resolved') AS resolvedEventCount,
        (SELECT COUNT(*) FROM stockout_route_chain_events ex
          WHERE ex.order_id=o.id AND ex.from_status='resolved' AND ex.to_status='order_pending') AS orderPendingEventCount,
        (SELECT COUNT(*) FROM stockout_route_chain_events ex
          WHERE ex.journey_id=s.id) AS journeyEventCount,
        (SELECT MIN(ex.id) FROM stockout_route_chain_events ex
          WHERE ex.journey_id=s.id AND ex.to_status='resolved') AS resolvedEventId,
        (SELECT MIN(ex.id) FROM stockout_route_chain_events ex
          WHERE ex.order_id=o.id AND ex.from_status='resolved' AND ex.to_status='order_pending') AS orderPendingEventId,
        (SELECT MIN(ex.journey_id) FROM stockout_route_chain_events ex
          WHERE ex.order_id=o.id AND ex.from_status='resolved' AND ex.to_status='order_pending') AS orderPendingEventJourneyId,
        s.id AS journeyId, s.order_id AS sessionOrderId, s.status AS sessionStatus,
        s.resolution_policy_version AS resolutionPolicyVersion,
        s.starting_route_id AS startingRouteId, s.terminal_hop_id AS terminalHopId,
        s.path_snapshot_json AS pathSnapshotJson, s.path_snapshot_sha256 AS pathSnapshotSha256,
        i.id AS intentId, i.order_id AS intentOrderId, i.route_id AS intentRouteId,
        i.journey_id AS intentJourneyId, i.terminal_hop_id AS intentTerminalHopId,
        i.path_snapshot_sha256 AS intentSnapshotSha256,
        h.id AS hopId, h.hop_index AS hopIndex, h.route_id AS routeId,
        route.id AS persistedRouteId, route.stockout_episode_id AS stockoutEpisodeId,
        h.predecessor_hop_id AS predecessorHopId,
        h.original_product_id AS originalProductId, h.original_merchant_id AS originalMerchantId,
        origin_user.role AS originalMerchantRole,
        h.receiving_product_id AS receivingProductId, h.receiving_merchant_id AS receivingMerchantId,
        receiver_user.role AS receivingMerchantRole,
        h.canonical_product_id AS canonicalProductId, h.manufacturing_year AS manufacturingYear,
        h.route_status_snapshot AS routeStatus
      FROM orders o
      LEFT JOIN stockout_route_chain_sessions s ON s.order_id=o.id
      LEFT JOIN stockout_route_order_intents i ON i.order_id=o.id
      LEFT JOIN stockout_route_chain_hops h ON h.journey_id=s.id
      LEFT JOIN stockout_referral_routes route ON route.id=h.route_id
      LEFT JOIN users origin_user ON origin_user.id=h.original_merchant_id
      LEFT JOIN users receiver_user ON receiver_user.id=h.receiving_merchant_id
      WHERE o.id=? AND o.status='accepted' AND o.merchant_id=?
      ORDER BY h.hop_index ASC, h.id ASC
    `).bind(orderId, executingMerchantId).all<PreflightRow>();
    const rows = response.results;
    if (response.success !== true || !Array.isArray(rows) || rows.length === 0) return unverified();
    const first = rows[0];
    if (!first || first.orderId !== orderId || first.orderStatus !== "accepted"
      || first.orderMerchantId !== executingMerchantId
      || !clean(first.orderProductId)
      || (first.orderCanonicalProductId !== null && !clean(first.orderCanonicalProductId))
      || !Number.isSafeInteger(first.routeIntentCount)
      || !Number.isSafeInteger(first.journeyCount)
      || !Number.isSafeInteger(first.fulfilledEvidenceCount)
      || !Number.isSafeInteger(first.resolvedEventCount)
      || !Number.isSafeInteger(first.orderPendingEventCount)
      || !Number.isSafeInteger(first.journeyEventCount)) return unverified();

    if (first.routeIntentCount === 0 && first.journeyCount === 0
      && first.fulfilledEvidenceCount === 0) {
      if (rows.length !== 1 || first.journeyId !== null || first.sessionOrderId !== null
        || first.sessionStatus !== null || first.resolutionPolicyVersion !== null
        || first.startingRouteId !== null || first.terminalHopId !== null
        || first.pathSnapshotJson !== null || first.pathSnapshotSha256 !== null
        || first.intentId !== null || first.intentOrderId !== null || first.intentRouteId !== null
        || first.intentJourneyId !== null || first.intentTerminalHopId !== null
        || first.intentSnapshotSha256 !== null
        || first.hopId !== null || first.hopIndex !== null || first.routeId !== null
        || first.persistedRouteId !== null || first.stockoutEpisodeId !== null
        || first.predecessorHopId !== null || first.originalProductId !== null
        || first.originalMerchantId !== null || first.originalMerchantRole !== null
        || first.receivingProductId !== null || first.receivingMerchantId !== null
        || first.receivingMerchantRole !== null || first.canonicalProductId !== null
        || first.manufacturingYear !== null || first.routeStatus !== null
        || first.resolvedEventId !== null || first.orderPendingEventId !== null
        || first.orderPendingEventJourneyId !== null
        || first.resolvedEventCount !== 0 || first.orderPendingEventCount !== 0
        || first.journeyEventCount !== 0) return unverified();
      const canonical = JSON.stringify({
        orderId,
        orderStatus: "accepted",
        orderMerchantId: executingMerchantId,
        orderProductId: first.orderProductId,
        canonicalProductId: first.orderCanonicalProductId,
        executingMerchantId,
        routeIntentCount: 0,
        journeyCount: 0,
        fulfilledEvidenceCount: 0,
        resolvedEventCount: 0,
        orderPendingEventCount: 0,
        journeyEventCount: 0,
        queryEvidenceId,
      });
      return {
        evidence: {
          state: "verified_absent", orderId, subjectId: executingMerchantId,
          source: "stockout_route_order_intents.accepted_order_preflight",
          evidenceIds: [queryEvidenceId], beneficiaryIds: [],
          snapshotDigest: await sha256Hex(canonical), authoritativeComplete: true,
        },
        journeyId: null, orderPendingEventJourneyId: null,
    intentId: null, intentRouteId: null, intentTerminalHopId: null,
        resolutionPolicyVersion: null, startingRouteId: null, terminalHopId: null,
        pathSnapshotJson: null, pathSnapshotSha256: null,
        recipientIdsInJourneyOrder: [], hops: [],
      };
    }

    if (first.routeIntentCount !== 1 || first.journeyCount !== 1
      || first.fulfilledEvidenceCount !== 0 || first.resolvedEventCount !== 1
      || first.orderPendingEventCount !== 1 || first.orderPendingEventJourneyId !== first.journeyId
      || first.journeyEventCount !== 2
      || !clean(first.resolvedEventId) || !clean(first.orderPendingEventId) || !clean(first.journeyId)
      || first.sessionOrderId !== orderId || first.sessionStatus !== "order_pending"
      || !clean(first.resolutionPolicyVersion) || !clean(first.startingRouteId) || !clean(first.terminalHopId)
      || !clean(first.pathSnapshotJson) || !/^[0-9a-f]{64}$/.test(first.pathSnapshotSha256 ?? "")
      || !clean(first.intentId) || first.intentOrderId !== orderId
      || !clean(first.intentRouteId) || first.intentJourneyId !== first.journeyId
      || !clean(first.intentTerminalHopId) || first.intentTerminalHopId !== first.terminalHopId
      || first.intentSnapshotSha256 !== first.pathSnapshotSha256) return unverified();

    const same = (selector: (row: PreflightRow) => string | null) =>
      new Set(rows.map(selector)).size === 1;
    if (!same((row) => row.journeyId) || !same((row) => row.sessionOrderId)
      || !same((row) => row.sessionStatus) || !same((row) => row.resolutionPolicyVersion)
      || !same((row) => row.startingRouteId) || !same((row) => row.terminalHopId)
      || !same((row) => row.pathSnapshotJson) || !same((row) => row.pathSnapshotSha256)
      || !same((row) => row.intentId) || !same((row) => row.intentOrderId)
      || !same((row) => row.intentRouteId) || !same((row) => row.intentJourneyId)
      || !same((row) => row.intentTerminalHopId) || !same((row) => row.intentSnapshotSha256)
      || !same((row) => row.resolvedEventId) || !same((row) => row.orderPendingEventId)
      || !same((row) => row.orderPendingEventJourneyId)) return unverified();

    const hops = rows.map((row) => {
      if (!clean(row.hopId) || !Number.isSafeInteger(row.hopIndex)
        || !clean(row.routeId) || row.persistedRouteId !== row.routeId
        || (row.stockoutEpisodeId !== null && !clean(row.stockoutEpisodeId))
        || !clean(row.originalProductId)
        || !clean(row.originalMerchantId) || row.originalMerchantRole !== "merchant"
        || !clean(row.receivingProductId) || !clean(row.receivingMerchantId)
        || row.receivingMerchantRole !== "merchant" || !clean(row.canonicalProductId)
        || !clean(row.manufacturingYear) || !row.routeStatus) {
        throw new TypeError("incomplete or non-merchant persisted route hop");
      }
      return {
        hopId: row.hopId, journeyId: first.journeyId!,
        predecessorHopId: row.predecessorHopId, routeId: row.routeId,
        stockoutEpisodeId: row.stockoutEpisodeId,
        hopIndex: row.hopIndex!, originalProductId: row.originalProductId,
        originalMerchantId: row.originalMerchantId, receivingProductId: row.receivingProductId,
        receivingMerchantId: row.receivingMerchantId, canonicalProductId: row.canonicalProductId,
        manufacturingYear: row.manufacturingYear, routeStatus: row.routeStatus,
      };
    });
    const canonical = buildStockoutRouteJourneySnapshot(first.resolutionPolicyVersion!, hops.map((hop) => ({
        hopIndex: hop.hopIndex, routeId: hop.routeId,
        originalProductId: hop.originalProductId, originalMerchantId: hop.originalMerchantId,
        receivingProductId: hop.receivingProductId, receivingMerchantId: hop.receivingMerchantId,
        canonicalProductId: hop.canonicalProductId, manufacturingYear: hop.manufacturingYear,
        routeStatus: hop.routeStatus,
      })));
    if (!canonical || canonical !== first.pathSnapshotJson
      || await sha256Hex(canonical) !== first.pathSnapshotSha256) return unverified();

    const firstHop = hops[0];
    const lastHop = hops[hops.length - 1];
    const recipients = deriveHorizontalRouteReferrers(hops);
    if (!firstHop || !lastHop || firstHop.routeId !== first.startingRouteId
      || lastHop.hopId !== first.terminalHopId || lastHop.routeId !== first.intentRouteId
      || lastHop.receivingProductId !== first.orderProductId
      || lastHop.canonicalProductId !== first.orderCanonicalProductId
      || lastHop.receivingMerchantId !== executingMerchantId
      || hops.some((hop, index) => index === 0
        ? hop.predecessorHopId !== null
        : hop.predecessorHopId !== hops[index - 1]?.hopId)) return unverified();

    const evidenceIds = [
      queryEvidenceId, first.journeyId, first.intentId,
      first.resolvedEventId, first.orderPendingEventId, ...hops.flatMap((hop) => [hop.hopId, hop.routeId]),
    ];
    if (new Set(evidenceIds).size !== evidenceIds.length) return unverified();
    return {
      evidence: {
        state: "verified_present", orderId, subjectId: executingMerchantId,
        source: "stockout_route_order_intents.accepted_order_preflight",
        evidenceIds, beneficiaryIds: recipients.map((item) => item.merchantId),
        snapshotDigest: first.pathSnapshotSha256, authoritativeComplete: true,
      },
      journeyId: first.journeyId,
      orderPendingEventJourneyId: first.orderPendingEventJourneyId,
      intentId: first.intentId,
      intentRouteId: first.intentRouteId, intentTerminalHopId: first.intentTerminalHopId,
      resolutionPolicyVersion: first.resolutionPolicyVersion,
      startingRouteId: first.startingRouteId, terminalHopId: first.terminalHopId,
      pathSnapshotJson: canonical, pathSnapshotSha256: first.pathSnapshotSha256,
      recipientIdsInJourneyOrder: recipients.map((item) => item.merchantId), hops,
    };
  } catch {
    return unverified();
  }
}
