import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture, installLegacyV4OrderFixtureTrigger } from "./helpers/apply-test-migration";

function createMigratedDatabase(stopBeforeMigration?: string) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    if (file === stopBeforeMigration) break;
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) applyTestMigration(db, file, migration);
  }

  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("merchant-reserve-test", "Reserve Test Merchant", "reserve-merchant@example.invalid", "test-hash", "test-salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-reserve-test", "Reserve Test Customer", "reserve-customer@example.invalid", "test-hash", "test-salt", "customer");
  const currencyRegistryExists = db.query("SELECT 1 AS found FROM sqlite_schema WHERE type='table' AND name='currency_definition_registry_current'").get();
  let approvedEgpDefinitionId: string | null = null;
  if (currencyRegistryExists) {
    approvedEgpDefinitionId = seedApprovedEgpCurrencyFixture(db);
    installLegacyV4OrderFixtureTrigger(db);
  }
  // These suites exercise commission/reserve or safe-integer invariants, not
  // currency registry enforcement; dedicated currency migration tests retain
  // coverage of these production guards.
  db.exec("DROP TRIGGER IF EXISTS trg_products_currency_definition_insert_guard; DROP TRIGGER IF EXISTS trg_orders_require_approved_currency_snapshot;");
  const productCurrencyColumns = new Set((db.query("PRAGMA table_info(products)").all() as Array<{ name:string }>).map(row=>row.name));
  if (productCurrencyColumns.has("currency_minor_unit_precision") && productCurrencyColumns.has("currency_definition_version_id") && approvedEgpDefinitionId) {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'EGP',2,?)")
      .run("product-reserve-test", "merchant-reserve-test", "Reserve Fixture", 1000, 5, approvedEgpDefinitionId);
  } else {
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
      .run("product-reserve-test", "merchant-reserve-test", "Reserve Fixture", 1000, 5);
  }
  const orderColumns = new Set((db.query("PRAGMA table_info(orders)").all() as Array<{ name: string }>).map(row => row.name));
  const hasCurrencySnapshot = orderColumns.has("currency_minor_unit_precision") && orderColumns.has("currency_definition_version_id");
  const orderPolicyColumns = ["referral_tree_rule_version", "referral_distribution_policy_version", "commission_destination_policy_version"]
    .filter(column => orderColumns.has(column));
  const orderPolicyValues = orderPolicyColumns.map(column => column === "referral_tree_rule_version"
    ? "registration-tree-v1-child-double-parent"
    : column === "referral_distribution_policy_version"
      ? "referral-distribution-v2-dual-vertical-independent-channels"
      : "commission-destination-v2-project50-association10-horizontal20-vertical20");
  if (hasCurrencySnapshot) {
    const reserveCurrency = db.query("SELECT currency_minor_unit_precision,currency_definition_version_id FROM products WHERE id='product-reserve-test'").get() as { currency_minor_unit_precision: number; currency_definition_version_id: string };
    const baseColumns = [
      "id","idempotency_key","product_id","merchant_id","customer_user_id","customer_name","customer_phone","delivery_address","quantity",
      "unit_price_minor","total_minor","commission_basis_minor","currency","currency_minor_unit_precision",
      "currency_definition_version_id","status","commission_snapshot_required","commission_policy_version",
      "commission_transaction_kind","commission_rate_rule_version","commission_rate_basis_points",
      "commission_payer_rule_version","commission_payer","commission_split_rule_version",
      "commission_total_minor","buyer_commission_minor","seller_commission_minor","buyer_payable_total_minor","seller_net_minor",
      "commission_payer_tahawy_rule_version","commission_total_tahawy","buyer_commission_tahawy",
      "seller_commission_tahawy","budget_surplus_remainder_tahawy",
      "commission_payer_tahawy_snapshot_json","commission_payer_tahawy_snapshot_sha256",
      ...orderPolicyColumns,
    ];
    const payerSnapshotJson = JSON.stringify({
      schemaVersion:1,
      payerRuleVersion:"commission-payer-v3-equal-125bp-tahawy",
      lineId:"test-current-v5-fixture:order-reserve-test",
      merchantId:"merchant-reserve-test",
      unitPriceMinor:1000,
      quantity:1,
      grossMinor:1000,
      currency:"EGP",
      currencyMinorUnitPrecision:reserveCurrency.currency_minor_unit_precision,
      currencyDefinitionVersionId:reserveCurrency.currency_definition_version_id,
      commissionTahawy:"2500000000",
      buyerCommissionTahawy:"1250000000",
      sellerCommissionTahawy:"1250000000",
      budgetSurplusRemainderTahawy:"0",
    });
    const payerSnapshotSha256 = createHash("sha256").update(payerSnapshotJson).digest("hex");
    const baseValues: unknown[] = [
      "order-reserve-test","test-current-v5-fixture:order-reserve-test","product-reserve-test","merchant-reserve-test","customer-reserve-test","Test Customer",
      "0000000000","Disposable test fixture",1,1000,1000,1000,"EGP",
      reserveCurrency.currency_minor_unit_precision,reserveCurrency.currency_definition_version_id,"accepted",1,
      "commission-policy-v5-ordinary-250bp-shared-payers","ordinary_sale","commission-rate-v2-250bp",250,
      "commission-payer-v2-shared-125bp","shared","commission-split-v2-50-20-20-10",25,12,12,1012,988,
      "commission-payer-v3-equal-125bp-tahawy","2500000000","1250000000","1250000000","0",
      payerSnapshotJson,
      payerSnapshotSha256,...orderPolicyValues,
    ];
    db.query(`INSERT INTO orders (${baseColumns.join(",")}) VALUES (${baseColumns.map(() => "?").join(",")})`)
      .run(...baseValues);
  } else if (orderColumns.has("commission_snapshot_required")) {
    const baseColumns = [
      "id","product_id","merchant_id","customer_user_id","customer_name","customer_phone","delivery_address","quantity",
      "unit_price_minor","total_minor","currency","commission_basis_minor","status","commission_snapshot_required",
      "commission_policy_version","commission_transaction_kind","commission_rate_rule_version",
      "commission_rate_basis_points","commission_payer_rule_version","commission_payer",
      "commission_split_rule_version","commission_total_minor","buyer_commission_minor",
      "seller_commission_minor","buyer_payable_total_minor","seller_net_minor",
      ...orderPolicyColumns,
    ];
    const baseValues: unknown[] = [
      "order-reserve-test","product-reserve-test","merchant-reserve-test","customer-reserve-test","Test Customer",
      "0000000000","Disposable test fixture",1,1000,1000,"EGP",1000,"accepted",1,
      "commission-policy-v4-ordinary-250bp-buyer-pays","ordinary_sale","commission-rate-v2-250bp",
      250,"commission-payer-v1-buyer-full-fee","buyer","commission-split-v2-50-20-20-10",
      25,25,0,1025,1000,...orderPolicyValues,
    ];
    db.query(`INSERT INTO orders (${baseColumns.join(",")}) VALUES (${baseColumns.map(() => "?").join(",")})`)
      .run(...baseValues);
  } else {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("order-reserve-test", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, 1000, "accepted");
  }
  const allocationPolicyColumns = ["referral_tree_rule_version", "referral_distribution_policy_version", "commission_destination_policy_version"]
    .filter(column => new Set((db.query("PRAGMA table_info(commission_allocations)").all() as Array<{name:string}>).map(row=>row.name)).has(column));
  const allocationPolicyValues = allocationPolicyColumns.map(column =>
    (db.query(`SELECT ${column} FROM orders WHERE id='order-reserve-test'`).get() as Record<string,string|null> | null)?.[column] ?? null);
  const allocationColumns = [
    "id","order_id","idempotency_key","currency","gross_minor","commission_minor",
    "commission_rate_rule_version","project_share_minor","referral_share_minor","association_pool_minor",
    "rule_version","referral_tree_share_minor","transaction_referral_share_minor","referral_channel_rule_version",
    ...allocationPolicyColumns,
  ];
  const allocationValues = [
    "allocation-reserve-test","order-reserve-test","commission:reserve-test","EGP",1000,25,
    "commission-rate-v2-250bp",13,10,2,"commission-split-v2-50-20-20-10",5,5,
    "referral-channel-v2-full-share-to-sole-verified-path",...allocationPolicyValues,
  ];
  db.query(`INSERT INTO commission_allocations (${allocationColumns.join(",")}) VALUES (${allocationColumns.map(() => "?").join(",")})`)
    .run(...allocationValues);

  return db;
}


function createEligibleAssociationRewardDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) applyTestMigration(db, file, migration);
  }

  const approvedEgpDefinitionId = seedApprovedEgpCurrencyFixture(db);
  installLegacyV4OrderFixtureTrigger(db);
  // Association ledger tests use pre-launch historical fulfilled-order fixtures;
  // their focus is pool eligibility, not the separate fulfillment launch guard.
  db.exec("DROP TRIGGER IF EXISTS trg_orders_fulfillment_requires_buyer_commission_snapshot; DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_buyer_paid_snapshot; DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_matching_buyer_paid_snapshot;");
  // Currency registry enforcement is covered by dedicated migration tests.
  db.exec("DROP TRIGGER IF EXISTS trg_products_currency_definition_insert_guard; DROP TRIGGER IF EXISTS trg_orders_require_approved_currency_snapshot;");
  const insertUser = db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)");
  insertUser.run("merchant-reserve-test", "Reserve Test Merchant", "reserve-merchant@example.invalid", "test-hash", "test-salt", "merchant");
  insertUser.run("customer-reserve-test", "Reserve Test Customer", "reserve-customer@example.invalid", "test-hash", "test-salt", "customer");
  insertUser.run("association-eligible-merchant", "Eligible Association Merchant", "association-eligible@example.invalid", "test-hash", "test-salt", "merchant");

  db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,?,?)")
    .run("association-canonical-product", "Fixture Brand", "Fixture Model", "new", "fixture-brand-model-new", "verified", "2026-10-25T00:00:00Z");

  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id,status,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,'active','EGP',2,?)")
    .run("product-reserve-test", "merchant-reserve-test", "Reserve Fixture", 2000, 5, "association-canonical-product", approvedEgpDefinitionId);
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id,status,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,'active','EGP',2,?)")
    .run("association-eligible-product", "association-eligible-merchant", "Matching Association Listing", 2000, 5, "association-canonical-product", approvedEgpDefinitionId);

  const allocationPolicyColumns = ["referral_distribution_policy_version", "commission_destination_policy_version"]
    .filter(column => new Set((db.query("PRAGMA table_info(commission_allocations)").all() as Array<{name:string}>).map(row=>row.name)).has(column));
  const insertFixtureAllocation = (
    allocationId: string,
    orderId: string,
    grossMinor: number,
    commissionMinor: number,
    projectShareMinor: number,
    referralShareMinor: number,
    associationPoolMinor: number,
    verticalShareMinor: number,
    horizontalShareMinor: number,
  ) => {
    const orderPolicy = allocationPolicyColumns.length > 0
      ? db.query(`SELECT ${allocationPolicyColumns.join(",")} FROM orders WHERE id=?`).get(orderId) as Record<string,string|null> | null
      : null;
    if (allocationPolicyColumns.length > 0
      && (!orderPolicy || allocationPolicyColumns.some(column => !orderPolicy[column]))) {
      throw new Error(`Association fixture order ${orderId} is missing immutable commission policy snapshots`);
    }
    const columns = [
      "id","order_id","idempotency_key","currency","gross_minor","commission_minor",
      "commission_rate_rule_version","project_share_minor","referral_share_minor","association_pool_minor",
      "rule_version","referral_tree_share_minor","transaction_referral_share_minor","referral_channel_rule_version",
      ...allocationPolicyColumns,
    ];
    const values: unknown[] = [
      allocationId,orderId,`commission:${orderId}`,"EGP",grossMinor,commissionMinor,
      "commission-rate-v2-250bp",projectShareMinor,referralShareMinor,associationPoolMinor,
      "commission-split-v2-50-20-20-10",verticalShareMinor,horizontalShareMinor,
      "referral-channel-v2-full-share-to-sole-verified-path",
      ...allocationPolicyColumns.map(column => orderPolicy?.[column] ?? null),
    ];
    db.query(`INSERT INTO commission_allocations (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`)
      .run(...values);
  };

  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("order-reserve-test", "product-reserve-test", "merchant-reserve-test", "customer-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 2000, 2000, 2000, "pending", "association-canonical-product");

  // Association rewards are eligible only after the receiving merchant has
  // three completed sales of this exact verified canonical product.
  for (let index = 1; index <= 3; index += 1) {
    const saleOrderId = `association-eligible-sale-${index}`;
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(saleOrderId, "association-eligible-product", "association-eligible-merchant", "customer-reserve-test", `Customer ${index}`, "0000000000", "Test Address", 1, 2000, 2000, 2000, "pending", "association-canonical-product");
    db.query("UPDATE orders SET status='accepted' WHERE id=?").run(saleOrderId);
    insertFixtureAllocation(`allocation-${saleOrderId}`,saleOrderId,2000,50,25,20,5,10,10);
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(saleOrderId);
  }
  db.query("UPDATE orders SET status='accepted' WHERE id='order-reserve-test'").run();
  // Fulfillment is guarded by the ledger invariant, so seed its allocation first.
  insertFixtureAllocation("allocation-reserve-test","order-reserve-test",2000,50,25,20,5,10,10);
  db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-test'").run();

  return db;
}
const releaseGuard = `CREATE TRIGGER trg_commission_reserves_no_release_update
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'released'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be released before verified eligibility and reconciliation');
END;`;

