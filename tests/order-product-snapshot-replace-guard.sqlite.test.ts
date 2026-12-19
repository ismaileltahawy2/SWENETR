import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("SQLite REPLACE cannot erase order snapshots or products referenced by order history", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY,title TEXT NOT NULL,price_minor INTEGER NOT NULL
      );
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),
        idempotency_key TEXT UNIQUE,status TEXT NOT NULL
      );
    `);
    const migration = readFileSync(
      new URL("../migrations/0379_block_replace_on_order_and_product_snapshots.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0379_block_replace_on_order_and_product_snapshots.sql",migration);

    db.query("INSERT INTO products VALUES ('product-a','Original',1000)").run();
    db.query("INSERT INTO orders VALUES ('order-a','product-a','order-key-a','pending')").run();

    expect(() => db.query(
      "INSERT OR REPLACE INTO orders VALUES ('order-a','product-a','order-key-b','pending')",
    ).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(
      "INSERT OR REPLACE INTO orders VALUES ('order-b','product-a','order-key-a','pending')",
    ).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(
      "INSERT OR REPLACE INTO products VALUES ('product-a','Replaced',2000)",
    ).run()).toThrow(/cannot be replaced/);
    expect(() => db.query("DELETE FROM orders WHERE id='order-a'").run())
      .toThrow(/cancel instead of deleting/);
    expect(() => db.query("DELETE FROM products WHERE id='product-a'").run())
      .toThrow(/order history cannot be deleted/);

    // Ordinary workflow/status and product-price updates remain distinct from REPLACE.
    db.query("UPDATE orders SET status='accepted' WHERE id='order-a'").run();
    db.query("UPDATE products SET price_minor=1200 WHERE id='product-a'").run();
    expect(db.query("SELECT id,product_id,idempotency_key,status FROM orders").get())
      .toEqual({id:"order-a",product_id:"product-a",idempotency_key:"order-key-a",status:"accepted"});
    expect(db.query("SELECT id,title,price_minor FROM products").get())
      .toEqual({id:"product-a",title:"Original",price_minor:1200});
  } finally {
    db.close();
  }
});
