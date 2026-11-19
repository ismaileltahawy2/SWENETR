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
  const values = [header, reclassifications, treeRewards, transactionRewards, surplus];
  let index = 0;
  return {
    prepare() {
      const current = index++;
      return {
        bind() { return this; },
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
  ]) {
    expect(await verifyReferralSettlementMaterialization(makeDb({ reclassifications }) as never, context, materialization)).toBe(false);
  }
});

test("exact read-back rejects a non-committed header or a changed policy snapshot", async () => {
  expect(await verifyReferralSettlementMaterialization(makeDb({ header: { status: "preparing" } }) as never, context, materialization)).toBe(false);
  expect(await verifyReferralSettlementMaterialization(makeDb({ header: { referral_distribution_policy_version: "other-policy" } }) as never, context, materialization)).toBe(false);
});
