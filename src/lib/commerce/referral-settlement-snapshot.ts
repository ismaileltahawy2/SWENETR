import type { ReferralSettlementAttribution } from "./referral-settlement-attribution";

export type VerifiedReferralSettlementAttribution = Extract<
  ReferralSettlementAttribution,
  { ok: true }
>;

export type ReferralSettlementAttributionSnapshot = {
  schemaVersion: 1;
  allocationId: string;
  orderId: string;
  reserveId: string;
  currency: string;
  ancestry: {
    userIds: string[];
    edgeIds: string[];
    ruleVersions: string[];
  };
  transactionReferral: {
    merchantIds: string[];
    routeIds: string[];
  };
};

function assertIdentity(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(`${name} must be a non-empty trimmed string`);
  }
}

function copyDistinctIdentities(values: readonly string[], name: string): string[] {
  if (!Array.isArray(values)) throw new TypeError(`${name} must be an array`);
  const result = [...values];
  const seen = new Set<string>();
  for (const value of result) {
    assertIdentity(value, name);
    if (seen.has(value)) throw new TypeError(`${name} must not contain duplicate identities`);
    seen.add(value);
  }
  return result;
}

function copyRuleVersions(values: readonly string[]): string[] {
  if (!Array.isArray(values)) throw new TypeError("ancestry.ruleVersions must be an array");
  return values.map((value) => {
    assertIdentity(value, "ancestry.ruleVersions");
    return value;
  });
}

/**
 * Serialize only resolver-produced, verified attribution into the exact
 * versioned shape enforced by migration 0136. This is a pure preparation step:
 * it does not create settlement rows, release reserves, or authorize payout.
 */
export function buildReferralSettlementAttributionSnapshot(
  attribution: VerifiedReferralSettlementAttribution,
): ReferralSettlementAttributionSnapshot {
  assertIdentity(attribution.allocationId, "allocationId");
  assertIdentity(attribution.orderId, "orderId");
  assertIdentity(attribution.reserveId, "reserveId");
  assertIdentity(attribution.currency, "currency");

  for (const [name, amount] of [
    ["allocationReferralShareMinor", attribution.allocationReferralShareMinor],
    ["referralTreeShareMinor", attribution.referralTreeShareMinor],
    ["transactionReferralShareMinor", attribution.transactionReferralShareMinor],
  ] as const) {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new RangeError(`${name} must be a non-negative safe integer`);
    }
  }
  if (
    attribution.referralTreeShareMinor + attribution.transactionReferralShareMinor
      !== attribution.allocationReferralShareMinor
    || !Number.isSafeInteger(attribution.referralTreeShareMinor + attribution.transactionReferralShareMinor)
  ) {
    throw new RangeError("referral snapshot source components must conserve the aggregate referral share");
  }

  const userIds = copyDistinctIdentities(attribution.rootToLeafUserIds, "ancestry.userIds");
  const edgeIds = copyDistinctIdentities(attribution.ancestryEdgeIdsRootToLeaf, "ancestry.edgeIds");
  const ruleVersions = copyRuleVersions(attribution.ancestryRuleVersions);
  const merchantIds = copyDistinctIdentities(attribution.eligibleMerchantIds, "transactionReferral.merchantIds");
  const routeIds = copyDistinctIdentities(attribution.routeIds, "transactionReferral.routeIds");

  if (userIds.length !== edgeIds.length || userIds.length !== ruleVersions.length) {
    throw new RangeError("ancestry snapshot arrays must have equal lengths");
  }
  if (attribution.hasRegistrationAttribution !== (userIds.length > 0)) {
    throw new RangeError("registration-attribution flag must match the verified ancestry snapshot");
  }
  if (attribution.hasTransactionAttribution !== (merchantIds.length > 0)) {
    throw new RangeError("transaction-attribution flag must match the verified route snapshot");
  }
  if ((merchantIds.length === 0) !== (routeIds.length === 0)) {
    throw new RangeError("transaction-referral merchant and route evidence must either both be present or both be empty");
  }

  return {
    schemaVersion: 1,
    allocationId: attribution.allocationId,
    orderId: attribution.orderId,
    reserveId: attribution.reserveId,
    currency: attribution.currency,
    ancestry: { userIds, edgeIds, ruleVersions },
    transactionReferral: { merchantIds, routeIds },
  };
}

/** Stable JSON property order for the immutable database snapshot column. */
export function serializeReferralSettlementAttributionSnapshot(
  attribution: VerifiedReferralSettlementAttribution,
): string {
  return JSON.stringify(buildReferralSettlementAttributionSnapshot(attribution));
}
