/**
 * Exact equal 1.25% / 1.25% commission payer split in TAHAWY precision.
 *
 * One currency minor unit equals 100,000,000 TAHAWY. The ordinary-sale
 * commission is 2.5% of gross minor units, so each payer's exact 1.25% share
 * is grossMinor * 1,250,000 TAHAWY. Never round the full commission to a
 * currency minor unit before splitting it between payers.
 *
 * This module is a precision primitive only. Order snapshots, SQL guards,
 * pending-vault records and canonical-ledger projections must be migrated
 * before this policy can be treated as integrated.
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
