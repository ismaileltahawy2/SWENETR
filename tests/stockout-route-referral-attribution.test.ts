import { describe, expect, test } from "bun:test";
import { deriveHorizontalRouteReferrers } from "../src/lib/commerce/stockout-route-referral-attribution";

const hop = (overrides: Record<string, unknown> = {}) => ({
  hopIndex: 1,
  originalProductId: "product-a",
  originalMerchantId: "merchant-a",
  receivingProductId: "product-b",
  receivingMerchantId: "merchant-b",
  canonicalProductId: "canonical-1",
  manufacturingYear: "2024",
  routeStatus: "restock_notified" as const,
  ...overrides,
});

describe("horizontal stockout route attribution", () => {
  test("includes each prior merchant once and excludes the final executing merchant", () => {
    const result = deriveHorizontalRouteReferrers([
      hop(),
      hop({
        hopIndex: 2,
        originalProductId: "product-b",
        originalMerchantId: "merchant-b",
        receivingProductId: "product-c",
        receivingMerchantId: "merchant-c",
        routeStatus: "listing_hidden",
      }),
    ]);
    expect(result).toEqual([
      { merchantId: "merchant-a", hopIndex: 1, role: "horizontal_route_referrer" },
      { merchantId: "merchant-b", hopIndex: 2, role: "horizontal_route_referrer" },
    ]);
    expect(result.some((item) => item.merchantId === "merchant-c")).toBe(false);
  });

  test("single edge attributes only the origin merchant", () => {
    expect(deriveHorizontalRouteReferrers([hop()]).map((item) => item.merchantId)).toEqual(["merchant-a"]);
  });

  test("rejects empty or whitespace-padded identity and manufacturing fields", () => {
    for (const field of [
      "originalProductId",
      "originalMerchantId",
      "receivingProductId",
      "receivingMerchantId",
      "canonicalProductId",
      "manufacturingYear",
    ]) {
      expect(() => deriveHorizontalRouteReferrers([
        hop({ [field]: " " + String(hop()[field as keyof ReturnType<typeof hop>]) }),
      ])).toThrow(/incomplete, unordered/);
      expect(() => deriveHorizontalRouteReferrers([
        hop({ [field]: "" }),
      ])).toThrow(/incomplete, unordered/);
    }
  });

  test("rejects disconnected handoffs and canonical/year drift", () => {
    expect(() => deriveHorizontalRouteReferrers([
      hop(),
      hop({ hopIndex: 2, originalProductId: "other-product", originalMerchantId: "merchant-b", receivingProductId: "product-c", receivingMerchantId: "merchant-c" }),
    ])).toThrow(/exact canonical product handoff/);
    expect(() => deriveHorizontalRouteReferrers([
      hop(),
      hop({ hopIndex: 2, originalProductId: "product-b", originalMerchantId: "merchant-b", receivingProductId: "product-c", receivingMerchantId: "merchant-c", manufacturingYear: "2025" }),
    ])).toThrow(/exact canonical product handoff/);
  });

  test("rejects duplicate, cyclic, skipped, and overlong paths", () => {
    expect(() => deriveHorizontalRouteReferrers([hop(), hop({ hopIndex: 1 })])).toThrow();
    expect(() => deriveHorizontalRouteReferrers([hop(), hop({ hopIndex: 2, originalProductId: "product-b", originalMerchantId: "merchant-b", receivingProductId: "product-a", receivingMerchantId: "merchant-c" })])).toThrow(/cycle/);
    expect(() => deriveHorizontalRouteReferrers([hop({ hopIndex: 2 })])).toThrow(/unordered/);
    const maximumJourney = deriveHorizontalRouteReferrers(Array.from({ length: 4 }, (_, index) => hop({
      hopIndex: index + 1,
      originalProductId: "p" + index,
      originalMerchantId: "m" + index,
      receivingProductId: "p" + (index + 1),
      receivingMerchantId: "m" + (index + 1),
    })));
    expect(maximumJourney.map((item) => item.merchantId)).toEqual(["m0", "m1", "m2", "m3"]);
    expect(maximumJourney.some((item) => item.merchantId === "m4")).toBe(false);
    expect(() => deriveHorizontalRouteReferrers(Array.from({ length: 5 }, (_, index) => hop({
      hopIndex: index + 1,
      originalProductId: "p" + index,
      originalMerchantId: "m" + index,
      receivingProductId: "p" + (index + 1),
      receivingMerchantId: "m" + (index + 1),
    })))).toThrow(RangeError);
  });
});
