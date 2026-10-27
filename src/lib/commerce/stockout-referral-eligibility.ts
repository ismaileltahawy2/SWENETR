/** 
 * Eligibility and guard rules for stock-out transaction referrals and Association rewards.
 *
 * These pure guards are the testable policy foundation. They do not themselves
 * create referral events, mutate inventory, hide products, or issue rewards.
 */
export const MAX_STOCKOUT_REFERRALS_PER_PRODUCT = 3;
export const REQUIRED_CONFIRMED_SALES_FOR_REFERRAL = 3;
export const REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION = 3;

export type ExactProductMatch = {
  canonicalProductKey: string;
  manufacturingYear: string;
};

function normalize(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

/**
 * Exact product identity is based on the canonical product/specification key and
 * manufacturing year. Merchant-listed price and sale currency are deliberately
 * excluded: they are transaction facts, not product identity.
 */
export function hasExactProductMatch(
  candidate: ExactProductMatch,
  source: ExactProductMatch,
): boolean {
  const candidateYear = normalize(candidate.manufacturingYear);
  const sourceYear = normalize(source.manufacturingYear);

  return Boolean(
    candidate.canonicalProductKey.trim() &&
    source.canonicalProductKey.trim() &&
    normalize(candidate.canonicalProductKey) === normalize(source.canonicalProductKey) &&
    candidateYear &&
    sourceYear &&
    candidateYear === sourceYear
  );
}

export function isEligibleForStockoutReferral(input: {
  stock: number;
  confirmedFulfilledSalesForExactProduct: number;
  referralCountForProduct: number;
  productIdentityVerified: boolean;
}): boolean {
  return input.stock === 0 &&
    input.productIdentityVerified &&
    Number.isSafeInteger(input.confirmedFulfilledSalesForExactProduct) &&
    input.confirmedFulfilledSalesForExactProduct >= REQUIRED_CONFIRMED_SALES_FOR_REFERRAL &&
    Number.isSafeInteger(input.referralCountForProduct) &&
    input.referralCountForProduct >= 0 &&
    input.referralCountForProduct < MAX_STOCKOUT_REFERRALS_PER_PRODUCT;
}

export function shouldHideProductAfterReferralLimit(referralCountForProduct: number): boolean {
  return Number.isSafeInteger(referralCountForProduct) &&
    referralCountForProduct >= MAX_STOCKOUT_REFERRALS_PER_PRODUCT;
}

export function isEligibleForAssociation(input: {
  confirmedFulfilledSalesForExactProduct: number;
  productIdentityVerified: boolean;
  exactProductMatch: boolean;
  merchantIsOriginalSeller: boolean;
}): boolean {
  return input.productIdentityVerified &&
    input.exactProductMatch &&
    !input.merchantIsOriginalSeller &&
    Number.isSafeInteger(input.confirmedFulfilledSalesForExactProduct) &&
    input.confirmedFulfilledSalesForExactProduct >= REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION;
}

/** Origin merchant must not be able to cancel or reroute a system-created referral. */
export function canOriginMerchantMutateStockoutReferral(): false {
  return false;
}
