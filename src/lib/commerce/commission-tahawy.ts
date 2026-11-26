/**
 * Exact TAHAWY arithmetic for commission accruals.
 *
 * One smallest currency unit = 100,000,000 TAHAWY. TAHAWY are internal
 * precision units and are not independently spendable. Keep values as bigint.
 */
export const TAHAWY_PER_MINOR_UNIT = 100_000_000n;
export const COMMISSION_RATE_BASIS_POINTS_TAHAWY = 2_500_000n; // 2.5% * 100,000,000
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

/** Calculate 2.5% of the eligible sale total in exact TAHAWY precision. */
export function calculateCommissionTahawy(grossMinor: bigint): bigint {
  assertNonNegativeBigInt(grossMinor, "grossMinor");
  return grossMinor * COMMISSION_RATE_BASIS_POINTS_TAHAWY;
}

/**
 * Apply the immutable 50/20/20/10 component split with largest-remainder
 * apportionment so even arbitrary fractional-precision TAHAWY are conserved.
 */
export function splitCommissionTahawy(commissionTahawy: bigint): TahawyCommissionComponents {
  assertNonNegativeBigInt(commissionTahawy, "commissionTahawy");
  const weights = [
    { key: "projectTahawy" as const, weight: 50 },
    { key: "referralTreeTahawy" as const, weight: 20 },
    { key: "transactionReferralTahawy" as const, weight: 20 },
    { key: "associationTahawy" as const, weight: 10 },
  ];
  const parts = weights.map((item, order) => {
    const numerator = commissionTahawy * BigInt(item.weight);
    return {
      ...item,
      order,
      amount: numerator / 100n,
      remainder: numerator % 100n,
    };
  });
  let left = commissionTahawy - parts.reduce((sum, item) => sum + item.amount, 0n);
  const priority = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.order - b.order : a.remainder > b.remainder ? -1 : 1
  );
  for (let i = 0; left > 0n; i += 1, left -= 1n) priority[i].amount += 1n;
  const result = Object.fromEntries(parts.map((item) => [item.key, item.amount])) as Pick<
    TahawyCommissionComponents,
    "projectTahawy" | "referralTreeTahawy" | "transactionReferralTahawy" | "associationTahawy"
  >;
  if (result.projectTahawy + result.referralTreeTahawy + result.transactionReferralTahawy + result.associationTahawy !== commissionTahawy) {
    throw new Error("TAHAWY commission conservation invariant failed");
  }
  return { commissionTahawy, ...result, ruleVersion: TAHAWY_COMMISSION_RULE_VERSION };
}

/** Settle whole smallest-currency units and preserve every fractional TAHAWY. */
export function settleTahawy(tahawy: bigint): { settledMinorUnits: bigint; remainderTahawy: bigint } {
  assertNonNegativeBigInt(tahawy, "tahawy");
  return {
    settledMinorUnits: tahawy / TAHAWY_PER_MINOR_UNIT,
    remainderTahawy: tahawy % TAHAWY_PER_MINOR_UNIT,
  };
}


export type TahawyCommissionPayerSplit = {
  commissionTahawy: bigint;
  buyerCommissionTahawy: bigint;
  sellerCommissionTahawy: bigint;
  budgetSurplusRemainderTahawy: bigint;
  ruleVersion: "commission-payer-split-v2-tahawy-equal";
};

/**
 * Split the exact commission pool equally between buyer and seller.
 * Any indivisible TAHAWY unit is assigned to Budget Surplus, never to either
 * payer. All values remain in TAHAWY; no minor-unit rounding is performed.
 */
export function splitCommissionPayersTahawy(
  commissionTahawy: bigint,
): TahawyCommissionPayerSplit {
  assertNonNegativeBigInt(commissionTahawy, "commissionTahawy");
  const buyerCommissionTahawy = commissionTahawy / 2n;
  const sellerCommissionTahawy = commissionTahawy / 2n;
  const budgetSurplusRemainderTahawy =
    commissionTahawy - buyerCommissionTahawy - sellerCommissionTahawy;

  if (
    buyerCommissionTahawy + sellerCommissionTahawy + budgetSurplusRemainderTahawy
    !== commissionTahawy
  ) {
    throw new Error("TAHAWY payer split conservation invariant failed");
  }

  return {
    commissionTahawy,
    buyerCommissionTahawy,
    sellerCommissionTahawy,
    budgetSurplusRemainderTahawy,
    ruleVersion: "commission-payer-split-v2-tahawy-equal",
  };
}
