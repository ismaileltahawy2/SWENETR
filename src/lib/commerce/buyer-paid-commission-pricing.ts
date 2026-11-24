import {
  calculateCommissionMinor,
  COMMISSION_RATE_BASIS_POINTS,
  COMMISSION_RATE_RULE_VERSION,
  FIXED_COMMISSION_RULE_VERSION,
} from "./commission-allocation";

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
 * Calculates the 2.50% fee once on the complete merchant gross, then divides
 * its integer minor units between buyer and seller. For an indivisible fee,
 * the buyer receives the one-minor-unit remainder. Merchant gross is unchanged.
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
  const buyerCommissionMinor = safeMinor((fee + 1n) / 2n, "buyer commission");
  const sellerCommissionMinor = safeMinor(fee / 2n, "seller commission");
  const buyerPayableTotalMinor = safeMinor(gross + BigInt(buyerCommissionMinor), "buyer payable total");
  const sellerNetMinor = safeMinor(gross - BigInt(sellerCommissionMinor), "seller net");

  if (buyerCommissionMinor + sellerCommissionMinor !== commissionMinor) {
    throw new Error("Commission payer split conservation invariant failed");
  }

  return {
    baseUnitMinor: listedUnitMinor,
    quantity,
    grossSaleMinor,
    commissionMinor,
    buyerCommissionMinor,
    sellerCommissionMinor,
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

    return snapshot.commissionPolicyVersion === SHARED_COMMISSION_POLICY_VERSION
      && snapshot.commissionPayerRuleVersion === SHARED_COMMISSION_PAYER_RULE_VERSION
      && snapshot.commissionPayer === "shared"
      && snapshot.buyerCommissionMinor === expected.buyerCommissionMinor
      && snapshot.sellerCommissionMinor === expected.sellerCommissionMinor
      && snapshot.buyerPayableTotalMinor === expected.buyerPayableTotalMinor
      && snapshot.sellerNetMinor === expected.sellerNetMinor;
  } catch {
    return false;
  }
}
