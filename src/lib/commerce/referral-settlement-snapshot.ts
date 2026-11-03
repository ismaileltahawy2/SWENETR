import type { ReferralSettlementAttribution } from "./referral-settlement-attribution";

export type VerifiedReferralSettlementAttribution = Extract<
  ReferralSettlementAttribution,
  { ok: true }
>;

export type ReferralSettlementAttributionSnapshot = {
  schemaVersion: 2;
  allocationId: string;
  orderId: string;
  reserveId: string;
  currency: string;
  ancestry: {
    userIds: string[];
    edgeIds: string[];
    ruleVersions: string[];
  };
  sellerMerchantId: string | null;
  merchantAncestries: Array<{
    merchantId: string;
    userIds: string[];
    edgeIds: string[];
    ruleVersions: string[];
  }>;
  transactionReferral: {
    /** Receiving-role summary retained for compatibility with schema v2 evidence. */
    merchantIds: string[];
    /** Owner-approved equal-share cohort: distinct original + receiving merchants. */
    beneficiaryMerchantIds: string[];
    routeIds: string[];
    routeParticipants: Array<{
      evidenceId: string;
      routeId: string;
      orderSnapshotId: string;
      chainId: string;
      hopId: string;
      sequenceNo: number;
      orderId: string;
      allocationId: string;
      originalMerchantId: string;
      receivingMerchantId: string;
      attemptNo: number;
    }>;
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
 * versioned shape enforced by migration 0137. This is a pure preparation step:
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
  if (attribution.sellerMerchantId !== null) assertIdentity(attribution.sellerMerchantId, "sellerMerchantId");
  if (!Array.isArray(attribution.merchantAncestries)) {
    throw new TypeError("merchantAncestries must be an array");
  }
  const merchantAncestries = attribution.merchantAncestries.map((ancestry) => {
    assertIdentity(ancestry.merchantId, "merchantAncestries.merchantId");
    const userIds = copyDistinctIdentities(ancestry.rootToLeafUserIds, "merchantAncestries.userIds");
    const edgeIds = copyDistinctIdentities(ancestry.edgeIdsRootToLeaf, "merchantAncestries.edgeIds");
    const ruleVersions = copyRuleVersions(ancestry.ruleVersions);
    if (userIds.length !== edgeIds.length || userIds.length !== ruleVersions.length) {
      throw new RangeError("each merchant ancestry snapshot must have aligned user, edge, and rule-version arrays");
    }
    return { merchantId: ancestry.merchantId, userIds, edgeIds, ruleVersions };
  });
  const merchantAncestryIds = merchantAncestries.map((ancestry) => ancestry.merchantId);
  if (new Set(merchantAncestryIds).size !== merchantAncestryIds.length) {
    throw new TypeError("merchant ancestry snapshots must have distinct merchant IDs");
  }
  const routeIds = copyDistinctIdentities(attribution.routeIds, "transactionReferral.routeIds");
  if (!Array.isArray(attribution.routeParticipants)) {
    throw new TypeError("transactionReferral.routeParticipants must be an array");
  }
  const routeParticipants = attribution.routeParticipants.map((participant) => {
    if (typeof participant !== "object" || participant === null || Array.isArray(participant)) {
      throw new TypeError("transactionReferral.routeParticipants entries must be objects");
    }
    for (const [key, value] of Object.entries({
      evidenceId: participant.evidenceId,
      routeId: participant.routeId,
      orderSnapshotId: participant.orderSnapshotId,
      chainId: participant.chainId,
      hopId: participant.hopId,
      orderId: participant.orderId,
      allocationId: participant.allocationId,
      originalMerchantId: participant.originalMerchantId,
      receivingMerchantId: participant.receivingMerchantId,
    })) assertIdentity(value, `transactionReferral.routeParticipants.${key}`);
    if (participant.originalMerchantId === participant.receivingMerchantId) {
      throw new RangeError("route participant original and receiving merchants must differ");
    }
    if (!Number.isSafeInteger(participant.attemptNo) || participant.attemptNo < 1 || participant.attemptNo > 3) {
      throw new RangeError("route participant attemptNo must be an integer from 1 through 3");
    }
    if (!Number.isSafeInteger(participant.sequenceNo) || participant.sequenceNo < 1 || participant.sequenceNo > 3
      || participant.sequenceNo !== participant.attemptNo || participant.hopId !== participant.routeId) {
      throw new RangeError("route participant explicit hop identity must match the legacy routeId/attemptNo projection");
    }
    return {
      evidenceId: participant.evidenceId,
      routeId: participant.routeId,
      orderSnapshotId: participant.orderSnapshotId,
      chainId: participant.chainId,
      hopId: participant.hopId,
      orderId: participant.orderId,
      allocationId: participant.allocationId,
      originalMerchantId: participant.originalMerchantId,
      receivingMerchantId: participant.receivingMerchantId,
      attemptNo: participant.attemptNo,
      sequenceNo: participant.sequenceNo,
    };
  });

  if (userIds.length !== edgeIds.length || userIds.length !== ruleVersions.length) {
    throw new RangeError("ancestry snapshot arrays must have equal lengths");
  }
  if (attribution.hasRegistrationAttribution !== (userIds.length > 0)) {
    throw new RangeError("customer registration-attribution flag must match the verified ancestry snapshot");
  }
  const merchantIds = [...new Set(routeParticipants.map((participant) => participant.receivingMerchantId))].sort();
  const beneficiaryMerchantIds = [...new Set(routeParticipants.flatMap((participant) => [
    participant.originalMerchantId,
    participant.receivingMerchantId,
  ]))].sort();
  const eligibleMerchantIds = copyDistinctIdentities(
    attribution.eligibleMerchantIds,
    "transactionReferral.beneficiaryMerchantIds",
  ).sort();
  const expectedMerchantAncestryIds = beneficiaryMerchantIds.length > 0
    ? beneficiaryMerchantIds
    : attribution.sellerMerchantId === null ? [] : [attribution.sellerMerchantId];
  if (JSON.stringify([...merchantAncestryIds].sort()) !== JSON.stringify([...expectedMerchantAncestryIds].sort())) {
    throw new RangeError("merchant ancestry snapshots must cover every distinct horizontal merchant, or the fulfilled seller when no route exists");
  }
  const hasMerchantAncestry = merchantAncestries.some((ancestry) => ancestry.userIds.length > 0);
  if (attribution.hasMerchantRegistrationAttribution !== hasMerchantAncestry) {
    throw new RangeError("merchant registration-attribution flag must match the verified merchant ancestry snapshots");
  }
  if (beneficiaryMerchantIds.length > 0 && attribution.sellerMerchantId !== null
    && !beneficiaryMerchantIds.includes(attribution.sellerMerchantId)) {
    throw new RangeError("fulfilled seller must appear in the verified horizontal merchant cohort");
  }
  if (JSON.stringify(eligibleMerchantIds) !== JSON.stringify(beneficiaryMerchantIds)) {
    throw new RangeError("transaction-referral beneficiaries must equal the distinct original and receiving merchants in verified route evidence");
  }
  if (attribution.hasTransactionAttribution !== (beneficiaryMerchantIds.length > 0)) {
    throw new RangeError("transaction-attribution flag must match the verified route beneficiary snapshot");
  }
  if ((merchantIds.length === 0) !== (routeIds.length === 0)
    || (routeIds.length === 0) !== (routeParticipants.length === 0)) {
    throw new RangeError("transaction-referral merchant, route, and participant evidence must either all be present or all be empty");
  }
  const evidenceIds = routeParticipants.map((participant) => participant.evidenceId);
  if (new Set(evidenceIds).size !== evidenceIds.length) {
    throw new TypeError("transaction-referral route participant evidence IDs must be unique");
  }
  const sequenceNumbers = routeParticipants.map((participant) => participant.sequenceNo);
  if (new Set(sequenceNumbers).size !== sequenceNumbers.length
    || sequenceNumbers.some((sequenceNo, index) => sequenceNo !== index + 1)) {
    throw new RangeError("transaction-referral hop evidence must be contiguous and ordered from sequence one");
  }
  if (routeParticipants.some((participant) =>
    participant.orderId !== attribution.orderId
    || participant.allocationId !== attribution.allocationId
    || participant.hopId !== participant.routeId
    || participant.sequenceNo !== participant.attemptNo
  )) {
    throw new RangeError("transaction-referral participant identities must match the settlement source and explicit hop contract");
  }
  if (routeParticipants.length > 0) {
    const snapshotId = routeParticipants[0].orderSnapshotId;
    const chainId = routeParticipants[0].chainId;
    if (routeParticipants.some((participant) =>
      participant.orderSnapshotId !== snapshotId || participant.chainId !== chainId
    )) {
      throw new RangeError("transaction-referral participants must belong to one immutable order snapshot and route chain");
    }
  }
  const participantRouteIds = [...new Set(routeParticipants.map((participant) => participant.routeId))].sort();
  const participantMerchantIds = [...new Set(routeParticipants.map((participant) => participant.receivingMerchantId))].sort();
  if (JSON.stringify(participantRouteIds) !== JSON.stringify([...routeIds].sort())
    || JSON.stringify(participantMerchantIds) !== JSON.stringify([...merchantIds].sort())) {
    throw new RangeError("transaction-referral summary identities must match role-specific route participant evidence");
  }

  return {
    schemaVersion: 2,
    allocationId: attribution.allocationId,
    orderId: attribution.orderId,
    reserveId: attribution.reserveId,
    currency: attribution.currency,
    ancestry: { userIds, edgeIds, ruleVersions },
    sellerMerchantId: attribution.sellerMerchantId,
    merchantAncestries,
    transactionReferral: { merchantIds, beneficiaryMerchantIds, routeIds, routeParticipants },
  };
}

/** Stable JSON property order for the immutable database snapshot column. */
export function serializeReferralSettlementAttributionSnapshot(
  attribution: VerifiedReferralSettlementAttribution,
): string {
  return JSON.stringify(buildReferralSettlementAttributionSnapshot(attribution));
}
