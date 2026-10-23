import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    // 0001_init.sql is intentionally a comment-only historical placeholder.
    // SQLite rejects a script with no executable SQL, so skip comments/whitespace
    // while continuing to execute every migration that contains SQL statements.
    const executableSql = migration
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*--.*$/gm, "")
      .trim();
    if (!executableSql) {
      if (file !== "0001_init.sql") {
        throw new Error(`Migration ${file} contains no executable SQL`);
      }
      continue;
    }
    db.exec(migration);
  }

  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-1", "Test Merchant", "merchant@example.invalid", "test-hash", "test-salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-1", "Test Customer", "customer@example.invalid", "test-hash", "test-salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("product-1", "merchant-1", "Fixture Product", 1000, 5);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("order-1", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");

  return db;
}

test("SQLite migration guards reject fulfillment without a matching allocation", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});

test("SQLite fulfillment stays accepted when a competing allocation already exists", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-existing", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    // Mirror the handler's guarded ordering: create the expected allocation first,
    // then fulfill only if that exact new allocation exists for this order.
    const insert = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) SELECT ?,?,?,?,?,?,?,?,?,NULL,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)");
    insert.run("allocation-new", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");

    db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
      .run("order-1", "merchant-1", "allocation-new");

    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT id FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ id: "allocation-existing" });
  } finally {
    db.close();
  }
});

test("SQLite ledger invariant allows a matching allocation and fulfillment exactly once", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-1", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-2", "order-1", "commission:order-1:retry", "EGP", 1000, 10, 5, 4, 1)).toThrow();
    expect(() => db.query("DELETE FROM commission_allocations WHERE order_id='order-1'").run()).toThrow();
  } finally {
    db.close();
  }
});
