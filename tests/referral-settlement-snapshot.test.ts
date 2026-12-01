import { expect, test } from "bun:test";
import { resolveVerifiedReferralAncestry } from "../src/lib/commerce/referral-ancestry-resolver";
import {
  buildReferralSettlementAttributionSnapshot,
  serializeReferralSettlementAttributionSnapshot,
  type VerifiedReferralSettlementAttribution,
} from "../src/lib/commerce/referral-settlement-snapshot";

function attribution(
  overrides: Partial<VerifiedReferralSettlementAttribution> = {},
): VerifiedReferralSettlementAttribution {
  return {
    ok: true,
    allocationId: "allocation-1",
    orderId: "order-1",
    reserveId: "reserve-1",
    currency: "EGP",
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    sellerMerchantId: "merchant-c",
    merchantAncestry: {
      userIds: ["seller-root"],
      edgeIds: ["edge-seller"],
      ruleVersions: ["tree-v1"],
    },
    merchantAncestries: [
      { merchantId: "merchant-b", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
      { merchantId: "merchant-c", rootToLeafUserIds: ["seller-root"], edgeIdsRootToLeaf: ["edge-seller"], ruleVersions: ["tree-v1"] },
      { merchantId: "origin-merchant", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
    ],
    eligibleMerchantIds: ["origin-merchant", "merchant-b"],
    routeIds: ["route-1", "route-2"],
    routeParticipants: [
      { evidenceId: "evidence-1", fulfillmentEvidenceId: "fulfillment-evidence-1", orderSnapshotId: "snapshot-route-1", chainId: "chain-fixture", hopId: "route-1", sequenceNo: 1, routeId: "route-1", legacyRouteId: "legacy-route-1", orderId: "order-a", allocationId: "allocation-a", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", sourceProductId: "origin-product", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 1 },
      { evidenceId: "evidence-2", fulfillmentEvidenceId: "fulfillment-evidence-2", orderSnapshotId: "snapshot-route-2", chainId: "chain-fixture", hopId: "route-2", sequenceNo: 2, routeId: "route-2", legacyRouteId: "legacy-route-2", orderId: "order-b", allocationId: "allocation-b", originalMerchantId: "merchant-b", receivingMerchantId: "merchant-c", sourceProductId: "receiver-product-b", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 2 },
    ],
    hasRegistrationAttribution: false,
    hasMerchantRegistrationAttribution: true,
    hasTransactionAttribution: true,
    ...overrides,
  };
}

test("builds the exact versioned attribution snapshot from resolver output", () => {
  const source = attribution();
  const snapshot = buildReferralSettlementAttributionSnapshot(source);

  expect(snapshot).toEqual({
    schemaVersion: 2,
    allocationId: "allocation-1",
    orderId: "order-1",
    reserveId: "reserve-1",
    currency: "EGP",
    ancestry: {
      userIds: [],
      edgeIds: [],
      ruleVersions: [],
    },
    sellerMerchantId: "merchant-c",
    merchantAncestry: { userIds: ["seller-root"], edgeIds: ["edge-seller"], ruleVersions: ["tree-v1"] },
    merchantAncestries: [
      { merchantId: "merchant-b", userIds: [], edgeIds: [], ruleVersions: [] },
      { merchantId: "merchant-c", userIds: ["seller-root"], edgeIds: ["edge-seller"], ruleVersions: ["tree-v1"] },
      { merchantId: "origin-merchant", userIds: [], edgeIds: [], ruleVersions: [] },
    ],
    transactionReferral: {
      merchantIds: ["merchant-b", "merchant-c"],
      beneficiaryMerchantIds: ["merchant-b", "origin-merchant"],
      routeIds: ["route-1", "route-2"],
      routeParticipants: [
        { evidenceId: "evidence-1", fulfillmentEvidenceId: "fulfillment-evidence-1", orderSnapshotId: "snapshot-route-1", chainId: "chain-fixture", hopId: "route-1", sequenceNo: 1, routeId: "route-1", legacyRouteId: "legacy-route-1", orderId: "order-a", allocationId: "allocation-a", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", sourceProductId: "origin-product", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 1 },
        { evidenceId: "evidence-2", fulfillmentEvidenceId: "fulfillment-evidence-2", orderSnapshotId: "snapshot-route-2", chainId: "chain-fixture", hopId: "route-2", sequenceNo: 2, routeId: "route-2", legacyRouteId: "legacy-route-2", orderId: "order-b", allocationId: "allocation-b", originalMerchantId: "merchant-b", receivingMerchantId: "merchant-c", sourceProductId: "receiver-product-b", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 2 },
      ],
    },
  });
  expect(serializeReferralSettlementAttributionSnapshot(source)).toBe(JSON.stringify(snapshot));
  expect(source.rootToLeafUserIds).toEqual([]);
});



test("allows the entitlement-eligible beneficiary subset while retaining every source hop", () => {
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution({
    eligibleMerchantIds: ["origin-merchant"],
    hasTransactionAttribution: true,
  }));
  expect(snapshot.transactionReferral.beneficiaryMerchantIds).toEqual(["origin-merchant"]);
  expect(snapshot.transactionReferral.routeParticipants).toHaveLength(2);
});

test("retains route evidence but permits an empty beneficiary cohort after all source merchants reach the cap", () => {
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution({
    eligibleMerchantIds: [],
    hasTransactionAttribution: false,
  }));
  expect(snapshot.transactionReferral.beneficiaryMerchantIds).toEqual([]);
  expect(snapshot.transactionReferral.routeParticipants).toHaveLength(2);
});

test("projects the fulfilled seller ancestry into the singular database guard shape", () => {
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution());
  expect(snapshot.merchantAncestry).toEqual({
    userIds: ["seller-root"],
    edgeIds: ["edge-seller"],
    ruleVersions: ["tree-v1"],
  });
});

test("rejects customer ancestry resolver output from the referral settlement snapshot", () => {
  const ancestry = resolveVerifiedReferralAncestry("customer", [
    {
      id: "edge-customer",
      parent_user_id: "middle",
      child_user_id: "customer",
      status: "verified",
      rule_version: "tree-v1",
    },
    {
      id: "edge-middle",
      parent_user_id: "root",
      child_user_id: "middle",
      status: "verified",
      rule_version: "tree-v1",
    },
  ]);
  if (!ancestry.ok) throw new Error("Expected verified ancestry fixture.");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    rootToLeafUserIds: ancestry.rootToLeafUserIds,
    ancestryEdgeIdsRootToLeaf: ancestry.edgeIdsRootToLeaf,
    ancestryRuleVersions: ancestry.ruleVersions,
    hasRegistrationAttribution: true,
  }))).toThrow("customer registration ancestry must be excluded");
});

