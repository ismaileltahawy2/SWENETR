import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql", import.meta.url),
  "utf8",
);
const POLICY = "referral-channel-v3-sole-available-mechanism-transfer";
const TREE_RULE = "registration-tree-v2-parent-double-child";
const HORIZONTAL_RULE = "horizontal-referral-eligibility-v1";
const SOURCE_CHANNEL_RULE = "referral-channel-v2-full-share-to-sole-verified-path";
const SNAPSHOT = JSON.stringify({
  ruleVersion: POLICY,
  orderId: "order-a",
  merchantId: "merchant-a",
  customerId: "customer-a",
  evidence: {
    verticalMerchant: {
      state: "verified_absent", orderId: "order-a", subjectId: "merchant-a",
      source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
      evidenceIds: ["merchant-proof"], beneficiaryIds: [], snapshotDigest: "a".repeat(64),
      authoritativeComplete: true,
    },
    verticalCustomer: {
      state: "verified_absent", orderId: "order-a", subjectId: "customer-a",
      source: "referral_tree_edges.role_bound.customer.fulfilled_order",
      evidenceIds: ["customer-proof"], beneficiaryIds: [], snapshotDigest: "b".repeat(64),
      authoritativeComplete: true,
    },
    horizontalMerchant: {
      state: "verified_absent", orderId: "order-a", subjectId: "merchant-a",
      source: "stockout_route_order_intents.accepted_order_preflight",
      evidenceIds: ["route-proof"], beneficiaryIds: [], snapshotDigest: "c".repeat(64),
      authoritativeComplete: true,
    },
  },
});

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);\n    CREATE TABLE referral_tree_edges (id TEXT PRIMARY KEY, parent_user_id TEXT, child_user_id TEXT);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL REFERENCES users(id),
      customer_user_id TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
      status TEXT NOT NULL, currency TEXT NOT NULL, rule_version TEXT NOT NULL,
      referral_channel_rule_version TEXT NOT NULL, referral_tree_rule_version TEXT NOT NULL,
      referral_tree_share_minor INTEGER NOT NULL, transaction_referral_share_minor INTEGER NOT NULL,
      referral_share_minor INTEGER NOT NULL, referral_tree_share_tahawy TEXT NOT NULL,
      transaction_referral_share_tahawy TEXT NOT NULL, horizontal_referral_rule_version TEXT NOT NULL,
      horizontal_referral_eligibility_snapshot TEXT,
      horizontal_referral_eligibility_snapshot_sha256 TEXT
    );
  `);
  db.exec(migration);
  db.exec(readFileSync(new URL("../migrations/0313_referral_v3_horizontal_absence_source_guard.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0314_referral_v3_vertical_preflight_source_guard.sql", import.meta.url), "utf8"));
  db.query("INSERT INTO users(id) VALUES ('merchant-a'),('customer-a')").run();
  db.query("INSERT INTO orders(id,status,merchant_id,customer_user_id) VALUES ('order-a','accepted','merchant-a','customer-a')").run();
  db.query(`
    INSERT INTO commission_allocations(
      id,order_id,status,currency,rule_version,referral_channel_rule_version,referral_tree_rule_version,
      referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,
      referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,
      horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
    ) VALUES (
      'allocation-a','order-a','pending','EGP','commission-split-v2-50-20-20-10',?,
      ?,100,100,200,'1000','1000',?,?,?
    )
  `).run(
    SOURCE_CHANNEL_RULE, TREE_RULE, HORIZONTAL_RULE,
    JSON.stringify({ policyVersion: HORIZONTAL_RULE, canonicalProductId: "canonical-a", executingMerchantId: "merchant-a", decisions: [] }),
    "d".repeat(64),
  );
  return db;
}

function insertEnrollment(db: Database) {
  db.query(`
    INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,
      horizontal_eligibility_snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    "referral-v3-enrollment:allocation-a", "allocation-a", "order-a", POLICY, "EGP",
    100, 100, "1000", "1000", TREE_RULE, HORIZONTAL_RULE, "d".repeat(64),
    "referral-v3-enrollment:allocation-a",
  );
}

function insertEvidenceSnapshot(db: Database) {
  db.query(`
    INSERT INTO commission_referral_v3_evidence_snapshots(
      id,enrollment_id,allocation_id,order_id,merchant_id,customer_user_id,
      policy_version,snapshot_json,snapshot_sha256,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?)
  `).run(
    "referral-v3-evidence:allocation-a", "referral-v3-enrollment:allocation-a",
    "allocation-a", "order-a", "merchant-a", "customer-a", POLICY, SNAPSHOT,
    "e".repeat(64), "referral-v3-evidence:allocation-a",
  );
}

test("current V3 evidence guard permits enrollment before fulfillment and immutable evidence after it in one transaction", () => {
  const db = createDatabase();
  try {
    db.transaction(() => {
      insertEnrollment(db);
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a' AND status='accepted'").run();
      insertEvidenceSnapshot(db);
    })();
    expect(db.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "fulfilled" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("current V3 evidence guard rejects evidence inserted before fulfillment and rolls back the preceding enrollment", () => {
  const db = createDatabase();
  try {
    expect(() => db.transaction(() => {
      insertEnrollment(db);
      insertEvidenceSnapshot(db);
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a' AND status='accepted'").run();
    })()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("current V3 SQL guard validates evidence shape while application loaders establish provenance; application loaders must establish provenance before snapshot writing", () => {
  const db = createDatabase();
  try {
    db.transaction(() => {
      insertEnrollment(db);
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a' AND status='accepted'").run();
      // The fixture intentionally uses identifiers that do not exist in referral_tree_edges
      // or stockout-route evidence tables. The SQL trigger validates shape and principal binding,
      // while the production application loaders are responsible for authoritative provenance.
      // This test isolates the trigger boundary; it does not test or bypass those loaders.
      insertEvidenceSnapshot(db);
    })();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_edges WHERE id IN ('merchant-proof','customer-proof')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});
