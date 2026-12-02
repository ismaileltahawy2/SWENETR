export type RouteChainVaultDb = { prepare(sql: string): { bind(...values: unknown[]): unknown } };
export function buildRouteChainVaultFulfillment(input: {
 db: RouteChainVaultDb; orderId: string; vaultId: string;
}): unknown {
 return input.db.prepare(`UPDATE stockout_route_chain_sessions SET status='fulfilled'
 WHERE order_id=? AND status='order_pending' AND EXISTS
 (SELECT 1 FROM stockout_route_vault_fulfilled_evidence e WHERE e.order_id=? AND e.vault_id=?
 AND e.journey_id=stockout_route_chain_sessions.id
 AND e.terminal_hop_id=stockout_route_chain_sessions.terminal_hop_id
 AND e.path_snapshot_sha256=stockout_route_chain_sessions.path_snapshot_sha256)`)
 .bind(input.orderId,input.orderId,input.vaultId);
}
