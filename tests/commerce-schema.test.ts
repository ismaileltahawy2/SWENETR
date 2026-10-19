import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migrations = [
  "0002_commerce_core.sql",
  "0003_rate_limits.sql",
  "0004_storefront_taxonomy_feedback.sql",
  "0005_commerce_integrity.sql",
].map((name) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"));

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  for (const migration of migrations) db.exec(migration);
  return db;
}

test("commerce migration creates every table used by server functions", () => {
  const db = createDatabase();
  try {
    const rows = db
      .query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all() as Array<{ name: string }>;
    const tables = new Set(rows.map((row) => row.name));
    for (const name of [
      "users",
      "sessions",
      "rate_limits",
      "products",
      "orders",
      "order_events",
      "public_messages",
    ]) {
      expect(tables.has(name)).toBe(true);
    }
  } finally {
    db.close();
  }
});

test("account roles and unique email are enforced", () => {
  const db = createDatabase();
  try {
    const insertUser = db.query(
      "INSERT INTO users (id, full_name, email, password_hash, password_salt, role) VALUES (?, ?, ?, ?, ?, ?)",
    );
    insertUser.run("u1", "Merchant One", "merchant@example.com", "hash", "salt", "merchant");
    expect(() =>
      insertUser.run("u2", "Merchant Duplicate", "merchant@example.com", "hash", "salt", "merchant"),
    ).toThrow();
    expect(() =>
      insertUser.run("u3", "Invalid Role", "invalid@example.com", "hash", "salt", "admin"),
    ).toThrow();
  } finally {
    db.close();
  }
});

