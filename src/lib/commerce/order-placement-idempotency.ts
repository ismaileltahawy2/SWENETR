export type OrderPlacementRequestIdentity = {
  productId: string;
  customerName: string;
  phone: string;
  address: string;
  quantity: number;
  referralCode: string | null;
  customerUserId: string | null;
  stockoutRouteId: string | null;
};

export type StoredOrderPlacementIdentity = {
  product_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  quantity: number;
  referral_code: string | null;
  customer_user_id: string | null;
  stockout_route_id: string | null;
};

/**
 * A stable idempotency key may only replay the exact original order request.
 * This compares the immutable request identity, not mutable product data such
 * as the current listed price after an order has already been committed.
 */
export function matchesOrderPlacementRequest(
  stored: StoredOrderPlacementIdentity,
  request: OrderPlacementRequestIdentity,
): boolean {
  return stored.product_id === request.productId
    && stored.customer_name === request.customerName
    && stored.customer_phone === request.phone
    && stored.delivery_address === request.address
    && stored.quantity === request.quantity
    && stored.referral_code === request.referralCode
    && stored.customer_user_id === request.customerUserId
    && stored.stockout_route_id === request.stockoutRouteId;
}


export type OrderPlacementReplayEvidence = StoredOrderPlacementIdentity & {
  merchant_id: string | null;
  has_created_event: number;
  has_complete_route_snapshot: number;
};

/**
 * A committed order is replayable only when its immutable request identity
 * matches and all required creation evidence is present. A routed order must
 * also retain its route snapshot; an order row by itself is never proof.
 */
export function assessOrderPlacementReplay(
  stored: OrderPlacementReplayEvidence,
  request: OrderPlacementRequestIdentity,
): { matchesRequest: boolean; complete: boolean } {
  const matchesRequest = matchesOrderPlacementRequest(stored, request);
  const complete = Boolean(stored.merchant_id)
    && stored.has_created_event === 1
    && (stored.stockout_route_id === null || stored.has_complete_route_snapshot === 1);
  return { matchesRequest, complete };
}
