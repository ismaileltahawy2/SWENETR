import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

const SNAPSHOT = {
  commission_snapshot_required: 1,
  commission_policy_version: "commission-policy-v5-ordinary-250bp-shared-payers",
  commission_transaction_kind: "ordinary_sale",
  commission_rate_rule_version: "commission-rate-v2-250bp",
  commission_rate_basis_points: 250,
  commission_payer_rule_version: "commission-payer-v2-shared-125bp",
  commission_payer: "shared",
  commission_split_rule_version: "commission-split-v2-50-20-20-10",
  commission_total_minor: 200,
  buyer_commission_minor: 100,
  seller_commission_minor: 100,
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

function insertOrder(db: Database, id: string, snapshot: Record<string, unknown> = SNAPSHOT, currency = "EGP") {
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
    "01000000000", "Test address, Cairo", 2, 4_000, 8_000, 8_000,
    currency, "pending", ...values,
  );
}

function insertCurrentCommissionAllocation(db: Database, orderId: string, id: string) {
  db.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       commission_rate_rule_version,project_share_minor,referral_share_minor,
       association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
       commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,
       transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,
       rule_version,referral_channel_rule_version)
     VALUES (?,?,?,'EGP',8000,200,'commission-rate-v2-250bp',100,80,20,40,40,
       '20000000000','10000000000','4000000000','4000000000','2000000000',
       'commission-tahawy-v1-50-20-20-10','commission-split-v2-50-20-20-10',
       'referral-channel-v2-full-share-to-sole-verified-path')`,
  ).run(id, orderId, "commission:" + orderId);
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
    ).run()).toThrow(/fulfillment requires a complete immutable commission payer snapshot|legacy order without buyer-paid commission snapshot cannot be fulfilled/);
    expect(db.query(
      "SELECT status FROM orders WHERE id='legacy-accepted-before-snapshot-migration'",
    ).get()).toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});


test("new ordinary order persists a complete shared-payer 250bp snapshot without changing merchant gross", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "buyer-fee-valid");
    expect(db.query(
      "SELECT total_minor,commission_basis_minor,commission_snapshot_required,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor FROM orders WHERE id='buyer-fee-valid'",
    ).get()).toEqual({
      total_minor: 8_000,
      commission_basis_minor: 8_000,
      commission_snapshot_required: 1,
      commission_total_minor: 200,
      buyer_commission_minor: 100,
      seller_commission_minor: 100,
      buyer_payable_total_minor: 8_100,
      seller_net_minor: 7_900,
    });
  } finally {
    db.close();
  }
});

test("database rejects partial or policy-invalid shared commission snapshots", () => {
  const invalid: Array<[string, Record<string, unknown>, string?]> = [
    ["partial-snapshot", { commission_snapshot_required: 1, commission_payer: "shared" }],
    ["wrong-payer", { ...SNAPSHOT, commission_payer: "buyer" }],
    ["wrong-rate", { ...SNAPSHOT, commission_rate_basis_points: 100 }],
    ["wrong-fee", { ...SNAPSHOT, commission_total_minor: 199, buyer_commission_minor: 199, buyer_payable_total_minor: 8_199 }],
    ["wrong-seller-share", { ...SNAPSHOT, seller_commission_minor: 101 }],
    ["wrong-buyer-total", { ...SNAPSHOT, buyer_payable_total_minor: 8_201 }],
    ["wrong-seller-net", { ...SNAPSHOT, seller_net_minor: 7_999 }],
    ["wrong-currency", { ...SNAPSHOT }, "USD"],
  ];
  const db = createDatabase();
  try {
    for (const [id, snapshot, currency] of invalid) {
      expect(() => insertOrder(db, `buyer-fee-${id}`, snapshot, currency ?? "EGP")).toThrow();
    }
    expect(db.query(
      "SELECT COUNT(*) AS count FROM orders WHERE id LIKE 'buyer-fee-wrong-%' OR id='buyer-fee-wrong-seller-share'",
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
      .toThrow(/fulfillment requires a complete immutable commission payer snapshot|legacy order without buyer-paid commission snapshot cannot be fulfilled/);
    expect(db.query("SELECT status FROM orders WHERE id='buyer-fee-fulfillment-legacy'").get())
      .toEqual({ status: "accepted" });

    insertOrder(db, "buyer-fee-fulfillment-corrupt");
    db.query("UPDATE orders SET status='accepted' WHERE id='buyer-fee-fulfillment-corrupt'").run();
    insertCurrentCommissionAllocation(db, "buyer-fee-fulfillment-corrupt", "buyer-fee-fulfillment-corrupt-allocation");
    db.query("DROP TRIGGER trg_orders_buyer_commission_snapshot_immutable").run();
    db.query("UPDATE orders SET buyer_payable_total_minor=8201 WHERE id='buyer-fee-fulfillment-corrupt'").run();
    expect(() => db.query("UPDATE orders SET status='fulfilled' WHERE id='buyer-fee-fulfillment-corrupt'").run())
      .toThrow(/fulfillment requires a complete immutable commission payer snapshot/);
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

test("commission allocation must match the immutable commission payer snapshot", () => {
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
      .toThrow(/commission allocation must match the immutable commission payer snapshot/);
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

test("shared commission payer snapshot fields are immutable after order creation", () => {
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
      commission_payer: "shared",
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
      .toThrow(/fulfillment requires a complete immutable commission payer snapshot|legacy order without buyer-paid commission snapshot cannot be fulfilled/);
    expect(db.query("SELECT status FROM orders WHERE id='prelaunch-order-without-commission'").get())
      .toEqual({ status: "accepted" });
  } finally {
    db.close();
  }
});

test("pre-existing v4 buyer-paid snapshots remain valid after the shared-payer migration", () => {
  const db = createDatabase(277);
  const legacyV4 = {
    ...SNAPSHOT,
    commission_policy_version: "commission-policy-v4-ordinary-250bp-buyer-pays",
    commission_payer_rule_version: "commission-payer-v1-buyer-full-fee",
    commission_payer: "buyer",
    buyer_commission_minor: 200,
    seller_commission_minor: 0,
    buyer_payable_total_minor: 8_200,
    seller_net_minor: 8_000,
  };
  try {
    insertOrder(db, "legacy-v4-buyer-paid", legacyV4);
    db.exec(readFileSync(join(new URL("../migrations/", import.meta.url).pathname, "0278_shared_commission_payer_split.sql"), "utf8"));
    db.query("UPDATE orders SET status='accepted' WHERE id='legacy-v4-buyer-paid'").run();
    insertCurrentCommissionAllocation(db, "legacy-v4-buyer-paid", "legacy-v4-buyer-paid-allocation");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='legacy-v4-buyer-paid'").run();
    expect(db.query("SELECT status,commission_policy_version,buyer_commission_minor,seller_commission_minor FROM orders WHERE id='legacy-v4-buyer-paid'").get())
      .toEqual({
        status: "fulfilled",
        commission_policy_version: "commission-policy-v4-ordinary-250bp-buyer-pays",
        buyer_commission_minor: 200,
        seller_commission_minor: 0,
      });
  } finally {
    db.close();
  }
});
