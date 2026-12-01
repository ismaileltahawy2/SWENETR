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
  referral_tree_share_tahawy: "200000000",
  transaction_referral_share_tahawy: "200000000",
  customer_user_id: "customer-1",
  seller_user_id: "merchant-c",
  has_route_intent: 1,
};

const currentEvidence = {
  snapshot_id: "snapshot-order-1",
  route_id: "hop-b-c",
  order_id: "order-1",
  allocation_id: "allocation-1",
  chain_id: "chain-a-b-c",
  original_product_id: "origin-product",
  original_merchant_id: "merchant-a",
  receiving_merchant_id: "merchant-c",
  terminal_product_id: "terminal-product",
  canonical_product_id: "canonical-1",
  manufacturing_year: "2025",
  attempt_no: 2,
};

function dbReader(options: {
  sourceRows?: unknown[];
  currentRows?: unknown[];
  participants?: unknown[];
  ancestryRows?: Row[];
  userRoles?: Record<string, string>;
} = {}): ReferralSettlementAttributionReader {
  const ancestryRows = options.ancestryRows ?? [
    { id: "edge-1", parent_user_id: "root", child_user_id: "customer-1", status: "verified", rule_version: "tree-v1" },
    { id: "edge-2", parent_user_id: "middle", child_user_id: "root", status: "verified", rule_version: "tree-v1" },
    { id: "merchant-b-edge", parent_user_id: "b-root", child_user_id: "merchant-b", status: "verified", rule_version: "tree-v1" },
    { id: "merchant-c-edge", parent_user_id: "c-root", child_user_id: "merchant-c", status: "verified", rule_version: "tree-v1" },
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
              if (sql.includes("FROM users WHERE id IN")) {
                return {
                  results: values.map((id) => ({
                    id: String(id),
                    role: options.userRoles?.[String(id)] ?? "merchant",
                  })) as T[],
                };
              }
              if (sql.includes("FROM referral_tree_edges WHERE child_user_id=?")) {
                return { results: ancestryRows.filter((row) => row.child_user_id === values[0]).slice(0, 2) as T[] };
              }
              if (sql.includes("FROM stockout_route_order_fulfillment_evidence e") && sql.includes("WHERE e.allocation_id=?") && !sql.includes("s.id=?")) {
                return { results: (options.currentRows ?? [currentEvidence]) as T[] };
              }
              if (sql.includes("FROM stockout_route_order_fulfillment_evidence e") && sql.includes("s.id=?")) {
                const participantRows = options.participants ?? [
                  { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1 },
                  { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2 },
                ];
                return { results: participantRows.map((row) => {
                  const participant = row as Record<string, unknown>;
                  const evidenceId = String(participant.evidence_id ?? "");
                  const sequenceNo = Number(participant.attempt_no);
                  return {
                    ...participant,
                    fulfillment_evidence_id: evidenceId.split(":")[0],
                    snapshot_id: "snapshot-order-1",
                    chain_id: "chain-a-b-c",
                    hop_id: participant.route_id,
                    sequence_no: sequenceNo,
                    route_record_id: participant.route_record_id ?? `legacy-route-${sequenceNo}`,
                    source_product_id: participant.source_product_id ?? (sequenceNo === 1 ? "origin-product" : "intermediate-product"),
                    receiving_product_id: participant.receiving_product_id ?? (sequenceNo === 1 ? "intermediate-product" : "terminal-product"),
                    canonical_product_id: participant.canonical_product_id ?? "canonical-1",
                    manufacturing_year: participant.manufacturing_year ?? "2025",
                    confirmed_fulfilled_sales: participant.confirmed_fulfilled_sales ?? 3,
                    actual_fulfilled_sales: participant.actual_fulfilled_sales ?? 3,
                    source_restock_epoch: participant.source_restock_epoch ?? 0,
                    existing_horizontal_entitlements: participant.existing_horizontal_entitlements ?? 0,
                  };
                }) as T[] };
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
    referralTreeShareTahawy: "200000000",
    transactionReferralShareTahawy: "200000000",
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    sellerMerchantId: "merchant-c",
    merchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
      { merchantId: "merchant-b", rootToLeafUserIds: ["b-root"], edgeIdsRootToLeaf: ["merchant-b-edge"], ruleVersions: ["tree-v1"] },
      { merchantId: "merchant-c", rootToLeafUserIds: ["c-root"], edgeIdsRootToLeaf: ["merchant-c-edge"], ruleVersions: ["tree-v1"] },
    ],
    hasMerchantRegistrationAttribution: true,
    eligibleMerchantIds: ["merchant-a", "merchant-b"],
    routeIds: ["hop-a-b", "hop-b-c"],
    routeParticipants: [
      { evidenceId: "fulfillment-1:hop-a-b", routeId: "hop-a-b", legacyRouteId: "legacy-route-1", orderId: "order-1", allocationId: "allocation-1", originalMerchantId: "merchant-a", receivingMerchantId: "merchant-b", attemptNo: 1 },
      { evidenceId: "fulfillment-1:hop-b-c", routeId: "hop-b-c", legacyRouteId: "legacy-route-2", orderId: "order-1", allocationId: "allocation-1", originalMerchantId: "merchant-b", receivingMerchantId: "merchant-c", attemptNo: 2 },
    ],
    hasRegistrationAttribution: false,
    hasMerchantRegistrationAttribution: true,
    hasTransactionAttribution: true,
  });
});


