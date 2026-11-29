export type TreeReferralShare = {
  userId: string;
  depthFromRoot: number;
  weight: bigint;
  amountMinor: number;
};

export type TreeReferralTahawyShare = {
  userId: string;
  depthFromRoot: number;
  weight: bigint;
  amountTahawy: bigint;
};

export type EqualReferralShare = {
  merchantId: string;
  amountMinor: number;
};

function assertPool(poolMinor: number): void {
  if (!Number.isSafeInteger(poolMinor) || poolMinor < 0) {
    throw new RangeError("poolMinor must be a non-negative safe integer");
  }
}

function assertParticipants(ids: readonly string[]): void {
  if (ids.some((id) => typeof id !== "string" || !id.trim() || id !== id.trim())) {
    throw new TypeError("participant ids must be non-empty trimmed strings");
  }
  if (new Set(ids).size !== ids.length) {
    throw new TypeError("participant ids must be distinct");
  }
}

/**
 * Registration-referral distribution uses the approved root-to-leaf geometric
 * weights 1:2:4. Integer minor units are apportioned exactly with the largest
 * remainder method; ties are resolved from root to leaf.
 *
 * Horizontal transaction referrals are intentionally handled by the separate
 * equal-share function below and never use these vertical weights.
 */
export function distributeReferralTreePool(
  poolMinor: number,
  verifiedRootToLeafUserIds: readonly string[],
): { shares: TreeReferralShare[]; undistributedMinor: number } {
  assertPool(poolMinor);
  assertParticipants(verifiedRootToLeafUserIds);

  if (verifiedRootToLeafUserIds.length === 0 || verifiedRootToLeafUserIds.length > 3) {
    // The approved vertical weights stop at 1:2:4. Never invent a fourth
    // level (for example 1:2:4:8); leave an unconfirmed deeper path unallocated.
    return { shares: [], undistributedMinor: poolMinor };
  }

  const rows = verifiedRootToLeafUserIds.map((userId, depthFromRoot) => ({
    userId,
    depthFromRoot,
    weight: 1n << BigInt(depthFromRoot),
  }));
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0n);
  const apportioned = rows.map((row) => {
    const numerator = BigInt(poolMinor) * row.weight;
    return {
      ...row,
      amount: numerator / totalWeight,
      remainder: numerator % totalWeight,
    };
  });

  let remaining = BigInt(poolMinor)
    - apportioned.reduce((sum, row) => sum + row.amount, 0n);
  const priority = [...apportioned].sort((left, right) => {
    if (left.remainder === right.remainder) {
      return left.depthFromRoot - right.depthFromRoot;
    }
    return left.remainder > right.remainder ? -1 : 1;
  });

  for (let index = 0; remaining > 0n; index += 1, remaining -= 1n) {
    priority[index].amount += 1n;
  }

  const shares = apportioned.map(({ userId, depthFromRoot, weight, amount }) => ({
    userId,
    depthFromRoot,
    weight,
    amountMinor: Number(amount),
  }));
  const distributed = shares.reduce((sum, share) => sum + share.amountMinor, 0);

  if (!Number.isSafeInteger(distributed) || distributed !== poolMinor) {
    throw new Error("registration referral pool conservation invariant failed");
  }

  return { shares, undistributedMinor: 0 };
}

/** Horizontal transaction referrals divide the separate pool equally. */
export function distributeTransactionReferralPool(
  poolMinor: number,
  verifiedEligibleMerchantIds: readonly string[],
): { shares: EqualReferralShare[]; undistributedMinor: number } {
  assertPool(poolMinor);
  assertParticipants(verifiedEligibleMerchantIds);

  if (verifiedEligibleMerchantIds.length === 0) {
    return { shares: [], undistributedMinor: poolMinor };
  }

  const sortedIds = [...verifiedEligibleMerchantIds].sort();
  const each = Math.floor(poolMinor / sortedIds.length);
  const shares = sortedIds.map((merchantId) => ({ merchantId, amountMinor: each }));
  const distributed = shares.reduce((sum, share) => sum + share.amountMinor, 0);

  return { shares, undistributedMinor: poolMinor - distributed };
}

/** Exact TAHAWY equivalent of the same root-to-leaf 1:2:4 rule. */
export function distributeReferralTreePoolTahawy(
  poolTahawy: bigint,
  verifiedRootToLeafUserIds: readonly string[],
): { shares: TreeReferralTahawyShare[]; undistributedTahawy: bigint } {
  if (typeof poolTahawy !== "bigint" || poolTahawy < 0n) {
    throw new RangeError("poolTahawy must be a non-negative bigint");
  }
  assertParticipants(verifiedRootToLeafUserIds);

  if (verifiedRootToLeafUserIds.length === 0 || verifiedRootToLeafUserIds.length > 3) {
    // Match the live-currency policy: no unapproved fourth tier is calculated.
    return { shares: [], undistributedTahawy: poolTahawy };
  }

  const rows = verifiedRootToLeafUserIds.map((userId, depthFromRoot) => ({
    userId,
    depthFromRoot,
    weight: 1n << BigInt(depthFromRoot),
  }));
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0n);
  const apportioned = rows.map((row) => {
    const numerator = poolTahawy * row.weight;
    return { ...row, amount: numerator / totalWeight, remainder: numerator % totalWeight };
  });
  let remaining = poolTahawy - apportioned.reduce((sum, row) => sum + row.amount, 0n);
  const priority = [...apportioned].sort((left, right) => {
    if (left.remainder === right.remainder) return left.depthFromRoot - right.depthFromRoot;
    return left.remainder > right.remainder ? -1 : 1;
  });
  for (let index = 0; remaining > 0n; index += 1, remaining -= 1n) {
    priority[index].amount += 1n;
  }

  return {
    shares: apportioned.map(({ userId, depthFromRoot, weight, amount }) => ({
      userId, depthFromRoot, weight, amountTahawy: amount,
    })),
    undistributedTahawy: 0n,
  };
}
