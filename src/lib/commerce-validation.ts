export type OrderQuantityError = "invalid" | "per_order_limit" | "stock_limit";

/**
 * Shared deterministic checkout guard. The server remains authoritative; this
 * helper keeps the browser's early feedback consistent and directly testable.
 */
export function validateOrderQuantity(
  quantity: number,
  availableStock: number,
  maxPerOrder = 100,
): OrderQuantityError | null {
  if (!Number.isSafeInteger(quantity) || quantity < 1) return "invalid";
  if (!Number.isSafeInteger(maxPerOrder) || maxPerOrder < 1 || quantity > maxPerOrder) {
    return "per_order_limit";
  }
  if (!Number.isSafeInteger(availableStock) || availableStock < 0 || quantity > availableStock) {
    return "stock_limit";
  }
  return null;
}
