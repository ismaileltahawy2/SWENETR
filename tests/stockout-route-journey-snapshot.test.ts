import { expect, test } from "bun:test";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";

const firstHop = {
  hopIndex: 1,
  routeId: "route-a",
  originalProductId: "product-a",
  originalMerchantId: "merchant-a",
  receivingProductId: "product-b",
  receivingMerchantId: "merchant-b",
  canonicalProductId: "canonical-1",
  manufacturingYear: "2025",
  routeStatus: "restock_notified" as const,
};

test("serializes one-hop and multi-hop journeys in the same canonical property order", () => {
  expect(buildStockoutRouteJourneySnapshot("stockout-route-resolution-v1", [firstHop]))
    .toBe(JSON.stringify({
      policyVersion: "stockout-route-resolution-v1",
      hops: [firstHop],
    }));
  const secondHop = {
    ...firstHop,
    hopIndex: 2,
    routeId: "route-b",
    originalProductId: "product-b",
    originalMerchantId: "merchant-b",
    receivingProductId: "product-c",
    receivingMerchantId: "merchant-c",
    routeStatus: "listing_hidden" as const,
  };
  expect(JSON.parse(buildStockoutRouteJourneySnapshot("policy-v2", [firstHop, secondHop])))
    .toEqual({ policyVersion: "policy-v2", hops: [firstHop, secondHop] });
});

test("rejects empty policy versions and invalid journey lengths", () => {
  expect(() => buildStockoutRouteJourneySnapshot(" ", [firstHop])).toThrow();
  expect(() => buildStockoutRouteJourneySnapshot("policy", [])).toThrow();
  const secondHop = { ...firstHop, hopIndex: 2, routeId: "route-b", originalProductId: "product-b", originalMerchantId: "merchant-b", receivingProductId: "product-c", receivingMerchantId: "merchant-c" };
  const thirdHop = { ...secondHop, hopIndex: 3, routeId: "route-c", originalProductId: "product-c", originalMerchantId: "merchant-c", receivingProductId: "product-d", receivingMerchantId: "merchant-d" };
  const fourthHop = { ...thirdHop, hopIndex: 4, routeId: "route-d", originalProductId: "product-d", originalMerchantId: "merchant-d", receivingProductId: "product-e", receivingMerchantId: "merchant-e" };
  expect(() => buildStockoutRouteJourneySnapshot("policy", [firstHop, secondHop, thirdHop, fourthHop, { ...fourthHop, hopIndex: 5 }])).toThrow(/one to four hops/);
  expect(JSON.parse(buildStockoutRouteJourneySnapshot("policy", [firstHop, secondHop, thirdHop, fourthHop])).hops).toHaveLength(4);
});
