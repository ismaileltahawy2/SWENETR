import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";
import { join } from "node:path";

const migrationDir = new URL("../migrations/", import.meta.url).pathname;
const SNAPSHOT = {
  commission_snapshot_required: 1,
  commission_policy_version: "commission-policy-v4-ordinary-250bp-buyer-pays",
  commission_transaction_kind: "ordinary_sale",
  commission_rate_rule_version: "commission-rate-v2-250bp",
  commission_rate_basis_points: 250,
  commission_payer_rule_version: "commission-payer-v1-buyer-full-fee",
  commission_payer: "buyer",
  commission_split_rule_version: "commission-split-v2-50-20-20-10",
  commission_total_minor: 200,
  buyer_commission_minor: 200,
  seller_commission_minor: 0,
  buyer_payable_total_minor: 8_200,
  seller_net_minor: 8_000,
};

function createDatabaseBeforeVersionMigration() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && Number(name.slice(0, 4)) <= 160)
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  for (const [id, role] of [
    ["tree-merchant", "merchant"],
    ["tree-customer", "customer"],
    ["tree-child", "customer"],
  ]) {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run(id, id, id + "@example.invalid", "hash", "salt", role);
  }
  db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock) VALUES (?,?,?,?,?,?)")
    .run("tree-product", "tree-merchant", "Tree Fixture", 4_000, "EGP", 20);
  return db;
}

function insertOrder(db: Database, id: string, treeRuleVersion?: string) {
  const fields = Object.keys(SNAPSHOT);
  const values: (string | number)[] = fields.map((field) => SNAPSHOT[field as keyof typeof SNAPSHOT]);
  const columns = [
    "id", "product_id", "merchant_id", "customer_name", "customer_phone",
    "delivery_address", "quantity", "unit_price_minor", "total_minor",
    "commission_basis_minor", "currency", "status", ...fields,
  ];
  if (treeRuleVersion) {
    columns.push("referral_tree_rule_version");
    values.push(treeRuleVersion);
  }
  db.query(`INSERT INTO orders (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`)
    .run(id, "tree-product", "tree-merchant", "Tree Buyer", "01000000000", "Test address",
      2, 4_000, 8_000, 8_000, "EGP", "accepted", ...values);
}

function insertAllocation(db: Database, orderId: string, id: string, versionColumn = false) {
  const columns = [
    "id", "order_id", "idempotency_key", "currency", "gross_minor", "commission_minor",
    "commission_rate_rule_version", "project_share_minor", "referral_share_minor",
    "association_pool_minor", "referral_tree_share_minor", "transaction_referral_share_minor",
    "commission_tahawy", "project_share_tahawy", "referral_tree_share_tahawy",
    "transaction_referral_share_tahawy", "association_share_tahawy", "tahawy_rule_version",
    "rule_version", "referral_channel_rule_version",
  ];
  const values: (string | number)[] = [
    id, orderId, "commission:" + orderId, "EGP", 8_000, 200,
    "commission-rate-v2-250bp", 100, 80, 20, 40, 40,
    "20000000000", "10000000000", "4000000000", "4000000000", "2000000000",
    "commission-tahawy-v1-50-20-20-10", "commission-split-v2-50-20-20-10",
    "referral-channel-v2-full-share-to-sole-verified-path",
  ];
  if (versionColumn) {
    columns.push("referral_tree_rule_version");
    values.push("registration-tree-v2-parent-double-child");
  }
  db.query(`INSERT INTO commission_allocations (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`)
    .run(...values);
}

