import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { buildVaultFulfillmentGuard } from "../src/lib/commerce/terminal-vault-fulfillment-guard-writer";
import { buildCommissionPendingDestinationStatements, buildCommissionPendingTahawyStatements, buildCommissionReferralV4PendingPlan, buildCommissionReferralV4PendingTahawyPlan, planCommissionEntitlements, planCommissionTahawyEntitlements } from "../src/lib/commerce/commission-engine";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";
import type { ReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";
import { snapshotCommissionPayerTahawyOrderLine } from "../src/lib/commerce/commission-payer-tahawy";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";

const SNAPSHOT = {
  commission_snapshot_required: 1,
  referral_tree_rule_version: "registration-tree-v1-child-double-parent",
  referral_distribution_policy_version: "referral-distribution-v2-dual-vertical-independent-channels",
  commission_destination_policy_version: "commission-destination-v2-project50-association10-horizontal20-vertical20",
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

  const registryExists = db.query("SELECT 1 AS found FROM sqlite_schema WHERE type='table' AND name='currency_definition_registry_current'").get();
  if (registryExists) seedApprovedEgpCurrencyFixture(db);
  const productColumns = new Set((db.query("PRAGMA table_info(products)").all() as Array<{ name: string }>).map(row => row.name));
  if (productColumns.has("currency_minor_unit_precision") && productColumns.has("currency_definition_version_id")) {
    const currency = db.query(`
      SELECT d.id,d.minor_unit_precision
      FROM currency_definition_registry_current c
      JOIN currency_definition_versions d ON d.id=c.definition_version_id
      WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved'
    `).get() as { id: string; minor_unit_precision: number } | null;
    if (!currency) throw new Error("The full migration fixture requires a current approved EGP definition.");
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run("buyer-fee-product", "buyer-fee-merchant", "Buyer Fee Fixture", 4_000, "EGP", 20, currency.minor_unit_precision, currency.id);
  } else {
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock) VALUES (?,?,?,?,?,?)",
    ).run("buyer-fee-product", "buyer-fee-merchant", "Buyer Fee Fixture", 4_000, "EGP", 20);
  }
  return db;
}

