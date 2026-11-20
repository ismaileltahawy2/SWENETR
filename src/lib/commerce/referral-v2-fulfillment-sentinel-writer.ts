export type ReferralV2FulfillmentSentinelDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const INSERT_REFERRAL_V2_FULFILLMENT_SENTINEL_SQL = "INSERT INTO order_events (id,order_id,event_type,note,actor_user_id)\n          SELECT ?,NULL,'fulfillment_guard','',?\n          WHERE NOT EXISTS (\n            SELECT 1 FROM commission_referral_v2_vertical_evidence_snapshots s\n            WHERE s.id=? AND s.allocation_id=? AND s.order_id=? AND s.merchant_id=?\n              AND s.customer_user_id=? AND s.snapshot_sha256=?\n          )";

/**
 * Prepare the fail-closed audit sentinel for a missing or mismatched V2 evidence snapshot.
 * The sentinel intentionally remains a conditional INSERT whose absence is detected by
 * the terminal fulfillment guard in the same atomic batch.
 */
export function buildReferralV2FulfillmentSentinelStatement(input: {
  db: ReferralV2FulfillmentSentinelDb;
  sentinelId: string;
  actorUserId: string;
  evidenceId: string;
  allocationId: string;
  orderId: string;
  merchantId: string;
  customerId: string | null;
  snapshotSha256: string;
}): unknown {
  return input.db.prepare(INSERT_REFERRAL_V2_FULFILLMENT_SENTINEL_SQL).bind(
    input.sentinelId,
    input.actorUserId,
    input.evidenceId,
    input.allocationId,
    input.orderId,
    input.merchantId,
    input.customerId,
    input.snapshotSha256,
  );
}
