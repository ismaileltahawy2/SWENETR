import { expect, test } from "bun:test";
import { loadFulfilledOrderReplayIntegrity } from "../src/lib/commerce/fulfilled-order-replay-integrity-reader";
import { readFileSync } from "node:fs";

const referralSettlementMigration = readFileSync(new URL("../migrations/0122_referral_reserve_reclassification_ledger.sql", import.meta.url), "utf8");
const fulfillmentCommand = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");

function createReader(result: { id: string; allocation_id: string } | null) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>() {
              calls.push({ sql, values });
              return result as T | null;
            },
          };
        },
      };
    },
  };
  return { db, calls };
}

const input = {
  orderId: "order-replay",
  merchantId: "merchant-replay",
  expectedCommissionMinor: 250,
  expectedProjectShareMinor: 125,
  expectedReferralTreeShareMinor: 50,
  expectedTransactionReferralShareMinor: 50,
  expectedAssociationPoolMinor: 25,
  commissionRateRuleVersion: "commission-rate-v2-250bp",
  commissionRuleVersion: "commission-split-v2-50-20-20-10",
  referralChannelRuleVersion: "referral-channel-v2-full-share-to-sole-verified-path",
  referralTreeRuleVersion: "registration-referral-weight-v1",
  referralDistributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels",
  commissionTahawy: "25000000000",
  projectTahawy: "12500000000",
  referralTreeTahawy: "5000000000",
  transactionReferralTahawy: "5000000000",
  associationTahawy: "2500000000",
  tahawyRuleVersion: "commission-tahawy-v1-50-20-20-10",
};

test("fulfilled replay reader binds the complete immutable allocation and TAHAWY snapshot", async () => {
  const { db, calls } = createReader({ id: input.orderId, allocation_id: "allocation-replay" });
  const result = await loadFulfilledOrderReplayIntegrity(db, input);

  expect(result).toEqual({ id: input.orderId, allocation_id: "allocation-replay" });
  expect(calls).toHaveLength(1);
  expect(calls[0]?.values).toEqual([
    input.orderId,
    input.merchantId,
    input.expectedCommissionMinor,
    input.expectedProjectShareMinor,
    input.expectedReferralTreeShareMinor,
    input.expectedTransactionReferralShareMinor,
    input.expectedAssociationPoolMinor,
    input.commissionRateRuleVersion,
    input.commissionRuleVersion,
    input.referralChannelRuleVersion,
    input.referralTreeRuleVersion,
    input.referralDistributionPolicyVersion,
    input.commissionTahawy,
    input.projectTahawy,
    input.referralTreeTahawy,
    input.transactionReferralTahawy,
    input.associationTahawy,
    input.tahawyRuleVersion,
    input.projectTahawy,
    input.referralTreeTahawy,
    input.transactionReferralTahawy,
    input.associationTahawy,
  ]);
});

