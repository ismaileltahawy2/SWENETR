const AI_TASK_RESULT_FIELDS = new Set([
  "id", "title", "description", "category", "priceMinor", "currency",
  "currencyMinorDigits", "availableStock", "status", "createdAt",
  "displayName", "activeProductCount", "productId", "productTitle",
  "merchantName", "quantity", "unitPriceMinor", "totalMinor", "stock",
  "eventType", "registrations", "products", "orders", "completed",
]);

/**
 * Restrict browser-rendered task result records to the public read-projection
 * contract. This is a presentation boundary in addition to server projections.
 */
export function selectAiTaskResultFields(
  record: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => AI_TASK_RESULT_FIELDS.has(key)),
  );
}