test("allows absent attribution as explicit empty arrays", () => {
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution({
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    eligibleMerchantIds: [],
    routeIds: [],
    routeParticipants: [],
    hasRegistrationAttribution: false,
    sellerMerchantId: null,
    merchantAncestries: [],
    hasMerchantRegistrationAttribution: false,
    hasTransactionAttribution: false,
  }));

  expect(snapshot.ancestry).toEqual({ userIds: [], edgeIds: [], ruleVersions: [] });
  expect(snapshot.merchantAncestry).toEqual({ userIds: [], edgeIds: [], ruleVersions: [] });
  expect(snapshot.merchantAncestries).toEqual([]);
  expect(snapshot.transactionReferral).toEqual({ merchantIds: [], beneficiaryMerchantIds: [], routeIds: [], routeParticipants: [] });
});

test("rejects mismatched ancestry array lengths and incomplete transaction evidence", () => {
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    ancestryEdgeIdsRootToLeaf: ["edge-root"],
  }))).toThrow("ancestry snapshot arrays must have equal lengths");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    routeIds: [],
  }))).toThrow("transaction-referral merchant, route, and participant evidence");
});

test("rejects attribution flags that disagree with the resolver evidence arrays", () => {
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    hasRegistrationAttribution: true,
  }))).toThrow("customer registration ancestry must be excluded");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    hasMerchantRegistrationAttribution: false,
  }))).toThrow("merchant registration-attribution flag");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    hasTransactionAttribution: false,
  }))).toThrow("transaction-attribution flag");
});

test("rejects duplicate, whitespace, and malformed identities", () => {
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    eligibleMerchantIds: ["merchant-b", "merchant-b"],
  }))).toThrow("duplicate identities");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    routeIds: ["route-1", " route-2"],
  }))).toThrow("non-empty trimmed string");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    reserveId: " ",
  }))).toThrow("non-empty trimmed string");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    ancestryRuleVersions: ["tree-v1", " tree-v1"],
  }))).toThrow("non-empty trimmed string");
});

