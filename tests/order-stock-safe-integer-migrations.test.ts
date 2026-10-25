import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }

  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("stock-bound-merchant", "Stock Bound Merchant", "stock-bound@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("stock-bound-product", "stock-bound-merchant", "Stock Bound Fixture", 100, 1);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("stock-bound-order", "stock-bound-product", "stock-bound-merchant", "Fixture Customer", "0000000000", "Test fixture", 1, 100, 100, "accepted");
  return db;
}

test("real commerce migrations reject stock overflow and preserve the prior stock value", () => {
  const db = createMigratedDatabase();
  try {
    const maxSafeInteger = Number.MAX_SAFE_INTEGER;
    db.query("UPDATE products SET stock=? WHERE id='stock-bound-product'").run(maxSafeInteger);
    expect(db.query("SELECT stock FROM products WHERE id='stock-bound-product'").get())
      .toEqual({ stock: maxSafeInteger });

    expect(() => db.query("UPDATE products SET stock=stock+1 WHERE id='stock-bound-product'").run())
      .toThrow(/product stock must be an exact safe integer/);
    expect(db.query("SELECT stock FROM products WHERE id='stock-bound-product'").get())
      .toEqual({ stock: maxSafeInteger });
  } finally {
    db.close();
  }
});

test("real commerce migrations reject unsafe order quantities and retain the accepted snapshot", () => {
  const db = createMigratedDatabase();
  try {
    const maxSafeInteger = Number.MAX_SAFE_INTEGER;
    expect(() => db.query("UPDATE orders SET quantity=? WHERE id='stock-bound-order'").run(maxSafeInteger + 1))
      .toThrow(/order quantity must be an exact safe integer/);
    expect(db.query("SELECT quantity,unit_price_minor,total_minor,status FROM orders WHERE id='stock-bound-order'").get())
      .toEqual({ quantity: 1, unit_price_minor: 100, total_minor: 100, status: "accepted" });
  } finally {
    db.close();
  }
});
