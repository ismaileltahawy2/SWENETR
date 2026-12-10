import {
  calculateCommissionMinor,
  COMMISSION_RATE_BASIS_POINTS,
  COMMISSION_RATE_RULE_VERSION,
  FIXED_COMMISSION_RULE_VERSION,
} from "./commission-allocation";
import { COMMISSION_PAYER_TAHAWY_RULE_VERSION } from "./commission-payer-tahawy";

export const BUYER_PAYS_COMMISSION_RULE_VERSION =
  "commission-payer-v1-buyer-full-fee" as const;
export const SHARED_COMMISSION_PAYER_RULE_VERSION =
  "commission-payer-v2-shared-125bp" as const;
export const BUYER_PAID_COMMISSION_POLICY_VERSION =
  "commission-policy-v4-ordinary-250bp-buyer-pays" as const;
export const SHARED_COMMISSION_POLICY_VERSION =
  "commission-policy-v5-ordinary-250bp-shared-payers" as const;

export type SharedCommissionOrderPrice = {
  baseUnitMinor: number;
  quantity: number;
  grossSaleMinor: number;
  commissionMinor: number;
  buyerCommissionMinor: number;
  sellerCommissionMinor: number;
  /** Integer-minor projection remainder; never assigned to either payer. */
  minorUnitProjectionRemainder: number;
  buyerPayableTotalMinor: number;
  sellerNetMinor: number;
  commissionTransactionKind: "ordinary_sale";
  commissionPolicyVersion: typeof SHARED_COMMISSION_POLICY_VERSION;
  commissionRateBasisPoints: typeof COMMISSION_RATE_BASIS_POINTS;
  commissionRateRuleVersion: typeof COMMISSION_RATE_RULE_VERSION;
  commissionSplitRuleVersion: typeof FIXED_COMMISSION_RULE_VERSION;
  payerRuleVersion: typeof SHARED_COMMISSION_PAYER_RULE_VERSION;
};

export type BuyerPaidCommissionOrderPrice = SharedCommissionOrderPrice;

function safeMinor(value: bigint, label: string): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(label + " exceeds the safe integer range");
  }
  return Number(value);
}

/**
 * Calculates the 2.50% fee once on complete merchant gross. The exact payer
 * liabilities live in TAHAWY; this lower-precision compatibility projection
 * rounds both payer shares down and leaves an indivisible minor-unit remainder
 * unassigned to either payer. Merchant gross is unchanged.
 */
export function calculateSharedCommissionOrderPrice(
  listedUnitMinor: number,
  quantity: number,
): SharedCommissionOrderPrice {
  if (!Number.isSafeInteger(listedUnitMinor) || listedUnitMinor < 1) {
    throw new RangeError("listedUnitMinor must be a positive safe integer in minor units");
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new RangeError("quantity must be a positive integer no greater than 100");
  }

  const gross = BigInt(listedUnitMinor) * BigInt(quantity);
  const grossSaleMinor = safeMinor(gross, "gross sale value");
  const commissionMinor = calculateCommissionMinor(grossSaleMinor);
  const fee = BigInt(commissionMinor);
  const buyerCommissionMinor = safeMinor(fee / 2n, "buyer commission projection");
  const sellerCommissionMinor = safeMinor(fee / 2n, "seller commission projection");
  const minorUnitProjectionRemainder = commissionMinor - buyerCommissionMinor - sellerCommissionMinor;
  const buyerPayableTotalMinor = safeMinor(gross + BigInt(buyerCommissionMinor), "buyer payable projection");
  const sellerNetMinor = safeMinor(gross - BigInt(sellerCommissionMinor), "seller net projection");

  if (!Number.isSafeInteger(minorUnitProjectionRemainder)
    || minorUnitProjectionRemainder < 0 || minorUnitProjectionRemainder > 1) {
    throw new Error("whole-minor payer projection remainder invariant failed");
  }

  return {
    baseUnitMinor: listedUnitMinor,
    quantity,
    grossSaleMinor,
    commissionMinor,
    buyerCommissionMinor,
    sellerCommissionMinor,
    minorUnitProjectionRemainder,
    buyerPayableTotalMinor,
    sellerNetMinor,
    commissionTransactionKind: "ordinary_sale",
    commissionPolicyVersion: SHARED_COMMISSION_POLICY_VERSION,
    commissionRateBasisPoints: COMMISSION_RATE_BASIS_POINTS,
    commissionRateRuleVersion: COMMISSION_RATE_RULE_VERSION,
    commissionSplitRuleVersion: FIXED_COMMISSION_RULE_VERSION,
    payerRuleVersion: SHARED_COMMISSION_PAYER_RULE_VERSION,
  };
}