test("0161 preserves historical v1 and explicit V2 snapshot compatibility with exact linkage", () => {
  const db = createDatabaseBeforeVersionMigration();
  try {
    insertOrder(db, "tree-historical-reward-order");
    insertAllocation(db, "tree-historical-reward-order", "tree-historical-reward-allocation");
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("tree-historical-reward-order");
    db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence)
      VALUES ('tree-historical-reward','tree-historical-reward-allocation','tree-historical-reward-order',
        'tree-child','tree-customer',0,10,'EGP','commission-split-v2-50-20-20-10','{}','{}')`).run();

    insertOrder(db, "tree-historical-settlement-order");
    insertAllocation(db, "tree-historical-settlement-order", "tree-historical-settlement-allocation");
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("tree-historical-settlement-order");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("tree-historical-reserve", "tree-historical-settlement-allocation", "referral", 80, "held_for_review");
    db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status)
      VALUES (?,?,?,?,?,?,?,'preparing')`)
      .run("tree-historical-settlement", "tree-historical-settlement-allocation",
        "tree-historical-settlement-order", "tree-historical-reserve",
        "tree-historical-settlement-key", "EGP", "{}");

    db.exec(readFileSync(join(migrationDir, "0161_registration_tree_weighting_version_snapshots.sql"), "utf8"));

    const legacy = "registration-tree-v1-child-double-parent";
    expect(db.query("SELECT referral_tree_rule_version FROM orders WHERE id='tree-historical-reward-order'").get())
      .toEqual({ referral_tree_rule_version: legacy });
    expect(db.query("SELECT referral_tree_rule_version FROM commission_allocations WHERE id='tree-historical-reward-allocation'").get())
      .toEqual({ referral_tree_rule_version: legacy });
    expect(db.query("SELECT referral_tree_rule_version FROM referral_tree_rewards WHERE id='tree-historical-reward'").get())
      .toEqual({ referral_tree_rule_version: legacy });
    expect(db.query("SELECT referral_tree_rule_version FROM commission_referral_settlements WHERE id='tree-historical-settlement'").get())
      .toEqual({ referral_tree_rule_version: legacy });

    expect(() => db.query("UPDATE orders SET referral_tree_rule_version='registration-tree-v2-parent-double-child' WHERE id='tree-historical-reward-order'").run())
      .toThrow(/order registration tree weighting snapshot is immutable/);
    expect(() => db.query("UPDATE commission_allocations SET referral_tree_rule_version='registration-tree-v2-parent-double-child' WHERE id='tree-historical-reward-allocation'").run())
      .toThrow(/commission allocation tree weighting snapshot is immutable/);
    expect(() => db.query("UPDATE referral_tree_rewards SET referral_tree_rule_version='registration-tree-v2-parent-double-child' WHERE id='tree-historical-reward'").run())
      .toThrow(/registration tree reward weighting version is immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET referral_tree_rule_version='registration-tree-v2-parent-double-child' WHERE id='tree-historical-settlement'").run())
      .toThrow(/referral settlement weighting version is immutable/);

    insertOrder(db, "tree-legacy-worker-order");
    expect(db.query("SELECT referral_tree_rule_version FROM orders WHERE id='tree-legacy-worker-order'").get())
      .toEqual({ referral_tree_rule_version: legacy });
    insertAllocation(db, "tree-legacy-worker-order", "tree-legacy-worker-allocation");
    expect(db.query("SELECT referral_tree_rule_version FROM commission_allocations WHERE id='tree-legacy-worker-allocation'").get())
      .toEqual({ referral_tree_rule_version: legacy });

    // Explicit V2 compatibility fixture: current placeOrder writes V1; this verifies that a persisted V2 snapshot remains readable and internally consistent.
    insertOrder(db, "tree-explicit-v2-order", "registration-tree-v2-parent-double-child");
    expect(db.query("SELECT referral_tree_rule_version FROM orders WHERE id='tree-explicit-v2-order'").get())
      .toEqual({ referral_tree_rule_version: "registration-tree-v2-parent-double-child" });
    // A pre-rollout worker omitting the new version field receives the v1 safety
    // default and is rejected against a v2 order rather than mislabeling v1 math.
    expect(() => insertAllocation(db, "tree-explicit-v2-order", "tree-stale-writer-allocation"))
      .toThrow(/commission allocation tree weighting version must match its order snapshot/);
    insertAllocation(db, "tree-explicit-v2-order", "tree-explicit-v2-allocation", true);
    expect(db.query("SELECT referral_tree_rule_version FROM commission_allocations WHERE id='tree-explicit-v2-allocation'").get())
      .toEqual({ referral_tree_rule_version: "registration-tree-v2-parent-double-child" });

    expect(() => db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,
       project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,
       transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,
       transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,rule_version,
       referral_channel_rule_version,referral_tree_rule_version)
      VALUES ('tree-wrong-version-allocation','tree-explicit-v2-order','commission:tree-wrong-version','EGP',8000,200,
       'commission-rate-v2-250bp',100,80,20,40,40,'20000000000','10000000000','4000000000',
       '4000000000','2000000000','commission-tahawy-v1-50-20-20-10',
       'commission-split-v2-50-20-20-10','referral-channel-v2-full-share-to-sole-verified-path',
       'registration-tree-v1-child-double-parent')`).run()).toThrow(/commission allocation tree weighting version must match its order snapshot/);

    expect(() => db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,
       rule_version,ancestry_snapshot,attribution_evidence,referral_tree_rule_version)
      VALUES ('tree-wrong-version-reward','tree-explicit-v2-allocation','tree-explicit-v2-order','tree-child','tree-customer',
       0,10,'EGP','commission-split-v2-50-20-20-10','{}','{}','registration-tree-v1-child-double-parent')`).run())
      .toThrow(/registration tree reward weighting version must match its allocation/);
    expect(() => db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,
       rule_version,ancestry_snapshot,attribution_evidence)
      VALUES ('tree-stale-writer-reward','tree-explicit-v2-allocation','tree-explicit-v2-order','tree-child','tree-customer',
       0,10,'EGP','commission-split-v2-50-20-20-10','{}','{}')`).run())
      .toThrow(/registration tree reward weighting version must match its allocation/);
    db.query(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,
       rule_version,ancestry_snapshot,attribution_evidence,referral_tree_rule_version)
      VALUES ('tree-explicit-v2-reward','tree-explicit-v2-allocation','tree-explicit-v2-order','tree-child','tree-customer',
       0,10,'EGP','commission-split-v2-50-20-20-10','{}','{}','registration-tree-v2-parent-double-child')`).run();

    insertOrder(db, "tree-explicit-v2-settlement-order", "registration-tree-v2-parent-double-child");
    insertAllocation(db, "tree-explicit-v2-settlement-order", "tree-explicit-v2-settlement-allocation", true);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='tree-explicit-v2-settlement-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("tree-explicit-v2-settlement-reserve", "tree-explicit-v2-settlement-allocation", "referral", 80, "held_for_review");
    expect(() => db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status)
      VALUES ('tree-stale-writer-settlement','tree-explicit-v2-settlement-allocation','tree-explicit-v2-settlement-order',
        'tree-explicit-v2-settlement-reserve','tree-stale-settlement-key','EGP','{}','preparing')`).run())
      .toThrow(/referral settlement weighting version must match order and allocation snapshots/);
    db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,referral_tree_rule_version)
      VALUES ('tree-explicit-v2-settlement','tree-explicit-v2-settlement-allocation','tree-explicit-v2-settlement-order',
        'tree-explicit-v2-settlement-reserve','tree-explicit-v2-settlement-key','EGP','{}','preparing',
        'registration-tree-v2-parent-double-child')`).run();

    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
