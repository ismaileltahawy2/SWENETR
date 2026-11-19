import { expect, test } from "bun:test";
import type { ReferralSettlementMaterialization } from "../src/lib/commerce/referral-settlement-writer";
import { verifyReferralSettlementMaterialization } from "../src/lib/commerce/referral-settlement-materialization-verifier";

const context = {
  allocationId: "allocation-1",
  orderId: "order-1",
  reserveId: "reserve-1",
  currency: "EGP",
  referralDistributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels",
};
const materialization: ReferralSettlementMaterialization = {
  settlementId: "settlement-1",
  treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  idempotencyKey: "settlement-key-1",
  attributionSnapshot: '{"evidence":"immutable"}',
  reclassifications: [{
    id: "reclass-1", componentKey: "referral_tree", destinationKind: "referral_tree_reward",
    destinationId: "tree-reward-1", amountMinor: 100, currency: "EGP", idempotencyKey: "reclass-key-1",
  }],
  treeRewards: [{
    id: "tree-reward-1", beneficiaryUserId: "ancestor-1", childUserId: "merchant-1",
    depthFromRoot: 0, amountMinor: 100, currency: "EGP", ruleVersion: "commission-split-v2-50-20-20-10",
    referralTreeRuleVersion: "registration-tree-v1-child-double-parent",
    ancestrySnapshot: '{"edgeIds":["edge-1"]}', attributionEvidence: '{"digest":"abc"}',
  }],
  transactionRewards: [],
  surplusDestinations: [],
  heldComponents: [],
};

function makeDb(overrides: Record<string, unknown> = {}) {
  const header = {
    id: "settlement-1", allocation_id: "allocation-1", order_id: "order-1", reserve_id: "reserve-1",
    idempotency_key: "settlement-key-1", currency: "EGP", attribution_snapshot: '{"evidence":"immutable"}',
    status: "committed", referral_tree_rule_version: "registration-tree-v1-child-double-parent",
    referral_distribution_policy_version: context.referralDistributionPolicyVersion,
    ...((overrides.header ?? {}) as object),
  };
  const reclassifications = overrides.reclassifications ?? [{
    id: "reclass-1", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "reserve-1",
    component_key: "referral_tree", destination_kind: "referral_tree_reward", destination_id: "tree-reward-1",
    amount_minor: 100, currency: "EGP", idempotency_key: "reclass-key-1",
  }];
  const treeRewards = overrides.treeRewards ?? [{
    id: "tree-reward-1", allocation_id: "allocation-1", order_id: "order-1", beneficiary_user_id: "ancestor-1",
    child_user_id: "merchant-1", depth_from_root: 0, amount_minor: 100, currency: "EGP",
    rule_version: "commission-split-v2-50-20-20-10", referral_tree_rule_version: "registration-tree-v1-child-double-parent",
    ancestry_snapshot: '{"edgeIds":["edge-1"]}', attribution_evidence: '{"digest":"abc"}', status: "held",
  }];
  const transactionRewards = overrides.transactionRewards ?? [];
  const surplus = overrides.surplus ?? [];
  const heldComponents = overrides.heldComponents ?? [];
  const values = [header, reclassifications, treeRewards, transactionRewards, heldComponents, surplus];
  let index = 0;
  const queries: Array<{ sql: string; bindings: unknown[] }> = [];
  return {
    queries,
    prepare(sql: string) {
      const current = index++;
      const query = { sql, bindings: [] as unknown[] };
      queries.push(query);
      return {
        bind(...bindings: unknown[]) { query.bindings = bindings; return this; },
        async first() { return current === 0 ? values[0] : null; },
        async all() { return { results: values[current] as unknown[] }; },
      };
    },
  };
}

test("exact read-back accepts the committed header and every expected held destination", async () => {
  expect(await verifyReferralSettlementMaterialization(makeDb() as never, context, materialization)).toBe(true);
});

test("exact read-back rejects a beneficiary reassignment even when aggregate amounts still match", async () => {
  const db = makeDb({
    treeRewards: [{
      id: "tree-reward-1", allocation_id: "allocation-1", order_id: "order-1", beneficiary_user_id: "attacker",
      child_user_id: "merchant-1", depth_from_root: 0, amount_minor: 100, currency: "EGP",
      rule_version: "commission-split-v2-50-20-20-10", referral_tree_rule_version: "registration-tree-v1-child-double-parent",
      ancestry_snapshot: '{"edgeIds":["edge-1"]}', attribution_evidence: '{"digest":"abc"}', status: "held",
    }],
  });
  expect(await verifyReferralSettlementMaterialization(db as never, context, materialization)).toBe(false);
});

