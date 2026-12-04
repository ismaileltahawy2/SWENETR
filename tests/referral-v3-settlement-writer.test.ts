import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildReferralV3SettlementPersistencePayload } from "../src/lib/commerce/referral-v3-settlement-persistence-payload";
import {
  buildReferralV3SettlementPlan,
  buildReferralV3SettlementPlanTahawy,
} from "../src/lib/commerce/referral-v3-settlement-plan";

import { persistReferralV3SettlementPlan } from "../src/lib/commerce/referral-v3-settlement-writer";
import { enrollAcceptedAllocationInReferralV3 } from "../src/lib/commerce/referral-v3-enrollment-writer";
import { persistReferralV3TahawyOnlyHold } from "../src/lib/commerce/referral-v3-tahawy-hold-writer";
import { persistReferralV3TahawyOnlySettlementPlan } from "../src/lib/commerce/referral-v3-tahawy-only-settlement-writer";
import { persistReferralV3EvidenceSnapshot } from "../src/lib/commerce/referral-v3-evidence-snapshot-writer";
import { digestReferralV3OrderEvidenceSnapshot, validateReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";

const POLICY = "referral-channel-v3-sole-available-mechanism-transfer" as const;
const TREE_RULE = "registration-tree-v2-parent-double-child";
const HORIZONTAL_RULE = "horizontal-referral-eligibility-v1";
const migration = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");

function createDatabase(options: {
  omitEvidence?: boolean;
  omitEnrollment?: boolean;
  horizontalPresent?: boolean;
  horizontalUnverified?: boolean;
  horizontalBeneficiaries?: string[];
  verticalCustomerBeneficiaries?: string[];
  verticalMinor?: number;
  horizontalMinor?: number;
  verticalTahawy?: string;
  horizontalTahawy?: string;
} = {}) {
  const verticalMinor = options.verticalMinor ?? 100;
  const horizontalMinor = options.horizontalMinor ?? 100;
  const verticalTahawy = options.verticalTahawy ?? "1000";
  const horizontalTahawy = options.horizontalTahawy ?? "1000";
  const totalMinor = verticalMinor + horizontalMinor;
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL REFERENCES users(id),
      customer_user_id TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
      status TEXT NOT NULL, currency TEXT NOT NULL, rule_version TEXT NOT NULL,
      referral_channel_rule_version TEXT NOT NULL, referral_tree_rule_version TEXT NOT NULL,
      referral_tree_share_minor INTEGER NOT NULL, transaction_referral_share_minor INTEGER NOT NULL,
      referral_share_minor INTEGER NOT NULL, referral_tree_share_tahawy TEXT,
      transaction_referral_share_tahawy TEXT, horizontal_referral_rule_version TEXT NOT NULL,
      horizontal_referral_eligibility_snapshot TEXT,
      horizontal_referral_eligibility_snapshot_sha256 TEXT
    );
    CREATE TABLE commission_reserves (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      bucket_key TEXT NOT NULL, amount_minor INTEGER NOT NULL, reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'reserved'
    );
    CREATE TABLE commission_referral_settlements (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE commission_reserve_reclassifications (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE referral_tree_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE transaction_referral_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE budget_surplus_entries (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL);
    CREATE TABLE budget_surplus_tahawy_entries (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, component_key TEXT NOT NULL);
    CREATE TABLE tahawy_aggregation_book_entries (
      id TEXT PRIMARY KEY, account_user_id TEXT NOT NULL, entry_kind TEXT NOT NULL,
      route_choice TEXT NOT NULL, source_entitlement_type TEXT NOT NULL,
      source_entitlement_id TEXT NOT NULL, amount_tahawy TEXT NOT NULL,
      source_amount_minor TEXT, source_currency TEXT NOT NULL, source_minor_digits INTEGER NOT NULL,
      source_fx_snapshot_id TEXT, source_fx_rule_version TEXT, source_fx_rate_source TEXT,
      source_fx_effective_at TEXT, source_fx_context TEXT, choice_confirmed_at TEXT NOT NULL,
      choice_policy_version TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE,
      compensates_entry_id TEXT, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE association_reward_tahawy (
      id TEXT PRIMARY KEY, allocation_id TEXT, order_id TEXT, merchant_id TEXT,
      amount_tahawy TEXT, currency TEXT, status TEXT, created_at TEXT
    );
    CREATE TABLE exchange_rate_snapshots (
      id TEXT PRIMARY KEY, source_currency TEXT NOT NULL,
      rate_source TEXT NOT NULL, effective_at TEXT NOT NULL
    );
  `);
  sqlite.exec(migration("0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql"));
  sqlite.exec(migration("0313_referral_v3_horizontal_absence_source_guard.sql"));
  sqlite.exec(migration("0314_referral_v3_vertical_preflight_source_guard.sql"));
  sqlite.exec(migration("0167_referral_v3_settlement_plan_ledger.sql"));
  sqlite.exec(migration("0168_v3_enrollment_locks_legacy_referral_writers.sql"));
  sqlite.exec(migration("0176_referral_v3_tahawy_commit_conservation.sql"));
  sqlite.exec(migration("0177_referral_v3_tahawy_only_hold_ledger.sql"));
  sqlite.exec(migration("0178_link_tahawy_hold_to_mixed_v3_settlements.sql"));
  sqlite.exec(migration("0179_tahawy_claim_requires_independent_hold.sql"));
  sqlite.exec(migration("0180_tahawy_only_referral_settlement_and_claims.sql"));
  sqlite.exec(migration("0262_referral_v3_settlement_preparer_audit.sql"));
  sqlite.exec(migration("0263_tahawy_only_settlement_preparer_audit.sql"));
  sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('merchant-b','merchant'),('merchant-c','merchant'),('customer-a','customer')").run();
  sqlite.query("INSERT INTO orders(id,status,merchant_id,customer_user_id) VALUES ('order-a','accepted','merchant-a','customer-a')").run();
  sqlite.query(`INSERT INTO commission_allocations(
    id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
    referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
    referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
    horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
  ) VALUES (
    'allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',
    'referral-channel-v2-full-share-to-sole-verified-path',?,?,?,?,?,?,?,
    '{"policyVersion":"horizontal-referral-eligibility-v1","canonicalProductId":null,"executingMerchantId":"merchant-a","decisions":[]}',?
  )`).run(TREE_RULE, verticalMinor, horizontalMinor, totalMinor, verticalTahawy, horizontalTahawy, HORIZONTAL_RULE, "a".repeat(64));
  if (totalMinor > 0) sqlite.query("INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('reserve-a','allocation-a','referral',?,'held_for_review','reserved')").run(totalMinor);
  if (!options.omitEnrollment) sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
    id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,horizontal_source_pool_minor,
    vertical_source_pool_tahawy,horizontal_source_pool_tahawy,tree_weighting_rule_version,
    horizontal_referral_rule_version,horizontal_eligibility_snapshot_sha256,idempotency_key
  ) VALUES ('referral-v3-enrollment:allocation-a','allocation-a','order-a',?,'EGP',?,?,?,?,?,?,?,'referral-v3-enrollment:allocation-a')`)
    .run(POLICY, verticalMinor, horizontalMinor, verticalTahawy, horizontalTahawy, TREE_RULE, HORIZONTAL_RULE, "a".repeat(64));
  if (!options.omitEnrollment) sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
  if (!options.omitEvidence && !options.omitEnrollment) {
    const absent = (subjectId: string, source: string, id: string) => ({
      state: "verified_absent", orderId: "order-a", subjectId, source,
      evidenceIds: [id], beneficiaryIds: [], snapshotDigest: "b".repeat(64), authoritativeComplete: true,
    });
    const snapshot = JSON.stringify({
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", merchantId: "merchant-a", customerId: "customer-a",
      evidence: {
        verticalMerchant: absent("merchant-a", "referral_tree_edges.role_bound.merchant.fulfilled_order", "vm"),
        verticalCustomer: options.verticalCustomerBeneficiaries
          ? {
              state: "verified_present", orderId: "order-a", subjectId: "customer-a",
              source: "referral_tree_edges.role_bound.customer.fulfilled_order",
              evidenceIds: ["vc"], beneficiaryIds: options.verticalCustomerBeneficiaries,
              snapshotDigest: "e".repeat(64), authoritativeComplete: true,
            }
          : absent("customer-a", "referral_tree_edges.role_bound.customer.fulfilled_order", "vc"),
        horizontalMerchant: options.horizontalPresent
          ? {
              state: "verified_present", orderId: "order-a", subjectId: "merchant-a",
              source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
              evidenceIds: ["hm"], beneficiaryIds: options.horizontalBeneficiaries ?? ["merchant-b", "merchant-c"],
              snapshotDigest: "f".repeat(64), authoritativeComplete: true,
            }
          : options.horizontalUnverified
            ? {
                state: "unverified", orderId: "order-a", subjectId: "merchant-a",
                source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
                evidenceIds: ["hm-incomplete"], beneficiaryIds: [],
                snapshotDigest: null, authoritativeComplete: false,
              }
            : absent("merchant-a","stockout_route_order_intents.accepted_order_preflight", "hm"),
      },
    });
    sqlite.query(`INSERT INTO commission_referral_v3_evidence_snapshots(
      id,enrollment_id,allocation_id,order_id,merchant_id,customer_user_id,policy_version,
      snapshot_json,snapshot_sha256,idempotency_key
    ) VALUES ('referral-v3-evidence:allocation-a','referral-v3-enrollment:allocation-a','allocation-a','order-a','merchant-a','customer-a',?,?,?,'referral-v3-evidence:allocation-a')`)
      .run(POLICY, snapshot, "d".repeat(64));
  
  }
  return sqlite;
}





test("concurrent TAHAWY-only hold writers converge on one immutable hold", async () => {
  const sqlite = createDatabase({ verticalMinor: 0, horizontalMinor: 0 });
  try {
    const db = createD1Adapter(sqlite);
    const results = await Promise.all([
      persistReferralV3TahawyOnlyHold(db, "allocation-a"),
      persistReferralV3TahawyOnlyHold(db, "allocation-a"),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(results.filter((result) => result.ok && !result.repeated)).toHaveLength(1);
    expect(results.filter((result) => result.ok && result.repeated)).toHaveLength(1);
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-a'",
    ).get()).toEqual({ count: 1 });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_hold_lines WHERE hold_id='referral-v3-tahawy-hold:allocation-a'",
    ).get()).toEqual({ count: 2 });
  } finally {
    sqlite.close();
  }
});

