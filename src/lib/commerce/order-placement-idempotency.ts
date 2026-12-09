export type OrderPlacementRequestIdentity = {
  productId: string;
  customerName: string;
  phone: string;
  customerEmail: string | null;
  address: string;
  quantity: number;
  referralCode: string | null;
  customerUserId: string | null;
  stockoutRouteId: string | null;
  stockoutJourneyId: string | null;
};

export type StoredOrderPlacementIdentity = {
  product_id: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  delivery_address: string;
  quantity: number;
  referral_code: string | null;
  customer_user_id: string | null;
  stockout_route_id: string | null;
  stockout_journey_id: string | null;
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
    && stored.customer_email === request.customerEmail
    && stored.delivery_address === request.address
    && stored.quantity === request.quantity
    && stored.referral_code === request.referralCode
    && stored.customer_user_id === request.customerUserId
    && stored.stockout_route_id === request.stockoutRouteId
    && (request.stockoutJourneyId === null || stored.stockout_journey_id === request.stockoutJourneyId);
}
