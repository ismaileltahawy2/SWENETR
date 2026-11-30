export type TreeReferralShare = {
  userId: string;
  amountMinor: number;
};

export type EqualReferralShare = {
  merchantId: string;
  amountMinor: number;
};

export type ReferralPoolDistribution<TShare> = {
  shares: TShare[];
  undistributedMinor: number;
};

function assertPoolAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("amountMinor must be a non-negative safe integer");
  }
}

function assertParticipantIds(ids: readonly string[]): void {
  if (ids.some((id) => typeof id !== "string" || id.length === 0 || id.trim() !== id)) {
    throw new TypeError("participant ids must be non-empty trimmed strings");
  }
  if (new Set(ids).size !== ids.length) {
    throw new TypeError("participant ids must be distinct");
  }
}

/**
 * Distributes the vertical referral pool along a verified root-to-leaf chain.
 * The nearest ancestor receives the greatest weight; each step from root
 * toward the referred account doubles the preceding weight (1:2:4:8 for four ancestors).
 * Integer remainders are assigned by largest fractional remainder, with
 * root-to-leaf order as the deterministic tie-breaker.
 */
export function distributeReferralTreePool(
  amountMinor: number,
  rootToLeafUserIds: readonly string[],
): ReferralPoolDistribution<TreeReferralShare> {
  assertPoolAmount(amountMinor);
  assertParticipantIds(rootToLeafUserIds);

  if (rootToLeafUserIds.length === 0 || amountMinor === 0) {
    return {
      shares: rootToLeafUserIds.map((userId) => ({ userId, amountMinor: 0 })),
      undistributedMinor: rootToLeafUserIds.length === 0 ? amountMinor : 0,
    };
  }

  const count = rootToLeafUserIds.length;
  const weights = rootToLeafUserIds.map((_, index) => 1n << BigInt(index));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n);
  const pool = BigInt(amountMinor);
  const allocations = weights.map((weight, index) => {
    const numerator = pool * weight;
    return {
      index,
      amount: numerator / totalWeight,
      remainder: numerator % totalWeight,
    };
  });

  let remaining = pool - allocations.reduce((sum, item) => sum + item.amount, 0n);
  const remainderOrder = [...allocations].sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (let index = 0; remaining > 0n; index += 1, remaining -= 1n) {
    remainderOrder[index].amount += 1n;
  }

  return {
    shares: allocations.map((item) => ({
      userId: rootToLeafUserIds[item.index],
      amountMinor: Number(item.amount),
    })),
    undistributedMinor: 0,
  };
}

/**
 * Divides the horizontal transaction-referral pool equally among distinct,
 * verified merchants. Any indivisible minor-unit remainder remains surplus;
 * it is never redirected to another referral component.
 */
export function distributeTransactionReferralPool(
  amountMinor: number,
  eligibleMerchantIds: readonly string[],
): ReferralPoolDistribution<EqualReferralShare> {
  assertPoolAmount(amountMinor);
  assertParticipantIds(eligibleMerchantIds);

  if (eligibleMerchantIds.length === 0) {
    return { shares: [], undistributedMinor: amountMinor };
  }

  const count = eligibleMerchantIds.length;
  const baseShare = Math.floor(amountMinor / count);
  const distributedMinor = baseShare * count;

  return {
    shares: [...eligibleMerchantIds]
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((merchantId) => ({ merchantId, amountMinor: baseShare })),
    undistributedMinor: amountMinor - distributedMinor,
  };
}
