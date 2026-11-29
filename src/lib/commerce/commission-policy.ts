export const COMMISSION_RATE_NUMERATOR = 250 as const;
export const COMMISSION_RATE_DENOMINATOR = 10_000 as const;

export const COMMISSION_SPLIT_BASIS_POINTS = {
  project: 5_000,
  verticalReferral: 2_000,
  horizontalReferral: 2_000,
  merchantAssociation: 1_000,
} as const;

export const COMMISSION_POLICY_VERSION = "commission-v2.5-fixed-50-20-20-10" as const;

export type CommissionComponentKey = keyof typeof COMMISSION_SPLIT_BASIS_POINTS;

export type CommissionAllocation = {
  policyVersion: typeof COMMISSION_POLICY_VERSION;
  grossMinor: number;
  commissionMinor: number;
  components: Record<CommissionComponentKey, number>;
};

/**
 * Calculates the fixed 2.5% gross-sale commission and partitions it into the
 * immutable 50/20/20/10 components. All arithmetic is integer/BigInt based;
 * half-up rounding is applied once to the total commission, then largest
 * remainder allocation guarantees that component amounts sum exactly.
 */
export function calculateCommissionAllocation(grossMinor: number): CommissionAllocation {
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0) {
    throw new RangeError("grossMinor must be a non-negative safe integer");
  }

  const gross = BigInt(grossMinor);
  const commission = (
    gross * BigInt(COMMISSION_RATE_NUMERATOR)
    + BigInt(COMMISSION_RATE_DENOMINATOR / 2)
  ) / BigInt(COMMISSION_RATE_DENOMINATOR);
  const commissionMinor = Number(commission);

  const entries = Object.entries(COMMISSION_SPLIT_BASIS_POINTS) as Array<
    [CommissionComponentKey, number]
  >;
  const denominator = entries.reduce((sum, [, basisPoints]) => sum + basisPoints, 0);
  if (denominator !== COMMISSION_RATE_DENOMINATOR) {
    throw new Error("commission component weights must total 10000 basis points");
  }

  const apportioned = entries.map(([key, basisPoints], order) => {
    const numerator = commission * BigInt(basisPoints);
    return {
      key,
      order,
      amount: numerator / BigInt(denominator),
      remainder: numerator % BigInt(denominator),
    };
  });
  let remaining = commission
    - apportioned.reduce((sum, item) => sum + item.amount, 0n);

  const priority = [...apportioned].sort((left, right) => {
    if (left.remainder === right.remainder) return left.order - right.order;
    return left.remainder > right.remainder ? -1 : 1;
  });
  for (let index = 0; remaining > 0n; index += 1, remaining -= 1n) {
    priority[index].amount += 1n;
  }

  const components = Object.fromEntries(
    apportioned.map(({ key, amount }) => [key, Number(amount)]),
  ) as Record<CommissionComponentKey, number>;
  const allocated = Object.values(components).reduce((sum, amount) => sum + amount, 0);

  if (!Number.isSafeInteger(commissionMinor) || allocated !== commissionMinor) {
    throw new Error("commission component conservation invariant failed");
  }

  return {
    policyVersion: COMMISSION_POLICY_VERSION,
    grossMinor,
    commissionMinor,
    components,
  };
}