test("TAHAWY-only hold writer refuses mixed cash and TAHAWY pools", async () => {
  const sqlite = createDatabase();
  try {
    const result = await persistReferralV3TahawyOnlyHold(createD1Adapter(sqlite), "allocation-a");
    expect(result).toEqual({ ok: false, reason: "hold_unverified" });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-a'",
    ).get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("cashless V3 settlement persists beneficiary lines against the independent TAHAWY hold", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    verticalCustomerBeneficiaries: ["merchant-b"],
  });
  try {
    const db = createD1Adapter(sqlite);
    const hold = await persistReferralV3TahawyOnlyHold(db, "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const plan = {
      ruleVersion: POLICY,
      treeWeightingRuleVersion: TREE_RULE,
      orderId: "order-a",
      lines: [{
        mechanism: "vertical" as const, subpath: "vertical_customer" as const,
        recipientId: "merchant-b", disposition: "reward" as const,
        dispositionReason: "eligible_beneficiary" as const,
        amountTahawy: "1000", depthFromRoot: 0,
      }],
      poolTransfers: [],
      totalInputTahawy: "1000",
      totalAccountedTahawy: "1000",
    };
    const input = {
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a",
      allocationId: "allocation-a", orderId: "order-a", currency: "EGP",
      policyVersion: POLICY,
      sourcePools: { vertical: "1000", horizontal: "0" },
      plan,
    };
    const first = await persistReferralV3TahawyOnlySettlementPlan(db, input);
    const replay = await persistReferralV3TahawyOnlySettlementPlan(db, input);
    expect(first).toEqual({
      ok: true, repeated: false,
      settlementId: "referral-v3-tahawy-only-settlement:allocation-a",
      lineCount: 1, transferCount: 0,
    });
    expect(replay).toEqual({ ...first, repeated: true });
    expect(sqlite.query(
      "SELECT status,vertical_source_pool_tahawy,horizontal_source_pool_tahawy FROM commission_referral_v3_tahawy_only_settlements WHERE allocation_id='allocation-a'",
    ).get()).toEqual({
      status: "committed", vertical_source_pool_tahawy: "1000", horizontal_source_pool_tahawy: "0",
    });
    expect(sqlite.query(
      "SELECT source_mechanism,effective_mechanism,subpath,recipient_id,amount_tahawy FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).get()).toEqual({
      source_mechanism: "vertical", effective_mechanism: "vertical",
      subpath: "vertical_customer", recipient_id: "merchant-b", amount_tahawy: "1000",
    });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("TAHAWY-only writer recovers a committed batch after its acknowledgement is lost", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    verticalCustomerBeneficiaries: ["merchant-b"],
  });
  try {
    const hold = await persistReferralV3TahawyOnlyHold(createD1Adapter(sqlite), "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const input = {
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a",
      allocationId: "allocation-a", orderId: "order-a", currency: "EGP",
      policyVersion: POLICY,
      sourcePools: { vertical: "1000", horizontal: "0" },
      plan: {
        ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a",
        lines: [{
          mechanism: "vertical" as const, subpath: "vertical_customer" as const,
          recipientId: "merchant-b", disposition: "reward" as const,
          dispositionReason: "eligible_beneficiary" as const,
          amountTahawy: "1000", depthFromRoot: 0,
        }],
        poolTransfers: [], totalInputTahawy: "1000", totalAccountedTahawy: "1000",
      },
    };
    const db = createD1Adapter(sqlite, { loseAcknowledgement: true });
    const recovered = await persistReferralV3TahawyOnlySettlementPlan(db, input);
    expect(recovered).toEqual({
      ok: true, repeated: true,
      settlementId: "referral-v3-tahawy-only-settlement:allocation-a",
      lineCount: 1, transferCount: 0,
    });
    expect(await persistReferralV3TahawyOnlySettlementPlan(db, input)).toEqual(recovered);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlements").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlement_lines").get())
      .toEqual({ count: 1 });
  } finally {
    sqlite.close();
  }
});

test("TAHAWY-only writer fails closed when its batch rolls back on a line insert error", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    verticalCustomerBeneficiaries: ["merchant-b"],
  });
  try {
    const hold = await persistReferralV3TahawyOnlyHold(createD1Adapter(sqlite), "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const input = {
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a",
      allocationId: "allocation-a", orderId: "order-a", currency: "EGP",
      policyVersion: POLICY,
      sourcePools: { vertical: "1000", horizontal: "0" },
      plan: {
        ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a",
        lines: [{
          mechanism: "vertical" as const, subpath: "vertical_customer" as const,
          recipientId: "merchant-b", disposition: "reward" as const,
          dispositionReason: "eligible_beneficiary" as const,
          amountTahawy: "1000", depthFromRoot: 0,
        }],
        poolTransfers: [], totalInputTahawy: "1000", totalAccountedTahawy: "1000",
      },
    };
    const result = await persistReferralV3TahawyOnlySettlementPlan(
      createD1Adapter(sqlite, { failCashlessLineInsert: true }), input,
    );
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlements").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlement_lines").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-a'").get())
      .toEqual({ status: "held" });
  } finally {
    sqlite.close();
  }
});

test("TAHAWY-only settlement rolls back all plan rows when its final commit transition fails", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    verticalCustomerBeneficiaries: ["merchant-b"],
  });
  try {
    const hold = await persistReferralV3TahawyOnlyHold(createD1Adapter(sqlite), "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const input = {
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a",
      allocationId: "allocation-a", orderId: "order-a", currency: "EGP",
      policyVersion: POLICY,
      sourcePools: { vertical: "1000", horizontal: "0" },
      plan: {
        ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a",
        lines: [{
          mechanism: "vertical" as const, subpath: "vertical_customer" as const,
          recipientId: "merchant-b", disposition: "reward" as const,
          dispositionReason: "eligible_beneficiary" as const,
          amountTahawy: "1000", depthFromRoot: 0,
        }],
        poolTransfers: [], totalInputTahawy: "1000", totalAccountedTahawy: "1000",
      },
    };
    const result = await persistReferralV3TahawyOnlySettlementPlan(
      createD1Adapter(sqlite, { failCashlessCommitTransition: true }), input,
    );
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlements").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlement_lines").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-a'").get())
      .toEqual({ status: "held" });
  } finally {
    sqlite.close();
  }
});

