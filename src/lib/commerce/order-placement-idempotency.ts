export type OrderPlacementRequestIdentity = {
  productId: string;
  customerName: string;
  phone: string;
  address: string;
  quantity: number;
  referralCode: string | null;
};

export type StoredOrderPlacementIdentity = {
  product_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  quantity: number;
  referral_code: string | null;
};

/**
 * A client idempotency key may only replay the exact original request payload.
 * Mutable product facts such as current price and stock are intentionally not
 * compared: the committed order retains its original snapshot.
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
    && stored.referral_code === request.referralCode;
}


/**
 * Stable SHA-256 fingerprint for a checkout attempt. Only the digest is stored
 * in sessionStorage; customer name, phone, and address are never persisted
 * there as raw values.
 */
export async function fingerprintOrderPlacementRequest(
  request: OrderPlacementRequestIdentity,
): Promise<string> {
  const canonicalPayload = JSON.stringify({
    productId: request.productId,
    customerName: request.customerName.trim(),
    phone: request.phone.trim(),
    address: request.address.trim(),
    quantity: request.quantity,
    referralCode: request.referralCode?.trim() || null,
  });
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonicalPayload),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