/** @deprecated Kept as a source-compatible alias; the returned policy is the shared-payer policy. */
export const calculateBuyerPaidCommissionOrderPrice = calculateSharedCommissionOrderPrice;

export type PersistedBuyerPaidCommissionOrderSnapshot = {
  unitPriceMinor: number;
  quantity: number;
  currency: string;
  totalMinor: number;
  commissionBasisMinor: number;
  commissionSnapshotRequired: number;
  commissionPolicyVersion: string | null;
  commissionTransactionKind: string | null;
  commissionRateRuleVersion: string | null;
  commissionRateBasisPoints: number | null;
  commissionPayerRuleVersion: string | null;
  /** Null identifies pre-TAHAWY v5 snapshots that retain the historical ceil/floor projection. */
  commissionPayerTahawyRuleVersion?: string | null;
  commissionPayer: string | null;
  commissionSplitRuleVersion: string | null;
  commissionTotalMinor: number | null;
  buyerCommissionMinor: number | null;
  sellerCommissionMinor: number | null;
  buyerPayableTotalMinor: number | null;
  sellerNetMinor: number | null;
};

/**
 * Accepts the immutable v4 buyer-paid snapshots already stored before the
 * policy correction, and v5 shared-payer snapshots for new orders. No
 * historical snapshot is rewritten or repriced.
 */
export function hasValidBuyerPaidCommissionOrderSnapshot(
  snapshot: PersistedBuyerPaidCommissionOrderSnapshot,
): boolean {
  if (snapshot.commissionSnapshotRequired !== 1 || !/^[A-Z]{3}$/.test(snapshot.currency)) return false;
  try {
    const expected = calculateSharedCommissionOrderPrice(
      snapshot.unitPriceMinor,
      snapshot.quantity,
    );
    if (
      snapshot.totalMinor !== expected.grossSaleMinor ||
      snapshot.commissionBasisMinor !== expected.grossSaleMinor ||
      snapshot.commissionTransactionKind !== "ordinary_sale" ||
      snapshot.commissionRateRuleVersion !== expected.commissionRateRuleVersion ||
      snapshot.commissionRateBasisPoints !== expected.commissionRateBasisPoints ||
      snapshot.commissionSplitRuleVersion !== expected.commissionSplitRuleVersion ||
      snapshot.commissionTotalMinor !== expected.commissionMinor
    ) return false;

    if (snapshot.commissionPolicyVersion === BUYER_PAID_COMMISSION_POLICY_VERSION) {
      return snapshot.commissionPayerRuleVersion === BUYER_PAYS_COMMISSION_RULE_VERSION
        && snapshot.commissionPayer === "buyer"
        && snapshot.buyerCommissionMinor === expected.commissionMinor
        && snapshot.sellerCommissionMinor === 0
        && snapshot.buyerPayableTotalMinor === expected.grossSaleMinor + expected.commissionMinor
        && snapshot.sellerNetMinor === expected.grossSaleMinor;
    }

    if (snapshot.commissionPolicyVersion !== SHARED_COMMISSION_POLICY_VERSION
      || snapshot.commissionPayerRuleVersion !== SHARED_COMMISSION_PAYER_RULE_VERSION
      || snapshot.commissionPayer !== "shared") return false;

    // Accept the former asymmetric projection only when reading an immutable
    // pre-correction v5 snapshot. New snapshots use floor/floor and leave the
    // whole-minor projection remainder unassigned; exact TAHAWY remains authority.
    const legacyBuyerProjection = Math.ceil(expected.commissionMinor / 2);
    const legacySellerProjection = Math.floor(expected.commissionMinor / 2);
    const isCurrentProjection = snapshot.buyerCommissionMinor === expected.buyerCommissionMinor
      && snapshot.sellerCommissionMinor === expected.sellerCommissionMinor
      && snapshot.buyerPayableTotalMinor === expected.buyerPayableTotalMinor
      && snapshot.sellerNetMinor === expected.sellerNetMinor;
    const isLegacyProjection = snapshot.buyerCommissionMinor === legacyBuyerProjection
      && snapshot.sellerCommissionMinor === legacySellerProjection
      && snapshot.buyerPayableTotalMinor === expected.grossSaleMinor + legacyBuyerProjection
      && snapshot.sellerNetMinor === expected.grossSaleMinor - legacySellerProjection;
    const payerSnapshotVersion = snapshot.commissionPayerTahawyRuleVersion ?? null;
    if (payerSnapshotVersion !== null
      && payerSnapshotVersion !== COMMISSION_PAYER_TAHAWY_RULE_VERSION) return false;
    // Exact TAHAWY-backed v5 snapshots must use the current floor/floor
    // compatibility projection. The historical ceil/floor exception is only
    // valid for rows that predate the exact payer snapshot.
    return payerSnapshotVersion === COMMISSION_PAYER_TAHAWY_RULE_VERSION
      ? isCurrentProjection
      : isCurrentProjection || isLegacyProjection;
  } catch {
    return false;
  }
}


