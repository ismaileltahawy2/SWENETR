import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migrations = [
  "../migrations/0001_init.sql",
  "../migrations/0002_commerce_core.sql",
  "../migrations/0003_rate_limits.sql",
  "../migrations/0004_storefront_taxonomy_feedback.sql",
];

function createDatabase() {
  const db = new Database(":memory:");
  for (const path of migrations) db.exec(readFileSync(new URL(path, import.meta.url), "utf8"));
  db.exec(`
    INSERT INTO users (id, full_name, email, password_hash, password_salt, role)
    VALUES
      ('merchant-1', 'Merchant One', 'merchant@example.test', 'hash', 'salt', 'merchant'),
      ('merchant-2', 'Merchant Two', 'merchant2@example.test', 'hash', 'salt', 'merchant');
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock, status)
    VALUES ('product-1', 'merchant-1', 'Test product', 10000, 'EGP', 3, 'active');
    INSERT INTO orders (
      id, product_id, merchant_id, customer_name, customer_phone,
      delivery_address, quantity, unit_price_minor, total_minor, currency, status
    ) VALUES (
      'order-1', 'product-1', 'merchant-1', 'Customer One', '01000000000',
      'Test address', 2, 10000, 20000, 'EGP', 'pending'
    );
    UPDATE products SET stock=stock-2 WHERE id='product-1';
  `);
  return db;
}

function cancelOrder(db: Database, orderId: string, merchantId: string) {
  return db.transaction(() => {
    const changed = db.query(
      "UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')",
    ).run(orderId, merchantId).changes;
    if (changed === 1) {
      db.query(
        "UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled')",
      ).run(orderId, orderId);
      db.query(
        "INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,'cancelled','cancelled and stock restored',?)",
      ).run(crypto.randomUUID(), orderId, merchantId);
    }
    return changed;
  })();
}

test("cancelling an order restores its stock exactly once", () => {
  const db = createDatabase();
  try {
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 1 });
    expect(cancelOrder(db, "order-1", "merchant-1")).toBe(1);
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 3 });
    expect(cancelOrder(db, "order-1", "merchant-1")).toBe(0);
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 3 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("a different merchant cannot cancel another merchant's order", () => {
  const db = createDatabase();
  try {
    expect(cancelOrder(db, "order-1", "merchant-2")).toBe(0);
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "pending" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 1 });
  } finally {
    db.close();
  }
});

test("production cancellation handler keeps cancellation, stock restoration and event recording conditional", () => {
  const source = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
  const handler = source.slice(source.indexOf("export const updateOrderStatus"), source.indexOf("export const submitPublicMessage"));
  expect(handler).toContain("status IN ('pending','accepted')");
  expect(handler).toContain("AND changes()=1");
  expect(handler).toContain("WHERE changes()=1");
  expect(handler).toContain("db.batch([");
});