test("rejects role evidence that is incomplete, duplicated, or inconsistent with summary arrays", () => {
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    routeIds: [],
    routeParticipants: [],
    merchantAncestries: [{
      merchantId: "merchant-c",
      rootToLeafUserIds: ["seller-root"],
      edgeIdsRootToLeaf: ["edge-seller"],
      ruleVersions: ["tree-v1"],
    }],
    eligibleMerchantIds: [],
    hasTransactionAttribution: false,
  }))).not.toThrow();

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    eligibleMerchantIds: ["origin-merchant"],
    routeParticipants: [
      { evidenceId: "evidence-1", fulfillmentEvidenceId: "fulfillment-evidence-1", orderSnapshotId: "snapshot-route-1", chainId: "chain-fixture", hopId: "route-1", sequenceNo: 1, routeId: "route-1", legacyRouteId: "legacy-route-1", orderId: "order-a", allocationId: "allocation-a", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", sourceProductId: "origin-product", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 1 },
      { evidenceId: "evidence-1", fulfillmentEvidenceId: "fulfillment-evidence-1", orderSnapshotId: "snapshot-route-2", chainId: "chain-fixture", hopId: "route-2", sequenceNo: 2, routeId: "route-2", legacyRouteId: "legacy-route-2", orderId: "order-b", allocationId: "allocation-b", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-c", sourceProductId: "receiver-product-b", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 2 },
    ],
  }))).toThrow("evidence IDs must be unique");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    routeParticipants: [
      { evidenceId: "evidence-1", fulfillmentEvidenceId: "fulfillment-evidence-1", orderSnapshotId: "snapshot-route-1", chainId: "chain-fixture", hopId: "route-1", sequenceNo: 1, routeId: "route-1", legacyRouteId: "legacy-route-1", orderId: "order-a", allocationId: "allocation-a", originalMerchantId: "merchant-b", receivingMerchantId: "merchant-b", sourceProductId: "origin-product", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 1 },
      { evidenceId: "evidence-2", fulfillmentEvidenceId: "fulfillment-evidence-2", orderSnapshotId: "snapshot-route-2", chainId: "chain-fixture", hopId: "route-2", sequenceNo: 2, routeId: "route-2", legacyRouteId: "legacy-route-2", orderId: "order-b", allocationId: "allocation-b", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-c", sourceProductId: "receiver-product-b", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 2 },
    ],
  }))).toThrow("original and receiving merchants must differ");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    routeParticipants: [
      { evidenceId: "evidence-1", fulfillmentEvidenceId: "fulfillment-evidence-1", orderSnapshotId: "snapshot-route-1", chainId: "chain-fixture", hopId: "route-1", sequenceNo: 2, routeId: "route-1", legacyRouteId: "legacy-route-1", orderId: "order-a", allocationId: "allocation-a", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", sourceProductId: "origin-product", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 4 },
      { evidenceId: "evidence-2", fulfillmentEvidenceId: "fulfillment-evidence-2", orderSnapshotId: "snapshot-route-2", chainId: "chain-fixture", hopId: "route-2", sequenceNo: 2, routeId: "route-2", legacyRouteId: "legacy-route-2", orderId: "order-b", allocationId: "allocation-b", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-c", sourceProductId: "receiver-product-b", canonicalProductId: "canonical-1", sourceRestockEpoch: 0, attemptNo: 2 },
    ],
  }))).toThrow("attemptNo must be an integer from 1 through 3");
});

test("rejects unsafe or non-conserving source component amounts", () => {
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    allocationReferralShareMinor: Number.MAX_SAFE_INTEGER + 1,
  }))).toThrow("non-negative safe integer");

  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    transactionReferralShareMinor: 19,
  }))).toThrow("must conserve the aggregate referral share");
});


test("accepts exactly 53 merchant ancestry positions in the immutable snapshot", () => {
  const userIds = Array.from({ length: 53 }, (_, index) => `ancestor-${index}`);
  const edgeIds = Array.from({ length: 53 }, (_, index) => `edge-${index}`);
  const ruleVersions = Array.from({ length: 53 }, () => "tree-v1");
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution({
    merchantAncestries: [{ merchantId: "merchant-c", rootToLeafUserIds: userIds, edgeIdsRootToLeaf: edgeIds, ruleVersions }],
  }));
  expect(snapshot.merchantAncestry.userIds).toHaveLength(53);
  expect(snapshot.merchantAncestry.edgeIds).toHaveLength(53);
  expect(snapshot.merchantAncestry.ruleVersions).toHaveLength(53);
});

test("rejects merchant ancestry snapshots beyond the persisted 53-position depth ceiling", () => {
  const userIds = Array.from({ length: 54 }, (_, index) => `ancestor-${index}`);
  const edgeIds = Array.from({ length: 54 }, (_, index) => `edge-${index}`);
  const ruleVersions = Array.from({ length: 54 }, () => "tree-v1");
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    merchantAncestries: [{ merchantId: "merchant-c", rootToLeafUserIds: userIds, edgeIdsRootToLeaf: edgeIds, ruleVersions }],
  }))).toThrow("merchant ancestry exceeds the persisted maximum depth of 53 beneficiary positions");
});

test("rejects merchant ancestry snapshots whose arrays or attribution flag disagree", () => {
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    merchantAncestries: [{ merchantId: "merchant-c", rootToLeafUserIds: ["seller-root"], edgeIdsRootToLeaf: [], ruleVersions: ["tree-v1"] }],
  }))).toThrow("each merchant ancestry snapshot must have aligned user, edge, and rule-version arrays");
  expect(() => buildReferralSettlementAttributionSnapshot(attribution({
    hasMerchantRegistrationAttribution: false,
  }))).toThrow("merchant registration-attribution flag");
});
