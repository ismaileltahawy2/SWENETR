import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain('const expectedStatus = data.status === "accepted" ? "pending" : "accepted"');
  expect(api).toContain("AND status=?");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("commission_status=CASE WHEN referral_code IS NOT NULL AND referral_code<>'' THEN 'cancelled' ELSE commission_status END");
  expect(api).toContain("commission_status=CASE WHEN ?='fulfilled' AND referral_code IS NOT NULL AND referral_code<>'' THEN 'eligible' ELSE commission_status END");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("incrementRateLimit(db, rateKey) > 10");
  expect(api).toContain("incrementRateLimit(db, ipKey) > 5");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});

const migration = readFileSync(new URL("../migrations/0005_order_idempotency.sql", import.meta.url), "utf8");

test("order creation uses a unique idempotency key and rejects key reuse with different payload", () => {
  expect(api).toContain("idempotencyKey: z.string().uuid()");
  expect(api).toContain("WHERE idempotency_key=?");
  expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key");
  expect(api).toContain("مفتاح الطلب مستخدم لطلب مختلف");
  expect(api).toContain("لم ننشئ طلبًا مكررًا");
});

test("order idempotency migration preserves legacy rows and enforces unique non-null keys in SQLite", () => {
  const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
  const db = new Database(":memory:");
  try {
    for (const file of [
      "0002_commerce_core.sql",
      "0003_rate_limits.sql",
      "0004_storefront_taxonomy_feedback.sql",
      "0005_order_idempotency.sql",
    ]) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    }

    const columns = db.query("PRAGMA table_info(orders)").all() as Array<{ name: string }>;
    expect(columns.some((column) => column.name === "idempotency_key")).toBe(true);

    db.query(`INSERT INTO orders
      (id, product_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status)
      VALUES ('legacy-order', 'seed-product-phone', 'Legacy Buyer', '01000000000', 'Cairo', 1, 100, 100, 'EGP', 'pending')`).run();
    expect(db.query("SELECT id FROM orders WHERE id='legacy-order'").get()).toBeTruthy();

    const insertOrder = db.prepare(`INSERT INTO orders
      (id, product_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, idempotency_key)
      VALUES (?, 'seed-product-phone', 'Buyer', '01000000000', 'Cairo', 1, 100, 100, 'EGP', 'pending', ?)`);
    insertOrder.run("retry-a", "key-1");
    expect(() => insertOrder.run("retry-b", "key-1")).toThrow();
    insertOrder.run("legacy-null-a", null);
    insertOrder.run("legacy-null-b", null);
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE idempotency_key IS NULL").get()).toEqual({ count: 3 });
  } finally {
    db.close();
  }
});

const homeRoute = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");

test("pending order key survives ambiguous failures and is cleared after a definite response", () => {
  expect(homeRoute).toContain('const storageKey = "swenetr.pendingOrderKey"');
  expect(homeRoute).toContain("window.sessionStorage.setItem(storageKey, attemptKey)");
  expect(homeRoute).toContain("window.sessionStorage.removeItem(storageKey)");
  expect(homeRoute).toContain("Keep the key on ambiguous network errors");
  expect(homeRoute).toContain("savedKey as typeof attemptKey");
  expect(homeRoute).toMatch(/catch \(error\) \{[\s\S]*?Keep the key on ambiguous network errors[\s\S]*?\n\s*\} finally/);
});

