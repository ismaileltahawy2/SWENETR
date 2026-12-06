import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";
import { COMMISSION_RATE_RULE_VERSION, calculateCommissionMinor, calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";

type OrderFixtureOptions = {
  priceMinor?: number;
  referralCode?: string | null;
  canonicalProductId?: string | null;
  canonicalVerificationStatus?: "verified" | "unverified";
};
function applyCommissionRateMigration(db: Database) {
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const migration = readFileSync(join(migrationDir, "0133_versioned_commission_rate_rebuild.sql"), "utf8");
  applyTestMigration(db, "0133_versioned_commission_rate_rebuild.sql", migration);
}

function createMigratedDatabase(options: OrderFixtureOptions = {}) {
  const db = new Database(":memory:");
  const priceMinor = options.priceMinor ?? 1000;
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name < "0133_versioned_commission_rate_rebuild.sql")
    .sort();

  for (const file of files) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) applyTestMigration(db, file, migration);
  }
  // This suite's historical schema stops before 0133, but direct Association
  // writes must still exercise the latest stock/timestamped-identity guards.
  for (const file of [
    "0266_association_reward_positive_stock_guard.sql",
    "0267_association_reward_verified_timestamp_guard.sql",
  ]) {
    applyTestMigration(db, file, readFileSync(join(migrationDir, file), "utf8"));
  }

  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-1", "Test Merchant", "merchant@example.invalid", "test-hash", "test-salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-1", "Test Customer", "customer@example.invalid", "test-hash", "test-salt", "customer");
  if (options.canonicalProductId) {
    db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,?,?)")
      .run(
        options.canonicalProductId,
        "Fixture",
        "Product",
        "new",
        "fixture:" + options.canonicalProductId,
        options.canonicalVerificationStatus ?? "verified",
        options.canonicalVerificationStatus === "unverified" ? null : new Date().toISOString(),
      );
  }
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id) VALUES (?,?,?,?,?,?)")
    .run("product-1", "merchant-1", "Fixture Product", priceMinor, 5, options.canonicalProductId ?? null);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,canonical_product_id,referral_code,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-1", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, priceMinor, priceMinor, priceMinor, "EGP", options.canonicalProductId ?? null, options.referralCode ?? null, "accepted");

  return db;
}

function seedThreeFulfilledAssociationSales(
  db: Database,
  merchantId: string,
  productId: string,
  canonicalProductId: string,
  prefix: string,
) {
  for (let index = 1; index <= 3; index += 1) {
    const orderId = `${prefix}-sale-${index}`;
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,'accepted',?)")
      .run(orderId, productId, merchantId, `Association Buyer ${index}`, "01000000000", "Association fixture", 1, 10000, 10000, "EGP", canonicalProductId);
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(`${prefix}-allocation-${index}`, orderId, `${prefix}:commission:${index}`, "EGP", 10000, 100, 50, 40, 10);
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
  }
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

