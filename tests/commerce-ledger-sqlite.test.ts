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
    const migration = readFileSync(join(migrationDir, file), "utf8");
    // 0001_init.sql is intentionally a comment-only historical placeholder.
    // SQLite rejects a script with no executable SQL, so skip comments/whitespace
    // while continuing to execute every migration that contains SQL statements.
    const executableSql = migration
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*--.*$/gm, "")
      .trim();
    if (!executableSql) {
      if (file !== "0001_init.sql") {
        throw new Error(`Migration ${file} contains no executable SQL`);
      }
      continue;
    }
    db.exec(migration);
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

test("SQLite competing orders cannot oversell the final inventory unit", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE products SET stock=1 WHERE id='product-1'").run();

    const createOrder = (orderId: string, eventId: string) => db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id='product-1' AND status='active' AND stock>=1").run();
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) SELECT ?, 'product-1','merchant-1','Test Customer','0000000000','Disposable test fixture',1,1000,1000,'EGP','pending' WHERE changes()=1")
        .run(orderId);
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','test order created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
        .run(eventId, orderId, orderId);
    });

    createOrder("order-competing-a", "event-competing-a")();
    createOrder("order-competing-b", "event-competing-b")();

    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:0});
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id IN ('order-competing-a','order-competing-b')").get()).toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id IN ('order-competing-a','order-competing-b') AND event_type='created'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("SQLite order acceptance is idempotent and only transitions pending orders", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-accept-test", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending");

    const accept = (eventId: string) => db.transaction(() => {
      db.query("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'")
        .run("order-accept-test", "merchant-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'accepted','accepted test',? WHERE changes()=1")
        .run(eventId, "order-accept-test", "merchant-1");
    })();

    accept("accept-first");
    accept("accept-second");
    expect(db.query("SELECT status FROM orders WHERE id='order-accept-test'").get()).toEqual({status:"accepted"});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-accept-test' AND event_type='accepted'").get()).toEqual({count:1});

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-accept-guard", "order-accept-test", "commission:order-accept-test", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-accept-test' AND status='accepted'").run();
    accept("accept-after-fulfillment");
    expect(db.query("SELECT status FROM orders WHERE id='order-accept-test'").get()).toEqual({status:"fulfilled"});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-accept-test' AND event_type='accepted'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("SQLite migration guards reject fulfillment without a matching allocation", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});

test("SQLite fulfillment stays accepted when a competing allocation already exists", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-existing", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    // Mirror the handler's guarded ordering: create the expected allocation first,
    // then fulfill only if that exact new allocation exists for this order.
    const insert = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) SELECT ?,?,?,?,?,?,?,?,?,NULL,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)");
    insert.run("allocation-new", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");

    db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
      .run("order-1", "merchant-1", "allocation-new");

    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT id FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ id: "allocation-existing" });
  } finally {
    db.close();
  }
});

test("SQLite orphaned orders cannot be cancelled without a restorable product", () => {
  const db = createMigratedDatabase();
  try {
    // Simulate legacy/corrupt data that predates foreign-key enforcement.
    db.exec("PRAGMA foreign_keys = OFF");
    db.query("DELETE FROM products WHERE id='product-1'").run();

    db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted') AND EXISTS (SELECT 1 FROM products WHERE products.id=orders.product_id)")
      .run("order-1", "merchant-1");
    db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
      .run("order-1", "order-1");
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled test',? WHERE changes()=1")
      .run("orphan-cancel-event", "order-1", "merchant-1");

    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"accepted"});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='orphan-cancel-event'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});

test("SQLite cancellation restores inventory once and cannot cancel twice", () => {
  const db = createMigratedDatabase();
  try {
    let eventNumber = 0;
    const cancel = () => {
      db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      eventNumber += 1;
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled test',? WHERE changes()=1")
        .run("cancel-event-" + eventNumber, "order-1", "merchant-1");
    };

    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:5});
    cancel();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"cancelled"});
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:6});

    cancel();
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:6});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("SQLite refuses to create a commission allocation for a cancelled order", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET status='cancelled' WHERE id='order-1' AND status='accepted'").run();

    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-cancelled", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1)).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({count:0});
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"cancelled"});
  } finally {
    db.close();
  }
});

