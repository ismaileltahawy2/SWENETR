import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { prepareReferralV3FulfillmentSettlement } from "../src/lib/commerce/referral-v3-fulfillment-settlement";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";

import { buildReferralV3EnrollmentInsertPlan } from "../src/lib/commerce/referral-v3-enrollment-writer";
import { buildReferralV3AtomicFulfillmentBatch } from "../src/lib/commerce/referral-v3-atomic-fulfillment-batch";
import { buildReferralV3EvidenceSnapshotInsertPlan } from "../src/lib/commerce/referral-v3-evidence-snapshot-writer";
import { buildReferralV3HorizontalMerchantEvidence, loadReferralV3HorizontalMerchantEvidence } from "../src/lib/commerce/referral-v3-horizontal-merchant-evidence";
import { loadReferralV3HorizontalMerchantPreflight } from "../src/lib/commerce/referral-v3-horizontal-merchant-preflight";
import { buildReferralV3FulfillmentBatchPlan, loadReferralV3FulfillmentPreflights } from "../src/lib/commerce/referral-v3-fulfillment-batch-plan";
import { loadVerifiedReferralV3RoleAncestryPreflight } from "../src/lib/commerce/referral-v3-role-ancestry-loader";
import { digestReferralV3OrderEvidenceSnapshot, validateReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";
import { buildReferralV3RoleAncestryBatchGuard } from "../src/lib/commerce/referral-v3-ancestry-batch-guard";
import { buildReferralV3HorizontalRouteBatchGuard } from "../src/lib/commerce/referral-v3-horizontal-route-batch-guard";
import { buildReferralV3HorizontalEligibilityBatchGuard } from "../src/lib/commerce/referral-v3-horizontal-eligibility-batch-guard";
import { buildReferralV3TerminalInvariantBatchGuard } from "../src/lib/commerce/referral-v3-terminal-invariant-batch-guard";

const POLICY = "referral-channel-v3-sole-available-mechanism-transfer";
const TREE_RULE = "registration-tree-v2-parent-double-child";
const HORIZONTAL_RULE = "horizontal-referral-eligibility-v1";
const migration = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function createDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE exchange_rate_snapshots (id TEXT PRIMARY KEY);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL REFERENCES users(id),
      customer_user_id TEXT NOT NULL REFERENCES users(id), product_id TEXT NOT NULL,
      canonical_product_id TEXT
    );
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
      status TEXT NOT NULL, currency TEXT NOT NULL, rule_version TEXT NOT NULL,
      referral_channel_rule_version TEXT NOT NULL, referral_tree_rule_version TEXT NOT NULL,
      referral_tree_share_minor INTEGER NOT NULL, transaction_referral_share_minor INTEGER NOT NULL,
      referral_share_minor INTEGER NOT NULL, project_share_tahawy TEXT, referral_tree_share_tahawy TEXT,
      transaction_referral_share_tahawy TEXT, association_share_tahawy TEXT
    );
    CREATE TABLE association_reward_tahawy (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, amount_tahawy TEXT NOT NULL, currency TEXT NOT NULL
    );
    CREATE TABLE commission_reserves (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      bucket_key TEXT NOT NULL, amount_minor INTEGER NOT NULL, reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'reserved'
    );
    CREATE TABLE commission_referral_settlements (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE commission_referral_held_components (
      id TEXT PRIMARY KEY, settlement_id TEXT NOT NULL, allocation_id TEXT NOT NULL,
      reserve_id TEXT NOT NULL, component_key TEXT NOT NULL, amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL, reason TEXT NOT NULL, evidence_sha256 TEXT NOT NULL,
      idempotency_key TEXT NOT NULL
    );
    CREATE TABLE commission_reserve_reclassifications (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE referral_tree_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE transaction_referral_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE budget_surplus_entries (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL);
    CREATE TABLE budget_surplus_tahawy_entries (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, component_key TEXT NOT NULL);

    CREATE TABLE referral_tree_edges (
      id TEXT PRIMARY KEY, parent_user_id TEXT, child_user_id TEXT NOT NULL,
      status TEXT NOT NULL, rule_version TEXT NOT NULL,
      parent_role_at_creation TEXT, child_role_at_creation TEXT
    );
    CREATE TABLE stockout_route_order_intents (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, route_id TEXT, journey_id TEXT,
      terminal_hop_id TEXT, path_snapshot_sha256 TEXT, canonical_product_id TEXT,
      receiving_product_id TEXT, receiving_merchant_id TEXT,
      original_product_id TEXT, original_merchant_id TEXT, manufacturing_year TEXT
    );
    CREATE TABLE stockout_route_chain_sessions (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, status TEXT NOT NULL,
      starting_route_id TEXT, terminal_hop_id TEXT, resolution_policy_version TEXT,
      path_snapshot_sha256 TEXT, path_snapshot_json TEXT
    );
    CREATE TABLE stockout_route_chain_events (
      id TEXT PRIMARY KEY, order_id TEXT, journey_id TEXT, from_status TEXT, to_status TEXT
    );
    CREATE TABLE order_events (
      id TEXT PRIMARY KEY, order_id TEXT, event_type TEXT NOT NULL, note TEXT, actor_user_id TEXT
    );
    CREATE TRIGGER reject_fulfillment_guard_sentinel
    BEFORE INSERT ON order_events WHEN NEW.order_id IS NULL
    BEGIN SELECT RAISE(ABORT, 'fulfillment guard sentinel'); END;
    CREATE TABLE products (
      id TEXT PRIMARY KEY, owner_id TEXT, canonical_product_id TEXT,
      stock INTEGER NOT NULL DEFAULT 0, deleted_at TEXT
    );
    CREATE TABLE canonical_product_identities (
      id TEXT PRIMARY KEY, brand TEXT, model TEXT, condition TEXT, canonical_key TEXT,
      verification_status TEXT NOT NULL, verified_at TEXT
    );
    CREATE TABLE stockout_referral_routes (
      id TEXT PRIMARY KEY, original_product_id TEXT, original_merchant_id TEXT,
      receiving_product_id TEXT, receiving_merchant_id TEXT, canonical_product_id TEXT,
      manufacturing_year TEXT, route_status TEXT, stockout_episode_id TEXT
    );
    CREATE TABLE commission_component_accruals (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
      component_key TEXT NOT NULL, amount_tahawy TEXT NOT NULL, currency TEXT NOT NULL,
      rule_version TEXT NOT NULL, status TEXT NOT NULL, idempotency_key TEXT NOT NULL
    );
    CREATE TABLE stockout_route_fulfilled_evidence (
      id TEXT PRIMARY KEY, order_id TEXT, allocation_id TEXT, journey_id TEXT,
      route_id TEXT, route_intent_id TEXT, terminal_hop_id TEXT, path_snapshot_sha256 TEXT
    );
    CREATE TABLE stockout_route_chain_hops (
      id TEXT PRIMARY KEY, journey_id TEXT NOT NULL, hop_index INTEGER NOT NULL,
      route_id TEXT, predecessor_hop_id TEXT, original_product_id TEXT,
      original_merchant_id TEXT, receiving_product_id TEXT, receiving_merchant_id TEXT,
      canonical_product_id TEXT, manufacturing_year TEXT, route_status_snapshot TEXT
    );
  `);
  sqlite.exec(migration("0072_tahawy_aggregation_book.sql"));
  sqlite.exec(migration("0162_merchant_product_stockout_episodes_and_restock_events.sql"));
  sqlite.exec(migration("0163_horizontal_referral_eligibility_decisions.sql"));
  sqlite.exec(migration("0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql"));
  sqlite.exec(migration("0313_referral_v3_horizontal_absence_source_guard.sql"));
  sqlite.exec(migration("0314_referral_v3_vertical_preflight_source_guard.sql"));
  sqlite.exec(migration("0167_referral_v3_settlement_plan_ledger.sql"));
  sqlite.exec(migration("0168_v3_enrollment_locks_legacy_referral_writers.sql"));
  sqlite.exec(migration("0177_referral_v3_tahawy_only_hold_ledger.sql"));
  sqlite.exec(migration("0178_link_tahawy_hold_to_mixed_v3_settlements.sql"));
  sqlite.exec(migration("0179_tahawy_claim_requires_independent_hold.sql"));
  sqlite.exec(migration("0180_tahawy_only_referral_settlement_and_claims.sql"));
  sqlite.exec(migration("0262_referral_v3_settlement_preparer_audit.sql"));
  sqlite.exec(migration("0263_tahawy_only_settlement_preparer_audit.sql"));
  return sqlite;
}

function createD1Adapter(sqlite: Database) {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async all<T>() { return { success: true, results: sqlite.query(sql).all(...values) as T[] }; },
        async first<T>() { return (sqlite.query(sql).get(...values) as T | undefined) ?? null; },
        run() { return sqlite.query(sql).run(...values); },
      };
    },
    async batch(statements: Array<{ run(): unknown }>) {
      return sqlite.transaction(() => statements.map((statement) => statement.run()))();
    },
  };
}

test("V3 fulfillment settlement orchestrator persists one verified absent-path plan end to end", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('customer-a','customer')").run();
    sqlite.query(`
      INSERT INTO orders(id,status,merchant_id,customer_user_id,product_id,canonical_product_id)
      VALUES ('order-a','accepted','merchant-a','customer-a','product-a',NULL)
    `).run();

    const eligibilitySnapshot = JSON.stringify({
      policyVersion: HORIZONTAL_RULE,
      canonicalProductId: null,
      executingMerchantId: "merchant-a",
      decisions: [],
    });
    const eligibilityDigest = await sha256(eligibilitySnapshot);
    sqlite.query(`
      INSERT INTO commission_allocations(
        id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
        referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
        referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
        horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
      ) VALUES ('allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,100,50,150,'1000','500',?,?,?)
    `).run(TREE_RULE, HORIZONTAL_RULE, eligibilitySnapshot, eligibilityDigest);
    sqlite.query(`
      INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status)
      VALUES ('reserve-a','allocation-a','referral',150,'held_for_review','reserved')
    `).run();

    // Enrollment is inserted while the order/allocation are accepted/pending,
    // matching the V3 migration's production insert guard.
    sqlite.query(`
      INSERT INTO commission_referral_v3_policy_enrollments(
        id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        tree_weighting_rule_version,horizontal_referral_rule_version,
        horizontal_eligibility_snapshot_sha256,idempotency_key
      ) VALUES ('referral-v3-enrollment:allocation-a','allocation-a','order-a',?,'EGP',
        100,50,'1000','500',?,?,?,'referral-v3-enrollment:allocation-a')
    `).run(POLICY, TREE_RULE, HORIZONTAL_RULE, eligibilityDigest);
    sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();

    const db = createD1Adapter(sqlite);
    const result = await prepareReferralV3FulfillmentSettlement(
      db as never,
      "order-a",
      "allocation-a",
      "merchant-a",
    );

    expect(result).toMatchObject({ ok: true, repeated: false, evidenceRepeated: false, transferCount: 0 });
    if (!result.ok) throw new Error("Expected V3 settlement to commit");
    expect(result.lineCount).toBeGreaterThan(0);
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
    expect(sqlite.query("SELECT status FROM commission_referral_v3_settlements WHERE allocation_id='allocation-a'").get())
      .toEqual({ status: "committed" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE settlement_id='referral-v3-settlement:allocation-a'").get())
      .toEqual({ count: result.lineCount });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition='budget_surplus' AND disposition_reason='verified_absent'").get())
      .toEqual({ count: result.lineCount });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition='reward'").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("V3 cashless TAHAWY-only fulfillment settlement persists beneficiary lines without a cash reserve", async () => {
  const sqlite=createDatabase();
  try {
    sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('customer-a','customer'),('referrer-a','customer')").run();
    sqlite.query(`
      INSERT INTO referral_tree_edges(id,parent_user_id,child_user_id,status,rule_version,parent_role_at_creation,child_role_at_creation)
      VALUES ('edge-customer-referrer','referrer-a','customer-a','verified',?,'customer','customer')
    `).run(TREE_RULE);
    sqlite.query(`
      INSERT INTO orders(id,status,merchant_id,customer_user_id,product_id,canonical_product_id)
      VALUES ('order-cashless','accepted','merchant-a','customer-a','product-a',NULL)
    `).run();
    const eligibilitySnapshot=JSON.stringify({
      policyVersion:HORIZONTAL_RULE,canonicalProductId:null,executingMerchantId:"merchant-a",decisions:[],
    });
    const eligibilityDigest=await sha256(eligibilitySnapshot);
    sqlite.query(`
      INSERT INTO commission_allocations(
        id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
        referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
        referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
        horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
      ) VALUES ('allocation-cashless','order-cashless','pending','EGP','commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,0,0,0,'1000','0',?,?,?)
    `).run(TREE_RULE,HORIZONTAL_RULE,eligibilitySnapshot,eligibilityDigest);
    sqlite.query(`
      INSERT INTO commission_referral_v3_policy_enrollments(
        id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        tree_weighting_rule_version,horizontal_referral_rule_version,
        horizontal_eligibility_snapshot_sha256,idempotency_key
      ) VALUES ('referral-v3-enrollment:allocation-cashless','allocation-cashless','order-cashless',?,'EGP',
        0,0,'1000','0',?,?,?,'referral-v3-enrollment:allocation-cashless')
    `).run(POLICY,TREE_RULE,HORIZONTAL_RULE,eligibilityDigest);
    sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='order-cashless'").run();
    const db=createD1Adapter(sqlite);
    const result=await prepareReferralV3FulfillmentSettlement(db as never,"order-cashless","allocation-cashless","merchant-a");
    expect(result).toMatchObject({ok:true,repeated:false,evidenceRepeated:false,lineCount:1,transferCount:0});
    if(!result.ok) throw new Error("Expected cashless TAHAWY-only V3 settlement");
    expect(result.settlementId).toBe("referral-v3-tahawy-only-settlement:allocation-cashless");
    expect(sqlite.query("SELECT status,vertical_source_pool_tahawy,horizontal_source_pool_tahawy FROM commission_referral_v3_tahawy_holds WHERE allocation_id='allocation-cashless'").get())
      .toEqual({status:"held",vertical_source_pool_tahawy:"1000",horizontal_source_pool_tahawy:"0"});
    expect(sqlite.query("SELECT status FROM commission_referral_v3_tahawy_only_settlements WHERE allocation_id='allocation-cashless'").get())
      .toEqual({status:"committed"});
    expect(sqlite.query("SELECT prepared_by_user_id,json_extract(plan_json,'$.preparedByUserId') AS plan_preparer FROM commission_referral_v3_tahawy_only_settlements WHERE allocation_id='allocation-cashless'").get())
      .toEqual({prepared_by_user_id:"merchant-a",plan_preparer:"merchant-a"});
    expect(sqlite.query("SELECT recipient_id,source_mechanism,amount_tahawy FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id=? AND disposition='reward'")
      .get(result.settlementId)).toEqual({recipient_id:"referrer-a",source_mechanism:"vertical",amount_tahawy:"1000"});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-cashless' AND bucket_key='referral'").get())
      .toEqual({count:0});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements WHERE allocation_id='allocation-cashless'").get())
      .toEqual({count:0});
  } finally { sqlite.close(); }
});

test("V3 fulfillment settlement keeps transferred pools held when the remaining evidence path is unverified", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('customer-a','customer')").run();
    sqlite.query(`
      INSERT INTO orders(id,status,merchant_id,customer_user_id,product_id,canonical_product_id)
      VALUES ('order-a','accepted','merchant-a','customer-a','product-a',NULL)
    `).run();
    const eligibilitySnapshot = JSON.stringify({
      policyVersion: HORIZONTAL_RULE,
      canonicalProductId: null,
      executingMerchantId: "merchant-a",
      decisions: [],
    });
    const eligibilityDigest = await sha256(eligibilitySnapshot);
    sqlite.query(`
      INSERT INTO commission_allocations(
        id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
        referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
        referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
        horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
      ) VALUES ('allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,100,50,150,'1000','500',?,?,?)
    `).run(TREE_RULE, HORIZONTAL_RULE, eligibilitySnapshot, eligibilityDigest);
    sqlite.query(`
      INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status)
      VALUES ('reserve-a','allocation-a','referral',150,'held_for_review','reserved')
    `).run();
    sqlite.query(`
      INSERT INTO commission_referral_v3_policy_enrollments(
        id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        tree_weighting_rule_version,horizontal_referral_rule_version,
        horizontal_eligibility_snapshot_sha256,idempotency_key
      ) VALUES ('referral-v3-enrollment:allocation-a','allocation-a','order-a',?,'EGP',
        100,50,'1000','500',?,?,?,'referral-v3-enrollment:allocation-a')
    `).run(POLICY, TREE_RULE, HORIZONTAL_RULE, eligibilityDigest);
    sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();

    // Simulate an unavailable authoritative vertical ancestry source. The loader
    // must preserve that path as unverified, not reinterpret it as verified absence.
    sqlite.exec("DROP TABLE referral_tree_edges");

    const result = await prepareReferralV3FulfillmentSettlement(
      createD1Adapter(sqlite) as never,
      "order-a",
      "allocation-a",
      "merchant-a",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected unresolved evidence to persist as held V3 lines");
    expect(result.transferCount).toBe(1);
    expect(result.lineCount).toBeGreaterThan(0);
    expect(sqlite.query("SELECT source_mechanism,destination_mechanism,amount_minor,amount_tahawy FROM commission_referral_v3_pool_transfers WHERE settlement_id='referral-v3-settlement:allocation-a'").get())
      .toEqual({
        source_mechanism: "horizontal",
        destination_mechanism: "vertical",
        amount_minor: 50,
        amount_tahawy: "500",
      });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition='held' AND disposition_reason='evidence_unverified'").get())
      .toEqual({ count: result.lineCount });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition IN ('reward','budget_surplus')").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});

test("V3 fulfillment settlement resolves verified vertical beneficiaries and records reward entitlements without paying them", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('merchant-b','merchant'),('customer-a','customer'),('customer-b','customer')").run();
    sqlite.query(`
      INSERT INTO orders(id,status,merchant_id,customer_user_id,product_id,canonical_product_id)
      VALUES ('order-a','accepted','merchant-a','customer-a','product-a',NULL)
    `).run();
    const eligibilitySnapshot = JSON.stringify({
      policyVersion: HORIZONTAL_RULE,
      canonicalProductId: null,
      executingMerchantId: "merchant-a",
      decisions: [],
    });
    const eligibilityDigest = await sha256(eligibilitySnapshot);
    sqlite.query(`
      INSERT INTO commission_allocations(
        id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
        referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
        referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
        horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
      ) VALUES ('allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,100,50,150,'1000','500',?,?,?)
    `).run(TREE_RULE, HORIZONTAL_RULE, eligibilitySnapshot, eligibilityDigest);
    sqlite.query(`
      INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status)
      VALUES ('reserve-a','allocation-a','referral',150,'held_for_review','reserved')
    `).run();
    sqlite.query(`
      INSERT INTO commission_referral_v3_policy_enrollments(
        id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        tree_weighting_rule_version,horizontal_referral_rule_version,
        horizontal_eligibility_snapshot_sha256,idempotency_key
      ) VALUES ('referral-v3-enrollment:allocation-a','allocation-a','order-a',?,'EGP',
        100,50,'1000','500',?,?,?,'referral-v3-enrollment:allocation-a')
    `).run(POLICY, TREE_RULE, HORIZONTAL_RULE, eligibilityDigest);
    sqlite.query(`
      INSERT INTO referral_tree_edges(
        id,parent_user_id,child_user_id,status,rule_version,parent_role_at_creation,child_role_at_creation
      ) VALUES
        ('merchant-edge','merchant-b','merchant-a','verified',?,'merchant','merchant'),
        ('customer-edge','customer-b','customer-a','verified',?,'customer','customer')
    `).run(TREE_RULE, TREE_RULE);
    const routePreflight = await loadReferralV3HorizontalMerchantPreflight(
      createD1Adapter(sqlite) as never, "order-a", "merchant-a",
    );
    expect(routePreflight.evidence.state).toBe("verified_absent");
    const expectedHorizontal = await buildReferralV3HorizontalMerchantEvidence({
      state: "verified_absent",
      orderId: "order-a",
      allocationId: "allocation-a",
      executingMerchantId: "merchant-a",
      routeIntentCount: 0,
      journeyCount: 0,
      queryEvidenceId: "stockout-route-query:order-a:allocation-a",
    });
    const merchantAncestry = await loadVerifiedReferralV3RoleAncestryPreflight(
      createD1Adapter(sqlite) as never, "order-a", "merchant-a", "merchant",
    );
    const customerAncestry = await loadVerifiedReferralV3RoleAncestryPreflight(
      createD1Adapter(sqlite) as never, "order-a", "customer-a", "customer",
    );
    const plannedSnapshot = validateReferralV3OrderEvidence({
      orderId: "order-a",
      merchantId: "merchant-a",
      customerId: "customer-a",
      verticalMerchant: {
        ...merchantAncestry.evidence,
        source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
      },
      verticalCustomer: {
        ...customerAncestry.evidence,
        source: "referral_tree_edges.role_bound.customer.fulfilled_order",
      },
      horizontalMerchant: expectedHorizontal.evidence,
    });
    const plannedSnapshotDigest = await digestReferralV3OrderEvidenceSnapshot(plannedSnapshot);
    const plannedEvidenceInsert = await buildReferralV3EvidenceSnapshotInsertPlan(
      "referral-v3-enrollment:allocation-a",
      {
        status: "resolved", orderId: "order-a", allocationId: "allocation-a",
        merchantId: "merchant-a", customerId: "customer-a",
        snapshot: plannedSnapshot, snapshotDigest: plannedSnapshotDigest,
      },
    );
    expect(plannedEvidenceInsert).not.toBeNull();
    if (!plannedEvidenceInsert) throw new Error("Expected verified-absent-path evidence to be plannable before fulfillment");

    sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    const persistedHorizontal = await loadReferralV3HorizontalMerchantEvidence(
      createD1Adapter(sqlite) as never, "order-a", "allocation-a", "merchant-a",
    );
    expect(persistedHorizontal.evidence).toEqual(expectedHorizontal.evidence);
    await createD1Adapter(sqlite).batch([
      createD1Adapter(sqlite).prepare(plannedEvidenceInsert.sql).bind(...plannedEvidenceInsert.values),
    ]);

    const result = await prepareReferralV3FulfillmentSettlement(
      createD1Adapter(sqlite) as never,
      "order-a",
      "allocation-a",
      "merchant-a",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected verified vertical beneficiaries to produce a V3 plan");
    expect(result.transferCount).toBe(1);
    expect(sqlite.query("SELECT source_mechanism,destination_mechanism,amount_minor,amount_tahawy FROM commission_referral_v3_pool_transfers WHERE settlement_id='referral-v3-settlement:allocation-a'").get())
      .toEqual({
        source_mechanism: "horizontal",
        destination_mechanism: "vertical",
        amount_minor: 50,
        amount_tahawy: "500",
      });
    const rewards = sqlite.query("SELECT DISTINCT recipient_id FROM commission_referral_v3_settlement_lines WHERE disposition='reward' ORDER BY recipient_id").all();
    expect(rewards).toEqual([{ recipient_id: "customer-b" }, { recipient_id: "merchant-b" }]);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition='held'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition='reward'").get())
      .toEqual({ count: result.lineCount });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});

test("V3 fulfillment settlement rewards only the verified prior merchant in a stockout route", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('merchant-b','merchant'),('customer-a','customer')").run();
    sqlite.query(`
      INSERT INTO canonical_product_identities(
        id,brand,model,condition,canonical_key,verification_status,verified_at
      ) VALUES ('canonical-product','Fixture','Model','new',
        '["fixture","model","2025","","","","","new","",""]','verified','2026-10-27T00:00:00Z')
    `).run();
    sqlite.query(`
      INSERT INTO orders(id,status,merchant_id,customer_user_id,product_id,canonical_product_id)
      VALUES ('order-a','accepted','merchant-a','customer-a','product-executor','canonical-product')
    `).run();
    sqlite.query("INSERT INTO merchant_product_stockout_episodes(id,merchant_id,canonical_product_id,episode_number,status,opening_reason) VALUES ('episode-b','merchant-b','canonical-product',1,'open','stock_depletion')").run();
    sqlite.query(`
      INSERT INTO stockout_referral_routes(
        id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
        canonical_product_id,manufacturing_year,route_status,stockout_episode_id
      ) VALUES ('route-1','product-origin','merchant-b','product-executor','merchant-a',
        'canonical-product','2025','listing_hidden','episode-b')
    `).run();

    const hop = {
      hopIndex: 1,
      routeId: "route-1",
      originalProductId: "product-origin",
      originalMerchantId: "merchant-b",
      receivingProductId: "product-executor",
      receivingMerchantId: "merchant-a",
      canonicalProductId: "canonical-product",
      manufacturingYear: "2025",
      routeStatus: "listing_hidden" as const,
    };
    const pathSnapshotJson = buildStockoutRouteJourneySnapshot("route-policy-v1", [hop]);
    const pathDigest = await sha256(pathSnapshotJson);
    const decision = {
      policyVersion: HORIZONTAL_RULE,
      merchantId: "merchant-b",
      hopIndex: 1,
      routeHopId: "hop-1",
      canonicalProductId: "canonical-product",
      priorFulfilledSales: 3,
      stockAtDecision: 1,
      stockoutEpisodeId: "episode-b",
      entitlementCountBefore: 0,
      entitlementSequence: 1,
      eligible: true,
      reason: "eligible_in_stock",
    };
    const eligibilitySnapshot = JSON.stringify({
      policyVersion: HORIZONTAL_RULE,
      canonicalProductId: "canonical-product",
      executingMerchantId: "merchant-a",
      decisions: [decision],
    });
    const eligibilityDigest = await sha256(eligibilitySnapshot);

    sqlite.query(`
      INSERT INTO commission_allocations(
        id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
        referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
        referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
        horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
      ) VALUES ('allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,100,50,150,'1000','500',?,?,?)
    `).run(TREE_RULE, HORIZONTAL_RULE, eligibilitySnapshot, eligibilityDigest);
    sqlite.query(`
      INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status)
      VALUES ('reserve-a','allocation-a','referral',150,'held_for_review','reserved')
    `).run();
    sqlite.query(`
      INSERT INTO commission_referral_v3_policy_enrollments(
        id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
        horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
        tree_weighting_rule_version,horizontal_referral_rule_version,
        horizontal_eligibility_snapshot_sha256,idempotency_key
      ) VALUES ('referral-v3-enrollment:allocation-a','allocation-a','order-a',?,'EGP',
        100,50,'1000','500',?,?,?,'referral-v3-enrollment:allocation-a')
    `).run(POLICY, TREE_RULE, HORIZONTAL_RULE, eligibilityDigest);

    sqlite.query(`
      INSERT INTO stockout_route_chain_sessions(
        id,order_id,status,starting_route_id,terminal_hop_id,resolution_policy_version,
        path_snapshot_sha256,path_snapshot_json
      ) VALUES ('journey-1','order-a','fulfilled','route-1','hop-1','route-policy-v1',?,?)
    `).run(pathDigest, pathSnapshotJson);
    sqlite.query(`
      INSERT INTO stockout_route_order_intents(
        id,order_id,route_id,journey_id,terminal_hop_id,path_snapshot_sha256,
        canonical_product_id,receiving_product_id,receiving_merchant_id
      ) VALUES ('intent-1','order-a','route-1','journey-1','hop-1',?,
        'canonical-product','product-executor','merchant-a')
    `).run(pathDigest);
    sqlite.query(`
      INSERT INTO stockout_route_chain_hops(
        id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,
        original_merchant_id,receiving_product_id,receiving_merchant_id,
        canonical_product_id,manufacturing_year,route_status_snapshot
      ) VALUES ('hop-1','journey-1',1,'route-1',NULL,'product-origin',
        'merchant-b','product-executor','merchant-a','canonical-product','2025','listing_hidden')
    `).run();
    sqlite.query(`
      INSERT INTO stockout_route_chain_events(id,order_id,journey_id,to_status)
      VALUES ('event-fulfilled','order-a','journey-1','fulfilled')
    `).run();
    sqlite.query(`
      INSERT INTO stockout_route_fulfilled_evidence(
        id,order_id,allocation_id,journey_id,route_id,route_intent_id,terminal_hop_id,path_snapshot_sha256
      ) VALUES ('fulfilled-evidence-1','order-a','allocation-a','journey-1','route-1','intent-1','hop-1',?)
    `).run(pathDigest);
    sqlite.query(`
      INSERT INTO horizontal_referral_eligibility_decisions(
        id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,
        policy_version,prior_fulfilled_sales,stock_at_decision,stockout_episode_id,
        entitlement_count_before,entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
      ) VALUES ('eligibility-1','order-a','allocation-a','merchant-b','canonical-product','hop-1',
        ?,3,1,'episode-b',0,1,1,'eligible_in_stock',?,'horizontal-referral-eligibility:order-a:merchant-b')
    `).run(HORIZONTAL_RULE, JSON.stringify(decision));

    sqlite.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    const result = await prepareReferralV3FulfillmentSettlement(
      createD1Adapter(sqlite) as never,
      "order-a",
      "allocation-a",
      "merchant-a",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected the verified horizontal merchant path to settle");
    expect(result.transferCount).toBe(1);
    expect(sqlite.query("SELECT source_mechanism,destination_mechanism,amount_minor,amount_tahawy FROM commission_referral_v3_pool_transfers WHERE settlement_id='referral-v3-settlement:allocation-a'").get())
      .toEqual({
        source_mechanism: "vertical",
        destination_mechanism: "horizontal",
        amount_minor: 100,
        amount_tahawy: "1000",
      });
    expect(sqlite.query("SELECT DISTINCT recipient_id FROM commission_referral_v3_settlement_lines WHERE disposition='reward'").all())
      .toEqual([{ recipient_id: "merchant-b" }]);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition='held'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});

test("V3 atomic fulfillment composer and settlement orchestrator execute as one SQLite integration pipeline", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('customer-a','customer')").run();
    sqlite.query(`
      INSERT INTO orders(id,status,merchant_id,customer_user_id,product_id,canonical_product_id)
      VALUES ('order-a','accepted','merchant-a','customer-a','product-a','canonical-product')
    `).run();
    const db = createD1Adapter(sqlite);

    const eligibilitySnapshot = JSON.stringify({
      policyVersion: HORIZONTAL_RULE,
      canonicalProductId: "canonical-product",
      executingMerchantId: "merchant-a",
      decisions: [],
    });
    const eligibilityDigest = await sha256(eligibilitySnapshot);
    const allocationInsertSql = `
      INSERT INTO commission_allocations(
        id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
        referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
        project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,
        horizontal_referral_rule_version,
        horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
      ) VALUES (? ,?,'pending','EGP','commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,100,50,150,'5000','1000','500','3500',?,?,?)
    `;
    const allocationValues = [
      "allocation-a", "order-a", TREE_RULE, HORIZONTAL_RULE, eligibilitySnapshot, eligibilityDigest,
    ];
    const enrollment = buildReferralV3EnrollmentInsertPlan({
      id: "referral-v3-enrollment:allocation-a",
      allocation_id: "allocation-a",
      order_id: "order-a",
      policy_version: POLICY,
      currency: "EGP",
      vertical_source_pool_minor: 100,
      horizontal_source_pool_minor: 50,
      vertical_source_pool_tahawy: "1000",
      horizontal_source_pool_tahawy: "500",
      tree_weighting_rule_version: TREE_RULE,
      horizontal_referral_rule_version: HORIZONTAL_RULE,
      horizontal_eligibility_snapshot_sha256: eligibilityDigest,
      idempotency_key: "referral-v3-enrollment:allocation-a",
    });
    expect(enrollment).not.toBeNull();
    if (!enrollment) throw new Error("Expected a valid V3 enrollment insert plan");

    const merchantAncestry = await loadVerifiedReferralV3RoleAncestryPreflight(
      db as never, "order-a", "merchant-a", "merchant",
    );
    const customerAncestry = await loadVerifiedReferralV3RoleAncestryPreflight(
      db as never, "order-a", "customer-a", "customer",
    );
    expect(merchantAncestry.evidence.state).toBe("verified_absent");
    expect(customerAncestry.evidence.state).toBe("verified_absent");
    const horizontal = await buildReferralV3HorizontalMerchantEvidence({
      state: "verified_absent",
      orderId: "order-a",
      allocationId: "allocation-a",
      executingMerchantId: "merchant-a",
      routeIntentCount: 0,
      journeyCount: 0,
      queryEvidenceId: "stockout-route-query:order-a:allocation-a",
    });
    const snapshot = validateReferralV3OrderEvidence({
      orderId: "order-a",
      merchantId: "merchant-a",
      customerId: "customer-a",
      verticalMerchant: {
        ...merchantAncestry.evidence,
        source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
      },
      verticalCustomer: {
        ...customerAncestry.evidence,
        source: "referral_tree_edges.role_bound.customer.fulfilled_order",
      },
      horizontalMerchant: horizontal.evidence,
    });
    const snapshotDigest = await digestReferralV3OrderEvidenceSnapshot(snapshot);
    const evidenceSnapshot = await buildReferralV3EvidenceSnapshotInsertPlan(
      enrollment.expected.id,
      {
        status: "resolved",
        orderId: "order-a",
        allocationId: "allocation-a",
        merchantId: "merchant-a",
        customerId: "customer-a",
        snapshot,
        snapshotDigest,
      },
    );
    expect(evidenceSnapshot).not.toBeNull();
    if (!evidenceSnapshot) throw new Error("Expected a valid V3 post-transition evidence snapshot plan");

    const horizontalPreflight = await loadReferralV3HorizontalMerchantPreflight(
      db as never, "order-a", "merchant-a",
    );
    expect(horizontalPreflight.evidence.state).toBe("verified_absent");
    const ancestryGuard = buildReferralV3RoleAncestryBatchGuard(db as never, {
      orderId: "order-a", merchantId: "merchant-a", customerId: "customer-a",
      actorId: "merchant-a", guardId: "ancestry-guard-a",
      merchant: { role: "merchant", subjectId: "merchant-a", result: merchantAncestry },
      customer: { role: "customer", subjectId: "customer-a", result: customerAncestry },
    });
    const horizontalRouteGuard = buildReferralV3HorizontalRouteBatchGuard(db as never, {
      orderId: "order-a", executingMerchantId: "merchant-a", productId: "product-a",
      canonicalProductId: "canonical-product", actorId: "merchant-a",
      guardId: "horizontal-route-guard-a", fulfilledEventId: "fulfilled-event-a",
      fulfilledEvidenceId: "fulfilled-evidence-a", allocationId: "allocation-a",
      preflight: horizontalPreflight,
    });
    const horizontalEligibilityGuard = buildReferralV3HorizontalEligibilityBatchGuard(db as never, {
      orderId: "order-a", allocationId: "allocation-a", executingMerchantId: "merchant-a",
      canonicalProductId: "canonical-product", actorId: "merchant-a",
      guardId: "horizontal-eligibility-guard-a", snapshotJson: eligibilitySnapshot,
      snapshotSha256: eligibilityDigest, policyVersion: HORIZONTAL_RULE,
      preflight: horizontalPreflight, decisions: [],
    });
    const terminalInvariantGuard = buildReferralV3TerminalInvariantBatchGuard(db as never, {
      orderId: "order-a", allocationId: "allocation-a",
      enrollmentId: "referral-v3-enrollment:allocation-a",
      evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      merchantId: "merchant-a", customerId: "customer-a",
      guardId: "terminal-invariant-guard-a", actorId: "merchant-a",
    });
    expect([ancestryGuard, horizontalRouteGuard, horizontalEligibilityGuard, terminalInvariantGuard])
      .not.toContain(null);
    const statement = (sql: string, values: unknown[] = []) => db.prepare(sql).bind(...values);
    const componentRows = [
      ["project", "5000"], ["referral_tree", "1000"],
      ["transaction_referral", "500"], ["association", "3500"],
    ] as const;
    const componentStatements = componentRows.map(([component, amount]) => statement(
      "INSERT INTO commission_component_accruals(id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,'held',?)",
      ["accrual-" + component, "allocation-a", "order-a", component, amount,
        "EGP", "commission-split-v2-50-20-20-10", "commission:allocation-a:" + component],
    ));
    const preflights = {
      merchantAncestry,
      customerAncestry,
      routePreflight: horizontalPreflight,
    };
    const batch = await buildReferralV3FulfillmentBatchPlan(db as never, {
      orderId: "order-a",
      merchantId: "merchant-a",
      customerId: "customer-a",
      productId: "product-a",
      canonicalProductId: "canonical-product",
      allocationId: "allocation-a",
      currency: "EGP",
      treeWeightingRuleVersion: TREE_RULE,
      verticalSourcePoolMinor: 100,
      horizontalSourcePoolMinor: 50,
      verticalSourcePoolTahawy: "1000",
      horizontalSourcePoolTahawy: "500",
      horizontalReferralRuleVersion: HORIZONTAL_RULE,
      horizontalEligibilitySnapshotJson: eligibilitySnapshot,
      horizontalEligibilitySnapshotSha256: eligibilityDigest,
      eligibilityDecisions: [],
      allocationInsert: {
        sql: allocationInsertSql.trim(),
        values: allocationValues,
        expected: { id: "allocation-a", order_id: "order-a" },
      },
      preTransitionStatements: componentStatements,
      fulfillmentTransition: statement(
        "UPDATE orders SET status='fulfilled' WHERE id='order-a' AND status='accepted'",
      ),
      postTransitionStatements: [
        statement(
          "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)",
          ["reserve-a", "allocation-a", "referral", 150, "held_for_review", "reserved"],
        ),
      ],
      fulfilledEventId: "fulfilled-event-a",
      fulfilledEvidenceId: "fulfilled-evidence-a",
      actorId: "merchant-a",
      preflights,
    });
    expect(batch).not.toBeNull();
    if (!batch) throw new Error("Expected a valid V3 atomic fulfillment batch");
    // Simulate a stockout route being attached after the authoritative absent-route
    // preflight. The real route guard must detect the phantom path and abort all writes.
    sqlite.query("INSERT INTO stockout_route_order_intents(id,order_id) VALUES ('late-intent','order-a')").run();
    let routeRejected = false;
    try { await db.batch(batch as never); } catch { routeRejected = true; }
    expect(routeRejected).toBe(true);
    expect(sqlite.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "accepted" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_allocations").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_component_accruals").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get()).toEqual({ count: 0 });
    sqlite.query("DELETE FROM stockout_route_order_intents WHERE id='late-intent'").run();

    // Simulate a role change racing the accepted-order preflight. The real
    // ancestry guard must also abort the caller-owned batch and roll back every write.
    sqlite.query("UPDATE users SET role='customer' WHERE id='merchant-a'").run();
    let guardRejected = false;
    try { await db.batch(batch as never); } catch { guardRejected = true; }
    expect(guardRejected).toBe(true);
    expect(sqlite.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "accepted" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_allocations").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_component_accruals").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get()).toEqual({ count: 0 });

    sqlite.query("UPDATE users SET role='merchant' WHERE id='merchant-a'").run();
    await db.batch(batch as never);

    expect(sqlite.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "fulfilled" });
    expect(sqlite.query("SELECT id FROM commission_referral_v3_policy_enrollments WHERE allocation_id='allocation-a'").get())
      .toEqual({ id: "referral-v3-enrollment:allocation-a" });
    expect(sqlite.query("SELECT id FROM commission_referral_v3_evidence_snapshots WHERE allocation_id='allocation-a'").get())
      .toEqual({ id: "referral-v3-evidence:allocation-a" });

    // Enrollment is the exclusive ownership boundary: legacy V2 referral writers
    // must not consume this allocation after the atomic V3 batch commits.
    expect(() => sqlite.query(
      "INSERT INTO commission_referral_settlements(id,allocation_id) VALUES ('legacy-settlement','allocation-a')",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "INSERT INTO referral_tree_rewards(id,allocation_id) VALUES ('legacy-tree-reward','allocation-a')",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "INSERT INTO transaction_referral_rewards(id,allocation_id) VALUES ('legacy-transaction-reward','allocation-a')",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "INSERT INTO commission_reserve_reclassifications(id,allocation_id) VALUES ('legacy-reclassification','allocation-a')",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "INSERT INTO budget_surplus_entries(id,allocation_id,bucket_key) VALUES ('legacy-surplus','allocation-a','referral')",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "INSERT INTO budget_surplus_tahawy_entries(id,allocation_id,component_key) VALUES ('legacy-tahawy-surplus','allocation-a','referral_tree')",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "UPDATE commission_reserves SET status='released' WHERE id='reserve-a'",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "DELETE FROM commission_reserves WHERE id='reserve-a'",
    ).run()).toThrow();
    expect(() => sqlite.query(
      "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('duplicate-reserve','allocation-a','referral',150,'held_for_review','reserved')",
    ).run()).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE allocation_id='allocation-a' AND bucket_key='referral'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries WHERE allocation_id='allocation-a' AND component_key='referral_tree'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved", amount_minor: 150 });

    const [settlementA, settlementB] = await Promise.all([
      prepareReferralV3FulfillmentSettlement(db as never, "order-a", "allocation-a", "merchant-a"),
      prepareReferralV3FulfillmentSettlement(db as never, "order-a", "allocation-a", "merchant-a"),
    ]);
    expect(settlementA.ok).toBe(true);
    expect(settlementB.ok).toBe(true);
    if (!settlementA.ok || !settlementB.ok) {
      throw new Error("Concurrent V3 orchestration calls must converge on one committed settlement");
    }
    expect(settlementA.lineCount).toBe(settlementB.lineCount);
    expect(settlementA.transferCount).toBe(0);
    expect(settlementB.transferCount).toBe(0);
    const settlement = settlementA;
    expect(sqlite.query("SELECT status FROM commission_referral_v3_settlements WHERE allocation_id='allocation-a'").get())
      .toEqual({ status: "committed" });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE disposition='budget_surplus' AND disposition_reason='verified_absent'").get())
      .toEqual({ count: settlement.lineCount });

    const replay = await prepareReferralV3FulfillmentSettlement(db as never, "order-a", "allocation-a", "merchant-a");
    expect(replay).toMatchObject({
      ok: true,
      repeated: true,
      evidenceRepeated: true,
      lineCount: settlement.lineCount,
      transferCount: 0,
    });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlements WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE settlement_id='referral-v3-settlement:allocation-a'").get())
      .toEqual({ count: settlement.lineCount });
  } finally {
    sqlite.close();
  }
});

test("V3 horizontal multi-hop settlement divides the complete transferred pool equally among prior merchants only", async () => {
  const sqlite = createDatabase();
  try {
    sqlite.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('merchant-b','merchant'),('merchant-c','merchant'),('customer-a','customer')").run();
    sqlite.query(`
      INSERT INTO orders(id,status,merchant_id,customer_user_id,product_id,canonical_product_id)
      VALUES ('order-a','accepted','merchant-a','customer-a','product-executor','canonical-product')
    `).run();
    sqlite.query("INSERT INTO canonical_product_identities(id,verification_status) VALUES ('canonical-product','verified')").run();
    sqlite.query("INSERT INTO products(id,owner_id,canonical_product_id) VALUES ('product-origin','merchant-b','canonical-product'),('product-middle','merchant-c','canonical-product'),('product-executor','merchant-a','canonical-product')").run();
    sqlite.query(`
      INSERT INTO merchant_product_stockout_episodes(id,merchant_id,canonical_product_id,episode_number,status,opening_reason)
      VALUES ('episode-b','merchant-b','canonical-product',1,'open','stock_depletion'),
             ('episode-c','merchant-c','canonical-product',1,'open','stock_depletion')
    `).run();
    sqlite.query(`
      INSERT INTO stockout_referral_routes(
        id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
        canonical_product_id,manufacturing_year,route_status,stockout_episode_id
      ) VALUES
        ('route-1','product-origin','merchant-b','product-middle','merchant-c','canonical-product','2025','listing_hidden','episode-b'),
        ('route-2','product-middle','merchant-c','product-executor','merchant-a','canonical-product','2025','listing_hidden','episode-c')
    `).run();

    const hops = [
      {
        hopIndex: 1, routeId: "route-1", originalProductId: "product-origin",
        originalMerchantId: "merchant-b", receivingProductId: "product-middle",
        receivingMerchantId: "merchant-c", canonicalProductId: "canonical-product",
        manufacturingYear: "2025", routeStatus: "listing_hidden" as const,
      },
      {
        hopIndex: 2, routeId: "route-2", originalProductId: "product-middle",
        originalMerchantId: "merchant-c", receivingProductId: "product-executor",
        receivingMerchantId: "merchant-a", canonicalProductId: "canonical-product",
        manufacturingYear: "2025", routeStatus: "listing_hidden" as const,
      },
    ];
    const pathSnapshotJson = buildStockoutRouteJourneySnapshot("route-policy-v1", hops);
    const pathDigest = await sha256(pathSnapshotJson);
    const decisions = [
      {
        merchantId: "merchant-b", hopIndex: 1, routeHopId: "hop-1",
        priorFulfilledSales: 3, stockAtDecision: 0, stockoutEpisodeId: "episode-b",
        entitlementCountBefore: 2, entitlementSequence: 3,
        eligible: true, reason: "eligible_within_post_stockout_allowance",
      },
      {
        merchantId: "merchant-c", hopIndex: 2, routeHopId: "hop-2",
        priorFulfilledSales: 3, stockAtDecision: 1, stockoutEpisodeId: "episode-c",
        entitlementCountBefore: 0, entitlementSequence: 1,
        eligible: true, reason: "eligible_in_stock",
      },
    ].map((participant) => ({
      policyVersion: HORIZONTAL_RULE,
      merchantId: participant.merchantId,
      hopIndex: participant.hopIndex,
      routeHopId: participant.routeHopId,
      canonicalProductId: "canonical-product",
      priorFulfilledSales: participant.priorFulfilledSales,
      stockAtDecision: participant.stockAtDecision,
      stockoutEpisodeId: participant.stockoutEpisodeId,
      entitlementCountBefore: participant.entitlementCountBefore,
      entitlementSequence: participant.entitlementSequence,
      eligible: participant.eligible,
      reason: participant.reason,
    }));
    const eligibilitySnapshot = JSON.stringify({
      policyVersion: HORIZONTAL_RULE,
      canonicalProductId: "canonical-product",
      executingMerchantId: "merchant-a",
      decisions,
    });
    const eligibilityDigest = await sha256(eligibilitySnapshot);

    // Allocation, enrollment, reserve, decisions, components, fulfillment, and evidence
    // are now created together by the V3 atomic batch below.
    sqlite.query(`
      INSERT INTO stockout_route_chain_sessions(
        id,order_id,status,starting_route_id,terminal_hop_id,resolution_policy_version,
        path_snapshot_sha256,path_snapshot_json
      ) VALUES ('journey-1','order-a','order_pending','route-1','hop-2','route-policy-v1',?,?)
    `).run(pathDigest, pathSnapshotJson);
    sqlite.query(`
      INSERT INTO stockout_route_order_intents(
        id,order_id,route_id,journey_id,terminal_hop_id,path_snapshot_sha256,
        canonical_product_id,receiving_product_id,receiving_merchant_id,
        original_product_id,original_merchant_id,manufacturing_year
      ) VALUES ('intent-1','order-a','route-2','journey-1','hop-2',?,
        'canonical-product','product-executor','merchant-a',
        'product-middle','merchant-c','2025')
    `).run(pathDigest);
    for (const hop of hops) {
      const hopId = "hop-" + hop.hopIndex;
      const predecessorHopId = hop.hopIndex === 1 ? null : "hop-1";
      sqlite.query(`
        INSERT INTO stockout_route_chain_hops(
          id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,
          original_merchant_id,receiving_product_id,receiving_merchant_id,
          canonical_product_id,manufacturing_year,route_status_snapshot
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        hopId,"journey-1",hop.hopIndex,hop.routeId,predecessorHopId,hop.originalProductId,
        hop.originalMerchantId,hop.receivingProductId,hop.receivingMerchantId,
        hop.canonicalProductId,hop.manufacturingYear,hop.routeStatus,
      );
    }
    sqlite.query("INSERT INTO stockout_route_chain_events(id,order_id,journey_id,from_status,to_status) VALUES ('event-resolved',NULL,'journey-1',NULL,'resolved')").run();
    sqlite.query("INSERT INTO stockout_route_chain_events(id,order_id,journey_id,from_status,to_status) VALUES ('event-order-pending','order-a','journey-1','resolved','order_pending')").run();
    const db = createD1Adapter(sqlite);
    const preflights = await loadReferralV3FulfillmentPreflights(
      db as never, "order-a", "merchant-a", "customer-a",
    );
    const { routePreflight, merchantAncestry, customerAncestry } = preflights;
    expect(routePreflight.evidence.state).toBe("verified_present");
    const decisionRows = decisions.map((decision, index) => ({
      id: "eligibility-" + (index + 1),
      ...decision,
      snapshotJson: JSON.stringify(decision),
      idempotencyKey: "horizontal-referral-eligibility:order-a:" + decision.merchantId,
    }));
    expect(merchantAncestry.evidence.state).toBe("verified_absent");
    expect(customerAncestry.evidence.state).toBe("verified_absent");
    const expectedHorizontal = await buildReferralV3HorizontalMerchantEvidence({
      state: "verified_present",
      orderId: "order-a",
      allocationId: "allocation-a",
      executingMerchantId: "merchant-a",
      journeyId: routePreflight.journeyId!,
      resolutionPolicyVersion: "route-policy-v1",
      pathSnapshotSha256: routePreflight.pathSnapshotSha256!,
      queryEvidenceId: "stockout-route-query:order-a:allocation-a",
      sessionOrderId: "order-a",
      sessionStatus: "fulfilled",
      sessionStartingRouteId: routePreflight.hops[0]!.routeId,
      sessionTerminalHopId: routePreflight.hops[routePreflight.hops.length - 1]!.hopId,
      intentId: "intent-1",
      intentRouteId: routePreflight.hops[routePreflight.hops.length - 1]!.routeId,
      intentSnapshotSha256: routePreflight.pathSnapshotSha256!,
      fulfilledEvidenceRouteId: routePreflight.hops[routePreflight.hops.length - 1]!.routeId,
      fulfilledEvidenceRouteIntentId: "intent-1",
      fulfilledEvidenceTerminalHopId: routePreflight.hops[routePreflight.hops.length - 1]!.hopId,
      orderProductId: "product-executor",
      orderCanonicalProductId: "canonical-product",
      routeIntentCount: 1,
      journeyCount: 1,
      fulfilledEvidenceId: "fulfilled-evidence-1",
      fulfilledEvidenceOrderId: "order-a",
      fulfilledEvidenceAllocationId: "allocation-a",
      fulfilledEvidenceJourneyId: "journey-1",
      fulfilledEvidenceSnapshotSha256: routePreflight.pathSnapshotSha256!,
      fulfilledEventCount: 1,
      fulfilledEventId: "event-fulfilled",
      hops: routePreflight.hops,
      eligibilitySnapshotSha256: eligibilityDigest,
      eligibilityEvidenceIds: decisionRows.map((row) => row.id),
      eligibleRecipientIds: decisionRows.filter((row) => row.eligible).map((row) => row.merchantId),
    });
    const plannedSnapshot = validateReferralV3OrderEvidence({
      orderId: "order-a",
      merchantId: "merchant-a",
      customerId: "customer-a",
      verticalMerchant: {
        ...merchantAncestry.evidence,
        source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
      },
      verticalCustomer: {
        ...customerAncestry.evidence,
        source: "referral_tree_edges.role_bound.customer.fulfilled_order",
      },
      horizontalMerchant: expectedHorizontal.evidence,
    });
    const plannedSnapshotDigest = await digestReferralV3OrderEvidenceSnapshot(plannedSnapshot);
    const allocationInsertSql = `
      INSERT INTO commission_allocations(
        id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
        referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
        project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,
        horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,
        horizontal_referral_eligibility_snapshot_sha256
      ) VALUES (? ,?,'pending','EGP','commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,100,50,150,
        '5000','1000','500','3500',?,?,?)
    `;
    const allocationValues = [
      "allocation-a", "order-a", TREE_RULE, HORIZONTAL_RULE, eligibilitySnapshot, eligibilityDigest,
    ];
    const statement = (sql: string, values: unknown[] = []) => db.prepare(sql).bind(...values);
    const decisionStatements = decisionRows.map((row) => statement(
      `INSERT INTO horizontal_referral_eligibility_decisions(
        id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,
        policy_version,prior_fulfilled_sales,stock_at_decision,stockout_episode_id,
        entitlement_count_before,entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        row.id, "order-a", "allocation-a", row.merchantId, row.canonicalProductId,
        row.routeHopId, HORIZONTAL_RULE, row.priorFulfilledSales, row.stockAtDecision,
        row.stockoutEpisodeId, row.entitlementCountBefore, row.entitlementSequence,
        row.eligible ? 1 : 0, row.reason, row.snapshotJson, row.idempotencyKey,
      ],
    ));
    const componentStatements = ([
      ["project", "5000"], ["referral_tree", "1000"],
      ["transaction_referral", "500"], ["association", "3500"],
    ] as const).map(([component, amount]) => statement(
      "INSERT INTO commission_component_accruals(id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,'held',?)",
      ["accrual-" + component, "allocation-a", "order-a", component, amount,
        "EGP", "commission-split-v2-50-20-20-10", "commission:allocation-a:" + component],
    ));
    const preTransitionStatements = [...decisionStatements, ...componentStatements];
    const fulfillmentTransition = statement(
      "UPDATE orders SET status='fulfilled' WHERE id='order-a' AND status='accepted'",
    );
    const postTransitionStatements = [
      statement(
        "INSERT INTO stockout_route_fulfilled_evidence(id,order_id,allocation_id,journey_id,route_id,route_intent_id,terminal_hop_id,path_snapshot_sha256) VALUES (?,?,?,?,?,?,?,?)",
        ["fulfilled-evidence-1","order-a","allocation-a","journey-1","route-2","intent-1","hop-2",pathDigest],
      ),
      statement(
        "UPDATE stockout_route_chain_sessions SET status='fulfilled' WHERE id='journey-1' AND order_id='order-a' AND status='order_pending'",
      ),
      statement(
        "INSERT INTO stockout_route_chain_events(id,order_id,journey_id,from_status,to_status) VALUES ('event-fulfilled','order-a','journey-1','order_pending','fulfilled')",
      ),
      statement(
        "INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)",
        ["reserve-a","allocation-a","referral",150,"held_for_review","reserved"],
      ),
    ];
    const eligibilityDecisions = decisionRows.map(({ id, policyVersion: _policyVersion, snapshotJson, idempotencyKey: _idempotencyKey, ...decision }) => ({
      id,
      decision: { ...decision, snapshotJson },
    }));
    // Keep each pure planning stage observable: the public composer fails closed with null,
    // so these assertions identify the exact builder that rejects this complete multi-hop fixture.
    const evidencePlan = await buildReferralV3EvidenceSnapshotInsertPlan(
      "referral-v3-enrollment:allocation-a",
      {
        status: "resolved", orderId: "order-a", allocationId: "allocation-a",
        merchantId: "merchant-a", customerId: "customer-a",
        snapshot: plannedSnapshot, snapshotDigest: plannedSnapshotDigest,
      },
    );
    expect(evidencePlan).not.toBeNull();

    const enrollmentPlan = buildReferralV3EnrollmentInsertPlan({
      id: "referral-v3-enrollment:allocation-a", allocation_id: "allocation-a",
      order_id: "order-a", policy_version: POLICY, currency: "EGP",
      vertical_source_pool_minor: 100, horizontal_source_pool_minor: 50,
      vertical_source_pool_tahawy: "1000", horizontal_source_pool_tahawy: "500",
      tree_weighting_rule_version: TREE_RULE, horizontal_referral_rule_version: HORIZONTAL_RULE,
      horizontal_eligibility_snapshot_sha256: eligibilityDigest,
      idempotency_key: "referral-v3-enrollment:allocation-a",
    });
    expect(enrollmentPlan).not.toBeNull();

    const ancestryGuard = buildReferralV3RoleAncestryBatchGuard(db as never, {
      orderId: "order-a", merchantId: "merchant-a", customerId: "customer-a",
      actorId: "merchant-a", guardId: "referral-v3-ancestry-guard:allocation-a",
      merchant: { role: "merchant", subjectId: "merchant-a", result: merchantAncestry },
      customer: { role: "customer", subjectId: "customer-a", result: customerAncestry },
    });
    expect(ancestryGuard).not.toBeNull();

    const horizontalRouteGuard = buildReferralV3HorizontalRouteBatchGuard(db as never, {
      orderId: "order-a", executingMerchantId: "merchant-a",
      productId: "product-executor", canonicalProductId: "canonical-product",
      actorId: "merchant-a", guardId: "referral-v3-horizontal-route-guard:allocation-a",
      fulfilledEventId: "event-fulfilled", fulfilledEvidenceId: "fulfilled-evidence-1",
      allocationId: "allocation-a", preflight: routePreflight,
    });
    expect(horizontalRouteGuard).not.toBeNull();

    const horizontalEligibilityGuard = buildReferralV3HorizontalEligibilityBatchGuard(db as never, {
      orderId: "order-a", allocationId: "allocation-a", executingMerchantId: "merchant-a",
      canonicalProductId: "canonical-product", actorId: "merchant-a",
      guardId: "referral-v3-horizontal-eligibility-guard:allocation-a",
      snapshotJson: eligibilitySnapshot, snapshotSha256: eligibilityDigest,
      policyVersion: HORIZONTAL_RULE, preflight: routePreflight,
      decisions: eligibilityDecisions.map(({ id, decision }) => ({
        id, ...decision,
        idempotencyKey: "horizontal-referral-eligibility:order-a:" + decision.merchantId,
      })),
    });
    expect(horizontalEligibilityGuard).not.toBeNull();

    const terminalInvariantGuard = buildReferralV3TerminalInvariantBatchGuard(db as never, {
      orderId: "order-a", allocationId: "allocation-a",
      enrollmentId: "referral-v3-enrollment:allocation-a",
      evidenceSnapshotId: "referral-v3-evidence:allocation-a",
      merchantId: "merchant-a", customerId: "customer-a",
      guardId: "referral-v3-terminal-invariant-guard:allocation-a",
      actorId: "merchant-a",
    });
    expect(terminalInvariantGuard).not.toBeNull();

    const atomicChecks = {
      allocationIdentity: allocationValues[0] === "allocation-a" && allocationValues[1] === "order-a",
      allocationSql: typeof allocationInsertSql === "string" && allocationInsertSql.trim().length > 0,
      preTransitionStatements: preTransitionStatements.every((item) => typeof item?.bind === "function"),
      fulfillmentTransition: typeof fulfillmentTransition?.bind === "function",
      postTransitionStatements: postTransitionStatements.every((item) => typeof item?.bind === "function"),
      ancestryGuard: typeof ancestryGuard?.bind === "function",
      horizontalRouteGuard: typeof horizontalRouteGuard?.bind === "function",
      horizontalEligibilityGuard: typeof horizontalEligibilityGuard?.bind === "function",
      terminalInvariantGuard: typeof terminalInvariantGuard?.bind === "function",
      enrollmentSqlAndValues: enrollmentPlan!.sql.length > 0
        && enrollmentPlan!.values.length === 13
        && enrollmentPlan!.values.every((value, index) => value === Object.values(enrollmentPlan!.expected)[index]),
      enrollmentPolicy: enrollmentPlan!.expected.policy_version === POLICY,
      enrollmentCurrencyAndPools: /^[A-Z]{3}$/.test(enrollmentPlan!.expected.currency)
        && Number.isSafeInteger(enrollmentPlan!.expected.vertical_source_pool_minor)
        && Number.isSafeInteger(enrollmentPlan!.expected.horizontal_source_pool_minor)
        && Number.isSafeInteger(enrollmentPlan!.expected.vertical_source_pool_minor + enrollmentPlan!.expected.horizontal_source_pool_minor),
      enrollmentTahawy: /^(0|[1-9][0-9]*)$/.test(enrollmentPlan!.expected.vertical_source_pool_tahawy)
        && /^(0|[1-9][0-9]*)$/.test(enrollmentPlan!.expected.horizontal_source_pool_tahawy),
      enrollmentTreeRule: [ "registration-tree-v1-child-double-parent", "registration-tree-v2-parent-double-child" ].includes(enrollmentPlan!.expected.tree_weighting_rule_version),
      enrollmentHorizontalRule: enrollmentPlan!.expected.horizontal_referral_rule_version === HORIZONTAL_RULE,
      evidenceSqlAndValues: evidencePlan!.sql.length > 0 && evidencePlan!.values.length === 10,
      evidenceIdentities: evidencePlan!.expected.merchant_id === "merchant-a"
        && evidencePlan!.expected.customer_user_id === "customer-a"
        && evidencePlan!.expected.enrollment_id === enrollmentPlan!.expected.id
        && evidencePlan!.expected.allocation_id === "allocation-a"
        && evidencePlan!.expected.order_id === "order-a",
      evidencePolicyAndDigest: evidencePlan!.expected.policy_version === POLICY
        && /^[0-9a-f]{64}$/.test(evidencePlan!.expected.snapshot_sha256),
      evidenceSnapshotCanonical: JSON.stringify(JSON.parse(evidencePlan!.expected.snapshot_json)) === evidencePlan!.expected.snapshot_json,
      evidenceDigestAndIdempotency: evidencePlan!.expected.id === "referral-v3-evidence:allocation-a"
        && evidencePlan!.expected.idempotency_key === evidencePlan!.expected.id,
      enrollmentIdempotency: enrollmentPlan!.expected.id === "referral-v3-enrollment:allocation-a"
        && enrollmentPlan!.expected.idempotency_key === enrollmentPlan!.expected.id
        && /^[0-9a-f]{64}$/.test(enrollmentPlan!.expected.horizontal_eligibility_snapshot_sha256),
      expectedLinks: enrollmentPlan!.expected.allocation_id === evidencePlan!.expected.allocation_id
        && enrollmentPlan!.expected.order_id === evidencePlan!.expected.order_id
        && enrollmentPlan!.expected.policy_version === evidencePlan!.expected.policy_version
        && enrollmentPlan!.expected.id === evidencePlan!.expected.enrollment_id,
    };
    expect(atomicChecks).toEqual(Object.fromEntries(Object.keys(atomicChecks).map((key) => [key, true])));

    const atomicBatch = buildReferralV3AtomicFulfillmentBatch(db as never, {
      allocationInsert: {
        sql: allocationInsertSql,
        values: allocationValues,
        expected: { id: "allocation-a", order_id: "order-a" },
      },
      enrollment: enrollmentPlan!,
      preTransitionStatements,
      fulfillmentTransition,
      postTransitionStatements,
      evidenceSnapshot: evidencePlan!,
      batchGuards: {
        verticalAncestry: ancestryGuard!,
        horizontalRoute: horizontalRouteGuard!,
        horizontalEligibility: horizontalEligibilityGuard!,
        terminalInvariant: terminalInvariantGuard!,
      },
    });
    expect(atomicBatch).not.toBeNull();

    const batch = await buildReferralV3FulfillmentBatchPlan(db as never, {
      orderId: "order-a",
      merchantId: "merchant-a",
      customerId: "customer-a",
      productId: "product-executor",
      canonicalProductId: "canonical-product",
      allocationId: "allocation-a",
      currency: "EGP",
      treeWeightingRuleVersion: TREE_RULE,
      verticalSourcePoolMinor: 100,
      horizontalSourcePoolMinor: 50,
      verticalSourcePoolTahawy: "1000",
      horizontalSourcePoolTahawy: "500",
      horizontalReferralRuleVersion: HORIZONTAL_RULE,
      horizontalEligibilitySnapshotJson: eligibilitySnapshot,
      horizontalEligibilitySnapshotSha256: eligibilityDigest,
      eligibilityDecisions,
      allocationInsert: {
        sql: allocationInsertSql,
        values: allocationValues,
        expected: { id: "allocation-a", order_id: "order-a" },
      },
      preTransitionStatements,
      fulfillmentTransition,
      postTransitionStatements,
      fulfilledEventId: "event-fulfilled",
      fulfilledEvidenceId: "fulfilled-evidence-1",
      actorId: "merchant-a",
      preflights,
    });
    expect(batch).not.toBeNull();
    if (!batch) throw new Error("Expected route-present V3 atomic fulfillment batch");

    // A route mutation after accepted-order preflight must invalidate the exact
    // persisted journey and roll back every allocation/enrollment/fulfillment write.
    sqlite.query("UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-2'").run();
    let routeMutationRejected = false;
    try { await db.batch(batch as never); } catch { routeMutationRejected = true; }
    expect(routeMutationRejected).toBe(true);
    expect(sqlite.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "accepted" });
    expect(sqlite.query("SELECT status FROM stockout_route_chain_sessions WHERE id='journey-1'").get()).toEqual({ status: "order_pending" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_allocations").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_component_accruals").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM stockout_route_fulfilled_evidence").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get()).toEqual({ count: 0 });

    sqlite.query("UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-2'").run();
    await db.batch(batch as never);

    expect(sqlite.query("SELECT status FROM orders WHERE id='order-a'").get())
      .toEqual({ status: "fulfilled" });
    expect(sqlite.query("SELECT status FROM stockout_route_chain_sessions WHERE id='journey-1'").get())
      .toEqual({ status: "fulfilled" });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots WHERE allocation_id='allocation-a'").get())
      .toEqual({ count: 1 });
    const persistedHorizontal = await loadReferralV3HorizontalMerchantEvidence(
      db as never, "order-a", "allocation-a", "merchant-a",
    );
    expect(persistedHorizontal.evidence).toEqual(expectedHorizontal.evidence);

    const result = await prepareReferralV3FulfillmentSettlement(
      createD1Adapter(sqlite) as never,
      "order-a",
      "allocation-a",
      "merchant-a",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected the verified multi-hop horizontal path to settle");
    expect(result.transferCount).toBe(1);
    expect(sqlite.query("SELECT source_mechanism,destination_mechanism,amount_minor,amount_tahawy FROM commission_referral_v3_pool_transfers WHERE settlement_id='referral-v3-settlement:allocation-a'").get())
      .toEqual({
        source_mechanism: "vertical",
        destination_mechanism: "horizontal",
        amount_minor: 100,
        amount_tahawy: "1000",
      });
    expect(sqlite.query("SELECT recipient_id,SUM(amount_minor) AS amount_minor,SUM(CAST(amount_tahawy AS INTEGER)) AS amount_tahawy FROM commission_referral_v3_settlement_lines WHERE disposition='reward' GROUP BY recipient_id ORDER BY recipient_id").all())
      .toEqual([
        { recipient_id: "merchant-b", amount_minor: 75, amount_tahawy: 750 },
        { recipient_id: "merchant-c", amount_minor: 75, amount_tahawy: 750 },
      ]);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines WHERE recipient_id='merchant-a'").get())
      .toEqual({ count: 0 });
    expect(sqlite.query("SELECT status FROM commission_reserves WHERE id='reserve-a'").get())
      .toEqual({ status: "reserved" });
  } finally {
    sqlite.close();
  }
});
