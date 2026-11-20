import { distributeAssociationPool } from "./commission-allocation";

export type AssociationFulfillmentCandidate = {
  merchant_id: string;
  product_id: string;
};

export type AssociationFulfillmentPlan = {
  distribution: ReturnType<typeof distributeAssociationPool>;
  matchedProductByMerchant: Map<string, string>;
};

/**
 * Compose the association-pool distribution with the exact product row
 * selected for each already-qualified candidate merchant.
 *
 * Candidate discovery and eligibility remain owned by the fulfillment
 * coordinator's canonical-product query. This helper is deterministic and
 * performs no persistence or eligibility inference.
 */
export function buildAssociationFulfillmentPlan(
  poolMinor: number,
  sellerMerchantId: string,
  candidates: readonly AssociationFulfillmentCandidate[],
): AssociationFulfillmentPlan {
  const distribution = distributeAssociationPool(
    poolMinor,
    sellerMerchantId,
    candidates.map((row) => row.merchant_id),
  );
  const matchedProductByMerchant = new Map(
    candidates.map((row) => [row.merchant_id, row.product_id] as const),
  );
  return { distribution, matchedProductByMerchant };
}
