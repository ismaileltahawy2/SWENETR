export type OrderVaultTransitionDb = { prepare(sql: string): { bind(...values: unknown[]): unknown } };
export function buildOrderVaultFulfillmentTransition(input: {
 db: OrderVaultTransitionDb; orderId: string; merchantId: string; vaultId: string;
}): unknown {
 return input.db.prepare(`UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'
 AND EXISTS (SELECT 1 FROM commission_pending_vault v WHERE v.id=? AND v.order_id=orders.id
  AND v.merchant_id=orders.merchant_id AND v.currency=orders.currency
  AND v.currency_minor_unit_precision=orders.currency_minor_unit_precision
  AND v.currency_definition_version_id=orders.currency_definition_version_id
  AND v.gross_minor=orders.commission_basis_minor AND v.commission_total_minor=orders.commission_total_minor
  AND v.buyer_commission_minor=orders.buyer_commission_minor AND v.seller_commission_minor=orders.seller_commission_minor
  AND v.buyer_payable_total_minor=orders.buyer_payable_total_minor AND v.seller_net_minor=orders.seller_net_minor
  AND v.state='policy_review')`).bind(input.orderId,input.merchantId,input.vaultId);
}