test("SQLite refuses a new commission allocation after an order is already fulfilled", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-before-fulfillment", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();

    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-after-fulfillment", "order-1", "commission:order-1:retry", "EGP", 1000, 10, 5, 4, 1)).toThrow();

    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"fulfilled"});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("SQLite requires a compensating workflow before cancelling an order with an allocation", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-requires-reversal", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("UPDATE orders SET status='cancelled' WHERE id='order-1' AND status='accepted'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"accepted"});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("SQLite allocated-order cancellation rolls back stock and audit side effects", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-cancel-atomic", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    const cancelBatch = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled test',? WHERE changes()=1")
        .run("cancel-event-allocated", "order-1", "merchant-1");
    });

    expect(() => cancelBatch()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"accepted"});
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='cancel-event-allocated'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-cancel-atomic'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("SQLite cancellation marks referral commission cancelled without changing the 1% rule", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET referral_code='verified-referral-code', commission_status='pending' WHERE id='order-1'").run();

    const result = db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .run("order-1", "merchant-1");

    expect(result.changes).toBe(1);
    expect(db.query("SELECT status,commission_status,referral_code FROM orders WHERE id='order-1'").get()).toEqual({
      status: "cancelled",
      commission_status: "cancelled",
      referral_code: "verified-referral-code",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});

test("SQLite cancellation cannot reverse a fulfilled order or restore its stock", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-fulfilled", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();

    db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .run("order-1", "merchant-1");
    db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
      .run("order-1", "order-1");
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled test',? WHERE changes()=1")
      .run("cancel-fulfilled-event", "order-1", "merchant-1");

    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"fulfilled"});
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});

test("SQLite ledger rejects duplicate allocations, reserve buckets, and merchant rewards", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Eligible Merchant", "merchant2@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-2", "merchant-2", "Matched Product", 1200, 3);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-unique", "order-1", "commission:order-1", "EGP", 1000, 10, 4, 4, 2);

    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-duplicate-order", "order-1", "commission:order-1:retry", "EGP", 1000, 10, 5, 4, 1)).toThrow();

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-unique", "allocation-unique", "association", 1, "held_for_review");
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-duplicate", "allocation-unique", "association", 1, "held_for_review")).toThrow();

    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-unique", "allocation-unique", "order-1", "merchant-2", "product-2", 1, "EGP", "held", "{}");
    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-duplicate", "allocation-unique", "order-1", "merchant-2", "product-2", 1, "EGP", "held", "{}")).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-unique' AND bucket_key='association' AND reason='held_for_review'").get()).toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE order_id='order-1' AND merchant_id='merchant-2'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("SQLite allocated orders cannot rewrite gross or currency", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-order-lock", "order-1", "commission:order-lock", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("UPDATE orders SET total_minor=2000 WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET currency='USD' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT total_minor,currency FROM orders WHERE id='order-1'").get())
      .toEqual({total_minor:1000,currency:"EGP"});
  } finally {
    db.close();
  }
});

test("SQLite association rewards must match the source allocation sale and currency", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reward-match", "order-1", "commission:reward-match", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-2", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");

    const insertReward = (id: string, orderId: string, currency: string) =>
      db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(id, "allocation-reward-match", orderId, "merchant-1", "product-1", 1, currency, "held", "{}");

    expect(() => insertReward("reward-wrong-currency", "order-1", "USD")).toThrow();
    expect(() => insertReward("reward-wrong-order", "order-2", "EGP")).toThrow();
    expect(() => insertReward("reward-matching", "order-1", "EGP")).not.toThrow();
    expect(db.query("SELECT order_id,currency FROM association_pool_rewards WHERE id='reward-matching'").get())
      .toEqual({order_id:"order-1",currency:"EGP"});
  } finally {
    db.close();
  }
});

test("SQLite association rewards and reserves cannot over-allocate the pool", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-pool-cap", "order-1", "commission:pool-cap", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-over-pool", "allocation-pool-cap", "order-1", "merchant-1", "product-1", 2, "EGP", "held", "{}")).toThrow();

    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-at-cap", "allocation-pool-cap", "order-1", "merchant-1", "product-1", 1, "EGP", "held", "{}");
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-over-pool", "allocation-pool-cap", "association", 1, "no_eligible_merchants")).toThrow();
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM association_pool_rewards WHERE allocation_id='allocation-pool-cap'").get())
      .toEqual({amount:1});
  } finally {
    db.close();
  }
});

