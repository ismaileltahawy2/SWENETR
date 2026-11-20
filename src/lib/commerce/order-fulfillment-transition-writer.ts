export type OrderFulfillmentTransitionDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const FULFILL_ACCEPTED_ORDER_SQL =
  "UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)";

/**
 * Prepare the guarded accepted → fulfilled transition.
 * The statement is intentionally returned to the coordinator for placement
 * at the established result index inside the single atomic D1 batch.
 */
export function buildOrderFulfillmentTransitionStatement(input: {
  db: OrderFulfillmentTransitionDb;
  orderId: string;
  merchantId: string;
  allocationId: string;
}): unknown {
  return input.db.prepare(FULFILL_ACCEPTED_ORDER_SQL).bind(
    input.orderId,
    input.merchantId,
    input.allocationId,
  );
}
