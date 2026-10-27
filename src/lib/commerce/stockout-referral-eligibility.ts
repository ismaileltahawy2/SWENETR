/** * Eligibility and guard rules for stock-out transaction referrals and Association rewards. * * These pure guards are the testable policy foundation. They do not themselves * create referral events, mutate inventory, hide products, or issue rewards. * * Product matching uses the specification fields actually recorded for the * product. No single field (for example, manufacturing year or color) is * mandatory for every product category. */
export const MAX_STOCKOUT_REFERRALS_PER_PRODUCT = 3;
export const REQUIRED_CONFIRMED_SALES_FOR_REFERRAL = 3;
export const REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION = 3;

/** * Only scalar values are accepted in this comparison layer. Missing, null, or * blank values cannot establish a match. */
export type ProductSpecificationValue = string | number | boolean | null | undefined;

export type ExactProductMatch = {
  /** Trusted canonical identity key, not a caller-provided verified flag. */
  canonicalProductKey: string;
  /** Only the specification fields actually recorded for this product. */
  specifications: Readonly<Record<string, ProductSpecificationValue>>;
};

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-US");
}

function normalizeSpecificationValue( value: ProductSpecificationValue, ): string | null {
  if (value === null || value === undefined) return null;

  if (typeof value === "string") {
    const normalized = normalize(value);
    return normalized.length > 0 ? normalized : null;
  }

  // Boolean and numeric values are explicit values, not missing fields.
  return String(value);
}

function getNormalizedSpecifications( specifications: Readonly<Record<string, ProductSpecificationValue>>, ): Map<string, string> | null {
  const entries = Object.entries(specifications);

  // An empty specification set is not sufficient to prove an exact match.
  if (entries.length === 0) return null;

  const normalized = new Map<string, string>();

  for (const [rawKey, rawValue] of entries) {
    const key = normalize(rawKey);
    const value = normalizeSpecificationValue(rawValue);

    // Missing/blank keys or values fail closed.
    if (!key || value === null || normalized.has(key)) return null;

    normalized.set(key, value);
  }

  return normalized;
}

/** * Product identity matches only when: * - both records have the same non-empty canonical identity key; * - both contain the same non-empty set of specification fields; and * - every corresponding normalized value is equal. * * Manufacturing year, color, model, and other fields are not globally * required. They are compared when they are part of the recorded field set. * Merchant-listed price and sale currency are deliberately excluded because * they are transaction facts, not product identity. * * This function does not verify identity provenance. Callers must separately * enforce trusted server-side identity verification before granting eligibility. */
export function hasExactProductMatch( candidate: ExactProductMatch, source: ExactProductMatch, ): boolean {
  const candidateKey = normalize(candidate.canonicalProductKey);
  const sourceKey = normalize(source.canonicalProductKey);

  if (!candidateKey || !sourceKey || candidateKey !== sourceKey) {
    return false;
  }

  const candidateSpecifications = getNormalizedSpecifications(candidate.specifications);
  const sourceSpecifications = getNormalizedSpecifications(source.specifications);

  if (
    candidateSpecifications === null ||
    sourceSpecifications === null ||
    candidateSpecifications.size !== sourceSpecifications.size
  ) {
    return false;
  }

  for (const [key, candidateValue] of candidateSpecifications) {
    if (sourceSpecifications.get(key) !== candidateValue) {
      return false;
    }
  }

  return true;
}

export function isEligibleForStockoutReferral(input: { stock: number; confirmedFulfilledSalesForExactProduct: number; referralCountForProduct: number; productIdentityVerified: boolean; }): boolean {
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

export function isEligibleForAssociation(input: { confirmedFulfilledSalesForExactProduct: number; productIdentityVerified: boolean; exactProductMatch: boolean; merchantIsOriginalSeller: boolean; }): boolean {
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