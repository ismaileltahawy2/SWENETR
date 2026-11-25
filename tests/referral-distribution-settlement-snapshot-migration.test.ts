import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

function createDatabase(maxMigration = Number.POSITIVE_INFINITY) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && Number(name.slice(0, 4)) <= maxMigration)
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  return db;
}

test("V2 settlement header must persist the same immutable distribution policy as its order and allocation", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("policy-merchant", "Policy Merchant", "policy-merchant@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
      .run("policy-product", "policy-merchant", "Policy Fixture", 40_000, 10);

    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
       commission_snapshot_required,commission_policy_version,commission_transaction_kind,
       commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
       commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,
       seller_commission_minor,buyer_payable_total_minor,seller_net_minor,referral_distribution_policy_version)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',1,
       'commission-policy-v4-ordinary-250bp-buyer-pays','ordinary_sale',
       'commission-rate-v2-250bp',250,'commission-payer-v1-buyer-full-fee',
       'buyer','commission-split-v2-50-20-20-10',1000,1000,0,41000,40000,
       'referral-distribution-v2-dual-vertical-independent-channels')`).run(
      "policy-order", "policy-product", "policy-merchant", "Buyer", "0000000000",
      "Fixture address", 1, 40_000, 40_000, 40_000, "EGP",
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

    // Seed a genuine pre-rollout V1 allocation before the current-channel
    // insert guard exists, then migrate it forward and verify the V1 snapshots
    // are backfilled without rewriting historical attribution.
    const legacyDb = createDatabase(156);
    try {
      legacyDb.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run("legacy-policy-merchant", "Legacy Policy Merchant", "legacy-policy-merchant@example.invalid", "hash", "salt", "merchant");
      legacyDb.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
        .run("legacy-policy-product", "legacy-policy-merchant", "Legacy Policy Fixture", 40_000, 10);
      legacyDb.query(`INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         commission_snapshot_required,commission_policy_version,commission_transaction_kind,
         commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
         commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,
         seller_commission_minor,buyer_payable_total_minor,seller_net_minor)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',1,
         'commission-policy-v4-ordinary-250bp-buyer-pays','ordinary_sale',
         'commission-rate-v2-250bp',250,'commission-payer-v1-buyer-full-fee',
         'buyer','commission-split-v2-50-20-20-10',1000,1000,0,41000,40000)`).run(
        "legacy-policy-order", "legacy-policy-product", "legacy-policy-merchant", "Legacy Buyer", "0000000001",
        "Legacy fixture address", 1, 40_000, 40_000, 40_000, "EGP",
      );
      legacyDb.query(`INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,
         rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        "legacy-policy-allocation", "legacy-policy-order", "commission:legacy-policy-order", "EGP", 40_000, 1_000,
        "commission-rate-v2-250bp", 500, 400, 100,
        "commission-split-v2-50-20-20-10", 200, 200, "referral-channel-v1-fixed-10-10",
      );

      const migrationDir = new URL("../migrations/", import.meta.url).pathname;
      const migrationFiles = readdirSync(migrationDir)
        .filter((name) => /^\d+_.*\.sql$/.test(name))
        .sort();
      for (const file of migrationFiles) {
        const version = Number(file.slice(0, 4));
        if (version <= 156 || version > 161) continue;
        const sql = readFileSync(join(migrationDir, file), "utf8");
        if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(legacyDb, file, sql);
      }

      legacyDb.query("UPDATE orders SET status='fulfilled' WHERE id='legacy-policy-order'").run();
      legacyDb.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
        .run("legacy-policy-reserve", "legacy-policy-allocation", "referral", 400, "held_for_review");
      legacyDb.query(`INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,
         status,committed_at,referral_tree_rule_version)
        VALUES (?,?,?,?,?,?,?,'preparing',NULL,?)`).run(
        "legacy-policy-settlement", "legacy-policy-allocation", "legacy-policy-order", "legacy-policy-reserve",
        "legacy-policy-settlement-key", "EGP", "legacy-fixture",
        "registration-tree-v1-child-double-parent",
      );

      for (const file of migrationFiles) {
        const version = Number(file.slice(0, 4));
        if (version <= 161) continue;
        const sql = readFileSync(join(migrationDir, file), "utf8");
        if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(legacyDb, file, sql);
      }

      expect(legacyDb.query("SELECT referral_distribution_policy_version FROM orders WHERE id='legacy-policy-order'").get())
        .toEqual({ referral_distribution_policy_version: "referral-distribution-v1-customer-tree-channel-fallback" });
      expect(legacyDb.query("SELECT referral_distribution_policy_version FROM commission_allocations WHERE id='legacy-policy-allocation'").get())
        .toEqual({ referral_distribution_policy_version: "referral-distribution-v1-customer-tree-channel-fallback" });
      expect(legacyDb.query("SELECT referral_distribution_policy_version FROM commission_referral_settlements WHERE id='legacy-policy-settlement'").get())
        .toEqual({ referral_distribution_policy_version: "referral-distribution-v1-customer-tree-channel-fallback" });
      expect(legacyDb.query("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      legacyDb.close();
    }

    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
