import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    const sql = readFileSync(join(migrationDir, file), "utf8").trim();
    // Ignore empty or comment-only migration files; SQLite rejects empty queries.
    const executableSql = sql
      .replace(/--[^\n]*/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim();
    if (executableSql.length === 0) continue;
    db.exec(sql);
  }

  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-1", "Test Merchant", "merchant@example.invalid", "test-hash", "test-salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-1", "Test Customer", "customer@example.invalid", "test-hash", "test-salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("product-1", "merchant-1", "Fixture Product", 1000, 5);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("order-1", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");

  return db;
}

test("SQLite migration guards reject fulfillment without a matching allocation", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});

test("a duplicate allocation no-op cannot fulfill an accepted order", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-existing", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    // Mirror the handler's conditional allocation + fulfillment statements in one
    // transaction. A duplicate allocation makes the INSERT a zero-row no-op;
    // the order transition must then also be a no-op, not a false fulfillment.
    const fulfillmentAttempt = db.transaction(() => {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-retry", "order-1", "commission:order-1-retry", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");
      db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run("order-1", "merchant-1", "allocation-retry");
    });

    expect(() => fulfillmentAttempt()).not.toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
    expect(db.query("SELECT id FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ id: "allocation-existing" });
  } finally {
    db.close();
  }
});

test("SQLite ledger invariant allows a matching allocation and fulfillment exactly once", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-1", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-2", "order-1", "commission:order-1:retry", "EGP", 1000, 10, 5, 4, 1)).toThrow();
    expect(() => db.query("DELETE FROM commission_allocations WHERE order_id='order-1'").run()).toThrow();
  } finally {
    db.close();
  }
});


test("an order with a commission allocation cannot be cancelled or have stock restored", () => {
  const db = createMigratedDatabase();
  try {
    const stockBefore = db.query("SELECT stock FROM products WHERE id='product-1'").get();
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-before-cancel", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    // Mirror the complete cancellation batch inside one SQLite transaction.
    // The trigger must abort the first statement before stock restoration or event insertion.
    const cancelBatch = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
        .run("cancel-event-allocation-guard", "order-1", "cancelled", "cancelled test", "merchant-1");
    });
    expect(() => cancelBatch()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual(stockBefore);
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("a fulfilled order cannot receive a second commission allocation on retry", () => {
  const db = createMigratedDatabase();
  try {
    const insertAllocation = (id: string, key: string) => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(id, "order-1", key, "EGP", 1000, 10, 5, 4, 1);
    insertAllocation("allocation-first", "commission:order-1");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    expect(() => insertAllocation("allocation-retry", "commission:order-1-retry")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 1 });
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled" });
  } finally { db.close(); }
});

test("commission allocation must match the accepted order's exact gross amount and currency", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-wrong-gross", "order-1", "commission:wrong-gross", "EGP", 900, 9, 5, 3, 1)).toThrow();

    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-wrong-currency", "order-1", "commission:wrong-currency", "USD", 1000, 10, 5, 4, 1)).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission allocation cannot be created for an order outside accepted state", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-pending", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending");
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-pending-order", "order-pending", "commission:pending-order", "EGP", 1000, 10, 5, 4, 1)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-pending'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("cancelled orders cannot receive commission allocations", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET status='cancelled' WHERE id='order-1'").run();
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-cancelled", "order-1", "commission:cancelled-order", "EGP", 1000, 10, 5, 4, 1)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled" });
  } finally {
    db.close();
  }
});

test("an allocated order cannot have its original amount or currency rewritten", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-1", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("UPDATE orders SET total_minor=1200 WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET currency='USD' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT total_minor,currency FROM orders WHERE id='order-1'").get()).toEqual({ total_minor: 1000, currency: "EGP" });
  } finally {
    db.close();
  }
});


test("order snapshot rejects totals that do not equal quantity times unit price", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE orders SET total_minor=999 WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET quantity=2 WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT quantity,unit_price_minor,total_minor FROM orders WHERE id='order-1'").get())
      .toEqual({ quantity: 1, unit_price_minor: 1000, total_minor: 1000 });
  } finally {
    db.close();
  }
});

