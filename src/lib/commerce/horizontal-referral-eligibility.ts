/**
 * Eligibility policy for ordinary horizontal transaction-referral rewards.
 *
 * This is separate from stockout route-attempt eligibility, Association eligibility,
 * and vertical registration referrals. It does not load evidence or persist counters.
 */

export const REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL = 3;
export const MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS = 3;

export type HorizontalReferralEligibilityInput = {
  /** Current authoritative stock for the merchant's exact canonical product listing. */
  stock: number;
  /** Persisted fulfilled sales by this merchant across the exact canonical product. */
  confirmedFulfilledSalesForExactProduct: number;
  /**
   * Qualifying horizontal referral entitlements already committed in the current
   * stockout episode. The caller must reset this to zero only after verified restock.
   */
  postStockoutEntitlementsInCurrentEpisode: number;
  productIdentityVerified: boolean;
  exactCanonicalProductMatch: boolean;
};

export type HorizontalReferralEligibilityReason =
  | "eligible_in_stock"
  | "eligible_within_post_stockout_allowance"
  | "insufficient_sales"
  | "product_identity_unverified"
  | "product_identity_mismatch"
  | "stock_invalid"
  | "entitlement_count_invalid"
  | "post_stockout_allowance_exhausted";

/**
 * Evaluate whether a prior merchant in the verified horizontal route can receive
 * this order's horizontal referral reward. The executing merchant exclusion and
 * persisted route membership must be enforced by the caller independently.
 */
export function evaluateHorizontalReferralEligibility(
  input: HorizontalReferralEligibilityInput,
): { eligible: boolean; reason: HorizontalReferralEligibilityReason } {
  if (input.productIdentityVerified !== true) {
    return { eligible: false, reason: "product_identity_unverified" };
  }
  if (input.exactCanonicalProductMatch !== true) {
    return { eligible: false, reason: "product_identity_mismatch" };
  }
  if (
    !Number.isSafeInteger(input.stock)
    || input.stock < 0
  ) {
    return { eligible: false, reason: "stock_invalid" };
  }
  if (
    !Number.isSafeInteger(input.confirmedFulfilledSalesForExactProduct)
    || input.confirmedFulfilledSalesForExactProduct < 0
  ) {
    return { eligible: false, reason: "insufficient_sales" };
  }
  if (
    !Number.isSafeInteger(input.postStockoutEntitlementsInCurrentEpisode)
    || input.postStockoutEntitlementsInCurrentEpisode < 0
  ) {
    return { eligible: false, reason: "entitlement_count_invalid" };
  }
  if (
    input.confirmedFulfilledSalesForExactProduct
    < REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL
  ) {
    return { eligible: false, reason: "insufficient_sales" };
  }

  if (input.stock > 0) {
    return { eligible: true, reason: "eligible_in_stock" };
  }

  if (
    input.postStockoutEntitlementsInCurrentEpisode
    < MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS
  ) {
    return { eligible: true, reason: "eligible_within_post_stockout_allowance" };
  }

  return { eligible: false, reason: "post_stockout_allowance_exhausted" };
}
