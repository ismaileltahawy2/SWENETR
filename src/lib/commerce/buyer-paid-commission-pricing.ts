import {
  calculateCommissionMinor,
  COMMISSION_RATE_BASIS_POINTS,
  COMMISSION_RATE_RULE_VERSION,
  FIXED_COMMISSION_RULE_VERSION,
} from "./commission-allocation";

export const BUYER_PAYS_COMMISSION_RULE_VERSION =
  "commission-payer-v1-buyer-full-fee" as const;
export const BUYER_PAID_COMMISSION_POLICY_VERSION =
  "commission-policy-v4-ordinary-250bp-buyer-pays" as const;

export type BuyerPaidCommissionOrderPrice = {
  baseUnitMinor: number;
  quantity: number;
  grossSaleMinor: number;
  commissionMinor: number;
  buyerCommissionMinor: number;
  sellerCommissionMinor: 0;
  buyerPayableTotalMinor: number;
  commissionTransactionKind: "ordinary_sale";
  commissionPolicyVersion: typeof BUYER_PAID_COMMISSION_POLICY_VERSION;
  commissionRateBasisPoints: typeof COMMISSION_RATE_BASIS_POINTS;
  commissionRateRuleVersion: typeof COMMISSION_RATE_RULE_VERSION;
  commissionSplitRuleVersion: typeof FIXED_COMMISSION_RULE_VERSION;
  payerRuleVersion: typeof BUYER_PAYS_COMMISSION_RULE_VERSION;
};

/**
 * Calculates the approved buyer-paid commission separately from the merchant's
 * listed price. The 2.50% fee is rounded once against the full order gross,
 * never once per unit, and is not deducted from the seller's gross proceeds.
 *
 * This is a pure pricing foundation. It does not collect payment, create an
 * order snapshot, allocate commission, or settle any ledger.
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
  const buyerPayable = gross + BigInt(commissionMinor);
  if (buyerPayable > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("buyer payable total exceeds the safe integer range");
  }

  return {
    baseUnitMinor: listedUnitMinor,
    quantity,
    grossSaleMinor,
    commissionMinor,
    buyerCommissionMinor: commissionMinor,
    sellerCommissionMinor: 0,
    buyerPayableTotalMinor: Number(buyerPayable),
    commissionTransactionKind: "ordinary_sale",
    commissionPolicyVersion: BUYER_PAID_COMMISSION_POLICY_VERSION,
    commissionRateBasisPoints: COMMISSION_RATE_BASIS_POINTS,
    commissionRateRuleVersion: COMMISSION_RATE_RULE_VERSION,
    commissionSplitRuleVersion: FIXED_COMMISSION_RULE_VERSION,
    payerRuleVersion: BUYER_PAYS_COMMISSION_RULE_VERSION,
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

/**
 * Fail closed unless the persisted order carries the complete, immutable
 * buyer-pays-full-fee v4 snapshot that exactly matches its merchant gross.
 * Legacy orders with NULL/unknown policy snapshots are intentionally rejected
 * from new fulfillment allocation until separately reconciled.
 */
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
      && snapshot.commissionPayer === "buyer"
      && snapshot.commissionSplitRuleVersion === expected.commissionSplitRuleVersion
      && snapshot.commissionTotalMinor === expected.commissionMinor
      && snapshot.buyerCommissionMinor === expected.buyerCommissionMinor
      && snapshot.sellerCommissionMinor === 0
      && snapshot.buyerPayableTotalMinor === expected.buyerPayableTotalMinor
      && snapshot.sellerNetMinor === expected.grossSaleMinor;
  } catch {
    return false;
  }
}