test("commission basis cannot exceed the customer gross total", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_basis_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-invalid-basis", "order-1", "commission:invalid-basis", "EGP", 1000, 1001, 10, 5, 4, 1)).toThrow();
  } finally {
    db.close();
  }
});

test("commission ledger uses the saved 1% merchant-price snapshot, not 1% of customer total", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET total_minor=1010,base_unit_price_minor=1000,swenetr_commission_unit_minor=10,swenetr_commission_total_minor=10,swenetr_commission_rate_bps=100 WHERE id='order-1'").run();
    let baseSnapshotUpdateRejected = false;
    try {
      db.query("UPDATE orders SET base_unit_price_minor=999 WHERE id='order-1'").run();
    } catch {
      baseSnapshotUpdateRejected = true;
    }
    expect(baseSnapshotUpdateRejected).toBe(true);
    expect(db.query("SELECT base_unit_price_minor FROM orders WHERE id='order-1'").get()).toEqual({ base_unit_price_minor: 1000 });

    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_basis_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-wrong-basis", "order-1", "commission:wrong-basis", "EGP", 1010, 1000, 11, 6, 4, 1)).toThrow();

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_basis_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-snapshot", "order-1", "commission:snapshot", "EGP", 1010, 1000, 10, 5, 4, 1);

    expect(db.query("SELECT gross_minor,commission_basis_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id='order-1'").get())
      .toEqual({ gross_minor: 1010, commission_basis_minor: 1000, commission_minor: 10, project_share_minor: 5, referral_share_minor: 4, association_pool_minor: 1 });
    expect(() => db.query("UPDATE orders SET total_minor=1011,external_platform_fee_total_minor=1,external_platform_id='marketplace-test',external_platform_fee_policy_version='fees-test' WHERE id='order-1'").run()).toThrow();
  } finally {
    db.close();
  }
});

test("an allocated order cannot rewrite product, seller, quantity, unit price, or referral attribution", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-1", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("UPDATE orders SET quantity=2,total_minor=2000 WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET unit_price_minor=1200,total_minor=1200 WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET product_id='product-other' WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET merchant_id='customer-1' WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET referral_code='different-referral' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT product_id,merchant_id,quantity,unit_price_minor,total_minor,referral_code FROM orders WHERE id='order-1'").get())
      .toEqual({ product_id: "product-1", merchant_id: "merchant-1", quantity: 1, unit_price_minor: 1000, total_minor: 1000, referral_code: null });
  } finally {
    db.close();
  }
});


test("order status transitions follow the server-side lifecycle and terminal states cannot reopen", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE orders SET status='pending' WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET status='cancelled' WHERE id='order-1'").run()).not.toThrow();
    expect(() => db.query("UPDATE orders SET status='accepted' WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled" });
  } finally {
    db.close();
  }
});


test("fulfilled orders are terminal and cannot be cancelled or reopened", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-1", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();

    expect(() => db.query("UPDATE orders SET status='cancelled' WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET status='pending' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled" });
  } finally {
    db.close();
  }
});

test("a pending order cannot skip acceptance and become fulfilled", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-pending", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending");
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-pending'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-pending'").get()).toEqual({ status: "pending" });
  } finally {
    db.close();
  }
});

