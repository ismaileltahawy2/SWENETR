import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  seedApprovedEgpCurrencyFixture(db);
  return db;
}

test("pre-v2 referral allocations preserve the immutable V1 distribution default", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort();
  try {
    for (const file of files) {
      if (file === "0157_new_allocations_require_current_referral_channel_rule.sql") break;
      const sql = readFileSync(join(migrationDir, file), "utf8");
      if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
    }

    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("legacy-policy-merchant", "Legacy Policy Merchant", "legacy-policy-merchant@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,currency) VALUES (?,?,?,?,?,'active','EGP')")
      .run("legacy-policy-product", "legacy-policy-merchant", "Legacy Policy Fixture", 40_000, 10);
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,status)
      VALUES (?,?,?,?,?,?,?,?,?,'accepted')`).run(
      "legacy-policy-order", "legacy-policy-product", "legacy-policy-merchant", "Legacy Buyer",
      "0000000001", "Legacy fixture address", 1, 40_000, 40_000,
    );
    db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       referral_channel_rule_version)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "legacy-policy-allocation", "legacy-policy-order", "commission:legacy-policy-order", "EGP", 40_000, 1_000,
      "commission-rate-v2-250bp", 500, 400, 100, 200, 200,
      "commission-split-v2-50-20-20-10", "referral-channel-v1-fixed-10-10",
    );
    // Keep this historical pre-V2 fixture accepted: the current fulfillment
    // boundary deliberately rejects legacy orders without a complete buyer-paid
    // commission snapshot. This migration test is about preserving V1 policy
    // defaults, not granting a legacy order a new fulfillment capability.

    let applyRest = false;
    for (const file of files) {
      if (!applyRest) {
        if (file === "0156_commission_referral_channel_rule_version_immutable.sql") applyRest = true;
        continue;
      }
      const sql = readFileSync(join(migrationDir, file), "utf8");
      if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
    }
    seedApprovedEgpCurrencyFixture(db);

    expect(db.query("SELECT referral_distribution_policy_version FROM orders WHERE id='legacy-policy-order'").get())
      .toEqual({ referral_distribution_policy_version: "referral-distribution-v1-customer-tree-channel-fallback" });
    expect(db.query("SELECT referral_distribution_policy_version FROM commission_allocations WHERE id='legacy-policy-allocation'").get())
      .toEqual({ referral_distribution_policy_version: "referral-distribution-v1-customer-tree-channel-fallback" });

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("legacy-policy-reserve", "legacy-policy-allocation", "referral", 400, "held_for_review");
    expect(() => db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,
       status,committed_at,referral_tree_rule_version,referral_distribution_policy_version)
      VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)`).run(
      "legacy-policy-settlement", "legacy-policy-allocation", "legacy-policy-order", "legacy-policy-reserve",
      "legacy-policy-settlement-key", "EGP", "legacy-fixture",
      "registration-tree-v1-child-double-parent",
      "referral-distribution-v1-customer-tree-channel-fallback",
    )).toThrow(/referral settlement requires a fulfilled v2 allocation and its full held reserve/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE id='legacy-policy-settlement'").get())
      .toEqual({ count: 0 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("V2 settlement header must persist the same immutable distribution policy as its order and allocation", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("policy-merchant", "Policy Merchant", "policy-merchant@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("policy-customer", "Policy Customer", "policy-customer@example.invalid", "hash", "salt", "customer");
    const currency = db.query(`
      SELECT d.id,d.minor_unit_precision
      FROM currency_definition_registry_current c
      JOIN currency_definition_versions d ON d.id=c.definition_version_id
      WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved'
    `).get() as { id: string; minor_unit_precision: number };
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'active','EGP',?,?)")
      .run("policy-product", "policy-merchant", "Policy Fixture", 40_000, 10, currency.minor_unit_precision, currency.id);

    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status,customer_user_id,
       commission_snapshot_required,commission_policy_version,commission_transaction_kind,
       commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
       commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,
       seller_commission_minor,buyer_payable_total_minor,seller_net_minor,referral_distribution_policy_version)
      VALUES (?,?,?,?,?,?,?,?,?,?,?, ?,?,'accepted','policy-customer',1,
       'commission-policy-v4-ordinary-250bp-buyer-pays','ordinary_sale',
       'commission-rate-v2-250bp',250,'commission-payer-v1-buyer-full-fee',
       'buyer','commission-split-v2-50-20-20-10',1000,1000,0,41000,40000,
       'referral-distribution-v2-dual-vertical-independent-channels')`).run(
      "policy-order", "policy-product", "policy-merchant", "Buyer", "0000000000",
      "Fixture address", 1, 40_000, 40_000, 40_000, "EGP", currency.minor_unit_precision, currency.id,
    );

    expect(() => db.query("UPDATE orders SET referral_distribution_policy_version='referral-distribution-v1-customer-tree-channel-fallback' WHERE id='policy-order'").run())
      .toThrow(/order referral distribution policy snapshot is immutable/);

    const allocationInsert = db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       referral_tree_rule_version,referral_channel_rule_version,referral_distribution_policy_version)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    expect(() => allocationInsert.run(
      "policy-allocation-wrong-v1", "policy-order", "commission:policy-order:wrong", "EGP", 40_000, 1_000,
      "commission-rate-v2-250bp", 500, 400, 100, 200, 200,
      "commission-split-v2-50-20-20-10", "registration-tree-v1-child-double-parent",
      "referral-channel-v2-full-share-to-sole-verified-path",
      "referral-distribution-v1-customer-tree-channel-fallback",
    )).toThrow(/allocation referral distribution policy must match its order snapshot/);

    allocationInsert.run(
      "policy-allocation", "policy-order", "commission:policy-order", "EGP", 40_000, 1_000,
      "commission-rate-v2-250bp", 500, 400, 100, 200, 200,
      "commission-split-v2-50-20-20-10", "registration-tree-v1-child-double-parent",
      "referral-channel-v2-full-share-to-sole-verified-path",
      "referral-distribution-v2-dual-vertical-independent-channels",
    );
    db.query("UPDATE orders SET status='fulfilled' WHERE id='policy-order'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("policy-reserve", "policy-allocation", "referral", 400, "held_for_review");

    const insert = db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version)
      VALUES (?,?,?,?,?,?,?,'preparing',NULL,?)`);
    expect(() => insert.run(
      "policy-settlement-defaulted", "policy-allocation", "policy-order", "policy-reserve",
      "policy-settlement-defaulted-key", "EGP", "fixture", "registration-tree-v1-child-double-parent",
    )).toThrow(/settlement referral distribution policy must match/);

    db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,
       status,committed_at,referral_tree_rule_version,referral_distribution_policy_version)
      VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)`).run(
      "policy-settlement-v2", "policy-allocation", "policy-order", "policy-reserve",
      "policy-settlement-v2-key", "EGP", "fixture",
      "registration-tree-v1-child-double-parent",
      "referral-distribution-v2-dual-vertical-independent-channels",
    );

    expect(db.query("SELECT referral_distribution_policy_version FROM commission_referral_settlements WHERE id='policy-settlement-v2'").get())
      .toEqual({ referral_distribution_policy_version: "referral-distribution-v2-dual-vertical-independent-channels" });
    expect(() => db.query("UPDATE commission_referral_settlements SET referral_distribution_policy_version='referral-distribution-v1-customer-tree-channel-fallback' WHERE id='policy-settlement-v2'").run())
      .toThrow(/settlement referral distribution policy snapshot is immutable/);

    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