test("cashless V3 settlement preserves the original TAHAWY pool through a complete mechanism transfer", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    horizontalPresent: true, horizontalBeneficiaries: ["merchant-b"],
  });
  try {
    const db = createD1Adapter(sqlite);
    const hold = await persistReferralV3TahawyOnlyHold(db, "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const input = {
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a",
      allocationId: "allocation-a", orderId: "order-a", currency: "EGP",
      policyVersion: POLICY,
      sourcePools: { vertical: "1000", horizontal: "0" },
      plan: {
        ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a",
        lines: [{
          mechanism: "horizontal" as const, subpath: "horizontal_merchant" as const,
          recipientId: "merchant-b", disposition: "reward" as const,
          dispositionReason: "eligible_beneficiary" as const,
          amountTahawy: "1000", depthFromRoot: null,
        }],
        poolTransfers: [{
          sourceMechanism: "vertical" as const,
          destinationMechanism: "horizontal" as const,
          amountTahawy: "1000",
        }],
        totalInputTahawy: "1000", totalAccountedTahawy: "1000",
      },
    };
    const result = await persistReferralV3TahawyOnlySettlementPlan(db, input);
    expect(result).toEqual({
      ok: true, repeated: false,
      settlementId: "referral-v3-tahawy-only-settlement:allocation-a",
      lineCount: 1, transferCount: 1,
    });
    expect(sqlite.query(
      "SELECT source_mechanism,destination_mechanism,amount_tahawy FROM commission_referral_v3_tahawy_only_pool_transfers WHERE settlement_id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).get()).toEqual({
      source_mechanism: "vertical", destination_mechanism: "horizontal", amount_tahawy: "1000",
    });
    expect(sqlite.query(
      "SELECT source_mechanism,effective_mechanism,subpath,recipient_id,amount_tahawy FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).get()).toEqual({
      source_mechanism: "vertical", effective_mechanism: "horizontal",
      subpath: "horizontal_merchant", recipient_id: "merchant-b", amount_tahawy: "1000",
    });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("concurrent cashless V3 settlement writers converge on one exact committed settlement", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    verticalCustomerBeneficiaries: ["merchant-b"],
  });
  try {
    const db = createD1Adapter(sqlite);
    const hold = await persistReferralV3TahawyOnlyHold(db, "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const input = {
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a",
      allocationId: "allocation-a", orderId: "order-a", currency: "EGP",
      policyVersion: POLICY,
      sourcePools: { vertical: "1000", horizontal: "0" },
      plan: {
        ruleVersion: POLICY,
        treeWeightingRuleVersion: TREE_RULE,
        orderId: "order-a",
        lines: [{
          mechanism: "vertical" as const, subpath: "vertical_customer" as const,
          recipientId: "merchant-b", disposition: "reward" as const,
          dispositionReason: "eligible_beneficiary" as const,
          amountTahawy: "1000", depthFromRoot: 0,
        }],
        poolTransfers: [],
        totalInputTahawy: "1000",
        totalAccountedTahawy: "1000",
      },
    };
    const results = await Promise.all([
      persistReferralV3TahawyOnlySettlementPlan(db, input),
      persistReferralV3TahawyOnlySettlementPlan(db, input),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(results.filter((result) => result.ok && !result.repeated)).toHaveLength(1);
    expect(results.filter((result) => result.ok && result.repeated)).toHaveLength(1);
    expect(sqlite.query(
      "SELECT id,prepared_by_user_id,hold_id,enrollment_id,status,vertical_source_pool_tahawy,horizontal_source_pool_tahawy FROM commission_referral_v3_tahawy_only_settlements WHERE allocation_id='allocation-a'",
    ).get()).toEqual({
      id: "referral-v3-tahawy-only-settlement:allocation-a",
      prepared_by_user_id: "merchant-a",
      hold_id: "referral-v3-tahawy-hold:allocation-a",
      enrollment_id: "referral-v3-enrollment:allocation-a",
      status: "committed",
      vertical_source_pool_tahawy: "1000",
      horizontal_source_pool_tahawy: "0",
    });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).get()).toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("concurrent cashless V3 writers reject a conflicting but individually eligible plan", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    verticalCustomerBeneficiaries: ["merchant-b", "merchant-c"],
  });
  try {
    const db = createD1Adapter(sqlite);
    const hold = await persistReferralV3TahawyOnlyHold(db, "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const makeInput = (recipientId: "merchant-b" | "merchant-c") => ({
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a",
      allocationId: "allocation-a", orderId: "order-a", currency: "EGP",
      policyVersion: POLICY,
      sourcePools: { vertical: "1000", horizontal: "0" },
      plan: {
        ruleVersion: POLICY,
        treeWeightingRuleVersion: TREE_RULE,
        orderId: "order-a",
        lines: [{
          mechanism: "vertical" as const, subpath: "vertical_customer" as const,
          recipientId, disposition: "reward" as const,
          dispositionReason: "eligible_beneficiary" as const,
          amountTahawy: "1000", depthFromRoot: 0,
        }],
        poolTransfers: [],
        totalInputTahawy: "1000",
        totalAccountedTahawy: "1000",
      },
    });
    const results = await Promise.all([
      persistReferralV3TahawyOnlySettlementPlan(db, makeInput("merchant-b")),
      persistReferralV3TahawyOnlySettlementPlan(db, makeInput("merchant-c")),
    ]);
    expect(results.filter((result) => result.ok && !result.repeated)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.reason === "settlement_unverified")).toHaveLength(1);
    expect(sqlite.query(
      "SELECT id,prepared_by_user_id,hold_id,enrollment_id,status,vertical_source_pool_tahawy,horizontal_source_pool_tahawy FROM commission_referral_v3_tahawy_only_settlements WHERE allocation_id='allocation-a'",
    ).get()).toEqual({
      id: "referral-v3-tahawy-only-settlement:allocation-a",
      prepared_by_user_id: "merchant-a",
      hold_id: "referral-v3-tahawy-hold:allocation-a",
      enrollment_id: "referral-v3-enrollment:allocation-a",
      status: "committed",
      vertical_source_pool_tahawy: "1000",
      horizontal_source_pool_tahawy: "0",
    });
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).get()).toEqual({ count: 1 });
    const stored = sqlite.query(
      "SELECT recipient_id,amount_tahawy FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).get() as { recipient_id: string; amount_tahawy: string };
    expect(["merchant-b", "merchant-c"]).toContain(stored.recipient_id);
    expect(stored.amount_tahawy).toBe("1000");
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("cashless V3 settlement SQL rejects a beneficiary outside the immutable evidence snapshot", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0, horizontalMinor: 0,
    verticalTahawy: "1000", horizontalTahawy: "0",
    verticalCustomerBeneficiaries: ["merchant-b"],
  });
  try {
    const db = createD1Adapter(sqlite);
    const hold = await persistReferralV3TahawyOnlyHold(db, "allocation-a");
    expect(hold.ok).toBe(true);
    if (!hold.ok) throw new Error("TAHAWY-only hold did not persist");
    const settlementId = "referral-v3-tahawy-only-settlement:allocation-a";
    const plan = {
      policyVersion: POLICY, orderId: "order-a", allocationId: "allocation-a",
      enrollmentId: "referral-v3-enrollment:allocation-a", evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64), holdId: hold.holdId,
      preparedByUserId: "merchant-a", currency: "EGP",
      sourcePools: { verticalTahawy: "1000", horizontalTahawy: "0" },
      transfers: [], lines: [],
    };
    sqlite.query(`
      INSERT INTO commission_referral_v3_tahawy_only_settlements(
        id,prepared_by_user_id,hold_id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,currency,
        vertical_source_pool_tahawy,horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key,status
      ) VALUES (?,?,?,'referral-v3-enrollment:allocation-a','referral-v3-evidence:allocation-a','allocation-a','order-a',?,'EGP','1000','0',?,? ,?,'preparing')
    `).run(settlementId,"merchant-a",hold.holdId,POLICY,JSON.stringify(plan),"c".repeat(64),settlementId);
    expect(() => sqlite.query(`
      INSERT INTO commission_referral_v3_tahawy_only_settlement_lines(
        id,settlement_id,source_mechanism,effective_mechanism,subpath,recipient_id,
        disposition,disposition_reason,amount_tahawy,depth_from_root,idempotency_key
      ) VALUES ('bad-line',?,'vertical','vertical','vertical_customer','recipient-b',
        'reward','eligible_beneficiary','1000',0,'bad-line')
    `).run(settlementId)).toThrow(/TAHAWY-only settlement line must match the exact verified evidence disposition/);
  } finally {
    sqlite.close();
  }
});

test("TAHAWY-only hold SQL guard rejects incomplete source-pool reservation", () => {
  const sqlite = createDatabase({ verticalMinor: 0, horizontalMinor: 0 });
  try {
    sqlite.query(`
      INSERT INTO commission_referral_v3_tahawy_holds(
        id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
        vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,
        idempotency_key,status
      ) VALUES (?,?,?,?,?,?,?,?,?,?,'preparing')
    `).run(
      "referral-v3-tahawy-hold:allocation-a","referral-v3-enrollment:allocation-a","referral-v3-evidence:allocation-a",
      "allocation-a","order-a",POLICY,"1000","1000","d".repeat(64),
      "referral-v3-tahawy-hold:allocation-a",
    );

    expect(() => sqlite.query(`
      UPDATE commission_referral_v3_tahawy_holds
      SET status='held',held_at=datetime('now')
      WHERE id='referral-v3-tahawy-hold:allocation-a'
    `).run()).toThrow(/exact vertical and horizontal source-pool reservation/);
    expect(sqlite.query(
      "SELECT status FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-a'",
    ).get()).toEqual({ status: "preparing" });

    expect(() => sqlite.query(`
      INSERT INTO commission_referral_v3_tahawy_hold_lines(
        id,hold_id,source_mechanism,amount_tahawy,idempotency_key
      ) VALUES (?,?,?,?,?)
    `).run(
      "referral-v3-tahawy-hold-line:referral-v3-tahawy-hold:allocation-a:vertical",
      "referral-v3-tahawy-hold:allocation-a","vertical","999",
      "referral-v3-tahawy-hold-line:referral-v3-tahawy-hold:allocation-a:vertical",
    )).toThrow(/exact positive immutable source pool/);
  } finally {
    sqlite.close();
  }
});

test("cash-backed mixed-unit V3 settlement references its independent TAHAWY hold", async () => {
  const sqlite = createDatabase();
  try {
    const payload = await createPayload();
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result.ok).toBe(true);
    expect(sqlite.query(
      "SELECT reserve_id,tahawy_hold_id,status FROM commission_referral_v3_settlements WHERE id='referral-v3-settlement:allocation-a'",
    ).get()).toEqual({
      reserve_id: "reserve-a",
      tahawy_hold_id: "referral-v3-tahawy-hold:allocation-a",
      status: "committed",
    });
    expect(sqlite.query(
      "SELECT status,vertical_source_pool_tahawy,horizontal_source_pool_tahawy FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-a'",
    ).get()).toEqual({
      status: "held", vertical_source_pool_tahawy: "1000", horizontal_source_pool_tahawy: "1000",
    });
  } finally {
    sqlite.close();
  }
});

test("TAHAWY-only V3 pools use a separate exact append-only hold ledger", async () => {
  const sqlite = createDatabase({ verticalMinor: 0, horizontalMinor: 0 });
  try {
    const db = createD1Adapter(sqlite);
    const first = await persistReferralV3TahawyOnlyHold(db, "allocation-a");
    expect(first).toEqual({
      ok: true, repeated: false,
      holdId: "referral-v3-tahawy-hold:allocation-a", lineCount: 2,
    });

    const retry = await persistReferralV3TahawyOnlyHold(db, "allocation-a");
    expect(retry).toEqual({
      ok: true, repeated: true,
      holdId: "referral-v3-tahawy-hold:allocation-a", lineCount: 2,
    });
    expect(sqlite.query(
      "SELECT status,vertical_source_pool_tahawy,horizontal_source_pool_tahawy FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-a'",
    ).get()).toEqual({
      status: "held", vertical_source_pool_tahawy: "1000", horizontal_source_pool_tahawy: "1000",
    });
    expect(sqlite.query(
      "SELECT source_mechanism,amount_tahawy FROM commission_referral_v3_tahawy_hold_lines WHERE hold_id='referral-v3-tahawy-hold:allocation-a' ORDER BY source_mechanism",
    ).all()).toEqual([
      { source_mechanism: "horizontal", amount_tahawy: "1000" },
      { source_mechanism: "vertical", amount_tahawy: "1000" },
    ]);
    expect(sqlite.query(
      "SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-a' AND bucket_key='referral'",
    ).get()).toEqual({ count: 0 });

    expect(() => sqlite.query(
      "UPDATE commission_referral_v3_tahawy_holds SET vertical_source_pool_tahawy='999' WHERE allocation_id='allocation-a'",
    ).run()).toThrow(/immutable/);
    expect(() => sqlite.query(
      "DELETE FROM commission_referral_v3_tahawy_hold_lines WHERE hold_id='referral-v3-tahawy-hold:allocation-a'",
    ).run()).toThrow(/append-only/);
  } finally {
    sqlite.close();
  }
});

