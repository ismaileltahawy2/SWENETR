import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("all product identities reject SQLite REPLACE while authorized updates remain available", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY,title TEXT NOT NULL,price_minor INTEGER NOT NULL
      );
    `);
    const migration = readFileSync(
      new URL("../migrations/0383_block_replace_on_all_product_records.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0383_block_replace_on_all_product_records.sql",migration);

    db.query("INSERT INTO products VALUES ('product-a','Original',1000)").run();
    expect(() => db.query(
      "INSERT OR REPLACE INTO products VALUES ('product-a','Replaced',2000)",
    ).run()).toThrow(/cannot be replaced/);
    db.query("UPDATE products SET price_minor=1200 WHERE id='product-a'").run();
    expect(db.query("SELECT id,title,price_minor FROM products").get())
      .toEqual({id:"product-a",title:"Original",price_minor:1200});
  } finally {
    db.close();
  }
});
