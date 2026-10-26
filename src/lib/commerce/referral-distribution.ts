/**
 * Deterministic apportionment for SWENETR's two distinct referral mechanisms.
 * The input tree must be an already verified, root-to-leaf ancestry snapshot.
 * This module does not resolve attribution, eligibility, returns, or payout state.
 */
function assertPool(poolMinor: number): void {
  if (!Number.isSafeInteger(poolMinor) || poolMinor < 0) {
    throw new RangeError("poolMinor must be a non-negative safe integer");
  }
}
function assertDistinctIds(ids: readonly string[]): void {
  if (ids.some((id) => typeof id !== "string" || !id.trim() || id !== id.trim())) {
    throw new TypeError("participant ids must be non-empty trimmed strings");
  }
  if (new Set(ids).size !== ids.length) {
    throw new TypeError("participant ids must be distinct");
  }
}

export type TreeReferralShare = {
  userId: string;
  depthFromRoot: number;
  weight: bigint;
  amountMinor: number;
};

/**
 * Distributes a fixed tree pool by geometric weights. The verified root-to-leaf
 * list is ordered from oldest/origin ancestor to the account nearest the sale.
 * Each parent weight is half its child's weight. Largest remainder conserves
 * every minor unit; tie order is root-to-leaf, making results deterministic.
 */
export function distributeReferralTreePool(
  poolMinor: number,
  verifiedRootToLeafUserIds: readonly string[],
): { shares: TreeReferralShare[]; undistributedMinor: number } {
  assertPool(poolMinor);
  assertDistinctIds(verifiedRootToLeafUserIds);
  if (verifiedRootToLeafUserIds.length === 0) {
    return { shares: [], undistributedMinor: poolMinor };
  }

  const count = verifiedRootToLeafUserIds.length;
  const weights = verifiedRootToLeafUserIds.map((userId, index) => ({
    userId,
    depthFromRoot: index,
    weight: 1n << BigInt(index),
  }));
  const totalWeight = weights.reduce((sum, item) => sum + item.weight, 0n);
  const parts = weights.map((item) => {
    const numerator = BigInt(poolMinor) * item.weight;
    return {
      ...item,
      amountMinor: Number(numerator / totalWeight),
      remainder: numerator % totalWeight,
    };
  });
  let left = poolMinor - parts.reduce((sum, item) => sum + item.amountMinor, 0);
  const priority = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.depthFromRoot - b.depthFromRoot : a.remainder > b.remainder ? -1 : 1
  );
  for (let i = 0; left > 0; i += 1, left -= 1) priority[i].amountMinor += 1;

  // Exact geometric relation is preserved in weights; minor-unit payouts can
  // differ by one unit only where indivisible currency precision requires it.
  const shares = parts.map(({ userId, depthFromRoot, weight, amountMinor }) => ({
    userId, depthFromRoot, weight, amountMinor,
  }));
  if (shares.reduce((sum, item) => sum + item.amountMinor, 0) !== poolMinor) {
    throw new Error("Referral tree pool conservation invariant failed");
  }
  return { shares, undistributedMinor: 0 };
}

export type EqualReferralShare = { merchantId: string; amountMinor: number };

/** Split transaction-referral pool equally across verified, distinct eligible merchants. */
export function distributeTransactionReferralPool(
  poolMinor: number,
  verifiedEligibleMerchantIds: readonly string[],
): { shares: EqualReferralShare[]; undistributedMinor: number } {
  assertPool(poolMinor);
  assertDistinctIds(verifiedEligibleMerchantIds);
  if (verifiedEligibleMerchantIds.length === 0) {
    return { shares: [], undistributedMinor: poolMinor };
  }
  const sortedIds = [...verifiedEligibleMerchantIds].sort();
  const each = Math.floor(poolMinor / sortedIds.length);
  const shares = sortedIds.map((merchantId) => ({ merchantId, amountMinor: each }));
  const distributed = shares.reduce((sum, item) => sum + item.amountMinor, 0);
  return { shares, undistributedMinor: poolMinor - distributed };
}