test("commission allocation rejects gross and currency mismatches with accepted orders", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-gross-mismatch", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-currency-mismatch", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");

    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')");
    expect(() => insertAllocation.run("allocation-wrong-gross", "order-gross-mismatch", "commission:wrong-gross", "EGP", 1001, 10, 5, 4, 1)).toThrow();
    expect(() => insertAllocation.run("allocation-wrong-currency", "order-currency-mismatch", "commission:wrong-currency", "USD", 1000, 10, 5, 4, 1)).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('allocation-wrong-gross','allocation-wrong-currency')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("released and reversed commission reserves cannot leave terminal states", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-released-terminal", "allocation-reserve-test", "referral", 4, "no_verified_referral");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-reversed-terminal", "allocation-reserve-test", "association", 1, "held_for_review");

    // Seed the terminal state without weakening the production trigger beyond this fixture.
    db.exec("DROP TRIGGER IF EXISTS trg_commission_reserves_no_release_update");
    db.exec("DROP TRIGGER trg_commission_reserves_no_unreviewed_release");
    try {
      db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-released-terminal'").run();
    } finally {
      db.exec(releaseGuard);
      db.exec(`CREATE TRIGGER trg_commission_reserves_no_unreviewed_release
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'released' AND OLD.status <> 'released'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be released before reviewed payout controls exist');
END;`);
    }

    // The production guard must reject reversals until a reviewed workflow exists.
    expect(() => db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reversed-terminal'").run())
      .toThrow(/cannot be reversed before reviewed reconciliation controls exist/);
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ status: "reserved" });

    // Isolate the terminal-state trigger test by bypassing only the new reversal gate
    // while seeding an already-reversed historical row, then restore the gate.
    db.exec("DROP TRIGGER trg_commission_reserves_no_unreviewed_reversal");
    try {
      db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-reversed-terminal'").run();
    } finally {
      db.exec(`CREATE TRIGGER trg_commission_reserves_no_unreviewed_reversal
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'reversed' AND OLD.status <> 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be reversed before reviewed reconciliation controls exist');
END;`);
    }

    expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='reserve-released-terminal'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='reversed' WHERE id='reserve-released-terminal'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='reserved' WHERE id='reserve-reversed-terminal'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET status='released' WHERE id='reserve-reversed-terminal'").run()).toThrow();

    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-released-terminal'").get())
      .toEqual({ status: "released" });
    expect(db.query("SELECT status FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ status: "reversed" });

    // Terminal ledger facts must remain immutable even when the proposed values
    // are otherwise valid (positive amounts and a reason not rejected by bucket guards).
    for (const id of ["reserve-released-terminal", "reserve-reversed-terminal"]) {
      // The pre-existing append-only financial-facts guard rejects edits in all
      // statuses; terminal rows are explicitly covered here as reconciliation evidence.
      expect(() => db.query("UPDATE commission_reserves SET amount_minor=2 WHERE id=?").run(id)).toThrow();
      expect(() => db.query("UPDATE commission_reserves SET reason='manual_review' WHERE id=?").run(id)).toThrow();
    }
    expect(db.query("SELECT amount_minor,reason,status FROM commission_reserves WHERE id='reserve-released-terminal'").get())
      .toEqual({ amount_minor: 4, reason: "no_verified_referral", status: "released" });
    expect(db.query("SELECT amount_minor,reason,status FROM commission_reserves WHERE id='reserve-reversed-terminal'").get())
      .toEqual({ amount_minor: 1, reason: "held_for_review", status: "reversed" });
  } finally {
    db.close();
  }
});

test("commission allocations cannot be inserted directly into terminal states", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-direct-terminal-allocation", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,status,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')");
    expect(() => insertAllocation.run("allocation-direct-cancelled", "order-direct-terminal-allocation", "commission:direct-cancelled", "EGP", 400, 10, 5, 4, 1, 2, 2, "cancelled"))
      .toThrow(/commission allocations cannot be created in a terminal status/);
    expect(() => insertAllocation.run("allocation-direct-reversed", "order-direct-terminal-allocation", "commission:direct-reversed", "EGP", 400, 10, 5, 4, 1, 2, 2, "reversed"))
      .toThrow(/commission allocations cannot be created in a terminal status/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('allocation-direct-cancelled','allocation-direct-reversed')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission allocation cancellation and reversal require reviewed reconciliation", () => {
  const db = createMigratedDatabase();
  try {
    for (const status of ["cancelled", "reversed"]) {
      expect(() => db.query("UPDATE commission_allocations SET status=? WHERE id='allocation-reserve-test'").run(status))
        .toThrow(/commission allocations cannot be cancelled or reversed before reviewed reconciliation controls exist/);
      expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'").get())
        .toEqual({ status: "pending" });
    }
  } finally {
    db.close();
  }
});

test("cancelled and reversed commission allocations cannot reopen", () => {
  const db = createMigratedDatabase();
  try {
    const terminalGuard = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_terminal_status_immutable'").get() as { sql: string } | null;
    const reconciliationGuard = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_no_unreviewed_reconciliation_update'").get() as { sql: string } | null;
    if (!terminalGuard?.sql || !reconciliationGuard?.sql) throw new Error("Missing commission allocation terminal/reconciliation trigger");

    db.exec("DROP TRIGGER trg_commission_allocations_terminal_status_immutable");
    db.exec("DROP TRIGGER trg_commission_allocations_no_unreviewed_reconciliation_update");
    db.query("UPDATE commission_allocations SET status='cancelled' WHERE id='allocation-reserve-test'").run();
    db.exec(terminalGuard.sql);
    db.exec(reconciliationGuard.sql);
    expect(() => db.query("UPDATE commission_allocations SET status='pending' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(() => db.query("UPDATE commission_allocations SET status='reversed' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'").get())
      .toEqual({ status: "cancelled" });

    db.exec("DROP TRIGGER trg_commission_allocations_terminal_status_immutable");
    db.exec("DROP TRIGGER trg_commission_allocations_no_unreviewed_reconciliation_update");
    db.query("UPDATE commission_allocations SET status='reversed' WHERE id='allocation-reserve-test'").run();
    db.exec(terminalGuard.sql);
    db.exec(reconciliationGuard.sql);
    expect(() => db.query("UPDATE commission_allocations SET status='pending' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(() => db.query("UPDATE commission_allocations SET status='cancelled' WHERE id='allocation-reserve-test'").run())
      .toThrow(/commission allocation terminal status is immutable/);
    expect(db.query("SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'").get())
      .toEqual({ status: "reversed" });
  } finally {
    db.close();
  }
});

test("commission reserve financial facts and audit records cannot be rewritten or deleted", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-immutable-test", "allocation-reserve-test", "referral", 4, "no_verified_referral");

    expect(() => db.query("UPDATE commission_reserves SET amount_minor=3 WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET reason='held_for_review' WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET bucket_key='association' WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("UPDATE commission_reserves SET allocation_id='allocation-reserve-test' WHERE id='reserve-immutable-test'").run()).toThrow();
    expect(() => db.query("DELETE FROM commission_reserves WHERE id='reserve-immutable-test'").run()).toThrow();

    expect(db.query("SELECT bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='reserve-immutable-test'").get())
      .toEqual({ bucket_key: "referral", amount_minor: 4, reason: "no_verified_referral", status: "reserved" });
  } finally {
    db.close();
  }
});

test("commission reserves cannot be inserted directly into terminal states", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-direct-release", "allocation-reserve-test", "referral", 4, "no_verified_referral", "released")).toThrow();
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason,status) VALUES (?,?,?,?,?,?)")
      .run("reserve-direct-reversal", "allocation-reserve-test", "association", 1, "held_for_review", "reversed")).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id IN ('reserve-direct-release','reserve-direct-reversal')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission reserve totals cannot exceed the allocation's matching split", () => {
  const db = createMigratedDatabase();
  try {
    // Each bucket may reserve only its corresponding share, not the whole commission.
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-valid", "allocation-reserve-test", "referral", 3, "no_verified_referral");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-valid-2", "allocation-reserve-test", "referral", 1, "held_for_review");

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-overflow", "allocation-reserve-test", "referral", 1, "no_eligible_merchants")).toThrow();

    // Association share is only 1 minor unit; a reserve cannot claim more.
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-association-overflow", "allocation-reserve-test", "association", 3, "no_eligible_merchants")).toThrow();

    // Rounding is not a separately allocated share; never borrow the project bucket.
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-rounding-unallocated", "allocation-reserve-test", "rounding", 1, "fractional_minor_unit_remainder")).toThrow();

    // Updating an existing reserve must not bypass the same bucket cap enforced on insert.
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=8 WHERE id='reserve-referral-valid'",
    ).run()).toThrow(/commission reserve financial facts are immutable/);
    expect(db.query(
      "SELECT id,amount_minor FROM commission_reserves WHERE id IN ('reserve-referral-valid','reserve-referral-valid-2') ORDER BY id",
    ).all()).toEqual([
      { id: "reserve-referral-valid", amount_minor: 3 },
      { id: "reserve-referral-valid-2", amount_minor: 1 },
    ]);

    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='referral'").get())
      .toEqual({ amount: 4 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id IN ('reserve-referral-overflow','reserve-association-overflow','reserve-rounding-unallocated')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("exchange-rate snapshots remain immutable while reporting conversions are disabled", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,source_reference,effective_at,captured_at) VALUES (?,?,?,?,?,?,?,?)")
      .run("fx-usd-egp-1", "USD", "EGP", 5000000000, "official-reference", "test-reference", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");

    const reportingInsert = db.query("INSERT INTO currency_conversions (id,rate_snapshot_id,purpose,reference_type,reference_id,source_amount_minor,source_currency,target_amount_minor,target_currency,source_minor_digits,target_minor_digits,rounding_rule,conversion_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)");
    expect(() => reportingInsert.run(
      "fx-conversion-disabled", "fx-usd-egp-1", "reporting", "commission",
      "commission-test-1", 100, "USD", 5000, "EGP", 2, 2, "half_up", "fx-minor-units-v1",
    )).toThrow(/new reporting\/comparison FX conversions are disabled/);
    expect(() => reportingInsert.run(
      "fx-conversion-comparison-disabled", "fx-usd-egp-1", "comparison", "commission",
      "commission-test-2", 100, "USD", 5000, "EGP", 2, 2, "half_up", "fx-minor-units-v1",
    )).toThrow(/new reporting\/comparison FX conversions are disabled/);
    expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 0 });

    expect(() => db.query("UPDATE exchange_rate_snapshots SET rate_scaled=6000000000 WHERE id='fx-usd-egp-1'").run()).toThrow();
    expect(() => db.query("DELETE FROM exchange_rate_snapshots WHERE id='fx-usd-egp-1'").run()).toThrow();
    expect(db.query("SELECT rate_scaled FROM exchange_rate_snapshots WHERE id='fx-usd-egp-1'").get())
      .toEqual({ rate_scaled: 5000000000 });
  } finally {
    db.close();
  }
});

test("exchange-rate schema rejects invalid rates and non-identity same-currency conversions", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,effective_at,captured_at) VALUES (?,?,?,?,?,?,?)")
      .run("fx-zero-rate", "USD", "EGP", 0, "official-reference", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z")).toThrow();

    expect(() => db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,effective_at,captured_at) VALUES (?,?,?,?,?,?,?)")
      .run("fx-invalid-same-currency", "EGP", "EGP", 5000000000, "official-reference", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z")).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM exchange_rate_snapshots WHERE id IN ('fx-zero-rate','fx-invalid-same-currency')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("settlement currency conversions fail closed until reviewed settlement controls exist", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO exchange_rate_snapshots (id,source_currency,target_currency,rate_scaled,rate_source,source_reference,effective_at,captured_at) VALUES (?,?,?,?,?,?,?,?)")
      .run("fx-settlement-guard", "USD", "EGP", 5000000000, "official-reference", "settlement-test", "2026-10-25T00:00:00Z", "2026-10-25T00:01:00Z");

    expect(() => db.query(
      "INSERT INTO currency_conversions (id,rate_snapshot_id,purpose,reference_type,reference_id,source_amount_minor,source_currency,target_amount_minor,target_currency,source_minor_digits,target_minor_digits,rounding_rule,conversion_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "fx-settlement-blocked",
      "fx-settlement-guard",
      "settlement",
      "commission",
      "settlement-test-1",
      100,
      "USD",
      5000,
      "EGP",
      2,
      2,
      "half_up",
      "fx-minor-units-v1",
    )).toThrow(/settlement currency conversions are blocked until reviewed settlement controls exist/);

    expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions WHERE id='fx-settlement-blocked'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association reward writes reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    const insertReward = db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    );

    expect(() => insertReward.run(
      "association-reward-fractional",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      1.5,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(() => insertReward.run(
      "association-reward-unsafe",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      Number.MAX_SAFE_INTEGER + 1,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(() => insertReward.run(
      "association-reward-zero",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      0,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(() => insertReward.run(
      "association-reward-negative",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      -1,
      "EGP",
      "test-fixture",
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id IN ('association-reward-fractional','association-reward-unsafe','association-reward-zero','association-reward-negative')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association reward facts are immutable and payout states remain blocked", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-immutable",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => db.query("UPDATE association_pool_rewards SET amount_minor=2 WHERE id='association-reward-immutable'").run()).toThrow(/association reward financial facts are immutable/);
    expect(() => db.query("UPDATE association_pool_rewards SET eligibility_snapshot='rewritten' WHERE id='association-reward-immutable'").run()).toThrow(/association reward financial facts are immutable/);
    // SQLite may run the dedicated append-only DELETE trigger before the
    // financial-facts guard; both outcomes prevent erasing the ledger entry.
    expect(() => db.query("DELETE FROM association_pool_rewards WHERE id='association-reward-immutable'").run())
      .toThrow(/association reward financial facts are immutable|association reward ledger entries cannot be deleted/);
    expect(() => db.query("UPDATE association_pool_rewards SET status='payable' WHERE id='association-reward-immutable'").run()).toThrow();

    expect(db.query("SELECT amount_minor,currency,eligibility_snapshot,status FROM association_pool_rewards WHERE id='association-reward-immutable'").get())
      .toEqual({
        amount_minor: 1,
        currency: "EGP",
        eligibility_snapshot: "verified-test-fixture",
        status: "pending",
      });
  } finally {
    db.close();
  }
});


test("Association reward writes cannot reward the selling merchant itself", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-self-referral",
      "allocation-reserve-test",
      "order-reserve-test",
      "merchant-reserve-test",
      "product-reserve-test",
      1,
      "EGP",
      "self-reward-attempt",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-self-referral'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Referral rewards and reserves cannot double-consume the aggregate referral share", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-shared-pool", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Referral shared pool fixture", 1, 440, 440, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    ).run(
      "allocation-referral-shared-pool", "order-referral-shared-pool", "commission:referral-shared-pool",
      "EGP", 440, 11, "commission-rate-v2-250bp", 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );

    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "reserve-referral-shared-pool", "allocation-referral-shared-pool", "referral", 3, "no_verified_referral",
    );

    expect(() => db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-shared-pool", "allocation-referral-shared-pool", "order-referral-shared-pool",
      "merchant-reserve-test", "customer-reserve-test", 1, 2, "EGP",
      "registration-tree-v1-child-double-parent", "test ancestry", "test attribution",
    )).toThrow(/referral rewards and reserves exceed the aggregate referral share|commission reserves exceed the allocation bucket share/);

    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-shared-pool-valid", "allocation-referral-shared-pool", "order-referral-shared-pool",
      "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
      "registration-tree-v1-child-double-parent", "test ancestry", "test attribution",
    );
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=2 WHERE id='tree-referral-shared-pool-valid'",
    ).run()).toThrow(/referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-referral-shared-pool-valid'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=6 WHERE id='reserve-referral-shared-pool'",
    ).run()).toThrow(/commission reserves exceed the allocation bucket share|referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT amount_minor FROM commission_reserves WHERE id='reserve-referral-shared-pool'",
    ).get()).toEqual({ amount_minor: 3 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-referral-shared-pool'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-referral-shared-pool-valid'",
    ).get()).toEqual({ amount_minor: 1 });

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-surplus-pool", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Referral surplus pool fixture", 1, 440, 440, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    ).run(
      "allocation-referral-surplus-pool", "order-referral-surplus-pool", "commission:referral-surplus-pool",
      "EGP", 440, 11, "commission-rate-v2-250bp", 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "referral-surplus-shared-pool", "allocation-referral-surplus-pool", "referral", 3,
      "EGP", "no_referral_attribution", "surplus:referral-shared-pool",
    );
    expect(() => db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "transaction-referral-surplus-pool", "allocation-referral-surplus-pool", "order-referral-surplus-pool",
      "merchant-reserve-test", "customer-reserve-test", 2, "EGP",
      "transaction-referral-v1", "test reroute evidence",
    )).toThrow(/referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-referral-surplus-pool'",
    ).get()).toEqual({ count: 0 });
    expect(() => db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "reserve-referral-surplus-pool", "allocation-referral-surplus-pool", "referral", 2, "no_verified_referral",
    )).toThrow(/referral rewards and reserves exceed the aggregate referral share|commission reserves exceed the allocation bucket share/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-referral-surplus-pool'",
    ).get()).toEqual({ count: 0 });

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-rewards-first", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Rewards first fixture", 1, 440, 440, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    ).run(
      "allocation-referral-rewards-first", "order-referral-rewards-first", "commission:referral-rewards-first",
      "EGP", 440, 11, "commission-rate-v2-250bp", 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-rewards-first", "allocation-referral-rewards-first", "order-referral-rewards-first",
      "merchant-reserve-test", "customer-reserve-test", 1, 2, "EGP",
      "registration-tree-v1-child-double-parent", "test ancestry", "test attribution",
    );
    db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "transaction-referral-rewards-first", "allocation-referral-rewards-first", "order-referral-rewards-first",
      "merchant-reserve-test", "customer-reserve-test", 2, "EGP",
      "transaction-referral-v1", "test reroute evidence",
    );
    expect(() => db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "surplus-after-referral-rewards", "allocation-referral-rewards-first", "referral", 1,
      "EGP", "no_referral_attribution", "surplus:after-referral-rewards",
    )).toThrow(/Budget Surplus referral amount exceeds unallocated referral share/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id='surplus-after-referral-rewards'",
    ).get()).toEqual({ count: 0 });

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-transaction-update", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Transaction reward update fixture", 1, 440, 440, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    ).run(
      "allocation-referral-transaction-update", "order-referral-transaction-update", "commission:referral-transaction-update",
      "EGP", 440, 11, "commission-rate-v2-250bp", 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "reserve-referral-transaction-update", "allocation-referral-transaction-update", "referral", 2, "no_verified_referral",
    );
    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "tree-referral-transaction-update", "allocation-referral-transaction-update", "order-referral-transaction-update",
      "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
      "registration-tree-v1-child-double-parent", "test ancestry", "test attribution",
    );
    db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "transaction-referral-update-cap", "allocation-referral-transaction-update", "order-referral-transaction-update",
      "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
      "transaction-referral-v1", "test reroute evidence",
    );
    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET amount_minor=2 WHERE id='transaction-referral-update-cap'",
    ).run()).toThrow(/referral rewards and reserves exceed the aggregate referral share/);
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-referral-update-cap'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("Association rewards must use the allocation currency", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-wrong-currency",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "USD",
      "verified-test-fixture",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-wrong-currency'",
    ).get()).toEqual({ count: 0 });
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-update-currency",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );
    expect(() => db.query(
      "UPDATE association_pool_rewards SET currency='USD' WHERE id='association-reward-update-currency'",
    ).run()).toThrow();
    // Existing association ledger immutability may reject this before the
    // attribution trigger; either way the currency must remain unchanged.
    expect(db.query(
      "SELECT order_id,currency,amount_minor FROM association_pool_rewards WHERE id='association-reward-update-currency'",
    ).get()).toEqual({ order_id: "order-reserve-test", currency: "EGP", amount_minor: 1 });
  } finally {
    db.close();
  }
});