test("commission settlement and reserve release remain blocked until payout controls exist", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-guard", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("UPDATE commission_allocations SET status='payable' WHERE id='allocation-guard'").run()).toThrow();
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-guard'").get()).toEqual({ status: "pending" });

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-guard", "allocation-guard", "referral", 4, "no_verified_referral");
    expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-guard'").run()).toThrow();
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-guard'").get()).toEqual({ status: "reserved" });

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,'released')")
      .run("reserve-guard-insert", "allocation-guard", "association", 1, "no_eligible_merchants")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-guard'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("cancellation restores stock once and records one event", () => {
  const db = createMigratedDatabase();
  try {
    // Model stock already reserved when the order was placed, with a referral awaiting fulfillment.
    db.query("UPDATE products SET stock=4 WHERE id='product-1'").run();
    db.query("UPDATE orders SET referral_code='ref-test', commission_status='pending' WHERE id='order-1'").run();
    // Mirror D1 batch atomicity so a failure in any cancellation step rolls back all steps.
    const cancel = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
        .run("cancel-event-1", "order-1", "cancelled", "cancelled test", "merchant-1");
    });

    cancel();
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 5 });
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled" });
    expect(db.query("SELECT commission_status FROM orders WHERE id='order-1'").get()).toEqual({ commission_status: "cancelled" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({ count: 1 });

    cancel();
    // Repeating cancellation must not restore the same reservation twice.
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 5 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("cancellation does not restore stock for another merchant's order", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Second Merchant", "merchant2@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-2", "merchant-2", "Second Merchant Product", 1000, 7);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-other-merchant", "product-2", "merchant-2", "Test Customer", "0000000000", "Disposable test fixture", 2, 1000, 2000, "accepted");

    db.query("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .run("order-other-merchant", "merchant-1");
    db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
      .run("order-other-merchant", "order-other-merchant");

    expect(db.query("SELECT status FROM orders WHERE id='order-other-merchant'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT stock FROM products WHERE id='product-2'").get()).toEqual({ stock: 7 });
  } finally {
    db.close();
  }
});

 
test("seed cleanup preserves orders and removes only unreferenced seed products", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("seed-product-phone", "merchant-1", "Manual design seed", 1000, 2);
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("seed-product-home", "merchant-1", "Unused design seed", 1000, 2);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("seed-order-preserve", "seed-product-phone", "merchant-1", "Test Customer", "0000000000", "Test fixture", 1, 1000, 1000, "accepted");

    const migrationDir = new URL("../migrations/", import.meta.url).pathname;
    db.exec(readFileSync(join(migrationDir, "0007_remove_manual_design_seed_products.sql"), "utf8"));

    expect(db.query("SELECT id,product_id,status FROM orders WHERE id='seed-order-preserve'").get())
      .toEqual({ id: "seed-order-preserve", product_id: "seed-product-phone", status: "accepted" });
    expect(db.query("SELECT id FROM products WHERE id='seed-product-phone'").get())
      .toEqual({ id: "seed-product-phone" });
    expect(db.query("SELECT id FROM products WHERE id='seed-product-home'").get()).toBeNull();
  } finally {
    db.close();
  }
});


test("order creation rejects a merchant that does not own the product", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-wrong-owner", "product-1", "customer-1", "Test Customer", "0000000000", "Test fixture", 1, 1000, 1000, "pending")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-wrong-owner'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("Association remainder stays fractional when eligible merchants receive zero minor units", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-fractional-pool","order-1","commission:fractional-pool","EGP",1000,10,5,4,1);

    // Two eligible merchants split a one-unit pool, so both per-merchant rewards round to zero.
    // The full one-unit balance must remain reserved as a fractional remainder, not be mislabeled
    // as having no eligible merchants.
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),CASE WHEN ?=0 THEN ? WHEN (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? THEN ? ELSE 'fractional_minor_unit_remainder' END FROM commission_allocations a WHERE a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)")
      .run("reserve-fractional-pool","allocation-fractional-pool",2,"held_for_review",0,"held_for_review","allocation-fractional-pool");

    expect(db.query("SELECT amount_minor,reason FROM commission_reserves WHERE allocation_id='allocation-fractional-pool' AND bucket_key='association'").get())
      .toEqual({ amount_minor:1, reason:"fractional_minor_unit_remainder" });
  } finally {
    db.close();
  }
});

