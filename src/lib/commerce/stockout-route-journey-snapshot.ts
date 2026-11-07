export type StockoutRouteJourneySnapshotHop = {
  hopIndex: number;
  routeId: string;
  originalProductId: string;
  originalMerchantId: string;
  receivingProductId: string;
  receivingMerchantId: string;
  canonicalProductId: string;
  manufacturingYear: string;
  routeStatus: "restock_notified" | "listing_hidden";
};

/** Canonical serialization shared by journey creation and evidence verification. */
export function buildStockoutRouteJourneySnapshot(
  policyVersion: string,
  hops: readonly StockoutRouteJourneySnapshotHop[],
): string {
  if (!policyVersion.trim() || hops.length < 1 || hops.length > 3) {
    throw new TypeError("A journey snapshot requires a policy version and one to three hops");
  }
  return JSON.stringify({
    policyVersion,
    hops: hops.map((hop) => ({
      hopIndex: hop.hopIndex,
      routeId: hop.routeId,
      originalProductId: hop.originalProductId,
      originalMerchantId: hop.originalMerchantId,
      receivingProductId: hop.receivingProductId,
      receivingMerchantId: hop.receivingMerchantId,
      canonicalProductId: hop.canonicalProductId,
      manufacturingYear: hop.manufacturingYear,
      routeStatus: hop.routeStatus,
    })),
  });
}
