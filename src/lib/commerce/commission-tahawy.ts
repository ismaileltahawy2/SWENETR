/**
 * Exact TAHAWY arithmetic for commission accruals.
 *
 * One smallest currency unit = 100,000,000 TAHAWY. TAHAWY are internal
 * precision units and are not independently spendable. Keep values as bigint.
 * This module is a pure arithmetic boundary; database/payout integration must
 * preserve these values and their rule version before this becomes authoritative.
 */
export const TAHAWY_PER_MINOR_UNIT = 100_000_000n;
export const COMMISSION_RATE_BASIS_POINTS_TAHAWY = 1_000_000n; // 1% * 100,000,000
export const TAHAWY_COMMISSION_RULE_VERSION = "commission-tahawy-v1-50-20-20-10" as const;

export type TahawyCommissionComponents = {
  commissionTahawy: bigint;
  projectTahawy: bigint;
  referralTreeTahawy: bigint;
  transactionReferralTahawy: bigint;
  associationTahawy: bigint;
  ruleVersion: typeof TAHAWY_COMMISSION_RULE_VERSION;
};

function assertNonNegativeBigInt(value: bigint, label: string): void {
  if (typeof value !== "bigint" || value < 0n) {
    throw new RangeError(label + " must be a non-negative bigint");
  }
}

/** Convert integer minor currency units to TAHAWY without rounding. */
export function minorUnitsToTahawy(minorUnits: bigint): bigint {
  assertNonNegativeBigInt(minorUnits, "minorUnits");
  return minorUnits * TAHAWY_PER_MINOR_UNIT;
}

/**
 * Calculate the 1% commission in TAHAWY. Input is the eligible sale total in
 * integer minor currency units; the result keeps the 1% fraction exactly.
 */
export function calculateCommissionTahawy(grossMinor: bigint): bigint {
  assertNonNegativeBigInt(grossMinor, "grossMinor");
  return grossMinor * COMMISSION_RATE_BASIS_POINTS_TAHAWY;
}

/** Apply the immutable 50/20/20/10 component split using exact integer math. */
export function splitCommissionTahawy(commissionTahawy: bigint): TahawyCommissionComponents {
  assertNonNegativeBigInt(commissionTahawy, "commissionTahawy");
  const projectTahawy = commissionTahawy * 50n / 100n;
  const referralTreeTahawy = commissionTahawy * 20n / 100n;
  const transactionReferralTahawy = commissionTahawy * 20n / 100n;
  const associationTahawy = commissionTahawy * 10n / 100n;
  if (projectTahawy + referralTreeTahawy + transactionReferralTahawy + associationTahawy !== commissionTahawy) {
    throw new Error("TAHAWY commission conservation invariant failed");
  }
  return {
    commissionTahawy,
    projectTahawy,
    referralTreeTahawy,
    transactionReferralTahawy,
    associationTahawy,
    ruleVersion: TAHAWY_COMMISSION_RULE_VERSION,
  };
}

/** Settle whole smallest-currency units and preserve every fractional TAHAWY. */
export function settleTahawy(tahawy: bigint): { settledMinorUnits: bigint; remainderTahawy: bigint } {
  assertNonNegativeBigInt(tahawy, "tahawy");
  return {
    settledMinorUnits: tahawy / TAHAWY_PER_MINOR_UNIT,
    remainderTahawy: tahawy % TAHAWY_PER_MINOR_UNIT,
  };
}