test("rejects malformed exact TAHAWY component snapshots", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    sourceRows: [{ ...source, referral_tree_share_tahawy: "20.5" }],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_source_facts" });
});

test("feeds verified role-specific route evidence into the immutable snapshot builder", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  if (!result.ok) throw new Error("Expected verified settlement attribution.");
  const snapshot = buildReferralSettlementAttributionSnapshot(result);
  expect(snapshot.schemaVersion).toBe(2);
  expect(snapshot.ancestry).toEqual({ userIds: [], edgeIds: [], ruleVersions: [] });
  expect(snapshot.merchantAncestries).toEqual([
    { merchantId: "merchant-a", userIds: [], edgeIds: [], ruleVersions: [] },
    { merchantId: "merchant-b", userIds: ["b-root"], edgeIds: ["merchant-b-edge"], ruleVersions: ["tree-v1"] },
    { merchantId: "merchant-c", userIds: ["c-root"], edgeIds: ["merchant-c-edge"], ruleVersions: ["tree-v1"] },
  ]);
  expect(snapshot.transactionReferral.merchantIds).toEqual(["merchant-b", "merchant-c"]);
  expect(snapshot.transactionReferral.beneficiaryMerchantIds).toEqual(["merchant-a", "merchant-b"]);
  expect(snapshot.transactionReferral.routeParticipants).toEqual([
    { evidenceId: "fulfillment-1:hop-a-b", fulfillmentEvidenceId: "fulfillment-1", orderSnapshotId: "snapshot-order-1", chainId: "chain-a-b-c", hopId: "hop-a-b", sequenceNo: 1, routeId: "hop-a-b", legacyRouteId: "legacy-route-1", orderId: "order-1", allocationId: "allocation-1", originalMerchantId: "merchant-a", receivingMerchantId: "merchant-b", attemptNo: 1 },
    { evidenceId: "fulfillment-1:hop-b-c", fulfillmentEvidenceId: "fulfillment-1", orderSnapshotId: "snapshot-order-1", chainId: "chain-a-b-c", hopId: "hop-b-c", sequenceNo: 2, routeId: "hop-b-c", legacyRouteId: "legacy-route-2", orderId: "order-1", allocationId: "allocation-1", originalMerchantId: "merchant-b", receivingMerchantId: "merchant-c", attemptNo: 2 },
  ]);
});

