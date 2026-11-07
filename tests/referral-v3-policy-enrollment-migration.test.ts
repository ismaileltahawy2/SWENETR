import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migrationPath = new URL("../migrations/0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql", import.meta.url).pathname;
const settlementMigrationPath = new URL("../migrations/0167_referral_v3_settlement_plan_ledger.sql", import.meta.url).pathname;
const legacyLockMigrationPath = new URL("../migrations/0168_v3_enrollment_locks_legacy_referral_writers.sql", import.meta.url).pathname;
const POLICY = "referral-channel-v3-sole-available-mechanism-transfer";
const TREE_RULE = "registration-tree-v2-parent-double-child";
const HORIZONTAL_RULE = "horizontal-referral-eligibility-v1";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL REFERENCES users(id),
      customer_user_id TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE commission_reserves (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      bucket_key TEXT NOT NULL, amount_minor INTEGER NOT NULL, reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'reserved'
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
    CREATE TABLE commission_referral_settlements (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE commission_reserve_reclassifications (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE referral_tree_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE transaction_referral_rewards (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL);
    CREATE TABLE budget_surplus_entries (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL);
    CREATE TABLE budget_surplus_tahawy_entries (id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, component_key TEXT NOT NULL);
  `);
  db.exec(readFileSync(migrationPath, "utf8"));
  db.exec(readFileSync(settlementMigrationPath, "utf8"));
  db.query("INSERT INTO users(id,role) VALUES ('merchant-a','merchant'),('merchant-b','merchant'),('customer-a','customer')").run();
  db.query("INSERT INTO orders(id,status,merchant_id,customer_user_id) VALUES ('order-a','accepted','merchant-a','customer-a')").run();
  db.query(`INSERT INTO commission_allocations(
    id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
    referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
    referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
    horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
  ) VALUES (
    'allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',
    'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v2-parent-double-child',
    100,100,200,'1000','1000','horizontal-referral-eligibility-v1','{"policyVersion":"horizontal-referral-eligibility-v1","canonicalProductId":null,"executingMerchantId":"merchant-a","decisions":[]}',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  )`).run();
  db.query("INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status) VALUES ('reserve-a','allocation-a','referral',200,'held_for_review','reserved')").run();
  return db;
}

function insertEnrollment(db: Database, overrides: Record<string, unknown> = {}) {
  const values = {
    id: "enrollment-a",
    allocation_id: "allocation-a",
    order_id: "order-a",
    policy_version: POLICY,
    currency: "EGP",
    vertical_source_pool_minor: 100,
    horizontal_source_pool_minor: 100,
    vertical_source_pool_tahawy: "1000",
    horizontal_source_pool_tahawy: "1000",
    tree_weighting_rule_version: TREE_RULE,
    horizontal_referral_rule_version: HORIZONTAL_RULE,
    horizontal_eligibility_snapshot_sha256: "a".repeat(64),
    idempotency_key: "referral-v3-enrollment:allocation-a",
    ...overrides,
  };
  db.query(`INSERT INTO commission_referral_v3_policy_enrollments(
    id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
    horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
    tree_weighting_rule_version,horizontal_referral_rule_version,
    horizontal_eligibility_snapshot_sha256,idempotency_key
  ) VALUES (
    $id,$allocation_id,$order_id,$policy_version,$currency,$vertical_source_pool_minor,
    $horizontal_source_pool_minor,$vertical_source_pool_tahawy,$horizontal_source_pool_tahawy,
    $tree_weighting_rule_version,$horizontal_referral_rule_version,
    $horizontal_eligibility_snapshot_sha256,$idempotency_key
  )`).run(values);
}

function absentPath(orderId: string, subjectId: string, source: string, evidenceId: string) {
  return {
    state: "verified_absent",
    orderId,
    subjectId,
    source,
    evidenceIds: [evidenceId],
    beneficiaryIds: [],
    snapshotDigest: "b".repeat(64),
    authoritativeComplete: true,
  };
}

function insertEvidenceSnapshot(db: Database, options: { includeHorizontalCustomer?: boolean; malformedUnverified?: boolean; horizontalPresent?: boolean } = {}) {
  const orderId = "order-a";
  const evidence: Record<string, unknown> = {
    verticalMerchant: absentPath(orderId, "merchant-a", "referral_tree_edges.role_bound.merchant.fulfilled_order", "vm-query"),
    verticalCustomer: absentPath(orderId, "customer-a", "referral_tree_edges.role_bound.customer.fulfilled_order", "vc-query"),
    horizontalMerchant: options.horizontalPresent
      ? {
          state: "verified_present", orderId, subjectId: "merchant-a",
          source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
          evidenceIds: ["hm-query"], beneficiaryIds: ["merchant-b"],
          snapshotDigest: "f".repeat(64), authoritativeComplete: true,
        }
      : absentPath(orderId, "merchant-a", "stockout_route_chain_sessions.order_bound_fulfillment_evidence", "hm-query"),
  };
  if (options.includeHorizontalCustomer) evidence.horizontalCustomer = evidence.horizontalMerchant;
  if (options.malformedUnverified) {
    evidence.horizontalMerchant = {
      state: "unverified", orderId, subjectId: "merchant-a",
      source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
      evidenceIds: [], beneficiaryIds: ["merchant-a"],
      snapshotDigest: "c".repeat(64), authoritativeComplete: false,
    };
  }
  const snapshot = JSON.stringify({
    ruleVersion: POLICY, orderId, merchantId: "merchant-a", customerId: "customer-a", evidence,
  });
  db.query(`INSERT INTO commission_referral_v3_evidence_snapshots(
    id,enrollment_id,allocation_id,order_id,merchant_id,customer_user_id,policy_version,
    snapshot_json,snapshot_sha256,idempotency_key
  ) VALUES ('evidence-a','enrollment-a','allocation-a','order-a','merchant-a','customer-a',?,?,?,'referral-v3-evidence:allocation-a')`)
    .run(POLICY, snapshot, "d".repeat(64));
}

test("migration 0168 rejects V3 enrollment over each pre-existing legacy V2 referral materialization family", () => {
  const legacyCases = [
    {
      table: "commission_referral_settlements",
      sql: "INSERT INTO commission_referral_settlements(id,allocation_id) VALUES ('legacy-a','allocation-a')",
    },
    {
      table: "commission_reserve_reclassifications",
      sql: "INSERT INTO commission_reserve_reclassifications(id,allocation_id) VALUES ('legacy-a','allocation-a')",
    },
    {
      table: "referral_tree_rewards",
      sql: "INSERT INTO referral_tree_rewards(id,allocation_id) VALUES ('legacy-a','allocation-a')",
    },
    {
      table: "transaction_referral_rewards",
      sql: "INSERT INTO transaction_referral_rewards(id,allocation_id) VALUES ('legacy-a','allocation-a')",
    },
    {
      table: "budget_surplus_entries",
      sql: "INSERT INTO budget_surplus_entries(id,allocation_id,bucket_key) VALUES ('legacy-a','allocation-a','referral')",
    },
    {
      table: "budget_surplus_tahawy_entries",
      sql: "INSERT INTO budget_surplus_tahawy_entries(id,allocation_id,component_key) VALUES ('legacy-a','allocation-a','transaction_referral')",
    },
  ] as const;

  for (const legacyCase of legacyCases) {
    const db = createDatabase();
    try {
      db.exec(legacyCase.sql);
      db.exec(readFileSync(legacyLockMigrationPath, "utf8"));
      expect(() => insertEnrollment(db))
        .toThrow(/V3 enrollment cannot take ownership of a legacy-materialized referral pool/);
      expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
        .toEqual({ count: 0 });
      expect(db.query("SELECT COUNT(*) AS count FROM " + legacyCase.table).get())
        .toEqual({ count: 1 });
    } finally {
      db.close();
    }
  }
});

test("V3 enrollment is opt-in for a new accepted allocation and evidence snapshot is immutable", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    insertEvidenceSnapshot(db);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get())
      .toEqual({ count: 1 });
    expect(() => db.query("UPDATE commission_referral_v3_policy_enrollments SET currency='USD' WHERE id='enrollment-a'").run())
      .toThrow(/V3 policy enrollment facts are immutable/);
    expect(() => db.query("DELETE FROM commission_referral_v3_evidence_snapshots WHERE id='evidence-a'").run())
      .toThrow(/V3 evidence snapshots are append-only/);
  } finally {
    db.close();
  }
});

test("legacy or already fulfilled allocations cannot be retroactively enrolled in V3", () => {
  const db = createDatabase();
  try {
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    expect(() => insertEnrollment(db)).toThrow(/V3 enrollment requires a new accepted V2-split allocation/);
  } finally {
    db.close();
  }
});

test("V3 enrollment rejects changed source pools and mismatched eligibility snapshot hashes", () => {
  const db = createDatabase();
  try {
    expect(() => insertEnrollment(db, { vertical_source_pool_minor: 99 })).toThrow(/V3 enrollment requires/);
    expect(() => insertEnrollment(db, { horizontal_eligibility_snapshot_sha256: "f".repeat(64) })).toThrow(/V3 enrollment requires/);
  } finally {
    db.close();
  }
});

test("V3 evidence snapshot rejects horizontal-customer paths and malformed unverified evidence", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    expect(() => insertEvidenceSnapshot(db, { includeHorizontalCustomer: true })).toThrow(/V3 evidence snapshot must bind/);
    expect(() => insertEvidenceSnapshot(db, { malformedUnverified: true })).toThrow(/V3 evidence snapshot must bind/);
  } finally {
    db.close();
  }
});


test("V3 settlement ledger commits only when each original mechanism pool is conserved", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    insertEvidenceSnapshot(db, { horizontalPresent: true });
    db.query(`INSERT INTO commission_referral_v3_settlements(
      id,enrollment_id,evidence_snapshot_id,reserve_id,allocation_id,order_id,policy_version,currency,
      vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
      horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key
    ) VALUES (
      'settlement-a','enrollment-a','evidence-a','reserve-a','allocation-a','order-a',?,'EGP',
      100,100,'1000','1000',?,?, 'referral-v3-settlement:allocation-a'
    )`).run(POLICY, JSON.stringify({ ruleVersion: POLICY, orderId: "order-a", allocationId: "allocation-a", enrollmentId: "enrollment-a", evidenceSnapshotId: "evidence-a", reserveId: "reserve-a", evidenceSnapshotSha256: "d".repeat(64), treeWeightingRuleVersion: TREE_RULE, sourcePools: { verticalMinor: 100, horizontalMinor: 100, verticalTahawy: "1000", horizontalTahawy: "1000" } }), "e".repeat(64));

    db.query(`INSERT INTO commission_referral_v3_pool_transfers(
      id,settlement_id,source_mechanism,destination_mechanism,amount_minor,amount_tahawy,idempotency_key
    ) VALUES ('transfer-a','settlement-a','vertical','horizontal',100,'1000',
      'referral-v3-transfer:settlement-a:vertical')`).run();

    db.query(`INSERT INTO commission_referral_v3_settlement_lines(
      id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,subpath,recipient_id,disposition,disposition_reason,
      amount_minor,amount_tahawy,depth_from_root,idempotency_key
    ) VALUES
      ('line-v','settlement-a','vertical','vertical','horizontal','horizontal_merchant','merchant-b','reward','eligible_beneficiary',100,'1000',NULL,'line:vertical'),
      ('line-h','settlement-a','horizontal','horizontal','horizontal','horizontal_merchant','merchant-b','reward','eligible_beneficiary',100,'1000',NULL,'line:horizontal')
    `).run();

    expect(() => db.query(
      "UPDATE commission_referral_v3_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-a'",
    ).run()).not.toThrow();
    expect(db.query("SELECT status FROM commission_referral_v3_settlements WHERE id='settlement-a'").get())
      .toEqual({ status: "committed" });
    expect(() => db.query("UPDATE commission_referral_v3_settlement_lines SET amount_minor=99 WHERE id='line-v'").run())
      .toThrow(/V3 settlement line facts are immutable/);
  } finally {
    db.close();
  }
});

test("V3 settlement commit rejects an underfunded original source mechanism", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    insertEvidenceSnapshot(db);
    db.query(`INSERT INTO commission_referral_v3_settlements(
      id,enrollment_id,evidence_snapshot_id,reserve_id,allocation_id,order_id,policy_version,currency,
      vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
      horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key
    ) VALUES ('settlement-a','enrollment-a','evidence-a','reserve-a','allocation-a','order-a',?,'EGP',
      100,100,'1000','1000',?,?, 'referral-v3-settlement:allocation-a')`)
      .run(POLICY, JSON.stringify({ ruleVersion: POLICY, orderId: "order-a", allocationId: "allocation-a", enrollmentId: "enrollment-a", evidenceSnapshotId: "evidence-a", reserveId: "reserve-a", evidenceSnapshotSha256: "d".repeat(64), treeWeightingRuleVersion: TREE_RULE, sourcePools: { verticalMinor: 100, horizontalMinor: 100, verticalTahawy: "1000", horizontalTahawy: "1000" } }), "e".repeat(64));
    db.query(`INSERT INTO commission_referral_v3_settlement_lines(
      id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,subpath,recipient_id,disposition,disposition_reason,
      amount_minor,amount_tahawy,idempotency_key
    ) VALUES ('line-v','settlement-a','vertical','vertical','vertical',NULL,NULL,'budget_surplus','verified_absent',99,'1000','line:vertical'),
      ('line-h','settlement-a','horizontal','horizontal','horizontal',NULL,NULL,'budget_surplus','verified_absent',100,'1000','line:horizontal')
    `).run();
    expect(() => db.query(
      "UPDATE commission_referral_v3_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-a'",
    ).run()).toThrow(/V3 settlement commit requires exact minor-unit source-pool conservation/);
  } finally {
    db.close();
  }
});


test("V3 pool transfer is rejected when both mechanisms are authoritatively absent", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    insertEvidenceSnapshot(db);
    db.query(`INSERT INTO commission_referral_v3_settlements(
      id,enrollment_id,evidence_snapshot_id,reserve_id,allocation_id,order_id,policy_version,currency,
      vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
      horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key
    ) VALUES ('settlement-a','enrollment-a','evidence-a','reserve-a','allocation-a','order-a',?,'EGP',
      100,100,'1000','1000',?,?, 'referral-v3-settlement:allocation-a')`)
      .run(POLICY, JSON.stringify({ ruleVersion: POLICY, orderId: "order-a", allocationId: "allocation-a", enrollmentId: "enrollment-a", evidenceSnapshotId: "evidence-a", reserveId: "reserve-a", evidenceSnapshotSha256: "d".repeat(64), treeWeightingRuleVersion: TREE_RULE, sourcePools: { verticalMinor: 100, horizontalMinor: 100, verticalTahawy: "1000", horizontalTahawy: "1000" } }), "e".repeat(64));
    expect(() => db.query(`INSERT INTO commission_referral_v3_pool_transfers(
      id,settlement_id,source_mechanism,destination_mechanism,amount_minor,amount_tahawy,idempotency_key
    ) VALUES ('transfer-a','settlement-a','vertical','horizontal',100,'1000',
      'referral-v3-transfer:settlement-a:vertical')`).run())
      .toThrow(/V3 pool transfer must move the complete original pool/);
  } finally {
    db.close();
  }
});


test("V3 settlement cannot attach to a released or otherwise non-held referral reserve", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    insertEvidenceSnapshot(db);
    db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-a'").run();
    expect(() => db.query(`INSERT INTO commission_referral_v3_settlements(
      id,enrollment_id,evidence_snapshot_id,reserve_id,allocation_id,order_id,policy_version,currency,
      vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
      horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key
    ) VALUES ('settlement-a','enrollment-a','evidence-a','reserve-a','allocation-a','order-a',?,'EGP',
      100,100,'1000','1000',?,?, 'referral-v3-settlement:allocation-a')`).run(
        POLICY,
        JSON.stringify({
          ruleVersion: POLICY, orderId: "order-a", allocationId: "allocation-a",
          enrollmentId: "enrollment-a", evidenceSnapshotId: "evidence-a", reserveId: "reserve-a",
          evidenceSnapshotSha256: "d".repeat(64), treeWeightingRuleVersion: TREE_RULE,
          sourcePools: { verticalMinor: 100, horizontalMinor: 100, verticalTahawy: "1000", horizontalTahawy: "1000" },
        }),
        "e".repeat(64),
      )).toThrow(/V3 settlement must bind one fulfilled enrolled allocation/);
  } finally {
    db.close();
  }
});


test("V3 settlement header rejects non-canonical TAHAWY source pool strings", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    insertEvidenceSnapshot(db, { horizontalPresent: true });
    expect(() => db.query(`INSERT INTO commission_referral_v3_settlements(
      id,enrollment_id,evidence_snapshot_id,reserve_id,allocation_id,order_id,policy_version,currency,
      vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
      horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key
    ) VALUES ('settlement-a','enrollment-a','evidence-a','reserve-a','allocation-a','order-a',?,'EGP',
      100,100,'01000','1000',?,?, 'referral-v3-settlement:allocation-a')`).run(
        POLICY,
        JSON.stringify({
          ruleVersion: POLICY, orderId: "order-a", allocationId: "allocation-a",
          enrollmentId: "enrollment-a", evidenceSnapshotId: "evidence-a", reserveId: "reserve-a",
          evidenceSnapshotSha256: "d".repeat(64), treeWeightingRuleVersion: TREE_RULE,
          sourcePools: { verticalMinor: 100, horizontalMinor: 100, verticalTahawy: "01000", horizontalTahawy: "1000" },
        }),
        "e".repeat(64),
      )).toThrow();
  } finally {
    db.close();
  }
});


test("V3 database line guard rejects a fractional-remainder surplus when the path is verified absent", () => {
  const db = createDatabase();
  try {
    insertEnrollment(db);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a'").run();
    insertEvidenceSnapshot(db);
    db.query(`INSERT INTO commission_referral_v3_settlements(
      id,enrollment_id,evidence_snapshot_id,reserve_id,allocation_id,order_id,policy_version,currency,
      vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
      horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key
    ) VALUES ('settlement-a','enrollment-a','evidence-a','reserve-a','allocation-a','order-a',?,'EGP',
      100,100,'1000','1000',?,?, 'referral-v3-settlement:allocation-a')`).run(
        POLICY,
        JSON.stringify({
          ruleVersion: POLICY, orderId: "order-a", allocationId: "allocation-a",
          enrollmentId: "enrollment-a", evidenceSnapshotId: "evidence-a", reserveId: "reserve-a",
          evidenceSnapshotSha256: "d".repeat(64), treeWeightingRuleVersion: TREE_RULE,
          sourcePools: { verticalMinor: 100, horizontalMinor: 100, verticalTahawy: "1000", horizontalTahawy: "1000" },
        }),
        "e".repeat(64),
      );
    expect(() => db.query(`INSERT INTO commission_referral_v3_settlement_lines(
      id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
      subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,depth_from_root,idempotency_key
    ) VALUES ('line-a','settlement-a','horizontal','horizontal','horizontal',NULL,NULL,
      'budget_surplus','fractional_remainder',100,'1000',NULL,'line:bad-remainder')`).run())
      .toThrow(/V3 settlement line must match the evidence-state disposition/);
  } finally {
    db.close();
  }
});
