export type RouteFulfilledEvidenceDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const INSERT_ROUTE_FULFILLED_EVIDENCE_SQL = "INSERT INTO stockout_route_fulfilled_evidence (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,receiving_product_id,receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256) SELECT ?,i.route_id,o.id,?,i.id,i.canonical_product_id,i.receiving_product_id,i.receiving_merchant_id,i.journey_id,i.terminal_hop_id,i.path_snapshot_sha256 FROM orders o JOIN stockout_route_order_intents i ON i.order_id=o.id WHERE o.id=? AND o.status='fulfilled' AND o.merchant_id=i.receiving_merchant_id AND o.product_id=i.receiving_product_id AND o.canonical_product_id=i.canonical_product_id AND EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=? AND a.order_id=o.id) AND NOT EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id)";

/**
 * Prepare immutable evidence binding the fulfilled order to its route intent.
 * The coordinator retains ownership of generated IDs and batch ordering.
 */
export function buildRouteFulfilledEvidenceStatement(input: {
  db: RouteFulfilledEvidenceDb;
  evidenceId: string;
  allocationId: string;
  orderId: string;
}): unknown {
  return input.db.prepare(INSERT_ROUTE_FULFILLED_EVIDENCE_SQL).bind(
    input.evidenceId,
    input.allocationId,
    input.orderId,
    input.allocationId,
  );
}
