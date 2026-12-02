export type RouteChainVaultEventDb = { prepare(sql: string): { bind(...values: unknown[]): unknown } };
export function buildRouteChainVaultFulfilledEvent(input: {
 db: RouteChainVaultEventDb; eventId: string; orderId: string; vaultId: string;
}): unknown {
 return input.db.prepare(`INSERT INTO stockout_route_chain_events
 (id,journey_id,order_id,from_status,to_status,idempotency_key,note)
 SELECT ?,s.id,o.id,'order_pending','fulfilled',?,'Order fulfilled with immutable pending commission vault evidence'
 FROM stockout_route_chain_sessions s JOIN orders o ON o.id=s.order_id
 JOIN stockout_route_vault_fulfilled_evidence e ON e.order_id=o.id
 WHERE o.id=? AND o.status='fulfilled' AND s.status='fulfilled'
 AND e.vault_id=? AND e.journey_id=s.id AND e.path_snapshot_sha256=s.path_snapshot_sha256`)
 .bind(input.eventId,'journey-fulfilled:'+input.orderId,input.orderId,input.vaultId);
}
