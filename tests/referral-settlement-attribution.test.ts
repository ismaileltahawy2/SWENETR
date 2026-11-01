import { expect, test } from "bun:test";
import {
  loadVerifiedReferralSettlementAttribution,
  type ReferralSettlementAttributionReader,
} from "../src/lib/commerce/referral-settlement-attribution";
import { buildReferralSettlementAttributionSnapshot } from "../src/lib/commerce/referral-settlement-snapshot";

type Row = {
  id: string;
  parent_user_id: string | null;
  child_user_id: string;
  status: "held" | "verified" | "rejected" | "reversed";
  rule_version: string;
};

const source = {
  allocation_id: "allocation-1",
  order_id: "order-1",
  reserve_id: "reserve-1",
  currency: "EGP",
  referral_share_minor: 40,
  referral_tree_share_minor: 20,
  transaction_referral_share_minor: 20,
  customer_user_id: "customer-1",
  seller_user_id: "merchant-b",
  has_route_intent: 1,
};

const currentEvidence = {
  route_id: "route-2",
  order_id: "order-1",
  allocation_id: "allocation-1",
  original_product_id: "origin-product",
  original_merchant_id: "origin-merchant",
  receiving_merchant_id: "merchant-b",
  canonical_product_id: "canonical-1",
  manufacturing_year: "2025",
  attempt_no: 2,
};

function dbReader(options: {
  sourceRows?: unknown[];
  currentRows?: unknown[];
  participants?: unknown[];
  ancestryRows?: Row[];
} = {}): ReferralSettlementAttributionReader {
  const ancestryRows = options.ancestryRows ?? [
    { id: "edge-1", parent_user_id: "root", child_user_id: "customer-1", status: "verified", rule_version: "tree-v1" },
    { id: "edge-2", parent_user_id: "middle", child_user_id: "root", status: "verified", rule_version: "tree-v1" },
    { id: "seller-edge-1", parent_user_id: "seller-root", child_user_id: "merchant-b", status: "verified", rule_version: "tree-v1" },
    { id: "seller-edge-2", parent_user_id: "seller-middle", child_user_id: "seller-root", status: "verified", rule_version: "tree-v1" },
    { id: "origin-edge-1", parent_user_id: "origin-root", child_user_id: "origin-merchant", status: "verified", rule_version: "tree-v1" },
    { id: "origin-edge-2", parent_user_id: "origin-elder", child_user_id: "origin-root", status: "verified", rule_version: "tree-v1" },
  ];
  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              if (sql.includes("FROM commission_allocations a")) {
                return { results: (options.sourceRows ?? [source]) as T[] };
              }
              if (sql.includes("FROM referral_tree_edges WHERE child_user_id=?")) {
                return { results: ancestryRows.filter((row) => row.child_user_id === values[0]).slice(0, 2) as T[] };
              }
              if (sql.includes("FROM stockout_route_fulfilled_evidence e") && sql.includes("WHERE e.allocation_id=?")) {
                return { results: (options.currentRows ?? [currentEvidence]) as T[] };
              }
              if (sql.includes("FROM stockout_route_fulfilled_evidence e") && sql.includes("WHERE r.original_product_id=?")) {
                return { results: (options.participants ?? [
                  { evidence_id: "evidence-1", route_id: "route-1", order_id: "prior-order", allocation_id: "prior-allocation", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-a", attempt_no: 1 },
                  { evidence_id: "evidence-2", route_id: "route-2", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-b", attempt_no: 2 },
                  { evidence_id: "evidence-3", route_id: "route-2", order_id: "second-order", allocation_id: "second-allocation", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-b", attempt_no: 2 },
                ]) as T[] };
              }
              throw new Error("Unexpected query in attribution test");
            },
          };
        },
      };
    },
  };
}

