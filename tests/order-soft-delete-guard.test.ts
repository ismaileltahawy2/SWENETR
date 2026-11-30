import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("orders reject soft-deleted products both at lookup and stock-decrement time", () => {
  expect(api).toContain('FROM products WHERE id=? AND deleted_at IS NULL');
  expect(api).toContain('product.status !== "active"');
  expect(api).toContain("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND price_minor=? AND currency=? AND owner_id=?");
  expect(api).toContain('!product.owner_id');
});

test("conditional stock decrement refuses deleted, paused, and understocked products", () => {
  const db = new Database(":memory:");
  try {
    db.run("CREATE TABLE products (id TEXT PRIMARY KEY, status TEXT NOT NULL, deleted_at TEXT, stock INTEGER NOT NULL, price_minor INTEGER NOT NULL, currency TEXT NOT NULL, owner_id TEXT)");
    db.run("INSERT INTO products VALUES ('active','active',NULL,5,100,'EGP','merchant-1'),('deleted','paused','2026-10-23 10:00:00',5,100,'EGP','merchant-1'),('active-but-deleted','active','2026-10-23 10:00:00',5,100,'EGP','merchant-1'),('paused','paused',NULL,5,100,'EGP','merchant-1'),('low-stock','active',NULL,1,100,'EGP','merchant-1'),('price-changed','active',NULL,5,200,'EGP','merchant-1'),('owner-changed','active',NULL,5,100,'EGP','merchant-2')");

    const decrement = db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND price_minor=? AND currency=? AND owner_id=?");
    expect(decrement.run(2, "active", 2, 100, "EGP", "merchant-1").changes).toBe(1);
    expect(decrement.run(2, "deleted", 2, 100, "EGP", "merchant-1").changes).toBe(0);
    expect(decrement.run(2, "active-but-deleted", 2, 100, "EGP", "merchant-1").changes).toBe(0);
    expect(decrement.run(2, "paused", 2, 100, "EGP", "merchant-1").changes).toBe(0);
    expect(decrement.run(2, "low-stock", 2, 100, "EGP", "merchant-1").changes).toBe(0);
    expect(db.query("SELECT stock FROM products WHERE id='active'").get()).toEqual({ stock: 3 });
    expect(db.query("SELECT stock FROM products WHERE id='deleted'").get()).toEqual({ stock: 5 });
    expect(db.query("SELECT stock FROM products WHERE id='active-but-deleted'").get()).toEqual({ stock: 5 });
    expect(decrement.run(2, "price-changed", 2, 100, "EGP", "merchant-1").changes).toBe(0);
    expect(decrement.run(2, "owner-changed", 2, 100, "EGP", "merchant-1").changes).toBe(0);
  } finally {
    db.close();
  }
});

test("two competing requests cannot both consume the final unit", () => {
  const db = new Database(":memory:");
  try {
    db.run("CREATE TABLE products (id TEXT PRIMARY KEY, status TEXT NOT NULL, deleted_at TEXT, stock INTEGER NOT NULL, price_minor INTEGER NOT NULL, currency TEXT NOT NULL, owner_id TEXT)");
    db.run("INSERT INTO products VALUES ('last-unit','active',NULL,1,100,'EGP','merchant-1')");
    const decrement = db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND price_minor=? AND currency=? AND owner_id=?");
    const first = decrement.run(1, "last-unit", 1, 100, "EGP", "merchant-1");
    const second = decrement.run(1, "last-unit", 1, 100, "EGP", "merchant-1");
    expect(first.changes).toBe(1);
    expect(second.changes).toBe(0);
    expect(db.query("SELECT stock FROM products WHERE id='last-unit'").get()).toEqual({ stock: 0 });
  } finally {
    db.close();
  }
});
