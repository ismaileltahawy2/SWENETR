import {
  distributeRegistrationReferralMinor,
  distributeRegistrationReferralTahawy,
  REGISTRATION_TREE_RULE_V1,
} from "./registration-referral-weighting";

/**
 * Compatibility facade for legacy callers that do not carry an order-bound
 * version. These exports remain pinned to v1; new order/reward settlement code
 * must use the persisted version through the versioned weighting planner.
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

/** Historical compatibility API: root-to-leaf v1 weights remain 1:2:4. */
export function distributeReferralTreePool(
  poolMinor: number,
  verifiedRootToLeafUserIds: readonly string[],
): { shares: TreeReferralShare[]; undistributedMinor: number } {
  assertPool(poolMinor);
  assertDistinctIds(verifiedRootToLeafUserIds);
  return distributeRegistrationReferralMinor(poolMinor, verifiedRootToLeafUserIds, REGISTRATION_TREE_RULE_V1);
}

export type EqualReferralShare = { merchantId: string; amountMinor: number };

/** Horizontal transaction-referral pool: equal shares, independent of tree weights. */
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

export type TreeReferralTahawyShare = {
  userId: string;
  depthFromRoot: number;
  weight: bigint;
  amountTahawy: bigint;
};

/** Historical compatibility API: exact TAHAWY v1 root-to-leaf weights 1:2:4. */
export function distributeReferralTreePoolTahawy(
  poolTahawy: bigint,
  verifiedRootToLeafUserIds: readonly string[],
): { shares: TreeReferralTahawyShare[]; undistributedTahawy: bigint } {
  const result = distributeRegistrationReferralTahawy(
    poolTahawy, verifiedRootToLeafUserIds, REGISTRATION_TREE_RULE_V1,
  );
  return {
    shares: result.shares.map(({ userId, depthFromRoot, weight, amount }) => ({
      userId, depthFromRoot, weight, amountTahawy: amount,
    })),
    undistributedTahawy: result.undistributedTahawy,
  };
}