test("derives verified registration ancestry and distinct route merchants from persisted evidence", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  expect(result).toMatchObject({
    ok: true,
    allocationId: "allocation-1",
    rootToLeafUserIds: ["middle", "root"],
    ancestryEdgeIdsRootToLeaf: ["edge-2", "edge-1"],
    sellerMerchantId: "merchant-b",
    merchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
      { merchantId: "merchant-b", rootToLeafUserIds: ["seller-middle", "seller-root"], edgeIdsRootToLeaf: ["seller-edge-2", "seller-edge-1"], ruleVersions: ["tree-v1", "tree-v1"] },
      { merchantId: "origin-merchant", rootToLeafUserIds: ["origin-elder", "origin-root"], edgeIdsRootToLeaf: ["origin-edge-2", "origin-edge-1"], ruleVersions: ["tree-v1", "tree-v1"] },
    ],
    hasMerchantRegistrationAttribution: true,
    eligibleMerchantIds: ["merchant-a", "merchant-b", "origin-merchant"],
    routeIds: ["route-1", "route-2"],
    routeParticipants: [
      { evidenceId: "evidence-1", routeId: "route-1", orderId: "prior-order", allocationId: "prior-allocation", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-a", attemptNo: 1 },
      { evidenceId: "evidence-2", routeId: "route-2", orderId: "order-1", allocationId: "allocation-1", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", attemptNo: 2 },
      { evidenceId: "evidence-3", routeId: "route-2", orderId: "second-order", allocationId: "second-allocation", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", attemptNo: 2 },
    ],
    hasRegistrationAttribution: true,
    hasMerchantRegistrationAttribution: true,
    hasTransactionAttribution: true,
  });
});

test("feeds verified role-specific route evidence into the immutable snapshot builder", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  if (!result.ok) throw new Error("Expected verified settlement attribution.");
  const snapshot = buildReferralSettlementAttributionSnapshot(result);
  expect(snapshot.schemaVersion).toBe(2);
  expect(snapshot.merchantAncestries).toEqual([
    { merchantId: "merchant-a", userIds: [], edgeIds: [], ruleVersions: [] },
    { merchantId: "merchant-b", userIds: ["seller-middle", "seller-root"], edgeIds: ["seller-edge-2", "seller-edge-1"], ruleVersions: ["tree-v1", "tree-v1"] },
    { merchantId: "origin-merchant", userIds: ["origin-elder", "origin-root"], edgeIds: ["origin-edge-2", "origin-edge-1"], ruleVersions: ["tree-v1", "tree-v1"] },
  ]);
  expect(snapshot.transactionReferral.merchantIds).toEqual(["merchant-a", "merchant-b"]);
  expect(snapshot.transactionReferral.beneficiaryMerchantIds).toEqual(["merchant-a", "merchant-b", "origin-merchant"]);
  expect(snapshot.transactionReferral.routeParticipants).toEqual([
    { evidenceId: "evidence-1", routeId: "route-1", orderId: "prior-order", allocationId: "prior-allocation", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-a", attemptNo: 1 },
    { evidenceId: "evidence-2", routeId: "route-2", orderId: "order-1", allocationId: "allocation-1", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", attemptNo: 2 },
    { evidenceId: "evidence-3", routeId: "route-2", orderId: "second-order", allocationId: "second-allocation", originalMerchantId: "origin-merchant", receivingMerchantId: "merchant-b", attemptNo: 2 },
  ]);
});

test("preserves original and receiving merchant roles for every fulfilled route evidence row", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  expect(result).toMatchObject({
    ok: true,
    routeParticipants: [
      {
        evidenceId: "evidence-1",
        routeId: "route-1",
        orderId: "prior-order",
        originalMerchantId: "origin-merchant",
        receivingMerchantId: "merchant-a",
        attemptNo: 1,
      },
      {
        evidenceId: "evidence-2",
        routeId: "route-2",
        orderId: "order-1",
        originalMerchantId: "origin-merchant",
        receivingMerchantId: "merchant-b",
        attemptNo: 2,
      },
    ],
  });
});

test("fails closed when route evidence repeats an evidence identity", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "duplicate", route_id: "route-1", order_id: "prior-order", allocation_id: "prior-allocation", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-a", attempt_no: 1 },
      { evidence_id: "duplicate", route_id: "route-2", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-b", attempt_no: 2 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_route_evidence" });
});

test("rejects a held or otherwise unverified registration edge rather than skipping it", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    ancestryRows: [
      { id: "edge-1", parent_user_id: "root", child_user_id: "customer-1", status: "held", rule_version: "tree-v1" },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "unverified_ancestry" });
});

test("a route intent without its fulfilled evidence cannot be reclassified as surplus", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({ currentRows: [] }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "incomplete_route_evidence" });
});

test("no customer account and no stockout route produce empty attribution, not invented beneficiaries", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    sourceRows: [{ ...source, customer_user_id: null, seller_user_id: null, has_route_intent: 0 }],
    currentRows: [],
  }), "allocation-1");
  expect(result).toMatchObject({
    ok: true,
    rootToLeafUserIds: [],
    eligibleMerchantIds: [],
    routeParticipants: [],
    hasRegistrationAttribution: false,
    sellerMerchantId: null,
    merchantAncestries: [],
    hasMerchantRegistrationAttribution: false,
    hasTransactionAttribution: false,
  });
});

test("rejects a malformed or non-conserving source allocation", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    sourceRows: [{ ...source, referral_tree_share_minor: 19 }],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_source_facts" });
});

test("fails closed when persisted current route evidence exceeds the three-attempt policy", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    currentRows: [{ ...currentEvidence, attempt_no: 4 }],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_route_evidence" });
});

test("rejects a route chain that omits the current fulfilled order evidence", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "evidence-prior", route_id: "route-1", order_id: "prior-order", allocation_id: "prior-allocation", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-a", attempt_no: 1 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "incomplete_route_evidence" });
});

test("fails closed if persisted route participants contain an attempt later than the current allocation", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "evidence-prior", route_id: "route-1", order_id: "prior-order", allocation_id: "prior-allocation", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-a", attempt_no: 1 },
      { evidence_id: "evidence-current", route_id: "route-2", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-b", attempt_no: 2 },
      { evidence_id: "evidence-later", route_id: "route-3", order_id: "later-order", allocation_id: "later-allocation", original_merchant_id: "origin-merchant", receiving_merchant_id: "merchant-c", attempt_no: 3 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_route_evidence" });
});


test("snapshot rejects a beneficiary cohort that omits the original merchant", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  if (!result.ok) throw new Error("Expected verified settlement attribution.");
  expect(() => buildReferralSettlementAttributionSnapshot({
    ...result,
    eligibleMerchantIds: ["merchant-a", "merchant-b"],
  })).toThrow(/must equal the distinct original and receiving merchants/);
});
