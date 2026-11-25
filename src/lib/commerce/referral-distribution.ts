export type TreeReferralShare = {
  userId: string;
  amountMinor: number;
};

export type EqualReferralShare = {
  merchantId: string;
  amountMinor: number;
};

type Distribution<T> = {
  shares: T[];
  undistributedMinor: number;
};

function validateParticipantIds(ids: readonly string[], label: string): void {
  if (!Array.isArray(ids)) {
    throw new TypeError(`${label} participant ids must be an array`);
  }

  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0 || id.trim() !== id) {
      throw new TypeError("participant ids must be non-empty trimmed strings");
    }
    if (seen.has(id)) {
      throw new Error("participant ids must be distinct");
    }
    seen.add(id);
  }
}

function validatePoolAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("pool amount must be a non-negative safe integer");
  }
}

/**
 * Allocate a vertical referral pool from root to leaf using 1:2:4... weights.
 * Integer remainders are assigned by largest fractional remainder, with
 * root-to-leaf order as the deterministic tie-breaker.
 */
export function distributeReferralTreePool(
  amountMinor: number,
  rootToLeafUserIds: readonly string[],
): Distribution<TreeReferralShare> {
  validatePoolAmount(amountMinor);
  validateParticipantIds(rootToLeafUserIds, "tree");

  if (rootToLeafUserIds.length === 0) {
    return { shares: [], undistributedMinor: amountMinor };
  }

  const weights = rootToLeafUserIds.map((_, index) => 1n << BigInt(index));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n);
  const amount = BigInt(amountMinor);
  const allocations = weights.map((weight, index) => {
    const numerator = amount * weight;
    return {
      userId: rootToLeafUserIds[index],
      amountMinor: Number(numerator / totalWeight),
      remainder: numerator % totalWeight,
      index,
    };
  });

  let remaining = amountMinor - allocations.reduce((sum, item) => sum + item.amountMinor, 0);
  const remainderOrder = [...allocations].sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });

  for (let index = 0; remaining > 0; index += 1, remaining -= 1) {
    remainderOrder[index].amountMinor += 1;
  }

  return {
    shares: allocations.map(({ userId, amountMinor: share }) => ({
      userId,
      amountMinor: share,
    })),
    undistributedMinor: 0,
  };
}

/**
 * Split a transaction-referral pool equally between distinct merchants.
 * Any indivisible minor-unit remainder remains undistributed for the caller
 * to classify as surplus; it is never assigned arbitrarily to a merchant.
 */
export function distributeTransactionReferralPool(
  amountMinor: number,
  eligibleMerchantIds: readonly string[],
): Distribution<EqualReferralShare> {
  validatePoolAmount(amountMinor);
  validateParticipantIds(eligibleMerchantIds, "transaction");

  if (eligibleMerchantIds.length === 0) {
    return { shares: [], undistributedMinor: amountMinor };
  }

  const merchantIds = [...eligibleMerchantIds].sort((a, b) => a.localeCompare(b));
  const eachShare = Math.floor(amountMinor / merchantIds.length);
  const distributedMinor = eachShare * merchantIds.length;

  return {
    shares: merchantIds.map((merchantId) => ({
      merchantId,
      amountMinor: eachShare,
    })),
    undistributedMinor: amountMinor - distributedMinor,
  };
}