test("SQLite association pool reconciles reversed reserves and rewards consistently", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reversal-cap", "order-1", "commission:reversal-cap", "EGP", 1000, 10, 5, 4, 1);

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-reversal-cap", "allocation-reversal-cap", "association", 1, "held_for_review");
    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-blocked-by-reserve", "allocation-reversal-cap", "order-1", "merchant-1", "product-1", 1, "EGP", "held", "{}")).toThrow();

    db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reversal-cap'").run();
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-reversed-cap", "allocation-reversal-cap", "order-1", "merchant-1", "product-1", 1, "EGP", "held", "{}");
    db.query("UPDATE association_pool_rewards SET status='reversed' WHERE id='reward-reversed-cap'").run();

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-after-reward-reversal", "allocation-reversal-cap", "association", 1, "no_eligible_merchants");
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-reversed-cap'").get())
      .toEqual({status:"reversed"});
    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-after-reward-reversal'").get())
      .toEqual({amount_minor:1,status:"reserved"});

    // Reversed ledger entries are terminal: capacity is released by reversal,
    // but historical rows must never be reactivated.
    expect(() => db.query("UPDATE association_pool_rewards SET status='held' WHERE id='reward-reversed-cap'").run()).toThrow();
    db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-after-reward-reversal'").run();
    expect(() => db.query("UPDATE association_pool_rewards SET status='held' WHERE id='reward-reversed-cap'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='reserve-after-reward-reversal'").run()).toThrow();
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-reversed-cap'").get()).toEqual({status:"reversed"});
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-after-reward-reversal'").get()).toEqual({status:"reversed"});
  } finally {
    db.close();
  }
});

test("SQLite reversed association rewards and reserves are terminal", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reversed-terminal", "order-1", "commission:reversed-terminal", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-reversed-terminal", "allocation-reversed-terminal", "order-1", "merchant-1", "product-1", 1, "EGP", "reversed", "{}");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-reversed-terminal", "allocation-reversed-terminal", "association", 1, "held_for_review", "reversed");

    expect(() => db.query("UPDATE association_pool_rewards SET status='held' WHERE id='reward-reversed-terminal'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='reserve-reversed-terminal'").run()).toThrow();
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-reversed-terminal'").get())
      .toEqual({status:"reversed"});
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({status:"reversed"});
  } finally {
    db.close();
  }
});

test("SQLite association rewards plus reserve conserve the entire association pool", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Eligible Merchant", "merchant2@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-2", "merchant-2", "Matched Product", 1200, 3);
    // Keep the sale fixture aligned with the larger gross used to test pool conservation.
    db.query("UPDATE orders SET unit_price_minor=100000,total_minor=100000 WHERE id='order-1'").run();
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-pool", "order-1", "commission:order-1", "EGP", 100_000, 1000, 500, 400, 100);

    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-a", "allocation-pool", "order-1", "merchant-2", "product-2", 49, "EGP", "held", "{}");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-a", "allocation-pool", "association", 51, "fractional_minor_unit_remainder");

    const totals = db.query(`
      SELECT a.association_pool_minor AS poolMinor,
        COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0) AS rewardsMinor,
        COALESCE((SELECT SUM(c.amount_minor) FROM commission_reserves c WHERE c.allocation_id=a.id AND c.bucket_key='association'),0) AS reservesMinor
      FROM commission_allocations a WHERE a.id=?
    `).get("allocation-pool") as {poolMinor:number;rewardsMinor:number;reservesMinor:number};

    expect(totals.rewardsMinor + totals.reservesMinor).toBe(totals.poolMinor);
    expect(totals).toEqual({poolMinor:100,rewardsMinor:49,reservesMinor:51});
  } finally {
    db.close();
  }
});

