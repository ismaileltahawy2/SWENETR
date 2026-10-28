/**

* Eligibility and guard rules for stock-out transaction referrals and
* Association rewards.
* 
* These pure guards do not create referral events, mutate inventory,
* hide products, or issue rewards.
* 
* Product matching uses the specification fields recorded for the product.
* Missing or invalid specifications fail closed.
  */

export const MAX_STOCKOUT_REFERRALS_PER_PRODUCT = 3;
export const REQUIRED_CONFIRMED_SALES_FOR_REFERRAL = 3;
export const REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION = 3;

/**

* Only scalar values are accepted in this comparison layer.
* Missing, null, or blank values cannot establish an exact match.
  */
  export type ProductSpecificationValue =
  | string
  | number
  | boolean
  | null
  | undefined;

export type ExactProductMatch = {
/** Trusted canonical identity key, not a caller-provided verified flag. */
canonicalProductKey: string;

/** Only specification fields actually recorded for this product. */
specifications?:
| Readonly<Record<string, ProductSpecificationValue>>
| null;
};

function normalize(value: string): string {
return value
.normalize("NFKC")
.trim()
.replace(/\s+/g, " ")
.toLocaleLowerCase("en-US");
}

function normalizeSpecificationValue(
value: ProductSpecificationValue,
): string | null {
if (value === null || value === undefined) {
return null;
}

if (typeof value === "string") {
const normalized = normalize(value);
return normalized.length > 0 ? normalized : null;
}

if (typeof value === "number") {
return Number.isFinite(value) ? String(value) : null;
}

if (typeof value === "boolean") {
return String(value);
}

// Runtime callers may bypass the TypeScript type with JSON or type casts.
// Reject objects, arrays, and other non-scalars instead of coercing them
// to misleading identity values such as "[object Object]".
return null;
}

function getNormalizedSpecifications(
specifications:
| Readonly<Record<string, ProductSpecificationValue>>
| null
| undefined,
): Map<string, string> | null {
if (
specifications === null ||
specifications === undefined ||
typeof specifications !== "object" ||
Array.isArray(specifications)
) {
return null;
}

const entries = Object.entries(specifications);

if (entries.length === 0) {
return null;
}

const normalized = new Map<string, string>();

for (const [rawKey, rawValue] of entries) {
const key = normalize(rawKey);
const value = normalizeSpecificationValue(rawValue);

if (!key || value === null || normalized.has(key)) {
  return null;
}

normalized.set(key, value);

}

return normalized;
}

/**

* Exact matching requires the same non-empty canonical identity key and
* the same complete set of non-empty normalized specification values.
* 
* Manufacturing year, color, model, and other recorded identity fields
* must be included in specifications.
* 
* Merchant-listed price and sale currency are excluded because they are
* transaction facts, not product identity.
* 
* This function does not establish identity provenance. Callers must
* separately enforce trusted server-side identity verification.
  */
  export function hasExactProductMatch(
  candidate: ExactProductMatch,
  source: ExactProductMatch,
  ): boolean {
  if (
  candidate === null ||
  candidate === undefined ||
  source === null ||
  source === undefined ||
  typeof candidate !== "object" ||
  typeof source !== "object"
  ) {
  return false;
  }

const candidateKey =
typeof candidate.canonicalProductKey === "string"
? normalize(candidate.canonicalProductKey)
: "";

const sourceKey =
typeof source.canonicalProductKey === "string"
? normalize(source.canonicalProductKey)
: "";

if (!candidateKey || !sourceKey || candidateKey !== sourceKey) {
return false;
}

const candidateSpecifications = getNormalizedSpecifications(
candidate.specifications,
);
const sourceSpecifications = getNormalizedSpecifications(
source.specifications,
);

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

export function isEligibleForStockoutReferral(input: {
stock: number;
confirmedFulfilledSalesForExactProduct: number;
referralCountForProduct: number;
productIdentityVerified: boolean;
}): boolean {
return (
input.stock === 0 &&
input.productIdentityVerified === true &&
Number.isSafeInteger(input.confirmedFulfilledSalesForExactProduct) &&
input.confirmedFulfilledSalesForExactProduct >=
REQUIRED_CONFIRMED_SALES_FOR_REFERRAL &&
Number.isSafeInteger(input.referralCountForProduct) &&
input.referralCountForProduct >= 0 &&
input.referralCountForProduct < MAX_STOCKOUT_REFERRALS_PER_PRODUCT
);
}

export function shouldHideProductAfterReferralLimit(
referralCountForProduct: number,
): boolean {
return (
Number.isSafeInteger(referralCountForProduct) &&
referralCountForProduct >= MAX_STOCKOUT_REFERRALS_PER_PRODUCT
);
}

export function isEligibleForAssociation(input: {
confirmedFulfilledSalesForExactProduct: number;
productIdentityVerified: boolean;
exactProductMatch: boolean;
merchantIsOriginalSeller: boolean;
}): boolean {
return (
input.productIdentityVerified === true &&
input.exactProductMatch === true &&
input.merchantIsOriginalSeller === false &&
Number.isSafeInteger(input.confirmedFulfilledSalesForExactProduct) &&
input.confirmedFulfilledSalesForExactProduct >=
REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION
);
}

/**

* The origin merchant must not cancel or reroute a system-created referral.
  */
  export function canOriginMerchantMutateStockoutReferral(): false {
  return false;
  }