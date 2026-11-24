export type RouteVaultEvidenceDb = { prepare(sql: string): { bind(...values: unknown[]): unknown } };
export function buildRouteVaultFulfilledEvidence(input: {
 db: RouteVaultEvidenceDb; id: string; vaultId: string; orderId: string;
}): unknown {
 return input.db.prepare(`INSERT INTO stockout_route_vault_fulfilled_evidence
 (id,vault_id,route_id,order_id,route_intent_id,canonical_product_id,receiving_product_id,
 receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256)
 SELECT ?,v.id,i.route_id,o.id,i.id,i.canonical_product_id,i.receiving_product_id,
 i.receiving_merchant_id,i.journey_id,i.terminal_hop_id,i.path_snapshot_sha256
 FROM orders o JOIN commission_pending_vault v ON v.order_id=o.id
 JOIN stockout_route_order_intents i ON i.order_id=o.id
 WHERE o.id=? AND v.id=? AND o.status='fulfilled' AND v.state='policy_review'
 AND i.journey_id IS NOT NULL AND NOT EXISTS
 (SELECT 1 FROM stockout_route_vault_fulfilled_evidence e WHERE e.order_id=o.id)`)
 .bind(input.id,input.orderId,input.vaultId);
}