/**
 * Mirrors the mixed-unit hold phase performed inside the production V3 writer.
 * These SQL-guard tests need a committed hold while deliberately bypassing the
 * settlement writer so they can attempt their own malformed settlement rows.
 */
function persistMixedTahawyHoldForSqlGuard(
  sqlite: Database,
  sourcePools: { vertical: string; horizontal: string },
) {
  const holdId = "referral-v3-tahawy-hold:allocation-a";
  sqlite.query(`
    INSERT INTO commission_referral_v3_tahawy_holds(
      id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
      vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,
      idempotency_key,status
    ) VALUES (?,?,?,?,?,?,?,?,?,?,'preparing')
  `).run(
    holdId, "referral-v3-enrollment:allocation-a", "referral-v3-evidence:allocation-a",
    "allocation-a", "order-a", POLICY, sourcePools.vertical, sourcePools.horizontal, "d".repeat(64), holdId,
  );
  for (const [source, amount] of [
    ["vertical", sourcePools.vertical], ["horizontal", sourcePools.horizontal],
  ] as const) {
    if (amount === "0") continue;
    const key = `referral-v3-tahawy-hold-line:${holdId}:${source}`;
    sqlite.query(`
      INSERT INTO commission_referral_v3_tahawy_hold_lines(
        id,hold_id,source_mechanism,amount_tahawy,idempotency_key
      ) VALUES (?,?,?,?,?)
    `).run(key, holdId, source, amount, key);
  }
  sqlite.query(`
    UPDATE commission_referral_v3_tahawy_holds
    SET status='held',held_at=datetime('now')
    WHERE id=? AND status='preparing'
  `).run(holdId);
  return holdId;
}

function createD1Adapter(sqlite: Database, options: { loseAcknowledgement?: boolean; failLineInsert?: boolean; failCashlessLineInsert?: boolean; failCommitTransition?: boolean; failCashlessCommitTransition?: boolean } = {}) {
  let loseAcknowledgement = options.loseAcknowledgement ?? false;
  if (options.failLineInsert) {
    sqlite.exec(`CREATE TRIGGER injected_v3_line_failure BEFORE INSERT ON commission_referral_v3_settlement_lines
      BEGIN SELECT RAISE(ABORT,'injected V3 line failure'); END`);
  }
  if (options.failCashlessLineInsert) {
    sqlite.exec(`CREATE TRIGGER injected_v3_cashless_line_failure BEFORE INSERT ON commission_referral_v3_tahawy_only_settlement_lines
      BEGIN SELECT RAISE(ABORT,'injected V3 cashless line failure'); END`);
  }
  if (options.failCommitTransition) {
    sqlite.exec(`CREATE TRIGGER injected_v3_commit_transition_failure BEFORE UPDATE OF status ON commission_referral_v3_settlements
      WHEN NEW.status='committed'
      BEGIN SELECT RAISE(ABORT,'injected V3 final commit transition failure'); END`);
  }
  if (options.failCashlessCommitTransition) {
    sqlite.exec(`CREATE TRIGGER injected_v3_cashless_commit_transition_failure BEFORE UPDATE OF status ON commission_referral_v3_tahawy_only_settlements
      WHEN NEW.status='committed'
      BEGIN SELECT RAISE(ABORT,'injected V3 cashless final commit transition failure'); END`);
  }
  const adapter = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async all<T>() { return { results: sqlite.query(sql).all(...values) as T[] }; },
        run() { return sqlite.query(sql).run(...values); },
      };
    },
    async batch(statements: Array<{ run(): unknown }>) {
      const execute = sqlite.transaction(() => statements.map((statement) => statement.run()));
      const result = execute();
      if (loseAcknowledgement) {
        loseAcknowledgement = false;
        throw new Error("simulated lost V3 D1 acknowledgement after commit");
      }
      return result;
    },
  };
  return adapter as unknown as Parameters<typeof persistReferralV3SettlementPlan>[0];
}

async function createPayload(treeWeightingRuleVersion = TREE_RULE, tahawyPools = { vertical: 1000n, horizontal: 1000n }) {
  return buildReferralV3SettlementPersistencePayload({
    settlementId: "referral-v3-settlement:allocation-a", preparedByUserId: "merchant-a", enrollmentId: "referral-v3-enrollment:allocation-a",
    evidenceSnapshotId: "referral-v3-evidence:allocation-a", evidenceSnapshotSha256: "d".repeat(64),
    reserveId: "reserve-a", allocationId: "allocation-a", orderId: "order-a",
    currency: "EGP", policyVersion: POLICY, treeWeightingRuleVersion,
    minorPools: { vertical: 100, horizontal: 100 },
    tahawyPools,
    minorPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputMinor: 200, totalAccountedMinor: 200,
      poolTransfers: [],
      lines: [
        { mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountMinor: 100, depthFromRoot: null },
        { mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountMinor: 100, depthFromRoot: null },
      ],
    },
    tahawyPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputTahawy: (tahawyPools.vertical + tahawyPools.horizontal).toString(), totalAccountedTahawy: (tahawyPools.vertical + tahawyPools.horizontal).toString(),
      poolTransfers: [],
      lines: [
        { mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountTahawy: tahawyPools.vertical.toString(), depthFromRoot: null },
        { mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountTahawy: tahawyPools.horizontal.toString(), depthFromRoot: null },
      ],
    },
  });
}



async function createTransferredPayload() {
  return buildReferralV3SettlementPersistencePayload({
    settlementId: "referral-v3-settlement:allocation-a", preparedByUserId: "merchant-a", enrollmentId: "referral-v3-enrollment:allocation-a",
    evidenceSnapshotId: "referral-v3-evidence:allocation-a", evidenceSnapshotSha256: "d".repeat(64),
    reserveId: "reserve-a", allocationId: "allocation-a", orderId: "order-a",
    currency: "EGP", policyVersion: POLICY, treeWeightingRuleVersion: TREE_RULE,
    minorPools: { vertical: 100, horizontal: 100 },
    tahawyPools: { vertical: 1000n, horizontal: 1000n },
    minorPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputMinor: 200, totalAccountedMinor: 200,
      poolTransfers: [{ sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 100 }],
      lines: [
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", amountMinor: 150, depthFromRoot: null },
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", amountMinor: 50, depthFromRoot: null },
      ],
    },
    tahawyPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputTahawy: "2000", totalAccountedTahawy: "2000",
      poolTransfers: [{ sourceMechanism: "vertical", destinationMechanism: "horizontal", amountTahawy: "1000" }],
      lines: [
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", amountTahawy: "1500", depthFromRoot: null },
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", amountTahawy: "500", depthFromRoot: null },
      ],
    },
  });
}



async function createHeldTransferredPayload() {
  return buildReferralV3SettlementPersistencePayload({
    settlementId: "referral-v3-settlement:allocation-a", preparedByUserId: "merchant-a", enrollmentId: "referral-v3-enrollment:allocation-a",
    evidenceSnapshotId: "referral-v3-evidence:allocation-a", evidenceSnapshotSha256: "d".repeat(64),
    reserveId: "reserve-a", allocationId: "allocation-a", orderId: "order-a",
    currency: "EGP", policyVersion: POLICY, treeWeightingRuleVersion: TREE_RULE,
    minorPools: { vertical: 100, horizontal: 100 },
    tahawyPools: { vertical: 1000n, horizontal: 1000n },
    minorPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputMinor: 200, totalAccountedMinor: 200,
      poolTransfers: [{ sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 100 }],
      lines: [
        { mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountMinor: 200, depthFromRoot: null },
      ],
    },
    tahawyPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputTahawy: "2000", totalAccountedTahawy: "2000",
      poolTransfers: [{ sourceMechanism: "vertical", destinationMechanism: "horizontal", amountTahawy: "1000" }],
      lines: [
        { mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountTahawy: "2000", depthFromRoot: null },
      ],
    },
  });
}



