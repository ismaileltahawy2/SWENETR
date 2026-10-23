import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    db.exec(readFileSync(join(migrationDir, file), "utf8"));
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
      UPDATE orders SET status='fulfilled'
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

    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='commission_allocated'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});
