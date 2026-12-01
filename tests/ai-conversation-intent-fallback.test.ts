import { describe, expect, test } from "bun:test";
import { proposeAiIntentFromMessage } from "../src/lib/ai/conversation-intent-fallback";

describe("deterministic conversation intent fallback", () => {
  test("maps common Arabic and English public catalog requests", () => {
    expect(proposeAiIntentFromMessage("Show available products", "customer").candidates)
      .toEqual([{ capabilityId: "catalog.public.read", confidence: 0.92 }]);
    expect(proposeAiIntentFromMessage("اعرض المنتجات المتاحة", "customer").candidates)
      .toEqual([{ capabilityId: "catalog.public.read", confidence: 0.92 }]);
  });

  test("maps public merchant directory and platform statistics", () => {
    expect(proposeAiIntentFromMessage("Show the merchant directory", "customer").candidates[0]?.capabilityId)
      .toBe("merchants.public.directory.read");
    expect(proposeAiIntentFromMessage("اعرض إحصائيات المنصة", "supplier").candidates[0]?.capabilityId)
      .toBe("platform.public.stats.read");
  });

  test("selects customer and merchant order history only for the matching role", () => {
    expect(proposeAiIntentFromMessage("اعرض طلباتي", "customer").candidates[0]?.capabilityId)
      .toBe("orders.customer.read-own");
    expect(proposeAiIntentFromMessage("Show my orders", "merchant").candidates[0]?.capabilityId)
      .toBe("orders.merchant.read-own");
    expect(proposeAiIntentFromMessage("Show my orders", "supplier").candidates)
      .toEqual([]);
  });

  test("requires order IDs for timeline intent and never invents one", () => {
    expect(proposeAiIntentFromMessage("أين وصل طلبي؟", "customer").candidates)
      .toEqual([{ capabilityId: "orders.customer.timeline.read-own", confidence: 0.92 }]);
    expect(proposeAiIntentFromMessage("Track order #ORD-123", "customer").candidates)
      .toEqual([{
        capabilityId: "orders.customer.timeline.read-own",
        confidence: 0.92,
        resourceId: "ORD-123",
      }]);
    expect(proposeAiIntentFromMessage("تتبع الطلب رقم 12345", "customer").candidates)
      .toEqual([{
        capabilityId: "orders.customer.timeline.read-own",
        confidence: 0.92,
        resourceId: "12345",
      }]);
  });

  test("normalizes Arabic-Indic digits in explicitly labeled order IDs", () => {
    expect(proposeAiIntentFromMessage("تتبع الطلب رقم ١٢٣٤٥", "customer").candidates)
      .toEqual([{
        capabilityId: "orders.customer.timeline.read-own",
        confidence: 0.92,
        resourceId: "12345",
      }]);
    expect(proposeAiIntentFromMessage("تتبع الطلب رقم ۱۲۳۴۵", "customer").candidates)
      .toEqual([{
        capabilityId: "orders.customer.timeline.read-own",
        confidence: 0.92,
        resourceId: "12345",
      }]);
  });

  test("does not mistake ordinary status wording for an order identifier", () => {
    expect(proposeAiIntentFromMessage("Track order status", "customer").candidates)
      .toEqual([{ capabilityId: "orders.customer.timeline.read-own", confidence: 0.92 }]);
  });

  test("maps merchant inventory only for merchant role", () => {
    expect(proposeAiIntentFromMessage("اعرض مخزوني", "merchant").candidates[0]?.capabilityId)
      .toBe("inventory.merchant.read-own");
    expect(proposeAiIntentFromMessage("show my stock", "customer").candidates)
      .toEqual([]);
  });

  test("does not claim to support filters the read adapters do not implement", () => {
    expect(proposeAiIntentFromMessage("Show products under $50", "customer").candidates)
      .toEqual([]);
    expect(proposeAiIntentFromMessage("أقرب التجار لي", "customer").candidates)
      .toEqual([]);
    expect(proposeAiIntentFromMessage("Show my low stock items", "merchant").candidates)
      .toEqual([]);
  });

  test("returns no candidates for unsupported requests instead of guessing", () => {
    expect(proposeAiIntentFromMessage("غيّر نسبة العمولة", "merchant").candidates)
      .toEqual([]);
  });
  test("normalizes Arabic diacritics and alef variants before matching", () => {
    expect(proposeAiIntentFromMessage("إِحْصَائِيَّاتُ الْمَنْصَّة", "customer").candidates)
      .toEqual([{ capabilityId: "platform.public.stats.read", confidence: 0.92 }]);
  });

  test("does not convert explicitly negated display requests into read intents", () => {
    expect(proposeAiIntentFromMessage("Don't show products", "customer").candidates)
      .toEqual([]);
    expect(proposeAiIntentFromMessage("لا تعرض المنتجات", "customer").candidates)
      .toEqual([]);
    expect(proposeAiIntentFromMessage("متعرضش المنتجات", "customer").candidates)
      .toEqual([]);
    expect(proposeAiIntentFromMessage("لا أريد عرض المنتجات", "customer").candidates)
      .toEqual([]);
    expect(proposeAiIntentFromMessage("مش محتاج أشوف المنتجات", "customer").candidates)
      .toEqual([]);
  });

});
