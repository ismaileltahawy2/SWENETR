import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";

const migrationDirectory = join(import.meta.dir, "../migrations");

function applyMigration(db: Database, name: string) {
  db.exec(readFileSync(join(migrationDirectory, name), "utf8"));
}

function insertUser(db: Database, id: string, role: "customer" | "merchant" | "supplier") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.invalid`, "test-hash", "test-salt", role);
}

test("0005 backfills merchants that existed before the Association membership trigger", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    applyMigration(db, "0001_init.sql");
    applyMigration(db, "0002_commerce_core.sql");
    applyMigration(db, "0003_rate_limits.sql");
    applyMigration(db, "0004_storefront_taxonomy_feedback.sql");

    insertUser(db, "legacy-merchant-a", "merchant");
    insertUser(db, "legacy-merchant-b", "merchant");
    insertUser(db, "legacy-customer", "customer");
    insertUser(db, "legacy-supplier", "supplier");

    expect(
      db.query("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='merchant_association_memberships'").get(),
    ).toEqual({ count: 0 });

    applyMigration(db, "0005_merchant_association_pool.sql");

    expect(
      db.query(
        "SELECT merchant_id,status,policy_version FROM merchant_association_memberships ORDER BY merchant_id",
      ).all(),
    ).toEqual([
      { merchant_id: "legacy-merchant-a", status: "active", policy_version: "association-v1" },
      { merchant_id: "legacy-merchant-b", status: "active", policy_version: "association-v1" },
    ]);

    insertUser(db, "new-merchant-after-migration", "merchant");
    insertUser(db, "new-customer-after-migration", "customer");

    expect(
      db.query(
        "SELECT merchant_id FROM merchant_association_memberships ORDER BY merchant_id",
      ).all(),
    ).toEqual([
      { merchant_id: "legacy-merchant-a" },
      { merchant_id: "legacy-merchant-b" },
      { merchant_id: "new-merchant-after-migration" },
    ]);
  } finally {
    db.close();
  }
});


test("0064 preserves legacy aggregate referral allocations without inventing v2 subcomponents", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    const migrationNames = readdirSync(migrationDirectory)
      .filter((name) => /^\\d+_.*\\.sql$/.test(name))
      .sort();

    for (const name of migrationNames) {
      if (name >= "0064_fixed_commission_components_and_referral_ledgers.sql") break;
      applyMigration(db, name);
    }

    insertUser(db, "legacy-allocation-merchant", "merchant");
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,?)",
    ).run("legacy-allocation-product", "legacy-allocation-merchant", "Legacy product", 10000, 5, "active");

    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status)
      VALUES
        ('legacy-allocation-order','legacy-allocation-product','legacy-allocation-merchant',
         'Legacy buyer','01000000000','Legacy address',1,10000,10000,10000,'EGP','accepted')
    `).run();

    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version)
      VALUES
        ('legacy-allocation','legacy-allocation-order','legacy-allocation-key','EGP',
         10000,100,50,40,10,'commission-split-v1-50-40-10')
    `).run();

    applyMigration(db, "0064_fixed_commission_components_and_referral_ledgers.sql");

    expect(db.query(`
      SELECT referral_share_minor,referral_tree_share_minor,
             transaction_referral_share_minor,commission_tahawy,
             project_share_tahawy,referral_tree_share_tahawy,
             transaction_referral_share_tahawy,association_share_tahawy,
             tahawy_rule_version,rule_version
      FROM commission_allocations WHERE id='legacy-allocation'
    `).get()).toEqual({
      referral_share_minor: 40,
      referral_tree_share_minor: 0,
      transaction_referral_share_minor: 0,
      commission_tahawy: null,
      project_share_tahawy: null,
      referral_tree_share_tahawy: null,
      transaction_referral_share_tahawy: null,
      association_share_tahawy: null,
      tahawy_rule_version: null,
      rule_version: "commission-split-v1-50-40-10",
    });
  } finally {
    db.close();
  }
});