test("SQLite commission allocations preserve immutable financial facts and block payout states", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-immutable", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("UPDATE commission_allocations SET gross_minor=2000 WHERE id='allocation-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET commission_minor=20 WHERE id='allocation-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET status='payable' WHERE id='allocation-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET status='paid' WHERE id='allocation-immutable'").run()).toThrow();

    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status FROM commission_allocations WHERE id='allocation-immutable'").get())
      .toEqual({gross_minor:1000,commission_minor:10,project_share_minor:5,referral_share_minor:4,association_pool_minor:1,status:"pending"});
  } finally {
    db.close();
  }
});

test("SQLite association rewards cannot enter eligible or payout states prematurely", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Eligible Merchant", "merchant2@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-2", "merchant-2", "Matched Product", 1200, 3);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reward-state", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-state", "allocation-reward-state", "order-1", "merchant-2", "product-2", 1, "EGP", "held", "{}");

    for (const status of ["eligible", "payable", "paid"]) {
      expect(() => db.query("UPDATE association_pool_rewards SET status=? WHERE id='reward-state'").run(status)).toThrow();
    }
    expect(db.query("SELECT status,amount_minor FROM association_pool_rewards WHERE id='reward-state'").get())
      .toEqual({status:"held",amount_minor:1});
  } finally {
    db.close();
  }
});

test("SQLite reserve guards reject premature release and preserve financial amounts", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-held", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-held", "allocation-held", "association", 1, "held_for_review");

    expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-held'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET amount_minor=0 WHERE id='reserve-held'").run()).toThrow();
    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-held'").get()).toEqual({amount_minor:1,status:"reserved"});
  } finally {
    db.close();
  }
});

test("SQLite cancelled or reversed commission allocations cannot be reopened", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-terminal-cancelled", "order-1", "commission:terminal-cancelled", "EGP", 1000, 10, 5, 4, 1, "cancelled");
    expect(() => db.query("UPDATE commission_allocations SET status='pending' WHERE id='allocation-terminal-cancelled'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET status='held' WHERE id='allocation-terminal-cancelled'").run()).toThrow();

    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-terminal-reversed", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-terminal-reversed", "order-terminal-reversed", "commission:terminal-reversed", "EGP", 1000, 10, 5, 4, 1, "reversed");
    expect(() => db.query("UPDATE commission_allocations SET status='pending' WHERE id='allocation-terminal-reversed'").run()).toThrow();
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-terminal-cancelled'").get())
      .toEqual({status:"cancelled"});
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-terminal-reversed'").get())
      .toEqual({status:"reversed"});
  } finally {
    db.close();
  }
});