test("Association rewards cannot claim a product owned by another merchant", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-foreign-product",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "product-reserve-test",
      1,
      "EGP",
      "verified-test-fixture",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-foreign-product'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association rewards cannot be duplicated for the same order and merchant", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const insertReward = db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    );
    insertReward.run(
      "association-reward-once",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => insertReward.run(
      "association-reward-replay",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture-replay",
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE order_id='order-reserve-test' AND merchant_id='association-eligible-merchant'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id,amount_minor,status FROM association_pool_rewards WHERE order_id='order-reserve-test' AND merchant_id='association-eligible-merchant'").get())
      .toEqual({ id: "association-reward-once", amount_minor: 1, status: "pending" });
  } finally {
    db.close();
  }
});


test("Association reward eligibility cannot be bypassed by a direct database insert", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("association-unverified-merchant", "Unverified Association Merchant", "association-unverified@example.invalid", "test-hash", "test-salt", "merchant");

    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-ineligible-direct",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-unverified-merchant",
      "product-reserve-test",
      1,
      "EGP",
      "unverified-direct-write",
    )).toThrow(/requires a fulfilled order and matching allocation, currency, and eligibility|complete timestamped canonical eligibility/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-ineligible-direct'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association rewards and reserves share one finite allocation pool", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-pool-share",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    // The allocation's Association pool is 5 minor units; 1 is already rewarded.
    expect(() => db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "association-reserve-over-combined-pool",
      "allocation-reserve-test",
      "association",
      5,
      "no_eligible_merchants",
    )).toThrow(/association reserve exceeds remaining association pool/);

    expect(db.query("SELECT SUM(amount_minor) AS amount FROM association_pool_rewards WHERE allocation_id='allocation-reserve-test'").get())
      .toEqual({ amount: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='association-reserve-over-combined-pool'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("commission reserves reject zero and negative amounts without consuming a bucket slot", () => {
  const db = createMigratedDatabase();
  try {
    const insertReserve = db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    );

    expect(() => insertReserve.run(
      "reserve-zero-amount",
      "allocation-reserve-test",
      "referral",
      0,
      "no_verified_referral",
    )).toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);

    expect(() => insertReserve.run(
      "reserve-negative-amount",
      "allocation-reserve-test",
      "referral",
      -1,
      "no_verified_referral",
    )).toThrow(); // Constraint/trigger evaluation order may select either valid rejection message.

    // A rejected zero-value attempt must not occupy the unique reason slot.
    insertReserve.run(
      "reserve-positive-after-rejection",
      "allocation-reserve-test",
      "referral",
      4,
      "no_verified_referral",
    );

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='referral'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id,amount_minor,status FROM commission_reserves WHERE id='reserve-positive-after-rejection'").get())
      .toEqual({ id: "reserve-positive-after-rejection", amount_minor: 4, status: "reserved" });
  } finally {
    db.close();
  }
});


test("commission reserve updates cannot reduce a held amount to zero or below", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-update-positive", "allocation-reserve-test", "referral", 4, "no_verified_referral");

    expect(() => db.query("UPDATE commission_reserves SET amount_minor=0 WHERE id='reserve-update-positive'").run())
      .toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);
    expect(() => db.query("UPDATE commission_reserves SET amount_minor=-1 WHERE id='reserve-update-positive'").run())
      .toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);

    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-update-positive'").get())
      .toEqual({ amount_minor: 4, status: "reserved" });
  } finally {
    db.close();
  }
});


test("commission reserve reasons cannot be assigned to the wrong allocation bucket", () => {
  const db = createMigratedDatabase();
  try {
    const insertReserve = db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    );

    expect(() => insertReserve.run(
      "reserve-wrong-reason-bucket",
      "allocation-reserve-test",
      "association",
      1,
      "no_verified_referral",
    )).toThrow(/commission reserve reason does not match its bucket/);

    insertReserve.run(
      "reserve-reason-update-guard",
      "allocation-reserve-test",
      "referral",
      4,
      "no_verified_referral",
    );
    expect(() => db.query("UPDATE commission_reserves SET reason='no_eligible_merchants' WHERE id='reserve-reason-update-guard'").run())
      .toThrow(/commission reserve reason does not match its bucket/);

    expect(db.query("SELECT bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='reserve-reason-update-guard'").get())
      .toEqual({
        bucket_key: "referral",
        amount_minor: 4,
        reason: "no_verified_referral",
        status: "reserved",
      });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-wrong-reason-bucket'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Association reserve updates cannot consume amounts already assigned to Budget Surplus", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("association-surplus-before-reserve-update", "allocation-reserve-test", "association", 1, "EGP", "no_eligible_merchants", "surplus:association-reserve-update");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("association-reserve-with-surplus", "allocation-reserve-test", "association", 1, "fractional_minor_unit_remainder");

    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=2 WHERE id='association-reserve-with-surplus'",
    ).run()).toThrow(/commission reserve financial facts are immutable/);
    expect(db.query(
      "SELECT amount_minor,status FROM commission_reserves WHERE id='association-reserve-with-surplus'",
    ).get()).toEqual({ amount_minor: 1, status: "reserved" });
    expect(db.query(
      "SELECT amount_minor FROM budget_surplus_entries WHERE id='association-surplus-before-reserve-update'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("Association reserve updates cannot exceed the remaining combined pool", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-before-reserve-update",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "association-reserve-before-update",
      "allocation-reserve-test",
      "association",
      1,
      "no_eligible_merchants",
    );

    const updateGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reserve_pool_cap_update'",
    ).get() as { sql: string } | null;
    const normalizedUpdateGuard = updateGuard?.sql.replace(/\s+/g, "").toLowerCase() ?? "";
    expect(normalizedUpdateGuard).toContain("beforeupdateofallocation_id,bucket_key,amount_minor");

    // The pool is 5: one unit is rewarded and four are reserved. Raising the
    // reserve to 2 must fail even though the bucket-only cap would allow it.
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=2 WHERE id='association-reserve-before-update'",
    ).run()).toThrow(/commission reserve financial facts are immutable/);

    expect(db.query(
      "SELECT amount_minor,status FROM commission_reserves WHERE id='association-reserve-before-update'",
    ).get()).toEqual({ amount_minor: 1, status: "reserved" });
    expect(db.query(
      "SELECT COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards WHERE allocation_id='allocation-reserve-test'),0) + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='association'),0) AS amount",
    ).get()).toEqual({ amount: 2 });
  } finally {
    db.close();
  }
});


test("Association reward updates cannot overdraw the shared pool", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const pool = db.query(
      "SELECT association_pool_minor AS amount FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get() as { amount: number } | null;
    if (!pool || pool.amount < 1) throw new Error("Expected a positive Association pool fixture");

    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-update-cap",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => db.query(
      "UPDATE association_pool_rewards SET amount_minor=? WHERE id='association-reward-update-cap'",
    ).run(pool.amount + 1)).toThrow(/association reward exceeds remaining association pool/);

    expect(db.query(
      "SELECT amount_minor FROM association_pool_rewards WHERE id='association-reward-update-cap'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(() => db.query(
      "UPDATE association_pool_rewards SET amount_minor=0 WHERE id='association-reward-update-cap'",
    ).run()).toThrow(/Association reward amount must be an exact safe integer minor-unit amount/);
    expect(db.query(
      "SELECT amount_minor FROM association_pool_rewards WHERE id='association-reward-update-cap'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(db.query(
      "SELECT COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards WHERE allocation_id='allocation-reserve-test'),0) + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='association'),0) AS amount",
    ).get()).toEqual({ amount: 1 });
  } finally {
    db.close();
  }
});


test("Association reward updates cannot consume amounts already assigned to Budget Surplus", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const pool = db.query(
      "SELECT association_pool_minor AS amount FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get() as { amount: number } | null;
    if (!pool || pool.amount < 2) throw new Error("Expected an Association pool with room for a reward and surplus fixture");

    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "association-surplus-before-reward-update",
      "allocation-reserve-test",
      "association",
      1,
      "EGP",
      "fractional_minor_unit_remainder",
      "surplus:association-reward-update",
    );
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-with-surplus",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      1,
      "EGP",
      "verified-test-fixture",
    );

    expect(() => db.query(
      "UPDATE association_pool_rewards SET amount_minor=? WHERE id='association-reward-with-surplus'",
    ).run(pool.amount)).toThrow(/association reward exceeds remaining association pool/);
    expect(db.query(
      "SELECT amount_minor FROM association_pool_rewards WHERE id='association-reward-with-surplus'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(db.query(
      "SELECT amount_minor FROM budget_surplus_entries WHERE id='association-surplus-before-reward-update'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("Association rewards cannot overdraw a pool already consumed by reserves", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "association-reserve-before-reward",
      "allocation-reserve-test",
      "association",
      4,
      "no_eligible_merchants",
    );

    expect(() => db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-over-reserved-pool",
      "allocation-reserve-test",
      "order-reserve-test",
      "association-eligible-merchant",
      "association-eligible-product",
      2,
      "EGP",
      "verified-test-fixture",
    )).toThrow(/association reward exceeds remaining association pool/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-over-reserved-pool'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='association'").get()).toEqual({ amount: 4 });
  } finally {
    db.close();
  }
});


test("commission reserve retries cannot duplicate the same allocation bucket and reason", () => {
  const db = createMigratedDatabase();
  try {
    const insertReserve = db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    );
    insertReserve.run(
      "reserve-idempotency-first",
      "allocation-reserve-test",
      "referral",
      2,
      "no_verified_referral",
    );

    // Leave enough bucket capacity that the duplicate is rejected by logical
    // identity, not by the aggregate amount cap.
    expect(() => insertReserve.run(
      "reserve-idempotency-replay",
      "allocation-reserve-test",
      "referral",
      1,
      "no_verified_referral",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count, SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-reserve-test' AND bucket_key='referral' AND reason='no_verified_referral'",
    ).get()).toEqual({ count: 1, amount: 2 });
    expect(db.query("SELECT id,amount_minor,status FROM commission_reserves WHERE id='reserve-idempotency-first'").get())
      .toEqual({ id: "reserve-idempotency-first", amount_minor: 2, status: "reserved" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-idempotency-replay'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission and Association ledger rows cannot become payable or paid without reviewed payout controls", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "UPDATE commission_allocations SET status='payable' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocations cannot become payable or paid before reviewed payout controls exist/);
    expect(() => db.query(
      "UPDATE commission_allocations SET status='paid' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocations cannot become payable or paid before reviewed payout controls exist/);
    expect(db.query(
      "SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get()).toEqual({ status: "pending" });

    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-direct-payout-allocation", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
    expect(() => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,status,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    ).run("allocation-direct-payable", "order-direct-payout-allocation", "commission:direct-payable", "EGP", 400, 10, 5, 4, 1, 2, 2, "payable"))
      .toThrow(/must be created pending and paid only through reviewed payout controls/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-direct-payable'",
    ).get()).toEqual({ count: 0 });

    const rewardDb = createEligibleAssociationRewardDatabase();
    try {
      expect(() => rewardDb.query(
        "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "association-reward-direct-payable",
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "verified-test-fixture",
        "payable",
      )).toThrow(/must be created held and paid only through reviewed payout controls/);
      expect(rewardDb.query(
        "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id='association-reward-direct-payable'",
      ).get()).toEqual({ count: 0 });

      rewardDb.query(
        "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "association-payout-guard",
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "held",
        "verified-test-fixture",
      );

      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='payable' WHERE id='association-payout-guard'",
      ).run()).toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='paid' WHERE id='association-payout-guard'",
      ).run()).toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
      expect(rewardDb.query(
        "SELECT status FROM association_pool_rewards WHERE id='association-payout-guard'",
      ).get()).toEqual({ status: "held" });
    } finally {
      rewardDb.close();
    }
  } finally {
    db.close();
  }
});