export type RevisedBuyerPaidCommissionOrderSnapshot = {
  originalQuantity: number;
  remainingQuantity: number;
  cancelledQuantity: number;
  originalGrossMinor: number;
  remainingGrossMinor: number;
  cancelledGrossMinor: number;
  originalCommissionMinor: number;
  remainingCommissionMinor: number;
  cancelledCommissionMinor: number;
  originalBuyerCommissionMinor: number;
  remainingBuyerCommissionMinor: number;
  cancelledBuyerCommissionMinor: number;
  originalSellerCommissionMinor: number;
  remainingSellerCommissionMinor: number;
  cancelledSellerCommissionMinor: number;
  remainingBuyerPayableTotalMinor: number;
  remainingSellerNetMinor: number;
};

/**
 * Derives the effective pre-fulfillment line after committed partial
 * cancellations without rewriting the original order snapshot. Historical v4
 * buyer-paid orders retain their payer rule; TAHAWY-backed v5 orders use
 * non-allocating floor/floor minor projections. Pre-TAHAWY v5 rows (NULL payer
 * rule version) retain their historical ceil/floor projection. Gross and total
 * commission are exact differences; exact payer liabilities remain TAHAWY-authoritative.
 */
export function reviseBuyerPaidCommissionOrderSnapshot(input: {
  original: PersistedBuyerPaidCommissionOrderSnapshot;
  remainingQuantity: number;
}): RevisedBuyerPaidCommissionOrderSnapshot {
  const original = input.original;
  if (!hasValidBuyerPaidCommissionOrderSnapshot(original)) {
    throw new TypeError("cannot revise an invalid immutable buyer-paid commission snapshot");
  }
  if (!Number.isSafeInteger(input.remainingQuantity)
    || input.remainingQuantity < 1
    || input.remainingQuantity >= original.quantity) {
    throw new RangeError("remainingQuantity must be positive and lower than the original quantity");
  }

  const originalPrice = calculateSharedCommissionOrderPrice(original.unitPriceMinor, original.quantity);
  const remainingPrice = calculateSharedCommissionOrderPrice(original.unitPriceMinor, input.remainingQuantity);
  const buyerPaid = original.commissionPolicyVersion === BUYER_PAID_COMMISSION_POLICY_VERSION;
  const legacyAsymmetricSharedProjection = !buyerPaid
    && (original.commissionPayerTahawyRuleVersion === null
      || original.commissionPayerTahawyRuleVersion === undefined);
  const remainingBuyerCommissionMinor = buyerPaid
    ? remainingPrice.commissionMinor
    : legacyAsymmetricSharedProjection
      ? Math.ceil(remainingPrice.commissionMinor / 2)
      : remainingPrice.buyerCommissionMinor;
  const remainingSellerCommissionMinor = buyerPaid
    ? 0
    : remainingPrice.sellerCommissionMinor;
  const remainingBuyerPayableTotalMinor = remainingPrice.grossSaleMinor + remainingBuyerCommissionMinor;
  const remainingSellerNetMinor = remainingPrice.grossSaleMinor - remainingSellerCommissionMinor;

  const cancelledQuantity = original.quantity - input.remainingQuantity;
  const cancelledGrossMinor = originalPrice.grossSaleMinor - remainingPrice.grossSaleMinor;
  const cancelledCommissionMinor = original.commissionTotalMinor! - remainingPrice.commissionMinor;
  const cancelledBuyerCommissionMinor = buyerPaid
    ? cancelledCommissionMinor
    : legacyAsymmetricSharedProjection
      ? original.buyerCommissionMinor! - remainingBuyerCommissionMinor
      : Math.floor(cancelledCommissionMinor / 2);
  const cancelledSellerCommissionMinor = buyerPaid
    ? 0
    : legacyAsymmetricSharedProjection
      ? original.sellerCommissionMinor! - remainingSellerCommissionMinor
      : Math.floor(cancelledCommissionMinor / 2);

  const values = [
    remainingBuyerPayableTotalMinor,
    remainingSellerNetMinor,
    cancelledGrossMinor,
    cancelledCommissionMinor,
    cancelledBuyerCommissionMinor,
    cancelledSellerCommissionMinor,
  ];
  if (values.some(value => !Number.isSafeInteger(value) || value < 0)
    || (buyerPaid && (
      remainingBuyerCommissionMinor + remainingSellerCommissionMinor !== remainingPrice.commissionMinor
      || cancelledBuyerCommissionMinor + cancelledSellerCommissionMinor !== cancelledCommissionMinor
      || remainingBuyerCommissionMinor + cancelledBuyerCommissionMinor !== original.buyerCommissionMinor
      || remainingSellerCommissionMinor + cancelledSellerCommissionMinor !== original.sellerCommissionMinor
    ))
    || (!buyerPaid && (legacyAsymmetricSharedProjection
      ? (
        remainingBuyerCommissionMinor !== Math.ceil(remainingPrice.commissionMinor / 2)
        || remainingSellerCommissionMinor !== Math.floor(remainingPrice.commissionMinor / 2)
        || cancelledBuyerCommissionMinor + remainingBuyerCommissionMinor !== original.buyerCommissionMinor
        || cancelledSellerCommissionMinor + remainingSellerCommissionMinor !== original.sellerCommissionMinor
      )
      : (
        remainingBuyerCommissionMinor !== Math.floor(remainingPrice.commissionMinor / 2)
        || remainingSellerCommissionMinor !== Math.floor(remainingPrice.commissionMinor / 2)
        || cancelledBuyerCommissionMinor !== Math.floor(cancelledCommissionMinor / 2)
        || cancelledSellerCommissionMinor !== Math.floor(cancelledCommissionMinor / 2)
      )))
    || remainingPrice.grossSaleMinor + cancelledGrossMinor !== original.commissionBasisMinor
    || remainingPrice.commissionMinor + cancelledCommissionMinor !== original.commissionTotalMinor) {
    throw new Error("partial-cancellation commission revision does not conserve the immutable order snapshot");
  }

  return Object.freeze({
    originalQuantity: original.quantity,
    remainingQuantity: input.remainingQuantity,
    cancelledQuantity,
    originalGrossMinor: original.commissionBasisMinor,
    remainingGrossMinor: remainingPrice.grossSaleMinor,
    cancelledGrossMinor,
    originalCommissionMinor: original.commissionTotalMinor!,
    remainingCommissionMinor: remainingPrice.commissionMinor,
    cancelledCommissionMinor,
    originalBuyerCommissionMinor: original.buyerCommissionMinor!,
    remainingBuyerCommissionMinor,
    cancelledBuyerCommissionMinor,
    originalSellerCommissionMinor: original.sellerCommissionMinor!,
    remainingSellerCommissionMinor,
    cancelledSellerCommissionMinor,
    remainingBuyerPayableTotalMinor,
    remainingSellerNetMinor,
  });
}
