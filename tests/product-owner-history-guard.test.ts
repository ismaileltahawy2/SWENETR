import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migrationPaths = [
  "../migrations/0001_init.sql",
  "../migrations/0002_commerce_core.sql",
  "../migrations/0003_rate_limits.sql",
  "../migrations/0004_storefront_taxonomy_feedback.sql",
  "../migrations/0005_product_owner_history_guard.sql",
];

function createDatabase() {
  const db = new Database(":memory:");
  for (const path of migrationPaths) {
    const sql = readFileSync(new URL(path, import.meta.url), "utf8").trim();
    const executableSql = sql
      .replace(/--[^\\n]*/g, "")
      .replace(/\\/\\*[\\s\\S]*?\\*\\//g, "")
      .trim();
    if (executableSql.length === 0) continue;
    db.exec(sql);
  }
  db.exec(`
    INSERT INTO users (id, full_name, email, password_hash, password_salt, role)
    VALUES
      ('merchant-1', 'Merchant One', 'merchant@example.test', 'hash', 'salt', 'merchant'),
      ('merchant-2', 'Merchant Two', 'merchant2@example.test', 'hash', 'salt', 'merchant'),
      ('customer-1', 'Customer One', 'customer@example.test', 'hash', 'salt', 'customer');
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock, status)
    VALUES ('product-1', 'merchant-1', 'Test product', 10000, 'EGP', 5, 'active');
  `);
  return db;
}

test("product ownership can change before any order references the product", () => {
  const db = createDatabase();
  try {
    db.query("UPDATE products SET owner_id='merchant-2' WHERE id='product-1'").run();
    expect(db.query("SELECT owner_id FROM products WHERE id='product-1'").get()).toEqual({
      owner_id: "merchant-2",
    });
  } finally {
    db.close();
  }
});

test("product ownership cannot change after an order references it", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO orders (
        id, product_id, merchant_id, customer_name, customer_phone,
        delivery_address, quantity, unit_price_minor, total_minor, currency
      ) VALUES (
        'order-1', 'product-1', 'merchant-1', 'Customer One', '01000000000',
        'Test address', 1, 10000, 10000, 'EGP'
      )
    `).run();

    expect(() =>
      db.query("UPDATE products SET owner_id='merchant-2' WHERE id='product-1'").run(),
    ).toThrow("product owner cannot change after order history exists");
    expect(db.query("SELECT owner_id FROM products WHERE id='product-1'").get()).toEqual({
      owner_id: "merchant-1",
    });
    expect(db.query("SELECT merchant_id FROM orders WHERE id='order-1'").get()).toEqual({
      merchant_id: "merchant-1",
    });
  } finally {
    db.close();
  }
});

test("writing the same product owner again does not break existing order history", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO orders (
        id, product_id, merchant_id, customer_name, customer_phone,
        delivery_address, quantity, unit_price_minor, total_minor, currency
      ) VALUES (
        'order-1', 'product-1', 'merchant-1', 'Customer One', '01000000000',
        'Test address', 1, 10000, 10000, 'EGP'
      )
    `).run();

    expect(() =>
      db.query("UPDATE products SET owner_id='merchant-1' WHERE id='product-1'").run(),
    ).not.toThrow();
  } finally {
    db.close();
  }
});
