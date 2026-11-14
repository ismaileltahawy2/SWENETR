import type { SwenetrRole } from "./capability-registry";

/**
 * Dependency-free baseline intent proposer for common Arabic/English requests.
 * This is deliberately a small deterministic fallback, not an LLM. Its output
 * remains untrusted and must pass resolveAiIntentProposal on the server.
 */
export function proposeAiIntentFromMessage(
  message: string,
  role: SwenetrRole,
): { candidates: Array<{ capabilityId: string; confidence: number; resourceId?: string }> } {
  const text = message.toLocaleLowerCase();
  const candidates: Array<{ capabilityId: string; confidence: number; resourceId?: string }> = [];
  const hasUnsupportedQualifier =
    /\b(under|below|over|above|between|cheapest|cheaper|expensive|price|brand|category|near|nearby|last week|last month|today|yesterday|low stock|out of stock)\b|أقل|أكثر|أرخص|أغلى|السعر|سعر|فئة|تصنيف|أقرب|بالقرب|آخر أسبوع|آخر شهر|اليوم|أمس|قليل المخزون|نفد المخزون/.test(text);
  const add = (capabilityId: string, resourceId?: string) => {
    candidates.push({
      capabilityId,
      confidence: 0.92,
      ...(resourceId ? { resourceId } : {}),
    });
  };

  // Parse an order ID only when the user explicitly labels it; never treat
  // ordinary words such as "status" or "tracking" as a resource identifier.
  const orderIdMatch = text.match(/(?:order\s*(?:number|no\.?|#|رقم)\s*|رقم\s*(?:الطلب|طلب)\s*#?\s*|(?:الطلب|طلب)\s*(?:number|no\.?|#|رقم)\s*)([a-z0-9_-]{3,128})/i);
  const orderId = orderIdMatch?.[1];
  const asksTimeline = /\b(track|tracking|status|where is|where's)\b/.test(text)
    || /(تتبع|حالة الطلب|اين وصل|أين وصل|فين وصل|مكان الطلب)/.test(text);

  if (asksTimeline && !hasUnsupportedQualifier && (role === "customer" || role === "merchant")) {
    add(
      role === "customer" ? "orders.customer.timeline.read-own" : "orders.merchant.timeline.read-own",
      orderId,
    );
  } else if (!hasUnsupportedQualifier) {
    if (role === "customer" && /\b(my orders|my purchases|orders history)\b|طلباتي|طلباتى|مشترياتي|سجل الطلبات/.test(text)) {
      add("orders.customer.read-own");
    }
    if (role === "merchant" && /\b(my orders|merchant orders|orders history)\b|طلباتي|طلباتى|طلبات المتجر|طلبات التجار/.test(text)) {
      add("orders.merchant.read-own");
    }
  }

  if (!hasUnsupportedQualifier && role === "merchant" && /\b(inventory|my stock|stock levels)\b|المخزون|مخزوني|المخزون عندي/.test(text)) {
    add("inventory.merchant.read-own");
  }
  if (!hasUnsupportedQualifier && /\b(statistics|stats|metrics|network numbers)\b|احصائيات|إحصائيات|مؤشرات الشبكة|أرقام المنصة/.test(text)) {
    add("platform.public.stats.read");
  }
  if (!hasUnsupportedQualifier && /\b(merchants|merchant directory|traders|stores directory)\b|التجار|دليل التجار|قائمة التجار|المتاجر/.test(text)) {
    add("merchants.public.directory.read");
  }
  if (!hasUnsupportedQualifier && /\b(products|product catalog|catalog|available items)\b|المنتجات|المنتج|الكتالوج|السلع المتاحة/.test(text)) {
    add("catalog.public.read");
  }

  return { candidates: candidates.slice(0, 8) };
}