test("SQLite commission allocations enforce rounded 1% totals and exact share reconciliation", () => {
  const db = createMigratedDatabase();
  try {
    const insertAllocation = (id: string, gross: number, commission: number, project: number, referral: number, association: number) => {
      const orderId = "order-" + id;
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run(orderId, "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, gross, gross, "accepted");
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(id, orderId, "commission:" + id, "EGP", gross, commission, project, referral, association);
    };

    // 1000 minor units = EGP 10.00; 1% is 10 minor units.
    expect(() => insertAllocation("allocation-bad-rate", 1000, 9, 4, 3, 2)).toThrow();
    expect(() => insertAllocation("allocation-bad-share-sum", 1000, 10, 5, 3, 1)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations").get()).toEqual({count:0});

    // The schema rounds 1% to the nearest minor unit, with half-up behavior.
    expect(() => insertAllocation("allocation-below-half", 49, 0, 0, 0, 0)).not.toThrow();
    expect(() => insertAllocation("allocation-half-up", 50, 1, 1, 0, 0)).not.toThrow();
    expect(db.query("SELECT gross_minor,commission_minor FROM commission_allocations WHERE id='allocation-below-half'").get())
      .toEqual({gross_minor:49,commission_minor:0});
    expect(db.query("SELECT gross_minor,commission_minor FROM commission_allocations WHERE id='allocation-half-up'").get())
      .toEqual({gross_minor:50,commission_minor:1});
  } finally {
    db.close();
  }
});

test("SQLite commission allocations must match the order gross and currency", () => {
  const db = createMigratedDatabase();
  try {
    const insert = (id: string, currency: string, gross: number) =>
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(id, "order-1", "commission:" + id, currency, gross, 10, 5, 4, 1);

    expect(() => insert("allocation-wrong-gross", "EGP", 2000)).toThrow();
    expect(() => insert("allocation-wrong-currency", "USD", 1000)).toThrow();
    expect(() => insert("allocation-matching-order", "EGP", 1000)).not.toThrow();
    expect(db.query("SELECT gross_minor,currency FROM commission_allocations WHERE order_id='order-1'").get())
      .toEqual({gross_minor:1000,currency:"EGP"});
  } finally {
    db.close();
  }
});

test("SQLite commission allocations require an accepted order", () => {
  const db = createMigratedDatabase();
  try {
    const insertAllocation = (id: string, orderId: string) => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(id, orderId, `commission:${orderId}`, "EGP", 1000, 10, 5, 4, 1);

    db.query("UPDATE orders SET status='cancelled' WHERE id='order-1' AND status='accepted'").run();
    expect(() => insertAllocation("allocation-cancelled-order", "order-1")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-cancelled-order'").get()).toEqual({count:0});

    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='cancelled'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"cancelled"});
    expect(() => insertAllocation("allocation-fulfilled-order", "order-1")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});

test("SQLite association rewards and reserves cannot be rewritten or deleted", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Eligible Merchant", "merchant2@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-2", "merchant-2", "Matched Product", 1200, 3);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-append-only", "order-1", "commission:order-1", "EGP", 1000, 10, 4, 4, 2);
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-append-only", "allocation-append-only", "order-1", "merchant-2", "product-2", 1, "EGP", "held", "{}");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-append-only", "allocation-append-only", "association", 1, "held_for_review");

    expect(() => db.query("UPDATE association_pool_rewards SET amount_minor=0 WHERE id='reward-append-only'").run()).toThrow();
    expect(() => db.query("UPDATE association_pool_rewards SET merchant_id='merchant-1' WHERE id='reward-append-only'").run()).toThrow();
    expect(() => db.query("DELETE FROM association_pool_rewards WHERE id='reward-append-only'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_reserves WHERE id='reserve-append-only'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_allocations WHERE id='allocation-append-only'").run()).toThrow();

    expect(db.query("SELECT amount_minor,merchant_id,status FROM association_pool_rewards WHERE id='reward-append-only'").get())
      .toEqual({amount_minor:1,merchant_id:"merchant-2",status:"held"});
    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-append-only'").get())
      .toEqual({amount_minor:1,status:"reserved"});
    expect(db.query("SELECT gross_minor,commission_minor FROM commission_allocations WHERE id='allocation-append-only'").get())
      .toEqual({gross_minor:10_00,commission_minor:10});
  } finally {
    db.close();
  }
});

test("SQLite commission side effects stay blocked until the order is fulfilled", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-held-unfulfilled", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    const reserve = db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'no_verified_referral' WHERE EXISTS (SELECT 1 FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=? AND o.status='fulfilled')");
    const reserveResult = reserve.run("reserve-premature", "allocation-held-unfulfilled", 4, "allocation-held-unfulfilled");
    const event = db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'commission_allocated','test' WHERE EXISTS (SELECT 1 FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=? AND o.status='fulfilled')");
    const eventResult = event.run("event-premature", "order-1", "allocation-held-unfulfilled");

    expect(reserveResult.changes).toBe(0);
    expect(eventResult.changes).toBe(0);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-premature'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='event-premature'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});

test("SQLite order audit events cannot be rewritten or deleted", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
      .run("audit-append-only", "order-1", "reviewed", "Original audit fact", "merchant-1");

    expect(() => db.query("UPDATE order_events SET note='rewritten' WHERE id='audit-append-only'").run()).toThrow();
    expect(() => db.query("DELETE FROM order_events WHERE id='audit-append-only'").run()).toThrow();
    expect(db.query("SELECT event_type,note FROM order_events WHERE id='audit-append-only'").get())
      .toEqual({event_type:"reviewed",note:"Original audit fact"});
  } finally {
    db.close();
  }
});