test("product stock and order quantity constraints reject invalid values", () => {
  const db = createDatabase();
  try {
    db.query(
      "INSERT INTO users (id, full_name, email, password_hash, password_salt, role) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("merchant1", "Merchant", "merchant@example.com", "hash", "salt", "merchant");
    const insertProduct = db.query(
      "INSERT INTO products (id, owner_id, title, description, category, price_minor, currency, stock, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    expect(() =>
      insertProduct.run("p-bad", "merchant1", "Bad stock", "", "Other", 100, "EGP", -1, "active"),
    ).toThrow();
    insertProduct.run("p1", "merchant1", "Valid product", "", "Other", 100, "EGP", 5, "active");
    const insertOrder = db.query(
      "INSERT INTO orders (id, product_id, merchant_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, commission_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    expect(() =>
      insertOrder.run("o-bad-quantity", "p1", "merchant1", "Customer", "01000000000", "Example address", 0, 100, 0, "EGP", "pending", "not_applicable"),
    ).toThrow();
    expect(() =>
      insertOrder.run("o-bad-total", "p1", "merchant1", "Customer", "01000000000", "Example address", 2, 100, 100, "EGP", "pending", "not_applicable"),
    ).toThrow();
    insertOrder.run("o-valid", "p1", "merchant1", "Customer", "01000000000", "Example address", 2, 100, 200, "EGP", "pending", "not_applicable");
  } finally {
    db.close();
  }
});

test("order total integrity trigger rejects inconsistent updates", () => {
  const db = createDatabase();
  try {
    db.query(
      "INSERT INTO users (id, full_name, email, password_hash, password_salt, role) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("merchant1", "Merchant", "merchant@example.com", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id, owner_id, title, description, category, price_minor, currency, stock, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("p1", "merchant1", "Product", "", "Other", 100, "EGP", 5, "active");
    db.query(
      "INSERT INTO orders (id, product_id, merchant_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, commission_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("o1", "p1", "merchant1", "Customer", "01000000000", "Example address", 2, 100, 200, "EGP", "pending", "not_applicable");

    expect(() => db.query("UPDATE orders SET total_minor=199 WHERE id='o1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET quantity=3 WHERE id='o1'").run()).toThrow();
    expect(db.query("SELECT quantity, unit_price_minor, total_minor FROM orders WHERE id='o1'").get()).toEqual({
      quantity: 2,
      unit_price_minor: 100,
      total_minor: 200,
    });
  } finally {
    db.close();
  }
});

test("order cancellation SQL restores stock at most once", () => {
  const db = createDatabase();
  try {
    db.query(
      "INSERT INTO users (id, full_name, email, password_hash, password_salt, role) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("merchant1", "Merchant", "merchant@example.com", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id, owner_id, title, description, category, price_minor, currency, stock, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("p1", "merchant1", "Product", "", "Other", 100, "EGP", 3, "active");
    db.query(
      "INSERT INTO orders (id, product_id, merchant_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, commission_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("o1", "p1", "merchant1", "Customer", "01000000000", "Example address", 2, 100, 200, "EGP", "pending", "not_applicable");

    const cancelOrder = () =>
      db.query("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").run("o1", "merchant1");
    const restoreStock = () =>
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").run("o1", "o1");
    const recordCancellation = () =>
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT 'event-cancelled','o1','cancelled','restored','merchant1' WHERE changes()=1").run();

    expect(cancelOrder().changes).toBe(1);
    restoreStock();
    recordCancellation();
    expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 5 });
    expect(db.query("SELECT COUNT(*) AS n FROM order_events WHERE order_id='o1'").get()).toEqual({ n: 1 });
    expect(cancelOrder().changes).toBe(0);
    restoreStock();
    recordCancellation();
    expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 5 });
    expect(db.query("SELECT COUNT(*) AS n FROM order_events WHERE order_id='o1'").get()).toEqual({ n: 1 });
  } finally {
    db.close();
  }
});

test("stale stock reads cannot create an order after the last unit is consumed", () => {
  const db = createDatabase();
  try {
    db.query(
      "INSERT INTO users (id, full_name, email, password_hash, password_salt, role) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("merchant1", "Merchant", "merchant@example.com", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id, owner_id, title, description, category, price_minor, currency, stock, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("p1", "merchant1", "Last unit", "", "Other", 100, "EGP", 1, "active");

    // Simulate another request consuming the final unit after this request's
    // initial product read but before its guarded stock update.
    db.query("UPDATE products SET stock=stock-1 WHERE id='p1' AND status='active' AND stock>=1").run();
    const orderId = "o-stale-read";
    const stockUpdate = db.query(
      "UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=1",
    ).run("p1");
    expect(stockUpdate.changes).toBe(0);

    db.query(
      "INSERT INTO orders (id, product_id, merchant_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, commission_status) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'not_applicable' WHERE changes()=1",
    ).run(orderId, "p1", "merchant1", "Customer", "01000000000", "Example address", 1, 100, 100, "EGP");
    db.query(
      "INSERT INTO order_events (id, order_id, event_type, note) SELECT ?, ?, 'created', 'test' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)",
    ).run("event-stale-read", orderId, orderId);

    expect(db.query("SELECT id FROM orders WHERE id=?").get(orderId)).toBeNull();
    expect(db.query("SELECT id FROM order_events WHERE id=?").get("event-stale-read")).toBeNull();
    expect(db.query("SELECT stock FROM products WHERE id='p1'").get()).toEqual({ stock: 0 });
  } finally {
    db.close();
  }
});


test("rate-limit counters increment per key and reset after the 15-minute window", () => {
  const db = createDatabase();
  try {
    const increment = (key: string) => {
      db.query("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").run(key);
      return (db.query("SELECT attempt_count FROM rate_limits WHERE rate_key=?").get(key) as {attempt_count:number}).attempt_count;
    };

    expect(increment("ip-a")).toBe(1);
    expect(increment("ip-a")).toBe(2);
    expect(increment("ip-b")).toBe(1);

    db.query("UPDATE rate_limits SET window_started_at=datetime('now','-16 minutes') WHERE rate_key='ip-a'").run();
    expect(increment("ip-a")).toBe(1);
    // Resetting ip-a must not reset ip-b, whose counter remains at two attempts.
    expect(increment("ip-b")).toBe(2);
  } finally {
    db.close();
  }
});

test("stale rate-limit counters can be purged without affecting active windows", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES ('stale',4,datetime('now','-3 days')),('active',2,datetime('now'))").run();
    db.query("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();

    expect(db.query("SELECT rate_key FROM rate_limits ORDER BY rate_key").all()).toEqual([{rate_key:"active"}]);
  } finally {
    db.close();
  }
});
