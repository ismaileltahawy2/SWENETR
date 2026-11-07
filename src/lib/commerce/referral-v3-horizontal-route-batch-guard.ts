import type { ReferralV3HorizontalMerchantPreflightResult } from "./referral-v3-horizontal-merchant-preflight";

type D1Statement = { bind(...values: unknown[]): D1Statement };
declare const referralV3HorizontalRouteGuardBrand: unique symbol;
export type ReferralV3HorizontalRouteGuardStatement = D1Statement & {
  readonly [referralV3HorizontalRouteGuardBrand]: "horizontal-route-guard";
};
export type ReferralV3HorizontalRouteGuardDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

/**
 * Pure SQL-plan builder for the fulfillment batch. It compares the accepted-order
 * route preflight with the exact persisted route, intent, journey and events after
 * the batch's fulfillment writes. No DB reads, writes, or nested batches occur here.
 *
 * The final statement deliberately attempts an invalid order_events row if any
 * captured source fact differs, causing the caller-owned D1 batch to roll back.
 */
export function buildReferralV3HorizontalRouteBatchGuard(
  db: ReferralV3HorizontalRouteGuardDb,
  input: {
    orderId: string;
    executingMerchantId: string;
    productId: string;
    canonicalProductId: string;
    actorId: string;
    guardId: string;
    fulfilledEventId: string;
    fulfilledEvidenceId: string;
    allocationId: string;
    preflight: ReferralV3HorizontalMerchantPreflightResult;
  },
): ReferralV3HorizontalRouteGuardStatement | null {
  const {
    orderId, executingMerchantId, productId, canonicalProductId,
    actorId, guardId, fulfilledEventId, fulfilledEvidenceId, allocationId, preflight,
  } = input;
  if (![orderId, executingMerchantId, productId, canonicalProductId,
    actorId, guardId, fulfilledEventId, fulfilledEvidenceId, allocationId].every(clean)
    || preflight.evidence.orderId !== orderId
    || preflight.evidence.subjectId !== executingMerchantId
    || preflight.evidence.source !== "stockout_route_order_intents.accepted_order_preflight"
    || !preflight.evidence.authoritativeComplete
    || !/^[0-9a-f]{64}$/.test(preflight.evidence.snapshotDigest ?? "")
    || preflight.evidence.state === "unverified") return null;

  const absent = preflight.evidence.state === "verified_absent";
  const evidenceIds = preflight.evidence.evidenceIds;
  if (!Array.isArray(evidenceIds) || evidenceIds.some((id) => !clean(id))
    || new Set(evidenceIds).size !== evidenceIds.length
    || (!absent && evidenceIds.length < 5)) return null;
  if (absent) {
    if (preflight.journeyId !== null || preflight.pathSnapshotJson !== null
      || preflight.pathSnapshotSha256 !== null || preflight.hops.length !== 0
      || preflight.recipientIdsInJourneyOrder.length !== 0
      || !Array.isArray(preflight.evidence.beneficiaryIds)
      || preflight.evidence.beneficiaryIds.length !== 0
      || evidenceIds.length !== 1
      || evidenceIds[0] !== `stockout-route-preflight:${orderId}`) return null;
  } else {
    if (!clean(preflight.journeyId) || !clean(preflight.pathSnapshotJson)
      || !clean(preflight.pathSnapshotSha256)
      || !/^[0-9a-f]{64}$/.test(preflight.pathSnapshotSha256)
      || preflight.evidence.snapshotDigest !== preflight.pathSnapshotSha256
      || preflight.hops.length < 1 || preflight.hops.length > 4
      || preflight.recipientIdsInJourneyOrder.some((id) => !clean(id))) return null;
    const first = preflight.hops[0];
    const last = preflight.hops[preflight.hops.length - 1];
    if (!first || !last || first.hopIndex !== 1 || first.predecessorHopId !== null
      || last.receivingProductId !== productId
      || last.canonicalProductId !== canonicalProductId
      || last.receivingMerchantId !== executingMerchantId
      || preflight.hops.some((hop, index) => !clean(hop.hopId)
        || !clean(hop.journeyId) || hop.journeyId !== preflight.journeyId
        || !clean(hop.routeId) || !clean(hop.originalProductId)
        || !clean(hop.originalMerchantId) || !clean(hop.receivingProductId)
        || !clean(hop.receivingMerchantId) || !clean(hop.canonicalProductId)
        || !clean(hop.manufacturingYear)
        || !Number.isSafeInteger(hop.hopIndex) || hop.hopIndex !== index + 1
        || (index === 0 ? hop.predecessorHopId !== null
          : hop.predecessorHopId !== preflight.hops[index - 1]?.hopId
            || hop.originalProductId !== preflight.hops[index - 1]?.receivingProductId
            || hop.originalMerchantId !== preflight.hops[index - 1]?.receivingMerchantId
            || hop.canonicalProductId !== preflight.hops[index - 1]?.canonicalProductId))
      || JSON.stringify(preflight.recipientIdsInJourneyOrder)
        !== JSON.stringify(preflight.hops.map((hop) => hop.originalMerchantId))
      || JSON.stringify(preflight.evidence.beneficiaryIds) !== JSON.stringify(preflight.recipientIdsInJourneyOrder)
      || new Set(preflight.recipientIdsInJourneyOrder).size !== preflight.recipientIdsInJourneyOrder.length
      || new Set(preflight.hops.map((hop) => hop.hopId)).size !== preflight.hops.length
      || new Set(preflight.hops.map((hop) => hop.routeId)).size !== preflight.hops.length
      || JSON.stringify(evidenceIds) !== JSON.stringify([
        `stockout-route-preflight:${orderId}`, preflight.journeyId,
        evidenceIds[2], evidenceIds[3], evidenceIds[4],
        ...preflight.hops.flatMap((hop) => [hop.hopId, hop.routeId]),
      ])) return null;
  }

  const expectedHopRows = absent ? [] : preflight.hops.map(() => "SELECT ?,?,?,?,?,?,?,?,?,?,?,?");
  const expectedHopCte = expectedHopRows.length
    ? expectedHopRows.join(" UNION ALL ")
    : "SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL WHERE 0";
  const hopValues = absent ? [] : preflight.hops.flatMap((hop) => [
    hop.hopId, hop.journeyId, hop.hopIndex, hop.routeId, hop.predecessorHopId,
    hop.originalProductId, hop.originalMerchantId, hop.receivingProductId,
    hop.receivingMerchantId, hop.canonicalProductId, hop.manufacturingYear,
    hop.routeStatus,
  ]);

  const journeyPredicate = absent
    ? `(SELECT COUNT(*) FROM stockout_route_order_intents WHERE order_id=?)=0
       AND (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id=?)=0
       AND (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id=?)=0
       AND (SELECT COUNT(*) FROM stockout_route_chain_events WHERE order_id=?)=0
       AND (SELECT COUNT(*) FROM stockout_route_chain_hops h
         JOIN stockout_route_chain_sessions s ON s.id=h.journey_id WHERE s.order_id=?)=0`
    : `(SELECT COUNT(*) FROM stockout_route_order_intents WHERE order_id=?)=1
       AND (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id=?)=1
       AND (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id=?)=1
       AND (SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id=?)=3
       AND EXISTS (
         SELECT 1 FROM stockout_route_order_intents i
         JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
         JOIN stockout_route_fulfilled_evidence fe ON fe.order_id=i.order_id
         WHERE i.id=? AND i.order_id=? AND i.route_id=? AND i.journey_id=?
           AND i.terminal_hop_id=? AND i.path_snapshot_sha256=?
           AND i.original_product_id=? AND i.original_merchant_id=?
           AND i.receiving_product_id=? AND i.receiving_merchant_id=?
           AND i.canonical_product_id=? AND i.manufacturing_year=?
           AND s.id=? AND s.order_id=? AND s.status='fulfilled'
           AND s.starting_route_id=? AND s.terminal_hop_id=?
           AND s.path_snapshot_json=? AND s.path_snapshot_sha256=?
           AND fe.id IS NOT NULL AND fe.order_id=? AND fe.allocation_id=?
           AND fe.route_intent_id=i.id AND fe.route_id=i.route_id
           AND fe.journey_id=s.id AND fe.terminal_hop_id=s.terminal_hop_id
           AND fe.path_snapshot_sha256=s.path_snapshot_sha256 AND fe.id=?
       )
       AND EXISTS (SELECT 1 FROM stockout_route_chain_events e
         WHERE e.id=? AND e.journey_id=? AND e.order_id IS NULL AND e.from_status IS NULL
           AND e.to_status='resolved')
       AND EXISTS (SELECT 1 FROM stockout_route_chain_events e
         WHERE e.id=? AND e.journey_id=? AND e.order_id=? AND e.from_status='resolved'
           AND e.to_status='order_pending')
       AND EXISTS (SELECT 1 FROM stockout_route_chain_events e
         WHERE e.id=? AND e.journey_id=? AND e.order_id=? AND e.from_status='order_pending'
           AND e.to_status='fulfilled')
       AND (SELECT COUNT(*) FROM stockout_route_chain_hops h WHERE h.journey_id=?)=?`;

  const sql = `
    WITH expected_hops(
      id,journey_id,hop_index,route_id,predecessor_hop_id,
      original_product_id,original_merchant_id,receiving_product_id,
      receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot
    ) AS (${expectedHopCte})
    INSERT INTO order_events(id,order_id,event_type,note,actor_user_id)
    SELECT ?,NULL,'horizontal_route_guard','',?
    WHERE NOT EXISTS (
      SELECT 1 FROM orders o
      WHERE o.id=? AND o.status='fulfilled' AND o.merchant_id=?
        AND o.product_id=? AND o.canonical_product_id=?
    )
    OR NOT (${journeyPredicate})
    OR EXISTS (
      SELECT 1 FROM expected_hops expected
      WHERE NOT EXISTS (
        SELECT 1 FROM stockout_route_chain_hops actual
        JOIN stockout_referral_routes route ON route.id=actual.route_id
        JOIN products original ON original.id=actual.original_product_id
        JOIN products receiving ON receiving.id=actual.receiving_product_id
        JOIN users origin_user ON origin_user.id=actual.original_merchant_id AND origin_user.role='merchant'
        JOIN users receiving_user ON receiving_user.id=actual.receiving_merchant_id AND receiving_user.role='merchant'
        JOIN canonical_product_identities identity
          ON identity.id=actual.canonical_product_id AND identity.verification_status='verified'
        WHERE actual.id=expected.id AND actual.journey_id=expected.journey_id
          AND actual.hop_index=expected.hop_index AND actual.route_id=expected.route_id
          AND actual.predecessor_hop_id IS expected.predecessor_hop_id
          AND actual.original_product_id=expected.original_product_id
          AND actual.original_merchant_id=expected.original_merchant_id
          AND actual.receiving_product_id=expected.receiving_product_id
          AND actual.receiving_merchant_id=expected.receiving_merchant_id
          AND actual.canonical_product_id=expected.canonical_product_id
          AND actual.manufacturing_year=expected.manufacturing_year
          AND actual.route_status_snapshot=expected.route_status_snapshot
          AND route.original_product_id=actual.original_product_id
          AND route.original_merchant_id=actual.original_merchant_id
          AND route.receiving_product_id=actual.receiving_product_id
          AND route.receiving_merchant_id=actual.receiving_merchant_id
          AND route.canonical_product_id=actual.canonical_product_id
          AND route.manufacturing_year=actual.manufacturing_year
          AND route.route_status=actual.route_status_snapshot
          AND original.owner_id=actual.original_merchant_id
          AND original.canonical_product_id=actual.canonical_product_id
          AND receiving.owner_id=actual.receiving_merchant_id
          AND receiving.canonical_product_id=actual.canonical_product_id
      )
    )
    OR (SELECT COUNT(*) FROM expected_hops) <>
       (SELECT COUNT(*) FROM stockout_route_chain_hops actual
        WHERE actual.journey_id=(SELECT journey_id FROM expected_hops LIMIT 1))
  `;

  const absentValues = absent
    ? [orderId, orderId, orderId, orderId, orderId]
    : [
        orderId, orderId, orderId, preflight.journeyId!,
        evidenceIds[2]!, orderId, preflight.hops[preflight.hops.length - 1]!.routeId,
        preflight.journeyId!, preflight.hops[preflight.hops.length - 1]!.hopId,
        preflight.pathSnapshotSha256!,
        preflight.hops[preflight.hops.length - 1]!.originalProductId,
        preflight.hops[preflight.hops.length - 1]!.originalMerchantId,
        productId, executingMerchantId, canonicalProductId,
        preflight.hops[preflight.hops.length - 1]!.manufacturingYear,
        preflight.journeyId!, orderId,
        preflight.hops[0]!.routeId, preflight.hops[preflight.hops.length - 1]!.hopId,
        preflight.pathSnapshotJson!, preflight.pathSnapshotSha256!, orderId, allocationId,
        fulfilledEvidenceId, evidenceIds[3]!, preflight.journeyId!,
        evidenceIds[4]!, preflight.journeyId!, orderId,
        fulfilledEventId, preflight.journeyId!, orderId,
        preflight.journeyId!, preflight.hops.length,
      ];

  const values = [
    ...hopValues,
    ...absentValues,
    guardId, actorId, orderId, executingMerchantId, productId, canonicalProductId,
  ];
  return db.prepare(sql).bind(...values) as ReferralV3HorizontalRouteGuardStatement;
}