test("SQLite fulfilled orders cannot be reopened into pending or accepted", () => {
  const db = createMigratedDatabase();
  try {
    // Fulfillment must first satisfy the ledger invariant enforced by migration 0006.
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reopen-guard", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();

    expect(() => db.query("UPDATE orders SET status='accepted' WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET status='pending' WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"fulfilled"});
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


test("SQLite cancellation rolls back referral status and inventory when its audit event cannot be written", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET referral_code='test-referral', commission_status='pending' WHERE id='order-1'").run();
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
      .run("fixed-cancel-event", "order-1", "created", "pre-existing event", "merchant-1");

    const cancelAtomically = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled test',? WHERE changes()=1")
        .run("fixed-cancel-event", "order-1", "merchant-1");
    });

    expect(() => cancelAtomically()).toThrow();
    expect(db.query("SELECT status,commission_status,referral_code FROM orders WHERE id='order-1'").get()).toEqual({
      status:"accepted",
      commission_status:"pending",
      referral_code:"test-referral",
    });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});


test("SQLite order creation rolls back inventory and order when creation audit fails", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO order_events (id,order_id,event_type,note) VALUES (?,?,?,?)")
      .run("fixed-create-event", "order-1", "created", "pre-existing event");

    const createOrderAtomically = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id='product-1' AND status='active' AND stock>=1").run();
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) SELECT ?, 'product-1','merchant-1','Test Customer','0000000000','Disposable test fixture',1,1000,1000,'EGP','pending' WHERE changes()=1")
        .run("order-create-rollback");
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','test order created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
        .run("fixed-create-event", "order-create-rollback", "order-create-rollback");
    });

    expect(() => createOrderAtomically()).toThrow();
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-create-rollback'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='fixed-create-event'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});



test("SQLite order creation leaves no order or audit event when stock reservation fails", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE products SET stock=0 WHERE id='product-1'").run();

    const createOrderAtomically = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id='product-1' AND status='active' AND stock>=1").run();
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) SELECT ?, 'product-1','merchant-1','Test Customer','0000000000','Disposable test fixture',1,1000,1000,'EGP','pending' WHERE changes()=1")
        .run("order-stock-unavailable");
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','test order created' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
        .run("event-stock-unavailable", "order-stock-unavailable", "order-stock-unavailable");
    });

    createOrderAtomically();
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({stock:0});
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-stock-unavailable'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='event-stock-unavailable'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});


test("SQLite fulfillment rolls back its allocation when the audit event fails", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO order_events (id,order_id,event_type,note) VALUES (?,?,?,?)")
      .run("fixed-fulfill-event", "order-1", "created", "pre-existing event");

    const fulfillAtomically = db.transaction(() => {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) SELECT ?,?,?,?,?,?,?,?,?, 'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id='order-1' AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id='order-1')")
        .run("allocation-fulfill-rollback", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id='order-1' AND id='allocation-fulfill-rollback')").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'commission_allocated','test fulfillment' WHERE EXISTS (SELECT 1 FROM orders WHERE id='order-1' AND status='fulfilled')")
        .run("fixed-fulfill-event", "order-1");
    });

    expect(() => fulfillAtomically()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"accepted"});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='fixed-fulfill-event'").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});


test("SQLite commission ledger keeps monetary facts immutable and blocks premature payout", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-ledger-guard", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "pending");

    expect(() => db.query("UPDATE commission_allocations SET commission_minor=11 WHERE id='allocation-ledger-guard'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET project_share_minor=6 WHERE id='allocation-ledger-guard'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET status='payable' WHERE id='allocation-ledger-guard'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET status='paid' WHERE id='allocation-ledger-guard'").run()).toThrow();
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status FROM commission_allocations WHERE id='allocation-ledger-guard'").get())
      .toEqual({gross_minor:1000,commission_minor:10,project_share_minor:5,referral_share_minor:4,association_pool_minor:1,status:"pending"});

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-premature-release", "allocation-ledger-guard", "referral", 4, "no_verified_referral", "released")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-premature-release'").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});


