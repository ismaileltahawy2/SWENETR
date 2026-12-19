/**
 * Exact equal 1.25% / 1.25% commission payer split in TAHAWY precision.
 *
 * One currency minor unit equals 100,000,000 TAHAWY. The ordinary-sale
 * commission is 2.5% of gross minor units, so each payer's exact 1.25% share
 * is grossMinor * 1,250,000 TAHAWY. Never round the full commission to a
 * currency minor unit before splitting it between payers.
 *
 * This module is the exact TAHAWY precision primitive used by the current
 * order-activation snapshot path. Migration 0305 validates the persisted
 * snapshot fields and canonical JSON/hash; historical payer snapshots remain
 * immutable and must continue to validate under their original rule version.
 */
export const COMMISSION_PAYER_TAHAWY_PER_MINOR_UNIT_RATE = 1_250_000n;
export const COMMISSION_PAYER_TAHAWY_RULE_VERSION =
  "commission-payer-v3-equal-125bp-tahawy" as const;

export type CommissionPayerTahawySplit = {
  grossMinor: bigint;
  commissionTahawy: bigint;
  buyerCommissionTahawy: bigint;
  sellerCommissionTahawy: bigint;
  budgetSurplusRemainderTahawy: bigint;
  ruleVersion: typeof COMMISSION_PAYER_TAHAWY_RULE_VERSION;
};

/**
 * Split the exact 2.5% ordinary-sale commission equally in TAHAWY.
 *
 * For a valid 2.5% commission generated from integer gross minor units, the
 * total is always even in TAHAWY and the remainder is zero. The explicit
 * remainder field protects future callers using a non-canonical odd amount:
 * only a sub-minor-unit TAHAWY dust unit can be assigned to Budget Surplus;
 * no whole currency minor unit is diverted or charged to either payer.
 */
export function splitCommissionPayersTahawy(
  grossMinor: bigint,
): CommissionPayerTahawySplit {
  if (typeof grossMinor !== "bigint" || grossMinor < 0n) {
    throw new RangeError("grossMinor must be a non-negative bigint");
  }

  const buyerCommissionTahawy = grossMinor * COMMISSION_PAYER_TAHAWY_PER_MINOR_UNIT_RATE;
  const sellerCommissionTahawy = grossMinor * COMMISSION_PAYER_TAHAWY_PER_MINOR_UNIT_RATE;
  const commissionTahawy = buyerCommissionTahawy + sellerCommissionTahawy;
  const budgetSurplusRemainderTahawy =
    commissionTahawy - buyerCommissionTahawy - sellerCommissionTahawy;

  if (buyerCommissionTahawy !== sellerCommissionTahawy
    || buyerCommissionTahawy + sellerCommissionTahawy + budgetSurplusRemainderTahawy !== commissionTahawy
    || budgetSurplusRemainderTahawy < 0n
    || budgetSurplusRemainderTahawy >= 100_000_000n) {
    throw new Error("TAHAWY payer split conservation invariant failed");
  }

  return Object.freeze({
    grossMinor,
    commissionTahawy,
    buyerCommissionTahawy,
    sellerCommissionTahawy,
    budgetSurplusRemainderTahawy,
    ruleVersion: COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  });
}


export type CommissionPayerTahawyOrderLineSnapshot = {
  schemaVersion: 1;
  payerRuleVersion: typeof COMMISSION_PAYER_TAHAWY_RULE_VERSION;
  lineId: string;
  merchantId: string;
  unitPriceMinor: number;
  quantity: number;
  grossMinor: number;
  currency: string;
  currencyMinorUnitPrecision: number;
  currencyDefinitionVersionId: string;
  commissionTahawy: string;
  buyerCommissionTahawy: string;
  sellerCommissionTahawy: string;
  budgetSurplusRemainderTahawy: string;
};