test("legacy payable ledger rows cannot be moved directly to paid", () => {
  const db = createMigratedDatabase();
  try {
    const allocationGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_no_unreviewed_payout'",
    ).get() as { sql: string } | null;
    if (!allocationGuard?.sql) throw new Error("Missing commission allocation payout guard");

    // Simulate a pre-existing legacy payable row in this isolated in-memory fixture.
    // Temporarily remove only status-related triggers, seed the historical state, then
    // restore every trigger before asserting that the row cannot transition to paid.
    const allocationStatusTriggers = db.query(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='commission_allocations' AND lower(sql) LIKE '%status%'",
    ).all() as Array<{ name: string; sql: string }>;
    if (!allocationStatusTriggers.some((trigger) => trigger.name === "trg_commission_allocations_no_unreviewed_payout")) {
      throw new Error("Missing commission allocation payout guard");
    }
    for (const trigger of allocationStatusTriggers) {
      db.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
    }
    try {
      db.query("UPDATE commission_allocations SET status='payable' WHERE id='allocation-reserve-test'").run();
    } finally {
      for (const trigger of allocationStatusTriggers) db.exec(trigger.sql);
    }

    expect(() => db.query(
      "UPDATE commission_allocations SET status='paid' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocation payout status is immutable until reviewed payout controls exist/);
    expect(() => db.query(
      "UPDATE commission_allocations SET status='pending' WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/payout status is immutable until reviewed payout controls exist/);
    expect(db.query(
      "SELECT status FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get()).toEqual({ status: "payable" });

    const rewardDb = createEligibleAssociationRewardDatabase();
    try {
      rewardDb.query(
        "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
      ).run(
        "legacy-payable-association-reward",
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "verified-test-fixture",
      );

      const rewardGuard = rewardDb.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_rewards_no_unreviewed_payout'",
      ).get() as { sql: string } | null;
      if (!rewardGuard?.sql) throw new Error("Missing Association reward payout guard");

      // Other status triggers also keep Association rewards held. Remove all
      // status-related triggers only while seeding the legacy state, then restore
      // every original trigger before testing the guarded transition to paid.
      const rewardStatusTriggers = rewardDb.query(
        "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='association_pool_rewards' AND lower(sql) LIKE '%status%'",
      ).all() as Array<{ name: string; sql: string }>;
      if (!rewardStatusTriggers.some((trigger) => trigger.name === "trg_association_rewards_no_unreviewed_payout")) {
        throw new Error("Missing Association reward payout guard");
      }
      for (const trigger of rewardStatusTriggers) {
        rewardDb.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
      }
      try {
        rewardDb.query(
          "UPDATE association_pool_rewards SET status='payable' WHERE id='legacy-payable-association-reward'",
        ).run();
      } finally {
        for (const trigger of rewardStatusTriggers) rewardDb.exec(trigger.sql);
      }

      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='paid' WHERE id='legacy-payable-association-reward'",
      ).run()).toThrow(/Association reward payout status is immutable until reviewed payout controls exist/);
      expect(() => rewardDb.query(
        "UPDATE association_pool_rewards SET status='held' WHERE id='legacy-payable-association-reward'",
      ).run()).toThrow(/payout status is immutable until reviewed payout controls exist/);
      expect(rewardDb.query(
        "SELECT status FROM association_pool_rewards WHERE id='legacy-payable-association-reward'",
      ).get()).toEqual({ status: "payable" });
    } finally {
      rewardDb.close();
    }
  } finally {
    db.close();
  }
});



test("database rejects a direct commission allocation with a conserved but incorrect 50/40/10 split", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-wrong-split", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");

    // The shares add up to the full 10-minor-unit commission, but violate 50/40/10.
    expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-wrong-split", "order-wrong-split", "commission:wrong-split", "EGP", 400, 10, 4, 5, 1, 2, 3, "commission-split-v2-50-20-20-10", "referral-channel-v2-full-share-to-sole-verified-path"))
      .toThrow(/commission allocation does not match its versioned fixed split/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id = ?")
      .get("allocation-wrong-split"))
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("database enforces exact versioned 50/20/20/10 split and largest-remainder allocation", () => {
  const db = createMigratedDatabase();
  try {
    const insertOrder = db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    );

    insertOrder.run("order-v2-split-valid", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 440, 440, "accepted");
    insertAllocation.run(
      "allocation-v2-split-valid", "order-v2-split-valid", "commission:v2-split-valid", "EGP",
      440, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );

    insertOrder.run("order-v2-split-wrong", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 440, 440, "accepted");
    // Conserved total (5 + 2 + 2 + 2 = 11), but not the exact largest-remainder split.
    expect(() => insertAllocation.run(
      "allocation-v2-split-wrong", "order-v2-split-wrong", "commission:v2-split-wrong", "EGP",
      440, 11, 5, 4, 2, 2, 2, "commission-split-v2-50-20-20-10",
    )).toThrow(/commission allocation does not match its versioned fixed split/);

    expect(db.query(
      "SELECT project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE id='allocation-v2-split-valid'",
    ).get()).toEqual({
      project_share_minor: 6,
      referral_tree_share_minor: 2,
      transaction_referral_share_minor: 2,
      referral_share_minor: 4,
      association_pool_minor: 1,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-v2-split-wrong'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("commission allocation financial facts cannot be rewritten or deleted directly", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "UPDATE commission_allocations SET project_share_minor = 4 WHERE id = ?",
    ).run("allocation-reserve-test"))
      .toThrow(/commission allocation financial facts are immutable/);
    expect(() => db.query(
      "UPDATE commission_allocations SET gross_minor = 999 WHERE id = ?",
    ).run("allocation-reserve-test"))
      .toThrow(/commission allocation financial facts are immutable/);
    expect(() => db.query(
      "DELETE FROM commission_allocations WHERE id = ?",
    ).run("allocation-reserve-test"))
      .toThrow(/commission allocations cannot be deleted; use compensating entries/);

    expect(db.query(
      "SELECT gross_minor, commission_minor, project_share_minor, referral_share_minor, association_pool_minor FROM commission_allocations WHERE id = ?",
    ).get("allocation-reserve-test"))
      .toEqual({
        gross_minor: 1000,
        commission_minor: 25,
        project_share_minor: 13,
        referral_share_minor: 10,
        association_pool_minor: 2,
      });
  } finally {
    db.close();
  }
});


test("database split rule conserves each 250bp commission across project, vertical, horizontal and Association components", () => {
  const db = createMigratedDatabase();
  const weights = [50, 20, 20, 10] as const;
  try {
    const insertOrder = db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    );

    for (let commission = 1; commission <= 10; commission += 1) {
      const parts = weights.map((weight, componentOrder) => ({
        componentOrder,
        amount: Math.floor((commission * weight) / 100),
        remainder: (commission * weight) % 100,
      }));
      let remaining = commission - parts.reduce((sum, part) => sum + part.amount, 0);
      const remainderOrder = [...parts].sort((a, b) =>
        b.remainder - a.remainder || a.componentOrder - b.componentOrder,
      );
      for (const part of remainderOrder) {
        if (remaining <= 0) break;
        parts[part.componentOrder].amount += 1;
        remaining -= 1;
      }

      const [project, vertical, horizontal, association] = parts.map((part) => part.amount);
      const orderId = `order-split-remainder-${commission}`;
      const grossMinor = commission * 40;
      insertOrder.run(orderId, "product-reserve-test", "merchant-reserve-test", "Test Customer",
        "0000000000", "Disposable test fixture", 1, grossMinor, grossMinor, "accepted");
      insertAllocation.run(
        `allocation-split-remainder-${commission}`, orderId,
        `commission:split-remainder:${commission}`, "EGP", grossMinor, commission,
        project, vertical + horizontal, association, vertical, horizontal,
        "commission-split-v2-50-20-20-10",
      );
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id LIKE 'allocation-split-remainder-%'",
    ).get()).toEqual({ count: 10 });
    const totals = db.query(
      "SELECT SUM(commission_minor) AS commission,SUM(project_share_minor) AS project,SUM(referral_tree_share_minor) AS vertical,SUM(transaction_referral_share_minor) AS horizontal,SUM(association_pool_minor) AS association FROM commission_allocations WHERE id LIKE 'allocation-split-remainder-%'",
    ).get();
    expect(totals).toEqual({ commission: 55, project: 28, vertical: 12, horizontal: 10, association: 5 });
  } finally {
    db.close();
  }
});

test("Association rewards cannot be released or paid before reviewed payout controls exist", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    db.query(`INSERT INTO association_pool_rewards
      (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(
        "association-reward-payout-gate",
        "allocation-reserve-test",
        "order-reserve-test",
        "association-eligible-merchant",
        "association-eligible-product",
        1,
        "EGP",
        "pending",
        JSON.stringify({ verified: true, source: "test-fixture" }),
      );

    for (const status of ["released", "eligible", "payable", "paid"]) {
      expect(() => db.query(
        "UPDATE association_pool_rewards SET status=? WHERE id='association-reward-payout-gate'",
      ).run(status)).toThrow();
      expect(db.query(
        "SELECT status FROM association_pool_rewards WHERE id='association-reward-payout-gate'",
      ).get()).toEqual({ status: "pending" });
    }

    for (const status of ["released", "eligible", "payable", "paid"]) {
      expect(() => db.query(`INSERT INTO association_pool_rewards
        (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot)
        VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(
          `association-reward-direct-${status}`,
          "allocation-reserve-test",
          "order-reserve-test",
          "association-eligible-merchant",
          "association-eligible-product",
          1,
          "EGP",
          status,
          JSON.stringify({ verified: true, source: "test-fixture" }),
        )).toThrow();
    }

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("commission reserve identity and positive amount cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-identity-immutable", "allocation-reserve-test", "referral", 4, "no_verified_referral");

    expect(() => db.query(
      "UPDATE commission_reserves SET id='reserve-renamed' WHERE id='reserve-identity-immutable'",
    ).run()).toThrow(/identity is immutable/);

    expect(() => db.query(
      "UPDATE commission_reserves SET allocation_id='missing-allocation' WHERE id='reserve-identity-immutable'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE commission_reserves SET bucket_key='association' WHERE id='reserve-identity-immutable'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=0 WHERE id='reserve-identity-immutable'",
    ).run()).toThrow(/commission reserve amount must be a positive safe integer minor-unit amount/);

    expect(db.query(
      "SELECT id, allocation_id, bucket_key, amount_minor FROM commission_reserves WHERE id='reserve-identity-immutable'",
    ).get()).toEqual({
      id: "reserve-identity-immutable",
      allocation_id: "allocation-reserve-test",
      bucket_key: "referral",
      amount_minor: 4,
    });
  } finally {
    db.close();
  }
});


test("commission reserves reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    const insert = db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)");

    expect(() => insert.run(
      "reserve-fractional-minor", "allocation-reserve-test", "project", 1.5, "no_verified_referral",
    )).toThrow(/positive safe integer minor-unit amount/);

    expect(() => insert.run(
      "reserve-unsafe-minor", "allocation-reserve-test", "project", Number.MAX_SAFE_INTEGER + 1, "no_verified_referral",
    )).toThrow(/positive safe integer minor-unit amount/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id IN ('reserve-fractional-minor','reserve-unsafe-minor')").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("referral reward ledgers reject zero-value entries", () => {
  const db = createMigratedDatabase();
  try {
    // Disable unrelated allocation-cap triggers so this test isolates the
    // positive-entitlement invariant rather than the fixture's historical v1 split.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
      "trg_referral_tree_reward_tree_rule_matches_allocation",
    ];
    const saved = capNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral component cap: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      expect(() => db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-zero-reward", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, 0, "EGP",
        "test-v1", "test ancestry", "test attribution", "held",
      )).toThrow(/referral tree rewards must have a positive amount/);

      expect(() => db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-zero-reward", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 0, "EGP",
        "test-v1", "test eligibility", "held",
      )).toThrow(/transaction referral rewards must have a positive amount/);
    } finally {
      for (const sql of saved) db.transaction(() => db.exec(sql))();
    }

    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-zero-reward'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-zero-reward'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("commission allocation referral subcomponents are immutable after insertion", () => {
  const db = createMigratedDatabase();
  try {
    const before = db.query(
      "SELECT referral_tree_share_minor, transaction_referral_share_minor FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get();
    expect(before).not.toBeNull();

    expect(() => db.query(
      "UPDATE commission_allocations SET referral_tree_share_minor=2 WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocation referral components are immutable/);

    expect(() => db.query(
      "UPDATE commission_allocations SET transaction_referral_share_minor=3 WHERE id='allocation-reserve-test'",
    ).run()).toThrow(/commission allocation referral components are immutable/);

    expect(db.query(
      "SELECT referral_tree_share_minor, transaction_referral_share_minor FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get()).toEqual(before);
  } finally {
    db.close();
  }
});






test("referral ledgers cannot transition into payout states before review controls pass", () => {
  const db = createMigratedDatabase();
  try {
    // This test targets payout-state controls, not the independent component caps.
    // The base fixture is a legacy 50/40/10 allocation with no v2 subcomponent
    // amounts, so temporarily isolate the payout gate while seeding held rewards.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
      "trg_referral_tree_reward_tree_rule_matches_allocation",
    ];
    const savedCaps = capNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral component cap: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-reward-payout-gate", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 0, 2, "EGP",
        "referral-tree-v1-parent-half-child", "review-fixture", "review-fixture", "held",
      );
      // Keep the generated referral code distinct: avoid an ID sharing the
      // existing merchant's prefix, which can collide with code derivation.
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run("referred-merchant-reserve-test", "Reserve Test Referred Merchant", "reserve-referred@example.invalid", "test-hash", "test-salt", "merchant");
      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-reward-payout-gate", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "referred-merchant-reserve-test", 2, "EGP",
        "transaction-referral-test-v1", "review-fixture", "held",
      );
    } finally {
      for (const sql of savedCaps) db.transaction(() => db.exec(sql))();
    }

    for (const status of ["eligible", "payable", "paid"] as const) {
      expect(() => db.query(
        "UPDATE referral_tree_rewards SET status=? WHERE id='tree-reward-payout-gate'",
      ).run(status)).toThrow(/referral tree payout is disabled until attribution and reconciliation controls pass/);
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET status=? WHERE id='transaction-reward-payout-gate'",
      ).run(status)).toThrow(/transaction referral payout is disabled until reroute proof and reconciliation controls pass/);
    }

    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id='tree-reward-payout-gate'",
    ).get()).toEqual({ status: "held" });
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE id='transaction-reward-payout-gate'",
    ).get()).toEqual({ status: "held" });
  } finally {
    db.close();
  }
});

