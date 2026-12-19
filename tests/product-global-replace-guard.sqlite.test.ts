import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("all product identities reject SQLite REPLACE while authorized updates remain available", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,canonical_product_id TEXT,
        title TEXT NOT NULL,price_minor INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'active',
        deleted_at TEXT
      );
      CREATE TABLE merchant_product_stockout_episodes (
        merchant_id TEXT NOT NULL,canonical_product_id TEXT NOT NULL,status TEXT NOT NULL
      );
      CREATE TABLE stockout_referral_routes (
        original_product_id TEXT NOT NULL,original_merchant_id TEXT NOT NULL,
        canonical_product_id TEXT,attempt_no INTEGER NOT NULL,route_status TEXT NOT NULL
      );
    `);
    const migration = readFileSync(
      new URL("../migrations/0383_block_replace_on_all_product_records.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0383_block_replace_on_all_product_records.sql",migration);

    db.query("INSERT INTO products (id,owner_id,canonical_product_id,title,price_minor,status,deleted_at) VALUES ('product-a','merchant-a','canonical-a','Original',1000,'active',NULL)").run();
    expect(() => db.query(
      "INSERT OR REPLACE INTO products (id,owner_id,canonical_product_id,title,price_minor,status,deleted_at) VALUES ('product-a','merchant-a','canonical-a','Replaced',2000,'active',NULL)",
    ).run()).toThrow(/cannot be replaced/);
    db.query("UPDATE products SET price_minor=1200 WHERE id='product-a'").run();
    expect(db.query("SELECT id,title,price_minor FROM products").get())
      .toEqual({id:"product-a",title:"Original",price_minor:1200});
  } finally {
    db.close();
  }
});
