import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

const SNAPSHOT = {
  commission_snapshot_required: 1,
  commission_policy_version: "commission-policy-v5-ordinary-250bp-buyer-seller",
  commission_transaction_kind: "ordinary_sale",
  commission_rate_rule_version: "commission-rate-v2-250bp",
  commission_rate_basis_points: 250,
  commission_payer_rule_version: "commission-payer-v2-buyer-seller-half",
  commission_payer: "buyer_and_seller",
  commission_split_rule_version: "commission-split-v2-50-20-20-10",
  commission_total_minor: 200,
  buyer_commission_minor: 100,
  seller_commission_minor: 100,
  commission_rounding_surplus_minor: 0,
  buyer_payable_total_minor: 8_100,
  seller_net_minor: 7_900,
};

function createDatabase(maxMigration = Number.POSITIVE_INFINITY) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && Number(name.slice(0, 4)) <= maxMigration)
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("buyer-fee-merchant", "Buyer Fee Merchant", "buyer-fee-merchant@example.invalid", "hash", "salt", "merchant");
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("buyer-fee-customer", "Buyer Fee Customer", "buyer-fee-customer@example.invalid", "hash", "salt", "customer");
  db.query(
    "INSERT INTO products (id,owner_id,title,price_minor,currency,stock) VALUES (?,?,?,?,?,?)",
  ).run("buyer-fee-product", "buyer-fee-merchant", "Buyer Fee Fixture", 4_000, "EGP", 20);
  return db;
}

function insertOrder(db: Database, id: string, snapshot: Record<string, unknown> = SNAPSHOT, currency = "EGP", unitPriceMinor = 4_000, quantity = 2) {
  const fields = Object.keys(snapshot);
  const values = fields.map((field) => snapshot[field]);
  const columns = [
    "id", "product_id", "merchant_id", "customer_name", "customer_phone",
    "delivery_address", "quantity", "unit_price_minor", "total_minor",
    "commission_basis_minor", "currency", "status", ...fields,
  ];
  const placeholders = columns.map(() => "?").join(",");
  db.query(`INSERT INTO orders (${columns.join(",")}) VALUES (${placeholders})`).run(
    id, "buyer-fee-product", "buyer-fee-merchant", "Buyer Fee Customer",
    "01000000000", "Test address, Cairo", quantity, unitPriceMinor, unitPriceMinor * quantity, unitPriceMinor * quantity,
    currency, "pending", ...values,
  );
}