test("SQLite association rewards cannot be duplicated for the same order and merchant", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-reward-unique", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "pending");

    const insertReward = (rewardId: string) => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(rewardId, "allocation-reward-unique", "order-1", "merchant-1", "product-1", 1, "EGP", "pending", "test-only eligibility snapshot");

    insertReward("reward-first");
    expect(() => insertReward("reward-second")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE order_id='order-1' AND merchant_id='merchant-1'").get()).toEqual({count:1});
    expect(() => db.query("UPDATE association_pool_rewards SET amount_minor=2 WHERE order_id='order-1' AND merchant_id='merchant-1'").run()).toThrow();
    expect(db.query("SELECT amount_minor,status FROM association_pool_rewards WHERE order_id='order-1' AND merchant_id='merchant-1'").get()).toEqual({amount_minor:1,status:"pending"});
  } finally {
    db.close();
  }
});

test("SQLite order deletion cannot erase its append-only audit history", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
      .run("audit-parent-delete", "order-1", "reviewed", "Keep audit history", "merchant-1");

    expect(() => db.query("DELETE FROM orders WHERE id='order-1'").run()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"accepted"});
    expect(db.query("SELECT event_type,note FROM order_events WHERE id='audit-parent-delete'").get())
      .toEqual({event_type:"reviewed",note:"Keep audit history"});
  } finally {
    db.close();
  }
});


test("SQLite referral reserves cannot exceed the allocated referral share", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-referral-cap", "order-1", "commission:referral-cap", "EGP", 1000, 10, 5, 4, 1);

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-cap", "allocation-referral-cap", "referral", 4, "no_verified_referral");

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-over-cap", "allocation-referral-cap", "referral", 1, "held_for_review")).toThrow();
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-referral-cap' AND bucket_key='referral' AND status<>'reversed'").get())
      .toEqual({amount:4});
  } finally {
    db.close();
  }
});

test("SQLite reversed association reserves do not consume an already allocated pool", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Eligible Merchant", "merchant2@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-2", "merchant-2", "Matched Product", 1200, 3);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reversed-reserve-cap", "order-1", "commission:reversed-reserve-cap", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-full-association-cap", "allocation-reversed-reserve-cap", "order-1", "merchant-2", "product-2", 1, "EGP", "held", "{}");

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-reversed-association-cap", "allocation-reversed-reserve-cap", "association", 1, "held_for_review", "reversed");

    expect(db.query("SELECT amount_minor,status FROM association_pool_rewards WHERE id='reward-full-association-cap'").get())
      .toEqual({amount_minor:1,status:"held"});
    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-reversed-association-cap'").get())
      .toEqual({amount_minor:1,status:"reversed"});
  } finally {
    db.close();
  }
});


test("SQLite commission allocations require child ledger reconciliation before reversal", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-reconcile-reserve", "order-1", "commission:reconcile-reserve", "EGP", 1000, 10, 5, 4, 1, "held");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-reconcile-active", "allocation-reconcile-reserve", "referral", 4, "no_verified_referral", "reserved");

    expect(() => db.query("UPDATE commission_allocations SET status='reversed' WHERE id='allocation-reconcile-reserve'").run()).toThrow();
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reconcile-reserve'").get())
      .toEqual({status:"held"});

    db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reconcile-active'").run();
    db.query("UPDATE commission_allocations SET status='reversed' WHERE id='allocation-reconcile-reserve'").run();
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reconcile-reserve'").get())
      .toEqual({status:"reversed"});
  } finally {
    db.close();
  }
});

test("SQLite commission allocation cannot reverse while an association reward remains active", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Eligible Merchant", "merchant2@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-2", "merchant-2", "Matched Product", 1200, 3);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-reconcile-reward", "order-1", "commission:reconcile-reward", "EGP", 1000, 10, 5, 4, 1, "held");
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-reconcile-active", "allocation-reconcile-reward", "order-1", "merchant-2", "product-2", 1, "EGP", "held", "{}");

    expect(() => db.query("UPDATE commission_allocations SET status='cancelled' WHERE id='allocation-reconcile-reward'").run()).toThrow();
    db.query("UPDATE association_pool_rewards SET status='reversed' WHERE id='reward-reconcile-active'").run();
    db.query("UPDATE commission_allocations SET status='cancelled' WHERE id='allocation-reconcile-reward'").run();
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reconcile-reward'").get())
      .toEqual({status:"cancelled"});
  } finally {
    db.close();
  }
});