test("TAHAWY Association payout kill switch rejects every payout state on INSERT and UPDATE", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    // Isolate the payout gate from separate allocation/eligibility/pool guards.
    // A held fixture is seeded with those unrelated guards temporarily disabled;
    // all production guards are restored before state-transition assertions.
    const unrelatedGuards = [
      "trg_association_reward_tahawy_allocation_matches",
      "trg_association_reward_tahawy_eligibility_guard",
      "trg_association_reward_tahawy_pool_context",
    ];
    const saved = unrelatedGuards.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing Association guard: ${name}`);
      return row.sql;
    });
    for (const name of unrelatedGuards) db.exec(`DROP TRIGGER ${name}`);
    try {
      for (const status of ["eligible", "payable", "paid"] as const) {
        expect(() => db.query(
          "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
        ).run(
          `association-payout-insert-${status}`, "allocation-reserve-test", "order-reserve-test",
          "association-eligible-merchant", "association-eligible-product", "1", "EGP",
          "commission-split-v2-50-20-20-10", "test-only payout-gate fixture", status,
        )).toThrow(/payouts remain disabled pending full reconciliation/);
      }

      db.query(
        "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "association-payout-update-blocked", "allocation-reserve-test", "order-reserve-test",
        "association-eligible-merchant", "association-eligible-product", "1", "EGP",
        "commission-split-v2-50-20-20-10", "test-only payout-gate fixture", "held",
      );
    } finally {
      for (const sql of saved) db.transaction(() => db.exec(sql))();
    }

    for (const status of ["eligible", "payable", "paid"] as const) {
      expect(() => db.query(
        "UPDATE association_reward_tahawy SET status=? WHERE id='association-payout-update-blocked'",
      ).run(status)).toThrow(/payouts remain disabled pending full reconciliation/);
      expect(db.query(
        "SELECT status FROM association_reward_tahawy WHERE id='association-payout-update-blocked'",
      ).get()).toEqual({ status: "held" });
    }
    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_reward_tahawy WHERE id IN ('association-payout-insert-eligible','association-payout-insert-payable','association-payout-insert-paid')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("TAHAWY-native Association ledger has database-level settlement kill switch", () => {
  const db = createMigratedDatabase();
  try {
    const triggers = db.query(
      "SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_association_reward_tahawy_no_payout_insert','trg_association_reward_tahawy_no_payout_update') ORDER BY name",
    ).all();
    expect(triggers).toEqual([
      { name: "trg_association_reward_tahawy_no_payout_insert" },
      { name: "trg_association_reward_tahawy_no_payout_update" },
    ]);
    const insertGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_no_payout_insert'",
    ).get() as { sql: string } | null;
    const updateGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_no_payout_update'",
    ).get() as { sql: string } | null;
    expect(insertGuard?.sql).toMatch(/NEW\.status IN \('eligible','payable','paid'\)/);
    expect(updateGuard?.sql).toMatch(/NEW\.status IN \('eligible','payable','paid'\)/);
    expect(insertGuard?.sql).toMatch(/payouts remain disabled pending full reconciliation/);
    expect(updateGuard?.sql).toMatch(/payouts remain disabled pending full reconciliation/);
  } finally {
    db.close();
  }
});

test("TAHAWY ledger idempotency keys reject empty and whitespace-only values", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "surplus-blank-idempotency", "allocation-reserve-test", "project", "1", "EGP",
      "confirmed_unearned", "\t\n",
    )).toThrow(/TAHAWY surplus idempotency key must not be blank/);

    const snapshotGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_component_accrual_matches_snapshot'",
    ).get() as { sql: string } | null;
    if (!snapshotGuard?.sql) throw new Error("Missing TAHAWY component accrual snapshot guard");
    db.exec("DROP TRIGGER trg_commission_component_accrual_matches_snapshot");
    try {
      expect(() => db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-blank-idempotency", "allocation-reserve-test", "order-reserve-test",
        "project", "1", "EGP", "commission-split-v2-50-20-20-10", "held", "\r\n\t",
      )).toThrow(/TAHAWY component accrual idempotency key must not be blank/);
    } finally {
      db.exec(snapshotGuard.sql);
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries WHERE id='surplus-blank-idempotency'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_component_accruals WHERE id='component-blank-idempotency'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("TAHAWY component accruals cannot enter payout states before reviewed settlement exists", () => {
  const db = createMigratedDatabase();
  try {
    const snapshotGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_component_accrual_matches_snapshot'",
    ).get() as { sql: string } | null;
    if (!snapshotGuard?.sql) throw new Error("Missing TAHAWY component accrual snapshot guard");
    db.exec("DROP TRIGGER trg_commission_component_accrual_matches_snapshot");
    try {
      db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-accrual-held-no-payout", "allocation-reserve-test", "order-reserve-test",
        "project", "1", "EGP", "commission-split-v2-50-20-20-10", "held",
        "component-accrual:held-no-payout",
      );

      expect(() => db.query(
        "UPDATE commission_component_accruals SET status='payable' WHERE id='component-accrual-held-no-payout'",
      ).run()).toThrow(/settlement remains disabled pending reviewed reconciliation/);

      expect(() => db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-accrual-paid-no-payout", "allocation-reserve-test", "order-reserve-test",
        "referral_tree", "1", "EGP", "commission-split-v2-50-20-20-10", "paid",
        "component-accrual:paid-no-payout",
      )).toThrow(/settlement remains disabled pending reviewed reconciliation/);

      expect(db.query(
        "SELECT status FROM commission_component_accruals WHERE id='component-accrual-held-no-payout'",
      ).get()).toEqual({ status: "held" });
      expect(db.query(
        "SELECT COUNT(*) AS count FROM commission_component_accruals WHERE id='component-accrual-paid-no-payout'",
      ).get()).toEqual({ count: 0 });
    } finally {
      db.exec(snapshotGuard.sql);
    }
  } finally {
    db.close();
  }
});

test("commission reserve updates reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run("reserve-update-exactness", "allocation-reserve-test", "referral", 1, "no_verified_referral");

    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=1.5 WHERE id='reserve-update-exactness'",
    ).run()).toThrow(/positive safe integer minor-unit amount/);

    // The aggregate referral-share guard can reject an unsafe update before the
    // exact-integer guard because this fixture already reserves the full referral
    // allocation. Either guard must reject the write and leave the ledger unchanged.
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=? WHERE id='reserve-update-exactness'",
    ).run(Number.MAX_SAFE_INTEGER + 1))
      .toThrow(/positive safe integer minor-unit amount|referral rewards and reserves exceed the aggregate referral share|commission reserves exceed the allocation bucket share/);

    expect(db.query(
      "SELECT amount_minor FROM commission_reserves WHERE id='reserve-update-exactness'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});

test("commission allocations reject fractional and unsafe minor-unit snapshots", () => {
  const db = createMigratedDatabase();
  try {
    const insertOrder = db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_snapshot_required,commission_basis_minor) VALUES (?,?,?,?,?,?,?,?,?,?,0,0)");
    insertOrder.run("order-fractional-commission", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
    insertOrder.run("order-unsafe-commission", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");

    const insertAllocation = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')");
    const payerGuards = db.query(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND instr(lower(sql),'commission allocation')>0 AND (instr(lower(sql),'payer snapshot')>0 OR instr(lower(sql),'buyer-paid order snapshot')>0)",
    ).all() as Array<{ name: string; sql: string }>;
    if (payerGuards.length === 0) throw new Error("Missing commission payer snapshot allocation guard");
    for (const guard of payerGuards) {
      db.exec(`DROP TRIGGER "${guard.name.replaceAll('"', '""')}"`);
    }
    try {
    expect(() => insertAllocation.run(
      "allocation-fractional-commission", "order-fractional-commission", "commission:fractional", "EGP",
      400, 10.5, "commission-rate-v2-250bp", 5, 4, 1,
    )).toThrow(/exact safe integer minor-unit amounts/);

    expect(() => insertAllocation.run(
      "allocation-unsafe-commission", "order-unsafe-commission", "commission:unsafe", "EGP",
      400, Number.MAX_SAFE_INTEGER + 1, "commission-rate-v2-250bp", 5, 4, 1,
    )).toThrow(/exact safe integer minor-unit amounts/);

          expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('allocation-fractional-commission','allocation-unsafe-commission')").get())
        .toEqual({ count: 0 });
    } finally {
      for (const guard of payerGuards) db.transaction(() => db.exec(guard.sql))();
    }

    insertOrder.run("order-fractional-referral-components", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
    for (const guard of payerGuards) db.exec(`DROP TRIGGER "${guard.name.replaceAll('"', '""')}"`);
    try {
      expect(() => db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')").run(
        "allocation-fractional-referral-components", "order-fractional-referral-components", "commission:fractional-referral-components", "EGP",
        400, 10, "commission-rate-v2-250bp", 5, 4, 1, 1.5, 2.5,
      )).toThrow(/exact safe integer minor-unit amounts/);
      expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id='allocation-fractional-referral-components'").get())
        .toEqual({ count: 0 });
    } finally {
      for (const guard of payerGuards) db.transaction(() => db.exec(guard.sql))();
    }
  } finally {
    db.close();
  }
});


test("referral reward ledgers reject fractional and unsafe minor-unit amounts", () => {
  const db = createMigratedDatabase();
  try {
    // Isolate exact-amount validation from independent component and shared-pool caps.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
      "trg_referral_tree_reward_tree_rule_matches_allocation",
      "trg_referral_tree_reward_aggregate_share_cap_insert",
      "trg_transaction_referral_reward_aggregate_share_cap_insert",
    ];
    const saved = capNames.map((name) => {
      const row = db.query(`SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?`).get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral validation-isolation trigger: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER "${name}"`);
    try {
      const insertTree = db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
      const insertTransaction = db.query("INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)");

      for (const [id, amount] of [
        ["tree-fractional", 1.5],
        ["tree-unsafe", Number.MAX_SAFE_INTEGER + 1],
      ] as const) {
        expect(() => insertTree.run(
          id, "allocation-reserve-test", "order-reserve-test", "merchant-reserve-test", "customer-reserve-test",
          0, amount, "EGP", "referral-test-v1", "test-ancestry", "test-attribution",
        )).toThrow(/referral tree reward amount must be an exact safe integer minor-unit amount/);
      }

      for (const [id, amount] of [
        ["transaction-fractional", 1.5],
        ["transaction-unsafe", Number.MAX_SAFE_INTEGER + 1],
      ] as const) {
        expect(() => insertTransaction.run(
          id, "allocation-reserve-test", "order-reserve-test", "merchant-reserve-test", "customer-reserve-test",
          amount, "EGP", "transaction-referral-test-v1", "test-eligibility",
        )).toThrow(/transaction referral reward amount must be an exact safe integer minor-unit amount/);
      }

      expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id IN ('tree-fractional','tree-unsafe')").get())
        .toEqual({ count: 0 });
      expect(db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id IN ('transaction-fractional','transaction-unsafe')").get())
        .toEqual({ count: 0 });
    } finally {
      for (const sql of saved) db.transaction(() => db.exec(sql))();
    }
  } finally {
    db.close();
  }
});


test("Association pool reward ledger rejects fractional and unsafe minor-unit amounts", () => {
  const db = createEligibleAssociationRewardDatabase();
  try {
    const eligibilityGuards = db.query(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND (instr(lower(sql),'association reward exceeds remaining association pool')>0 OR instr(lower(sql),'association reward requires complete timestamped canonical eligibility')>0)",
    ).all() as Array<{ name: string; sql: string }>;
    if (eligibilityGuards.length === 0) throw new Error("Missing Association eligibility/cap guards");
    for (const guard of eligibilityGuards) {
      db.exec(`DROP TRIGGER "${guard.name.replaceAll('"', '""')}"`);
    }
    try {
      const insert = db.query("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)");

      for (const [id, amount] of [
        ["association-reward-fractional-minor", 0.5],
        ["association-reward-unsafe-minor", Number.MAX_SAFE_INTEGER + 1],
      ] as const) {
        expect(() => insert.run(
          id, "allocation-reserve-test", "order-reserve-test",
          "association-eligible-merchant", "association-eligible-product", amount, "EGP", "verified-test-fixture",
        )).toThrow(/Association pool reward amount must be an exact safe integer minor-unit amount/);
      }

      expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards WHERE id IN ('association-reward-fractional-minor','association-reward-unsafe-minor')").get())
        .toEqual({ count: 0 });
    } finally {
      for (const guard of eligibilityGuards) db.transaction(() => db.exec(guard.sql))();
    }
  } finally {
    db.close();
  }
});


test("reversed transaction referrals and TAHAWY component accruals cannot be reopened", () => {
  const db = createMigratedDatabase();
  try {
    const transactionCap = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_transaction_referral_reward_component_cap'",
    ).get() as { sql: string } | null;
    if (!transactionCap?.sql) throw new Error("Missing transaction referral component cap");
    db.exec("DROP TRIGGER trg_transaction_referral_reward_component_cap");
    try {
      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-referral-reversed-terminal", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
        "transaction-referral-test-v1", "historical-test-fixture", "reversed",
      );
    } finally {
      db.exec(transactionCap.sql);
    }

    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET status='held' WHERE id='transaction-referral-reversed-terminal'",
    ).run()).toThrow(/transaction referral reward terminal status is immutable/);
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE id='transaction-referral-reversed-terminal'",
    ).get()).toEqual({ status: "reversed" });

    const snapshotGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_component_accrual_matches_snapshot'",
    ).get() as { sql: string } | null;
    if (!snapshotGuard?.sql) throw new Error("Missing TAHAWY component accrual snapshot guard");
    db.exec("DROP TRIGGER trg_commission_component_accrual_matches_snapshot");
    try {
      db.query(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "component-accrual-reversed-terminal", "allocation-reserve-test", "order-reserve-test",
        "project", "1", "EGP", "commission-split-v2-50-20-20-10", "reversed",
        "component-accrual:reversed-terminal",
      );
    } finally {
      db.exec(snapshotGuard.sql);
    }

    expect(() => db.query(
      "UPDATE commission_component_accruals SET status='held' WHERE id='component-accrual-reversed-terminal'",
    ).run()).toThrow(/TAHAWY component accrual reversed status is immutable/);
    expect(db.query(
      "SELECT status FROM commission_component_accruals WHERE id='component-accrual-reversed-terminal'",
    ).get()).toEqual({ status: "reversed" });

    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,parent_role_at_creation,child_role_at_creation) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "referral-edge-reversed-terminal", "merchant-reserve-test", "customer-reserve-test",
      "SW-test-reversed", "reversed", "reviewed reversal fixture", "merchant", "customer",
    );
    expect(() => db.query(
      "UPDATE referral_tree_edges SET status='verified' WHERE id='referral-edge-reversed-terminal'",
    ).run()).toThrow(/reversed referral ancestry is immutable/);
    expect(db.query(
      "SELECT status FROM referral_tree_edges WHERE id='referral-edge-reversed-terminal'",
    ).get()).toEqual({ status: "reversed" });

    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("customer-rejected-edge", "Rejected Edge Customer", "customer-rejected-edge@example.invalid", "test-hash", "test-salt", "customer");
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,parent_role_at_creation,child_role_at_creation) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "referral-edge-rejected-terminal", "merchant-reserve-test", "customer-rejected-edge",
      "SW-test-rejected", "rejected", "reviewed rejection fixture", "merchant", "customer",
    );
    expect(() => db.query(
      "UPDATE referral_tree_edges SET status='verified' WHERE id='referral-edge-rejected-terminal'",
    ).run()).toThrow(/rejected referral ancestry is immutable/);
    expect(db.query(
      "SELECT status FROM referral_tree_edges WHERE id='referral-edge-rejected-terminal'",
    ).get()).toEqual({ status: "rejected" });
  } finally {
    db.close();
  }
});