function insertCurrentCommissionAllocation(
  db: Database, orderId: string, id: string, grossMinor = 8_000, commissionMinor = 200, roundingSurplusMinor = 0,
) {
  const distributable = commissionMinor - roundingSurplusMinor;
  const projectShare = distributable === 0 ? 0 : distributable === 200 ? 100 : distributable;
  const referralShare = distributable === 200 ? 80 : 0;
  const associationShare = distributable === 200 ? 20 : 0;
  const referralTreeShare = distributable === 200 ? 40 : 0;
  const transactionReferralShare = distributable === 200 ? 40 : 0;
  const tahawyTotal = BigInt(grossMinor) * 2_500_000n;
  const projectTahawy = tahawyTotal * 50n / 100n;
  const referralTreeTahawy = tahawyTotal * 20n / 100n;
  const transactionReferralTahawy = tahawyTotal * 20n / 100n;
  const associationTahawy = tahawyTotal - projectTahawy - referralTreeTahawy - transactionReferralTahawy;
  db.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,rounding_surplus_minor,
       commission_rate_rule_version,project_share_minor,referral_share_minor,
       association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
       commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,
       transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,
       rule_version,referral_channel_rule_version)
     VALUES (?,?,?,'EGP',?,?,?,'commission-rate-v2-250bp',?,?,?,?,?,?,?,?,?,?,
       'commission-tahawy-v1-50-20-20-10','commission-split-v2-50-20-20-10',
       'referral-channel-v2-full-share-to-sole-verified-path')`,
  ).run(
    id, orderId, "commission:" + orderId, grossMinor, commissionMinor, roundingSurplusMinor,
    projectShare, referralShare, associationShare, referralTreeShare, transactionReferralShare,
    tahawyTotal.toString(), projectTahawy.toString(), referralTreeTahawy.toString(),
    transactionReferralTahawy.toString(), associationTahawy.toString(),
  );
}

test("0153/0154 preserve populated legacy orders and block unverified legacy fulfillment", () => {
  const db = createDatabase(136);
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  try {
    insertOrder(db, "legacy-fulfilled-before-snapshot-migration", {});
    db.query("UPDATE orders SET status='accepted' WHERE id='legacy-fulfilled-before-snapshot-migration'").run();
    insertCurrentCommissionAllocation(db, "legacy-fulfilled-before-snapshot-migration", "legacy-fulfilled-allocation");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='legacy-fulfilled-before-snapshot-migration'").run();

    insertOrder(db, "legacy-accepted-before-snapshot-migration", {});
    db.query("UPDATE orders SET status='accepted' WHERE id='legacy-accepted-before-snapshot-migration'").run();

    const allocationBefore = db.query(
      "SELECT id,order_id,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,rule_version,status FROM commission_allocations WHERE id='legacy-fulfilled-allocation'",
    ).get();
    const fulfilledBefore = db.query(
      "SELECT id,status,total_minor,commission_basis_minor,currency FROM orders WHERE id='legacy-fulfilled-before-snapshot-migration'",
    ).get();

    db.exec(readFileSync(join(migrationDir, "0153_buyer_paid_commission_order_snapshot.sql"), "utf8"));
    db.exec(readFileSync(join(migrationDir, "0154_commission_allocation_order_snapshot_guard.sql"), "utf8"));

    expect(db.query(
      "SELECT id,status,total_minor,commission_basis_minor,currency,commission_snapshot_required,commission_policy_version,commission_rate_rule_version,commission_payer,commission_split_rule_version FROM orders WHERE id='legacy-fulfilled-before-snapshot-migration'",
    ).get()).toEqual({
      ...fulfilledBefore,
      commission_snapshot_required: 0,
      commission_policy_version: null,
      commission_rate_rule_version: null,
      commission_payer: null,
      commission_split_rule_version: null,
    });
    expect(db.query(
      "SELECT id,order_id,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,rule_version,status FROM commission_allocations WHERE id='legacy-fulfilled-allocation'",
    ).get()).toEqual(allocationBefore);
    expect(db.query(
      "SELECT id,status,commission_snapshot_required,commission_policy_version,commission_rate_rule_version,commission_payer FROM orders WHERE id='legacy-accepted-before-snapshot-migration'",
    ).get()).toEqual({
      id: "legacy-accepted-before-snapshot-migration",
      status: "accepted",
      commission_snapshot_required: 0,
      commission_policy_version: null,
      commission_rate_rule_version: null,
      commission_payer: null,
    });
    expect(() => db.query(
      "UPDATE orders SET status='fulfilled' WHERE id='legacy-accepted-before-snapshot-migration'",
    ).run()).toThrow(/fulfillment requires a complete immutable buyer-paid commission snapshot|legacy order without buyer-paid commission snapshot cannot be fulfilled/);
    expect(db.query(
      "SELECT status FROM orders WHERE id='legacy-accepted-before-snapshot-migration'",
    ).get()).toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});


test("new ordinary order persists a complete buyer-paid 250bp snapshot without changing merchant gross", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "buyer-fee-valid");
    expect(db.query(
      "SELECT total_minor,commission_basis_minor,commission_snapshot_required,commission_total_minor,buyer_commission_minor,seller_commission_minor,commission_rounding_surplus_minor,buyer_payable_total_minor,seller_net_minor FROM orders WHERE id='buyer-fee-valid'",
    ).get()).toEqual({
      total_minor: 8_000,
      commission_basis_minor: 8_000,
      commission_snapshot_required: 1,
      commission_total_minor: 200,
      buyer_commission_minor: 100,
      seller_commission_minor: 100,
      commission_rounding_surplus_minor: 0,
      buyer_payable_total_minor: 8_100,
      seller_net_minor: 7_900,
    });
  } finally {
    db.close();
  }
});

test("database rejects partial or policy-invalid buyer commission snapshots", () => {
  const invalid: Array<[string, Record<string, unknown>, string?]> = [
    ["partial-snapshot", { commission_snapshot_required: 1, commission_payer: "buyer" }],
    ["wrong-payer", { ...SNAPSHOT, commission_payer: "seller" }],
    ["wrong-rate", { ...SNAPSHOT, commission_rate_basis_points: 100 }],
    ["wrong-fee", { ...SNAPSHOT, commission_total_minor: 199, buyer_commission_minor: 99, seller_commission_minor: 99, commission_rounding_surplus_minor: 1, buyer_payable_total_minor: 8_099 }],
    ["seller-fee", { ...SNAPSHOT, seller_commission_minor: 101 }],
    ["wrong-buyer-total", { ...SNAPSHOT, buyer_payable_total_minor: 8_101 }],
    ["wrong-seller-net", { ...SNAPSHOT, seller_net_minor: 7_901 }],
    ["wrong-currency", { ...SNAPSHOT }, "USD"],
  ];
  const db = createDatabase();
  try {
    for (const [id, snapshot, currency] of invalid) {
      expect(() => insertOrder(db, `buyer-fee-${id}`, snapshot, currency ?? "EGP")).toThrow();
    }
    expect(db.query(
      "SELECT COUNT(*) AS count FROM orders WHERE id LIKE 'buyer-fee-wrong-%' OR id='buyer-fee-seller-fee'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("database fulfillment guard independently validates the complete buyer-paid snapshot", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "buyer-fee-fulfillment-valid");
    db.query("UPDATE orders SET status='accepted' WHERE id='buyer-fee-fulfillment-valid'").run();
    insertCurrentCommissionAllocation(db, "buyer-fee-fulfillment-valid", "buyer-fee-fulfillment-valid-allocation");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='buyer-fee-fulfillment-valid'").run();
    expect(db.query("SELECT status FROM orders WHERE id='buyer-fee-fulfillment-valid'").get())
      .toEqual({ status: "fulfilled" });

    insertOrder(db, "buyer-fee-fulfillment-legacy", { commission_snapshot_required: 0 });
    db.query("UPDATE orders SET status='accepted' WHERE id='buyer-fee-fulfillment-legacy'").run();
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='buyer-fee-fulfillment-legacy'").run())
      .toThrow(/fulfillment requires a complete immutable buyer-paid commission snapshot|legacy order without buyer-paid commission snapshot cannot be fulfilled/);
    expect(db.query("SELECT status FROM orders WHERE id='buyer-fee-fulfillment-legacy'").get())
      .toEqual({ status: "accepted" });

    insertOrder(db, "buyer-fee-fulfillment-corrupt");
    db.query("UPDATE orders SET status='accepted' WHERE id='buyer-fee-fulfillment-corrupt'").run();
    insertCurrentCommissionAllocation(db, "buyer-fee-fulfillment-corrupt", "buyer-fee-fulfillment-corrupt-allocation");
    db.query("DROP TRIGGER trg_orders_buyer_commission_snapshot_immutable").run();
    db.query("UPDATE orders SET buyer_payable_total_minor=8201 WHERE id='buyer-fee-fulfillment-corrupt'").run();
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='buyer-fee-fulfillment-corrupt'").run())
      .toThrow(/fulfillment requires a complete immutable buyer-paid commission snapshot/);
    expect(db.query("SELECT status FROM orders WHERE id='buyer-fee-fulfillment-corrupt'").get())
      .toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});

test("legacy accepted orders without a payer snapshot cannot be fulfilled directly", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "legacy-snapshotless-order", { commission_snapshot_required: 0 });
    db.query("UPDATE orders SET status='accepted' WHERE id='legacy-snapshotless-order'").run();
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='legacy-snapshotless-order'").run())
      .toThrow();
    expect(db.query("SELECT status,commission_snapshot_required FROM orders WHERE id='legacy-snapshotless-order'").get())
      .toEqual({ status: "accepted", commission_snapshot_required: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='legacy-snapshotless-order'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("commission allocation must match the immutable buyer-paid order snapshot", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "buyer-fee-allocation-valid");
    db.query("UPDATE orders SET status='accepted' WHERE id='buyer-fee-allocation-valid'").run();
    insertCurrentCommissionAllocation(db, "buyer-fee-allocation-valid", "buyer-fee-allocation-valid-row");
    expect(db.query(
      "SELECT gross_minor,commission_minor,commission_rate_rule_version,rule_version FROM commission_allocations WHERE order_id='buyer-fee-allocation-valid'",
    ).get()).toEqual({
      gross_minor: 8_000,
      commission_minor: 200,
      commission_rate_rule_version: "commission-rate-v2-250bp",
      rule_version: "commission-split-v2-50-20-20-10",
    });
    db.query("UPDATE orders SET status='fulfilled' WHERE id='buyer-fee-allocation-valid'").run();
    expect(db.query("SELECT status FROM orders WHERE id='buyer-fee-allocation-valid'").get()).toEqual({ status: "fulfilled" });
  } finally {
    db.close();
  }
});

test("database rejects a commission allocation when the order payer snapshot is inconsistent", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "buyer-fee-allocation-tampered");
    db.query("UPDATE orders SET status='accepted' WHERE id='buyer-fee-allocation-tampered'").run();
    // Simulate a corrupted row below the application boundary. The allocation
    // trigger must still reject it even if the order immutability guard is bypassed.
    db.query("DROP TRIGGER trg_orders_buyer_commission_snapshot_immutable").run();
    db.query("UPDATE orders SET buyer_commission_minor=201 WHERE id='buyer-fee-allocation-tampered'").run();
    expect(() => insertCurrentCommissionAllocation(db, "buyer-fee-allocation-tampered", "buyer-fee-allocation-tampered-row"))
      .toThrow(/commission allocation must match the immutable buyer-paid order snapshot/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='buyer-fee-allocation-tampered'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("legacy orders keep NULL commission payer snapshots and cannot be partially initialized", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "buyer-fee-legacy", { commission_snapshot_required: 0 });
    expect(db.query(
      "SELECT commission_snapshot_required,commission_policy_version,buyer_commission_minor,buyer_payable_total_minor FROM orders WHERE id='buyer-fee-legacy'",
    ).get()).toEqual({
      commission_snapshot_required: 0,
      commission_policy_version: null,
      buyer_commission_minor: null,
      buyer_payable_total_minor: null,
    });
    expect(() => db.query(
      "UPDATE orders SET commission_snapshot_required=1 WHERE id='buyer-fee-legacy'",
    ).run()).toThrow(/order commission payer and amount snapshots are immutable/);
  } finally {
    db.close();
  }
});

test("buyer-paid commission snapshot fields are immutable after order creation", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "buyer-fee-immutable");
    for (const sql of [
      "UPDATE orders SET buyer_commission_minor=201 WHERE id='buyer-fee-immutable'",
      "UPDATE orders SET buyer_payable_total_minor=8201 WHERE id='buyer-fee-immutable'",
      "UPDATE orders SET commission_payer='seller' WHERE id='buyer-fee-immutable'",
      "UPDATE orders SET commission_rate_basis_points=100 WHERE id='buyer-fee-immutable'",
    ]) {
      expect(() => db.query(sql).run()).toThrow(/order commission payer and amount snapshots are immutable/);
    }
    expect(db.query(
      "SELECT buyer_commission_minor,buyer_payable_total_minor,commission_payer,commission_rate_basis_points FROM orders WHERE id='buyer-fee-immutable'",
    ).get()).toEqual({
      buyer_commission_minor: 100,
      buyer_payable_total_minor: 8_100,
      commission_payer: "buyer_and_seller",
      commission_rate_basis_points: 250,
    });
  } finally {
    db.close();
  }
});

test("pre-launch order rows keep every commission snapshot field NULL", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "prelaunch-order-without-commission", { commission_snapshot_required: 0 });
    expect(db.query(
      `SELECT commission_snapshot_required,commission_policy_version,commission_transaction_kind,
        commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
        commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,
        seller_commission_minor,buyer_payable_total_minor,seller_net_minor
       FROM orders WHERE id='prelaunch-order-without-commission'`,
    ).get()).toEqual({
      commission_snapshot_required: 0,
      commission_policy_version: null,
      commission_transaction_kind: null,
      commission_rate_rule_version: null,
      commission_rate_basis_points: null,
      commission_payer_rule_version: null,
      commission_payer: null,
      commission_split_rule_version: null,
      commission_total_minor: null,
      buyer_commission_minor: null,
      seller_commission_minor: null,
      buyer_payable_total_minor: null,
      seller_net_minor: null,
    });
    db.query("UPDATE orders SET status='accepted' WHERE id='prelaunch-order-without-commission'").run();
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='prelaunch-order-without-commission'").run())
      .toThrow(/fulfillment requires a complete immutable buyer-paid commission snapshot|legacy order without buyer-paid commission snapshot cannot be fulfilled/);
    expect(db.query("SELECT status FROM orders WHERE id='prelaunch-order-without-commission'").get())
      .toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});

test("odd commission minor unit is booked to the separate owner-held rounding surplus ledger", () => {
  const db = createDatabase();
  try {
    const oddSnapshot = {
      ...SNAPSHOT,
      commission_total_minor: 1,
      buyer_commission_minor: 0,
      seller_commission_minor: 0,
      commission_rounding_surplus_minor: 1,
      buyer_payable_total_minor: 20,
      seller_net_minor: 20,
    };
    insertOrder(db, "buyer-fee-odd-rounding", oddSnapshot, "EGP", 20, 1);
    db.query("UPDATE orders SET status='accepted' WHERE id='buyer-fee-odd-rounding'").run();
    insertCurrentCommissionAllocation(db, "buyer-fee-odd-rounding", "buyer-fee-odd-rounding-allocation", 20, 1, 1);
    expect(db.query(
      "SELECT allocation_id,order_id,amount_minor,currency,reason,owner_review_status,visibility_scope FROM budget_surplus_commission_rounding_entries WHERE order_id='buyer-fee-odd-rounding'",
    ).get()).toEqual({
      allocation_id: "buyer-fee-odd-rounding-allocation",
      order_id: "buyer-fee-odd-rounding",
      amount_minor: 1,
      currency: "EGP",
      reason: "indivisible_commission_minor_unit",
      owner_review_status: "held_for_owner_review",
      visibility_scope: "owner_developer_only",
    });
    expect(() => db.query(
      "UPDATE budget_surplus_commission_rounding_entries SET amount_minor=0 WHERE order_id='buyer-fee-odd-rounding'",
    ).run()).toThrow(/commission rounding surplus entries are immutable/);
    expect(() => db.query(
      "DELETE FROM budget_surplus_commission_rounding_entries WHERE order_id='buyer-fee-odd-rounding'",
    ).run()).toThrow(/commission rounding surplus entries cannot be deleted/);
  } finally {
    db.close();
  }
});
