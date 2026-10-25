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
    const sql = readFileSync(join(migrationDir, file), "utf8").trim();
    // Ignore empty or comment-only migration files; SQLite rejects empty queries.
    const executableSql = sql
      .replace(/--[^\\n]*/g, "")
      .replace(/\\/\\*[\\s\\S]*?\\*\\//g, "")
      .trim();
    if (executableSql.length === 0) continue;
    db.exec(sql);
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

test("seed cleanup preserves order history even when no commission allocation exists", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("seed-product-phone", "merchant-1", "Legacy seed product", 1000, 2);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("legacy-seed-order", "seed-product-phone", "merchant-1", "Test Customer", "0000000000", "Audit fixture", 1, 1000, 1000, "pending");

    const cleanup = readFileSync(new URL("../migrations/0007_remove_manual_design_seed_products.sql", import.meta.url), "utf8");
    db.exec(cleanup);

    expect(db.query("SELECT id FROM orders WHERE id='legacy-seed-order'").get()).toEqual({ id: "legacy-seed-order" });
    expect(db.query("SELECT id FROM products WHERE id='seed-product-phone'").get()).toEqual({ id: "seed-product-phone" });
  } finally {
    db.close();
  }
});

test("seed cleanup deletes only named unreferenced design products", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("seed-product-home", "merchant-1", "Unused legacy design product", 1000, 1);
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("ordinary-product", "merchant-1", "Ordinary merchant product", 1000, 1);

    const cleanup = readFileSync(new URL("../migrations/0007_remove_manual_design_seed_products.sql", import.meta.url), "utf8");
    db.exec(cleanup);

    expect(db.query("SELECT id FROM products WHERE id='seed-product-home'").get()).toBeNull();
    expect(db.query("SELECT id FROM products WHERE id='ordinary-product'").get()).toEqual({ id: "ordinary-product" });
  } finally {
    db.close();
  }
});
