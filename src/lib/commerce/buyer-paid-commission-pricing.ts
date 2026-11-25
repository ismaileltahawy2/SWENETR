import {
  calculateCommissionMinor,
  COMMISSION_RATE_BASIS_POINTS,
  COMMISSION_RATE_RULE_VERSION,
  FIXED_COMMISSION_RULE_VERSION,
} from "./commission-allocation";

export const SHARED_COMMISSION_PAYER_RULE_VERSION =
  "commission-payer-v2-buyer-seller-half" as const;
export const SHARED_COMMISSION_POLICY_VERSION =
  "commission-policy-v5-ordinary-250bp-buyer-seller" as const;

// Compatibility aliases for existing callers; values now identify the current
// buyer/seller policy, not the retired buyer-pays-all policy.
export const BUYER_PAYS_COMMISSION_RULE_VERSION = SHARED_COMMISSION_PAYER_RULE_VERSION;
export const BUYER_PAID_COMMISSION_POLICY_VERSION = SHARED_COMMISSION_POLICY_VERSION;

export type BuyerPaidCommissionOrderPrice = {
  baseUnitMinor: number;
  quantity: number;
  grossSaleMinor: number;
  commissionMinor: number;
  buyerCommissionMinor: number;
  sellerCommissionMinor: number;
  buyerPayableTotalMinor: number;
  sellerNetMinor: number;
  commissionTransactionKind: "ordinary_sale";
  commissionPolicyVersion: typeof SHARED_COMMISSION_POLICY_VERSION;
  commissionRateBasisPoints: typeof COMMISSION_RATE_BASIS_POINTS;
  commissionRateRuleVersion: typeof COMMISSION_RATE_RULE_VERSION;
  commissionSplitRuleVersion: typeof FIXED_COMMISSION_RULE_VERSION;
  payerRuleVersion: typeof SHARED_COMMISSION_PAYER_RULE_VERSION;
};

/**
 * Calculates the 2.50% gross-sale commission once, then apportions it equally
 * between buyer and seller. An odd total in the currency's minor unit cannot be
 * split equally; the calculation fails closed until the owner approves a rounding
 * disposition. No payment or ledger is settled.
 */
export function calculateBuyerPaidCommissionOrderPrice(
  listedUnitMinor: number,
  quantity: number,
): BuyerPaidCommissionOrderPrice {
  if (!Number.isSafeInteger(listedUnitMinor) || listedUnitMinor < 1) {
    throw new RangeError("listedUnitMinor must be a positive safe integer in minor units");
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new RangeError("quantity must be a positive integer no greater than 100");
  }

  const gross = BigInt(listedUnitMinor) * BigInt(quantity);
  if (gross > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("gross sale value exceeds the safe integer range");
  }

  const grossSaleMinor = Number(gross);
  const commissionMinor = calculateCommissionMinor(grossSaleMinor);
  if (commissionMinor % 2 !== 0) {
    throw new RangeError("odd commission minor-unit amount requires an owner-approved equal-split rounding rule");
  }
  const buyerCommissionMinor = commissionMinor / 2;
  const sellerCommissionMinor = commissionMinor / 2;
  const buyerPayable = gross + BigInt(buyerCommissionMinor);
  const sellerNet = gross - BigInt(sellerCommissionMinor);
  if (buyerPayable > BigInt(Number.MAX_SAFE_INTEGER) || sellerNet < 0n) {
    throw new RangeError("commission payer amount exceeds the safe integer range");
  }

  return {
    baseUnitMinor: listedUnitMinor,
    quantity,
    grossSaleMinor,
    commissionMinor,
    buyerCommissionMinor,
    sellerCommissionMinor,
    buyerPayableTotalMinor: Number(buyerPayable),
    sellerNetMinor: Number(sellerNet),
    commissionTransactionKind: "ordinary_sale",
    commissionPolicyVersion: SHARED_COMMISSION_POLICY_VERSION,
    commissionRateBasisPoints: COMMISSION_RATE_BASIS_POINTS,
    commissionRateRuleVersion: COMMISSION_RATE_RULE_VERSION,
    commissionSplitRuleVersion: FIXED_COMMISSION_RULE_VERSION,
    payerRuleVersion: SHARED_COMMISSION_PAYER_RULE_VERSION,
  };
}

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
  commissionPayer: string | null;
  commissionSplitRuleVersion: string | null;
  commissionTotalMinor: number | null;
  buyerCommissionMinor: number | null;
  sellerCommissionMinor: number | null;
  buyerPayableTotalMinor: number | null;
  sellerNetMinor: number | null;
};

/** Validate the complete immutable buyer/seller split snapshot. */
export function hasValidBuyerPaidCommissionOrderSnapshot(
  snapshot: PersistedBuyerPaidCommissionOrderSnapshot,
): boolean {
  if (snapshot.commissionSnapshotRequired !== 1) return false;
  try {
    const expected = calculateBuyerPaidCommissionOrderPrice(
      snapshot.unitPriceMinor,
      snapshot.quantity,
    );
    return snapshot.currency === "EGP"
      && snapshot.totalMinor === expected.grossSaleMinor
      && snapshot.commissionBasisMinor === expected.grossSaleMinor
      && snapshot.commissionPolicyVersion === expected.commissionPolicyVersion
      && snapshot.commissionTransactionKind === expected.commissionTransactionKind
      && snapshot.commissionRateRuleVersion === expected.commissionRateRuleVersion
      && snapshot.commissionRateBasisPoints === expected.commissionRateBasisPoints
      && snapshot.commissionPayerRuleVersion === expected.payerRuleVersion
      && snapshot.commissionPayer === "buyer_and_seller"
      && snapshot.commissionSplitRuleVersion === expected.commissionSplitRuleVersion
      && snapshot.commissionTotalMinor === expected.commissionMinor
      && snapshot.buyerCommissionMinor === expected.buyerCommissionMinor
      && snapshot.sellerCommissionMinor === expected.sellerCommissionMinor
      && snapshot.buyerPayableTotalMinor === expected.buyerPayableTotalMinor
      && snapshot.sellerNetMinor === expected.sellerNetMinor;
  } catch {
    return false;
  }
}