test("Association suspension before reward write preserves the entire pool in reserve", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET unit_price_minor=10000,total_minor=10000 WHERE id='order-1'").run();
    db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
      .run("canonical-1", "Example", "Model X", "new", "example:model-x");
    db.query("UPDATE products SET canonical_product_id='canonical-1' WHERE id='product-1'").run();
    db.query("UPDATE orders SET canonical_product_id='canonical-1' WHERE id='order-1'").run();

    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Association Merchant", "association@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-2", "merchant-2", "Matched Product", 10000, 2, "canonical-1");

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-association-race", "order-1", "commission:association-race", "EGP", 10000, 100, 50, 40, 10);

    // Candidate discovery happened while active; model the membership changing before
    // the guarded reward INSERT executes in the same fulfillment batch.
    db.query("UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id='merchant-2'").run();
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', ? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)")
      .run("reward-suspended", "allocation-association-race", "order-1", "merchant-2", "product-2", 10, "EGP", JSON.stringify({ ruleVersion: "association-v1" }), "allocation-association-race", "merchant-2", "product-2", "canonical-1", "merchant-1");

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)")
      .run("reserve-association-race", "allocation-association-race", "allocation-association-race");

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id='allocation-association-race'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT amount_minor FROM commission_reserves WHERE allocation_id='allocation-association-race' AND bucket_key='association'").get())
      .toEqual({ amount_minor: 10 });
    expect(db.query("SELECT (SELECT COALESCE(SUM(amount_minor),0) FROM association_pool_rewards WHERE allocation_id='allocation-association-race') + (SELECT COALESCE(SUM(amount_minor),0) FROM commission_reserves WHERE allocation_id='allocation-association-race' AND bucket_key='association') AS accounted_minor").get())
      .toEqual({ accounted_minor: 10 });
  } finally {
    db.close();
  }
});


test("Association reward write guard rejects inactive listings and identities placed on hold", () => {
  for (const scenario of ["inactive_listing", "identity_on_hold"] as const) {
    const db = createMigratedDatabase();
    try {
      db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
        .run("canonical-" + scenario, "Example", "Model X", "new", "example:model-x:" + scenario);
      db.query("UPDATE products SET canonical_product_id=? WHERE id='product-1'").run("canonical-" + scenario);
      db.query("UPDATE orders SET canonical_product_id=? WHERE id='order-1'").run("canonical-" + scenario);
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run("merchant-" + scenario, "Association Merchant", scenario + "@example.invalid", "test-hash", "test-salt", "merchant");
      db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
        .run("matched-" + scenario, "merchant-" + scenario, "Matched Product", 1000, 2, "canonical-" + scenario);
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("allocation-" + scenario, "order-1", "commission:" + scenario, "EGP", 1000, 10, 5, 4, 1);

      if (scenario === "inactive_listing") {
        db.query("UPDATE products SET status='inactive' WHERE id=?").run("matched-" + scenario);
      } else {
        db.query("UPDATE canonical_product_identities SET verification_status='held', verified_at=NULL WHERE id=?").run("canonical-" + scenario);
      }

      db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', ? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)")
        .run("reward-" + scenario, "allocation-" + scenario, "order-1", "merchant-" + scenario, "matched-" + scenario, 1, "EGP", JSON.stringify({ ruleVersion: "association-v1" }), "allocation-" + scenario, "merchant-" + scenario, "matched-" + scenario, "canonical-" + scenario, "merchant-1");

      expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id=?").get("allocation-" + scenario))
        .toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});


test("Association reward snapshot persists eligibility facts from the guarded write", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
      .run("canonical-snapshot", "Example", "Model Snapshot", "new", "example:model-snapshot");
    db.query("UPDATE products SET canonical_product_id='canonical-snapshot' WHERE id='product-1'").run();
    db.query("UPDATE orders SET canonical_product_id='canonical-snapshot' WHERE id='order-1'").run();
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-snapshot", "Snapshot Merchant", "snapshot@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-snapshot", "merchant-snapshot", "Snapshot Product", 1000, 1, "canonical-snapshot");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-snapshot", "order-1", "commission:snapshot", "EGP", 1000, 10, 5, 4, 1);

    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)")
      .run("reward-snapshot", "allocation-snapshot", "order-1", "merchant-snapshot", "product-snapshot", 1, "EGP", "merchant-snapshot", "product-snapshot", "canonical-snapshot", "merchant-snapshot", "product-snapshot", "canonical-snapshot", "merchant-1", "allocation-snapshot", "merchant-snapshot", "product-snapshot", "canonical-snapshot", "merchant-1");

    const snapshot = db.query("SELECT eligibility_snapshot FROM association_pool_rewards WHERE id='reward-snapshot'").get() as { eligibility_snapshot: string } | null;
    expect(snapshot).not.toBeNull();
    const evidence = JSON.parse(snapshot!.eligibility_snapshot);
    expect(evidence.canonicalProductId).toBe("canonical-snapshot");
    expect(evidence.identityVerificationStatus).toBe("verified");
    expect(evidence.membershipStatus).toBe("active");
    expect(evidence.matchedProductId).toBe("product-snapshot");
    expect(evidence.productStatus).toBe("active");
    expect(evidence.sellerExcluded).toBe(true);
    expect(evidence.ruleVersion).toBe("association-v1");
    expect(typeof evidence.eligibilityCheckedAtWrite).toBe("string");
  } finally {
    db.close();
  }
});


