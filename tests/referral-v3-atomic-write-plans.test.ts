import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  buildReferralV3EnrollmentInsertPlan,
} from "../src/lib/commerce/referral-v3-enrollment-writer";
import {
  buildReferralV3EvidenceSnapshotInsertPlan,
  type ReferralV3FulfillmentEvidenceSnapshot,
} from "../src/lib/commerce/referral-v3-evidence-snapshot-writer";
import {
  digestReferralV3OrderEvidenceSnapshot,
  validateReferralV3OrderEvidence,
  type ReferralV3Evidence,
} from "../src/lib/commerce/referral-v3-order-evidence";

const migration = readFileSync(
  new URL("../migrations/0166_referral_v3_policy_enrollment_and_evidence_snapshots.sql", import.meta.url),
  "utf8",
);
const POLICY = "referral-channel-v3-sole-available-mechanism-transfer";
const TREE_RULE = "registration-tree-v2-parent-double-child";
const HORIZONTAL_RULE = "horizontal-referral-eligibility-v1";
const SOURCE_CHANNEL_RULE = "referral-channel-v2-full-share-to-sole-verified-path";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE referral_tree_edges (id TEXT PRIMARY KEY, parent_user_id TEXT, child_user_id TEXT);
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
      'allocation-a','order-a','pending','EGP', 'commission-split-v2-50-20-20-10', ?,
      ?,100,100,200,'1000','1000',?,?,?
    )
  `).run(
    SOURCE_CHANNEL_RULE, TREE_RULE, HORIZONTAL_RULE,
    JSON.stringify({ policyVersion: HORIZONTAL_RULE, canonicalProductId: "canonical-a", executingMerchantId: "merchant-a", decisions: [] }),
    "d".repeat(64),
  );
  return db;
}

const verifiedAbsent = (
  subjectId: string,
  source: string,
  evidenceId: string,
  digest: string,
): ReferralV3Evidence => ({
  state: "verified_absent",
  orderId: "order-a",
  subjectId,
  source,
  evidenceIds: [evidenceId],
  beneficiaryIds: [],
  snapshotDigest: digest,
  authoritativeComplete: true,
});

async function makeEvidence(): Promise<ReferralV3FulfillmentEvidenceSnapshot> {
  const snapshot = validateReferralV3OrderEvidence({
    orderId: "order-a",
    merchantId: "merchant-a",
    customerId: "customer-a",
    verticalMerchant: verifiedAbsent(
      "merchant-a",
      "referral_tree_edges.role_bound.merchant.fulfilled_order",
      "merchant-edge-query",
      "a".repeat(64),
    ),
    verticalCustomer: verifiedAbsent(
      "customer-a",
      "referral_tree_edges.role_bound.customer.fulfilled_order",
      "customer-edge-query",
      "b".repeat(64),
    ),
    horizontalMerchant: verifiedAbsent(
      "merchant-a",
      "stockout_route_order_intents.accepted_order_preflight",
      "route-absence-query",
      "c".repeat(64),
    ),
  });
  return {
    status: "resolved",
    orderId: "order-a",
    allocationId: "allocation-a",
    merchantId: "merchant-a",
    customerId: "customer-a",
    snapshot,
    snapshotDigest: await digestReferralV3OrderEvidenceSnapshot(snapshot),
  };
}

function makeEnrollmentPlan() {
  return buildReferralV3EnrollmentInsertPlan({
    id: "referral-v3-enrollment:allocation-a",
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
    horizontal_eligibility_snapshot_sha256: "d".repeat(64),
    idempotency_key: "referral-v3-enrollment:allocation-a",
  });
}

test("pure enrollment and evidence builders compose into one transaction without owning a batch", async () => {
  const db = createDatabase();
  try {
    const enrollment = makeEnrollmentPlan();
    const evidence = await buildReferralV3EvidenceSnapshotInsertPlan(
      "referral-v3-enrollment:allocation-a",
      await makeEvidence(),
    );
    expect(enrollment).not.toBeNull();
    expect(evidence).not.toBeNull();
    db.transaction(() => {
      db.query(enrollment!.sql).run(...enrollment!.values as never[]);
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a' AND status='accepted'").run();
      db.query(evidence!.sql).run(...evidence!.values as never[]);
    })();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("composable plans preserve allocation-scoped idempotency and immutable row identities", async () => {
  const enrollment = makeEnrollmentPlan();
  const evidence = await buildReferralV3EvidenceSnapshotInsertPlan(
    "referral-v3-enrollment:allocation-a",
    await makeEvidence(),
  );
  expect(enrollment?.expected.id).toBe("referral-v3-enrollment:allocation-a");
  expect(enrollment?.expected.idempotency_key).toBe(enrollment?.expected.id);
  expect(evidence?.expected.id).toBe("referral-v3-evidence:allocation-a");
  expect(evidence?.expected.idempotency_key).toBe(evidence?.expected.id);
  expect(buildReferralV3EnrollmentInsertPlan({
    ...enrollment!.expected,
    id: "alias-enrollment-id",
  })).toBeNull();
});

test("evidence plan fails closed when its principal binding is changed", async () => {
  const evidence = await makeEvidence();
  const invalid = {
    ...evidence,
    merchantId: "different-merchant",
  };
  await expect(buildReferralV3EvidenceSnapshotInsertPlan(
    "referral-v3-enrollment:allocation-a",
    invalid,
  )).rejects.toThrow();
});

test("composable V3 plans roll back together when a later mandatory guard aborts the transaction", async () => {
  const db = createDatabase();
  try {
    const enrollment = makeEnrollmentPlan();
    const evidence = await buildReferralV3EvidenceSnapshotInsertPlan(
      "referral-v3-enrollment:allocation-a",
      await makeEvidence(),
    );
    expect(() => db.transaction(() => {
      db.query(enrollment!.sql).run(...enrollment!.values as never[]);
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-a' AND status='accepted'").run();
      db.query(evidence!.sql).run(...evidence!.values as never[]);
      db.query("INSERT INTO missing_mandatory_guard(id) VALUES ('abort')").run();
    })()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-a'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("evidence plan rejects an enrollment key belonging to another allocation", async () => {
  const plan = await buildReferralV3EvidenceSnapshotInsertPlan(
    "referral-v3-enrollment:other-allocation",
    await makeEvidence(),
  );
  expect(plan).toBeNull();
});
