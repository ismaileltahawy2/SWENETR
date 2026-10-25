import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8").trim();
    const executableSql = sql
      .replace(/--[^\n]*/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim();
    if (executableSql.length === 0) continue;
    db.exec(sql);
  }

  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-1", "Test Merchant", "merchant@example.invalid", "test-hash", "test-salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("product-1", "merchant-1", "Fixture Product", 1000, 2);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("order-1", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
  return db;
}

test("retrying fulfillment after success cannot duplicate commission or fulfillment event", () => {
  const db = createMigratedDatabase();
  try {
    const insertAllocation = db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted')
        AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)
    `);
    const updateFulfilled = db.query(`
      UPDATE orders SET status='fulfilled', commission_status='eligible'
      WHERE id=? AND merchant_id=? AND status='accepted'
        AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)
    `);

    // First attempt: allocate once, then transition the accepted order.
    insertAllocation.run("allocation-1", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    updateFulfilled.run("order-1", "merchant-1", "allocation-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
      .run("event-1", "order-1", "commission_allocated", "test event", "merchant-1");

    // Simulate a client retry after the first attempt succeeded.
    insertAllocation.run("allocation-2", "order-1", "commission:order-1:retry", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });
    updateFulfilled.run("order-1", "merchant-1", "allocation-2");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });

    expect(db.query("SELECT status,commission_status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled", commission_status: "eligible" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='commission_allocated'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("cancelling the same order twice restores stock exactly once and emits one event", () => {
  const db = createMigratedDatabase();
  try {
    // The accepted order already consumed one unit; cancellation must restore that reservation once.
    db.query("UPDATE products SET stock=stock-1 WHERE id='product-1' AND stock>=1").run();
    // Mirror the production cancellation batch in a SQLite transaction.
    const cancel = db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
    const restore = db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1");
    const event = db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled in test',? WHERE changes()=1");
    const guard = db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancellation_guard',NULL,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='cancelled') AND NOT EXISTS (SELECT 1 FROM order_events WHERE order_id=? AND event_type='cancelled')");

    db.exec("BEGIN IMMEDIATE");
    cancel.run("order-1", "merchant-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    restore.run("order-1", "order-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    event.run("cancel-event-1", "order-1", "merchant-1");
    guard.run("cancel-guard-1", "order-1", "merchant-1", "order-1", "merchant-1", "order-1");
    db.exec("COMMIT");

    db.exec("BEGIN IMMEDIATE");
    cancel.run("order-1", "merchant-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });
    restore.run("order-1", "order-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });
    event.run("cancel-event-2", "order-1", "merchant-1");
    guard.run("cancel-guard-2", "order-1", "merchant-1", "order-1", "merchant-1", "order-1");
    db.exec("COMMIT");

    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 2 });
    expect(db.query("SELECT status,commission_status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled", commission_status: "cancelled" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("a zero-row stock restoration aborts cancellation and preserves the accepted order", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE products SET stock=stock-1 WHERE id='product-1' AND stock>=1").run();
    db.exec("CREATE TRIGGER test_ignore_stock_restore BEFORE UPDATE OF stock ON products BEGIN SELECT RAISE(IGNORE); END");

    const attempt = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled in test',? WHERE changes()=1")
        .run("cancel-event-failed-stock", "order-1", "merchant-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancellation_guard',NULL,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='cancelled') AND NOT EXISTS (SELECT 1 FROM order_events WHERE order_id=? AND event_type='cancelled')")
        .run("cancel-guard-failed-stock", "order-1", "merchant-1", "order-1", "merchant-1", "order-1");
    });

    expect(() => attempt()).toThrow();
    expect(db.query("SELECT status,commission_status FROM orders WHERE id='order-1'").get())
      .toEqual({ status: "accepted", commission_status: "pending" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("cancellation and fulfillment are mutually exclusive in either order", () => {
  for (const firstAction of ["cancel", "fulfill"] as const) {
    const db = createMigratedDatabase();
    try {
      const cancel = () => db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").run("order-1", "merchant-1");
      const allocate = () => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-race", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");
      const fulfill = () => db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run("order-1", "merchant-1", "allocation-race");

      if (firstAction === "cancel") {
        expect(cancel().changes).toBe(1);
        expect(allocate().changes).toBe(0);
        expect(fulfill().changes).toBe(0);
        expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled" });
        expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
      } else {
        allocate();
        expect(fulfill().changes).toBe(1);
        expect(cancel().changes).toBe(0);
        expect(db.query("SELECT status,commission_status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled", commission_status: "eligible" });
        expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
      }
    } finally {
      db.close();
    }
  }
});

test("the database rejects cancellation while a commission allocation exists", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-cancel-guard", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status='accepted'").run("order-1", "merchant-1")).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 2 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("an injected ledger-batch failure rolls back allocation and fulfillment together", () => {
  const db = createMigratedDatabase();
  try {
    const attempt = db.transaction(() => {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-rollback", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");
      db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run("order-1", "merchant-1", "allocation-rollback");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
        .run("injected-duplicate-event", "order-1", "commission_allocated", "first event", "merchant-1");
      // Inject a deterministic constraint failure after ledger and order writes.
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
        .run("injected-duplicate-event", "order-1", "commission_allocated", "duplicate event", "merchant-1");
    });

    expect(() => attempt()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='commission_allocated'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("a zero-row fulfillment transition aborts the ledger batch instead of leaving an orphan allocation", () => {
  const db = createMigratedDatabase();
  try {
    // Simulate a conditional status UPDATE that reports no SQL error but changes zero rows.
    db.exec("CREATE TRIGGER test_ignore_fulfillment BEFORE UPDATE OF status ON orders WHEN NEW.status='fulfilled' BEGIN SELECT RAISE(IGNORE); END");

    const attempt = db.transaction(() => {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-guard", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
        .run("reserve-referral-guard", "allocation-guard", "referral", 4, "no_verified_referral");
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
        .run("reserve-association-guard", "allocation-guard", "association", 1, "no_eligible_merchants");
      db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run("order-1", "merchant-1", "allocation-guard");
      // Same sentinel invariant as the production batch: fail the transaction if either side is missing.
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'fulfillment_guard',NULL,? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=?)")
        .run("guard-event", "order-1", "merchant-1", "order-1", "merchant-1", "allocation-guard");
    });

    expect(() => attempt()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-guard' AND bucket_key='referral'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-guard' AND bucket_key='association'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

