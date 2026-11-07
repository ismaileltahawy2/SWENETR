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
  /** Whether an immutable, still-open stockout episode exists for this merchant/product. */
  stockoutEpisodeActive: boolean;
  /**
   * Qualifying horizontal referral entitlements already committed in the current
   * stockout episode. It resets only when an explicit, verified merchant restock
   * closes that episode; cancellation restoration does not reset it.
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
  | "stockout_episode_missing"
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
  if (typeof input.stockoutEpisodeActive !== "boolean") {
    return { eligible: false, reason: "stockout_episode_missing" };
  }
  if (
    input.confirmedFulfilledSalesForExactProduct
    < REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL
  ) {
    return { eligible: false, reason: "insufficient_sales" };
  }

  if (!input.stockoutEpisodeActive) {
    if (input.stock > 0 && input.postStockoutEntitlementsInCurrentEpisode === 0) {
      return { eligible: true, reason: "eligible_in_stock" };
    }
    return { eligible: false, reason: "stockout_episode_missing" };
  }

  // Exhaustion remains in force until explicit restock closes this episode,
  // even if a cancelled order temporarily restores reserved stock.
  if (
    input.postStockoutEntitlementsInCurrentEpisode
    >= MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS
  ) {
    return { eligible: false, reason: "post_stockout_allowance_exhausted" };
  }

  if (input.stock > 0) {
    return { eligible: true, reason: "eligible_in_stock" };
  }

  return { eligible: true, reason: "eligible_within_post_stockout_allowance" };
}