test("merchant-listed-price order fulfills only with commission allocated from the same sale basis", () => {
  const db = createMigratedDatabase();
  try {
    // The fixture creates the final merchant-listed price snapshot before the order exists.
    // SWENETR commission remains separate from the displayed sale price.

    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("merchant-listed-wrong-basis", "order-1", "commission:merchant-listed-wrong-basis", "EGP", 1010, 10, 5, 4, 1)).toThrow();

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("merchant-listed-correct-basis", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();

    expect(db.query("SELECT status,total_minor,commission_basis_minor FROM orders WHERE id='order-1'").get())
      .toEqual({ status: "fulfilled", total_minor: 1000, commission_basis_minor: 1000 });
    expect(db.query("SELECT gross_minor,commission_minor FROM commission_allocations WHERE order_id='order-1'").get())
      .toEqual({ gross_minor: 1000, commission_minor: 10 });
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

test("fulfillment sentinel rolls back every side effect when a retry loses allocation ownership", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-winner", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    const retry = db.transaction(() => {
      // This mirrors the handler's conditional allocation: the unique order allocation already exists,
      // so this retry inserts zero rows and must not claim fulfillment.
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-loser", "order-1", "commission:order-1-retry", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", "order-1");
      db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run("order-1", "merchant-1", "allocation-loser");
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',4,'no_verified_referral' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
        .run("reserve-loser", "allocation-loser", "allocation-loser");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','test retry',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
        .run("event-loser", "order-1", "merchant-1", "allocation-loser");
      // Match the production fail-closed sentinel: a conditional zero-row result must abort the batch.
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfillment_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=?)")
        .run("sentinel-loser", "merchant-1", "order-1", "merchant-1", "allocation-loser");
    });

    expect(() => retry()).toThrow(/NOT NULL constraint failed: order_events.order_id/);
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT id FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ id: "allocation-winner" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-loser'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id IN ('event-loser','sentinel-loser')").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("an unreconciled association pool triggers the final guard and rolls back fulfillment", () => {
  const db = createMigratedDatabase();
  try {
    const attempt = db.transaction(() => {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("allocation-unreconciled", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
        .run("referral-reserve-unreconciled", "allocation-unreconciled", "referral", 4, "held_for_review");
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
        .run("commission-event-unreconciled", "order-1", "commission_allocated", "fixture", "merchant-1");

      // Mirror the production final guard's association conservation condition.
      db.query(`
        INSERT INTO order_events (id,order_id,event_type,note,actor_user_id)
        SELECT ?,NULL,'fulfillment_guard','',?
        WHERE NOT EXISTS (
          SELECT 1 FROM orders o
          JOIN commission_allocations a ON a.order_id=o.id
          JOIN order_events e ON e.order_id=o.id AND e.event_type='commission_allocated'
          WHERE o.id='order-1' AND o.status='fulfilled'
            AND a.id='allocation-unreconciled'
            AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)
              = a.association_pool_minor
        )
      `).run("association-guard-unreconciled", "merchant-1");
    });

    expect(() => attempt()).toThrow(/NOT NULL constraint failed: order_events.order_id/);
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-unreconciled'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='referral-reserve-unreconciled'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='commission-event-unreconciled'").get()).toEqual({ count: 0 });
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

test("commercial order snapshot is immutable before commission allocation", () => {
  const db = createMigratedDatabase({ canonicalProductId: "canonical-unallocated-snapshot" });
  try {
    // No commission allocation exists yet: the original commercial facts must
    // still be frozen, while ordinary workflow fields remain independently managed.
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get())
      .toEqual({ count: 0 });

    const rejectedSnapshotRewrites = [
      "UPDATE orders SET quantity=2 WHERE id='order-1'",
      "UPDATE orders SET unit_price_minor=1200 WHERE id='order-1'",
      "UPDATE orders SET total_minor=1200 WHERE id='order-1'",
      "UPDATE orders SET currency='USD' WHERE id='order-1'",
      "UPDATE orders SET commission_basis_minor=900 WHERE id='order-1'",
      "UPDATE orders SET canonical_product_id=NULL WHERE id='order-1'",
      "UPDATE orders SET referral_code='late-referral' WHERE id='order-1'",
    ];
    for (const sql of rejectedSnapshotRewrites) {
      expect(() => db.query(sql).run()).toThrow();
    }

    expect(db.query("SELECT quantity,unit_price_minor,total_minor,currency,commission_basis_minor,canonical_product_id,referral_code FROM orders WHERE id='order-1'").get())
      .toEqual({
        quantity: 1,
        unit_price_minor: 1000,
        total_minor: 1000,
        currency: "EGP",
        commission_basis_minor: 1000,
        canonical_product_id: "canonical-unallocated-snapshot",
        referral_code: null,
      });

    // Workflow transitions are not commercial-snapshot fields.
    expect(() => db.query("UPDATE orders SET status='cancelled' WHERE id='order-1'").run()).not.toThrow();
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

    // Every payout-capable status must remain blocked until reviewed payout controls exist.
    for (const status of ["eligible", "payable", "paid"]) {
      expect(() => db.query("UPDATE commission_allocations SET status=? WHERE id='allocation-guard'").run(status)).toThrow();
      const guardedOrderId = `order-guard-insert-${status}`;
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run(guardedOrderId, "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
      expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run(`allocation-guard-insert-${status}`, guardedOrderId, `commission:guard-insert-${status}`, "EGP", 1000, 10, 5, 4, 1, status)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?").get(guardedOrderId)).toEqual({ count: 0 });
      expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-guard'").get()).toEqual({ status: "pending" });
    }

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-guard", "allocation-guard", "referral", 4, "no_verified_referral");
    expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-guard'").run()).toThrow();
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-guard'").get()).toEqual({ status: "reserved" });

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,'released')")
      .run("reserve-guard-insert", "allocation-guard", "association", 1, "no_eligible_merchants")).toThrow();
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,'reversed')")
      .run("reserve-guard-reversed-insert", "allocation-guard", "referral", 1, "held_for_review")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-guard'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("commission allocation writes reject the retired 50/40/10 split", () => {
  const db = createMigratedDatabase();
  try {
    applyCommissionRateMigration(db);
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-wrong-split", "order-1", "commission:wrong-split", "EGP", 1000, 10, 6, 3, 1))
      .toThrow(/new commission allocations must use the approved 250bp 50\/20\/20\/10 policy/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-wrong-split'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("database split guard matches deterministic 50/20/20/10 largest-remainder apportionment", () => {
  const db = createMigratedDatabase();
  try {
    applyCommissionRateMigration(db);
    for (let commissionMinor = 1; commissionMinor <= 10; commissionMinor += 1) {
      const grossMinor = commissionMinor * 40;
      const orderId = `order-split-rule-${commissionMinor}`;
      const feeMinor = calculateCommissionMinor(grossMinor);
      const allocation = calculateFixedCommissionComponents(feeMinor);
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .run(orderId, "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, grossMinor, grossMinor, "accepted", grossMinor);
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(`allocation-split-rule-${commissionMinor}`, orderId, `commission:split-rule-${commissionMinor}`, "EGP", grossMinor, allocation.commissionMinor, COMMISSION_RATE_RULE_VERSION, allocation.projectShareMinor, allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor, allocation.associationPoolMinor, allocation.referralTreeShareMinor, allocation.transactionReferralShareMinor, allocation.ruleVersion);
    }
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id LIKE 'allocation-split-rule-%'").get())
      .toEqual({ count: 10 });
  } finally {
    db.close();
  }
});

test("commission reserve reasons must match their financial buckets", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reserve-reason-bucket", "order-1", "commission:reserve-reason-bucket", "EGP", 1000, 10, 5, 4, 1);

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-mismatched-referral", "allocation-reserve-reason-bucket", "association", 1, "no_verified_referral")).toThrow(/commission reserve reason does not match its bucket/);
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-mismatched-association", "allocation-reserve-reason-bucket", "referral", 1, "no_eligible_merchants")).toThrow(/commission reserve reason does not match its bucket/);
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-mismatched-fractional", "allocation-reserve-reason-bucket", "referral", 1, "fractional_minor_unit_remainder")).toThrow(/commission reserve reason does not match its bucket/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-reserve-reason-bucket'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("zero-value commission reserves cannot squat on a unique ledger slot", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-positive-reserve", "order-1", "commission:positive-reserve", "EGP", 1000, 10, 5, 4, 1);
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-zero-value", "allocation-positive-reserve", "referral", 0, "no_verified_referral"))
      .toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-zero-value'").get())
      .toEqual({ count: 0 });

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-positive-after-zero-attempt", "allocation-positive-reserve", "referral", 1, "no_verified_referral");
    expect(db.query("SELECT amount_minor FROM commission_reserves WHERE allocation_id='allocation-positive-reserve' AND bucket_key='referral' AND reason='no_verified_referral'").get())
      .toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("reserve bucket caps prevent cumulative referral and Association over-allocation", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reserve-cap", "order-1", "commission:reserve-cap", "EGP", 1000, 10, 5, 4, 1);

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-first", "allocation-reserve-cap", "referral", 3, "no_verified_referral");
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-over-cap", "allocation-reserve-cap", "referral", 2, "held_for_review")).toThrow();

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-association-first", "allocation-reserve-cap", "association", 1, "no_eligible_merchants");
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-association-over-cap", "allocation-reserve-cap", "association", 1, "fractional_minor_unit_remainder")).toThrow();

    expect(db.query("SELECT bucket_key, SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-reserve-cap' GROUP BY bucket_key ORDER BY bucket_key").all())
      .toEqual([
        { bucket_key: "association", amount: 1 },
        { bucket_key: "referral", amount: 3 },
      ]);
  } finally {
    db.close();
  }
});

test("acceptance audit-event failure rolls back the order transition", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("accept-audit-order", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending");
    db.query("CREATE TRIGGER trg_test_reject_acceptance_event BEFORE INSERT ON order_events WHEN NEW.event_type='accepted' BEGIN SELECT RAISE(ABORT, 'simulated acceptance audit failure'); END").run();

    const accept = db.transaction(() => {
      db.query("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'")
        .run("accept-audit-order", "merchant-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
        .run("accept-event-failure", "accept-audit-order", "accepted", "acceptance test", "merchant-1");
    });

    expect(() => accept()).toThrow(/simulated acceptance audit failure/);
    expect(db.query("SELECT status FROM orders WHERE id='accept-audit-order'").get()).toEqual({ status: "pending" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='accept-audit-order' AND event_type='accepted'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("cancellation restores stock once and records one event", () => {
  const db = createMigratedDatabase({ referralCode: "ref-test" });
  try {
    // Model stock already reserved when the order was placed, with a referral awaiting fulfillment.
    db.query("UPDATE products SET stock=4 WHERE id='product-1'").run();
    db.query("UPDATE orders SET commission_status='pending' WHERE id='order-1'").run();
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

test("cancellation stock-restoration no-op rolls back the status transition", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE products SET stock=4 WHERE id='product-1'").run();
    db.query("CREATE TRIGGER trg_test_skip_cancellation_stock BEFORE UPDATE OF stock ON products WHEN OLD.id='product-1' BEGIN SELECT RAISE(IGNORE); END").run();

    const cancel = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled test',? WHERE changes()=1")
        .run("cancel-event-no-stock", "order-1", "merchant-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancellation_guard',NULL,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='cancelled') AND NOT EXISTS (SELECT 1 FROM order_events WHERE id=?)")
        .run("cancel-guard-no-stock", "order-1", "merchant-1", "order-1", "merchant-1", "cancel-event-no-stock");
    });

    expect(() => cancel()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 4 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='cancel-event-no-stock'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("cancellation audit-event failure rolls back order status and stock restoration", () => {
  const db = createMigratedDatabase({ referralCode: "ref-test" });
  try {
    db.query("UPDATE products SET stock=4 WHERE id='product-1'").run();
    db.query("UPDATE orders SET commission_status='pending' WHERE id='order-1'").run();
    db.query("CREATE TRIGGER trg_test_reject_cancellation_event BEFORE INSERT ON order_events WHEN NEW.event_type='cancelled' BEGIN SELECT RAISE(ABORT, 'simulated cancellation audit failure'); END").run();

    const cancel = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
        .run("cancel-event-failure", "order-1", "cancelled", "cancelled test", "merchant-1");
    });

    expect(() => cancel()).toThrow(/simulated cancellation audit failure/);
    expect(db.query("SELECT status,commission_status FROM orders WHERE id='order-1'").get())
      .toEqual({ status: "accepted", commission_status: "pending" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 4 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='order-1' AND event_type='cancelled'").get())
      .toEqual({ count: 0 });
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

test("Association suspension before reward write preserves the entire pool in reserve", () => {
  const db = createMigratedDatabase({ priceMinor: 10000, canonicalProductId: "canonical-1" });
  try {

    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-2", "Association Merchant", "association@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-2", "merchant-2", "Matched Product", 10000, 2, "canonical-1");

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-association-race", "order-1", "commission:association-race", "EGP", 10000, 100, 50, 40, 10);
     db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();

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
    const db = createMigratedDatabase({ canonicalProductId: "canonical-" + scenario });
    try {
      // The canonical identity and order snapshot are seeded together by the fixture.
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run("merchant-" + scenario, "Association Merchant", scenario + "@example.invalid", "test-hash", "test-salt", "merchant");
      db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
        .run("matched-" + scenario, "merchant-" + scenario, "Matched Product", 1000, 2, "canonical-" + scenario);
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("allocation-" + scenario, "order-1", "commission:" + scenario, "EGP", 1000, 10, 5, 4, 1);
       db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();

      if (scenario === "inactive_listing") {
        db.query("UPDATE products SET status='paused' WHERE id=?").run("matched-" + scenario);
      } else {
        db.query("UPDATE canonical_product_identities SET verification_status='held', verified_at=NULL WHERE id=?").run("canonical-" + scenario);
      }

      db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', ? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)")
        .run("reward-" + scenario, "allocation-" + scenario, "order-1", "merchant-" + scenario, "matched-" + scenario, 1, "EGP", JSON.stringify({ ruleVersion: "association-v1" }), "allocation-" + scenario, "merchant-" + scenario, "matched-" + scenario, "canonical-" + scenario, "merchant-1");

      expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id=?").get("allocation-" + scenario))
        .toEqual({ count: 0 });

      // The eligibility rule must hold even when a caller bypasses the
      // fulfillment query and attempts a direct ledger insert.
      expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("reward-direct-bypass-" + scenario, "allocation-" + scenario, "order-1", "merchant-" + scenario, "matched-" + scenario, 1, "EGP", "held", JSON.stringify({ ruleVersion: "association-v1" })))
        .toThrow(/Association reward requires complete timestamped canonical eligibility/);
      expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id=?").get("allocation-" + scenario))
        .toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});


test("Association rewards must match their allocation order and currency", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reward-consistency", "order-1", "commission:reward-consistency", "EGP", 1000, 10, 5, 4, 1);
     db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-reward-mismatch", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending");

    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-wrong-order", "allocation-reward-consistency", "order-reward-mismatch", "merchant-1", "product-1", 1, "EGP", "held", "{}"))
      .toThrow(/Association reward requires complete timestamped canonical eligibility/);
    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-wrong-currency", "allocation-reward-consistency", "order-1", "merchant-1", "product-1", 1, "USD", "held", "{}"))
      .toThrow(/Association reward requires complete timestamped canonical eligibility/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id='allocation-reward-consistency'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("zero-value Association rewards cannot occupy a merchant's unique reward slot", () => {
  const db = createMigratedDatabase({ canonicalProductId: "canonical-positive-reward" });
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-positive-reward", "Eligible Association Merchant", "positive-reward@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-positive-reward", "merchant-positive-reward", "Matched Product", 1000, 1, "canonical-positive-reward");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-positive-reward", "order-1", "commission:positive-reward", "EGP", 1000, 10, 5, 4, 1);
     db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();
    seedThreeFulfilledAssociationSales(db, "merchant-positive-reward", "product-positive-reward", "canonical-positive-reward", "positive-reward-eligibility");

    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-zero-value", "allocation-positive-reward", "order-1", "merchant-positive-reward", "product-positive-reward", 0, "EGP", "held", "{}"))
      .toThrow(/Association rewards must have a positive amount/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='reward-zero-value'").get())
      .toEqual({ count: 0 });

    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-positive-after-zero-attempt", "allocation-positive-reward", "order-1", "merchant-positive-reward", "product-positive-reward", 1, "EGP", "held", "{}");
    expect(db.query("SELECT amount_minor FROM association_pool_rewards WHERE id='reward-positive-after-zero-attempt'").get())
      .toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("Association reward snapshot persists eligibility facts from the guarded write", () => {
  const db = createMigratedDatabase({ canonicalProductId: "canonical-snapshot" });
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-snapshot", "Snapshot Merchant", "snapshot@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-snapshot", "merchant-snapshot", "Snapshot Product", 1000, 1, "canonical-snapshot");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-snapshot", "order-1", "commission:snapshot", "EGP", 1000, 10, 5, 4, 1);
     db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();
    seedThreeFulfilledAssociationSales(db, "merchant-snapshot", "product-snapshot", "canonical-snapshot", "snapshot-eligibility");

    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)")
      .run("reward-snapshot", "allocation-snapshot", "order-1", "merchant-snapshot", "product-snapshot", 1, "EGP", "merchant-snapshot", "product-snapshot", "canonical-snapshot", "merchant-1", "allocation-snapshot", "merchant-snapshot", "product-snapshot", "canonical-snapshot", "merchant-1");

    // Isolate the immutability assertion from the independent pool-cap guard;
    // restore the exact production trigger immediately after the attempted write.
    const associationPoolCap = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_pool_cap_update'",
    ).get() as { sql: string } | undefined;
    if (!associationPoolCap) throw new Error("Missing Association reward update pool-cap trigger");
    db.exec("DROP TRIGGER trg_association_reward_pool_cap_update");
    try {
      expect(() => db.query("UPDATE association_pool_rewards SET amount_minor=2 WHERE id='reward-snapshot'").run())
        .toThrow(/association reward financial facts are immutable/);
    } finally {
      db.exec(associationPoolCap.sql);
    }
    expect(() => db.query("UPDATE association_pool_rewards SET id='reward-snapshot-rewritten' WHERE id='reward-snapshot'").run())
      .toThrow(/Association reward identity is immutable/);
    expect(() => db.query("UPDATE association_pool_rewards SET created_at='2000-01-01 00:00:00' WHERE id='reward-snapshot'").run())
      .toThrow(/Association reward financial facts are immutable/);
    expect(() => db.query("UPDATE association_pool_rewards SET eligibility_snapshot='{}' WHERE id='reward-snapshot'").run())
      .toThrow(/association reward financial facts are immutable/);
    expect(() => db.query("UPDATE association_pool_rewards SET status='eligible' WHERE id='reward-snapshot'").run())
      .toThrow(/Association rewards remain held until payout controls exist/);
    for (const blockedStatus of ["payable", "paid"]) {
      expect(() => db.query("UPDATE association_pool_rewards SET status=? WHERE id='reward-snapshot'").run(blockedStatus))
        .toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
    }
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-snapshot'").get())
      .toEqual({ status: "held" });
    expect(() => db.query("DELETE FROM association_pool_rewards WHERE id='reward-snapshot'").run())
      .toThrow(/association reward ledger entries cannot be deleted/);
    expect(db.query("SELECT id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status FROM association_pool_rewards WHERE id='reward-snapshot'").get())
      .toEqual({
        id: "reward-snapshot",
        allocation_id: "allocation-snapshot",
        order_id: "order-1",
        merchant_id: "merchant-snapshot",
        matched_product_id: "product-snapshot",
        amount_minor: 1,
        currency: "EGP",
        status: "held",
      });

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

    expect(() => db.query("UPDATE association_pool_rewards SET status='reversed' WHERE id='reward-snapshot'").run())
      .toThrow(/Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist/);
    expect(() => db.query("UPDATE association_pool_rewards SET status='cancelled' WHERE id='reward-snapshot'").run())
      .toThrow(/Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist/);
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-snapshot'").get())
      .toEqual({ status: "held" });
    for (const blockedTerminalStatus of ["cancelled", "reversed"]) {
      const guardedOrderId = `order-unreviewed-reward-${blockedTerminalStatus}`;
      const guardedAllocationId = `allocation-unreviewed-reward-${blockedTerminalStatus}`;
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,canonical_product_id,status) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .run(guardedOrderId, "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 10000, 10000, "canonical-snapshot", "accepted");
      // The canonical identity is part of the immutable order snapshot at creation.
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(guardedAllocationId, guardedOrderId, `commission:unreviewed-reward-${blockedTerminalStatus}`, "EGP", 10000, 100, 50, 40, 10);
       db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(guardedOrderId);
      expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(`reward-unreviewed-${blockedTerminalStatus}`, guardedAllocationId, guardedOrderId, "merchant-snapshot", "product-snapshot", 1, "EGP", blockedTerminalStatus, "{}"))
        .toThrow(/Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist/);
      expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id=?")
        .get(`reward-unreviewed-${blockedTerminalStatus}`)).toEqual({ count: 0 });
    }

    // Reuse the migration-installed SQL after seeding a terminal row so this test
    // verifies the actual schema definition rather than a hand-maintained duplicate.
    const terminalGuardSql = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_rewards_terminal_status_immutable'").get() as { sql: string } | null;
    const reconciliationGuardSql = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_rewards_no_unreviewed_reconciliation_update'").get() as { sql: string } | null;
    if (!terminalGuardSql?.sql || !reconciliationGuardSql?.sql) {
      throw new Error("Missing Association reward terminal/reconciliation triggers");
    }
    db.query("DROP TRIGGER trg_association_rewards_no_unreviewed_reconciliation_update").run();
    db.query("DROP TRIGGER trg_association_rewards_terminal_status_immutable").run();
    db.query("UPDATE association_pool_rewards SET status='reversed' WHERE id='reward-snapshot'").run();
    db.exec(terminalGuardSql.sql);
    db.exec(reconciliationGuardSql.sql);
    // Isolate terminal immutability from the separate reconciliation entry guard.
    db.query("DROP TRIGGER trg_association_rewards_no_unreviewed_reconciliation_update").run();
    expect(() => db.query("UPDATE association_pool_rewards SET status='held' WHERE id='reward-snapshot'").run()).toThrow();
    expect(() => db.query("UPDATE association_pool_rewards SET status='cancelled' WHERE id='reward-snapshot'").run()).toThrow();
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-snapshot'").get())
      .toEqual({ status: "reversed" });

    // Also seed the other terminal outcome in isolation and verify it cannot reopen
    // or switch to the opposite terminal outcome.
    db.query("DROP TRIGGER trg_association_rewards_terminal_status_immutable").run();
    db.query("UPDATE association_pool_rewards SET status='cancelled' WHERE id='reward-snapshot'").run();
    db.exec(terminalGuardSql.sql);
    expect(() => db.query("UPDATE association_pool_rewards SET status='held' WHERE id='reward-snapshot'").run()).toThrow();
    expect(() => db.query("UPDATE association_pool_rewards SET status='reversed' WHERE id='reward-snapshot'").run()).toThrow();
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-snapshot'").get())
      .toEqual({ status: "cancelled" });
  } finally {
    db.close();
  }
});


test("duplicate reward writes preserve Association pool conservation", () => {
  const db = createMigratedDatabase({ priceMinor: 10000, canonicalProductId: "canonical-duplicate-reward" });
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-duplicate-reward", "Duplicate Reward Merchant", "duplicate-reward@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-duplicate-reward", "merchant-duplicate-reward", "Matched Product", 10000, 1, "canonical-duplicate-reward");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-duplicate-reward", "order-1", "commission:duplicate-reward", "EGP", 10000, 100, 50, 40, 10);
     db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();
    seedThreeFulfilledAssociationSales(db, "merchant-duplicate-reward", "product-duplicate-reward", "canonical-duplicate-reward", "duplicate-reward-eligibility");

    const insertReward = db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>?)");
    const args = ["reward-duplicate-first", "allocation-duplicate-reward", "order-1", "merchant-duplicate-reward", "product-duplicate-reward", 10, "EGP", "merchant-duplicate-reward", "product-duplicate-reward", "canonical-duplicate-reward", "merchant-1", "allocation-duplicate-reward", "merchant-duplicate-reward", "product-duplicate-reward", "canonical-duplicate-reward", "merchant-1"] as const;
    expect(insertReward.run(...args).changes).toBe(1);
    expect(() => insertReward.run("reward-duplicate-second", ...args.slice(1))).toThrow();

    const rewards = db.query("SELECT COALESCE(SUM(amount_minor),0) AS amount FROM association_pool_rewards WHERE allocation_id='allocation-duplicate-reward'").get() as { amount: number };
    expect(rewards.amount).toBe(10);
    // The pool ceiling is itself an immutable financial fact: it cannot be
    // lowered beneath already-accounted rewards to rewrite conservation history.
    expect(() => db.query("UPDATE commission_allocations SET association_pool_minor=9 WHERE id='allocation-duplicate-reward'").run()).toThrow();
    expect(db.query("SELECT association_pool_minor FROM commission_allocations WHERE id='allocation-duplicate-reward'").get())
      .toEqual({ association_pool_minor: 10 });

    // Rewards and reserves share the same Association pool; a full reward ledger
    // must leave no room for a further Association reserve.
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-after-full-association-reward", "allocation-duplicate-reward", "association", 1, "fractional_minor_unit_remainder")).toThrow();

    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-over-cap", "Over Cap Merchant", "over-cap@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-over-cap", "merchant-over-cap", "Over Cap Product", 10000, 1, "canonical-duplicate-reward");
    seedThreeFulfilledAssociationSales(db, "merchant-over-cap", "product-over-cap", "canonical-duplicate-reward", "over-cap-eligibility");
    const overCapRewardArgs = [...args] as (string | number)[];
    overCapRewardArgs[0] = "reward-association-over-cap";
    overCapRewardArgs[3] = "merchant-over-cap";
    overCapRewardArgs[4] = "product-over-cap";
    overCapRewardArgs[5] = 1;
    overCapRewardArgs[7] = "merchant-over-cap";
    overCapRewardArgs[8] = "product-over-cap";
    overCapRewardArgs[12] = "merchant-over-cap";
    overCapRewardArgs[13] = "product-over-cap";
    expect(() => insertReward.run(...overCapRewardArgs))
      .toThrow(/association reward exceeds remaining association pool/);
    expect(db.query("SELECT COALESCE(SUM(amount_minor),0) AS amount FROM association_pool_rewards WHERE allocation_id='allocation-duplicate-reward'").get())
      .toEqual({ amount: 10 });
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-association-over-cap", "allocation-duplicate-reward", "association", 1, "test_over_cap"))
      .toThrow(/association reserve exceeds remaining association pool/);
    expect(db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'fractional_minor_unit_remainder' FROM commission_allocations a WHERE a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)")
      .run("reserve-duplicate-reward", "allocation-duplicate-reward", "allocation-duplicate-reward").changes).toBe(0);
    expect(db.query("SELECT (SELECT COALESCE(SUM(amount_minor),0) FROM association_pool_rewards WHERE allocation_id='allocation-duplicate-reward') + (SELECT COALESCE(SUM(amount_minor),0) FROM commission_reserves WHERE allocation_id='allocation-duplicate-reward' AND bucket_key='association') AS accounted_minor").get())
      .toEqual({ accounted_minor: 10 });
  } finally {
    db.close();
  }
});


test("order placement rejects a stale price snapshot before reserving stock", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?)")
      .run("stale-price-product", "merchant-1", "Stale Price", 2500, "EGP", 2, "active");

    // The request read 2500 minor units, then the merchant changed the price before its write batch.
    const snapshot = { id: "stale-price-product", ownerId: "merchant-1", priceMinor: 2500, currency: "EGP", canonicalProductId: null };
    db.query("UPDATE products SET price_minor=3000 WHERE id=?").run(snapshot.id);

    const placeOrder = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=1 AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?")
        .run(snapshot.id, snapshot.ownerId, snapshot.priceMinor, snapshot.currency, snapshot.canonicalProductId);
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) SELECT ?,?,?,?,?,?,?,?,?,? WHERE changes()=1")
        .run("stale-price-order", snapshot.id, snapshot.ownerId, "Test Customer", "0000000000", "Disposable test fixture", 1, snapshot.priceMinor, snapshot.priceMinor, "pending");
    });

    placeOrder();
    expect(db.query("SELECT stock,price_minor FROM products WHERE id='stale-price-product'").get())
      .toEqual({ stock: 2, price_minor: 3000 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='stale-price-order'").get())
      .toEqual({ count: 0 });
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

    expect(placeOrder("last-unit-order-1")()).toBe(true);
    expect(placeOrder("last-unit-order-2")()).toBe(false);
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


test("fulfillment allocation rejects a stale canonical-product snapshot", () => {
  const db = createMigratedDatabase({ canonicalProductId: "canonical-changed-after-read", canonicalVerificationStatus: "unverified" });
  try {
    // The database contains the newer canonical identity while fulfillment retains
    // its older snapshot with a NULL canonical product.
    const snapshot = { canonicalProductId: null as string | null, referralCode: null as string | null };

    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=? AND canonical_product_id IS ? AND referral_code IS ?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)");
    expect(insertAllocation.run("stale-attribution-allocation", "order-1", "commission:stale-attribution", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", 1000, snapshot.canonicalProductId, snapshot.referralCode, "order-1").changes)
      .toBe(0);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT canonical_product_id FROM orders WHERE id='order-1'").get())
      .toEqual({ canonical_product_id: "canonical-changed-after-read" });
  } finally {
    db.close();
  }
});


test("a fulfilled order cannot receive a second commission allocation under a new idempotency key", () => {
  const db = createMigratedDatabase();
  try {
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    insertAllocation.run("allocation-first-attempt", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1);

    expect(() => insertAllocation.run(
      "allocation-retry-attempt", "order-1", "commission:order-1:retry", "EGP", 1000, 10, 5, 4, 1,
    )).toThrow();

    expect(db.query(
      "SELECT id,idempotency_key,status FROM commission_allocations WHERE order_id='order-1'",
    ).all()).toEqual([{
      id: "allocation-first-attempt",
      idempotency_key: "commission:order-1",
      status: "pending",
    }]);
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get())
      .toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});


test("allocated order attribution cannot be rewritten", () => {
  const db = createMigratedDatabase({ referralCode: "REFERRAL-ORIGINAL" });
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-attribution-immutable", "order-1", "commission:attribution-immutable", "EGP", 1000, 10, 5, 4, 1);

    const immutableUpdates = [
      "UPDATE orders SET referral_code='REFERRAL-REPLACED' WHERE id='order-1'",
      "UPDATE orders SET canonical_product_id='canonical-replaced' WHERE id='order-1'",
      "UPDATE orders SET total_minor=2000 WHERE id='order-1'",
      "UPDATE orders SET unit_price_minor=2000 WHERE id='order-1'",
      "UPDATE orders SET quantity=2 WHERE id='order-1'",
      "UPDATE orders SET currency='USD' WHERE id='order-1'",
      "UPDATE orders SET commission_basis_minor=2000 WHERE id='order-1'",
    ];
    for (const sql of immutableUpdates) {
      // Different database guards may reject different fields with distinct messages;
      // this test verifies the invariant (no rewrite), not trigger execution order.
      expect(() => db.query(sql).run()).toThrow();
    }

    expect(db.query("SELECT referral_code,canonical_product_id,total_minor,unit_price_minor,quantity,currency,commission_basis_minor FROM orders WHERE id='order-1'").get())
      .toEqual({
        referral_code: "REFERRAL-ORIGINAL",
        canonical_product_id: null,
        total_minor: 1000,
        unit_price_minor: 1000,
        quantity: 1,
        currency: "EGP",
        // Migration 0028 backfills legacy orders from total_minor; the failed
        // attempted rewrite above must leave that canonical basis unchanged.
        commission_basis_minor: 1000,
      });
  } finally {
    db.close();
  }
});


test("fulfillment allocation rejects a stale referral-code snapshot", () => {
  const db = createMigratedDatabase({ referralCode: "REFERRAL-CHANGED-AFTER-READ" });
  try {
    // The database has newer referral attribution than the snapshot held by fulfillment.
    const snapshot = { canonicalProductId: null as string | null, referralCode: null as string | null };

    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=? AND canonical_product_id IS ? AND referral_code IS ?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)");
    expect(insertAllocation.run("stale-referral-allocation", "order-1", "commission:stale-referral", "EGP", 1000, 10, 5, 4, 1, "order-1", "merchant-1", 1000, snapshot.canonicalProductId, snapshot.referralCode, "order-1").changes)
      .toBe(0);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT referral_code FROM orders WHERE id='order-1'").get())
      .toEqual({ referral_code: "REFERRAL-CHANGED-AFTER-READ" });
  } finally {
    db.close();
  }
});


test("fulfillment audit-event failure rolls back the order, allocation, and reserves", () => {
  const db = createMigratedDatabase();
  try {
    db.query("CREATE TRIGGER trg_test_reject_commission_event BEFORE INSERT ON order_events WHEN NEW.event_type='commission_allocated' BEGIN SELECT RAISE(ABORT, 'simulated fulfillment audit failure'); END").run();

    const fulfill = db.transaction(() => {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-audit-failure", "order-1", "commission:order-1", "EGP", 1000, 10, 5, 4, 1, "order-1", "order-1");
      db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE id='allocation-audit-failure')").run();
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT 'reserve-audit-failure',id,'referral',4,'no_verified_referral' FROM commission_allocations WHERE id='allocation-audit-failure'").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES ('event-audit-failure','order-1','commission_allocated','test fulfillment','merchant-1')").run();
    });

    expect(() => fulfill()).toThrow(/simulated fulfillment audit failure/);
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-audit-failure'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='commission_allocated'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("order event failure rolls back both order creation and stock reservation", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,?)")
      .run("rollback-event-product", "merchant-1", "Rollback Event", 2500, 1, "active");

    // Simulate an audit-event write failure after the stock claim and order insert.
    db.exec(`CREATE TRIGGER trg_test_reject_order_event
BEFORE INSERT ON order_events
BEGIN
  SELECT RAISE(ABORT, 'simulated audit event failure');
END;`);

    const attempt = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=1")
        .run("rollback-event-product");
      const claimed = db.query("SELECT changes() AS changed").get() as { changed: number };
      if (claimed.changed !== 1) throw new Error("stock unavailable");

      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run("rollback-event-order", "rollback-event-product", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 2500, 2500, "pending");
      db.query("INSERT INTO order_events (id,order_id,event_type,note) VALUES (?,?,?,?)")
        .run("rollback-event-entry", "rollback-event-order", "created", "Test order created");
    });

    expect(() => attempt()).toThrow(/simulated audit event failure/);
    expect(db.query("SELECT stock FROM products WHERE id='rollback-event-product'").get())
      .toEqual({ stock: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='rollback-event-order'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='rollback-event-entry'").get())
      .toEqual({ count: 0 });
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

test("commerce product, order, and commission currencies require uppercase three-letter codes", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE products SET currency='egp' WHERE id='product-1'").run())
      .toThrow(/currency must be a three-letter uppercase code/);
    // The immutable snapshot guard may reject this UPDATE before the currency trigger.
    // The exact currency-shape error is asserted on INSERT below.
    expect(() => db.query("UPDATE orders SET currency='egp' WHERE id='order-1'").run()).toThrow();
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-lowercase-currency", "order-1", "commission:lowercase-currency", "egp", 1000, 10, 5, 4, 1))
      .toThrow();
    expect(db.query("SELECT currency FROM products WHERE id='product-1'").get())
      .toEqual({ currency: "EGP" });
    expect(db.query("SELECT currency FROM orders WHERE id='order-1'").get())
      .toEqual({ currency: "EGP" });
  } finally {
    db.close();
  }
});


test("database currency shape guards reject malformed values on direct inserts", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock) VALUES (?,?,?,?,?,?)")
      .run("product-lowercase-currency", "merchant-1", "Bad Currency", 100, "egp", 1))
      .toThrow(/currency must be a three-letter uppercase code/);
    expect(() => db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("order-lowercase-currency", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "egp", "pending"))
      .toThrow(/currency must be a three-letter uppercase code/);
    expect(db.query("SELECT COUNT(*) AS count FROM products WHERE id='product-lowercase-currency'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-lowercase-currency'").get())
      .toEqual({ count: 0 });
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

test("a tiny Association pool with eligible merchants is reserved as a minor-unit remainder", () => {
  const db = createMigratedDatabase({ priceMinor: 550 });
  try {
    // A 550-unit merchant-listed price produces a 6-unit commission and a 1-unit Association share.
    // Two eligible merchants cannot each receive a whole minor unit from this pool.
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-tiny-association", "order-1", "commission:tiny-association", "EGP", 550, 6, 3, 2, 1);

    const expectedRewardCount = 0;
    const eligibleMerchantCount = 2;
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),CASE WHEN ?=1 THEN 'held_for_review' WHEN ?=0 THEN 'no_eligible_merchants' WHEN (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? THEN 'held_for_review' ELSE 'fractional_minor_unit_remainder' END FROM commission_allocations a WHERE a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)")
      .run("reserve-tiny-association", "allocation-tiny-association", 0, eligibleMerchantCount, expectedRewardCount, "allocation-tiny-association");

    expect(db.query("SELECT amount_minor,reason FROM commission_reserves WHERE id='reserve-tiny-association'").get())
      .toEqual({ amount_minor: 1, reason: "fractional_minor_unit_remainder" });
  } finally {
    db.close();
  }
});

test("commission reserves cannot be reversed before reviewed reconciliation controls exist and terminal states cannot reopen", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reserve-terminal", "order-1", "commission:reserve-terminal", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-reversed-terminal", "allocation-reserve-terminal", "referral", 4, "no_verified_referral");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-released-terminal", "allocation-reserve-terminal", "association", 1, "no_eligible_merchants");

    expect(() => db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reversed-terminal'").run()).toThrow();
    expect(db.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ status: "reserved", amount_minor: 4 });

    // Capture the exact migration-installed trigger definitions so this test verifies
    // production SQL rather than a second hand-maintained copy of those definitions.
    const triggerSql = (name: string) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing expected trigger: ${name}`);
      return row.sql;
    };
    const reversalGuardSql = triggerSql("trg_commission_reserves_no_unreviewed_reversal");
    const releaseGuardSql = triggerSql("trg_commission_reserves_no_release_update");
    const payoutReleaseGuardSql = triggerSql("trg_commission_reserves_no_unreviewed_release");
    const terminalGuardSql = triggerSql("trg_commission_reserves_terminal_status_immutable");

    db.query("DROP TRIGGER trg_commission_reserves_no_unreviewed_reversal").run();
    expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-released-terminal'").run())
      .toThrow(/cannot be released before reviewed payout controls exist/);

    db.query("DROP TRIGGER trg_commission_reserves_no_release_update").run();
    db.query("DROP TRIGGER trg_commission_reserves_no_unreviewed_release").run();
    db.query("DROP TRIGGER trg_commission_reserves_terminal_status_immutable").run();
    db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reversed-terminal'").run();
    db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-released-terminal'").run();
    db.exec(reversalGuardSql);
    db.exec(releaseGuardSql);
    db.exec(payoutReleaseGuardSql);
    db.exec(terminalGuardSql);
    // Isolate the terminal-state invariant: the release/reversal entry guards
    // must not be the reason these terminal-to-terminal/reopen attempts fail.
    db.query("DROP TRIGGER trg_commission_reserves_no_unreviewed_reversal").run();
    db.query("DROP TRIGGER trg_commission_reserves_no_release_update").run();
    db.query("DROP TRIGGER trg_commission_reserves_no_unreviewed_release").run();

    for (const [id, oppositeTerminalStatus] of [
      ["reserve-reversed-terminal", "released"],
      ["reserve-released-terminal", "reversed"],
    ] as const) {
      expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id=?").run(id)).toThrow();
      expect(() => db.query("UPDATE commission_reserves SET status=? WHERE id=?").run(oppositeTerminalStatus, id)).toThrow();
    }
    expect(db.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ status: "reversed", amount_minor: 4 });
    expect(db.query("SELECT status,amount_minor FROM commission_reserves WHERE id='reserve-released-terminal'").get())
      .toEqual({ status: "released", amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("commission allocation financial facts and pool caps cannot be rewritten or deleted", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-facts-immutable", "order-1", "commission:facts-immutable", "EGP", 1000, 10, 5, 4, 1);

    const createdAtBefore = db.query("SELECT created_at FROM commission_allocations WHERE id='allocation-facts-immutable'").get() as { created_at: string };
    expect(() => db.query("UPDATE commission_allocations SET id='allocation-facts-rewritten' WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET created_at='2000-01-01 00:00:00' WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET association_pool_minor=100 WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET commission_minor=20 WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET currency='USD' WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET referral_user_id='merchant-1' WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_allocations SET rule_version='commission-split-v2' WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_allocations WHERE id='allocation-facts-immutable'").run()).toThrow();
    expect(db.query("SELECT created_at FROM commission_allocations WHERE id='allocation-facts-immutable'").get()).toEqual(createdAtBefore);
    expect(db.query("SELECT id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,rule_version,status FROM commission_allocations WHERE id='allocation-facts-immutable'").get())
      .toEqual({
        id: "allocation-facts-immutable",
        order_id: "order-1",
        idempotency_key: "commission:facts-immutable",
        currency: "EGP",
        gross_minor: 1000,
        commission_minor: 10,
        project_share_minor: 5,
        referral_share_minor: 4,
        association_pool_minor: 1,
        referral_user_id: null,
        rule_version: "commission-split-v1-50-40-10",
        status: "pending",
      });
  } finally {
    db.close();
  }
});

test("commission reserve financial facts cannot be rewritten or deleted", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-reserve-immutable", "order-1", "commission:reserve-immutable", "EGP", 1000, 10, 5, 4, 1);
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-immutable", "allocation-reserve-immutable", "referral", 4, "no_verified_referral");
    const reserveBefore = db.query("SELECT id,allocation_id,bucket_key,amount_minor,reason,status,created_at FROM commission_reserves WHERE id='reserve-immutable'").get();

    expect(() => db.query("UPDATE commission_reserves SET amount_minor=3 WHERE id='reserve-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET id='reserve-immutable-rewritten' WHERE id='reserve-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET created_at='2000-01-01 00:00:00' WHERE id='reserve-immutable'").run()).toThrow();
    // Identity changes must be rejected regardless of which database guard fires first.
    expect(() => db.query("UPDATE commission_reserves SET allocation_id='missing-allocation' WHERE id='reserve-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET bucket_key='association' WHERE id='reserve-immutable'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET reason='held_for_review' WHERE id='reserve-immutable'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_reserves WHERE id='reserve-immutable'").run()).toThrow();
    expect(db.query("SELECT id,allocation_id,bucket_key,amount_minor,reason,status,created_at FROM commission_reserves WHERE id='reserve-immutable'").get())
      .toEqual(reserveBefore);
  } finally {
    db.close();
  }
});


test("Association reward insertion requires a fulfilled order", () => {
  const db = createMigratedDatabase({ canonicalProductId: "canonical-fulfillment-gate" });
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-fulfillment-gate", "Gate Merchant", "gate@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-fulfillment-gate", "merchant-fulfillment-gate", "Gate Product", 1000, 1, "canonical-fulfillment-gate");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-fulfillment-gate", "order-1", "commission:fulfillment-gate", "EGP", 1000, 10, 5, 4, 1);
    seedThreeFulfilledAssociationSales(db, "merchant-fulfillment-gate", "product-fulfillment-gate", "canonical-fulfillment-gate", "fulfillment-gate");

    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-before-fulfillment", "allocation-fulfillment-gate", "order-1", "merchant-fulfillment-gate", "product-fulfillment-gate", 1, "EGP", "held", "{}"))
      .toThrow(/Association reward requires complete timestamped canonical eligibility/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id='allocation-fulfillment-gate'").get())
      .toEqual({ count: 0 });

    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();
    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-after-fulfillment", "allocation-fulfillment-gate", "order-1", "merchant-fulfillment-gate", "product-fulfillment-gate", 1, "EGP", "held", "{}");
    expect(db.query("SELECT amount_minor FROM association_pool_rewards WHERE id='reward-after-fulfillment'").get())
      .toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});


test("commission reserves and ledger payout states remain blocked without reviewed controls", () => {
  const db = createMigratedDatabase({ canonicalProductId: "canonical-release-gate" });
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-release-gate", "Release Gate Merchant", "release-gate@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id) VALUES (?,?,?,?,?,'active',?)")
      .run("product-release-gate", "merchant-release-gate", "Release Gate Product", 1000, 1, "canonical-release-gate");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-release-gate", "order-1", "commission:release-gate", "EGP", 1000, 10, 5, 4, 1);
    seedThreeFulfilledAssociationSales(db, "merchant-release-gate", "product-release-gate", "canonical-release-gate", "release-gate");

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-release-gate", "allocation-release-gate", "referral", 4, "no_verified_referral");
    expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-release-gate'").run())
      .toThrow(/commission reserves cannot be released before reviewed payout controls exist/);
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-release-gate'").get())
      .toEqual({ status: "reserved" });
    for (const payoutStatus of ["payable", "paid"] as const) {
      expect(() => db.query("UPDATE commission_allocations SET status=? WHERE id='allocation-release-gate'").run(payoutStatus))
        .toThrow(/commission allocations cannot become payable or paid before reviewed payout controls exist/);
    }
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-release-gate'").get())
      .toEqual({ status: "pending" });
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-direct-paid", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted");
    for (const payoutStatus of ["payable", "paid"] as const) {
      expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run("allocation-direct-" + payoutStatus, "order-direct-paid", "commission:direct-" + payoutStatus, "EGP", 1000, 10, 5, 4, 1, payoutStatus))
        .toThrow(/commission allocations must be created pending and paid only through reviewed payout controls/);
      expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id=?").get("allocation-direct-" + payoutStatus))
        .toEqual({ count: 0 });
    }

    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1'").run();
    // Probe direct payout-state insertion while the allocation still has its full
    // association pool; otherwise pool conservation masks the payout-control guard.
    for (const payoutStatus of ["payable", "paid"] as const) {
      expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
        .run("reward-direct-" + payoutStatus + "-gate", "allocation-release-gate", "order-1", "merchant-release-gate", "product-release-gate", 1, "EGP", payoutStatus, "{}"))
        .toThrow(/Association rewards must be created held and paid only through reviewed payout controls/);
      expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id=?").get("reward-direct-" + payoutStatus + "-gate"))
        .toEqual({ count: 0 });
    }

    db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-release-gate", "allocation-release-gate", "order-1", "merchant-release-gate", "product-release-gate", 1, "EGP", "held", "{}");
    for (const payoutStatus of ["payable", "paid"] as const) {
      expect(() => db.query("UPDATE association_pool_rewards SET status=? WHERE id='reward-release-gate'").run(payoutStatus))
        .toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
    }
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id='reward-release-gate'").get())
      .toEqual({ status: "held" });
  } finally {
    db.close();
  }
});


test("commerce ledger rejects monetary integers beyond JavaScript's exact range", () => {
  const db = createMigratedDatabase();
  const unsafeMinor = Number.MAX_SAFE_INTEGER + 1;
  try {
    expect(() => db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock) VALUES (?,?,?,?,?,?)")
      .run("product-unsafe-minor", "merchant-1", "Unsafe Amount", unsafeMinor, "EGP", 1))
      .toThrow(/product price must be an exact safe integer in minor units/);
    expect(() => db.query("UPDATE products SET price_minor=? WHERE id='product-1'").run(unsafeMinor))
      .toThrow(/product price must be an exact safe integer in minor units/);
    // The immutable commercial-snapshot trigger can reject this UPDATE before
    // the monetary-range trigger; test the range guard directly with a new row.
    expect(() => db.query("UPDATE orders SET total_minor=?, commission_basis_minor=? WHERE id='order-1'").run(unsafeMinor, unsafeMinor))
      .toThrow();
    expect(() => db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("order-unsafe-minor", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, unsafeMinor, unsafeMinor, unsafeMinor, "EGP", "pending"))
      .toThrow(/order money fields must be exact safe integers in minor units/);
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("allocation-unsafe-minor", "order-1", "commission:unsafe-minor", "EGP", unsafeMinor, 0, 0, 0, 0))
      .toThrow(/commission allocation amounts must be exact safe integer minor-unit amounts/);
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-unsafe-minor", "missing-allocation", "referral", unsafeMinor, "no_verified_referral"))
      .toThrow();
    expect(() => db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("reward-unsafe-minor", "missing-allocation", "order-1", "merchant-1", "product-1", unsafeMinor, "EGP", "held", "{}"))
      .toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM products WHERE id='product-unsafe-minor'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-unsafe-minor'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("v2 referral settlement cannot commit while its reserve is unreclassified", () => {
  const db = createMigratedDatabase();
  try {
    db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,rule_version,
       referral_tree_share_minor,transaction_referral_share_minor)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        "allocation-settlement-gate",
        "order-1",
        "commission:settlement-gate",
        "EGP",
        1000,
        10,
        5,
        4,
        1,
        "commission-split-v2-50-20-20-10",
        2,
        2,
      );

    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-settlement-gate", "allocation-settlement-gate", "referral", 4, "held_for_review");

    db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot)
      VALUES (?,?,?,?,?,?,?)`)
      .run(
        "settlement-incomplete",
        "allocation-settlement-gate",
        "order-1",
        "reserve-settlement-gate",
        "settlement:incomplete",
        "EGP",
        "{\"verified\":false}",
      );

    expect(() => db.query(`UPDATE commission_referral_settlements
      SET status='committed',committed_at=datetime('now') WHERE id='settlement-incomplete'`).run())
      .toThrow(/referral settlement requires complete conserved held destinations/);
    expect(db.query("SELECT status,committed_at FROM commission_referral_settlements WHERE id='settlement-incomplete'").get())
      .toEqual({ status: "preparing", committed_at: null });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-settlement-gate'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 0, pending_minor: 0 });
  } finally {
    db.close();
  }
});