function insertOrder(db: Database, id: string, snapshot: Record<string, unknown> = SNAPSHOT, currency = "EGP", includeTahawySnapshot = true, unitPriceMinor = 4_000, quantity = 2) {
  const orderColumns = new Set((db.query("PRAGMA table_info(orders)").all() as Array<{ name: string }>).map(row => row.name));
  const closedGate = snapshot.commission_snapshot_required === 0;
  const effectiveSnapshot = closedGate ? {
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
    commission_destination_policy_version: null,
    // Referral lineage policy snapshots exist independently of commission activation.
    referral_tree_rule_version: "registration-tree-v1-child-double-parent",
    referral_distribution_policy_version: "referral-distribution-v1-customer-tree-channel-fallback",
    commission_payer_tahawy_rule_version: null,
    commission_total_tahawy: null,
    buyer_commission_tahawy: null,
    seller_commission_tahawy: null,
    budget_surplus_remainder_tahawy: null,
    commission_payer_tahawy_snapshot_json: null,
    commission_payer_tahawy_snapshot_sha256: null,
  } : snapshot;
  const fields = Object.keys(effectiveSnapshot).filter((field) => orderColumns.has(field));
  const values = fields.map((field) => effectiveSnapshot[field]);
  const currencyFields: string[] = [];
  const currencyValues: unknown[] = [];
  let currencyDefinition: { id: string; minor_unit_precision: number } | null = null;
  if (orderColumns.has("currency_minor_unit_precision") && orderColumns.has("currency_definition_version_id")) {
    currencyDefinition = db.query(`
      SELECT d.id,d.minor_unit_precision
      FROM currency_definition_registry_current c
      JOIN currency_definition_versions d ON d.id=c.definition_version_id
      WHERE c.currency_code=? AND c.registry_status='active' AND d.approval_status='approved'
    `).get(currency) as { id: string; minor_unit_precision: number } | null;
    const fallback = db.query(`
      SELECT currency_minor_unit_precision,currency_definition_version_id
      FROM products WHERE id='buyer-fee-product'
    `).get() as { currency_minor_unit_precision: number; currency_definition_version_id: string } | null;
    currencyDefinition ??= fallback ? { id: fallback.currency_definition_version_id, minor_unit_precision: fallback.currency_minor_unit_precision } : null;
    currencyFields.push("currency_minor_unit_precision","currency_definition_version_id");
    currencyValues.push(currencyDefinition?.minor_unit_precision ?? 2,currencyDefinition?.id ?? null);
  }
  const currentSharedSnapshot = !closedGate && snapshot.commission_payer_rule_version === "commission-payer-v2-shared-125bp";
  const idempotencyFields: string[] = [];
  const idempotencyValues: unknown[] = [];
  if (orderColumns.has("idempotency_key") && (closedGate || currentSharedSnapshot)) {
    idempotencyFields.push("idempotency_key");
    idempotencyValues.push(id);
  }
  const tahawyFields: string[] = [];
  const tahawyValues: unknown[] = [];
  if (includeTahawySnapshot && currentSharedSnapshot && currencyDefinition
    && ["commission_payer_tahawy_rule_version","commission_total_tahawy","buyer_commission_tahawy",
      "seller_commission_tahawy","budget_surplus_remainder_tahawy","commission_payer_tahawy_snapshot_json",
      "commission_payer_tahawy_snapshot_sha256"].every(column => orderColumns.has(column))) {
    const payerSnapshot = snapshotCommissionPayerTahawyOrderLine({
      lineId:id,merchantId:"buyer-fee-merchant",unitPriceMinor,quantity,currency,
      currencyMinorUnitPrecision:currencyDefinition.minor_unit_precision,
      currencyDefinitionVersionId:currencyDefinition.id,
    });
    const payerSnapshotJson = JSON.stringify(payerSnapshot);
    const payerSnapshotSha256 = createHash("sha256").update(payerSnapshotJson).digest("hex");
    tahawyFields.push("commission_payer_tahawy_rule_version","commission_total_tahawy",
      "buyer_commission_tahawy","seller_commission_tahawy","budget_surplus_remainder_tahawy",
      "commission_payer_tahawy_snapshot_json","commission_payer_tahawy_snapshot_sha256");
    tahawyValues.push(payerSnapshot.payerRuleVersion,payerSnapshot.commissionTahawy,
      payerSnapshot.buyerCommissionTahawy,payerSnapshot.sellerCommissionTahawy,
      payerSnapshot.budgetSurplusRemainderTahawy,payerSnapshotJson,payerSnapshotSha256);
  }
  const columns = [
    "id", "product_id", "merchant_id", "customer_user_id", "customer_name", "customer_phone",
    "delivery_address", "quantity", "unit_price_minor", "total_minor",
    "commission_basis_minor", "currency", "status", ...currencyFields, ...fields,
    ...idempotencyFields, ...tahawyFields,
  ];
  const placeholders = columns.map(() => "?").join(",");
  db.query(`INSERT INTO orders (${columns.join(",")}) VALUES (${placeholders})`).run(
    id, "buyer-fee-product", "buyer-fee-merchant", "buyer-fee-customer", "Buyer Fee Customer",
    "01000000000", "Test address, Cairo", quantity, unitPriceMinor, unitPriceMinor * quantity, closedGate ? 0 : unitPriceMinor * quantity,
    currency, "pending", ...currencyValues, ...values, ...idempotencyValues, ...tahawyValues,
  );
}
function insertCurrentCommissionAllocation(db: Database, orderId: string, id: string) {
  const available = new Set((db.query("PRAGMA table_info(commission_allocations)").all() as Array<{ name: string }>).map(row => row.name));
  const columns = [
    "id","order_id","idempotency_key","currency","gross_minor","commission_minor",
    "commission_rate_rule_version","project_share_minor","referral_share_minor",
    "association_pool_minor","referral_tree_share_minor","transaction_referral_share_minor",
    "rule_version",
  ];
  const values: unknown[] = [
    id,orderId,"commission:"+orderId,"EGP",8000,200,"commission-rate-v2-250bp",
    100,80,20,40,40,"commission-split-v2-50-20-20-10",
  ];
  const tahawyColumns = [
    "commission_tahawy","project_share_tahawy","referral_tree_share_tahawy",
    "transaction_referral_share_tahawy","association_share_tahawy","tahawy_rule_version",
  ];
  if (tahawyColumns.every(column => available.has(column))) {
    columns.push(...tahawyColumns);
    values.push("20000000000","10000000000","4000000000","4000000000","2000000000","commission-tahawy-v1-50-20-20-10");
  }
  if (available.has("referral_channel_rule_version")) {
    columns.push("referral_channel_rule_version");
    values.push("referral-channel-v2-full-share-to-sole-verified-path");
  }
  if (available.has("commission_destination_policy_version")) {
    columns.push("commission_destination_policy_version");
    const destination = db.query(
      "SELECT commission_destination_policy_version FROM orders WHERE id=?",
    ).get(orderId) as { commission_destination_policy_version: string | null } | null;
    values.push(destination?.commission_destination_policy_version ?? null);
  }
  for (const policyColumn of ["referral_tree_rule_version", "referral_distribution_policy_version"]) {
    if (!available.has(policyColumn)) continue;
    const policy = db.query(`SELECT ${policyColumn} FROM orders WHERE id=?`)
      .get(orderId) as Record<string, string | null> | null;
    columns.push(policyColumn);
    values.push(policy?.[policyColumn] ?? null);
  }
  db.query(`INSERT INTO commission_allocations (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`).run(...values);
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

test("new odd-fee v5 orders keep the whole-minor payer remainder unassigned", () => {
  const db = createDatabase();
  try {
    db.query("UPDATE products SET price_minor=500 WHERE id='buyer-fee-product'").run();
    const oddSnapshot = {
      ...SNAPSHOT, commission_total_minor:25, buyer_commission_minor:12, seller_commission_minor:12,
      buyer_payable_total_minor:1_012, seller_net_minor:988,
    };
    insertOrder(db, "buyer-fee-odd-projection", oddSnapshot, "EGP", true, 500, 2);
    expect(db.query("SELECT commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor FROM orders WHERE id='buyer-fee-odd-projection'").get())
      .toEqual({commission_total_minor:25,buyer_commission_minor:12,seller_commission_minor:12,buyer_payable_total_minor:1_012,seller_net_minor:988});

    const legacyAsymmetric = {
      ...oddSnapshot, buyer_commission_minor:13, seller_commission_minor:12, buyer_payable_total_minor:1_013,
    };
    expect(() => insertOrder(db, "buyer-fee-odd-legacy-new-write", legacyAsymmetric, "EGP", true, 500, 2)).toThrow();
  } finally {
    db.close();
  }
});

test("0349 preserves immutable pre-existing v5 ceil/floor snapshots without rewriting them", () => {
  const db = createDatabase(348);
  try {
    const historical = {
      ...SNAPSHOT,
      commission_total_minor: 25,
      buyer_commission_minor: 13,
      seller_commission_minor: 12,
      buyer_payable_total_minor: 1_013,
      seller_net_minor: 988,
    };
    insertOrder(db, "buyer-fee-historical-v5-odd", historical, "EGP", true, 500, 2);
    const before = db.query(
      "SELECT commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor FROM orders WHERE id='buyer-fee-historical-v5-odd'",
    ).get();
    const migration = readFileSync(join(new URL("../migrations/", import.meta.url).pathname, "0349_non_allocating_minor_payer_projections.sql"), "utf8");
    applyTestMigration(db, "0349_non_allocating_minor_payer_projections.sql", migration);
    expect(db.query(
      "SELECT commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor FROM orders WHERE id='buyer-fee-historical-v5-odd'",
    ).get()).toEqual(before);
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
    const activationGuards = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND instr(sql,'activated v5 commission snapshot is immutable')>0",
    ).all() as Array<{ name: string }>;
    for (const { name } of activationGuards) {
      db.exec(`DROP TRIGGER "${name.replaceAll('"','""')}"`);
    }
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
    db.query("DROP TRIGGER IF EXISTS trg_orders_activated_v5_commission_snapshot_immutable").run();
    const activationGuards = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND instr(sql,'activated v5 commission snapshot is immutable')>0",
    ).all() as Array<{ name: string }>;
    for (const { name } of activationGuards) {
      db.exec(`DROP TRIGGER "${name.replaceAll('"', '""')}"`);
    }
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
    ).run()).toThrow(/order commission payer and amount snapshots are immutable|existing order activation must preserve its commercial snapshot and attach a complete exact v5\/TAHAWY (?:floor-floor )?commission snapshot/);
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

