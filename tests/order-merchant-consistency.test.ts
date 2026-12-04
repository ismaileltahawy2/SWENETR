import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";

function makeDb() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(dir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const migration = readFileSync(join(dir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) applyTestMigration(db, file, migration);
  }
  const currencyDefinitionId = seedApprovedEgpCurrencyFixture(db);
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("seller-a", "Seller A", "seller-a@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("seller-b", "Seller B", "seller-b@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-a", "Customer A", "customer-a@example.invalid", "hash", "salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'EGP',2,?)")
    .run("product-a", "seller-a", "Product A", 1000, 3, currencyDefinitionId);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status) VALUES (?,?,?,?,?,?,?,?,?,'EGP',2,?,'accepted')")
    .run("order-a", "product-a", "seller-a", "Customer A", "0000000000", "Test address", 1, 1000, 1000, currencyDefinitionId);
  return db;
}

test("database rejects assigning a product order to another merchant", () => {
  const db = makeDb();
  try {
    expect(() => db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status) VALUES (?,?,?,?,?,?,?,?,?,'EGP',2,?,'pending')")
      .run("wrong-order", "product-a", "seller-b", "Customer A", "0000000000", "Test address", 1, 1000, 1000, currencyDefinitionId)).toThrow();
    expect(() => db.query("UPDATE orders SET merchant_id=? WHERE id=?").run("seller-b", "order-a")).toThrow();
    expect(() => db.query("UPDATE orders SET product_id=? WHERE id=?").run("missing-product", "order-a")).toThrow();
    expect(db.query("SELECT product_id,merchant_id FROM orders WHERE id='order-a'").get())
      .toEqual({ product_id: "product-a", merchant_id: "seller-a" });
  } finally {
    db.close();
  }
});