test("fulfilled replay SQL retains unique allocation, audit, policy identity, accrual, conservation and route evidence guards", async () => {
  const { db, calls } = createReader({ id: input.orderId, allocation_id: "allocation-replay" });
  await loadFulfilledOrderReplayIntegrity(db, input);
  const sql = calls[0]?.sql ?? "";

  expect(sql.trimStart().startsWith("SELECT o.id,a.id AS allocation_id")).toBe(true);
  expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|REPLACE)\b/i);

  for (const fragment of [
    "o.status='fulfilled'",
    "(SELECT COUNT(*) FROM commission_allocations x WHERE x.order_id=o.id)=1",
    "a.idempotency_key='commission:' || o.id",
    "(SELECT COUNT(*) FROM order_events audit WHERE audit.order_id=o.id AND audit.event_type='commission_allocated')=1",
    "(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4",
    "a.referral_tree_rule_version=?",
    "a.referral_distribution_policy_version=?",
    "(SELECT COUNT(*) FROM commission_reserves cr WHERE cr.allocation_id=a.id AND cr.bucket_key='referral')=CASE WHEN a.referral_share_minor>0 THEN 1 ELSE 0 END",

    "cr.amount_minor<>a.referral_share_minor",
    "cr.reason<>'held_for_review'",
    "s.status<>'committed'",
    "length(trim(s.idempotency_key))=0",
    "length(trim(s.attribution_snapshot))=0",
    "length(trim(rc.idempotency_key))=0",
    "length(trim(rc.destination_id))=0",
    "rc.component_key='referral_tree' AND rc.destination_kind IN ('referral_tree_reward','budget_surplus')",

    "s.currency<>a.currency",
    "s.allocation_id<>a.id",
    "rc.reserve_id<>s.reserve_id",
    "rc.currency<>s.currency",
    "rc.amount_minor<=0",
    "rc.amount_minor>9007199254740991",

    "sr.amount_minor<>a.referral_share_minor",
    "SUM(rc.amount_minor)",
    "d.status='held'",
    "d.amount_minor=rc.amount_minor",
    "d.bucket_key='referral'",
    "d.reason IN ('no_referral_attribution','referral_minor_unit_remainder')",
    "rc2.destination_id=rc.destination_id",
    "rc.settlement_id=s.id",

    "s.committed_at IS NULL",
    "commission_referral_settlements s",
    "commission_reserve_reclassifications rc",
    "s.reserve_id=rc.reserve_id",
    "s.order_id=o.id",
    "cr.status<>'reserved'",
    "(SELECT COUNT(*) FROM commission_reserves cr WHERE cr.allocation_id=a.id AND cr.bucket_key='association')<=1",
    "cr.amount_minor<=0",
    "cr.reason<>'held_for_review' OR cr.status<>'reserved' OR cr.amount_minor<=0",

    "a.referral_share_minor=a.referral_tree_share_minor+a.transaction_referral_share_minor",
    "ar.status<>'held'",
    "ar.merchant_id=o.merchant_id",
    "length(trim(ar.eligibility_snapshot))=0",
    "length(trim(bs.idempotency_key))=0",

    "ar.rule_version<>a.rule_version",
    "bs.reason NOT IN ('no_eligible_merchants','fractional_minor_unit_remainder')",
    "association_tahawy_review_holds h",
    "h.reason<>'canonical_identity_needs_review'",
    "h.status<>'held'",
    "h.idempotency_key<>'association-tahawy-review-hold:' || a.id",
    "association_reward_tahawy ar",
    "budget_surplus_tahawy_entries bs",
    "bs.reason NOT IN ('confirmed_unearned','fractional_settlement_remainder','reviewed_correction')",
    "ar.amount_tahawy GLOB '0*'",
    "bs.amount_tahawy GLOB '0*'",
    "SUM(ar.amount_minor)",
    "SUM(r.amount_minor)",
    "stockout_route_fulfilled_evidence",
    "stockout_route_chain_sessions",
  ]) {
    expect(sql).toContain(fragment);
  }
});

test("referral reserve settlement schema commits only fully conserved exact destinations", () => {
  for (const fragment of [
    "CREATE TRIGGER trg_commission_referral_settlement_commit_guard",
    "NEW.status='committed'",
    "SUM(x.amount_minor)",
    "x.component_key='referral_tree'",
    "x.component_key='transaction_referral'",
    "r.amount_minor",
    "d.status='held'",
    "d.amount_minor=x.amount_minor",
    "d.bucket_key='referral'",
    "d.reason IN ('no_referral_attribution','referral_minor_unit_remainder')",
    "trg_commission_reserve_reclassifications_immutable",
    "trg_commission_referral_settlements_no_delete",
  ]) {
    expect(referralSettlementMigration).toContain(fragment);
  }
});

test("returns null when persisted replay evidence does not satisfy the integrity query", async () => {
  const { db, calls } = createReader(null);
  const result = await loadFulfilledOrderReplayIntegrity(db, input);
  expect(result).toBeNull();
  expect(calls).toHaveLength(1);
});


test("Association replay uses the verified allocation ID, not the order ID, for scoped TAHAWY evidence", () => {
  expect(fulfillmentCommand).toContain("allocationId: replay.allocation_id");
  expect(fulfillmentCommand).not.toContain("allocationId: replay.id");
});