test("idempotent orders reject a missing TAHAWY payer snapshot while the launch gate is ON", () => {
  const db = createDatabase();
  try {
    expect(() => insertOrder(db, "missing-tahawy-payer-snapshot", SNAPSHOT, "EGP", false))
      .toThrow(/complete exact TAHAWY payer snapshot/);
  } finally {
    db.close();
  }
});

test("pre-launch order rows keep every commission snapshot field NULL", () => {
  const db = createDatabase();
  try {
    insertOrder(db, "prelaunch-order-without-commission", { commission_snapshot_required: 0 });
    expect(db.query(
      `SELECT commission_snapshot_required,commission_basis_minor,referral_tree_rule_version,
        referral_distribution_policy_version,commission_destination_policy_version,
        commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
        commission_rate_basis_points,commission_payer_rule_version,commission_payer,
        commission_split_rule_version,commission_total_minor,buyer_commission_minor,
        seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
        commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,
        seller_commission_tahawy,budget_surplus_remainder_tahawy,
        commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256
       FROM orders WHERE id='prelaunch-order-without-commission'`,
    ).get()).toEqual({
      commission_snapshot_required: 0,
      commission_basis_minor: 0,
      referral_tree_rule_version: "registration-tree-v1-child-double-parent",
      referral_distribution_policy_version: "referral-distribution-v1-customer-tree-channel-fallback",
      commission_destination_policy_version: null,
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
      commission_payer_tahawy_rule_version: null,
      commission_total_tahawy: null,
      buyer_commission_tahawy: null,
      seller_commission_tahawy: null,
      budget_surplus_remainder_tahawy: null,
      commission_payer_tahawy_snapshot_json: null,
      commission_payer_tahawy_snapshot_sha256: null,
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


function pendingVaultTahawyFixture(db: Database, orderId: string) {
  const row = db.query(`
    SELECT currency_minor_unit_precision,currency_definition_version_id,
      commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,
      seller_commission_tahawy,budget_surplus_remainder_tahawy,
      commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256
    FROM orders WHERE id=?
  `).get(orderId) as {
    currency_minor_unit_precision:number;
    currency_definition_version_id:string;
    commission_payer_tahawy_rule_version:string;
    commission_total_tahawy:string;
    buyer_commission_tahawy:string;
    seller_commission_tahawy:string;
    budget_surplus_remainder_tahawy:string;
    commission_payer_tahawy_snapshot_json:string;
    commission_payer_tahawy_snapshot_sha256:string;
  } | null;
  if (!row) throw new Error("Missing immutable order TAHAWY payer fixture");
  return {
    row,
    payloadSnapshot: {
      commissionPayerTahawyRuleVersion:row.commission_payer_tahawy_rule_version,
      commissionTotalTahawy:row.commission_total_tahawy,
      buyerCommissionTahawy:row.buyer_commission_tahawy,
      sellerCommissionTahawy:row.seller_commission_tahawy,
      budgetSurplusRemainderTahawy:row.budget_surplus_remainder_tahawy,
      commissionPayerTahawySnapshotJson:row.commission_payer_tahawy_snapshot_json,
      commissionPayerTahawySnapshotSha256:row.commission_payer_tahawy_snapshot_sha256,
      effectiveCommissionTotalTahawy:row.commission_total_tahawy,
      effectiveBuyerCommissionTahawy:row.buyer_commission_tahawy,
      effectiveSellerCommissionTahawy:row.seller_commission_tahawy,
      effectiveBudgetSurplusRemainderTahawy:row.budget_surplus_remainder_tahawy,
      effectiveCommissionPayerTahawySnapshotJson:row.commission_payer_tahawy_snapshot_json,
      effectiveCommissionPayerTahawySnapshotSha256:row.commission_payer_tahawy_snapshot_sha256,
    },
  };
}

test("0279 permits a matching pending vault as the atomic fulfillment anchor and blocks later allocation posting", async () => {
  const db = createDatabase();
  const orderId = "buyer-fee-vault-fulfilled";
  const vaultId = "buyer-fee-vault-row";
  const guardEventId = "buyer-fee-vault-guard";
  try {
    insertOrder(db, orderId);
    db.query("UPDATE orders SET status='accepted' WHERE id=?").run(orderId);
    const payerTahawy = pendingVaultTahawyFixture(db, orderId);
    const destinationPolicyVersion = "commission-destination-v2-project50-association10-horizontal20-vertical20";
    const referralPaths = {
      sellerMerchantId: "buyer-fee-merchant",
      customerId: "buyer-fee-customer",
      associationMerchantIds: [] as string[],
      associationState: "verified_absent" as const,
      verticalMerchant: { state: "verified_absent" as const, recipients: [] as {id:string;depthFromRoot:number}[] },
      verticalCustomer: { state: "verified_absent" as const, recipients: [] as {id:string;depthFromRoot:number}[] },
      horizontalMerchant: { state: "verified_absent" as const, recipients: [] as {id:string}[] },
      treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    };
    const destinationPlan = planCommissionEntitlements({commissionMinor:200,evidence:referralPaths});
    const tahawyPlan = planCommissionTahawyEntitlements({grossMinor:8_000,evidence:referralPaths});
    const destinationPlanSha256 = createHash("sha256").update(JSON.stringify(destinationPlan)).digest("hex");
    const destinationEvidenceSha256 = createHash("sha256").update("pending-vault-destination-evidence").digest("hex");
    const tahawyPlanSha256 = createHash("sha256").update(JSON.stringify(tahawyPlan)).digest("hex");
    const tahawyEvidenceSha256 = destinationEvidenceSha256;
    const orderEvidence: ReferralV3OrderEvidence = {
      orderId, merchantId:"buyer-fee-merchant", customerId:"buyer-fee-customer",
      verticalMerchant:{state:"verified_absent",orderId,subjectId:"buyer-fee-merchant",source:"referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound",evidenceIds:["merchant-absence"],beneficiaryIds:[],snapshotDigest:"a".repeat(64),authoritativeComplete:true},
      verticalCustomer:{state:"verified_absent",orderId,subjectId:"buyer-fee-customer",source:"referral_tree_edges.role_bound.customer.accepted_preflight_vault_bound",evidenceIds:["customer-absence"],beneficiaryIds:[],snapshotDigest:"b".repeat(64),authoritativeComplete:true},
      horizontalMerchant:{state:"verified_absent",orderId,subjectId:"buyer-fee-merchant",source:"stockout_route_order_intents.accepted_order_preflight",evidenceIds:["route-absence"],beneficiaryIds:[],snapshotDigest:"c".repeat(64),authoritativeComplete:true},
    };
    const snapshot = {
      schemaVersion: 1,
      orderId,
      merchantId: "buyer-fee-merchant",
      productId: "buyer-fee-product",
      canonicalProductId: null,
      customerUserId: "buyer-fee-customer",
      currency: "EGP",
      currencyMinorUnitPrecision: payerTahawy.row.currency_minor_unit_precision,
      currencyDefinitionVersionId: payerTahawy.row.currency_definition_version_id,
      commissionDestinationPolicyVersion: destinationPolicyVersion,
      unitPriceMinor: 4_000,
      originalQuantity: 2,
      cancelledQuantity: 0,
      quantityAdjustmentIds: [],
      quantityAdjustmentsSha256: "0".repeat(64),
      quantity: 2,
      grossMinor: 8_000,
      commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-shared-payers",
      commissionTransactionKind: "ordinary_sale",
      commissionRateRuleVersion: "commission-rate-v2-250bp",
      commissionRateBasisPoints: 250,
      commissionPayerRuleVersion: "commission-payer-v2-shared-125bp",
      commissionPayer: "shared",
      commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
      commissionTotalMinor: 200,
      buyerCommissionMinor: 100,
      sellerCommissionMinor: 100,
      buyerPayableTotalMinor: 8_100,
      sellerNetMinor: 7_900,
      ...payerTahawy.payloadSnapshot,
      commissionTahawy:tahawyPlan.commissionTahawy,
      tahawyRateRuleVersion:tahawyPlan.rateRuleVersion,
      tahawySplitRuleVersion:tahawyPlan.splitRuleVersion,
      tahawyTreeWeightingRuleVersion:tahawyPlan.treeWeightingRuleVersion,
      tahawyComponents:{
        project:tahawyPlan.projectTahawy,referralTree:tahawyPlan.referralTreeTahawy,
        transactionReferral:tahawyPlan.transactionReferralTahawy,association:tahawyPlan.associationTahawy,
      },
    };
    const payloadJson = JSON.stringify({
      schemaVersion: 1,
      snapshot,
      tahawyPolicy:{
        plan:tahawyPlan,
        planSha256:tahawyPlanSha256,
        evidenceSha256:tahawyEvidenceSha256,
      },
      fulfillmentEvidence: {
        referralTreeRuleVersion: "registration-tree-v1",
        referralDistributionPolicyVersion: "referral-distribution-v2",
        verticalAncestryEvidence: null,
        channelAvailability: {},
        routeIntent: null,
        associationIdentity: null,
        associationCandidates: [],
      },
      destinationPolicy: {
        status: "snapshot_approved_pending",
        policyVersion: destinationPolicyVersion,
        planSha256: destinationPlanSha256,
        evidenceSha256: destinationEvidenceSha256,
        plan: destinationPlan,
      },
    });
    const payloadSha256 = createHash("sha256").update(payloadJson).digest("hex");
    const snapshotSha256 = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
    // Replace only the test connection's error text while preserving the exact
    // production guard predicate. A single trigger avoids SQLite's unspecified
    // ordering for multiple BEFORE INSERT triggers.
    const canonicalGuardPath = join(new URL("../migrations/", import.meta.url).pathname,
      "0320_canonical_tahawy_payer_journal_source_guard.sql");
    const diagnosticGuardSql = readFileSync(canonicalGuardPath, "utf8").replace(
      "SELECT RAISE(ABORT,'canonical commission journal rows must exactly project an immutable pending source; posting requires an approved settlement writer');",
      `SELECT CASE
        WHEN NEW.id LIKE 'commission-hold:%' THEN RAISE(ABORT,'diagnostic: cash commission hold projection')
        WHEN NEW.id LIKE 'commission-buyer-payer:%' THEN RAISE(ABORT,'diagnostic: buyer payer projection')
        WHEN NEW.id LIKE 'commission-seller-payer:%' THEN RAISE(ABORT,'diagnostic: seller payer projection')
        WHEN NEW.id LIKE 'commission-tahawy-hold:%' THEN RAISE(ABORT,'diagnostic: TAHAWY hold projection')
        WHEN NEW.id LIKE 'commission-hold-tahawy:%' THEN RAISE(ABORT,'diagnostic: TAHAWY hold projection')
        WHEN NEW.id LIKE 'commission-tahawy-entry:%' THEN RAISE(ABORT,'diagnostic: TAHAWY line projection')
        WHEN NEW.id LIKE 'commission-entry:%' THEN RAISE(ABORT,'diagnostic: destination line projection')
        ELSE RAISE(ABORT,'diagnostic: unknown id=' || COALESCE(NEW.id,'<null>') || '; source=' || COALESCE(NEW.source_table,'<null>') || '; kind=' || COALESCE(NEW.entry_kind,'<null>') || '; component=' || COALESCE(NEW.component,'<null>'))
      END;`,
    );
    db.exec("DROP TRIGGER IF EXISTS trg_commission_ledger_insert_requires_pending_source");
    db.exec(diagnosticGuardSql);
    db.query(`INSERT INTO commission_pending_vault (
      id,order_id,merchant_id,currency,currency_minor_unit_precision,currency_definition_version_id,
      gross_minor,commission_total_minor,buyer_commission_minor,
      seller_commission_minor,buyer_payable_total_minor,seller_net_minor,commission_policy_version,
      commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
      commission_payer,commission_split_rule_version,commission_tahawy,
      project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,
      tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version,
      payer_commission_tahawy_rule_version,payer_commission_total_tahawy,payer_buyer_commission_tahawy,
      payer_seller_commission_tahawy,payer_budget_surplus_remainder_tahawy,payer_snapshot_json,payer_snapshot_sha256,
      effective_payer_commission_total_tahawy,effective_payer_buyer_commission_tahawy,
      effective_payer_seller_commission_tahawy,effective_payer_budget_surplus_remainder_tahawy,
      effective_payer_snapshot_json,effective_payer_snapshot_sha256,
      snapshot_sha256,payload_schema_version,payload_json,payload_sha256,state,destination_policy_status,
      destination_policy_version,destination_plan_sha256,destination_plan_status,fulfillment_guard_event_id
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,'policy_review','unresolved',?,?,?,?)`).run(
      vaultId,orderId,"buyer-fee-merchant","EGP",payerTahawy.row.currency_minor_unit_precision,
      payerTahawy.row.currency_definition_version_id,8_000,200,100,100,8_100,7_900,
      "commission-policy-v5-ordinary-250bp-shared-payers","commission-rate-v2-250bp",250,
      "commission-payer-v2-shared-125bp","shared","commission-split-v2-50-20-20-10",
      payerTahawy.row.commission_total_tahawy,
      "10000000000","4000000000","4000000000","2000000000",
      "commission-tahawy-v2-250bp","commission-tahawy-v1-50-20-20-10",
      "registration-tree-v1-child-double-parent",
      payerTahawy.row.commission_payer_tahawy_rule_version,payerTahawy.row.commission_total_tahawy,
      payerTahawy.row.buyer_commission_tahawy,payerTahawy.row.seller_commission_tahawy,
      payerTahawy.row.budget_surplus_remainder_tahawy,payerTahawy.row.commission_payer_tahawy_snapshot_json,
      payerTahawy.row.commission_payer_tahawy_snapshot_sha256,
      payerTahawy.row.commission_total_tahawy,payerTahawy.row.buyer_commission_tahawy,
      payerTahawy.row.seller_commission_tahawy,payerTahawy.row.budget_surplus_remainder_tahawy,
      payerTahawy.row.commission_payer_tahawy_snapshot_json,payerTahawy.row.commission_payer_tahawy_snapshot_sha256,
      snapshotSha256,payloadJson,payloadSha256,destinationPolicyVersion,destinationPlanSha256,
      "snapshot_approved_pending",guardEventId,
    );
    expect(() => insertCurrentCommissionAllocation(db,orderId,"buyer-fee-vault-forbidden-allocation"))
      .toThrow(/commission allocation cannot be posted while its order is held in the pending vault/);
    try {
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
    } catch (error) {
      const relatedTriggers = db.query(`
        SELECT name,tbl_name,sql FROM sqlite_schema
        WHERE type='trigger'
          AND (tbl_name='orders' OR upper(sql) LIKE '%COMMISSION_ALLOCATIONS%'
               OR upper(sql) LIKE '%FULFILLED%')
        ORDER BY tbl_name,name
      `).all() as Array<{name:string;tbl_name:string;sql:string}>;
      throw new Error("Pending-vault fulfillment diagnostic: " + JSON.stringify({
        error:error instanceof Error ? error.message : String(error),
        triggers:relatedTriggers,
      }), { cause:error });
    }
    const writerDb = {
      prepare(sql:string) {
        return { bind(...values:unknown[]) {
          return { run:() => db.query(sql).run(...values as never[]) };
        }};
      },
    };
    const pendingVault = {
      id:vaultId,orderId,merchantId:"buyer-fee-merchant",currency:"EGP",
      currencyMinorUnitPrecision:payerTahawy.row.currency_minor_unit_precision,
      currencyDefinitionVersionId:payerTahawy.row.currency_definition_version_id,
      commissionTotalMinor:200,commissionDestinationPolicyVersion:destinationPolicyVersion,
      destinationPlanSha256,destinationPlanStatus:"snapshot_approved_pending",
      destinationEvidenceSha256,commissionTahawy:tahawyPlan.commissionTahawy,
      projectShareTahawy:tahawyPlan.projectTahawy,
      referralTreeShareTahawy:tahawyPlan.referralTreeTahawy,
      transactionReferralShareTahawy:tahawyPlan.transactionReferralTahawy,
      associationShareTahawy:tahawyPlan.associationTahawy,
      tahawyRateRuleVersion:tahawyPlan.rateRuleVersion,
      tahawySplitRuleVersion:tahawyPlan.splitRuleVersion,
      tahawyTreeWeightingRuleVersion:tahawyPlan.treeWeightingRuleVersion,
    };
    const runStatements = (statements:readonly unknown[]) => {
      for (const statement of statements as readonly {run():unknown}[]) statement.run();
    };
    runStatements(buildCommissionPendingDestinationStatements({
      db:writerDb as never,
      vault:pendingVault as never,
      destination:{
        vaultId,
        orderId,
        currency:"EGP",
        currencyMinorUnitPrecision:payerTahawy.row.currency_minor_unit_precision,
        currencyDefinitionVersionId:payerTahawy.row.currency_definition_version_id,
        planSha256:destinationPlanSha256,
        evidenceSha256:destinationEvidenceSha256,
      },
      plan:destinationPlan,
    }));
    runStatements(buildCommissionPendingTahawyStatements({
      db:writerDb as never,vault:pendingVault as never,plan:tahawyPlan,
      sellerMerchantId:"buyer-fee-merchant",customerId:"guest-order:"+orderId,
      planSha256:tahawyPlanSha256,evidenceSha256:tahawyEvidenceSha256,
    }));
    const referralV4Input = {
      vaultId,orderId,sourceDestinationCommitId:vaultId+":destination-plan-commit",
      sourceFulfillmentEvidenceSha256:destinationEvidenceSha256,
      currency:"EGP",currencyMinorUnitPrecision:payerTahawy.row.currency_minor_unit_precision,
      currencyDefinitionVersionId:payerTahawy.row.currency_definition_version_id,
      verticalPoolMinor:destinationPlan.verticalPoolMinor,
      horizontalPoolMinor:destinationPlan.horizontalPoolMinor,
      orderEvidence,treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
      verticalMerchantRecipients:[],verticalCustomerRecipients:[],horizontalMerchantRecipients:[],
    };
    const v4Currency = await buildCommissionReferralV4PendingPlan(writerDb as never,referralV4Input,destinationPlan);
    runStatements(v4Currency.statements);
    const v4Tahawy = await buildCommissionReferralV4PendingTahawyPlan(writerDb as never,{
      vaultId,orderId,sourceDestinationCommitId:vaultId+":destination-plan-commit",
      sourceFulfillmentEvidenceSha256:destinationEvidenceSha256,
      sourceCurrency:"EGP",sourceCurrencyMinorUnitPrecision:payerTahawy.row.currency_minor_unit_precision,
      sourceCurrencyDefinitionVersionId:payerTahawy.row.currency_definition_version_id,
      verticalPoolTahawy:BigInt(tahawyPlan.referralTreeTahawy),
      horizontalPoolTahawy:BigInt(tahawyPlan.transactionReferralTahawy),
      orderEvidence,treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
      verticalMerchantRecipients:[],verticalCustomerRecipients:[],horizontalMerchantRecipients:[],
    },pendingVault as never);
    runStatements(v4Tahawy.statements);
    const guard = buildVaultFulfillmentGuard({
      db: {
        prepare(sql: string) {
          return {
            bind(...values: unknown[]) {
              return { run: () => db.query(sql).run(...values as never) };
            },
          };
        },
      } as never,
      eventId: guardEventId,orderId,merchantId:"buyer-fee-merchant",vaultId,payloadSha256,
    }) as { run(): unknown };
    guard.run();
    expect(db.query("SELECT status FROM orders WHERE id=?").get(orderId)).toEqual({status:"fulfilled"});
    expect(db.query("SELECT state,payload_sha256 FROM commission_pending_vault WHERE order_id=?").get(orderId))
      .toEqual({state:"policy_review",payload_sha256:payloadSha256});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?").get(orderId))
      .toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id=? AND event_type='commission_vault_held'").get(guardEventId))
      .toEqual({count:1});
    expect(() => db.query("UPDATE commission_pending_vault SET state='promoted' WHERE id=?").run(vaultId))
      .toThrow(/pending vault envelope is immutable/);
    expect(() => db.query("DELETE FROM commission_pending_vault WHERE id=?").run(vaultId))
      .toThrow(/pending vault is append-only/);
  } finally {
    db.close();
  }
});

test("0279 rejects a pending-vault payload whose immutable order snapshot fields do not match", () => {
  const db = createDatabase();
  const orderId = "buyer-fee-vault-payload-mismatch";
  try {
    insertOrder(db, orderId);
    db.query("UPDATE orders SET status='accepted' WHERE id=?").run(orderId);
    const payerTahawy = pendingVaultTahawyFixture(db, orderId);
    const currencySnapshot = db.query(
      "SELECT currency_minor_unit_precision,currency_definition_version_id FROM orders WHERE id=?",
    ).get(orderId) as { currency_minor_unit_precision: number; currency_definition_version_id: string };
    const destinationPolicyVersion = "commission-destination-v2-project50-association10-horizontal20-vertical20";
    const referralPaths = {
      sellerMerchantId: "buyer-fee-merchant",
      customerId: "guest-order:" + orderId,
      associationMerchantIds: [] as string[],
      associationState: "verified_absent" as const,
      verticalMerchant: { state: "verified_absent" as const, recipients: [] as {id:string;depthFromRoot:number}[] },
      verticalCustomer: { state: "verified_absent" as const, recipients: [] as {id:string;depthFromRoot:number}[] },
      horizontalMerchant: { state: "verified_absent" as const, recipients: [] as {id:string}[] },
      treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    };
    const destinationPlan = planCommissionEntitlements({commissionMinor:200,evidence:referralPaths});
    const tahawyPlan = planCommissionTahawyEntitlements({grossMinor:8_000,evidence:referralPaths});
    const destinationPlanSha256 = createHash("sha256").update(JSON.stringify(destinationPlan)).digest("hex");
    const destinationEvidenceSha256 = createHash("sha256").update("pending-vault-destination-evidence").digest("hex");
    const tahawyPlanSha256 = createHash("sha256").update(JSON.stringify(tahawyPlan)).digest("hex");
    const tahawyEvidenceSha256 = destinationEvidenceSha256;
    const payloadJson = JSON.stringify({
      schemaVersion: 1,
      snapshot: {
        schemaVersion: 1,orderId,merchantId: "buyer-fee-merchant",productId: "buyer-fee-product",
        canonicalProductId: null,customerUserId: null,currency: "EGP",
        currencyMinorUnitPrecision: currencySnapshot.currency_minor_unit_precision,
        currencyDefinitionVersionId: currencySnapshot.currency_definition_version_id,
        commissionDestinationPolicyVersion: destinationPolicyVersion,
        unitPriceMinor: 4_000,
        quantity: 2,grossMinor: 8_001,commissionPolicyVersion: "commission-policy-v5-ordinary-250bp-shared-payers",
        commissionTransactionKind: "ordinary_sale",commissionRateRuleVersion: "commission-rate-v2-250bp",
        commissionRateBasisPoints: 250,commissionPayerRuleVersion: "commission-payer-v2-shared-125bp",
        commissionPayer: "shared",commissionSplitRuleVersion: "commission-split-v2-50-20-20-10",
        commissionTotalMinor: 200,buyerCommissionMinor: 100,sellerCommissionMinor: 100,
        buyerPayableTotalMinor: 8_100,sellerNetMinor: 7_900,
        ...payerTahawy.payloadSnapshot,
        commissionTahawy: tahawyPlan.commissionTahawy,
        tahawyRateRuleVersion: tahawyPlan.rateRuleVersion,
        tahawySplitRuleVersion: tahawyPlan.splitRuleVersion,
        tahawyTreeWeightingRuleVersion: tahawyPlan.treeWeightingRuleVersion,
        tahawyComponents: {
          project: tahawyPlan.projectTahawy,referralTree: tahawyPlan.referralTreeTahawy,
          transactionReferral: tahawyPlan.transactionReferralTahawy,association: tahawyPlan.associationTahawy,
        },
      },
      tahawyPolicy: {
        plan: tahawyPlan,planSha256: tahawyPlanSha256,evidenceSha256: tahawyEvidenceSha256,
      },
      fulfillmentEvidence: {
        referralTreeRuleVersion: "registration-tree-v1",
        referralDistributionPolicyVersion: "referral-distribution-v2",
        verticalAncestryEvidence: null,
        channelAvailability: {},
        routeIntent: null,
        associationIdentity: null,
        associationCandidates: [],
      },
      destinationPolicy: {
        status: "snapshot_approved_pending",
        policyVersion: destinationPolicyVersion,
        planSha256: destinationPlanSha256,
        evidenceSha256: destinationEvidenceSha256,
        plan: destinationPlan,
      },
    });
    const payloadSha256 = createHash("sha256").update(payloadJson).digest("hex");
    const snapshotSha256 = createHash("sha256").update(JSON.stringify(JSON.parse(payloadJson).snapshot)).digest("hex");
    expect(() => db.query(`INSERT INTO commission_pending_vault (
      id,order_id,merchant_id,currency,gross_minor,commission_total_minor,buyer_commission_minor,
      seller_commission_minor,buyer_payable_total_minor,seller_net_minor,commission_policy_version,
      commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
      commission_payer,commission_split_rule_version,commission_tahawy,project_share_tahawy,
      referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,
      tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version,
      currency_minor_unit_precision,currency_definition_version_id,
      payer_commission_tahawy_rule_version,payer_commission_total_tahawy,payer_buyer_commission_tahawy,
      payer_seller_commission_tahawy,payer_budget_surplus_remainder_tahawy,payer_snapshot_json,payer_snapshot_sha256,
      effective_payer_commission_total_tahawy,effective_payer_buyer_commission_tahawy,
      effective_payer_seller_commission_tahawy,effective_payer_budget_surplus_remainder_tahawy,
      effective_payer_snapshot_json,effective_payer_snapshot_sha256,
      snapshot_sha256,payload_schema_version,payload_json,payload_sha256,
      destination_policy_version,destination_plan_sha256,destination_plan_status,fulfillment_guard_event_id
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "buyer-fee-vault-invalid",orderId,"buyer-fee-merchant","EGP",8_000,200,100,100,8_100,7_900,
      "commission-policy-v5-ordinary-250bp-shared-payers","commission-rate-v2-250bp",250,
      "commission-payer-v2-shared-125bp","shared","commission-split-v2-50-20-20-10",
      tahawyPlan.commissionTahawy,tahawyPlan.projectTahawy,tahawyPlan.referralTreeTahawy,
      tahawyPlan.transactionReferralTahawy,tahawyPlan.associationTahawy,tahawyPlan.rateRuleVersion,
      tahawyPlan.splitRuleVersion,tahawyPlan.treeWeightingRuleVersion,
      currencySnapshot.currency_minor_unit_precision,currencySnapshot.currency_definition_version_id,
      payerTahawy.row.commission_payer_tahawy_rule_version,payerTahawy.row.commission_total_tahawy,
      payerTahawy.row.buyer_commission_tahawy,payerTahawy.row.seller_commission_tahawy,
      payerTahawy.row.budget_surplus_remainder_tahawy,payerTahawy.row.commission_payer_tahawy_snapshot_json,
      payerTahawy.row.commission_payer_tahawy_snapshot_sha256,
      payerTahawy.row.commission_total_tahawy,payerTahawy.row.buyer_commission_tahawy,
      payerTahawy.row.seller_commission_tahawy,payerTahawy.row.budget_surplus_remainder_tahawy,
      payerTahawy.row.commission_payer_tahawy_snapshot_json,payerTahawy.row.commission_payer_tahawy_snapshot_sha256,
      snapshotSha256,1,payloadJson,payloadSha256,destinationPolicyVersion,destinationPlanSha256,
      "snapshot_approved_pending","buyer-fee-vault-invalid-guard",
    )).toThrow(/pending vault must preserve the exact immutable TAHAWY payer snapshot from its order|pending vault must match accepted order snapshot and must not coexist with posted allocation|pending vault must match the accepted order remaining quantity snapshot and must not coexist with posted allocation|pending vault must preserve the exact ordered quantity-adjustment snapshot|pending vault pricing snapshot does not match its order/);
    expect(db.query("SELECT status FROM orders WHERE id=?").get(orderId)).toEqual({status:"accepted"});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_vault WHERE order_id=?").get(orderId))
      .toEqual({count:0});
  } finally {
    db.close();
  }
});


test("pending-vault terminal guard uses a failing NOT NULL sentinel when any prerequisite is absent", () => {
  const db = createDatabase();
  try {
    const guard = buildVaultFulfillmentGuard({
      db: {
        prepare(sql: string) {
          return {
            bind(...values: unknown[]) {
              return { run: () => db.query(sql).run(...values as never) };
            },
          };
        },
      } as never,
      eventId:"missing-vault-guard",orderId:"missing-vault-order",
      merchantId:"buyer-fee-merchant",vaultId:"missing-vault",payloadSha256:"0".repeat(64),
    }) as { run(): unknown };
    expect(() => guard.run()).toThrow(/NOT NULL constraint failed: order_events.order_id/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE id='missing-vault-guard'").get())
      .toEqual({count:0});
  } finally {
    db.close();
  }
});