test("duplicate reward writes preserve Association pool conservation", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET unit_price_minor=10000,total_minor=10000 WHERE id='order-1'").run();
    db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,'verified',datetime('now'))")
      .run("canonical-duplicate-reward", "Example", "Model Duplicate", "new", "example:model-duplicate");
    db.query("UPDATE products SET canonical_product_id='canonical-duplicate-reward' WHERE id='product-1'").run();
    db.query("UPDATE orders SET canonical_product_id='canonical-duplicate-reward' WHERE id='order-1'").run();
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-duplicate-reward", "Duplicate Reward Merchant", "duplicate-reward@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-duplicate-reward", "merchant-duplicate-reward", "Matched Product", 10000, 1, "canonical-duplicate-reward");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-duplicate-reward", "order-1", "commission:duplicate-reward", "EGP", 10000, 100, 50, 40, 10);

    const insertReward = db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)");
    const args = ["reward-duplicate-first", "allocation-duplicate-reward", "order-1", "merchant-duplicate-reward", "product-duplicate-reward", 10, "EGP", "merchant-duplicate-reward", "product-duplicate-reward", "canonical-duplicate-reward", "merchant-1", "allocation-duplicate-reward", "merchant-duplicate-reward", "product-duplicate-reward", "canonical-duplicate-reward", "merchant-1"] as const;
    expect(insertReward.run(...args).changes).toBe(1);
    expect(() => insertReward.run("reward-duplicate-second", ...args.slice(1))).toThrow();

    const rewards = db.query("SELECT COALESCE(SUM(amount_minor),0) AS amount FROM association_pool_rewards WHERE allocation_id='allocation-duplicate-reward'").get() as { amount: number };
    expect(rewards.amount).toBe(10);
    expect(db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'fractional_minor_unit_remainder' FROM commission_allocations a WHERE a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)")
      .run("reserve-duplicate-reward", "allocation-duplicate-reward", "allocation-duplicate-reward").changes).toBe(0);
    expect(db.query("SELECT (SELECT COALESCE(SUM(amount_minor),0) FROM association_pool_rewards WHERE allocation_id='allocation-duplicate-reward') + (SELECT COALESCE(SUM(amount_minor),0) FROM commission_reserves WHERE allocation_id='allocation-duplicate-reward' AND bucket_key='association') AS accounted_minor").get())
      .toEqual({ accounted_minor: 10 });
  } finally {
    db.close();
  }
});