async function createFractionalHorizontalPayload(options: { verticalMinor?: number; verticalTahawy?: bigint } = {}) {
  const verticalMinor = options.verticalMinor ?? 0;
  const verticalTahawy = options.verticalTahawy ?? 0n;
  return buildReferralV3SettlementPersistencePayload({
    settlementId: "referral-v3-settlement:allocation-a", preparedByUserId: "merchant-a", enrollmentId: "referral-v3-enrollment:allocation-a",
    evidenceSnapshotId: "referral-v3-evidence:allocation-a", evidenceSnapshotSha256: "d".repeat(64),
    reserveId: "reserve-a", allocationId: "allocation-a", orderId: "order-a",
    currency: "EGP", policyVersion: POLICY, treeWeightingRuleVersion: TREE_RULE,
    minorPools: { vertical: verticalMinor, horizontal: 199 },
    tahawyPools: { vertical: verticalTahawy, horizontal: 2001n },
    minorPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a",
      totalInputMinor: verticalMinor + 199, totalAccountedMinor: verticalMinor + 199, poolTransfers: [],
      lines: [
        ...(verticalMinor > 0 ? [{ mechanism: "vertical" as const, subpath: null, recipientId: null, disposition: "budget_surplus" as const, dispositionReason: "verified_absent" as const, amountMinor: verticalMinor, depthFromRoot: null }] : []),
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", amountMinor: 99, depthFromRoot: null },
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", amountMinor: 99, depthFromRoot: null },
        { mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "fractional_remainder", amountMinor: 1, depthFromRoot: null },
      ],
    },
    tahawyPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a",
      totalInputTahawy: (verticalTahawy + 2001n).toString(), totalAccountedTahawy: (verticalTahawy + 2001n).toString(), poolTransfers: [],
      lines: [
        ...(verticalTahawy > 0n ? [{ mechanism: "vertical" as const, subpath: null, recipientId: null, disposition: "budget_surplus" as const, dispositionReason: "verified_absent" as const, amountTahawy: verticalTahawy.toString(), depthFromRoot: null }] : []),
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", amountTahawy: "1000", depthFromRoot: null },
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", amountTahawy: "1000", depthFromRoot: null },
        { mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "fractional_remainder", amountTahawy: "1", depthFromRoot: null },
      ],
    },
  });
}

test("V3 writer conserves mixed vertical no-attribution and horizontal fractional-remainder surplus", async () => {
  const sqlite = createDatabase({
    horizontalPresent: true,
    verticalMinor: 100,
    horizontalMinor: 199,
    verticalTahawy: "500",
    horizontalTahawy: "2001",
  });
  try {
    const payload = await createFractionalHorizontalPayload({ verticalMinor: 100, verticalTahawy: 500n });
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: true, repeated: false, lineCount: 4, transferCount: 0 });
    expect(sqlite.query("SELECT source_mechanism_minor,disposition_reason,amount_minor,amount_tahawy FROM commission_referral_v3_settlement_lines WHERE disposition='budget_surplus' ORDER BY source_mechanism_minor").all())
      .toEqual([
        { source_mechanism_minor: "horizontal", disposition_reason: "fractional_remainder", amount_minor: 1, amount_tahawy: "1" },
        { source_mechanism_minor: "vertical", disposition_reason: "verified_absent", amount_minor: 100, amount_tahawy: "500" },
      ]);
    expect(sqlite.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved", amount_minor: 299 });
  } finally {
    sqlite.close();
  }
});

test("V3 database permits only evidence-backed horizontal fractional remainder surplus", async () => {
  const sqlite = createDatabase({
    horizontalPresent: true,
    verticalMinor: 0,
    horizontalMinor: 199,
    verticalTahawy: "0",
    horizontalTahawy: "2001",
  });
  try {
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), await createFractionalHorizontalPayload());
    expect(result).toEqual({ ok: true, repeated: false, lineCount: 3, transferCount: 0 });
    expect(sqlite.query("SELECT disposition_reason,amount_minor,amount_tahawy FROM commission_referral_v3_settlement_lines WHERE disposition='budget_surplus'").get())
      .toEqual({ disposition_reason: "fractional_remainder", amount_minor: 1, amount_tahawy: "1" });
  } finally {
    sqlite.close();
  }
});

test("V3 writer transfers an absent mechanism into an unverified path and keeps the entire pool held", async () => {
  const sqlite = createDatabase({ horizontalUnverified: true });
  try {
    const payload = await createHeldTransferredPayload();
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: true, repeated: false, lineCount: 2, transferCount: 1 });
    expect(sqlite.query("SELECT disposition,disposition_reason,COUNT(*) AS count FROM commission_referral_v3_settlement_lines GROUP BY disposition,disposition_reason").all())
      .toEqual([{ disposition: "held", disposition_reason: "evidence_unverified", count: 2 }]);
    expect(sqlite.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved", amount_minor: 200 });
  } finally {
    sqlite.close();
  }
});

test("V3 writer persists transferred pools with independent minor and TAHAWY line boundaries", async () => {
  const sqlite = createDatabase({ horizontalPresent: true });
  try {
    const payload = await createTransferredPayload();
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: true, repeated: false, lineCount: 3, transferCount: 1 });
    const lines = sqlite.query(`SELECT source_mechanism_minor,source_mechanism_tahawy,amount_minor,amount_tahawy
      FROM commission_referral_v3_settlement_lines ORDER BY id`).all() as Array<{
        source_mechanism_minor: string; source_mechanism_tahawy: string;
        amount_minor: number; amount_tahawy: string;
      }>;
    expect(lines.reduce((sum, line) => sum + line.amount_minor, 0)).toBe(200);
    expect(lines.reduce((sum, line) => sum + BigInt(line.amount_tahawy), 0n)).toBe(2000n);
    expect(lines.filter((line) => line.source_mechanism_minor === "vertical")
      .reduce((sum, line) => sum + line.amount_minor, 0)).toBe(100);
    expect(lines.filter((line) => line.source_mechanism_tahawy === "vertical")
      .reduce((sum, line) => sum + BigInt(line.amount_tahawy), 0n)).toBe(1000n);
  } finally {
    sqlite.close();
  }
});

