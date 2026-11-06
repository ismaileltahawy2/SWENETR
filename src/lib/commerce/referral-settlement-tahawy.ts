import { distributeReferralTreePoolTahawy } from "./referral-distribution";
import type { ReferralSettlementPlan } from "./referral-settlement-plan";
import type { ReferralSettlementAttributionSnapshot } from "./referral-settlement-snapshot";

export type ReferralTreeTahawyBeneficiary = {
  userId: string;
  amountTahawy: bigint;
};

export type ReferralTreeTahawyPlan = {
  poolTahawy: bigint;
  customerSideTahawy: bigint;
  merchantSideTahawy: bigint;
  beneficiaries: ReferralTreeTahawyBeneficiary[];
  fractionalRemainderTahawy: bigint;
  unearnedTahawy: bigint;
  surplusReason: "fractional_settlement_remainder" | "confirmed_unearned" | null;
};

/**
 * Distribute the exact immutable merchant-only TAHAWY tree component,
 * independently from rounded minor-unit rewards. The path split and geometric
 * weights mirror the approved 1:2:4:... referral rule. Customer ancestry and
 * customer TAHAWY entitlements fail closed. Integer remainders remain in the
 * separate TAHAWY surplus ledger and are never rounded into a beneficiary reward.
 */
export function buildReferralTreeTahawyPlan(input: {
  poolTahawy: bigint;
  plan: Pick<ReferralSettlementPlan, "customerTreeShareMinor" | "customerTreeRewards" | "merchantTreeShareMinor" | "treeSurplusMinor" | "merchantTreePaths" | "treeBeneficiaryAggregates">;
  snapshot: ReferralSettlementAttributionSnapshot;
}): ReferralTreeTahawyPlan {
  const { poolTahawy, plan, snapshot } = input;
  if (typeof poolTahawy !== "bigint" || poolTahawy < 0n) {
    throw new RangeError("poolTahawy must be a non-negative bigint");
  }
  if (plan.customerTreeShareMinor !== 0 || plan.customerTreeRewards.length !== 0
    || snapshot.ancestry.userIds.length !== 0
    || snapshot.ancestry.edgeIds.length !== 0
    || snapshot.ancestry.ruleVersions.length !== 0
    || plan.treeBeneficiaryAggregates.some((aggregate) =>
      aggregate.pathContributions.some((path) => path.pathKind !== "merchant" || path.merchantId === null),
    )) {
    throw new RangeError("customer referral ancestry and TAHAWY entitlements are not eligible");
  }

  const merchantPaths = plan.merchantTreePaths;
  const hasMerchant = merchantPaths.length > 0;
  const customerSideTahawy = 0n;
  const merchantSideTahawy = hasMerchant ? poolTahawy : 0n;
  let fractionalRemainderTahawy = 0n;
  const unearnedTahawy = hasMerchant ? 0n : poolTahawy;

  const amountsByPath = new Map<string, bigint>();
  const beneficiaryTotals = new Map<string, bigint>();
  const addPath = (
    merchantId: string,
    userIds: readonly string[],
    pathPool: bigint,
  ) => {
    const distributed = distributeReferralTreePoolTahawy(pathPool, userIds);
    if (distributed.undistributedTahawy !== 0n) {
      throw new Error("non-empty verified TAHAWY path unexpectedly left an undistributed amount");
    }
    for (const share of distributed.shares) {
      const key = JSON.stringify(["merchant", merchantId, share.userId, share.depthFromRoot]);
      amountsByPath.set(key, share.amountTahawy);
      beneficiaryTotals.set(share.userId, (beneficiaryTotals.get(share.userId) ?? 0n) + share.amountTahawy);
    }
  };

  if (hasMerchant) {
    const eachPathTahawy = merchantSideTahawy / BigInt(merchantPaths.length);
    fractionalRemainderTahawy += merchantSideTahawy - eachPathTahawy * BigInt(merchantPaths.length);
    for (const path of merchantPaths) {
      const ancestry = snapshot.merchantAncestries.find((item) => item.merchantId === path.merchantId);
      if (!ancestry || ancestry.userIds.length === 0) {
        throw new RangeError("merchant tree plan path must exist in the immutable attribution snapshot");
      }
      addPath(path.merchantId, ancestry.userIds, eachPathTahawy);
    }
  }

  const expectedPathKeys = new Set<string>();
  for (const aggregate of plan.treeBeneficiaryAggregates) {
    for (const contribution of aggregate.pathContributions) {
      expectedPathKeys.add(JSON.stringify([
        contribution.pathKind,
        contribution.merchantId ?? "",
        aggregate.userId,
        contribution.depthFromRoot,
      ]));
    }
  }
  if (expectedPathKeys.size !== amountsByPath.size
    || [...expectedPathKeys].some((key) => !amountsByPath.has(key))) {
    throw new RangeError("exact TAHAWY path distribution must match every minor-unit tree evidence path");
  }

  const beneficiaries = [...beneficiaryTotals.entries()]
    .map(([userId, amountTahawy]) => ({ userId, amountTahawy }))
    .sort((a, b) => a.userId.localeCompare(b.userId));

  for (const aggregate of plan.treeBeneficiaryAggregates) {
    const exactAmount = aggregate.pathContributions.reduce((sum, contribution) => {
      const key = JSON.stringify([
        contribution.pathKind,
        contribution.merchantId ?? "",
        aggregate.userId,
        contribution.depthFromRoot,
      ]);
      return sum + (amountsByPath.get(key) ?? 0n);
    }, 0n);
    if (exactAmount !== (beneficiaryTotals.get(aggregate.userId) ?? 0n)) {
      throw new Error("aggregate TAHAWY amount differs from its exact independent path amounts");
    }
    if (aggregate.totalAmountMinor > 0 && exactAmount === 0n) {
      throw new RangeError("positive minor-unit tree entitlement cannot be persisted with zero TAHAWY");
    }
  }

  const accounted = beneficiaries.reduce((sum, item) => sum + item.amountTahawy, 0n)
    + fractionalRemainderTahawy + unearnedTahawy;
  if (accounted !== poolTahawy) {
    throw new Error("exact TAHAWY tree pool conservation invariant failed");
  }

  return {
    poolTahawy,
    customerSideTahawy,
    merchantSideTahawy,
    beneficiaries,
    fractionalRemainderTahawy,
    unearnedTahawy,
    surplusReason: unearnedTahawy > 0n
      ? "confirmed_unearned"
      : fractionalRemainderTahawy > 0n ? "fractional_settlement_remainder" : null,
  };
}
