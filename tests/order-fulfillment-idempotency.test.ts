import { Database } from "bun:sqlite";
import { afterAll, expect, test } from "bun:test";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";

const TEST_TREE_RULE = "registration-tree-v1-child-double-parent";
const TEST_REFERRAL_DISTRIBUTION_POLICY = "referral-distribution-v2-dual-vertical-independent-channels";
const TEST_COMMISSION_DESTINATION_POLICY = "commission-destination-v2-project50-association10-horizontal20-vertical20";

const fixtureDirectory = mkdtempSync(join(tmpdir(), "swenetr-order-fulfillment-"));
const baselineDatabasePath = join(fixtureDirectory, "baseline.sqlite");
let nextDatabaseId = 0;

function buildMigratedBaseline(databasePath: string) {
  const db = new Database(databasePath);
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) applyTestMigration(db, file, migration);
  }

  const currencyDefinitionId = seedApprovedEgpCurrencyFixture(db);
  // Lifecycle tests seed a valid immutable currency and shared-payer snapshot;
  // dedicated currency migration suites independently exercise registry guards.
  db.exec("DROP TRIGGER IF EXISTS trg_products_currency_definition_insert_guard; DROP TRIGGER IF EXISTS trg_orders_require_approved_currency_snapshot;");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-1", "Test Merchant", "merchant@example.invalid", "test-hash", "test-salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'EGP',2,?)")
    .run("product-1", "merchant-1", "Fixture Product", 1000, 2, currencyDefinitionId);
  db.query(`
    INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
      currency_minor_unit_precision,currency_definition_version_id,status,
      commission_snapshot_required,commission_policy_version,commission_transaction_kind,
      commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
      commission_payer,commission_split_rule_version,commission_total_minor,
      buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
      referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
    ) VALUES (
      'order-1','product-1','merchant-1','Test Customer','0000000000','Disposable test fixture',
      1,1000,1000,1000,'EGP',2,?,'accepted',1,
      'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
      'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
      'commission-split-v2-50-20-20-10',25,13,12,1013,988,?,?,?
    )
  `).run(currencyDefinitionId, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);
  return db;
}
 
// Apply the full migration chain and common immutable fixtures once. Each test
// receives an isolated SQLite copy, preserving independent mutation semantics.
{
  const baseline = buildMigratedBaseline(baselineDatabasePath);
  baseline.close();
}

function createMigratedDatabase() {
  const databasePath = join(fixtureDirectory, `case-${++nextDatabaseId}.sqlite`);
  copyFileSync(baselineDatabasePath, databasePath);
  const db = new Database(databasePath);
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}

afterAll(() => rmSync(fixtureDirectory, { recursive: true, force: true }));


