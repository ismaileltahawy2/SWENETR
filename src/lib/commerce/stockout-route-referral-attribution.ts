/**
 * Derive horizontal stockout-referral participants from an immutable, ordered
 * journey-hop snapshot. This is attribution only: callers must load these rows
 * from a persisted, validated journey and must separately verify reward holds.
 *
 * The executing merchant is the final receiving merchant and is intentionally
 * excluded. Each hop's origin merchant is a prior referrer, counted once.
 */
export type StockoutJourneyHopAttributionInput = {
  hopIndex: number;
  originalProductId: string;
  originalMerchantId: string;
  receivingProductId: string;
  receivingMerchantId: string;
  canonicalProductId: string;
  manufacturingYear: string;
  routeStatus: "restock_notified" | "listing_hidden";
};

export type HorizontalRouteReferrer = {
  merchantId: string;
  hopIndex: number;
  role: "horizontal_route_referrer";
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

export function deriveHorizontalRouteReferrers(
  orderedHops: readonly StockoutJourneyHopAttributionInput[],
): HorizontalRouteReferrer[] {
  if (!Array.isArray(orderedHops) || orderedHops.length === 0 || orderedHops.length > 4) {
    throw new RangeError("journey must contain between one and four persisted hops");
  }

  const products = new Set<string>();
  const merchants = new Set<string>();
  const referrers: HorizontalRouteReferrer[] = [];
  let prior: StockoutJourneyHopAttributionInput | undefined;

  for (let index = 0; index < orderedHops.length; index += 1) {
    const hop = orderedHops[index];
    if (
      !Number.isSafeInteger(hop.hopIndex)
      || hop.hopIndex !== index + 1
      || !clean(hop.originalProductId)
      || !clean(hop.originalMerchantId)
      || !clean(hop.receivingProductId)
      || !clean(hop.receivingMerchantId)
      || !clean(hop.canonicalProductId)
      || !clean(hop.manufacturingYear)
      || !["restock_notified", "listing_hidden"].includes(hop.routeStatus)
    ) {
      throw new TypeError("journey hop is incomplete, unordered, or has an unsupported route state");
    }
    if (prior && (
      prior.receivingProductId !== hop.originalProductId
      || prior.receivingMerchantId !== hop.originalMerchantId
      || prior.canonicalProductId !== hop.canonicalProductId
      || prior.manufacturingYear !== hop.manufacturingYear
    )) {
      throw new TypeError("journey hops do not form an exact canonical product handoff");
    }
    const repeatedOriginProduct = prior
      ? hop.originalProductId !== prior.receivingProductId && products.has(hop.originalProductId)
      : products.has(hop.originalProductId);
    const repeatedOriginMerchant = prior
      ? hop.originalMerchantId !== prior.receivingMerchantId && merchants.has(hop.originalMerchantId)
      : merchants.has(hop.originalMerchantId);
    if (
      hop.originalProductId === hop.receivingProductId
      || hop.originalMerchantId === hop.receivingMerchantId
      || repeatedOriginProduct
      || repeatedOriginMerchant
      || products.has(hop.receivingProductId)
      || merchants.has(hop.receivingMerchantId)
    ) {
      throw new TypeError("journey contains a product or merchant cycle");
    }

    if (!prior) {
      products.add(hop.originalProductId);
      merchants.add(hop.originalMerchantId);
    }
    products.add(hop.receivingProductId);
    merchants.add(hop.receivingMerchantId);
    referrers.push({
      merchantId: hop.originalMerchantId,
      hopIndex: hop.hopIndex,
      role: "horizontal_route_referrer",
    });
    prior = hop;
  }

  // The last hop's receivingMerchantId is the executing merchant. It is never
  // emitted as a referrer; only origin merchants of prior hops are eligible.
  return referrers;
}