test("v2 referral settlement conserves a no-attribution reserve into Budget Surplus", () => {
  const db = createMigratedDatabase();
  try {
    db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,rule_version,
       referral_tree_share_minor,transaction_referral_share_minor)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        "allocation-surplus-settlement",
        "order-1",
        "commission:surplus-settlement",
        "EGP",
        1000,
        10,
        5,
        4,
        1,
        "commission-split-v2-50-20-20-10",
        2,
        2,
      );
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-surplus-settlement", "allocation-surplus-settlement", "referral", 4, "held_for_review");
    db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot)
      VALUES (?,?,?,?,?,?,?)`)
      .run(
        "settlement-surplus",
        "allocation-surplus-settlement",
        "order-1",
        "reserve-surplus-settlement",
        "settlement:surplus",
        "EGP",
        "{\"source\":\"no_referral_attribution\"}",
      );

    db.query(`INSERT INTO commission_reserve_reclassifications
      (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run("reclass-tree-surplus", "settlement-surplus", "allocation-surplus-settlement", "reserve-surplus-settlement", "referral_tree", "budget_surplus", "surplus-referral-settlement", 2, "EGP", "reclass:tree-surplus");
    db.query(`INSERT INTO commission_reserve_reclassifications
      (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run("reclass-transaction-surplus", "settlement-surplus", "allocation-surplus-settlement", "reserve-surplus-settlement", "transaction_referral", "budget_surplus", "surplus-referral-settlement", 2, "EGP", "reclass:transaction-surplus");

    db.query(`INSERT INTO budget_surplus_entries
      (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      VALUES (?,?, 'referral', ?, ?, 'no_referral_attribution', ?)`)
      .run("surplus-referral-settlement", "allocation-surplus-settlement", 4, "EGP", "surplus:referral-settlement");

    db.query(`UPDATE commission_referral_settlements
      SET status='committed',committed_at=datetime('now') WHERE id='settlement-surplus'`).run();

    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-surplus'").get())
      .toEqual({ status: "committed" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-surplus-settlement'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 4, pending_minor: 0 });
    expect(db.query("SELECT amount_minor,reason FROM budget_surplus_entries WHERE id='surplus-referral-settlement'").get())
      .toEqual({ amount_minor: 4, reason: "no_referral_attribution" });

    expect(() => db.query("UPDATE commission_referral_settlements SET attribution_snapshot='changed' WHERE id='settlement-surplus'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-surplus'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_reserve_reclassifications WHERE settlement_id='settlement-surplus'").run()).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-surplus'").get())
      .toEqual({ count: 2 });
    expect(() => db.query(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot)
      VALUES (?,?,?,?,?,?,?)`)
      .run("settlement-surplus-retry", "allocation-surplus-settlement", "order-1", "reserve-surplus-settlement", "settlement:surplus", "EGP", "{\"source\":\"no_referral_attribution\"}"))
      .toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id='allocation-surplus-settlement'").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


test("v2 referral settlement conserves mixed reward and Budget Surplus destinations", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("tree-beneficiary", "Tree Beneficiary", "tree-beneficiary@example.invalid", "test-hash", "test-salt", "customer");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-mixed-settlement", "order-1", "commission:mixed-settlement", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-mixed-settlement", "allocation-mixed-settlement", "referral", 4, "held_for_review");
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)")
      .run("settlement-mixed", "allocation-mixed-settlement", "order-1", "reserve-mixed-settlement", "settlement:mixed", "EGP", "{\"source\":\"partial_attribution\"}");

    db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-tree-reward", "settlement-mixed", "allocation-mixed-settlement", "reserve-mixed-settlement", "referral_tree", "referral_tree_reward", "tree-reward-mixed", 2, "EGP", "reclass:tree-reward-mixed");
    db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-transaction-surplus-mixed", "settlement-mixed", "allocation-mixed-settlement", "reserve-mixed-settlement", "transaction_referral", "budget_surplus", "surplus-mixed-settlement", 2, "EGP", "reclass:transaction-surplus-mixed");

    db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'held')")
      .run("tree-reward-mixed", "allocation-mixed-settlement", "order-1", "tree-beneficiary", "customer-1", 0, 2, "EGP", "referral-tree-v1-parent-half-child", "{}", "{\"verified\":true}");
    db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?, 'referral', ?, ?, 'no_referral_attribution', ?)")
      .run("surplus-mixed-settlement", "allocation-mixed-settlement", 2, "EGP", "surplus:mixed-settlement");

    db.query("UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-mixed'").run();

    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-mixed'").get())
      .toEqual({ status: "committed" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-mixed-settlement'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 4, pending_minor: 0 });
    expect(db.query("SELECT amount_minor,status FROM referral_tree_rewards WHERE id='tree-reward-mixed'").get())
      .toEqual({ amount_minor: 2, status: "held" });
    expect(db.query("SELECT amount_minor,reason FROM budget_surplus_entries WHERE id='surplus-mixed-settlement'").get())
      .toEqual({ amount_minor: 2, reason: "no_referral_attribution" });
  } finally {
    db.close();
  }
});