export type CommissionPayerTahawyQuantityRevision = {
  original: CommissionPayerTahawyOrderLineSnapshot;
  remaining: CommissionPayerTahawyOrderLineSnapshot;
  cancelledQuantity: number;
  cancelledGrossMinor: number;
  cancelledCommissionTahawy: string;
  cancelledBuyerCommissionTahawy: string;
  cancelledSellerCommissionTahawy: string;
};

/**
 * Build the immutable, serializable exact-TAHAWY payer snapshot for one order line.
 * The current order-activation path persists this snapshot in dedicated order
 * columns, where migration 0305 guards the one-way activation and later immutability.
 * The integer-minor buyer/seller projection is a separate deterministic view.
 */
export function snapshotCommissionPayerTahawyOrderLine(input: {
  lineId: string;
  merchantId: string;
  unitPriceMinor: number;
  quantity: number;
  currency: string;
  currencyMinorUnitPrecision: number;
  currencyDefinitionVersionId: string;
}): CommissionPayerTahawyOrderLineSnapshot {
  if (typeof input.lineId !== "string" || input.lineId.length === 0
    || input.lineId.trim() !== input.lineId
    || typeof input.merchantId !== "string" || input.merchantId.length === 0
    || input.merchantId.trim() !== input.merchantId) {
    throw new TypeError("line and merchant identities must be non-empty canonical strings");
  }
  if (!Number.isSafeInteger(input.unitPriceMinor) || input.unitPriceMinor <= 0
    || !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 100) {
    throw new RangeError("unit price and quantity are outside the supported order-line range");
  }
  if (!/^[A-Z]{3}$/.test(input.currency)
    || !Number.isSafeInteger(input.currencyMinorUnitPrecision)
    || input.currencyMinorUnitPrecision < 0 || input.currencyMinorUnitPrecision > 4
    || typeof input.currencyDefinitionVersionId !== "string"
    || input.currencyDefinitionVersionId.length === 0
    || input.currencyDefinitionVersionId.trim() !== input.currencyDefinitionVersionId) {
    throw new TypeError("currency definition snapshot is incomplete or non-canonical");
  }

  const gross = BigInt(input.unitPriceMinor) * BigInt(input.quantity);
  if (gross > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("gross sale exceeds the safe integer range");
  }
  const split = splitCommissionPayersTahawy(gross);
  return Object.freeze({
    schemaVersion: 1,
    payerRuleVersion: COMMISSION_PAYER_TAHAWY_RULE_VERSION,
    lineId: input.lineId,
    merchantId: input.merchantId,
    unitPriceMinor: input.unitPriceMinor,
    quantity: input.quantity,
    grossMinor: Number(gross),
    currency: input.currency,
    currencyMinorUnitPrecision: input.currencyMinorUnitPrecision,
    currencyDefinitionVersionId: input.currencyDefinitionVersionId,
    commissionTahawy: split.commissionTahawy.toString(),
    buyerCommissionTahawy: split.buyerCommissionTahawy.toString(),
    sellerCommissionTahawy: split.sellerCommissionTahawy.toString(),
    budgetSurplusRemainderTahawy: split.budgetSurplusRemainderTahawy.toString(),
  });
}

/**
 * Derive a remaining line and cancellation deltas without rewriting the
 * original immutable snapshot. The TAHAWY amounts are recomputed from the
 * original unit price and quantities, then reconciled by exact subtraction.
 */
