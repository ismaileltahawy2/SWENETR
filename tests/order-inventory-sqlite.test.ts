import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY,
      stock INTEGER NOT NULL CHECK (stock >= 0),
      status TEXT NOT NULL DEFAULT 'active',
      deleted_at TEXT,
      price_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      owner_id TEXT NOT NULL
    );
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      status TEXT NOT NULL,
      referral_code TEXT,
      commission_status TEXT NOT NULL
    );
    CREATE TABLE order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      note TEXT NOT NULL,
      actor_user_id TEXT
    );
    INSERT INTO products (id, stock, price_minor, currency, owner_id)
      VALUES ('p1', 1, 10000, 'EGP', 'merchant-1');
  `);
});

afterEach(() => db.close());

function claimStockAndCreateOrder(orderId: string) {
  db.exec("BEGIN");
  try {
    db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND price_minor=? AND currency=? AND owner_id=?")
      .run(1, "p1", 1, 10000, "EGP", "merchant-1");
    db.query("INSERT INTO orders (id,product_id,merchant_id,quantity,status,referral_code,commission_status) SELECT ?,?,?,?,?,?,? WHERE changes()=1")
      .run(orderId, "p1", "merchant-1", 1, "pending", null, "not_applicable");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function cancelOrder(orderId: string) {
  db.exec("BEGIN");
  try {
    db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL AND commission_status IN ('pending','eligible') THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .run(orderId, "merchant-1");
    db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
      .run(orderId, orderId);
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
      .run(crypto.randomUUID(), orderId, "cancelled", "cancelled", "merchant-1");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

test("only one order can claim the last unit of stock", () => {
  claimStockAndCreateOrder("order-1");
  claimStockAndCreateOrder("order-2");

  expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 0 });
  expect(db.query("SELECT id FROM orders ORDER BY id").all()).toEqual([{ id: "order-1" }]);
});

test("repeated cancellation restores stock and records an event only once", () => {
  claimStockAndCreateOrder("order-1");
  cancelOrder("order-1");
  cancelOrder("order-1");

  expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 1 });
  expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled" });
  expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1'").get()).toEqual({ count: 1 });
});

test("a changed product price prevents stale checkout from reserving stock or creating an order", () => {
  db.query("UPDATE products SET price_minor=11000 WHERE id='p1'").run();

  claimStockAndCreateOrder("stale-price-order");

  expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 1 });
  expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 0 });
});

test("a changed product owner prevents stale checkout from creating an order", () => {
  db.query("UPDATE products SET owner_id='merchant-2' WHERE id='p1'").run();

  claimStockAndCreateOrder("stale-owner-order");

  expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 1 });
  expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 0 });
});

test("an inactive product cannot be ordered from a stale listing", () => {
  db.query("UPDATE products SET status='inactive' WHERE id='p1'").run();

  claimStockAndCreateOrder("inactive-product-order");

  expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 1 });
  expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 0 });
});

test("a soft-deleted product cannot be ordered from a stale listing", () => {
  db.query("UPDATE products SET deleted_at='2026-10-23T19:00:00Z' WHERE id='p1'").run();

  claimStockAndCreateOrder("deleted-product-order");

  expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 1 });
  expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 0 });
});

test("a stale checkout cannot reserve more units than the remaining stock", () => {
  db.query("UPDATE products SET stock=0 WHERE id='p1'").run();

  claimStockAndCreateOrder("out-of-stock-order");

  expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 0 });
  expect(db.query("SELECT COUNT(*) AS count FROM orders").get()).toEqual({ count: 0 });
});
