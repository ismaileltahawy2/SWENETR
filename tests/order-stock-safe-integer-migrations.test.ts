import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }

  const approvedEgpDefinitionId = seedApprovedEgpCurrencyFixture(db);
  // These suites exercise commission/reserve or safe-integer invariants, not
  // currency registry enforcement; dedicated currency migration tests retain
  // coverage of these production guards.
  db.exec("DROP TRIGGER IF EXISTS trg_products_currency_definition_insert_guard; DROP TRIGGER IF EXISTS trg_orders_require_approved_currency_snapshot;");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("stock-bound-merchant", "Stock Bound Merchant", "stock-bound@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("stock-bound-customer", "Stock Bound Customer", "stock-bound-customer@example.invalid", "hash", "salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'EGP',2,?)")
    .run("stock-bound-product", "stock-bound-merchant", "Stock Bound Fixture", 100, 1, approvedEgpDefinitionId);
  db.query(`INSERT INTO orders (
    id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,
    quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
    currency_minor_unit_precision,currency_definition_version_id,status,commission_snapshot_required,
    commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
    commission_rate_basis_points,commission_payer_rule_version,commission_payer,
    commission_split_rule_version,commission_total_minor,buyer_commission_minor,
    seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
    referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,'EGP',2,?,'accepted',1,
    'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',
    250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',
    3,1,1,101,99,'registration-tree-v1-child-double-parent',
    'referral-distribution-v2-dual-vertical-independent-channels',
    'commission-destination-v2-project50-association10-horizontal20-vertical20')`).run(
      "stock-bound-order","stock-bound-product","stock-bound-merchant","stock-bound-customer","Fixture Customer","0000000000",
      "Test fixture",1,100,100,100,approvedEgpDefinitionId,
    );
  return db;
}

test("real commerce migrations reject stock overflow and preserve the prior stock value", () => {
  const db = createMigratedDatabase();
  try {
    const maxSafeInteger = Number.MAX_SAFE_INTEGER;
    db.query("UPDATE products SET stock=? WHERE id='stock-bound-product'").run(maxSafeInteger);
    expect(db.query("SELECT stock FROM products WHERE id='stock-bound-product'").get())
      .toEqual({ stock: maxSafeInteger });

    expect(() => db.query("UPDATE products SET stock=stock+1 WHERE id='stock-bound-product'").run())
      .toThrow(/product stock must be an exact safe integer/);
    expect(db.query("SELECT stock FROM products WHERE id='stock-bound-product'").get())
      .toEqual({ stock: maxSafeInteger });
  } finally {
    db.close();
  }
});

test("real commerce migrations reject unsafe order quantities and retain the accepted snapshot", () => {
  const db = createMigratedDatabase();
  try {
    const maxSafeInteger = Number.MAX_SAFE_INTEGER;
    expect(() => db.query("UPDATE orders SET quantity=? WHERE id='stock-bound-order'").run(maxSafeInteger + 1))
      .toThrow();
    expect(db.query("SELECT quantity,unit_price_minor,total_minor,status FROM orders WHERE id='stock-bound-order'").get())
      .toEqual({ quantity: 1, unit_price_minor: 100, total_minor: 100, status: "accepted" });
  } finally {
    db.close();
  }
});


test("real commerce migrations reject unsafe product prices without changing the saved price", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE products SET price_minor=? WHERE id='stock-bound-product'")
      .run(Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(db.query("SELECT price_minor FROM products WHERE id='stock-bound-product'").get())
      .toEqual({ price_minor: 100 });
  } finally {
    db.close();
  }
});

test("real commerce migrations reject unsafe commission ledger amounts without creating an allocation", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "unsafe-commission-allocation",
      "stock-bound-order",
      "commission:unsafe-commission-allocation",
      "EGP",
      100,
      Number.MAX_SAFE_INTEGER + 1,
      5,
      4,
      1,
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='unsafe-commission-allocation'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT status FROM orders WHERE id='stock-bound-order'").get())
      .toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});


test("real commerce migrations reject order arithmetic overflow without corrupting the accepted snapshot", () => {
  const db = createMigratedDatabase();
  try {
    const maxSafeInteger = Number.MAX_SAFE_INTEGER;

    // Exercise the arithmetic guard on a new invalid row. The accepted order is
    // intentionally immutable and must not be modified to manufacture overflow.
    expect(() => db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-arithmetic-overflow",
      "stock-bound-product",
      "stock-bound-merchant",
      "Fixture Customer",
      "0000000000",
      "Test fixture",
      2,
      maxSafeInteger,
      maxSafeInteger,
      "pending",
      maxSafeInteger,
    )).toThrow(/order total must equal quantity multiplied by unit price/);

    expect(db.query(
      "SELECT quantity,unit_price_minor,total_minor,status FROM orders WHERE id='stock-bound-order'",
    ).get()).toEqual({
      quantity: 1,
      unit_price_minor: 100,
      total_minor: 100,
      status: "accepted",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-arithmetic-overflow'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("real commerce migrations reject an unsafe reserve amount with the monetary guard", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      `INSERT INTO commission_allocations (
        id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,
        project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,
        transaction_referral_share_minor,rule_version,referral_channel_rule_version,
        referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
      ) VALUES (?,?,?,?,?,?,'commission-rate-v2-250bp',?,?,?,?,?,'commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent',
        'referral-distribution-v2-dual-vertical-independent-channels',
        'commission-destination-v2-project50-association10-horizontal20-vertical20')`,
    ).run("stock-bound-allocation", "stock-bound-order", "commission:stock-bound-order", "EGP", 100, 3, 1, 2, 0, 1, 1);

    expect(() => db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "unsafe-reserve-amount",
      "stock-bound-allocation",
      "referral",
      Number.MAX_SAFE_INTEGER + 1,
      "no_verified_referral",
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='unsafe-reserve-amount'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("real commerce migrations accept the exact safe-integer ceiling for product price and inventory", () => {
  const db = createMigratedDatabase();
  try {
    const maxSafeInteger = Number.MAX_SAFE_INTEGER;
    db.query("UPDATE products SET price_minor=?, stock=? WHERE id='stock-bound-product'")
      .run(maxSafeInteger, maxSafeInteger);
    expect(db.query("SELECT price_minor,stock FROM products WHERE id='stock-bound-product'").get())
      .toEqual({ price_minor: maxSafeInteger, stock: maxSafeInteger });
  } finally {
    db.close();
  }
});


test("real commerce migrations reject fractional money, inventory, and order quantities", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("UPDATE products SET price_minor=100.5 WHERE id='stock-bound-product'").run()).toThrow();
    expect(() => db.query("UPDATE products SET stock=1.5 WHERE id='stock-bound-product'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET quantity=1.5 WHERE id='stock-bound-order'").run()).toThrow();

    expect(db.query("SELECT price_minor,stock FROM products WHERE id='stock-bound-product'").get())
      .toEqual({ price_minor: 100, stock: 1 });
    expect(db.query("SELECT quantity,unit_price_minor,total_minor,status FROM orders WHERE id='stock-bound-order'").get())
      .toEqual({ quantity: 1, unit_price_minor: 100, total_minor: 100, status: "accepted" });
  } finally {
    db.close();
  }
});
