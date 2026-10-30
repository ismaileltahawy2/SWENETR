import { calculateFixedCommissionComponents } from "./commission-allocation";

export const COMMISSION_POLICY_VERSION = "commission-policy-v3-ordinary-2.5-auction-10-2026-10-30" as const;
export const COMMISSION_BASIS_POINTS_DENOMINATOR = 10_000n;
export const ORDINARY_SALE_COMMISSION_BASIS_POINTS = 250n; // 2.50% total
export const AUCTION_COMMISSION_BASIS_POINTS = 1_000n; // 10.00% total

export type CommissionTransactionKind = "ordinary_sale" | "auction";

export type CommissionPolicyResult = {
  transactionKind: CommissionTransactionKind;
  grossMinor: number;
  commissionMinor: number;
  buyerChargeMinor: number;
  sellerChargeMinor: number;
  buyerPayableTotalMinor: number;
  sellerNetMinor: number;
  projectShareMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  associationPoolMinor: number;
  ruleVersion: typeof COMMISSION_POLICY_VERSION;
};

function assertGrossMinor(grossMinor: number): void {
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0) {
    throw new RangeError("grossMinor must be a non-negative safe integer in minor units");
  }
}

function safeNumber(value: bigint, label: string): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(label + " exceeds the safe integer range");
  }
  return Number(value);
}

function roundBasisPointsHalfUp(grossMinor: bigint, rateBasisPoints: bigint): bigint {
  return (grossMinor * rateBasisPoints + COMMISSION_BASIS_POINTS_DENOMINATOR / 2n) /
    COMMISSION_BASIS_POINTS_DENOMINATOR;
}

/**
 * Calculates the complete fee once, then splits its integer minor units as
 * evenly as possible between buyer and seller. If the fee is indivisible,
 * the buyer receives the one-minor-unit rounding remainder deterministically.
 */
export function calculateCommissionPolicy(
  transactionKind: CommissionTransactionKind,
  grossMinor: number,
): CommissionPolicyResult {
  assertGrossMinor(grossMinor);
  const gross = BigInt(grossMinor);
  const isAuction = transactionKind === "auction";
  if (!isAuction && transactionKind !== "ordinary_sale") {
    throw new TypeError("Unsupported commission transaction kind");
  }

  const rate = isAuction
    ? AUCTION_COMMISSION_BASIS_POINTS
    : ORDINARY_SALE_COMMISSION_BASIS_POINTS;
  const commission = roundBasisPointsHalfUp(gross, rate);
  const buyerCharge = (commission + 1n) / 2n;
  const sellerCharge = commission / 2n;
  const buyerPayable = gross + buyerCharge;
  if (sellerCharge > gross) {
    throw new RangeError("seller commission cannot exceed the gross sale amount");
  }

  const components = isAuction
    ? {
        projectShareMinor: safeNumber(commission, "projectShareMinor"),
        referralTreeShareMinor: 0,
        transactionReferralShareMinor: 0,
        associationPoolMinor: 0,
      }
    : calculateFixedCommissionComponents(safeNumber(commission, "commissionMinor"));

  const allocated = BigInt(components.projectShareMinor) +
    BigInt(components.referralTreeShareMinor) +
    BigInt(components.transactionReferralShareMinor) +
    BigInt(components.associationPoolMinor);
  if (allocated !== commission) {
    throw new Error("Commission policy allocation conservation invariant failed");
  }

  return {
    transactionKind,
    grossMinor,
    commissionMinor: safeNumber(commission, "commissionMinor"),
    buyerChargeMinor: safeNumber(buyerCharge, "buyerChargeMinor"),
    sellerChargeMinor: safeNumber(sellerCharge, "sellerChargeMinor"),
    buyerPayableTotalMinor: safeNumber(buyerPayable, "buyerPayableTotalMinor"),
    sellerNetMinor: safeNumber(gross - sellerCharge, "sellerNetMinor"),
    ...components,
    ruleVersion: COMMISSION_POLICY_VERSION,
  };
}
