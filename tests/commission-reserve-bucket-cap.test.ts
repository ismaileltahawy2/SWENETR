import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createDatabaseWithAllocation() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }

  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("reserve-test-merchant", "Reserve Test Merchant", "reserve-merchant@example.invalid", "hash", "salt", "merchant");
  db.query(
    "INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)",
  ).run("reserve-test-product", "reserve-test-merchant", "Reserve Fixture", 1000, 2);
  db.query(
    "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
  ).run("reserve-test-order", "reserve-test-product", "reserve-test-merchant", "Fixture Customer", "0000000000", "Test fixture", 1, 1000, 1000, "accepted", 1000, "EGP");
  db.query(
    "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run("reserve-test-allocation", "reserve-test-order", "reserve-test-idempotency", "EGP", 1000, 10, 5, 4, 1);

  return db;
}

function insertReserve(
  db: Database,
  id: string,
  bucket: "referral" | "association" | "rounding",
  amount: number,
  reason: "no_verified_referral" | "no_eligible_merchants" | "fractional_minor_unit_remainder" | "held_for_review",
) {
  db.query(
    "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
  ).run(id, "reserve-test-allocation", bucket, amount, reason);
}

test("referral and association reserves cannot exceed their allocated bucket shares", () => {
  const db = createDatabaseWithAllocation();
  try {
    insertReserve(db, "referral-reserve-1", "referral", 3, "no_verified_referral");
    expect(() => insertReserve(
      db, "referral-reserve-overflow", "referral", 2, "held_for_review",
    )).toThrow(/commission reserves exceed the allocation bucket share/);

    insertReserve(db, "association-reserve-1", "association", 1, "no_eligible_merchants");
    expect(() => insertReserve(
      db, "association-reserve-overflow", "association", 1, "held_for_review",
    )).toThrow(/commission reserves exceed the allocation bucket share/);

    expect(db.query(
      "SELECT bucket_key, SUM(amount_minor) AS amount FROM commission_reserves GROUP BY bucket_key ORDER BY bucket_key",
    ).all()).toEqual([
      { bucket_key: "association", amount: 1 },
      { bucket_key: "referral", amount: 3 },
    ]);
  } finally {
    db.close();
  }
});

test("positive rounding reserves fail closed because rounding has no allocated share", () => {
  const db = createDatabaseWithAllocation();
  try {
    expect(() => insertReserve(
      db, "rounding-reserve-positive", "rounding", 1, "fractional_minor_unit_remainder",
    )).toThrow(/rounding reserves require a dedicated allocated share/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserves WHERE bucket_key = 'rounding'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});