test("exact read-back rejects missing, extra, and mislinked reserve reclassification rows", async () => {
  for (const reclassifications of [
    [],
    [{ id: "extra", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "other-reserve",
      component_key: "referral_tree", destination_kind: "referral_tree_reward", destination_id: "tree-reward-1",
      amount_minor: 100, currency: "EGP", idempotency_key: "reclass-key-1" }],
    [
      { id: "reclass-1", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "reserve-1",
        component_key: "referral_tree", destination_kind: "referral_tree_reward", destination_id: "tree-reward-1",
        amount_minor: 100, currency: "EGP", idempotency_key: "reclass-key-1" },
      { id: "extra", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "reserve-1",
        component_key: "referral_tree", destination_kind: "referral_tree_reward", destination_id: "tree-reward-1",
        amount_minor: 0, currency: "EGP", idempotency_key: "extra-key" },
    ],
    [
      { id: "reclass-1", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "reserve-1",
        component_key: "referral_tree", destination_kind: "referral_tree_reward", destination_id: "tree-reward-1",
        amount_minor: 100, currency: "EGP", idempotency_key: "reclass-key-1" },
      { id: "mislinked", settlement_id: "settlement-1", allocation_id: "other-allocation", reserve_id: "reserve-1",
        component_key: "referral_tree", destination_kind: "referral_tree_reward", destination_id: "tree-reward-1",
        amount_minor: 0, currency: "EGP", idempotency_key: "mislinked-key" },
    ],
  ]) {
    expect(await verifyReferralSettlementMaterialization(makeDb({ reclassifications }) as never, context, materialization)).toBe(false);
  }
});

test("exact read-back rejects a non-committed header or a changed policy snapshot", async () => {
  expect(await verifyReferralSettlementMaterialization(makeDb({ header: { status: "preparing" } }) as never, context, materialization)).toBe(false);
  expect(await verifyReferralSettlementMaterialization(makeDb({ header: { referral_distribution_policy_version: "other-policy" } }) as never, context, materialization)).toBe(false);
});

test("exact read-back verifies horizontal merchant destinations and Budget Surplus rows independently", async () => {
  const combined: ReferralSettlementMaterialization = {
    ...materialization,
    reclassifications: [
      ...materialization.reclassifications,
      {
        id: "reclass-horizontal", componentKey: "transaction_referral",
        destinationKind: "transaction_referral_reward", destinationId: "horizontal-reward",
        amountMinor: 50, currency: "EGP", idempotencyKey: "reclass-horizontal-key",
      },
      {
        id: "reclass-surplus", componentKey: "transaction_referral",
        destinationKind: "budget_surplus", destinationId: "surplus-1",
        amountMinor: 1, currency: "EGP", idempotencyKey: "reclass-surplus-key",
      },
    ],
    transactionRewards: [{
      id: "horizontal-reward", beneficiaryMerchantId: "merchant-referrer",
      referredToMerchantId: "merchant-executor", amountMinor: 50, currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10", eligibilitySnapshot: '{"hop":"verified"}',
    }],
    surplusDestinations: [{
      id: "surplus-1", amountMinor: 1, currency: "EGP",
      reason: "referral_minor_unit_remainder", idempotencyKey: "surplus-key",
    }],
  };
  const expectedRows = {
    reclassifications: [
      { id: "reclass-1", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "reserve-1",
        component_key: "referral_tree", destination_kind: "referral_tree_reward", destination_id: "tree-reward-1",
        amount_minor: 100, currency: "EGP", idempotency_key: "reclass-key-1" },
      { id: "reclass-horizontal", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "reserve-1",
        component_key: "transaction_referral", destination_kind: "transaction_referral_reward", destination_id: "horizontal-reward",
        amount_minor: 50, currency: "EGP", idempotency_key: "reclass-horizontal-key" },
      { id: "reclass-surplus", settlement_id: "settlement-1", allocation_id: "allocation-1", reserve_id: "reserve-1",
        component_key: "transaction_referral", destination_kind: "budget_surplus", destination_id: "surplus-1",
        amount_minor: 1, currency: "EGP", idempotency_key: "reclass-surplus-key" },
    ],
    transactionRewards: [{
      id: "horizontal-reward", allocation_id: "allocation-1", order_id: "order-1",
      beneficiary_merchant_id: "merchant-referrer", referred_to_merchant_id: "merchant-executor",
      amount_minor: 50, currency: "EGP", rule_version: "commission-split-v2-50-20-20-10",
      eligibility_snapshot: '{"hop":"verified"}', status: "held",
    }],
    surplus: [{
      id: "surplus-1", allocation_id: "allocation-1", bucket_key: "referral",
      amount_minor: 1, currency: "EGP", reason: "referral_minor_unit_remainder", idempotency_key: "surplus-key",
    }],
  };
  expect(await verifyReferralSettlementMaterialization(
    makeDb(expectedRows) as never, context, combined,
  )).toBe(true);
  expect(await verifyReferralSettlementMaterialization(
    makeDb({
      ...expectedRows,
      transactionRewards: [{ ...expectedRows.transactionRewards[0], referred_to_merchant_id: "merchant-other" }],
    }) as never,
    context,
    combined,
  )).toBe(false);
  expect(await verifyReferralSettlementMaterialization(
    makeDb({
      ...expectedRows,
      surplus: [{ ...expectedRows.surplus[0], reason: "no_referral_attribution" }],
    }) as never,
    context,
    combined,
  )).toBe(false);
});

