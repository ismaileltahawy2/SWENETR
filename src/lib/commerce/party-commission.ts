/**
 * Pure, integer-safe calculation of SWENETR's owner-approved party-paid fees.
 * This module is deliberately separate from legacy commission allocation and
 * is not wired to collection or settlement until the party-ledger migration lands.
 */
export const PARTY_COMMISSION_POLICY_VERSION = "party-fee-v1-standard-250bps-auction-1000bps" as const;
export const PARTY_COMMISSION_DENOMINATOR = 10_000;

export type CommissionTransactionType = "standard" | "auction";

export type PartyCommission = {
  transactionType: CommissionTransactionType;
  policyVersion: typeof PARTY_COMMISSION_POLICY_VERSION;
  grossMinor: number;
  totalRateBasisPoints: 250 | 1_000;
  buyerRateBasisPoints: 125 | 500;
  sellerRateBasisPoints: 125 | 500;
  totalCommissionMinor: number;
  buyerFeeMinor: number;
  sellerFeeMinor: number;
  roundingRule: "total-half-up-then-equal-split-buyer-remainder";
};

function assertGrossMinor(grossMinor: number): void {
  if (!Number.isSafeInteger(grossMinor) || grossMinor <= 0) {
    throw new RangeError("grossMinor must be a positive safe integer in minor units");
  }
}

/**
 * Calculate one commission event and split it between buyer and seller.
 * The total is rounded half-up once; an indivisible minor unit goes to buyer
 * so buyer + seller always equals the single total commission amount.
 */
export function calculatePartyCommission(
  grossMinor: number,
  transactionType: CommissionTransactionType = "standard",
): PartyCommission {
  assertGrossMinor(grossMinor);
  if (transactionType !== "standard" && transactionType !== "auction") {
    throw new TypeError("transactionType must be standard or auction");
  }

  const totalRateBasisPoints = transactionType === "auction" ? 1_000 : 250;
  const partyRateBasisPoints = transactionType === "auction" ? 500 : 125;
  const totalCommissionMinor = Number(
    (BigInt(grossMinor) * BigInt(totalRateBasisPoints) + 5_000n) / 10_000n,
  );
  if (!Number.isSafeInteger(totalCommissionMinor)) {
    throw new RangeError("total commission exceeds the safe integer range");
  }

  const sellerFeeMinor = Math.floor(totalCommissionMinor / 2);
  const buyerFeeMinor = totalCommissionMinor - sellerFeeMinor;
  if (buyerFeeMinor + sellerFeeMinor !== totalCommissionMinor) {
    throw new Error("Party commission conservation invariant failed");
  }

  return {
    transactionType,
    policyVersion: PARTY_COMMISSION_POLICY_VERSION,
    grossMinor,
    totalRateBasisPoints: totalRateBasisPoints as 250 | 1_000,
    buyerRateBasisPoints: partyRateBasisPoints as 125 | 500,
    sellerRateBasisPoints: partyRateBasisPoints as 125 | 500,
    totalCommissionMinor,
    buyerFeeMinor,
    sellerFeeMinor,
    roundingRule: "total-half-up-then-equal-split-buyer-remainder",
  };
}


export type PartyCommissionTahawy = {
  transactionType: CommissionTransactionType;
  grossMinor: bigint;
  totalCommissionTahawy: bigint;
  buyerFeeTahawy: bigint;
  sellerFeeTahawy: bigint;
  ruleVersion: typeof PARTY_COMMISSION_POLICY_VERSION;
};

/**
 * Exact TAHAWY equivalent of the party commission. One minor currency unit
 * equals 100,000,000 TAHAWY; no rounding or float conversion is used here.
 */
export function calculatePartyCommissionTahawy(
  grossMinor: bigint,
  transactionType: CommissionTransactionType = "standard",
): PartyCommissionTahawy {
  if (typeof grossMinor !== "bigint" || grossMinor <= 0n) {
    throw new RangeError("grossMinor must be a positive bigint in minor units");
  }
  if (transactionType !== "standard" && transactionType !== "auction") {
    throw new TypeError("transactionType must be standard or auction");
  }

  const totalRateTahawy = transactionType === "auction" ? 10_000_000n : 2_500_000n;
  const totalCommissionTahawy = grossMinor * totalRateTahawy;
  const sellerFeeTahawy = totalCommissionTahawy / 2n;
  const buyerFeeTahawy = totalCommissionTahawy - sellerFeeTahawy;
  if (buyerFeeTahawy + sellerFeeTahawy !== totalCommissionTahawy) {
    throw new Error("TAHAWY party commission conservation invariant failed");
  }

  return {
    transactionType,
    grossMinor,
    totalCommissionTahawy,
    buyerFeeTahawy,
    sellerFeeTahawy,
    ruleVersion: PARTY_COMMISSION_POLICY_VERSION,
  };
}
