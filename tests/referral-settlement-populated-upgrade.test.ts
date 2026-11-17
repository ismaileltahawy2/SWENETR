import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function applyMigrations(db: Database, through: number, after = 0) {
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name)
      && Number(name.slice(0, 4)) > after
      && Number(name.slice(0, 4)) <= through)
    .sort();

  for (const file of files) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) {
      db.transaction(() => db.exec(sql))();
    }
  }
}

function seedPre0121Database(db: Database) {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("upgrade-merchant", "Upgrade Merchant", "upgrade-merchant@example.invalid", "hash", "salt", "merchant");

  db.query(
    "INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')",
  ).run("upgrade-product", "upgrade-merchant", "Upgrade Fixture", 100_000, 5);

  db.query(
    `INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status)
     VALUES ('upgrade-order','upgrade-product','upgrade-merchant','Customer',
       '01000000000','Disposable migration fixture',1,100000,100000,100000,'EGP','accepted')`,
  ).run();

  db.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version)
     VALUES ('upgrade-allocation','upgrade-order','commission:upgrade-order',
       'EGP',100000,1000,500,400,100,0,0,'commission-split-v1-50-40-10')`,
  ).run();

  db.query("UPDATE orders SET status='fulfilled' WHERE id='upgrade-order'").run();

  // A pre-existing reserve and Budget Surplus row intentionally coexist below
  // the aggregate referral cap before migrations 0121–0123 are applied.
  db.query(
    "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
  ).run("upgrade-referral-reserve", "upgrade-allocation", "referral", 394, "held_for_review");

  db.query(
    `INSERT INTO budget_surplus_entries
      (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
     VALUES ('upgrade-existing-surplus','upgrade-allocation','referral',5,'EGP',
       'no_referral_attribution','upgrade-existing-surplus-key')`,
  ).run();
}

test("0121–0123 preserve populated referral reserve/surplus facts and allow only the remaining reason-scoped amount", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");

  try {
    applyMigrations(db, 120);
    seedPre0121Database(db);

    const beforeReserve = db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='upgrade-referral-reserve'",
    ).get();
    const beforeSurplus = db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key FROM budget_surplus_entries WHERE id='upgrade-existing-surplus'",
    ).get();

    applyMigrations(db, 123, 120);

    expect(db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='upgrade-referral-reserve'",
    ).get()).toEqual(beforeReserve);
    expect(db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key FROM budget_surplus_entries WHERE id='upgrade-existing-surplus'",
    ).get()).toEqual(beforeSurplus);

    // Migration 0121 changes the old one-row-per-bucket uniqueness to the
    // approved allocation/bucket/reason key. The final remaining minor unit
    // can therefore use its distinct, truthful remainder reason.
    db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('upgrade-remainder-surplus','upgrade-allocation','referral',1,'EGP',
         'referral_minor_unit_remainder','upgrade-remainder-surplus-key')`,
    ).run();

    expect(db.query(
      `SELECT reason,amount_minor FROM budget_surplus_entries
       WHERE allocation_id='upgrade-allocation' AND bucket_key='referral'
       ORDER BY reason`,
    ).all()).toEqual([
      { reason: "no_referral_attribution", amount_minor: 5 },
      { reason: "referral_minor_unit_remainder", amount_minor: 1 },
    ]);

    expect(db.query(
      `SELECT gross_minor,consumed_minor,pending_minor
       FROM commission_referral_reserve_balances
       WHERE reserve_id='upgrade-referral-reserve'`,
    ).get()).toEqual({ gross_minor: 394, consumed_minor: 0, pending_minor: 0 });

    expect(db.query(
      `SELECT
         (SELECT SUM(amount_minor) FROM commission_reserves
          WHERE allocation_id='upgrade-allocation' AND bucket_key='referral')
         + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards
            WHERE allocation_id='upgrade-allocation'),0)
         + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards
            WHERE allocation_id='upgrade-allocation'),0)
         + (SELECT SUM(amount_minor) FROM budget_surplus_entries
            WHERE allocation_id='upgrade-allocation' AND bucket_key='referral') AS accounted_minor`,
    ).get()).toEqual({ accounted_minor: 1000 });

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id='upgrade-allocation'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id='upgrade-allocation'",
    ).get()).toEqual({ count: 0 });

    // The old uniqueness contract must still reject a second row for the
    // same reason, and the aggregate cap must reject any amount beyond 400.
    expect(() => db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('upgrade-duplicate-reason','upgrade-allocation','referral',1,'EGP',
         'no_referral_attribution','upgrade-duplicate-reason-key')`,
    ).run()).toThrow();

    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status)
       VALUES ('upgrade-over-cap-order','upgrade-product','upgrade-merchant','Customer',
         '01000000000','Disposable migration fixture',1,100000,100000,100000,'EGP','accepted')`,
    ).run();
    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,rule_version)
       VALUES ('upgrade-over-cap-allocation','upgrade-over-cap-order','commission:upgrade-over-cap-order',
         'EGP',100000,2500,1250,1000,250,500,500,'commission-split-v2-50-20-20-10')`,
    ).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='upgrade-over-cap-order'").run();
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run("upgrade-over-cap-reserve", "upgrade-over-cap-allocation", "referral", 1000, "held_for_review");

    expect(() => db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('upgrade-over-cap','upgrade-over-cap-allocation','referral',1,'EGP',
         'no_referral_attribution','upgrade-over-cap-key')`,
    ).run()).toThrow(/exceeds unallocated referral share/);

    expect(db.query(
      "SELECT amount_minor,status FROM commission_reserves WHERE id='upgrade-referral-reserve'",
    ).get()).toEqual({ amount_minor: 394, status: "reserved" });
    expect(db.query(
      "SELECT amount_minor,status FROM commission_reserves WHERE id='upgrade-over-cap-reserve'",
    ).get()).toEqual({ amount_minor: 1000, status: "reserved" });
  } finally {
    db.close();
  }
});
