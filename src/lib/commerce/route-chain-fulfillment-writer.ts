export type RouteChainFulfillmentDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const FULFILL_ROUTE_CHAIN_SESSION_SQL = "UPDATE stockout_route_chain_sessions SET status='fulfilled' WHERE order_id=? AND status='order_pending' AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=? AND e.allocation_id=? AND e.journey_id=stockout_route_chain_sessions.id AND e.terminal_hop_id=stockout_route_chain_sessions.terminal_hop_id AND e.path_snapshot_sha256=stockout_route_chain_sessions.path_snapshot_sha256)";

/**
 * Prepare the guarded terminal route-session state update.
 * Execution and ordering remain owned by the order-fulfillment coordinator.
 */
export function buildRouteChainFulfillmentStatement(input: {
  db: RouteChainFulfillmentDb;
  orderId: string;
  allocationId: string;
}): unknown {
  return input.db.prepare(FULFILL_ROUTE_CHAIN_SESSION_SQL).bind(
    input.orderId,
    input.orderId,
    input.allocationId,
  );
}
