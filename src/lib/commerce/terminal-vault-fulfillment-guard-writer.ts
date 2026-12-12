export type VaultFulfillmentGuardDb = { prepare(sql: string): { bind(...values: unknown[]): unknown } };
export function buildVaultFulfillmentGuard(input: {
 db: VaultFulfillmentGuardDb; eventId: string; orderId: string; merchantId: string;
 vaultId: string; payloadSha256: string;
}): unknown {
 return input.db.prepare(`INSERT INTO order_events (id,order_id,event_type,note,actor_user_id)
 SELECT ?,CASE WHEN EXISTS (
  SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.order_id=o.id
  WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled'
   AND v.id=? AND v.merchant_id=o.merchant_id AND v.payload_sha256=? AND v.state='policy_review'
   AND v.currency=o.currency
   AND v.gross_minor=o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))
   AND v.commission_total_minor=CAST((v.gross_minor*250+5000)/10000 AS INTEGER)
   AND v.buyer_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN v.commission_total_minor WHEN o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL THEN CAST((v.commission_total_minor+1)/2 AS INTEGER) ELSE CAST(v.commission_total_minor/2 AS INTEGER) END
   AND v.seller_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0 ELSE CAST(v.commission_total_minor/2 AS INTEGER) END
   AND v.buyer_payable_total_minor=v.gross_minor+v.buyer_commission_minor
   AND v.seller_net_minor=v.gross_minor-v.seller_commission_minor
   AND NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)
   AND NOT EXISTS (SELECT 1 FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id)
   AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id=o.id)
   AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id)
    OR EXISTS (SELECT 1 FROM stockout_route_vault_fulfilled_evidence e WHERE e.order_id=o.id
     AND e.vault_id=v.id AND e.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i WHERE i.order_id=o.id)))
   AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL)
    OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
     JOIN stockout_route_chain_events je ON je.journey_id=s.id
     JOIN stockout_route_vault_fulfilled_evidence e ON e.order_id=o.id
     WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='fulfilled'
      AND je.to_status='fulfilled' AND je.order_id=o.id AND e.vault_id=v.id
      AND e.journey_id=s.id AND e.terminal_hop_id=s.terminal_hop_id
      AND e.path_snapshot_sha256=s.path_snapshot_sha256))
 ) THEN ? ELSE NULL END,'commission_vault_held',?,?`)
 .bind(input.eventId,input.orderId,input.merchantId,input.vaultId,input.payloadSha256,
  input.orderId,'vault:'+input.vaultId+':'+input.payloadSha256,input.merchantId);
}