test("stock reservation and order insertion conserve the final unit across sequential requests", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,?)")
      .run("last-unit-product", "merchant-1", "Last Unit", 2500, 1, "active");

    const placeOrder = (orderId: string) => db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=1")
        .run("last-unit-product");
      const claimed = db.query("SELECT changes() AS changed").get() as { changed: number };
      if (claimed.changed !== 1) return false;
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run(orderId, "last-unit-product", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 2500, 2500, "pending");
      return true;
    });

    expect(placeOrder("last-unit-order-1")).toBe(true);
    expect(placeOrder("last-unit-order-2")).toBe(false);
    expect(db.query("SELECT stock FROM products WHERE id='last-unit-product'").get()).toEqual({ stock: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE product_id='last-unit-product'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("failed order insertion rolls back the stock reservation", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,?)")
      .run("rollback-stock-product", "merchant-1", "Rollback Stock", 2500, 1, "active");

    const attempt = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=1")
        .run("rollback-stock-product");
      const claimed = db.query("SELECT changes() AS changed").get() as { changed: number };
      if (claimed.changed !== 1) throw new Error("stock unavailable");
      // A duplicate primary key deterministically simulates an order-write failure after stock was claimed.
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run("order-1", "rollback-stock-product", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 2500, 2500, "pending");
    });

    expect(() => attempt()).toThrow();
    expect(db.query("SELECT stock FROM products WHERE id='rollback-stock-product'").get()).toEqual({ stock: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE product_id='rollback-stock-product'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("order state machine rejects skipped and terminal-state transitions", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });

    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-pending-state", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending");
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-pending-state'").run()).toThrow();
    db.query("UPDATE orders SET status='cancelled' WHERE id='order-pending-state'").run();
    expect(() => db.query("UPDATE orders SET status='accepted' WHERE id='order-pending-state'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-pending-state'").get()).toEqual({ status: "cancelled" });
  } finally {
    db.close();
  }
});

test("order merchant must match the product owner", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-wrong-merchant", "product-1", "customer-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending")).toThrow();

    expect(() => db.query("UPDATE orders SET merchant_id='customer-1' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT merchant_id FROM orders WHERE id='order-1'").get()).toEqual({ merchant_id: "merchant-1" });
  } finally {
    db.close();
  }
});


test("product ownership cannot change after an order references it", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE products SET owner_id='customer-1' WHERE id='product-1'").run()).toThrow();
    expect(db.query("SELECT owner_id FROM products WHERE id='product-1'").get()).toEqual({ owner_id: "merchant-1" });
    expect(db.query("SELECT merchant_id FROM orders WHERE id='order-1'").get()).toEqual({ merchant_id: "merchant-1" });
  } finally {
    db.close();
  }
});

test("seed cleanup preserves order history even when no commission allocation exists", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("seed-product-phone", "merchant-1", "Legacy seed product", 1000, 2);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("legacy-seed-order", "seed-product-phone", "merchant-1", "Test Customer", "0000000000", "Audit fixture", 1, 1000, 1000, "pending");

    const cleanup = readFileSync(new URL("../migrations/0007_remove_manual_design_seed_products.sql", import.meta.url), "utf8");
    db.exec(cleanup);

    expect(db.query("SELECT id FROM orders WHERE id='legacy-seed-order'").get()).toEqual({ id: "legacy-seed-order" });
    expect(db.query("SELECT id FROM products WHERE id='seed-product-phone'").get()).toEqual({ id: "seed-product-phone" });
  } finally {
    db.close();
  }
});

test("seed cleanup deletes only named unreferenced design products", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("seed-product-home", "merchant-1", "Unused legacy design product", 1000, 1);
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("ordinary-product", "merchant-1", "Ordinary merchant product", 1000, 1);

    const cleanup = readFileSync(new URL("../migrations/0007_remove_manual_design_seed_products.sql", import.meta.url), "utf8");
    db.exec(cleanup);

    expect(db.query("SELECT id FROM products WHERE id='seed-product-home'").get()).toBeNull();
    expect(db.query("SELECT id FROM products WHERE id='ordinary-product'").get()).toEqual({ id: "ordinary-product" });
  } finally {
    db.close();
  }
});