export function reviseCommissionPayerTahawyOrderLine(input: {
  original: CommissionPayerTahawyOrderLineSnapshot;
  remainingQuantity: number;
}): CommissionPayerTahawyQuantityRevision {
  const original = input.original;
  if (original.schemaVersion !== 1
    || original.payerRuleVersion !== COMMISSION_PAYER_TAHAWY_RULE_VERSION
    || !canonicalUnsigned(original.commissionTahawy)
    || !canonicalUnsigned(original.buyerCommissionTahawy)
    || !canonicalUnsigned(original.sellerCommissionTahawy)
    || !canonicalUnsigned(original.budgetSurplusRemainderTahawy)) {
    throw new TypeError("original TAHAWY payer snapshot is malformed or unsupported");
  }
  if (!Number.isSafeInteger(input.remainingQuantity)
    || input.remainingQuantity < 1 || input.remainingQuantity >= original.quantity) {
    throw new RangeError("remaining quantity must be positive and lower than the original quantity");
  }

  const expectedOriginal = snapshotCommissionPayerTahawyOrderLine({
    lineId: original.lineId,
    merchantId: original.merchantId,
    unitPriceMinor: original.unitPriceMinor,
    quantity: original.quantity,
    currency: original.currency,
    currencyMinorUnitPrecision: original.currencyMinorUnitPrecision,
    currencyDefinitionVersionId: original.currencyDefinitionVersionId,
  });
  const snapshotFields: (keyof CommissionPayerTahawyOrderLineSnapshot)[] = [
    "schemaVersion", "payerRuleVersion", "lineId", "merchantId",
    "unitPriceMinor", "quantity", "grossMinor", "currency",
    "currencyMinorUnitPrecision", "currencyDefinitionVersionId",
    "commissionTahawy", "buyerCommissionTahawy", "sellerCommissionTahawy",
    "budgetSurplusRemainderTahawy",
  ];
  const hasExactFields = Object.keys(original).length === snapshotFields.length
    && snapshotFields.every((field) => Object.hasOwn(original, field));
  const hasExactValues = snapshotFields.every((field) => original[field] === expectedOriginal[field]);
  if (!hasExactFields || !hasExactValues) {
    throw new TypeError("original TAHAWY payer snapshot failed deterministic reconstruction");
  }

  const remaining = snapshotCommissionPayerTahawyOrderLine({
    lineId: original.lineId,
    merchantId: original.merchantId,
    unitPriceMinor: original.unitPriceMinor,
    quantity: input.remainingQuantity,
    currency: original.currency,
    currencyMinorUnitPrecision: original.currencyMinorUnitPrecision,
    currencyDefinitionVersionId: original.currencyDefinitionVersionId,
  });
  const originalCommission = BigInt(original.commissionTahawy);
  const remainingCommission = BigInt(remaining.commissionTahawy);
  const originalBuyer = BigInt(original.buyerCommissionTahawy);
  const remainingBuyer = BigInt(remaining.buyerCommissionTahawy);
  const originalSeller = BigInt(original.sellerCommissionTahawy);
  const remainingSeller = BigInt(remaining.sellerCommissionTahawy);
  const cancelledCommission = originalCommission - remainingCommission;
  const cancelledBuyer = originalBuyer - remainingBuyer;
  const cancelledSeller = originalSeller - remainingSeller;
  const cancelledGross = original.grossMinor - remaining.grossMinor;

  if (cancelledCommission < 0n || cancelledBuyer < 0n || cancelledSeller < 0n
    || cancelledBuyer !== cancelledSeller
    || cancelledBuyer + cancelledSeller !== cancelledCommission
    || remainingCommission + cancelledCommission !== originalCommission
    || remainingBuyer + cancelledBuyer !== originalBuyer
    || remainingSeller + cancelledSeller !== originalSeller
    || remaining.grossMinor + cancelledGross !== original.grossMinor) {
    throw new Error("TAHAWY partial-cancellation conservation invariant failed");
  }

  return Object.freeze({
    original,
    remaining,
    cancelledQuantity: original.quantity - input.remainingQuantity,
    cancelledGrossMinor: cancelledGross,
    cancelledCommissionTahawy: cancelledCommission.toString(),
    cancelledBuyerCommissionTahawy: cancelledBuyer.toString(),
    cancelledSellerCommissionTahawy: cancelledSeller.toString(),
  });
}

function canonicalUnsigned(value: unknown): value is string {
  return typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);
}