test("versioned referral ledgers cannot exceed their independent 20% allocation caps", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-cap-v2", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 440, 440, "accepted",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    ).run(
      "allocation-referral-cap-v2", "order-referral-cap-v2", "commission:referral-cap-v2",
      "EGP", 440, 11, 6, 4, 1, 2, 2, "commission-split-v2-50-20-20-10",
    );

    const insertTree = db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    );
    insertTree.run(
      "tree-cap-v2-valid", "allocation-referral-cap-v2", "order-referral-cap-v2",
      "merchant-reserve-test", "customer-reserve-test", 1, 2, "EGP",
      "registration-tree-v1-child-double-parent", "test ancestry", "test attribution",
    );
    // Updating a valid reward must not bypass the component cap enforced on inserts.
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=3 WHERE id='tree-cap-v2-valid'",
    ).run()).toThrow(/referral tree rewards exceed the fixed 20% tree component/);
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=1.5 WHERE id='tree-cap-v2-valid'",
    ).run()).toThrow(/referral tree reward amount must be an exact safe integer minor-unit amount/);
    // An unsafe amount can hit the aggregate/component pool cap before the exact-
    // integer trigger. The invariant under test is that it is rejected unchanged.
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_minor=? WHERE id='tree-cap-v2-valid'",
    ).run(Number.MAX_SAFE_INTEGER + 1))
      .toThrow(/referral tree reward amount must be an exact safe integer minor-unit amount|referral rewards and reserves exceed the aggregate referral share|referral tree rewards exceed the fixed 20% tree component/);
    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });

    // The tree component is only 2 minor units; an additional reward must not
    // consume any of the independent transaction-referral or Association shares.
    db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    ).run(
      "second-tree-beneficiary", "Second Tree Beneficiary", "second-tree@example.invalid",
      "test-hash", "test-salt", "customer",
    );
    expect(() => insertTree.run(
      "tree-cap-v2-overflow", "allocation-referral-cap-v2", "order-referral-cap-v2",
      "second-tree-beneficiary", "merchant-reserve-test", 2, 1, "EGP",
      "registration-tree-v1-child-double-parent", "test ancestry", "test attribution",
    )).toThrow(/referral tree rewards exceed the fixed 20% tree component/);

    const insertTransaction = db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    insertTransaction.run(
      "transaction-cap-v2-valid", "allocation-referral-cap-v2", "order-referral-cap-v2",
      "merchant-reserve-test", "customer-reserve-test", 2, "EGP",
      "transaction-referral-v1", "test reroute evidence",
    );
    // The aggregate referral-share trigger can run before the independent
    // transaction-component cap when both limits are reached at the same time.
    // Temporarily bypass only the aggregate INSERT guard to prove the component
    // cap itself rejects the overflow, then restore the production guard.
    const aggregateTransactionInsertGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_transaction_referral_reward_aggregate_share_cap_insert'",
    ).get() as { sql: string } | undefined;
    if (!aggregateTransactionInsertGuard) throw new Error("Missing aggregate transaction-referral INSERT guard");
    db.exec("DROP TRIGGER trg_transaction_referral_reward_aggregate_share_cap_insert");
    try {
      expect(() => insertTransaction.run(
        "transaction-cap-v2-overflow", "allocation-referral-cap-v2", "order-referral-cap-v2",
        "customer-reserve-test", "merchant-reserve-test", 1, "EGP",
        "transaction-referral-v1", "test reroute evidence",
      )).toThrow(/transaction referral rewards exceed the fixed 20% transaction component/);
    } finally {
      db.exec(aggregateTransactionInsertGuard.sql);
    }

    // Isolate the independent transaction-component UPDATE cap from the shared
    // referral-pool UPDATE guard, which may reject the same overflow first.
    const aggregateTransactionUpdateGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_transaction_referral_reward_aggregate_share_cap_update'",
    ).get() as { sql: string } | undefined;
    if (!aggregateTransactionUpdateGuard) throw new Error("Missing aggregate transaction-referral UPDATE guard");
    db.exec("DROP TRIGGER trg_transaction_referral_reward_aggregate_share_cap_update");
    try {
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET amount_minor=3 WHERE id='transaction-cap-v2-valid'",
      ).run()).toThrow(/transaction referral rewards exceed the fixed 20% transaction component/);
    } finally {
      db.exec(aggregateTransactionUpdateGuard.sql);
    }
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });
    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET amount_minor=1.5 WHERE id='transaction-cap-v2-valid'",
    ).run()).toThrow(/transaction referral reward amount must be an exact safe integer minor-unit amount/);

    // The exact-safe-integer guard is a separate invariant. Bypass the two pool
    // caps only for this unsafe-value assertion, then restore both SQL triggers.
    const unsafeValueGuardNames = [
      "trg_transaction_referral_reward_aggregate_share_cap_update",
      "trg_transaction_referral_reward_component_cap_update",
    ];
    const unsafeValueGuards = unsafeValueGuardNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | undefined;
      if (!row?.sql) throw new Error(`Missing transaction-referral UPDATE guard: ${name}`);
      return row.sql;
    });
    for (const name of unsafeValueGuardNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET amount_minor=? WHERE id='transaction-cap-v2-valid'",
      ).run(Number.MAX_SAFE_INTEGER + 1)).toThrow(/transaction referral reward amount must be an exact safe integer minor-unit amount/);
    } finally {
      for (const sql of unsafeValueGuards) db.transaction(() => db.exec(sql))();
    }
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-cap-v2-valid'",
    ).get()).toEqual({ amount_minor: 2 });

    expect(db.query(
      "SELECT SUM(amount_minor) AS total FROM referral_tree_rewards WHERE allocation_id='allocation-referral-cap-v2'",
    ).get()).toEqual({ total: 2 });
    expect(db.query(
      "SELECT SUM(amount_minor) AS total FROM transaction_referral_rewards WHERE allocation_id='allocation-referral-cap-v2'",
    ).get()).toEqual({ total: 2 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-cap-v2-overflow'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-cap-v2-overflow'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("versioned 50/20/20/10 split conserves every commission remainder from one through twenty", () => {
  const db = createMigratedDatabase();
  const weights = [50, 20, 20, 10] as const;
  try {
    const insertOrder = db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    );

    for (let commission = 1; commission <= 20; commission += 1) {
      const parts = weights.map((weight, componentOrder) => ({
        componentOrder,
        amount: Math.floor((commission * weight) / 100),
        remainder: (commission * weight) % 100,
      }));
      let remainderUnits = commission - parts.reduce((sum, part) => sum + part.amount, 0);
      const ranked = [...parts].sort((a, b) =>
        b.remainder - a.remainder || a.componentOrder - b.componentOrder,
      );
      for (const part of ranked) {
        if (remainderUnits <= 0) break;
        parts[part.componentOrder].amount += 1;
        remainderUnits -= 1;
      }

      const [project, tree, transaction, association] = parts.map((part) => part.amount);
      const orderId = `order-v2-remainder-${commission}`;
      insertOrder.run(
        orderId, "product-reserve-test", "merchant-reserve-test", "Test Customer",
        "0000000000", "Disposable test fixture", 1, commission * 40, commission * 40, "accepted",
      );
      insertAllocation.run(
        `allocation-v2-remainder-${commission}`, orderId, `commission:v2-remainder:${commission}`,
        "EGP", commission * 40, commission, project, tree + transaction, association,
        tree, transaction, "commission-split-v2-50-20-20-10",
      );

      expect(project + tree + transaction + association).toBe(commission);
      expect(db.query(
        "SELECT project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE id=?",
      ).get(`allocation-v2-remainder-${commission}`)).toEqual({
        project_share_minor: project,
        referral_tree_share_minor: tree,
        transaction_referral_share_minor: transaction,
        referral_share_minor: tree + transaction,
        association_pool_minor: association,
      });
    }
  } finally {
    db.close();
  }
});


test("referral reward ledgers reject direct payout-state inserts as well as transitions", () => {
  const db = createMigratedDatabase();
  try {
    // Isolate the payout-state kill switches from allocation-share caps, since
    // this base fixture is intentionally a historical v1 allocation.
    const isolatedGuards = db.query(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND ((tbl_name='referral_tree_rewards' AND (instr(lower(sql),'referral_tree_rule_version')>0 OR instr(lower(sql),'component_cap')>0)) OR (tbl_name='transaction_referral_rewards' AND instr(lower(sql),'component_cap')>0))",
    ).all() as Array<{name:string;sql:string}>;
    if (isolatedGuards.length===0) throw new Error("Missing referral reward policy guards");
    for (const {name} of isolatedGuards) db.exec(`DROP TRIGGER "${name.replaceAll('"','""')}"`);
    try {
      for (const status of ["eligible", "payable", "paid"] as const) {
        expect(() => db.query(
          "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        ).run(
          `tree-direct-payout-${status}`, "allocation-reserve-test", "order-reserve-test",
          "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
          "registration-tree-v1-child-double-parent", "test ancestry", "test attribution", status,
        )).toThrow(/referral tree payout is disabled until attribution and reconciliation controls pass/);

        expect(() => db.query(
          "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
        ).run(
          `transaction-direct-payout-${status}`, "allocation-reserve-test", "order-reserve-test",
          "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
          "transaction-referral-test-v1", "test reroute evidence", status,
        )).toThrow(/transaction referral payout is disabled until reroute proof and reconciliation controls pass/);
      }
    } finally {
      for (const {sql} of isolatedGuards) db.transaction(() => db.exec(sql))();
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id IN ('tree-direct-payout-eligible','tree-direct-payout-payable','tree-direct-payout-paid')",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id IN ('transaction-direct-payout-eligible','transaction-direct-payout-payable','transaction-direct-payout-paid')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("database rejects referral ancestry cycles while preserving the first edge", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,parent_role_at_creation,child_role_at_creation) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "referral-cycle-edge-forward", "merchant-reserve-test", "customer-reserve-test",
      "SWmerchant", "held", "cycle guard integration fixture", "merchant", "customer",
    );

    expect(() => db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,parent_role_at_creation,child_role_at_creation) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "referral-cycle-edge-backward", "customer-reserve-test", "merchant-reserve-test",
      "SWcustomer", "held", "must be rejected as a cycle", "customer", "merchant",
    )).toThrow(/referral ancestry cannot contain a cycle/);

    expect(db.query(
      "SELECT id,parent_user_id,child_user_id,status FROM referral_tree_edges WHERE id LIKE 'referral-cycle-edge-%' ORDER BY id",
    ).all()).toEqual([{
      id: "referral-cycle-edge-forward",
      parent_user_id: "merchant-reserve-test",
      child_user_id: "customer-reserve-test",
      status: "held",
    }]);
  } finally {
    db.close();
  }
});