test("order total guard includes a separately tracked external-platform fee", () => {
  const db = createMigratedDatabase();
  try {
    db.query(`INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,currency,status,
      base_unit_price_minor,project_uplift_unit_minor,project_uplift_rate_bps,
      swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,
      external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run("order-platform-fee","product-1","merchant-1","Test Customer","0000000000",
        "Disposable test fixture",1,1000,1035,"EGP","accepted",1000,0,0,10,10,100,25,"platform-x","fees-v2");

    expect(db.query("SELECT total_minor,swenetr_commission_total_minor,external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version FROM orders WHERE id='order-platform-fee'").get()).toEqual({
      total_minor:1035,swenetr_commission_total_minor:10,external_platform_fee_total_minor:25,
      external_platform_id:"platform-x",external_platform_fee_policy_version:"fees-v2",
    });
    expect(() => db.query("UPDATE orders SET external_platform_fee_total_minor=26 WHERE id='order-platform-fee'").run()).toThrow();
    db.query("UPDATE orders SET total_minor=1036,external_platform_fee_total_minor=26 WHERE id='order-platform-fee'").run();
    expect(db.query("SELECT total_minor,external_platform_fee_total_minor FROM orders WHERE id='order-platform-fee'").get()).toEqual({
      total_minor:1036,external_platform_fee_total_minor:26,
    });
  } finally {
    db.close();
  }
});

test("order-level commission rounding can be lower than the sum of per-unit rounded fees", () => {
  const db = createMigratedDatabase();
  try {
    // 150 minor units × 3 = 450; 1% rounds to 5 once per order, while 2 × 3 = 6 per-unit.
    db.query(`INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,currency,status,
      base_unit_price_minor,project_uplift_unit_minor,project_uplift_rate_bps,
      swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,
      external_platform_fee_total_minor
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run("order-order-rounded-down","product-1","merchant-1","Test Customer","0000000000",
        "Disposable test fixture",3,150,455,"EGP","accepted",150,0,0,2,5,100,0);

    expect(db.query("SELECT total_minor,swenetr_commission_unit_minor,swenetr_commission_total_minor FROM orders WHERE id='order-order-rounded-down'").get()).toEqual({
      total_minor:455,swenetr_commission_unit_minor:2,swenetr_commission_total_minor:5,
    });
    expect(() => db.query("UPDATE orders SET total_minor=456 WHERE id='order-order-rounded-down'").run()).toThrow();
  } finally {
    db.close();
  }
});

test("order-level commission rounding is accepted when it differs from per-unit rounding", () => {
  const db = createMigratedDatabase();
  try {
    // 49 minor units × 3 = 147; rounding 1% once on the order gives 1 minor unit,
    // while rounding 1% per unit gives 0 × 3. The payable total is therefore 148.
    db.query(`INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,currency,status,
      base_unit_price_minor,project_uplift_unit_minor,project_uplift_rate_bps,
      swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,
      external_platform_fee_total_minor
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run("order-order-rounded-commission","product-1","merchant-1","Test Customer","0000000000",
        "Disposable test fixture",3,49,148,"EGP","accepted",49,0,0,0,1,100,0);

    expect(db.query("SELECT unit_price_minor,total_minor,quantity,swenetr_commission_unit_minor,swenetr_commission_total_minor FROM orders WHERE id='order-order-rounded-commission'").get()).toEqual({
      unit_price_minor:49,total_minor:148,quantity:3,swenetr_commission_unit_minor:0,swenetr_commission_total_minor:1,
    });
    // The order-total trigger must reject a mismatched commission snapshot even before ledger allocation.
    expect(() => db.query("UPDATE orders SET swenetr_commission_total_minor=0 WHERE id='order-order-rounded-commission'").run()).toThrow();
    expect(db.query("SELECT swenetr_commission_total_minor FROM orders WHERE id='order-order-rounded-commission'").get()).toEqual({ swenetr_commission_total_minor:1 });

    db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_basis_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run("allocation-order-rounded-commission","order-order-rounded-commission",
        "commission:order-order-rounded-commission","EGP",148,147,1,1,0,0);

    expect(() => db.query("UPDATE orders SET swenetr_commission_total_minor=0 WHERE id='order-order-rounded-commission'").run()).toThrow();
    expect(db.query("SELECT commission_minor,commission_basis_minor FROM commission_allocations WHERE order_id='order-order-rounded-commission'").get()).toEqual({
      commission_minor:1,commission_basis_minor:147,
    });
  } finally {
    db.close();
  }
});