test("v2 referral settlement conserves both held reward destination types", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("tree-beneficiary-both", "Tree Beneficiary", "tree-beneficiary-both@example.invalid", "test-hash", "test-salt", "customer");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("reroute-merchant", "Reroute Merchant", "reroute-merchant@example.invalid", "test-hash", "test-salt", "merchant");

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-two-rewards", "order-1", "commission:two-rewards", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-two-rewards", "allocation-two-rewards", "referral", 4, "held_for_review");
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)")
      .run("settlement-two-rewards", "allocation-two-rewards", "order-1", "reserve-two-rewards", "settlement:two-rewards", "EGP", "{\"source\":\"verified_reward_destinations\"}");

    db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-tree-both", "settlement-two-rewards", "allocation-two-rewards", "reserve-two-rewards", "referral_tree", "referral_tree_reward", "tree-reward-both", 2, "EGP", "reclass:tree-both");
    db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-transaction-both", "settlement-two-rewards", "allocation-two-rewards", "reserve-two-rewards", "transaction_referral", "transaction_referral_reward", "transaction-reward-both", 2, "EGP", "reclass:transaction-both");

    db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'held')")
      .run("tree-reward-both", "allocation-two-rewards", "order-1", "tree-beneficiary-both", "customer-1", 0, 2, "EGP", "referral-tree-v1-parent-half-child", "{}", "{\"verified\":true}");
    db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,'held')")
      .run("transaction-reward-both", "allocation-two-rewards", "order-1", "merchant-1", "reroute-merchant", 2, "EGP", "transaction-referral-v1", "{\"verified\":true}");

    db.query("UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-two-rewards'").run();

    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-two-rewards'").get())
      .toEqual({ status: "committed" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-two-rewards'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 4, pending_minor: 0 });
    expect(db.query("SELECT amount_minor,status FROM referral_tree_rewards WHERE id='tree-reward-both'").get())
      .toEqual({ amount_minor: 2, status: "held" });
    expect(db.query("SELECT amount_minor,status FROM transaction_referral_rewards WHERE id='transaction-reward-both'").get())
      .toEqual({ amount_minor: 2, status: "held" });
  } finally {
    db.close();
  }
});