test("referral reward ledgers reject cross-order allocation attribution", () => {
  const db = createMigratedDatabase();
  try {
    const allocationTreeRule = db.query(
      "SELECT referral_tree_rule_version FROM commission_allocations WHERE id='allocation-reserve-test'",
    ).get() as { referral_tree_rule_version: string };
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-referral-cross-order", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Cross-order attribution fixture", 1, 400, 400, "accepted",
    );

    // Keep this test focused on allocation/order binding rather than the separate
    // v2 component-cap policy; restore the production caps before closing the DB.
    const capNames = [
      "trg_referral_tree_reward_component_cap",
      "trg_transaction_referral_reward_component_cap",
      "trg_referral_tree_reward_tree_rule_matches_allocation",
    ];
    const saved = capNames.map((name) => {
      const row = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name) as { sql: string } | null;
      if (!row?.sql) throw new Error(`Missing referral component cap: ${name}`);
      return row.sql;
    });
    for (const name of capNames) db.exec(`DROP TRIGGER ${name}`);
    try {
      expect(() => db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,referral_tree_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-cross-order-reward", "allocation-reserve-test", "order-referral-cross-order",
        "merchant-reserve-test", "customer-reserve-test", 0, 1, "EGP",
        allocationTreeRule.referral_tree_rule_version, "test ancestry", "test attribution", allocationTreeRule.referral_tree_rule_version,
      )).toThrow(/referral tree reward must match its allocation order and currency/);

      expect(() => db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-cross-order-reward", "allocation-reserve-test", "order-referral-cross-order",
        "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
        "transaction-referral-v1", "test reroute evidence",
      )).toThrow(/transaction referral reward must match its allocation order and currency|v2 transaction referral reward attribution is immutable/);

      // Validly attributed rows must remain bound to the same order and currency after insertion.
      db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,referral_tree_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-update-binding", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, 1, "EGP",
        allocationTreeRule.referral_tree_rule_version, "test ancestry", "test attribution", allocationTreeRule.referral_tree_rule_version,
      );
      expect(() => db.query(
        "UPDATE referral_tree_rewards SET order_id='order-referral-cross-order' WHERE id='tree-update-binding'",
      ).run()).toThrow(/referral tree reward must match its allocation order and currency|v2 referral tree reward attribution is immutable/);
      expect(() => db.query(
        "UPDATE referral_tree_rewards SET currency='USD' WHERE id='tree-update-binding'",
      ).run()).toThrow(/referral tree reward must match its allocation order and currency|v2 referral tree reward attribution is immutable/);
      expect(db.query(
        "SELECT order_id,currency FROM referral_tree_rewards WHERE id='tree-update-binding'",
      ).get()).toEqual({ order_id: "order-reserve-test", currency: "EGP" });

      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-update-binding", "allocation-reserve-test", "order-reserve-test",
        "merchant-reserve-test", "customer-reserve-test", 1, "EGP",
        "transaction-referral-v1", "test reroute evidence",
      );
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET order_id='order-referral-cross-order' WHERE id='transaction-update-binding'",
      ).run()).toThrow(/transaction referral reward must match its allocation order and currency|v2 transaction referral reward attribution is immutable/);
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET currency='USD' WHERE id='transaction-update-binding'",
      ).run()).toThrow(/transaction referral reward must match its allocation order and currency|v2 transaction referral reward attribution is immutable/);
      expect(db.query(
        "SELECT order_id,currency FROM transaction_referral_rewards WHERE id='transaction-update-binding'",
      ).get()).toEqual({ order_id: "order-reserve-test", currency: "EGP" });
    } finally {
      for (const sql of saved) db.transaction(() => db.exec(sql))();
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='tree-cross-order-reward'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='transaction-cross-order-reward'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("allocated order commercial snapshot cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    // createMigratedDatabase seeds this order with a commission allocation.
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({ count: 1 });

    expect(() => db.query(
      "UPDATE orders SET referral_code='rewritten-after-allocation' WHERE id='order-reserve-test'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT referral_code FROM orders WHERE id='order-reserve-test'",
    ).get()).toEqual({ referral_code: null });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("allocated order price and quantity snapshots cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    const mutations = [
      "UPDATE orders SET total_minor=999 WHERE id='order-reserve-test'",
      "UPDATE orders SET unit_price_minor=999 WHERE id='order-reserve-test'",
      "UPDATE orders SET quantity=2 WHERE id='order-reserve-test'",
      "UPDATE orders SET merchant_id='customer-reserve-test' WHERE id='order-reserve-test'",
    ];
    for (const sql of mutations) {
      // Multiple database guards can reject a malformed update; assert rejection
      // and atomic preservation rather than depending on SQLite trigger order.
      expect(() => db.exec(sql)).toThrow();
    }

    expect(db.query(
      "SELECT merchant_id, quantity, unit_price_minor, total_minor FROM orders WHERE id='order-reserve-test'",
    ).get()).toEqual({
      merchant_id: "merchant-reserve-test",
      quantity: 1,
      unit_price_minor: 1000,
      total_minor: 1000,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("unallocated order commercial snapshot cannot be rewritten", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-snapshot-unallocated", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending",
    );

    // No commission allocation exists for this order. The commercial snapshot
    // guard must still prevent changing referral attribution before allocation.
    expect(() => db.query(
      "UPDATE orders SET referral_code='rewritten-referral' WHERE id='order-snapshot-unallocated'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT referral_code FROM orders WHERE id='order-snapshot-unallocated'",
    ).get()).toEqual({ referral_code: null });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-snapshot-unallocated'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("commercial snapshot rewrite cannot be combined with a commission-basis no-op", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-snapshot-combined-rewrite", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending",
    );

    // Current schema requires the basis to match the merchant-listed total.
    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-combined-rewrite'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });

    // Repeating the basis value must not create an exception for rewriting attribution.
    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor=total_minor, referral_code='rewritten-referral' WHERE id='order-snapshot-combined-rewrite'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-combined-rewrite'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-snapshot-combined-rewrite'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});



test("setting the existing commission basis to the order total is an idempotent no-op", () => {
  const db = createMigratedDatabase();
  try {
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "order-snapshot-legacy-basis-only", "product-reserve-test", "merchant-reserve-test",
      "Test Customer", "0000000000", "Disposable test fixture", 1, 1000, 1000, "pending",
    );

    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-legacy-basis-only'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });

    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor=total_minor WHERE id='order-snapshot-legacy-basis-only'",
    ).run()).not.toThrow();

    expect(db.query(
      "SELECT commission_basis_minor, total_minor, referral_code FROM orders WHERE id='order-snapshot-legacy-basis-only'",
    ).get()).toEqual({
      commission_basis_minor: 1000,
      total_minor: 1000,
      referral_code: null,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-snapshot-legacy-basis-only'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});




test("referral reward ledger entries cannot be deleted to erase financial history", () => {
  const db = createMigratedDatabase();
  try {
    // This fixture uses a legacy allocation without a v2 tree-share component.
    // Temporarily bypass only the component-cap trigger to seed a valid historical
    // ledger row; restore the production guard before asserting append-only behavior.
    const treeCapTriggers = db.query(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='referral_tree_rewards' AND sql LIKE '%fixed 20% tree component%'",
    ).all() as { name: string; sql: string }[];
    if (treeCapTriggers.length === 0) throw new Error("Missing referral tree component cap trigger");
    for (const trigger of treeCapTriggers) {
      db.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
    }
    try {
      db.query(
        "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "tree-reward-no-delete",
        "allocation-reserve-test",
        "order-reserve-test",
        "merchant-reserve-test",
        "customer-reserve-test",
        1,
        1,
        "EGP",
        "referral-tree-v1-parent-half-child",
        "test ancestry snapshot",
        "test attribution evidence",
      );
    } finally {
      for (const trigger of treeCapTriggers) db.exec(trigger.sql);
    }
    // Seed the append-only test row independently of already-consumed component
    // caps, then restore every production guard before exercising DELETE behavior.
    const transactionCapTriggers = db.query(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='transaction_referral_rewards' AND (sql LIKE '%fixed 20% transaction component%' OR sql LIKE '%aggregate referral share%')",
    ).all() as { name: string; sql: string }[];
    if (transactionCapTriggers.length === 0) throw new Error("Missing transaction referral pool cap triggers");
    for (const trigger of transactionCapTriggers) {
      db.exec(`DROP TRIGGER "${trigger.name.replace(/"/g, '""')}"`);
    }
    try {
      db.query(
        "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        "transaction-reward-no-delete",
        "allocation-reserve-test",
        "order-reserve-test",
        "merchant-reserve-test",
        "customer-reserve-test",
        1,
        "EGP",
        "transaction-referral-v1",
        "test reroute evidence",
      );
    } finally {
      for (const trigger of transactionCapTriggers) db.exec(trigger.sql);
    }

    expect(() => db.query(
      "DELETE FROM referral_tree_rewards WHERE id='tree-reward-no-delete'",
    ).run()).toThrow(/referral tree rewards cannot be deleted; use compensating entries/);
    expect(() => db.query(
      "DELETE FROM transaction_referral_rewards WHERE id='transaction-reward-no-delete'",
    ).run()).toThrow(/transaction referral rewards cannot be deleted; use compensating entries/);

    expect(db.query(
      "SELECT amount_minor FROM referral_tree_rewards WHERE id='tree-reward-no-delete'",
    ).get()).toEqual({ amount_minor: 1 });
    expect(db.query(
      "SELECT amount_minor FROM transaction_referral_rewards WHERE id='transaction-reward-no-delete'",
    ).get()).toEqual({ amount_minor: 1 });
  } finally {
    db.close();
  }
});


test("referral reserve and beneficiary rewards cannot consume the same pool (reserve first)", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-conservation-a", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')")
      .run("allocation-referral-conservation-a", "order-referral-conservation-a", "commission:referral-conservation-a", "EGP", 400, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);

    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-conservation-a", "allocation-referral-conservation-a", "referral", 4, "no_verified_referral");

    expect(() => db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("tree-reward-double-count-a", "allocation-referral-conservation-a", "order-referral-conservation-a", "merchant-reserve-test", "customer-reserve-test", 0, 1, "EGP", "commission-split-v2-50-20-20-10", "{}", "{}"))
      .toThrow();

    expect(() => db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("referral-surplus-double-count-a", "allocation-referral-conservation-a", "referral", 1, "EGP", "no_referral_attribution", "surplus:referral-conservation-a"))
      .toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE allocation_id='allocation-referral-conservation-a'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE allocation_id='allocation-referral-conservation-a'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserves WHERE allocation_id='allocation-referral-conservation-a' AND bucket_key='referral'").get())
      .toEqual({ amount: 4 });
  } finally {
    db.close();
  }
});

test("referral rewards cannot be followed by a reserve that double-counts the pool (reward first)", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-conservation-b", "product-reserve-test", "merchant-reserve-test", "Test Customer", "0000000000", "Disposable test fixture", 1, 400, 400, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')")
      .run("allocation-referral-conservation-b", "order-referral-conservation-b", "commission:referral-conservation-b", "EGP", 400, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);

    db.query("INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("tree-reward-conservation-b", "allocation-referral-conservation-b", "order-referral-conservation-b", "merchant-reserve-test", "customer-reserve-test", 0, 2, "EGP", "commission-split-v2-50-20-20-10", "{}", "{}");

    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-double-count-b", "allocation-referral-conservation-b", "referral", 3, "no_verified_referral"))
      .toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='reserve-referral-double-count-b'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM referral_tree_rewards WHERE allocation_id='allocation-referral-conservation-b'").get())
      .toEqual({ amount: 2 });
  } finally {
    db.close();
  }
});


test("held referral reserve reclassification requires a fulfilled v2 allocation and exact component caps", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-settlement-guard", "product-reserve-test", "merchant-reserve-test", "Settlement Customer", "0000000000", "Settlement fixture address", 1, 400, 400, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')")
      .run("allocation-referral-settlement-guard", "order-referral-settlement-guard", "commission:referral-settlement-guard", "EGP", 400, 10, "commission-rate-v2-250bp", 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-settlement-guard'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-settlement-guard", "allocation-referral-settlement-guard", "referral", 4, "held_for_review");

    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)")
      .run("settlement-referral-settlement-guard", "allocation-referral-settlement-guard", "order-referral-settlement-guard", "reserve-referral-settlement-guard", "settlement-key-guard", "EGP", "{}", "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels");

    expect(() => db.query("INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("reclass-referral-tree-over-cap", "settlement-referral-settlement-guard", "allocation-referral-settlement-guard", "reserve-referral-settlement-guard", "referral_tree", "budget_surplus", "surplus-tree-over-cap", 3, "EGP", "reclass-key-tree-over-cap"))
      .toThrow(/source, component cap, or destination identity is invalid/);

    expect(() => db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='settlement-referral-settlement-guard'").run())
      .toThrow(/complete conserved held destinations/);
    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-referral-settlement-guard'").get())
      .toEqual({ status: "preparing" });
  } finally {
    db.close();
  }
});


test("referral settlement idempotency replay cannot create a second settlement record", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-test'").run();
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run(
      "reserve-settlement-idempotency",
      "allocation-reserve-test",
      "referral",
      10,
      "held_for_review",
    );

    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)",
    );
    insertSettlement.run(
      "settlement-idempotency-original",
      "allocation-reserve-test",
      "order-reserve-test",
      "reserve-settlement-idempotency",
      "settlement-idempotency-key",
      "EGP",
      '{"review":"first-attempt"}',
      "registration-tree-v1-child-double-parent",
      "referral-distribution-v2-dual-vertical-independent-channels",
    );

    expect(() => insertSettlement.run(
      "settlement-idempotency-replay",
      "allocation-reserve-test",
      "order-reserve-test",
      "reserve-settlement-idempotency",
      "settlement-idempotency-key",
      "EGP",
      '{"review":"replayed-attempt"}',
      "registration-tree-v1-child-double-parent",
      "referral-distribution-v2-dual-vertical-independent-channels",
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id='allocation-reserve-test'",
    ).get()).toEqual({ count: 1 });
    expect(db.query(
      "SELECT id,idempotency_key,status FROM commission_referral_settlements WHERE allocation_id='allocation-reserve-test'",
    ).get()).toEqual({
      id: "settlement-idempotency-original",
      idempotency_key: "settlement-idempotency-key",
      status: "preparing",
    });
  } finally {
    db.close();
  }
});


test("commission allocation idempotency replay cannot create a second allocation for one order", () => {
  const db = createMigratedDatabase();
  try {
    expect(() => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "allocation-reserve-replay",
      "order-reserve-test",
      "commission:reserve-test",
      "EGP",
      1000,
      25,
      13,
      10,
      2,
      5,
      5,
    )).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({ count: 1 });
    expect(db.query(
      "SELECT id,idempotency_key,commission_minor FROM commission_allocations WHERE order_id='order-reserve-test'",
    ).get()).toEqual({
      id: "allocation-reserve-test",
      idempotency_key: "commission:reserve-test",
      commission_minor: 25,
    });
  } finally {
    db.close();
  }
});


test("held referral reserve commits only after exact tree and transaction components reach Budget Surplus", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-conserved", "product-reserve-test", "merchant-reserve-test", "Conservation Customer", "0000000000", "Conservation fixture address", 1, 400, 400, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')")
      .run("allocation-referral-conserved", "order-referral-conserved", "commission:referral-conserved", "EGP", 400, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-conserved'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-conserved", "allocation-referral-conserved", "referral", 4, "held_for_review");
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at) VALUES (?,?,?,?,?,?,?,'preparing',NULL)")
      .run("settlement-referral-conserved", "allocation-referral-conserved", "order-referral-conserved", "reserve-referral-conserved", "settlement-referral-conserved", "EGP", '{"source":"verified-no-referral"}');

    const insertReclassification = db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    insertReclassification.run(
      "reclass-tree-to-surplus",
      "settlement-referral-conserved",
      "allocation-referral-conserved",
      "reserve-referral-conserved",
      "referral_tree",
      "budget_surplus",
      "surplus-referral-conserved",
      2,
      "EGP",
      "reclass-tree-to-surplus",
    );
    insertReclassification.run(
      "reclass-transaction-to-surplus",
      "settlement-referral-conserved",
      "allocation-referral-conserved",
      "reserve-referral-conserved",
      "transaction_referral",
      "budget_surplus",
      "surplus-referral-conserved",
      2,
      "EGP",
      "reclass-transaction-to-surplus",
    );

    db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
      .run("surplus-referral-conserved", "allocation-referral-conserved", "referral", 4, "EGP", "no_referral_attribution", "surplus-referral-conserved");

    db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='settlement-referral-conserved'").run();

    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-referral-conserved'").get())
      .toEqual({ status: "committed" });
    expect(db.query("SELECT SUM(amount_minor) AS amount FROM commission_reserve_reclassifications WHERE settlement_id='settlement-referral-conserved'").get())
      .toEqual({ amount: 4 });
    expect(db.query("SELECT amount_minor,reason FROM budget_surplus_entries WHERE id='surplus-referral-conserved'").get())
      .toEqual({ amount_minor: 4, reason: "no_referral_attribution" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-referral-conserved'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 4, pending_minor: 0 });

    // A committed settlement is terminal: neither its attribution evidence nor its
    // status can be rewritten, and the append-only record cannot be deleted.
    expect(() => db.query("UPDATE commission_referral_settlements SET status='preparing' WHERE id='settlement-referral-conserved'").run())
      .toThrow(/referral settlement header facts are immutable/);
    expect(() => db.query("UPDATE commission_referral_settlements SET attribution_snapshot='{}' WHERE id='settlement-referral-conserved'").run())
      .toThrow(/referral settlement header facts are immutable/);
    expect(() => db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-referral-conserved'").run())
      .toThrow(/referral settlement records are append-only/);
    expect(db.query("SELECT status,attribution_snapshot FROM commission_referral_settlements WHERE id='settlement-referral-conserved'").get())
      .toEqual({ status: "committed", attribution_snapshot: '{"source":"verified-no-referral"}' });
  } finally {
    db.close();
  }
});


