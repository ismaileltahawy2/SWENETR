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
  priceMinor: number;
  currency: string;
};

function normalize(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

/**
 * Exact eligibility includes verified product identity/specification, production
 * year, and the listed price/currency. Missing values intentionally fail closed.
 */
export function hasExactProductAndPriceMatch(
  candidate: ExactProductMatch,
  source: ExactProductMatch,
): boolean {
  const candidateYear = normalize(candidate.manufacturingYear);
  const sourceYear = normalize(source.manufacturingYear);
  const candidateCurrency = candidate.currency.trim().toUpperCase();
  const sourceCurrency = source.currency.trim().toUpperCase();

  return Boolean(
    candidate.canonicalProductKey.trim() &&
    source.canonicalProductKey.trim() &&
    normalize(candidate.canonicalProductKey) === normalize(source.canonicalProductKey) &&
    candidateYear &&
    sourceYear &&
    candidateYear === sourceYear &&
    Number.isSafeInteger(candidate.priceMinor) &&
    Number.isSafeInteger(source.priceMinor) &&
    candidate.priceMinor >= 0 &&
    source.priceMinor >= 0 &&
    candidate.priceMinor === source.priceMinor &&
    candidateCurrency &&
    sourceCurrency &&
    candidateCurrency === sourceCurrency &&
    /^[A-Z]{3}$/.test(candidateCurrency) &&
    /^[A-Z]{3}$/.test(sourceCurrency)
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
  exactProductAndPriceMatch: boolean;
  merchantIsOriginalSeller: boolean;
}): boolean {
  return input.productIdentityVerified &&
    input.exactProductAndPriceMatch &&
    !input.merchantIsOriginalSeller &&
    Number.isSafeInteger(input.confirmedFulfilledSalesForExactProduct) &&
    input.confirmedFulfilledSalesForExactProduct >= REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION;
}

/** Origin merchant must not be able to cancel or reroute a system-created referral. */
export function canOriginMerchantMutateStockoutReferral(): false {
  return false;
}