test("retrying fulfillment after success cannot duplicate commission or fulfillment event", () => {
  const db = createMigratedDatabase();
  try {
    const insertAllocation = db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
      SELECT ?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10',?,'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20'
      WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted')
        AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)
    `);
    const updateFulfilled = db.query(`
      UPDATE orders SET status='fulfilled'
      WHERE id=? AND merchant_id=? AND status='accepted'
        AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)
    `);

    // First attempt: allocate once, then transition the accepted order.
    insertAllocation.run("allocation-1", "order-1", "commission:order-1", "EGP", 1000, 25, 13, 10, 2, "referral-channel-v2-full-share-to-sole-verified-path", "order-1", "merchant-1", "order-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    updateFulfilled.run("order-1", "merchant-1", "allocation-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) VALUES (?,?,?,?,?)")
      .run("event-1", "order-1", "commission_allocated", "test event", "merchant-1");

    // Simulate a client retry after the first attempt succeeded.
    insertAllocation.run("allocation-2", "order-1", "commission:order-1:retry", "EGP", 1000, 25, 13, 10, 2, "referral-channel-v2-full-share-to-sole-verified-path", "order-1", "merchant-1", "order-1");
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

test("cancelling the same order twice restores stock exactly once and emits one event", () => {
  const db = createMigratedDatabase();
  try {
    // Model stock already reserved when this accepted order was placed.
    db.query("UPDATE products SET stock=1 WHERE id=?").run("product-1");
    // Mirror the production cancellation batch in a SQLite transaction.
    const cancel = db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
    const restore = db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1");
    const event = db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled in test',? WHERE changes()=1");

    db.exec("BEGIN IMMEDIATE");
    cancel.run("order-1", "merchant-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    restore.run("order-1", "order-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    event.run("cancel-event-1", "order-1", "merchant-1");
    db.exec("COMMIT");

    db.exec("BEGIN IMMEDIATE");
    cancel.run("order-1", "merchant-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });
    restore.run("order-1", "order-1");
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });
    event.run("cancel-event-2", "order-1", "merchant-1");
    db.exec("COMMIT");

    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 2 });
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "cancelled" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("cancellation and fulfillment are mutually exclusive in either order", () => {
  for (const firstAction of ["cancel", "fulfill"] as const) {
    const db = createMigratedDatabase();
    try {
      const cancel = () => db.query("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").run("order-1", "merchant-1");
      const allocate = () => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) SELECT ?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10','referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-race", "order-1", "commission:order-1", "EGP", 1000, 25, 13, 10, 2, "order-1", "merchant-1", "order-1");
      const fulfill = () => db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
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
        expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "fulfilled" });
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
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10',?,'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')")
      .run("allocation-cancel-guard", "order-1", "commission:order-1", "EGP", 1000, 25, 13, 10, 2, "referral-channel-v2-full-share-to-sole-verified-path");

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
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) SELECT ?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10','referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-rollback", "order-1", "commission:order-1", "EGP", 1000, 25, 13, 10, 2, "order-1", "merchant-1", "order-1");
      db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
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
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) SELECT ?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10','referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-guard", "order-1", "commission:order-1", "EGP", 1000, 25, 13, 10, 2, "order-1", "merchant-1", "order-1");
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
        .run("reserve-referral-guard", "allocation-guard", "referral", 4, "no_verified_referral");
      db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
        .run("reserve-association-guard", "allocation-guard", "association", 1, "no_eligible_merchants");
      db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run("order-1", "merchant-1", "allocation-guard");
      // Same sentinel invariant as the production batch: fail the transaction if either side is missing.
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfillment_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=?)")
        .run("guard-event", "merchant-1", "order-1", "merchant-1", "allocation-guard");
    });

    expect(() => attempt()).toThrow(/NOT NULL constraint failed: order_events.order_id/);
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-guard' AND bucket_key='referral'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-guard' AND bucket_key='association'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("cancellation stock-overflow failure rolls back the order transition and audit event", () => {
  const db = createMigratedDatabase();
  try {
    const maxSafeStock = Number.MAX_SAFE_INTEGER;
    db.query("UPDATE products SET stock=? WHERE id='product-1'").run(maxSafeStock);

    const attempt = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled in test',? WHERE changes()=1")
        .run("cancel-overflow-event", "order-1", "merchant-1");
    });

    expect(() => attempt()).toThrow(/product stock must be an exact safe integer/);
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get())
      .toEqual({ status: "accepted" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get())
      .toEqual({ stock: maxSafeStock });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='cancel-overflow-event'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("accepted order commercial snapshot cannot be rewritten before commission allocation", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "UPDATE orders SET unit_price_minor=900,total_minor=900,commission_basis_minor=900 WHERE id='order-1'",
    ).run()).toThrow(/merchant-listed order gross and currency snapshots are immutable|order commercial snapshot is immutable/);

    expect(() => db.query(
      "UPDATE orders SET referral_code='rewritten-referral' WHERE id='order-1'",
    ).run()).toThrow(/merchant-listed order gross and currency snapshots are immutable|order commercial snapshot is immutable/);

    // Every field that determines the sale or its attribution is immutable,
    // not only the displayed price. Each attempted rewrite must fail atomically.
    const forbiddenSnapshotUpdates = [
      "UPDATE orders SET product_id='rewritten-product' WHERE id='order-1'",
      "UPDATE orders SET merchant_id='rewritten-merchant' WHERE id='order-1'",
      "UPDATE orders SET quantity=2 WHERE id='order-1'",
      "UPDATE orders SET currency='USD' WHERE id='order-1'",
      "UPDATE orders SET canonical_product_id='rewritten-canonical-product' WHERE id='order-1'",
    ];
    for (const sql of forbiddenSnapshotUpdates) {
      expect(() => db.exec(sql)).toThrow(/merchant-listed order gross and currency snapshots are immutable|order commercial snapshot is immutable/);
    }

    expect(db.query(
      "SELECT product_id,merchant_id,quantity,unit_price_minor,total_minor,currency,commission_basis_minor,canonical_product_id,referral_code,status FROM orders WHERE id='order-1'",
    ).get()).toEqual({
      product_id: "product-1",
      merchant_id: "merchant-1",
      quantity: 1,
      unit_price_minor: 1000,
      total_minor: 1000,
      currency: "EGP",
      commission_basis_minor: 1000,
      canonical_product_id: null,
      referral_code: null,
      status: "accepted",
    });
  } finally {
    db.close();
  }
});

test("stale pre-read price snapshot cannot create a commission allocation", () => {
  const db = createMigratedDatabase();
  try {
    // An accepted order's commercial snapshot is immutable. Represent the newer
    // persisted sale as a separate valid order while this allocation attempt retains
    // the stale 1000-minor-unit pre-read.
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-stale-price", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 900, 900, "accepted");
    expect(db.query("SELECT commission_basis_minor FROM orders WHERE id='order-stale-price'").get())
      .toEqual({ commission_basis_minor: 900 });

    // Match the production allocation guard: all monetary and identity facts from
    // the pre-read must still match at write time.
    const result = db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
      SELECT ?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10',?,'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20'
      WHERE EXISTS (
        SELECT 1 FROM orders
        WHERE id=? AND merchant_id=? AND status='accepted'
          AND commission_basis_minor=?
      )
      AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)
    `).run(
      "allocation-stale-snapshot", "order-stale-price", "commission:order-stale-price", "EGP",
      1000, 25, 13, 10, 2, "referral-channel-v2-full-share-to-sole-verified-path", "order-stale-price", "merchant-1", 1000, "order-stale-price",
    );

    expect(result.changes).toBe(0);
    expect(db.query("SELECT status FROM orders WHERE id='order-stale-price'").get())
      .toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-stale-price'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("stale referral attribution cannot create a commission allocation", () => {
  const db = createMigratedDatabase();
  try {
    // The API pre-read saw no referral code, but the persisted accepted order
    // already has attribution. Keep the immutable snapshot intact and model the
    // mismatch by using a separate order created with that attribution.
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,referral_code) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("order-stale-referral", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "accepted", "new-referral-code");
    expect(db.query("SELECT referral_code FROM orders WHERE id='order-stale-referral'").get())
      .toEqual({ referral_code: "new-referral-code" });

    const result = db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
      SELECT ?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10',?,'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20'
      WHERE EXISTS (
        SELECT 1 FROM orders
        WHERE id=? AND merchant_id=? AND status='accepted'
          AND commission_basis_minor=? AND canonical_product_id IS ? AND referral_code IS ?
      )
      AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)
    `).run(
      "allocation-stale-referral", "order-stale-referral", "commission:order-stale-referral", "EGP",
      1000, 25, 13, 10, 2, "referral-channel-v2-full-share-to-sole-verified-path", "order-stale-referral", "merchant-1", 1000, null, null, "order-stale-referral",
    );

    expect(result.changes).toBe(0);
    expect(db.query("SELECT status FROM orders WHERE id='order-stale-referral'").get())
      .toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-stale-referral'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("allocated order commercial snapshot remains immutable while workflow status can advance", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10',?,'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')",
    ).run(
      "allocation-immutable-snapshot",
      "order-1",
      "commission:order-1",
      "EGP",
      1000,
      25,
      13,
      10,
      2,
      "referral-channel-v2-full-share-to-sole-verified-path",
    );

    expect(() => db.query(
      "UPDATE orders SET referral_code='rewritten-referral' WHERE id='order-1'",
    ).run()).toThrow(/merchant-listed order gross and currency snapshots are immutable|order commercial snapshot is immutable/);

    expect(() => db.query(
      "UPDATE orders SET unit_price_minor=900,total_minor=900,commission_basis_minor=900 WHERE id='order-1'",
    ).run()).toThrow();

    const forbiddenAllocatedSnapshotUpdates = [
      "UPDATE orders SET product_id='rewritten-product' WHERE id='order-1'",
      "UPDATE orders SET merchant_id='rewritten-merchant' WHERE id='order-1'",
      "UPDATE orders SET quantity=2 WHERE id='order-1'",
      "UPDATE orders SET currency='USD' WHERE id='order-1'",
      "UPDATE orders SET canonical_product_id='rewritten-canonical-product' WHERE id='order-1'",
    ];
    for (const sql of forbiddenAllocatedSnapshotUpdates) {
      expect(() => db.exec(sql)).toThrow();
    }

    expect(db.query(
      "SELECT product_id,merchant_id,quantity,referral_code,unit_price_minor,total_minor,currency,canonical_product_id,commission_basis_minor,status FROM orders WHERE id='order-1'",
    ).get()).toEqual({
      product_id: "product-1",
      merchant_id: "merchant-1",
      quantity: 1,
      referral_code: null,
      unit_price_minor: 1000,
      total_minor: 1000,
      currency: "EGP",
      canonical_product_id: null,
      commission_basis_minor: 1000,
      status: "accepted",
    });

    // The financial snapshot is frozen, but normal order lifecycle transitions
    // must remain available after a valid allocation.
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-1' AND status='accepted'").run();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get())
      .toEqual({ status: "fulfilled" });
  } finally {
    db.close();
  }
});

test("missing cancellation audit event aborts the whole cancellation transaction", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE products SET stock=1 WHERE id='product-1'").run();
    db.exec("CREATE TRIGGER suppress_cancellation_event BEFORE INSERT ON order_events WHEN NEW.event_type='cancelled' BEGIN SELECT RAISE(IGNORE); END");

    const attempt = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
        .run("order-1", "merchant-1");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-1", "order-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','cancelled in test',? WHERE changes()=1")
        .run("cancel-event-suppressed", "order-1", "merchant-1");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancellation_guard',NULL,? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='cancelled' WHERE o.id=? AND o.merchant_id=? AND o.status='cancelled')")
        .run("cancel-guard", "order-1", "merchant-1", "cancel-event-suppressed", "order-1", "merchant-1");
    });
    expect(() => attempt()).toThrow();

    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT stock FROM products WHERE id='product-1'").get()).toEqual({ stock: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='cancelled'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("missing acceptance audit event rolls back the order status transition", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-acceptance-guard", "product-1", "merchant-1", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending");
    db.exec("CREATE TRIGGER suppress_acceptance_event BEFORE INSERT ON order_events WHEN NEW.event_type='accepted' BEGIN SELECT RAISE(IGNORE); END");

    const attempt = db.transaction(() => {
      db.query("UPDATE orders SET status='accepted' WHERE id='order-acceptance-guard' AND merchant_id='merchant-1' AND status='pending'").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT 'accept-event','order-acceptance-guard','accepted','accepted in test','merchant-1' WHERE changes()=1").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT 'acceptance-guard','order-acceptance-guard','acceptance_guard',NULL,'merchant-1' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id='accept-event' AND e.event_type='accepted' WHERE o.id='order-acceptance-guard' AND o.merchant_id='merchant-1' AND o.status='accepted')").run();
    });

    expect(() => attempt()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-acceptance-guard'").get()).toEqual({ status: "pending" });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-acceptance-guard' AND event_type='accepted'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("missing commission allocation audit event aborts the entire fulfillment transaction", () => {
  const db = createMigratedDatabase();
  try {
    db.exec("CREATE TRIGGER suppress_commission_allocation_event BEFORE INSERT ON order_events WHEN NEW.event_type='commission_allocated' BEGIN SELECT RAISE(IGNORE); END");
    const attempt = db.transaction(() => {
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) SELECT ?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,5,5,'commission-split-v2-50-20-20-10','referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted') AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("allocation-missing-event", "order-1", "commission:order-1", "EGP", 1000, 25, 13, 10, 2, "order-1", "merchant-1", "order-1");
      db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run("order-1", "merchant-1", "allocation-missing-event");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','allocation recorded',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)")
        .run("commission-event-missing", "order-1", "merchant-1", "allocation-missing-event");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'fulfillment_guard',NULL,? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN order_events e ON e.order_id=o.id AND e.id='commission-event-missing' AND e.event_type='commission_allocated' WHERE o.id='order-1' AND o.merchant_id='merchant-1' AND o.status='fulfilled' AND a.id='allocation-missing-event')")
        .run("fulfillment-audit-guard", "order-1", "merchant-1");
    });

    expect(() => attempt()).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({ status: "accepted" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-1'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-1' AND event_type='commission_allocated'").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