test("V3 SQL commit guard conserves arbitrary-precision TAHAWY source pools independently of minor units", async () => {
  const vertical = 1000000000000000000000000000000000000n;
  const horizontal = 123456789012345678901234567890n;
  const sqlite = createDatabase({
    verticalTahawy: vertical.toString(),
    horizontalTahawy: horizontal.toString(),
  });
  try {
    const payload = await createPayload(TREE_RULE, { vertical, horizontal });
    persistMixedTahawyHoldForSqlGuard(sqlite, { vertical: vertical.toString(), horizontal: horizontal.toString() });
    const verticalLine = payload.lines.find((line) => line.sourceMechanismTahawy === "vertical");
    const horizontalLine = payload.lines.find((line) => line.sourceMechanismTahawy === "horizontal");
    if (!verticalLine || !horizontalLine) throw new Error("expected both TAHAWY source lines");

    const header = payload.settlement;
    sqlite.query(`
      INSERT INTO commission_referral_v3_settlements(
        id,prepared_by_user_id,enrollment_id,evidence_snapshot_id,reserve_id,tahawy_hold_id,allocation_id,order_id,policy_version,currency,
        vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
        horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key,status
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'preparing')
    `).run(
      header.id,header.preparedByUserId,header.enrollmentId,header.evidenceSnapshotId,header.reserveId,header.tahawyHoldId,header.allocationId,
      header.orderId,header.policyVersion,header.currency,header.verticalSourcePoolMinor,
      header.horizontalSourcePoolMinor,header.verticalSourcePoolTahawy,header.horizontalSourcePoolTahawy,
      header.planJson,header.planSha256,header.idempotencyKey,
    );

    for (const line of payload.lines) {
      const amountTahawy = line.id === verticalLine.id
        ? (vertical - 1n).toString()
        : line.amountTahawy;
      sqlite.query(`
        INSERT INTO commission_referral_v3_settlement_lines(
          id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
          subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
          depth_from_root,idempotency_key
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        line.id,line.settlementId,line.sourceMechanismMinor,line.sourceMechanismTahawy,
        line.effectiveMechanism,line.subpath,line.recipientId,line.disposition,
        line.dispositionReason,line.amountMinor,amountTahawy,line.depthFromRoot,line.idempotencyKey,
      );
    }

    sqlite.query(`
      INSERT INTO commission_referral_v3_settlement_lines(
        id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
        subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
        depth_from_root,idempotency_key
      ) VALUES ('extra-carry-line',?,'vertical','vertical','vertical',NULL,NULL,
        'budget_surplus','verified_absent',0,'2',NULL,'extra-carry-line')
    `).run(header.id);

    expect(() => sqlite.query(
      "UPDATE commission_referral_v3_settlements SET status='committed',committed_at=datetime('now') WHERE id=?",
    ).run(header.id)).toThrow(/arbitrary-precision TAHAWY source-pool conservation/);
    expect(sqlite.query("SELECT status FROM commission_referral_v3_settlements WHERE id=?").get(header.id))
      .toEqual({ status: "preparing" });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 SQL commit guard accepts exact multi-line TAHAWY sums with carry beyond 64-bit", async () => {
  const vertical = 1000000000000000000000000000000000000n;
  const horizontal = 123456789012345678901234567890n;
  const sqlite = createDatabase({
    verticalTahawy: vertical.toString(),
    horizontalTahawy: horizontal.toString(),
  });
  try {
    const payload = await createPayload(TREE_RULE, { vertical, horizontal });
    const holdId = persistMixedTahawyHoldForSqlGuard(sqlite, { vertical: vertical.toString(), horizontal: horizontal.toString() });
    const verticalLine = payload.lines.find((line) => line.sourceMechanismTahawy === "vertical");
    if (!verticalLine) throw new Error("expected vertical TAHAWY source line");
    const header = payload.settlement;
    sqlite.query(`
      INSERT INTO commission_referral_v3_settlements(
        id,prepared_by_user_id,enrollment_id,evidence_snapshot_id,reserve_id,tahawy_hold_id,allocation_id,order_id,policy_version,currency,
        vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
        horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key,status
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'preparing')
    `).run(
      header.id,header.preparedByUserId,header.enrollmentId,header.evidenceSnapshotId,header.reserveId,header.tahawyHoldId,header.allocationId,
      header.orderId,header.policyVersion,header.currency,header.verticalSourcePoolMinor,
      header.horizontalSourcePoolMinor,header.verticalSourcePoolTahawy,header.horizontalSourcePoolTahawy,
      header.planJson,header.planSha256,header.idempotencyKey,
    );
    for (const line of payload.lines) {
      const amountTahawy = line.id === verticalLine.id
        ? (vertical - 1n).toString()
        : line.amountTahawy;
      sqlite.query(`
        INSERT INTO commission_referral_v3_settlement_lines(
          id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
          subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
          depth_from_root,idempotency_key
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        line.id,line.settlementId,line.sourceMechanismMinor,line.sourceMechanismTahawy,
        line.effectiveMechanism,line.subpath,line.recipientId,line.disposition,
        line.dispositionReason,line.amountMinor,amountTahawy,line.depthFromRoot,line.idempotencyKey,
      );
    }
    sqlite.query(`
      INSERT INTO commission_referral_v3_settlement_lines(
        id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
        subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
        depth_from_root,idempotency_key
      ) VALUES ('extra-carry-line',?,'vertical','vertical','vertical',NULL,NULL,
        'budget_surplus','verified_absent',0,'1',NULL,'extra-carry-line')
    `).run(header.id);

    sqlite.query(
      "UPDATE commission_referral_v3_settlements SET status='committed',committed_at=datetime('now') WHERE id=?",
    ).run(header.id);
    expect(sqlite.query("SELECT status FROM commission_referral_v3_settlements WHERE id=?").get(header.id))
      .toEqual({ status: "committed" });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 writer atomically persists source-conserved plan and reads back exact committed facts", async () => {
  const sqlite = createDatabase();
  try {
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), await createPayload());
    expect(result).toEqual({ ok: true, repeated: false, lineCount: 2, transferCount: 0 });
    expect(sqlite.query("SELECT status FROM commission_referral_v3_settlements WHERE id='referral-v3-settlement:allocation-a'").get())
      .toEqual({ status: "committed" });
    expect(sqlite.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved", amount_minor: 200 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines").get())
      .toEqual({ count: 2 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("committed V3 settlement, transfer, and line facts reject mutation and deletion", async () => {
  const sqlite = createDatabase({ horizontalPresent: true });
  try {
    const payload = await createTransferredPayload();
    const db = createD1Adapter(sqlite);
    expect(await persistReferralV3SettlementPlan(db, payload))
      .toEqual({ ok: true, repeated: false, lineCount: 3, transferCount: 1 });

    expect(() => sqlite.query(
      "UPDATE commission_referral_v3_settlements SET plan_sha256=? WHERE id=?",
    ).run("f".repeat(64), payload.settlement.id)).toThrow(/immutable/);
    expect(() => sqlite.query(
      "DELETE FROM commission_referral_v3_settlements WHERE id=?",
    ).run(payload.settlement.id)).toThrow(/append-only/);
    expect(() => sqlite.query(
      "UPDATE commission_referral_v3_pool_transfers SET amount_minor=amount_minor-1 WHERE settlement_id=?",
    ).run(payload.settlement.id)).toThrow(/immutable/);
    expect(() => sqlite.query(
      "DELETE FROM commission_referral_v3_pool_transfers WHERE settlement_id=?",
    ).run(payload.settlement.id)).toThrow(/append-only/);
    expect(() => sqlite.query(
      "UPDATE commission_referral_v3_settlement_lines SET amount_minor=amount_minor-1 WHERE settlement_id=?",
    ).run(payload.settlement.id)).toThrow(/immutable/);
    expect(() => sqlite.query(
      "DELETE FROM commission_referral_v3_settlement_lines WHERE settlement_id=?",
    ).run(payload.settlement.id)).toThrow(/append-only/);

    expect(await persistReferralV3SettlementPlan(db, payload))
      .toEqual({ ok: true, repeated: true, lineCount: 3, transferCount: 1 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 writer rejects duplicate semantic source segments even when pool totals and row keys are rewritten", async () => {
  const sqlite = createDatabase();
  try {
    const payload = await createPayload();
    const original = payload.lines[0];
    const semanticKey = JSON.stringify([
      original.effectiveMechanism, original.subpath, original.recipientId,
      original.disposition, original.dispositionReason, original.depthFromRoot,
    ]);
    const firstKey = `referral-v3-line:${JSON.stringify([
      payload.settlement.orderId, semanticKey, original.sourceMechanismMinor,
      original.sourceMechanismTahawy, 0,
    ])}`;
    const secondKey = `referral-v3-line:${JSON.stringify([
      payload.settlement.orderId, semanticKey, original.sourceMechanismMinor,
      original.sourceMechanismTahawy, 1,
    ])}`;
    const first = {
      ...original, id: firstKey, amountMinor: 40, amountTahawy: "400",
      idempotencyKey: firstKey,
    };
    const second = {
      ...original, id: secondKey, amountMinor: 60, amountTahawy: "600",
      idempotencyKey: secondKey,
    };
    payload.lines = [first, second, ...payload.lines.slice(1)];
    const plan = JSON.parse(payload.settlement.planJson) as Record<string, unknown>;
    plan.lines = payload.lines.map(({ id: _id, settlementId: _settlementId, ...line }) => line);
    payload.settlement.planJson = JSON.stringify(plan);
    const digest = await crypto.subtle.digest(
      "SHA-256", new TextEncoder().encode(payload.settlement.planJson),
    );
    payload.settlement.planSha256 = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");

    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("V3 writer resolves lost batch acknowledgement and exact same-key retry idempotently", async () => {
  const sqlite = createDatabase();
  try {
    const payload = await createPayload();
    const db = createD1Adapter(sqlite, { loseAcknowledgement: true });
    expect(await persistReferralV3SettlementPlan(db, payload))
      .toEqual({ ok: true, repeated: true, lineCount: 2, transferCount: 0 });
    expect(await persistReferralV3SettlementPlan(db, payload))
      .toEqual({ ok: true, repeated: true, lineCount: 2, transferCount: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 1 });
  } finally {
    sqlite.close();
  }
});

test("V3 writer rolls back all settlement facts on a line failure", async () => {
  const sqlite = createDatabase();
  try {
    const result = await persistReferralV3SettlementPlan(
      createD1Adapter(sqlite, { failLineInsert: true }),
      await createPayload(),
    );
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_pool_transfers").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});

test("V3 writer rolls back every destination and TAHAWY hold when the final commit transition fails", async () => {
  const sqlite = createDatabase();
  try {
    const result = await persistReferralV3SettlementPlan(
      createD1Adapter(sqlite, { failCommitTransition: true }),
      await createPayload(),
    );
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    for (const table of [
      "commission_referral_v3_settlements",
      "commission_referral_v3_pool_transfers",
      "commission_referral_v3_settlement_lines",
      "commission_referral_v3_tahawy_holds",
      "commission_referral_v3_tahawy_hold_lines",
    ]) {
      expect(sqlite.query(`SELECT COUNT(*) AS count FROM ${table}`).get()).toEqual({ count: 0 });
    }
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});

test("V3 writer refuses a payload whose original source pools do not conserve", async () => {
  const sqlite = createDatabase();
  try {
    const payload = await createPayload();
    payload.lines[0].amountMinor = 99;
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("concurrent V3 same-key writers converge on one exact committed settlement", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite);
    const payload = await createPayload();
    const results = await Promise.all([
      persistReferralV3SettlementPlan(db, payload),
      persistReferralV3SettlementPlan(db, payload),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(results.filter((result) => result.ok && !result.repeated)).toHaveLength(1);
    expect(results.filter((result) => result.ok && result.repeated)).toHaveLength(1);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines").get())
      .toEqual({ count: 2 });
  } finally {
    sqlite.close();
  }
});


test("V3 writer rejects a different conserved plan that reuses a committed idempotency key", async () => {
  const sqlite = createDatabase();
  try {
    const db = createD1Adapter(sqlite);
    const first = await createPayload();
    const conflicting = structuredClone(first);
    conflicting.lines[0].amountMinor += 1;
    conflicting.lines[1].amountMinor -= 1;
    const canonicalPlan = JSON.parse(conflicting.settlement.planJson) as {
      lines: Array<{ amountMinor: number }>;
    };
    canonicalPlan.lines[0].amountMinor += 1;
    canonicalPlan.lines[1].amountMinor -= 1;
    conflicting.settlement.planJson = JSON.stringify(canonicalPlan);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(conflicting.settlement.planJson),
    );
    conflicting.settlement.planSha256 = Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0")).join("");

    expect(await persistReferralV3SettlementPlan(db, first))
      .toEqual({ ok: true, repeated: false, lineCount: 2, transferCount: 0 });
    expect(await persistReferralV3SettlementPlan(db, conflicting))
      .toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines").get())
      .toEqual({ count: 2 });
    const storedDigest = sqlite.query(
      "SELECT plan_sha256 FROM commission_referral_v3_settlements WHERE idempotency_key=?",
    ).get("referral-v3-settlement:allocation-a") as { plan_sha256: string };
    expect(storedDigest.plan_sha256).toBe(first.settlement.planSha256);
  } finally {
    sqlite.close();
  }
});


test("V3 writer refuses an allocation already present in the V2 settlement ledger", async () => {
  const sqlite = createDatabase({ omitEnrollment: true });
  try {
    sqlite.query("INSERT INTO commission_referral_settlements(id,allocation_id) VALUES ('legacy-settlement','allocation-a')").run();
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), await createPayload());
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 fulfilled-order evidence snapshot writer persists immutable digest and retries exactly", async () => {
  const sqlite = createDatabase({ omitEvidence: true });
  try {
    const absent = (subjectId: string, source: string, id: string) => ({
      state: "verified_absent" as const, orderId: "order-a", subjectId, source,
      evidenceIds: [id], beneficiaryIds: [], snapshotDigest: "b".repeat(64), authoritativeComplete: true as const,
    });
    const snapshot = validateReferralV3OrderEvidence({
      orderId: "order-a", merchantId: "merchant-a", customerId: "customer-a",
      verticalMerchant: absent("merchant-a", "referral_tree_edges.role_bound.merchant.fulfilled_order", "vm"),
      verticalCustomer: absent("customer-a", "referral_tree_edges.role_bound.customer.fulfilled_order", "vc"),
      horizontalMerchant: absent("merchant-a","stockout_route_order_intents.accepted_order_preflight", "hm"),
    });
    const snapshotDigest = await digestReferralV3OrderEvidenceSnapshot(snapshot);
    const evidence = {
      status: "resolved" as const, orderId: "order-a", allocationId: "allocation-a",
      merchantId: "merchant-a", customerId: "customer-a", snapshot, snapshotDigest,
    };
    const db = createD1Adapter(sqlite);
    const first = await persistReferralV3EvidenceSnapshot(db, "referral-v3-enrollment:allocation-a", evidence);
    expect(first).toMatchObject({ ok: true, repeated: false, snapshotId: "referral-v3-evidence:allocation-a" });
    const retry = await persistReferralV3EvidenceSnapshot(db, "referral-v3-enrollment:allocation-a", evidence);
    expect(retry).toMatchObject({ ok: true, repeated: true, snapshotId: "referral-v3-evidence:allocation-a" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});

test("V3 evidence snapshot writer fails closed when the canonical digest is altered", async () => {
  const sqlite = createDatabase({ omitEvidence: true });
  try {
    const absent = (subjectId: string, source: string, id: string) => ({
      state: "verified_absent" as const, orderId: "order-a", subjectId, source,
      evidenceIds: [id], beneficiaryIds: [], snapshotDigest: "b".repeat(64), authoritativeComplete: true as const,
    });
    const snapshot = validateReferralV3OrderEvidence({
      orderId: "order-a", merchantId: "merchant-a", customerId: "customer-a",
      verticalMerchant: absent("merchant-a", "referral_tree_edges.role_bound.merchant.fulfilled_order", "vm"),
      verticalCustomer: absent("customer-a", "referral_tree_edges.role_bound.customer.fulfilled_order", "vc"),
      horizontalMerchant: absent("merchant-a","stockout_route_order_intents.accepted_order_preflight", "hm"),
    });
    const result = await persistReferralV3EvidenceSnapshot(createD1Adapter(sqlite), "referral-v3-enrollment:allocation-a", {
      status: "resolved", orderId: "order-a", allocationId: "allocation-a",
      merchantId: "merchant-a", customerId: "customer-a", snapshot, snapshotDigest: "a".repeat(64),
    });
    expect(result).toEqual({ ok: false, reason: "evidence_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("V3 evidence snapshot writer resolves a lost insert acknowledgement by exact readback", async () => {
  const sqlite = createDatabase({ omitEvidence: true });
  try {
    const absent = (subjectId: string, source: string, id: string) => ({
      state: "verified_absent" as const, orderId: "order-a", subjectId, source,
      evidenceIds: [id], beneficiaryIds: [], snapshotDigest: "b".repeat(64), authoritativeComplete: true as const,
    });
    const snapshot = validateReferralV3OrderEvidence({
      orderId: "order-a", merchantId: "merchant-a", customerId: "customer-a",
      verticalMerchant: absent("merchant-a", "referral_tree_edges.role_bound.merchant.fulfilled_order", "vm"),
      verticalCustomer: absent("customer-a", "referral_tree_edges.role_bound.customer.fulfilled_order", "vc"),
      horizontalMerchant: absent("merchant-a","stockout_route_order_intents.accepted_order_preflight", "hm"),
    });
    const evidence = {
      status: "resolved" as const, orderId: "order-a", allocationId: "allocation-a",
      merchantId: "merchant-a", customerId: "customer-a", snapshot,
      snapshotDigest: await digestReferralV3OrderEvidenceSnapshot(snapshot),
    };
    const result = await persistReferralV3EvidenceSnapshot(
      createD1Adapter(sqlite, { loseAcknowledgement: true }), "referral-v3-enrollment:allocation-a", evidence,
    );
    expect(result).toMatchObject({ ok: true, repeated: true, snapshotId: "referral-v3-evidence:allocation-a" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get())
      .toEqual({ count: 1 });
  } finally {
    sqlite.close();
  }
});


test("V3 persistence payload rejects unknown registration weighting rule versions", async () => {
  await expect(createPayload("registration-tree-unknown")).rejects.toThrow(
    /not bound to one conserved order plan/,
  );
});


test("V3 evidence writer persists an explicit unverified path so its full share can remain held", async () => {
  const sqlite = createDatabase({ omitEvidence: true });
  try {
    const absent = (subjectId: string, source: string, id: string) => ({
      state: "verified_absent" as const, orderId: "order-a", subjectId, source,
      evidenceIds: [id], beneficiaryIds: [], snapshotDigest: "b".repeat(64), authoritativeComplete: true as const,
    });
    const snapshot = validateReferralV3OrderEvidence({
      orderId: "order-a", merchantId: "merchant-a", customerId: "customer-a",
      verticalMerchant: absent("merchant-a", "referral_tree_edges.role_bound.merchant.fulfilled_order", "vm"),
      verticalCustomer: absent("customer-a", "referral_tree_edges.role_bound.customer.fulfilled_order", "vc"),
      horizontalMerchant: {
        state: "unverified", orderId: "order-a", subjectId: "merchant-a",
        source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
        evidenceIds: ["hm-incomplete"], beneficiaryIds: [], snapshotDigest: null, authoritativeComplete: false,
      },
    });
    const snapshotDigest = await digestReferralV3OrderEvidenceSnapshot(snapshot);
    const result = await persistReferralV3EvidenceSnapshot(createD1Adapter(sqlite), "referral-v3-enrollment:allocation-a", {
      status: "unverified", orderId: "order-a", allocationId: "allocation-a",
      merchantId: "merchant-a", customerId: "customer-a", snapshot, snapshotDigest,
    });
    expect(result).toMatchObject({ ok: true, repeated: false, snapshotId: "referral-v3-evidence:allocation-a" });
    const stored = sqlite.query("SELECT json_extract(snapshot_json,'$.evidence.horizontalMerchant.state') AS state FROM commission_referral_v3_evidence_snapshots")
      .get();
    expect(stored).toEqual({ state: "unverified" });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 database line guard rejects a reward beneficiary absent from the bound evidence snapshot", async () => {
  const sqlite = createDatabase({ horizontalPresent: true, horizontalBeneficiaries: ["merchant-b"] });
  try {
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), await createTransferredPayload());
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("a committed V3 plan blocks legacy V2 rewards, reclassification, settlement, and reserve release", async () => {
  const sqlite = createDatabase();
  try {
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), await createPayload());
    expect(result).toMatchObject({ ok: true, repeated: false });
    expect(() => sqlite.query(
      "INSERT INTO commission_referral_settlements(id,allocation_id) VALUES ('legacy-after-v3','allocation-a')",
    ).run()).toThrow(/V3 enrolled referral pool cannot enter the legacy V2 settlement ledger/);
    expect(() => sqlite.query(
      "INSERT INTO commission_reserve_reclassifications(id,allocation_id) VALUES ('legacy-reclass-after-v3','allocation-a')",
    ).run()).toThrow(/V3 enrolled referral pool cannot use legacy V2 reserve reclassification/);
    expect(() => sqlite.query(
      "INSERT INTO referral_tree_rewards(id,allocation_id) VALUES ('legacy-tree-after-v3','allocation-a')",
    ).run()).toThrow(/V3 enrolled referral pool cannot post a legacy V2 tree reward/);
    expect(() => sqlite.query(
      "INSERT INTO transaction_referral_rewards(id,allocation_id) VALUES ('legacy-transaction-after-v3','allocation-a')",
    ).run()).toThrow(/V3 enrolled referral pool cannot post a legacy V2 transaction reward/);
    expect(() => sqlite.query(
      "UPDATE commission_reserves SET status='released' WHERE id='reserve-a'",
    ).run()).toThrow(/V3 enrollment keeps the legacy referral reserve locked/);
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});

test("V3 settlement refuses an allocation with pre-existing legacy referral reward facts", async () => {
  const sqlite = createDatabase({ omitEnrollment: true });
  try {
    sqlite.query("INSERT INTO referral_tree_rewards(id,allocation_id) VALUES ('legacy-tree-before-v3','allocation-a')").run();
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), await createPayload());
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 writer rejects transfer rows that differ from the canonical hashed plan", async () => {
  const sqlite = createDatabase({ horizontalPresent: true });
  try {
    const payload = await createTransferredPayload();
    payload.transfers[0].amountMinor = 99;
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("V3 writer rejects a settlement primary key that diverges from its idempotency key", async () => {
  const sqlite = createDatabase();
  try {
    const payload = await createPayload();
    payload.settlement.id = "settlement-alias";
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("V3 enrollment locks the referral reserve before any legacy settlement writer can consume it", () => {
  const sqlite = createDatabase({ omitEnrollment: true });
  try {
    sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,
      horizontal_eligibility_snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
      100,100,"1000","1000",TREE_RULE,HORIZONTAL_RULE,"a".repeat(64),
      "referral-v3-enrollment:allocation-a",
    );
    expect(() => sqlite.query(
      "UPDATE commission_reserves SET status='released' WHERE allocation_id='allocation-a' AND bucket_key='referral'",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "DELETE FROM commission_reserves WHERE allocation_id='allocation-a' AND bucket_key='referral'",
    ).run()).toThrow();
    expect(sqlite.query(
      "SELECT status FROM commission_reserves WHERE allocation_id='allocation-a' AND bucket_key='referral'",
    ).get()).toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});


test("V3 enrollment blocks every legacy V2 referral posting family", () => {
  const sqlite = createDatabase({ omitEnrollment: true });
  try {
    sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,
      horizontal_eligibility_snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
      100,100,"1000","1000",TREE_RULE,HORIZONTAL_RULE,"a".repeat(64),
      "referral-v3-enrollment:allocation-a",
    );
    const blockedWrites = [
      "INSERT INTO commission_referral_settlements(id,allocation_id) VALUES ('legacy-settlement','allocation-a')",
      "INSERT INTO commission_reserve_reclassifications(id,allocation_id) VALUES ('legacy-reclass','allocation-a')",
      "INSERT INTO referral_tree_rewards(id,allocation_id) VALUES ('legacy-tree-reward','allocation-a')",
      "INSERT INTO transaction_referral_rewards(id,allocation_id) VALUES ('legacy-transaction-reward','allocation-a')",
      "INSERT INTO budget_surplus_entries(id,allocation_id,bucket_key) VALUES ('legacy-surplus','allocation-a','referral')",
      "INSERT INTO budget_surplus_tahawy_entries(id,allocation_id,component_key) VALUES ('legacy-tahawy-surplus','allocation-a','referral_tree')",
      "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('duplicate-referral-reserve','allocation-a','referral',200,'held_for_review','reserved')",
    ];
    for (const sql of blockedWrites) expect(() => sqlite.exec(sql)).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 1 });
  } finally {
    sqlite.close();
  }
});


test("V3 enrollment permits one exact referral reserve insert in the fulfillment batch and rejects a second", () => {
  const sqlite = createDatabase({ omitEnrollment: true });
  try {
    sqlite.exec("DELETE FROM commission_reserves WHERE allocation_id='allocation-a' AND bucket_key='referral'");
    sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,
      horizontal_eligibility_snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
      100,100,"1000","1000",TREE_RULE,HORIZONTAL_RULE,"a".repeat(64),
      "referral-v3-enrollment:allocation-a",
    );
    expect(() => sqlite.query(
      "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('reserve-first','allocation-a','referral',200,'held_for_review','reserved')",
    ).run()).toThrow();
    sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    sqlite.query(
      "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('reserve-first','allocation-a','referral',200,'held_for_review','reserved')",
    ).run();
    expect(() => sqlite.query(
      "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('reserve-second','allocation-a','referral',200,'held_for_review','reserved')",
    ).run()).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-a' AND bucket_key='referral'").get())
      .toEqual({ count: 1 });
  } finally {
    sqlite.close();
  }
});


test("zero minor-unit referral pools stay outside V3 enrollment and its reserve-backed settlement ledger", async () => {
  const sqlite = createDatabase({ omitEnrollment: true });
  try {
    sqlite.exec("DELETE FROM commission_reserves WHERE allocation_id='allocation-a' AND bucket_key='referral'; UPDATE commission_allocations SET referral_tree_share_minor=0,transaction_referral_share_minor=0,referral_share_minor=0,referral_tree_share_tahawy='0',transaction_referral_share_tahawy='0' WHERE id='allocation-a'");
    const result = await enrollAcceptedAllocationInReferralV3(createD1Adapter(sqlite), "allocation-a");
    expect(result).toEqual({ ok: false, reason: "enrollment_unverified" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 0 });
    expect(() => sqlite.query(`INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,
      horizontal_eligibility_snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "referral-v3-enrollment:allocation-a","allocation-a","order-a",POLICY,"EGP",
      0,0,"0","0",TREE_RULE,HORIZONTAL_RULE,"a".repeat(64),
      "referral-v3-enrollment:allocation-a",
    )).toThrow();
  } finally {
    sqlite.close();
  }
});


test("V3 writer persists TAHAWY-only source lines when minor-unit pool is zero", async () => {
  const sqlite = createDatabase({
    verticalMinor: 0,
    horizontalMinor: 100,
    verticalTahawy: "9",
    horizontalTahawy: "0",
  });
  try {
    const absent = (subjectId: string, source: string, evidenceId: string) => ({
      state: "verified_absent" as const,
      orderId: "order-a",
      subjectId,
      source,
      evidenceIds: [evidenceId],
      beneficiaryIds: [],
      snapshotDigest: "b".repeat(64),
      authoritativeComplete: true as const,
    });
    const orderEvidence = {
      orderId: "order-a",
      merchantId: "merchant-a",
      customerId: "customer-a",
      verticalMerchant: absent("merchant-a", "referral_tree_edges.role_bound.merchant.fulfilled_order", "merchant-ancestry-query"),
      verticalCustomer: absent("customer-a", "referral_tree_edges.role_bound.customer.fulfilled_order", "customer-ancestry-query"),
      horizontalMerchant: absent("merchant-a","stockout_route_order_intents.accepted_order_preflight", "horizontal-route-query"),
    };
    validateReferralV3OrderEvidence(orderEvidence);
    const minorPools = { vertical: 0, horizontal: 100 };
    const tahawyPools = { vertical: 9n, horizontal: 0n };
    const minorPlan = buildReferralV3SettlementPlan({
      orderEvidence,
      treeWeightingRuleVersion: TREE_RULE,
      verticalMerchantRecipients: [],
      verticalCustomerRecipients: [],
      horizontalMerchantRecipients: [],
      verticalPoolMinor: minorPools.vertical,
      horizontalPoolMinor: minorPools.horizontal,
    });
    const tahawyPlan = buildReferralV3SettlementPlanTahawy({
      orderEvidence,
      treeWeightingRuleVersion: TREE_RULE,
      verticalMerchantRecipients: [],
      verticalCustomerRecipients: [],
      horizontalMerchantRecipients: [],
      verticalPoolTahawy: tahawyPools.vertical,
      horizontalPoolTahawy: tahawyPools.horizontal,
    });
    const payload = await buildReferralV3SettlementPersistencePayload({
      settlementId: "referral-v3-settlement:allocation-a",
      preparedByUserId: "merchant-a",
      enrollmentId: "referral-v3-enrollment:allocation-a",
      evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      evidenceSnapshotSha256: "d".repeat(64),
      reserveId: "reserve-a",
      allocationId: "allocation-a",
      orderId: "order-a",
      currency: "EGP",
      policyVersion: POLICY,
      treeWeightingRuleVersion: TREE_RULE,
      minorPools,
      tahawyPools,
      minorPlan,
      tahawyPlan,
    });

    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toEqual({ ok: true, repeated: false, lineCount: 2, transferCount: 0 });
    const lines = sqlite.query(
      "SELECT effective_mechanism,amount_minor,amount_tahawy FROM commission_referral_v3_settlement_lines ORDER BY effective_mechanism",
    ).all();
    expect(lines).toEqual([
      { effective_mechanism: "horizontal", amount_minor: 100, amount_tahawy: "0" },
      { effective_mechanism: "vertical", amount_minor: 0, amount_tahawy: "9" },
    ]);
    expect(sqlite.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved", amount_minor: 100 });
  } finally {
    sqlite.close();
  }
});


test("V3 settlement plan stores the authenticated preparer in the hashed immutable record", async () => {
  const sqlite = createDatabase();
  try {
    const payload = await createPayload();
    const result = await persistReferralV3SettlementPlan(createD1Adapter(sqlite), payload);
    expect(result).toMatchObject({ ok: true, repeated: false });
    const stored = sqlite.query(
      "SELECT prepared_by_user_id,json_extract(plan_json,'$.preparedByUserId') AS plan_preparer FROM commission_referral_v3_settlements WHERE allocation_id='allocation-a'",
    ).get();
    expect(stored).toEqual({ prepared_by_user_id: "merchant-a", plan_preparer: "merchant-a" });
    expect(() => sqlite.query(
      "UPDATE commission_referral_v3_settlements SET prepared_by_user_id='merchant-b' WHERE allocation_id='allocation-a'",
    ).run()).toThrow(/preparer identity is immutable/);
    expect(sqlite.query(
      "SELECT prepared_by_user_id FROM commission_referral_v3_settlements WHERE allocation_id='allocation-a'",
    ).get()).toEqual({ prepared_by_user_id: "merchant-a" });
  } finally {
    sqlite.close();
  }
});


test("V3 settlement SQL rejects a preparer column that differs from the hashed plan identity", async () => {
  const sqlite = createDatabase({ verticalTahawy: "0", horizontalTahawy: "0" });
  try {
    const payload = await createPayload(TREE_RULE, { vertical: 0n, horizontal: 0n });
    const alteredPlan = JSON.stringify({
      ...JSON.parse(payload.settlement.planJson),
      preparedByUserId: "merchant-b",
    });
    expect(() => sqlite.query(`
      INSERT INTO commission_referral_v3_settlements(
        id,prepared_by_user_id,enrollment_id,evidence_snapshot_id,reserve_id,tahawy_hold_id,
        allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        plan_json,plan_sha256,idempotency_key,status
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'preparing')
    `).run(
      payload.settlement.id, payload.settlement.preparedByUserId,
      payload.settlement.enrollmentId, payload.settlement.evidenceSnapshotId,
      payload.settlement.reserveId, payload.settlement.tahawyHoldId,
      payload.settlement.allocationId, payload.settlement.orderId,
      payload.settlement.policyVersion, payload.settlement.currency,
      payload.settlement.verticalSourcePoolMinor, payload.settlement.horizontalSourcePoolMinor,
      payload.settlement.verticalSourcePoolTahawy, payload.settlement.horizontalSourcePoolTahawy,
      alteredPlan, payload.settlement.planSha256, payload.settlement.idempotencyKey,
    )).toThrow(/preparer/);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});