test("read-back scopes every destination table by expected row IDs as well as parent linkage", async () => {
  const db = makeDb();
  expect(await verifyReferralSettlementMaterialization(db as never, context, materialization)).toBe(true);
  expect(db.queries[1].sql).toContain("OR id IN (?)");
  expect(db.queries[1].bindings).toEqual(["allocation-1", "settlement-1", "reserve-1", "reclass-1"]);
  expect(db.queries[2].sql).toContain("OR order_id=? OR id IN (?)");
  expect(db.queries[2].bindings).toEqual(["allocation-1", "order-1", "tree-reward-1"]);
  expect(db.queries[3].sql).toContain("OR order_id=? OR id IN (NULL)");
  expect(db.queries[3].bindings).toEqual(["allocation-1", "order-1"]);
  expect(db.queries[4].sql).toContain("commission_referral_held_components");
  expect(db.queries[4].bindings).toEqual(["allocation-1", "settlement-1", "reserve-1"]);
  expect(db.queries[5].sql).toContain("OR id IN (NULL)");
  expect(db.queries[5].bindings).toEqual(["allocation-1"]);
});

test("read-back rejects expected reward rows whose allocation and order links were both rewritten", async () => {
  const db = makeDb({
    treeRewards: [{
      id: "tree-reward-1", allocation_id: "other-allocation", order_id: "other-order", beneficiary_user_id: "ancestor-1",
      child_user_id: "merchant-1", depth_from_root: 0, amount_minor: 100, currency: "EGP",
      rule_version: "commission-split-v2-50-20-20-10", referral_tree_rule_version: "registration-tree-v1-child-double-parent",
      ancestry_snapshot: '{"edgeIds":["edge-1"]}', attribution_evidence: '{"digest":"abc"}', status: "held",
    }],
  });
  expect(await verifyReferralSettlementMaterialization(db as never, context, materialization)).toBe(false);
});


test("exact read-back verifies held vertical components independently from horizontal reclassification", async () => {
  const held: ReferralSettlementMaterialization = {
    ...materialization,
    reclassifications: [],
    treeRewards: [],
    heldComponents: [{
      id: "held-vertical-1", componentKey: "referral_tree", amountMinor: 100, currency: "EGP",
      reason: "unverified_ancestry", evidenceSha256: "a".repeat(64), idempotencyKey: "held-key-1",
    }],
  };
  const expectedRows = [{
    id: "held-vertical-1", settlement_id: "settlement-1", allocation_id: "allocation-1",
    reserve_id: "reserve-1", component_key: "referral_tree", amount_minor: 100, currency: "EGP",
    reason: "unverified_ancestry", evidence_sha256: "a".repeat(64), idempotency_key: "held-key-1",
  }];
  expect(await verifyReferralSettlementMaterialization(makeDb({
    reclassifications: [], treeRewards: [], heldComponents: expectedRows,
  }) as never, context, held)).toBe(true);
  expect(await verifyReferralSettlementMaterialization(makeDb({
    reclassifications: [], treeRewards: [], heldComponents: [{ ...expectedRows[0], amount_minor: 99 }],
  }) as never, context, held)).toBe(false);
});