test("incomplete referral reserve reclassification rolls back destination and ledger rows atomically", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-rollback", "product-reserve-test", "merchant-reserve-test", "Rollback Customer", "0000000000", "Rollback fixture address", 1, 400, 400, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')")
      .run("allocation-referral-rollback", "order-referral-rollback", "commission:referral-rollback", "EGP", 400, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-rollback'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-rollback", "allocation-referral-rollback", "referral", 4, "held_for_review");
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)")
      .run("settlement-referral-rollback", "allocation-referral-rollback", "order-referral-rollback", "reserve-referral-rollback", "settlement-referral-rollback", "EGP", '{"source":"rollback-test"}', "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels");

    const insertReclassification = db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertSurplus = db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    );

    expect(() => db.transaction(() => {
      insertReclassification.run(
        "reclass-tree-rollback",
        "settlement-referral-rollback",
        "allocation-referral-rollback",
        "reserve-referral-rollback",
        "referral_tree",
        "budget_surplus",
        "surplus-referral-rollback",
        2,
        "EGP",
        "reclass-tree-rollback",
      );
      insertSurplus.run(
        "surplus-referral-rollback",
        "allocation-referral-rollback",
        "referral",
        2,
        "EGP",
        "no_referral_attribution",
        "surplus-referral-rollback",
      );
      db.query("UPDATE commission_referral_settlements SET status='committed', committed_at=datetime('now') WHERE id='settlement-referral-rollback'").run();
    })()).toThrow(/complete conserved held destinations/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-referral-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id='surplus-referral-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-referral-rollback'").get())
      .toEqual({ status: "preparing" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-referral-rollback'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 0, pending_minor: 0 });
  } finally {
    db.close();
  }
});


test("reserve reclassification idempotency replay cannot create or rewrite a second component row", () => {
  const db = createMigratedDatabase();
  try {
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-test'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-reclass-idempotency", "allocation-reserve-test", "referral", 10, "held_for_review");
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)")
      .run("settlement-reclass-idempotency", "allocation-reserve-test", "order-reserve-test", "reserve-reclass-idempotency", "settlement-reclass-idempotency", "EGP", '{"source":"idempotency-test"}', "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels");

    const insertReclassification = db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    insertReclassification.run(
      "reclass-idempotency-original",
      "settlement-reclass-idempotency",
      "allocation-reserve-test",
      "reserve-reclass-idempotency",
      "referral_tree",
      "budget_surplus",
      "surplus-reclass-idempotency",
      2,
      "EGP",
      "reclass-idempotency-key",
    );

    expect(() => insertReclassification.run(
      "reclass-idempotency-replay",
      "settlement-reclass-idempotency",
      "allocation-reserve-test",
      "reserve-reclass-idempotency",
      "referral_tree",
      "budget_surplus",
      "surplus-reclass-idempotency-altered",
      2,
      "EGP",
      "reclass-idempotency-key",
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-reclass-idempotency'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id,component_key,destination_id,amount_minor,idempotency_key FROM commission_reserve_reclassifications WHERE settlement_id='settlement-reclass-idempotency'").get())
      .toEqual({
        id: "reclass-idempotency-original",
        component_key: "referral_tree",
        destination_id: "surplus-reclass-idempotency",
        amount_minor: 2,
        idempotency_key: "reclass-idempotency-key",
      });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-reclass-idempotency'").get())
      .toEqual({ gross_minor: 10, consumed_minor: 2, pending_minor: 2 });
  } finally {
    db.close();
  }
});


test("referral reserve destination mismatch rolls back the reclassification and surplus write atomically", () => {
  const db = createMigratedDatabase();
  try {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("order-referral-destination-rollback", "product-reserve-test", "merchant-reserve-test", "Destination Rollback Customer", "0000000000", "Destination rollback fixture", 1, 400, 400, "accepted");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')")
      .run("allocation-referral-destination-rollback", "order-referral-destination-rollback", "commission:referral-destination-rollback", "EGP", 400, 10, 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-referral-destination-rollback'").run();
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
      .run("reserve-referral-destination-rollback", "allocation-referral-destination-rollback", "referral", 4, "held_for_review");
    db.query("INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)")
      .run("settlement-referral-destination-rollback", "allocation-referral-destination-rollback", "order-referral-destination-rollback", "reserve-referral-destination-rollback", "settlement-referral-destination-rollback", "EGP", '{"source":"destination-rollback-test"}', "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels");

    const insertReclassification = db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertSurplus = db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    );

    expect(() => db.transaction(() => {
      insertReclassification.run(
        "reclass-tree-destination-rollback",
        "settlement-referral-destination-rollback",
        "allocation-referral-destination-rollback",
        "reserve-referral-destination-rollback",
        "referral_tree",
        "budget_surplus",
        "surplus-referral-destination-rollback",
        1,
        "EGP",
        "reclass-tree-destination-rollback",
      );
      // The destination write deliberately disagrees with the exact predeclared amount.
      insertSurplus.run(
        "surplus-referral-destination-rollback",
        "allocation-referral-destination-rollback",
        "referral",
        2,
        "EGP",
        "no_referral_attribution",
        "surplus-referral-destination-rollback",
      );
    })()).toThrow(/exact reserve reclassification|Budget Surplus referral amount exceeds unallocated referral share/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-referral-destination-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE id='surplus-referral-destination-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-referral-destination-rollback'").get())
      .toEqual({ status: "preparing" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-referral-destination-rollback'").get())
      .toEqual({ gross_minor: 4, consumed_minor: 0, pending_minor: 0 });
  } finally {
    db.close();
  }
});


test("migration 0246 rejects reusing an existing Budget Surplus destination across referral components", () => {
  const db = createMigratedDatabase();
  try {
    const insertOrder = db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertAllocation = db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'referral-channel-v2-full-share-to-sole-verified-path')",
    );
    const insertReserve = db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    );
    const insertSettlement = db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version) VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)",
    );
    const insertReclassification = db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );

    for (const suffix of ["existing-destination", "reuse-attempt"]) {
      const orderId = `order-0246-${suffix}`;
      const allocationId = `allocation-0246-${suffix}`;
      insertOrder.run(orderId, "product-reserve-test", "merchant-reserve-test", "0246 Fixture", "0000000000", "Disposable 0246 fixture", 1, 400, 400, "accepted");
      insertAllocation.run(allocationId, orderId, `commission:0246:${suffix}`, "EGP", 400, 10, "commission-rate-v2-250bp", 5, 4, 1, "commission-split-v2-50-20-20-10", 2, 2);
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
      insertReserve.run(`reserve-0246-${suffix}`, allocationId, "referral", 4, "held_for_review");
      insertSettlement.run(`settlement-0246-${suffix}`, allocationId, orderId, `reserve-0246-${suffix}`, `settlement-key-0246-${suffix}`, "EGP", `{"source":"${suffix}"}`, "registration-tree-v1-child-double-parent", "referral-distribution-v2-dual-vertical-independent-channels");
    }

    insertReclassification.run(
      "reclass-0246-existing-tree",
      "settlement-0246-existing-destination",
      "allocation-0246-existing-destination",
      "reserve-0246-existing-destination",
      "referral_tree",
      "budget_surplus",
      "surplus-0246-shared-destination",
      2,
      "EGP",
      "reclass-key-0246-existing-tree",
    );
    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "surplus-0246-shared-destination",
      "allocation-0246-existing-destination",
      "referral",
      2,
      "EGP",
      "no_referral_attribution",
      "surplus-key-0246-existing-destination",
    );

    expect(() => insertReclassification.run(
      "reclass-0246-reuse-transaction",
      "settlement-0246-reuse-attempt",
      "allocation-0246-reuse-attempt",
      "reserve-0246-reuse-attempt",
      "transaction_referral",
      "budget_surplus",
      "surplus-0246-shared-destination",
      2,
      "EGP",
      "reclass-key-0246-reuse-transaction",
    )).toThrow(/source, component cap, or destination identity is invalid/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE destination_id='surplus-0246-shared-destination'",
    ).get()).toEqual({ count: 1 });
    expect(db.query(
      "SELECT allocation_id,amount_minor,reason FROM budget_surplus_entries WHERE id='surplus-0246-shared-destination'",
    ).get()).toEqual({
      allocation_id: "allocation-0246-existing-destination",
      amount_minor: 2,
      reason: "no_referral_attribution",
    });
    expect(db.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-0246-reuse-attempt'",
    ).get()).toEqual({ gross_minor: 4, consumed_minor: 0, pending_minor: 0 });
    expect(db.query(
      "SELECT status,committed_at FROM commission_referral_settlements WHERE id='settlement-0246-reuse-attempt'",
    ).get()).toEqual({ status: "preparing", committed_at: null });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-0246-reuse-attempt'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("migration 0245 preserves populated route notifications and their read state", () => {
  const db = createMigratedDatabase("0245_general_notifications_with_scoped_stockout_audit.sql");
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("merchant-0245-receiver", "0245 Receiving Merchant", "0245-receiver@example.invalid", "test-hash", "test-salt", "merchant");
    db.query("INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,?,?)")
      .run("canonical-0245-product", "0245 Brand", "0245 Model", "new", JSON.stringify(["0245 Brand", "0245 Model", "2026"]), "verified", "2026-11-18T00:00:00Z");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id,status) VALUES (?,?,?,?,?,?,?)")
      .run("product-0245-origin", "merchant-reserve-test", "0245 Origin", 1000, 1, "canonical-0245-product", "active");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id,status) VALUES (?,?,?,?,?,?,?)")
      .run("product-0245-receiver", "merchant-0245-receiver", "0245 Receiver", 1000, 5, "canonical-0245-product", "active");
    // These rows intentionally represent pre-V2 allocations; the current
    // channel guard applies only to new allocations after the policy rollout.
    db.exec("DROP TRIGGER IF EXISTS trg_commission_allocations_require_current_referral_channel_rule; DROP TRIGGER IF EXISTS trg_commission_allocations_new_rows_require_current_policy");
    const fulfillmentGuards = db.query(
      "SELECT name,sql FROM sqlite_schema WHERE type='trigger' AND tbl_name='orders' AND instr(lower(sql),'fulfilled')>0 AND instr(lower(sql),'commission')>0",
    ).all() as Array<{name:string;sql:string}>;
    for (const {name} of fulfillmentGuards) db.exec(`DROP TRIGGER "${name.replaceAll('"','""')}"`);
    for (let index = 1; index <= 3; index += 1) {
      const orderId = `order-0245-prior-sale-${index}`;
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .run(orderId, "product-0245-origin", "merchant-reserve-test", `Prior Buyer ${index}`, "0000000000", "Disposable prior sale", 1, 1000, 1000, "accepted", "canonical-0245-product");
      db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run(`allocation-0245-prior-sale-${index}`, orderId, `commission:0245-prior-sale-${index}`, "EGP", 1000, 10, 5, 4, 1, "commission-split-v1-50-40-10");
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
    }
    for (const {sql} of fulfillmentGuards) db.transaction(() => db.exec(sql))();
    // Drive the real depletion transition so migration 0162 creates the open
    // merchant-level episode required by the later route guard.
    db.query("UPDATE products SET stock=0 WHERE id='product-0245-origin'").run();
    db.query("INSERT INTO stockout_referral_routes (id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,confirmed_fulfilled_sales,identity_verified,original_stock_at_route,attempt_no,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("route-0245-populated", "product-0245-origin", "merchant-reserve-test", "product-0245-receiver", "merchant-0245-receiver", "canonical-0245-product", "2026", 3, 1, 0, 1, "route-key-0245-populated");

    expect(() => db.query(
      "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-0245-populated'",
    ).run()).toThrow(/both merchants have durable notifications/);

    const insertNotification = db.query(
      "INSERT INTO user_notifications (id,user_id,kind,route_id,title,message,created_at,read_at) VALUES (?,?,?,?,?,?,?,?)",
    );
    insertNotification.run("notification-0245-origin", "merchant-reserve-test", "stockout_referral", "route-0245-populated", "Origin notice", "Stockout route created", "2026-11-18T09:00:00Z", "2026-11-18T09:05:00Z");
    insertNotification.run("notification-0245-receiver", "merchant-0245-receiver", "stockout_referral", "route-0245-populated", "Receiver notice", "A route was referred to your store", "2026-11-18T09:00:00Z", null);

    const migration = readFileSync(
      join(new URL("../migrations/", import.meta.url).pathname, "0245_general_notifications_with_scoped_stockout_audit.sql"),
      "utf8",
    );
    applyTestMigration(db, "0245_general_notifications_with_scoped_stockout_audit.sql", migration);

    expect(db.query(
      "SELECT id,user_id,kind,route_id,title,message,created_at,read_at FROM user_notifications ORDER BY id",
    ).all()).toEqual([
      {
        id: "notification-0245-origin",
        user_id: "merchant-reserve-test",
        kind: "stockout_referral",
        route_id: "route-0245-populated",
        title: "Origin notice",
        message: "Stockout route created",
        created_at: "2026-11-18T09:00:00Z",
        read_at: "2026-11-18T09:05:00Z",
      },
      {
        id: "notification-0245-receiver",
        user_id: "merchant-0245-receiver",
        kind: "stockout_referral",
        route_id: "route-0245-populated",
        title: "Receiver notice",
        message: "A route was referred to your store",
        created_at: "2026-11-18T09:00:00Z",
        read_at: null,
      },
    ]);

    db.query("INSERT INTO user_notifications (id,user_id,kind,route_id,title,message,created_at) VALUES (?,?,?,?,?,?,?)")
      .run("notification-0245-general", "customer-reserve-test", "order_update", null, "Order update", "Your order changed", "2026-11-18T09:10:00Z");
    db.query("UPDATE user_notifications SET read_at='2026-11-18T09:11:00Z' WHERE id='notification-0245-general'").run();
    expect(db.query("SELECT kind,route_id,read_at FROM user_notifications WHERE id='notification-0245-general'").get())
      .toEqual({ kind: "order_update", route_id: null, read_at: "2026-11-18T09:11:00Z" });

    expect(() => db.query("UPDATE user_notifications SET message='tampered' WHERE id='notification-0245-origin'").run())
      .toThrow(/stockout notification audit/);
    expect(() => db.query("DELETE FROM user_notifications WHERE id='notification-0245-origin'").run())
      .toThrow(/stockout notification audit/);
    expect(db.query("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_user_notifications_inbox'").get())
      .toEqual({ name: "idx_user_notifications_inbox" });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    db.query("UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-0245-populated'").run();
    expect(db.query("SELECT route_status FROM stockout_referral_routes WHERE id='route-0245-populated'").get())
      .toEqual({ route_status: "restock_notified" });
  } finally {
    db.close();
  }
});