test("SQLite cancelled association rewards cannot be reopened", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-cancelled-reward-terminal", "order-1", "commission:cancelled-reward-terminal", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-cancelled-terminal", "allocation-cancelled-reward-terminal", "order-1", "merchant-1", "product-1", 1, "EGP", "cancelled", "{}");

    expect(() => db.query("UPDATE association_pool_rewards SET status='held' WHERE id='reward-cancelled-terminal'").run()).toThrow();
    db.query("UPDATE association_pool_rewards SET status='reversed' WHERE id='reward-cancelled-terminal'").run();
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-cancelled-terminal'").get())
      .toEqual({status:"reversed"});
  } finally {
    db.close();
  }
});

test("SQLite released commission reserves cannot be reopened", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-released-reserve-terminal", "order-1", "commission:released-reserve-terminal", "EGP", 1000, 10, 5, 4, 1);
    // Build a historical released row from a valid reserved row. This fixture bypasses
    // only the production release gate; the terminal-state guard remains enabled.
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-released-terminal", "allocation-released-reserve-terminal", "referral", 4, "no_verified_referral", "reserved");
    // Temporarily bypass the production release gate only to construct a historical
    // released row. This isolated in-memory database is closed at the end of the test,
    // so restoring that gate is unnecessary and avoids recreating production triggers.
    db.exec("DROP TRIGGER IF EXISTS trg_commission_reserves_no_release_update");
    expect(db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_reserves_no_release_update'").get())
      .toBeNull();
    db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-released-terminal'").run();
    // The terminal guard itself must remain the migration-created trigger.
    expect(db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_reserve_released_terminal'").get())
      .toEqual({name:"trg_commission_reserve_released_terminal"});

    expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='reserve-released-terminal'").run()).toThrow();
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-released-terminal'").get())
      .toEqual({status:"released"});
  } finally {
    db.close();
  }
});


test("SQLite soft-deleting a product hides it publicly but preserves historical order details", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL")
      .run("product-1", "merchant-1");

    expect(db.query("SELECT COUNT(*) AS count FROM products WHERE status='active' AND deleted_at IS NULL AND id='product-1'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT orders.id, orders.status, products.title AS product_title, orders.total_minor FROM orders JOIN products ON products.id=orders.product_id WHERE orders.id='order-1' AND orders.merchant_id='merchant-1'").get())
      .toEqual({ id: "order-1", status: "accepted", product_title: "Fixture Product", total_minor: 1000 });
  } finally {
    db.close();
  }
});


test("SQLite cancellation restores stock once even after the product is soft-deleted", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id='product-1' AND owner_id='merchant-1' AND deleted_at IS NULL").run();

    const cancel = () => db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted') AND EXISTS (SELECT 1 FROM products WHERE products.id=orders.product_id)")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
    })();

    cancel();
    cancel();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled" });
    expect(db.query("SELECT stock,status,deleted_at IS NOT NULL AS deleted FROM products WHERE id='product-1'").get())
      .toEqual({ stock: 6, status: "paused", deleted: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM products WHERE id='product-1' AND status='active' AND deleted_at IS NULL").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("SQLite platform commission is cancelled even when an order has no referral code", () => {
  const db = createMigratedDatabase();
  try {
    expect(db.query("SELECT commission_status FROM orders WHERE id='order-1'").get()).toEqual({ commission_status: "pending" });
    const result = db.query("UPDATE orders SET status='cancelled', commission_status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").run("order-1", "merchant-1");
    expect(result.changes).toBe(1);
    expect(db.query("SELECT status,commission_status,referral_code FROM orders WHERE id='order-1'").get()).toEqual({
      status: "cancelled",
      commission_status: "cancelled",
      referral_code: null,
    });
  } finally {
    db.close();
  }
});

test("SQLite platform commission becomes eligible on fulfillment without referral attribution", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-no-referral-fulfill", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    const result = db.query("UPDATE orders SET status='fulfilled', commission_status='eligible' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
      .run("order-1", "merchant-1", "allocation-no-referral-fulfill");
    expect(result.changes).toBe(1);
    expect(db.query("SELECT status,commission_status,referral_code FROM orders WHERE id='order-1'").get()).toEqual({
      status: "fulfilled",
      commission_status: "eligible",
      referral_code: null,
    });
  } finally {
    db.close();
  }
});