test("v2 referral settlement rolls back every destination when a later destination insert fails", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("tree-beneficiary-rollback", "Tree Beneficiary", "tree-beneficiary-rollback@example.invalid", "test-hash", "test-salt", "customer");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("reroute-merchant-rollback", "Reroute Merchant", "reroute-merchant-rollback@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-rollback-atomic", "order-1", "commission:rollback-atomic", "EGP", 1000, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-rollback-atomic", "allocation-rollback-atomic", "referral", 4, "held_for_review");
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)")
      .run("settlement-rollback-atomic", "allocation-rollback-atomic", "order-1", "reserve-rollback-atomic", "settlement:rollback-atomic", "EGP", "{\"source\":\"atomic_rollback_test\"}");

    const settleAttempt = db.transaction(() => {
      db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run("reclass-rollback-tree", "settlement-rollback-atomic", "allocation-rollback-atomic", "reserve-rollback-atomic", "referral_tree", "referral_tree_reward", "reward-rollback-tree", 2, "EGP", "reclass:rollback-tree");
      db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'held')")
        .run("reward-rollback-tree", "allocation-rollback-atomic", "order-1", "tree-beneficiary-rollback", "customer-1", 0, 2, "EGP", "referral-tree-v1-parent-half-child", "{}", "{\"verified\":true}");
      // Deliberately violate the beneficiary FK after the first destination has been written.
      db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,'held')")
        .run("reward-rollback-transaction", "allocation-rollback-atomic", "order-1", "missing-beneficiary", "reroute-merchant-rollback", 2, "EGP", "transaction-referral-v1", "{\"verified\":true}");
      db.query("UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-rollback-atomic'").run();
    });

    expect(() => settleAttempt()).toThrow();
    expect(db.query("SELECT status,committed_at FROM commission_referral_settlements WHERE id='settlement-rollback-atomic'").get())
      .toEqual({ status: "preparing", committed_at: null });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-rollback-atomic'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='reward-rollback-tree'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='reward-rollback-transaction'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-rollback-atomic'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 0, pending_minor: 0 });

    // A fresh, valid retry can reuse the rolled-back destination identifiers and consume the reserve once.
    // The ledger must reject mismatched component/destination pairs and currency drift.
    expect(() => db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-invalid-component", "settlement-rollback-atomic", "allocation-rollback-atomic", "reserve-rollback-atomic", "referral_tree", "transaction_referral_reward", "invalid-component-destination", 2, "EGP", "reclass:invalid-component")).toThrow();
    expect(() => db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-invalid-currency", "settlement-rollback-atomic", "allocation-rollback-atomic", "reserve-rollback-atomic", "referral_tree", "referral_tree_reward", "invalid-currency-destination", 2, "USD", "reclass:invalid-currency")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-rollback-atomic'").get())
      .toEqual({ count: 0 });

    const retryAfterRollback = db.transaction(() => {
      db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run("reclass-rollback-tree", "settlement-rollback-atomic", "allocation-rollback-atomic", "reserve-rollback-atomic", "referral_tree", "referral_tree_reward", "reward-rollback-tree", 2, "EGP", "reclass:rollback-tree");
      db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run("reclass-rollback-transaction", "settlement-rollback-atomic", "allocation-rollback-atomic", "reserve-rollback-atomic", "transaction_referral", "transaction_referral_reward", "reward-rollback-transaction", 2, "EGP", "reclass:rollback-transaction");
      db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'held')")
        .run("reward-rollback-tree", "allocation-rollback-atomic", "order-1", "tree-beneficiary-rollback", "customer-1", 0, 2, "EGP", "referral-tree-v1-parent-half-child", "{}", "{\"verified\":true}");
      db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,'held')")
        .run("reward-rollback-transaction", "allocation-rollback-atomic", "order-1", "merchant-1", "reroute-merchant-rollback", 2, "EGP", "transaction-referral-v1", "{\"verified\":true}");
      db.query("UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-rollback-atomic'").run();
    });
    expect(() => retryAfterRollback()).not.toThrow();
    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-rollback-atomic'").get())
      .toEqual({ status: "committed" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-rollback-atomic'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 4, pending_minor: 0 });
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id='reward-rollback-tree'").get())
      .toEqual({ status: "held" });
    expect(db.query("SELECT status FROM transaction_referral_rewards WHERE id='reward-rollback-transaction'").get())
      .toEqual({ status: "held" });
  } finally {
    db.close();
  }
});