test("atomic order transaction does not double-decrement stock on an idempotency-key race", () => {
  const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
  const db = new Database(":memory:");
  try {
    for (const file of [
      "0002_commerce_core.sql",
      "0003_rate_limits.sql",
      "0004_storefront_taxonomy_feedback.sql",
      "0005_order_idempotency.sql",
    ]) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    }

    const submitAttempt = (orderId: string, key: string) => {
      db.exec("BEGIN");
      try {
        db.prepare("UPDATE products SET stock=stock-2 WHERE id=? AND status='active' AND stock>=?")
          .run("seed-product-phone", 2);
        db.prepare(`INSERT INTO orders
          (id, product_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, idempotency_key)
          SELECT ?, 'seed-product-phone', 'Buyer', '01000000000', 'Cairo', 2, 100, 200, 'EGP', 'pending', ?
          WHERE changes()=1`).run(orderId, key);
        db.prepare(`INSERT INTO order_events (id, order_id, event_type, note)
          SELECT ?, ?, 'created', 'test' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)`)
          .run(`event-${orderId}`, orderId, orderId);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    };

    submitAttempt("order-first", "same-key");
    expect(() => submitAttempt("order-retry", "same-key")).toThrow();
    expect(db.query("SELECT stock FROM products WHERE id='seed-product-phone'").get()).toEqual({ stock: 10 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE idempotency_key='same-key'").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-first'").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-retry'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("order SQL contract never creates an order when the stock update affects zero rows", () => {
  const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
  const db = new Database(":memory:");
  try {
    for (const file of [
      "0002_commerce_core.sql",
      "0003_rate_limits.sql",
      "0004_storefront_taxonomy_feedback.sql",
      "0005_order_idempotency.sql",
    ]) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    }

    db.prepare("UPDATE products SET stock=stock-13 WHERE id=? AND status='active' AND stock>=?")
      .run("seed-product-phone", 13);
    db.prepare(`INSERT INTO orders
      (id, product_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, idempotency_key)
      SELECT 'must-not-exist', 'seed-product-phone', 'Buyer', '01000000000', 'Cairo', 13, 100, 1300, 'EGP', 'pending', 'insufficient-stock-key'
      WHERE changes()=1`).run();

    expect(db.query("SELECT stock FROM products WHERE id='seed-product-phone'").get()).toEqual({ stock: 12 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='must-not-exist'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("cancelling an order restores stock and records an event exactly once", () => {
  const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
  const db = new Database(":memory:");
  try {
    for (const file of [
      "0002_commerce_core.sql",
      "0003_rate_limits.sql",
      "0004_storefront_taxonomy_feedback.sql",
      "0005_order_idempotency.sql",
    ]) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    }
    db.prepare("UPDATE products SET stock=stock-2 WHERE id=?").run("seed-product-phone");
    db.prepare(`INSERT INTO orders
      (id, product_id, merchant_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, referral_code, commission_status)
      VALUES ('cancel-once', 'seed-product-phone', (SELECT id FROM users WHERE role='merchant' LIMIT 1), 'Buyer', '01000000000', 'Cairo', 2, 100, 200, 'EGP', 'pending', 'REF-123', 'pending')`).run();

    let cancellationAttempt = 0;
    const cancel = () => {
      cancellationAttempt += 1;
      db.exec("BEGIN");
      try {
        db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL AND referral_code<>'' THEN 'cancelled' ELSE commission_status END WHERE id=? AND status IN ('pending','accepted')").run("cancel-once");
        db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").run("cancel-once", "cancel-once");
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'cancelled','cancelled in test' WHERE changes()=1").run(`cancel-event-${cancellationAttempt}`, "cancel-once");
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    };

    cancel();
    cancel();
    expect(db.query("SELECT stock FROM products WHERE id='seed-product-phone'").get()).toEqual({ stock: 12 });
    expect(db.query("SELECT status, commission_status FROM orders WHERE id='cancel-once'").get()).toEqual({ status: "cancelled", commission_status: "cancelled" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='cancel-once' AND event_type='cancelled'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


test("referral commission becomes eligible only when an accepted order is fulfilled", () => {
  const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
  const db = new Database(":memory:");
  try {
    for (const file of [
      "0002_commerce_core.sql",
      "0003_rate_limits.sql",
      "0004_storefront_taxonomy_feedback.sql",
      "0005_order_idempotency.sql",
    ]) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    }
    db.prepare(`INSERT INTO orders
      (id, product_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status, referral_code, commission_status)
      VALUES ('fulfill-referral', 'seed-product-phone', 'Buyer', '01000000000', 'Cairo', 1, 100, 100, 'EGP', 'pending', 'REF-456', 'pending')`).run();

    const fulfill = () => db.prepare(`UPDATE orders
      SET status=?, commission_status=CASE WHEN ?='fulfilled' AND referral_code IS NOT NULL AND referral_code<>'' THEN 'eligible' ELSE commission_status END
      WHERE id=? AND status='accepted'`).run("fulfilled", "fulfilled", "fulfill-referral");

    expect(fulfill().changes).toBe(0);
    expect(db.query("SELECT status, commission_status FROM orders WHERE id='fulfill-referral'").get())
      .toEqual({ status: "pending", commission_status: "pending" });

    db.prepare("UPDATE orders SET status='accepted' WHERE id='fulfill-referral' AND status='pending'").run();
    expect(fulfill().changes).toBe(1);
    expect(db.query("SELECT status, commission_status FROM orders WHERE id='fulfill-referral'").get())
      .toEqual({ status: "fulfilled", commission_status: "eligible" });
  } finally {
    db.close();
  }
});

const commerceSchema = readFileSync(new URL("../migrations/0002_commerce_core.sql", import.meta.url), "utf8");

test("referral commission transitions only use values permitted by the database schema", () => {
  expect(commerceSchema).toContain("commission_status TEXT NOT NULL DEFAULT 'pending' CHECK (commission_status IN ('pending','eligible','cancelled','not_applicable'))");
  expect(api).toContain("THEN 'cancelled' ELSE commission_status END");
  expect(api).toContain("THEN 'eligible' ELSE commission_status END");
  expect(api).toContain('data.referralCode ? "pending" : "not_applicable"');
});

test("order totals are calculated from the stored integer minor-unit price and quantity", () => {
  expect(api).toContain("const total = product.price_minor * data.quantity");
  expect(api).toContain("unit_price_minor,total_minor,currency");
  expect(api).toContain("product.price_minor,total,product.currency");
  expect(api).toContain("totalMinor: total, currency: product.currency");
});

test("an order keeps its recorded unit price and total when the product price later changes", () => {
  const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
  const db = new Database(":memory:");
  try {
    for (const file of [
      "0002_commerce_core.sql",
      "0003_rate_limits.sql",
      "0004_storefront_taxonomy_feedback.sql",
      "0005_order_idempotency.sql",
    ]) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    }

    const product = db.query("SELECT price_minor, currency FROM products WHERE id='seed-product-phone'")
      .get() as { price_minor: number; currency: string };
    const quantity = 3;
    const totalMinor = product.price_minor * quantity;
    db.prepare(`INSERT INTO orders
      (id, product_id, customer_name, customer_phone, delivery_address, quantity, unit_price_minor, total_minor, currency, status)
      VALUES ('price-snapshot', 'seed-product-phone', 'Buyer', '01000000000', 'Cairo', ?, ?, ?, ?, 'pending')`)
      .run(quantity, product.price_minor, totalMinor, product.currency);

    db.prepare("UPDATE products SET price_minor=price_minor+10000 WHERE id='seed-product-phone'").run();

    expect(db.query("SELECT unit_price_minor, total_minor, quantity, currency FROM orders WHERE id='price-snapshot'").get())
      .toEqual({ unit_price_minor: product.price_minor, total_minor: totalMinor, quantity, currency: product.currency });
    expect(totalMinor).toBe(product.price_minor * quantity);
  } finally {
    db.close();
  }
});