test("preserves original and receiving merchant roles for every fulfilled route evidence row", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  expect(result).toMatchObject({
    ok: true,
    routeParticipants: [
      {
        evidenceId: "fulfillment-1:hop-a-b",
        routeId: "hop-a-b",
        orderId: "order-1",
        originalMerchantId: "merchant-a",
        receivingMerchantId: "merchant-b",
        attemptNo: 1,
      },
      {
        evidenceId: "fulfillment-1:hop-b-c",
        routeId: "hop-b-c",
        orderId: "order-1",
        originalMerchantId: "merchant-b",
        receivingMerchantId: "merchant-c",
        attemptNo: 2,
      },
    ],
  });
});



test("horizontal beneficiaries at the three-entitlement restock-epoch cap are excluded", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1, existing_horizontal_entitlements: 3 },
      { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2, existing_horizontal_entitlements: 2 },
    ],
  }), "allocation-1");
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.eligibleMerchantIds).toEqual(["merchant-b"]);
});

test("all exhausted horizontal beneficiaries leave no merchant entitlement cohort", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1, existing_horizontal_entitlements: 3 },
      { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2, existing_horizontal_entitlements: 3 },
    ],
  }), "allocation-1");
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.eligibleMerchantIds).toEqual([]);
});

test("fails closed when a route hop has fewer than three confirmed fulfilled sales", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1, confirmed_fulfilled_sales: 2, actual_fulfilled_sales: 3 },
      { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "incomplete_route_evidence" });
});

test("fails closed when persisted confirmed sales exceed real fulfilled sales", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1, confirmed_fulfilled_sales: 4, actual_fulfilled_sales: 3 },
      { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "incomplete_route_evidence" });
});

test("fails closed when a hop eligibility record does not match its source merchant or product identity", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1, source_product_id: "different-product" },
      { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_route_evidence" });
});


test("fails closed when adjacent hops do not continue from the exact prior receiving product and merchant", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1 },
      { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2, source_product_id: "unrelated-product" },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_route_evidence" });
});

test("fails closed when a hop lacks its linked legacy route eligibility record", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1, route_record_id: "" },
      { evidence_id: "fulfillment-1:hop-b-c", route_id: "hop-b-c", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-b", receiving_merchant_id: "merchant-c", attempt_no: 2 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_route_evidence" });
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

test("rejects a customer-role account inside a merchant registration ancestry", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    userRoles: { "b-root": "customer" },
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "invalid_ancestry" });
});

test("customer registration ancestry is ignored even when its edge is held or unverified", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    ancestryRows: [
      { id: "edge-1", parent_user_id: "root", child_user_id: "customer-1", status: "held", rule_version: "tree-v1" },
    ],
  }), "allocation-1");
  expect(result).toMatchObject({
    ok: true,
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    hasRegistrationAttribution: false,
  });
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
  expect(result).toEqual({ ok: false, reason: "invalid_route_evidence" });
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


test("snapshot rejects a horizontal beneficiary cohort that includes the terminal executor", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  if (!result.ok) throw new Error("Expected verified settlement attribution.");
  expect(() => buildReferralSettlementAttributionSnapshot({
    ...result,
    eligibleMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
  })).toThrow(/source merchants in verified route evidence, excluding the terminal executor/);
});

test("snapshot rejects a horizontal beneficiary cohort that omits a source merchant", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader(), "allocation-1");
  if (!result.ok) throw new Error("Expected verified settlement attribution.");
  expect(() => buildReferralSettlementAttributionSnapshot({
    ...result,
    eligibleMerchantIds: ["merchant-a"],
  })).toThrow(/source merchants in verified route evidence, excluding the terminal executor/);
});


test("fails closed when an order snapshot participant list omits an intermediate or terminal hop", async () => {
  const result = await loadVerifiedReferralSettlementAttribution(dbReader({
    participants: [
      { evidence_id: "fulfillment-1:hop-a-b", route_id: "hop-a-b", order_id: "order-1", allocation_id: "allocation-1", original_merchant_id: "merchant-a", receiving_merchant_id: "merchant-b", attempt_no: 1 },
    ],
  }), "allocation-1");
  expect(result).toEqual({ ok: false, reason: "incomplete_route_evidence" });
});
