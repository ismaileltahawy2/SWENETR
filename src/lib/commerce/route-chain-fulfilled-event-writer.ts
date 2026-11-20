export type RouteChainFulfilledEventDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const INSERT_ROUTE_CHAIN_FULFILLED_EVENT_SQL = "INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note) SELECT ?,s.id,o.id,'order_pending','fulfilled',?,'Bound order fulfilled with allocation and immutable path evidence' FROM stockout_route_chain_sessions s JOIN orders o ON o.id=s.order_id WHERE o.id=? AND o.status='fulfilled' AND s.status='fulfilled' AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id AND e.journey_id=s.id AND e.allocation_id=? AND e.path_snapshot_sha256=s.path_snapshot_sha256)";

/**
 * Prepare the immutable terminal route event for a fulfilled order.
 * The caller retains ID generation, session transition ordering, and batch execution.
 */
export function buildRouteChainFulfilledEventStatement(input: {
  db: RouteChainFulfilledEventDb;
  eventId: string;
  orderId: string;
  allocationId: string;
}): unknown {
  return input.db.prepare(INSERT_ROUTE_CHAIN_FULFILLED_EVENT_SQL).bind(
    input.eventId,
    "journey-fulfilled:" + input.orderId,
    input.orderId,
    input.allocationId,
  );
}
