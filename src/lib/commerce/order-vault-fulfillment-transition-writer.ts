export type OrderVaultTransitionDb = { prepare(sql: string): { bind(...values: unknown[]): unknown } };
export function buildOrderVaultFulfillmentTransition(input: {
 db: OrderVaultTransitionDb; orderId: string; merchantId: string; vaultId: string;
}): unknown {
 return input.db.prepare(`UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'
 AND EXISTS (SELECT 1 FROM commission_pending_vault v WHERE v.id=? AND v.order_id=orders.id
  AND v.merchant_id=orders.merchant_id AND v.currency=orders.currency
  AND v.currency_minor_unit_precision=orders.currency_minor_unit_precision
  AND v.currency_definition_version_id=orders.currency_definition_version_id
  AND v.gross_minor=orders.unit_price_minor*(orders.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=orders.id),0))
  AND v.commission_total_minor=CAST((v.gross_minor*250+5000)/10000 AS INTEGER)
  AND v.buyer_commission_minor=CASE WHEN orders.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN v.commission_total_minor WHEN orders.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND orders.commission_payer_tahawy_rule_version IS NULL THEN CAST((v.commission_total_minor+1)/2 AS INTEGER) ELSE CAST(v.commission_total_minor/2 AS INTEGER) END
  AND v.seller_commission_minor=CASE WHEN orders.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0 ELSE CAST(v.commission_total_minor/2 AS INTEGER) END
  AND v.buyer_payable_total_minor=v.gross_minor+v.buyer_commission_minor
  AND v.seller_net_minor=v.gross_minor-v.seller_commission_minor
  AND v.state='policy_review')`).bind(input.orderId,input.merchantId,input.vaultId);
}
