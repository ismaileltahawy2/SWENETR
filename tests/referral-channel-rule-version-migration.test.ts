import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";
import { join } from "node:path";
import { digestReferralV3OrderEvidenceSnapshot, validateReferralV3OrderEvidence, type ReferralV3Evidence } from "../src/lib/commerce/referral-v3-order-evidence";
import { buildReferralV3SettlementPlan, buildReferralV3SettlementPlanTahawy } from "../src/lib/commerce/referral-v3-settlement-plan";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";
import { loadVerifiedReferralV3RoleAncestry, loadVerifiedReferralV3RoleAncestryPreflight, type ReferralV3AncestryReader } from "../src/lib/commerce/referral-v3-role-ancestry-loader";
import { buildReferralV3HorizontalMerchantEvidence, loadReferralV3HorizontalMerchantEvidence, type ReferralV3HorizontalMerchantDb } from "../src/lib/commerce/referral-v3-horizontal-merchant-evidence";
import { loadReferralV3HorizontalMerchantPreflight } from "../src/lib/commerce/referral-v3-horizontal-merchant-preflight";
import { loadReferralV3FulfillmentPreflight, type ReferralV3FulfillmentPreflightDb } from "../src/lib/commerce/referral-v3-fulfillment-preflight";
import { resolveReferralPolicyV3Minor, resolveReferralPolicyV3Tahawy } from "../src/lib/commerce/referral-channel-allocation";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "../src/lib/commerce/horizontal-referral-eligibility";

const HORIZONTAL_RULE = HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION;

const migrationDir = new URL("../migrations/", import.meta.url).pathname;
const migrationNames = [
  "0155_referral_channel_rule_version.sql",
  "0156_commission_referral_channel_rule_version_immutable.sql",
  "0157_new_allocations_require_current_referral_channel_rule.sql",
] as const;

const SNAPSHOT = {
  commission_snapshot_required: 1,
  commission_policy_version: "commission-policy-v4-ordinary-250bp-buyer-pays",
  commission_transaction_kind: "ordinary_sale",
  commission_rate_rule_version: "commission-rate-v2-250bp",
  commission_rate_basis_points: 250,
  commission_payer_rule_version: "commission-payer-v1-buyer-full-fee",
  commission_payer: "buyer",
  commission_split_rule_version: "commission-split-v2-50-20-20-10",
  commission_total_minor: 200,
  buyer_commission_minor: 200,
  seller_commission_minor: 0,
  buyer_payable_total_minor: 8_200,
  seller_net_minor: 8_000,
};

function insertChannelProductFixture(db: Database, id: string, ownerId: string, title: string, priceMinor: number, stock: number) {
  const columns = new Set((db.query("PRAGMA table_info(products)").all() as Array<{ name: string }>).map(row => row.name));
  if (columns.has("currency_minor_unit_precision") && columns.has("currency_definition_version_id")) {
    const definition = db.query(
      "SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'",
    ).get() as { definition_version_id: string } | null;
    if (!definition) throw new Error("Referral channel fixture requires the approved EGP currency definition.");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,'active',2,?)")
      .run(id,ownerId,title,priceMinor,"EGP",stock,definition.definition_version_id);
    return;
  }
  db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')")
    .run(id,ownerId,title,priceMinor,"EGP",stock);
}

function createDatabaseBeforeChannelMigrations() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name < migrationNames[0])
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  return db;
}

function createDatabaseAfterChannelMigrations() {
  const db = createDatabaseBeforeChannelMigrations();
  for (const file of migrationNames) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    applyTestMigration(db, file, sql);
  }
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name > migrationNames[migrationNames.length - 1])
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    applyTestMigration(db, file, sql);
  }
  const currencyDefinitionId = seedApprovedEgpCurrencyFixture(db);
  db.query(`UPDATE products
    SET currency_minor_unit_precision=2,currency_definition_version_id=?
    WHERE currency='EGP' AND currency_definition_version_id IS NULL`).run(currencyDefinitionId);
  return db;
}

function insertOrder(db: Database, id: string, customerUserId?: string, merchantId = "channel-merchant") {
  const fields = Object.keys(SNAPSHOT);
  const sharedPayerGuardInstalled = Boolean(db.query(
    "SELECT 1 AS found FROM sqlite_schema WHERE type='trigger' AND name='trg_orders_validate_commission_snapshot_activation'",
  ).get());
  const snapshot = sharedPayerGuardInstalled ? {
    ...SNAPSHOT,
    commission_policy_version: "commission-policy-v5-ordinary-250bp-shared-payers",
    commission_payer_rule_version: "commission-payer-v2-shared-125bp",
    commission_payer: "shared",
    buyer_commission_minor: 100,
    seller_commission_minor: 100,
    buyer_payable_total_minor: 8_100,
    seller_net_minor: 7_900,
  } : SNAPSHOT;
  const values = fields.map((field) => snapshot[field as keyof typeof snapshot]);
  const orderColumns = new Set(
    (db.query("PRAGMA table_info(orders)").all() as Array<{ name: string }>).map((row) => row.name),
  );
  const hasCurrencySnapshot = orderColumns.has("currency_minor_unit_precision")
    && orderColumns.has("currency_definition_version_id");
  const currencyDefinitionId = hasCurrencySnapshot
    ? (db.query("SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'")
        .get() as { definition_version_id: string }).definition_version_id
    : null;
  const columns = [
    "id", "product_id", "merchant_id", ...(customerUserId ? ["customer_user_id"] : []), "customer_name", "customer_phone",
    "delivery_address", "quantity", "unit_price_minor", "total_minor",
    "commission_basis_minor", "currency",
    ...(hasCurrencySnapshot ? ["currency_minor_unit_precision", "currency_definition_version_id"] : []),
    "status", ...fields,
  ];
  db.query(`INSERT INTO orders (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`).run(
    id, "channel-product", merchantId, ...(customerUserId ? [customerUserId] : []), "Referral Channel Buyer",
    "01000000000", "Test address", 2, 4_000, 8_000, 8_000, "EGP",
    ...(hasCurrencySnapshot ? [2, currencyDefinitionId] : []), "accepted", ...values,
  );
}

function insertAllocation(db: Database, orderId: string, id: string, channelRuleVersion?: string) {
  const columns = [
    "id", "order_id", "idempotency_key", "currency", "gross_minor", "commission_minor",
    "commission_rate_rule_version", "project_share_minor", "referral_share_minor",
    "association_pool_minor", "referral_tree_share_minor", "transaction_referral_share_minor",
    "commission_tahawy", "project_share_tahawy", "referral_tree_share_tahawy",
    "transaction_referral_share_tahawy", "association_share_tahawy", "tahawy_rule_version",
    "rule_version",
  ];
  const values: (string | number)[] = [
    id, orderId, "commission:" + orderId, "EGP", 8_000, 200,
    "commission-rate-v2-250bp", 100, 80, 20, 40, 40,
    "20000000000", "10000000000", "4000000000", "4000000000", "2000000000",
    "commission-tahawy-v1-50-20-20-10", "commission-split-v2-50-20-20-10",
  ];
  const available = new Set(
    (db.query("PRAGMA table_info(commission_allocations)").all() as Array<{ name: string }>).map(row => row.name),
  );
  if (channelRuleVersion !== undefined && available.has("referral_channel_rule_version")) {
    columns.push("referral_channel_rule_version");
    values.push(channelRuleVersion);
  }
  if (available.has("referral_tree_rule_version")) {
    columns.push("referral_tree_rule_version");
    values.push(REGISTRATION_TREE_RULE_V1);
  }
  for (const column of ["referral_distribution_policy_version", "commission_destination_policy_version"]) {
    if (!available.has(column)) continue;
    const order = db.query(`SELECT ${column} FROM orders WHERE id=?`)
      .get(orderId) as Record<string, string | null> | null;
    columns.push(column);
    values.push(order?.[column] ?? null);
  }
  const eligibilityColumns = [
    "horizontal_referral_rule_version",
    "horizontal_referral_eligibility_snapshot",
    "horizontal_referral_eligibility_snapshot_sha256",
  ];
  if (eligibilityColumns.every(column => available.has(column))) {
    const order = db.query("SELECT merchant_id,canonical_product_id FROM orders WHERE id=?")
      .get(orderId) as { merchant_id: string; canonical_product_id: string | null } | null;
    if (order) {
      const snapshot = JSON.stringify({
        policyVersion: HORIZONTAL_RULE,
        canonicalProductId: order.canonical_product_id,
        executingMerchantId: order.merchant_id,
        decisions: [],
      });
      columns.push(...eligibilityColumns);
      values.push(HORIZONTAL_RULE, snapshot, createHash("sha256").update(snapshot).digest("hex"));
    }
  }
  db.query(`INSERT INTO commission_allocations (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`)
    .run(...values);
}

test("0155-0157 preserve historical V1, require V2 for new allocations, and freeze the stored version", () => {
  const db = createDatabaseBeforeChannelMigrations();
  try {
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";
import { join } from "node:path";
import { digestReferralV3OrderEvidenceSnapshot, validateReferralV3OrderEvidence, type ReferralV3Evidence } from "../src/lib/commerce/referral-v3-order-evidence";
import { buildReferralV3SettlementPlan, buildReferralV3SettlementPlanTahawy } from "../src/lib/commerce/referral-v3-settlement-plan";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";
import { loadVerifiedReferralV3RoleAncestry, loadVerifiedReferralV3RoleAncestryPreflight, type ReferralV3AncestryReader } from "../src/lib/commerce/referral-v3-role-ancestry-loader";
import { buildReferralV3HorizontalMerchantEvidence, loadReferralV3HorizontalMerchantEvidence, type ReferralV3HorizontalMerchantDb } from "../src/lib/commerce/referral-v3-horizontal-merchant-evidence";
import { loadReferralV3HorizontalMerchantPreflight } from "../src/lib/commerce/referral-v3-horizontal-merchant-preflight";
import { loadReferralV3FulfillmentPreflight, type ReferralV3FulfillmentPreflightDb } from "../src/lib/commerce/referral-v3-fulfillment-preflight";
import { resolveReferralPolicyV3Minor, resolveReferralPolicyV3Tahawy } from "../src/lib/commerce/referral-channel-allocation";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "../src/lib/commerce/horizontal-referral-eligibility";

const HORIZONTAL_RULE = HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION;

const migrationDir = new URL("../migrations/", import.meta.url).pathname;
const migrationNames = [
  "0155_referral_channel_rule_version.sql",
  "0156_commission_referral_channel_rule_version_immutable.sql",
  "0157_new_allocations_require_current_referral_channel_rule.sql",
] as const;

const SNAPSHOT = {
  commission_snapshot_required: 1,
  commission_policy_version: "commission-policy-v4-ordinary-250bp-buyer-pays",
  commission_transaction_kind: "ordinary_sale",
  commission_rate_rule_version: "commission-rate-v2-250bp",
  commission_rate_basis_points: 250,
  commission_payer_rule_version: "commission-payer-v1-buyer-full-fee",
  commission_payer: "buyer",
  commission_split_rule_version: "commission-split-v2-50-20-20-10",
  commission_total_minor: 200,
  buyer_commission_minor: 200,
  seller_commission_minor: 0,
  buyer_payable_total_minor: 8_200,
  seller_net_minor: 8_000,
};

function insertChannelProductFixture(db: Database, id: string, ownerId: string, title: string, priceMinor: number, stock: number) {
  const columns = new Set((db.query("PRAGMA table_info(products)").all() as Array<{ name: string }>).map(row => row.name));
  if (columns.has("currency_minor_unit_precision") && columns.has("currency_definition_version_id")) {
    const definition = db.query(
      "SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'",
    ).get() as { definition_version_id: string } | null;
    if (!definition) throw new Error("Referral channel fixture requires the approved EGP currency definition.");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,'active',2,?)")
      .run(id,ownerId,title,priceMinor,"EGP",stock,definition.definition_version_id);
    return;
  }
  db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')")
    .run(id,ownerId,title,priceMinor,"EGP",stock);
}

function createDatabaseBeforeChannelMigrations() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name < migrationNames[0])
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  return db;
}

function createDatabaseAfterChannelMigrations() {
  const db = createDatabaseBeforeChannelMigrations();
  for (const file of migrationNames) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    applyTestMigration(db, file, sql);
  }
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name > migrationNames[migrationNames.length - 1])
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    applyTestMigration(db, file, sql);
  }
  const currencyDefinitionId = seedApprovedEgpCurrencyFixture(db);
  db.query(`UPDATE products
    SET currency_minor_unit_precision=2,currency_definition_version_id=?
    WHERE currency='EGP' AND currency_definition_version_id IS NULL`).run(currencyDefinitionId);
  return db;
}

function insertOrder(db: Database, id: string, customerUserId?: string, merchantId = "channel-merchant") {
  const fields = Object.keys(SNAPSHOT);
  const sharedPayerGuardInstalled = Boolean(db.query(
    "SELECT 1 AS found FROM sqlite_schema WHERE type='trigger' AND name='trg_orders_validate_commission_snapshot_activation'",
  ).get());
  const snapshot = sharedPayerGuardInstalled ? {
    ...SNAPSHOT,
    commission_policy_version: "commission-policy-v5-ordinary-250bp-shared-payers",
    commission_payer_rule_version: "commission-payer-v2-shared-125bp",
    commission_payer: "shared",
    buyer_commission_minor: 100,
    seller_commission_minor: 100,
    buyer_payable_total_minor: 8_100,
    seller_net_minor: 7_900,
  } : SNAPSHOT;
  const values = fields.map((field) => snapshot[field as keyof typeof snapshot]);
  const orderColumns = new Set(
    (db.query("PRAGMA table_info(orders)").all() as Array<{ name: string }>).map((row) => row.name),
  );
  const hasCurrencySnapshot = orderColumns.has("currency_minor_unit_precision")
    && orderColumns.has("currency_definition_version_id");
  const currencyDefinitionId = hasCurrencySnapshot
    ? (db.query("SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'")
        .get() as { definition_version_id: string }).definition_version_id
    : null;
  const columns = [
    "id", "product_id", "merchant_id", ...(customerUserId ? ["customer_user_id"] : []), "customer_name", "customer_phone",
    "delivery_address", "quantity", "unit_price_minor", "total_minor",
    "commission_basis_minor", "currency",
    ...(hasCurrencySnapshot ? ["currency_minor_unit_precision", "currency_definition_version_id"] : []),
    "status", ...fields,
  ];
  db.query(`INSERT INTO orders (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`).run(
    id, "channel-product", merchantId, ...(customerUserId ? [customerUserId] : []), "Referral Channel Buyer",
    "01000000000", "Test address", 2, 4_000, 8_000, 8_000, "EGP",
    ...(hasCurrencySnapshot ? [2, currencyDefinitionId] : []), "accepted", ...values,
  );
}

function insertAllocation(db: Database, orderId: string, id: string, channelRuleVersion?: string) {
  const columns = [
    "id", "order_id", "idempotency_key", "currency", "gross_minor", "commission_minor",
    "commission_rate_rule_version", "project_share_minor", "referral_share_minor",
    "association_pool_minor", "referral_tree_share_minor", "transaction_referral_share_minor",
    "commission_tahawy", "project_share_tahawy", "referral_tree_share_tahawy",
    "transaction_referral_share_tahawy", "association_share_tahawy", "tahawy_rule_version",
    "rule_version",
  ];
  const values: (string | number)[] = [
    id, orderId, "commission:" + orderId, "EGP", 8_000, 200,
    "commission-rate-v2-250bp", 100, 80, 20, 40, 40,
    "20000000000", "10000000000", "4000000000", "4000000000", "2000000000",
    "commission-tahawy-v1-50-20-20-10", "commission-split-v2-50-20-20-10",
  ];
  const available = new Set(
    (db.query("PRAGMA table_info(commission_allocations)").all() as Array<{ name: string }>).map(row => row.name),
  );
  if (channelRuleVersion !== undefined && available.has("referral_channel_rule_version")) {
    columns.push("referral_channel_rule_version");
    values.push(channelRuleVersion);
  }
  if (available.has("referral_tree_rule_version")) {
    columns.push("referral_tree_rule_version");
    values.push(REGISTRATION_TREE_RULE_V1);
  }
  for (const column of ["referral_distribution_policy_version", "commission_destination_policy_version"]) {
    if (!available.has(column)) continue;
    const order = db.query(`SELECT ${column} FROM orders WHERE id=?`)
      .get(orderId) as Record<string, string | null> | null;
    columns.push(column);
    values.push(order?.[column] ?? null);
  }
  const eligibilityColumns = [
    "horizontal_referral_rule_version",
    "horizontal_referral_eligibility_snapshot",
    "horizontal_referral_eligibility_snapshot_sha256",
  ];
  if (eligibilityColumns.every(column => available.has(column))) {
    const order = db.query("SELECT merchant_id,canonical_product_id FROM orders WHERE id=?")
      .get(orderId) as { merchant_id: string; canonical_product_id: string | null } | null;
    if (order) {
      const snapshot = JSON.stringify({
        policyVersion: HORIZONTAL_RULE,
        canonicalProductId: order.canonical_product_id,
        executingMerchantId: order.merchant_id,
        decisions: [],
      });
      columns.push(...eligibilityColumns);
      values.push(HORIZONTAL_RULE, snapshot, createHash("sha256").update(snapshot).digest("hex"));
    }
  }
  db.query(`INSERT INTO commission_allocations (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`)
    .run(...values);
}

test("0155-0157 preserve historical V1, require V2 for new allocations, and freeze the stored version", () => {
  const db = createDatabaseBeforeChannelMigrations();
  try {

    insertChannelProductFixture(db,"channel-product","channel-merchant","Channel Product",4_000,20);
    insertOrder(db, "channel-historical-order");
    insertAllocation(db, "channel-historical-order", "channel-historical-allocation");

    for (const name of migrationNames) {
      db.exec(readFileSync(join(migrationDir, name), "utf8"));
    }

    expect(db.query(
      "SELECT referral_channel_rule_version FROM commission_allocations WHERE id='channel-historical-allocation'",
    ).get()).toEqual({ referral_channel_rule_version: "referral-channel-v1-fixed-10-10" });

    insertOrder(db, "channel-new-v1-order");
    expect(() => insertAllocation(
      db, "channel-new-v1-order", "channel-new-v1-allocation", "referral-channel-v1-fixed-10-10",
    )).toThrow(/new commission allocations must use the current referral channel rule/);

    insertOrder(db, "channel-new-v2-order");
    insertAllocation(
      db, "channel-new-v2-order", "channel-new-v2-allocation",
      "referral-channel-v2-full-share-to-sole-verified-path",
    );
    expect(db.query(
      "SELECT referral_channel_rule_version FROM commission_allocations WHERE id='channel-new-v2-allocation'",
    ).get()).toEqual({ referral_channel_rule_version: "referral-channel-v2-full-share-to-sole-verified-path" });

    expect(() => db.query(
      "UPDATE commission_allocations SET referral_channel_rule_version='referral-channel-v1-fixed-10-10' WHERE id='channel-new-v2-allocation'",
    ).run()).toThrow(/commission referral channel rule version is immutable/);
    expect(() => db.query(
      "UPDATE commission_allocations SET referral_channel_rule_version='referral-channel-v2-full-share-to-sole-verified-path' WHERE id='channel-historical-allocation'",
    ).run()).toThrow(/commission referral channel rule version is immutable/);

    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});


test("V3 composition allocates the entire horizontal mechanism only to verified merchants", () => {
  const present = resolveReferralPolicyV3Minor(100, 200, {
    verticalMerchant: "verified_present",
    verticalCustomer: "verified_absent",
    horizontalMerchant: "verified_present",
  });
  expect(present.vertical.merchantShareMinor).toBe(100);
  expect(present.horizontal).toEqual({
    merchantShareMinor: 200, surplusMinor: 0, heldMinor: 0,
  });
  expect(Object.keys(present.horizontal)).toEqual(["merchantShareMinor", "surplusMinor", "heldMinor"]);

  const absent = resolveReferralPolicyV3Minor(0, 200, {
    verticalMerchant: "verified_absent",
    verticalCustomer: "verified_absent",
    horizontalMerchant: "verified_absent",
  });
  expect(absent.horizontal.surplusMinor).toBe(200);

  const uncertain = resolveReferralPolicyV3Minor(0, 200, {
    verticalMerchant: "verified_absent",
    verticalCustomer: "verified_absent",
    horizontalMerchant: "unverified",
  });
  expect(uncertain.horizontal.heldMinor).toBe(200);
});

test("V3 TAHAWY composition keeps the horizontal pool merchant-only", () => {
  const result = resolveReferralPolicyV3Tahawy(100n, 200n, {
    verticalMerchant: "verified_absent",
    verticalCustomer: "verified_absent",
    horizontalMerchant: "verified_present",
  });
  expect(result.horizontal).toEqual({
    merchantShareTahawy: 300n, surplusTahawy: 0n, heldTahawy: 0n,
  });
  expect(result.totalAccountedTahawy).toBe(300n);
});

function v3Evidence(
  state: "verified_present" | "verified_absent" | "unverified",
  subjectId: string,
  beneficiaryIds: readonly string[] = state === "verified_present" ? [`${subjectId}-referrer`] : [],
  source = "authoritative-order-bound-query",
): ReferralV3Evidence {
  const common = {
    orderId: "v3-order",
    subjectId,
    source,
  };
  if (state === "unverified") {
    return {
      ...common, state, evidenceIds: [], beneficiaryIds, snapshotDigest: null,
      authoritativeComplete: false,
    };
  }
  return {
    ...common, state,
    evidenceIds: [`evidence-${subjectId}-${state}`],
    beneficiaryIds,
    snapshotDigest: "a".repeat(64),
    authoritativeComplete: true,
  };
}

function validV3OrderEvidence() {
  return {
    orderId: "v3-order",
    merchantId: "v3-merchant",
    customerId: "v3-customer",
    verticalMerchant: v3Evidence("verified_present", "v3-merchant", ["vm-root"], "referral_tree_edges.role_bound.merchant.fulfilled_order"),
    verticalCustomer: v3Evidence("verified_absent", "v3-customer", [], "referral_tree_edges.role_bound.customer.fulfilled_order"),
    horizontalMerchant: v3Evidence("verified_present", "v3-merchant", ["hm-one"], "stockout_route_chain_sessions.order_bound_fulfillment_evidence"),
  };
}

test("V3 evidence contract binds the three approved paths to the order and the correct principal", () => {
  const snapshot = validateReferralV3OrderEvidence(validV3OrderEvidence());
  expect(snapshot.ruleVersion).toBe("referral-channel-v3-sole-available-mechanism-transfer");
  expect(snapshot.evidence.verticalMerchant.state).toBe("verified_present");
  expect(snapshot.evidence.verticalCustomer.state).toBe("verified_absent");
  expect(Object.keys(snapshot.evidence)).toEqual(["verticalMerchant", "verticalCustomer", "horizontalMerchant"]);
  expect(snapshot.snapshotCanonicalMaterial).not.toContain("horizontal_customer");
});

test("V3 settlement evidence rejects accepted-order preflight snapshots as fulfillment proof", () => {
  const preflight = validV3OrderEvidence();
  preflight.verticalMerchant = {
    ...preflight.verticalMerchant,
    source: "referral_tree_edges.role_bound.merchant.accepted_preflight",
  };
  expect(() => validateReferralV3OrderEvidence(preflight)).toThrow(/approved order-bound source/);

  const routePreflight = validV3OrderEvidence();
  routePreflight.horizontalMerchant = {
    ...routePreflight.horizontalMerchant,
    source: "stockout_route_order_intents.accepted_order_preflight",
  };
  expect(() => validateReferralV3OrderEvidence(routePreflight)).toThrow(/approved order-bound source/);
});

test("V3 evidence contract rejects customer horizontal referrals and unknown attribution paths", () => {
  const unsupported = {
    ...validV3OrderEvidence(),
    horizontalCustomer: v3Evidence("verified_present", "v3-customer", ["customer-link-share"]),
  };
  expect(() => validateReferralV3OrderEvidence(unsupported)).toThrow(/unsupported referral path or field/);
});

test("V3 evidence contract rejects cross-order and cross-principal evidence", () => {
  const wrongOrder = validV3OrderEvidence();
  wrongOrder.horizontalMerchant = { ...wrongOrder.horizontalMerchant, orderId: "another-order" };
  expect(() => validateReferralV3OrderEvidence(wrongOrder)).toThrow(/not bound/);

  const wrongPrincipal = validV3OrderEvidence();
  wrongPrincipal.verticalCustomer = v3Evidence("verified_present", "different-customer", ["different-customer-referrer"], "referral_tree_edges.role_bound.customer.fulfilled_order");
  expect(() => validateReferralV3OrderEvidence(wrongPrincipal)).toThrow(/not bound/);
});

test("V3 verified absence requires authoritative completeness, evidence IDs, and digest", () => {
  const noEvidenceId = validV3OrderEvidence();
  noEvidenceId.verticalCustomer = {
    ...v3Evidence("verified_absent", "v3-customer", [], "referral_tree_edges.role_bound.customer.accepted_preflight_vault_bound"),
    evidenceIds: [],
  };
  expect(() => validateReferralV3OrderEvidence(noEvidenceId)).toThrow(/authoritative completeness/);

  const noDigest = validV3OrderEvidence();
  noDigest.verticalCustomer = {
    ...v3Evidence("verified_absent", "v3-customer", [], "referral_tree_edges.role_bound.customer.accepted_preflight_vault_bound"),
    snapshotDigest: "",
  };
  expect(() => validateReferralV3OrderEvidence(noDigest)).toThrow(/authoritative completeness/);
});

test("V3 unverified evidence cannot claim completeness and duplicate evidence IDs are rejected", () => {
  const falselyComplete = validV3OrderEvidence();
  falselyComplete.verticalCustomer = {
    ...v3Evidence("unverified", "v3-customer"),
    authoritativeComplete: true,
  } as ReferralV3Evidence;
  expect(() => validateReferralV3OrderEvidence(falselyComplete)).toThrow(/cannot claim completeness/);

  const duplicateIds = validV3OrderEvidence();
  duplicateIds.verticalMerchant = {
    ...v3Evidence("verified_present", "v3-merchant", ["v3-merchant-referrer"], "referral_tree_edges.role_bound.merchant.fulfilled_order"),
    evidenceIds: ["same", "same"],
  };
  expect(() => validateReferralV3OrderEvidence(duplicateIds)).toThrow(/unique/);
});


function allPresentV3Evidence(
  ids = {
    verticalMerchant: ["vm-root", "vm-middle", "vm-leaf"],
    verticalCustomer: ["vc-root", "vc-leaf"],
    horizontalMerchant: ["hm-first", "hm-second"],
  },
) {
  return {
    ...validV3OrderEvidence(),
    verticalMerchant: v3Evidence("verified_present", "v3-merchant", ids.verticalMerchant, "referral_tree_edges.role_bound.merchant.fulfilled_order"),
    verticalCustomer: v3Evidence("verified_present", "v3-customer", ids.verticalCustomer, "referral_tree_edges.role_bound.customer.fulfilled_order"),
    horizontalMerchant: v3Evidence("verified_present", "v3-merchant", ids.horizontalMerchant, "stockout_route_chain_sessions.order_bound_fulfillment_evidence"),
  };
}

test("V3 settlement plan conserves both mechanisms and applies root-to-leaf 1:2:4 weights", () => {
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: allPresentV3Evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolMinor: 101,
    horizontalPoolMinor: 99,
    verticalMerchantRecipients: [
      { id: "vm-root", depthFromRoot: 0 },
      { id: "vm-middle", depthFromRoot: 1 },
      { id: "vm-leaf", depthFromRoot: 2 },
    ],
    verticalCustomerRecipients: [
      { id: "vc-root", depthFromRoot: 0 },
      { id: "vc-leaf", depthFromRoot: 1 },
    ],
    horizontalMerchantRecipients: [{ id: "hm-first" }, { id: "hm-second" }],
  });
  expect(plan.totalInputMinor).toBe(200);
  expect(plan.totalAccountedMinor).toBe(200);
  const verticalMerchant = plan.lines.filter((line) => line.subpath === "vertical_merchant");
  expect(verticalMerchant.map((line) => line.amountMinor)).toEqual([7, 14, 29]);
  const horizontalMerchant = plan.lines.filter((line) => line.subpath === "horizontal_merchant");
  expect(horizontalMerchant.map((line) => line.amountMinor)).toEqual([49, 49]);
  expect(plan.lines).toContainEqual({
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus",
    dispositionReason: "fractional_remainder", amountMinor: 1, depthFromRoot: null,
  });
  expect(plan.lines.filter((line) => line.subpath === "vertical_customer").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(51);
});

test("V3 settlement plan holds an uncertain mechanism and never cross-transfers its pool", () => {
  const evidence = {
    ...validV3OrderEvidence(),
    verticalMerchant: v3Evidence("verified_present", "v3-merchant", ["vm-root"], "referral_tree_edges.role_bound.merchant.fulfilled_order"),
    verticalCustomer: v3Evidence("verified_absent", "v3-customer", [], "referral_tree_edges.role_bound.customer.fulfilled_order"),
    horizontalMerchant: v3Evidence("unverified", "v3-merchant", [], "stockout_route_chain_sessions.accepted_order_preflight"),
  };
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: evidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolMinor: 100,
    horizontalPoolMinor: 200,
    verticalMerchantRecipients: [{ id: "vm-root", depthFromRoot: 0 }],
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients: [],
  });
  expect(plan.lines).toContainEqual({
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held",
    dispositionReason: "evidence_unverified", amountMinor: 200, depthFromRoot: null,
  });
  expect(plan.lines.filter((line) => line.subpath === "vertical_merchant").reduce((sum, line) => sum + line.amountMinor, 0)).toBe(100);
  expect(plan.totalAccountedMinor).toBe(300);
});

test("V3 verified absence transfers its mechanism pool to the sole remaining present mechanism", () => {
  const evidence = {
    ...validV3OrderEvidence(),
    verticalMerchant: v3Evidence("verified_absent", "v3-merchant", [], "referral_tree_edges.role_bound.merchant.fulfilled_order"),
    verticalCustomer: v3Evidence("verified_absent", "v3-customer", [], "referral_tree_edges.role_bound.customer.fulfilled_order"),
    horizontalMerchant: v3Evidence("verified_present", "v3-merchant", ["hm-only"], "stockout_route_chain_sessions.order_bound_fulfillment_evidence"),
  };
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: evidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolMinor: 71,
    horizontalPoolMinor: 29,
    verticalMerchantRecipients: [],
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients: [{ id: "hm-only" }],
  });
  expect(plan.poolTransfers).toEqual([{
    sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 71,
  }]);
  expect(plan.lines.filter((line) => line.subpath === "horizontal_merchant").map((line) => line.amountMinor)).toEqual([100]);
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
  expect(plan.totalAccountedMinor).toBe(100);
});

test("V3 legacy sole-available-path rule transfers an absent horizontal pool to the verified vertical path", () => {
  const evidence = {
    ...validV3OrderEvidence(),
    horizontalMerchant: v3Evidence("verified_absent", "v3-merchant", [], "stockout_route_order_intents.accepted_order_preflight"),
  };
  const plan = buildReferralV3SettlementPlan({
    orderEvidence: evidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolMinor: 0,
    horizontalPoolMinor: 30,
    verticalMerchantRecipients: [{ id: "vm-root", depthFromRoot: 0 }],
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients: [],
  });
  expect(plan.poolTransfers).toEqual([{
    sourceMechanism: "horizontal", destinationMechanism: "vertical", amountMinor: 30,
  }]);
  expect(plan.lines).toContainEqual({
    mechanism: "vertical", subpath: "vertical_merchant", recipientId: "vm-root",
    disposition: "reward", dispositionReason: "eligible_beneficiary",
    amountMinor: 30, depthFromRoot: 0,
  });
  expect(plan.lines.filter((line) => line.disposition === "budget_surplus")).toHaveLength(0);
  expect(plan.totalInputMinor).toBe(30);
  expect(plan.totalAccountedMinor).toBe(30);
});

test("V3 TAHAWY settlement conserves bigint pools across the three approved paths", () => {
  const plan = buildReferralV3SettlementPlanTahawy({
    orderEvidence: allPresentV3Evidence({
      verticalMerchant: ["vm-root", "vm-child"], verticalCustomer: ["vc-root"],
      horizontalMerchant: ["hm-one"],
    }),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolTahawy: 101n,
    horizontalPoolTahawy: 99n,
    verticalMerchantRecipients: [{ id: "vm-root", depthFromRoot: 0 }, { id: "vm-child", depthFromRoot: 1 }],
    verticalCustomerRecipients: [{ id: "vc-root", depthFromRoot: 0 }],
    horizontalMerchantRecipients: [{ id: "hm-one" }],
  });
  expect(plan.totalInputTahawy).toBe("200");
  expect(plan.totalAccountedTahawy).toBe("200");
  expect(plan.lines.reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(200n);
});


test("commission allocation schema inventory captures rebuild dependencies and active guards", () => {
  const db = createDatabaseBeforeChannelMigrations();
  try {
    for (const name of migrationNames) {
      db.exec(readFileSync(join(migrationDir, name), "utf8"));
    }
    const triggers = new Set(
      db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='commission_allocations'")
        .all().map((row) => (row as { name: string }).name),
    );
    const requiredTriggers = [
      "trg_commission_allocations_financial_facts_immutable",
      "trg_commission_allocations_no_delete",
      "trg_commission_allocations_no_payout_insert",
      "trg_commission_allocations_no_payout_update",
      "trg_commission_allocation_matches_accepted_order",
      "trg_commission_allocations_identity_and_financial_facts_immutable_v2",
      "trg_commission_allocations_terminal_status_immutable",
      "trg_commission_allocations_no_terminal_insert",
      "trg_commission_allocation_split_rule",
      "trg_commission_allocations_new_rows_require_current_policy",
      "trg_commission_v2_split_requires_250bp_rate",
      "trg_commission_allocations_currency_code_insert",
      "trg_commission_allocations_minor_amount_safe_insert",
      "trg_commission_v2_referral_components_match",
      "trg_commission_v2_referral_components_immutable",
      "trg_commission_allocations_amounts_exact_safe_integers",
      "trg_commission_allocations_referral_components_immutable",
      "trg_commission_allocation_matches_buyer_paid_order_snapshot",
      "trg_commission_referral_channel_rule_version_immutable",
      "trg_commission_allocations_require_current_referral_channel_rule",
    ];
    for (const name of requiredTriggers) expect(triggers.has(name)).toBe(true);

    const indexes = new Set(
      db.query("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='commission_allocations' AND sql IS NOT NULL")
        .all().map((row) => (row as { name: string }).name),
    );
    expect(indexes.has("idx_commission_allocations_status_created")).toBe(true);

    const externalTriggers = new Set(
      db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name<>'commission_allocations' AND sql LIKE '%commission_allocations%'")
        .all().map((row) => (row as { name: string }).name),
    );
    for (const name of [
      "trg_allocated_order_financial_basis_immutable",
      "trg_commission_referral_settlement_source_guard",
      "trg_commission_reserve_reclassification_valid_insert",
      "trg_commission_referral_settlement_commit_guard",
      "trg_commission_rate_restatement_preview_source_matches",
      "trg_stockout_route_chain_session_update_guard",
      "trg_stockout_route_fulfilled_evidence_journey_insert_guard",
      "trg_fulfilled_order_requires_matching_buyer_paid_snapshot",
    ]) expect(externalTriggers.has(name)).toBe(true);

    const dependentTables = new Set(
      db.query("SELECT name FROM sqlite_master WHERE type='table' AND sql LIKE '%REFERENCES commission_allocations%'")
        .all().map((row) => (row as { name: string }).name),
    );
    for (const name of [
      "commission_reserves",
      "association_pool_rewards",
      "referral_tree_rewards",
      "transaction_referral_rewards",
      "commission_referral_settlements",
      "commission_reserve_reclassifications",
    ]) expect(dependentTables.has(name)).toBe(true);
    const allTables = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all().map((row) => (row as { name: string }).name);
    for (const tableName of allTables) {
      const escapedName = tableName.replace(/'/g, "''");
      const foreignKeys = db.query("PRAGMA foreign_key_list('" + escapedName + "')")
        .all() as Array<{ table: string; on_delete: string }>;
      for (const foreignKey of foreignKeys.filter((item) => item.table === "commission_allocations")) {
        expect(foreignKey.on_delete).not.toBe("CASCADE");
      }
    }

    const tableSql = db.query(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_allocations'",
    ).get() as { sql: string };
    expect(tableSql.sql).toContain("commission-rate-v1-100bp");
    expect(tableSql.sql).toContain("commission-rate-v2-250bp");
    expect(tableSql.sql).toContain("referral_channel_rule_version");
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});


function fakeV3AncestryDb(
  roles: Record<string, string>,
  edges: Array<{
    id: string; parent_user_id: string | null; child_user_id: string;
    status: "held" | "verified" | "rejected" | "reversed"; rule_version: string;
  }>,
  fail = false,
  orderMatches = true,
): ReferralV3AncestryReader {
  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              if (fail) throw new Error("simulated database read failure");
              if (sql.includes("FROM orders WHERE id=?")) {
                const [orderId, expectedStatus, firstRole, firstSubject, secondRole, secondSubject] = values;
                const valid = orderMatches && (expectedStatus === "fulfilled" || expectedStatus === "accepted")
                  && firstRole === secondRole && firstSubject === secondSubject
                  && roles[String(firstSubject)] === firstRole;
                return { results: valid ? [{ id: String(orderId) } as T] : [] };
              }
              if (sql.includes("FROM users WHERE id=?")) {
                const id = String(values[0]);
                return { results: roles[id] ? [{ id, role: roles[id] } as T] : [] };
              }
              const childId = String(values[0]);
              return {
                results: edges.filter((edge) => edge.child_user_id === childId).map((edge) => ({
                  ...edge,
                  parent_role_at_creation: edge.parent_user_id ? roles[edge.parent_user_id] ?? null : null,
                  child_role_at_creation: roles[edge.child_user_id] ?? null,
                  current_parent_role: edge.parent_user_id ? roles[edge.parent_user_id] ?? null : null,
                  current_child_role: roles[edge.child_user_id] ?? null,
                } as T)),
              };
            },
          };
        },
      };
    },
  } as unknown as ReferralV3AncestryReader;
}

test("V3 role ancestry loader returns root-to-leaf merchant beneficiaries with role-bound evidence", async () => {
  const db = fakeV3AncestryDb(
    { "merchant-root": "merchant", "merchant-middle": "merchant", "merchant-leaf": "merchant" },
    [
      { id: "edge-root-middle", parent_user_id: "merchant-root", child_user_id: "merchant-middle", status: "verified", rule_version: "tree-v1" },
      { id: "edge-middle-leaf", parent_user_id: "merchant-middle", child_user_id: "merchant-leaf", status: "verified", rule_version: "tree-v1" },
    ],
  );
  const result = await loadVerifiedReferralV3RoleAncestry(db, "order-merchant", "merchant-leaf", "merchant");
  expect(result.evidence.state).toBe("verified_present");
  expect(result.beneficiaryIdsRootToLeaf).toEqual(["merchant-root", "merchant-middle"]);
  expect(result.evidence.beneficiaryIds).toEqual(["merchant-root", "merchant-middle"]);
  expect(result.edgeIdsRootToLeaf).toEqual(["edge-root-middle", "edge-middle-leaf"]);
  expect(result.evidence.snapshotDigest).toMatch(/^[0-9a-f]{64}$/);
});

test("V3 role ancestry loader treats a completed empty customer chain as verified absence", async () => {
  const db = fakeV3AncestryDb({ "customer-leaf": "customer" }, []);
  const result = await loadVerifiedReferralV3RoleAncestry(db, "order-customer", "customer-leaf", "customer");
  expect(result.evidence.state).toBe("verified_absent");
  expect(result.evidence.authoritativeComplete).toBe(true);
  expect(result.evidence.evidenceIds).toEqual(["query:referral_tree_edges:child=customer-leaf"]);
  expect(result.beneficiaryIdsRootToLeaf).toEqual([]);
});

test("V3 role ancestry loader rejects cross-role ancestry and never converts read failure to absence", async () => {
  const wrongRoleDb = fakeV3AncestryDb(
    { "merchant-leaf": "merchant", "customer-parent": "customer" },
    [{ id: "wrong-role-edge", parent_user_id: "customer-parent", child_user_id: "merchant-leaf", status: "verified", rule_version: "tree-v1" }],
  );
  const wrongRole = await loadVerifiedReferralV3RoleAncestry(wrongRoleDb, "order-merchant", "merchant-leaf", "merchant");
  expect(wrongRole.evidence.state).toBe("unverified");
  expect(wrongRole.evidence.authoritativeComplete).toBe(false);

  const failedRead = await loadVerifiedReferralV3RoleAncestry(
    fakeV3AncestryDb({ "customer-leaf": "customer" }, [], true),
    "order-customer", "customer-leaf", "customer",
  );
  expect(failedRead.evidence.state).toBe("unverified");
});


test("V3 role ancestry evidence must be bound to the fulfilled order's matching role identity", async () => {
  const mismatch = await loadVerifiedReferralV3RoleAncestry(
    fakeV3AncestryDb({ "merchant-leaf": "merchant" }, [], false, false),
    "different-order", "merchant-leaf", "merchant",
  );
  expect(mismatch.evidence.state).toBe("unverified");
  expect(mismatch.evidence.authoritativeComplete).toBe(false);
});


async function sha256ForTest(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

test("V3 role-bound ancestry loader reads verified merchant and customer trees from the migrated database", async () => {
  const db = createDatabaseAfterChannelMigrations();
  try {
    db.exec("PRAGMA foreign_keys = ON");
    const users = [
      ["channel-merchant", "Channel Merchant", "merchant"],
      ["merchant-parent", "Merchant Parent", "merchant"],
      ["channel-customer", "Channel Customer", "customer"],
      ["customer-parent", "Customer Parent", "customer"],
    ] as const;
    for (const [id, name, role] of users) {
      db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
        .run(id, name, id + "@example.invalid", "hash", "salt", role);
    }
    db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,'active',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'))")
      .run("channel-product", "channel-merchant", "Channel Product", 4_000, "EGP", 20);
    insertOrder(db, "v3-ancestry-order", "channel-customer");
    insertAllocation(db, "v3-ancestry-order", "v3-ancestry-allocation", "referral-channel-v2-full-share-to-sole-verified-path");
    db.query("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version,parent_role_at_creation,child_role_at_creation) VALUES (?,?,?,?, 'verified',?,?,?)")
      .run("merchant-edge", "merchant-parent", "channel-merchant", "MERCHANT-PARENT", "tree-v1", "merchant", "merchant");
    db.query("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version,parent_role_at_creation,child_role_at_creation) VALUES (?,?,?,?, 'verified',?,?,?)")
      .run("customer-edge", "customer-parent", "channel-customer", "CUSTOMER-PARENT", "tree-v1", "customer", "customer");

    const adapter = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async all<T>() {
                return { results: db.query(sql).all(...(values as (string | number | null)[])) as T[] };
              },
            };
          },
        };
      },
    } as ReferralV3AncestryReader;
    const merchantPreflight = await loadVerifiedReferralV3RoleAncestryPreflight(
      adapter, "v3-ancestry-order", "channel-merchant", "merchant",
    );
    const customerPreflight = await loadVerifiedReferralV3RoleAncestryPreflight(
      adapter, "v3-ancestry-order", "channel-customer", "customer",
    );
    expect(merchantPreflight.evidence.state).toBe("verified_present");
    expect(customerPreflight.evidence.state).toBe("verified_present");
    expect(merchantPreflight.evidence.source).toBe("referral_tree_edges.role_bound.merchant.accepted_preflight");
    expect(customerPreflight.evidence.source).toBe("referral_tree_edges.role_bound.customer.accepted_preflight");
    expect(merchantPreflight.evidence.snapshotDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(customerPreflight.evidence.snapshotDigest).toMatch(/^[0-9a-f]{64}$/);

    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("v3-ancestry-order");
    const merchant = await loadVerifiedReferralV3RoleAncestry(
      adapter, "v3-ancestry-order", "channel-merchant", "merchant",
    );
    const customer = await loadVerifiedReferralV3RoleAncestry(
      adapter, "v3-ancestry-order", "channel-customer", "customer",
    );
    expect(merchant.evidence.state).toBe("verified_present");
    expect(merchant.evidence.source).toBe("referral_tree_edges.role_bound.merchant.fulfilled_order");
    expect(merchant.beneficiaryIdsRootToLeaf).toEqual(["merchant-parent"]);
    expect(customer.evidence.state).toBe("verified_present");
    expect(customer.evidence.source).toBe("referral_tree_edges.role_bound.customer.fulfilled_order");
    expect(customer.beneficiaryIdsRootToLeaf).toEqual(["customer-parent"]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("V3 horizontal merchant preflight executes against SQLite and proves accepted-order route absence", async () => {
  const db = createDatabaseAfterChannelMigrations();
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("preflight-merchant", "Preflight Merchant", "preflight-merchant@example.invalid", "hash", "salt", "merchant");
    insertChannelProductFixture(db,"channel-product","preflight-merchant","Preflight Product",4_000,20);
    insertOrder(db, "preflight-no-route-order", undefined, "preflight-merchant");
    const adapter = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async all<T>() {
                return { results: db.query(sql).all(...(values as (string | number | null)[])) as T[] };
              },
            };
          },
        };
      },
    } as ReferralV3HorizontalMerchantDb;
    const result = await loadReferralV3HorizontalMerchantPreflight(
      adapter, "preflight-no-route-order", "preflight-merchant",
    );
    expect(result.evidence.state).toBe("verified_absent");
    expect(result.evidence.authoritativeComplete).toBe(true);
    expect(result.recipientIdsInJourneyOrder).toEqual([]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("V3 horizontal merchant preflight validates the pending journey and excludes the executor", async () => {
  const hops = [{
    hopIndex: 1, routeId: "preflight-route", originalProductId: "product-origin",
    originalMerchantId: "merchant-origin", receivingProductId: "product-executor",
    receivingMerchantId: "merchant-executor", canonicalProductId: "canonical-preflight",
    manufacturingYear: "2025", routeStatus: "restock_notified" as const,
  }];
  const snapshot = buildStockoutRouteJourneySnapshot("preflight-policy-v1", hops);
  const digest = await sha256ForTest(snapshot);
  const row = {
    orderId: "preflight-order", orderStatus: "accepted", orderMerchantId: "merchant-executor",
    orderProductId: "product-executor", orderCanonicalProductId: "canonical-preflight",
    routeIntentCount: 1, journeyCount: 1, fulfilledEvidenceCount: 0,
    resolvedEventCount: 1, orderPendingEventCount: 1, journeyEventCount: 2,
    resolvedEventId: "preflight-resolved-event", orderPendingEventId: "preflight-order-pending-event",
    journeyId: "preflight-journey", sessionOrderId: "preflight-order",
    sessionStatus: "order_pending", resolutionPolicyVersion: "preflight-policy-v1",
    startingRouteId: "preflight-route", terminalHopId: "preflight-hop",
    pathSnapshotJson: snapshot, pathSnapshotSha256: digest,
    intentId: "preflight-intent", intentOrderId: "preflight-order",
    intentRouteId: "preflight-route", intentJourneyId: "preflight-journey",
    intentTerminalHopId: "preflight-hop", intentSnapshotSha256: digest,
    hopId: "preflight-hop", hopIndex: 1, routeId: "preflight-route",
    predecessorHopId: null, originalProductId: "product-origin",
    originalMerchantId: "merchant-origin", originalMerchantRole: "merchant",
    receivingProductId: "product-executor", receivingMerchantId: "merchant-executor",
    receivingMerchantRole: "merchant", canonicalProductId: "canonical-preflight",
    manufacturingYear: "2025", routeStatus: "restock_notified" as const,
  };
  const db = {
    prepare(sql: string) {
      let rows: unknown[] = [row];
      if (sql.includes("SELECT horizontal_referral_rule_version")) rows = [allocationRow];
      else if (sql.includes("FROM horizontal_referral_eligibility_decisions")) rows = [eligibilityRow];
      return {
        bind() { return this; },
        async all<T>() { return { results: rows as T[] }; },
      };
    },
  } as ReferralV3HorizontalMerchantDb;
  const result = await loadReferralV3HorizontalMerchantPreflight(
    db, "preflight-order", "merchant-executor",
  );
  expect(result.evidence.state).toBe("verified_present");
  expect(result.recipientIdsInJourneyOrder).toEqual(["merchant-origin"]);
  expect(result.evidence.beneficiaryIds).not.toContain("merchant-executor");
  expect(result.evidence.evidenceIds).toContain("preflight-resolved-event");
  expect(result.evidence.evidenceIds).toContain("preflight-order-pending-event");
  expect(result.pathSnapshotJson).toBe(snapshot);

  const extraEventDb = {
    prepare() {
      return {
        bind() { return this; },
        async all<T>() { return { results: [{ ...row, journeyEventCount: 3 } as T] }; },
      };
    },
  } as ReferralV3HorizontalMerchantDb;
  const extraEvent = await loadReferralV3HorizontalMerchantPreflight(
    extraEventDb, "preflight-order", "merchant-executor",
  );
  expect(extraEvent.evidence.state).toBe("unverified");

  const nonMerchantDb = {
    prepare() {
      return {
        bind() { return this; },
        async all<T>() { return { results: [{ ...row, originalMerchantRole: "customer" } as T] }; },
      };
    },
  } as ReferralV3HorizontalMerchantDb;
  const nonMerchant = await loadReferralV3HorizontalMerchantPreflight(
    nonMerchantDb, "preflight-order", "merchant-executor",
  );
  expect(nonMerchant.evidence.state).toBe("unverified");
});

test("V3 horizontal merchant SQL reader executes against the migrated SQLite schema for a fulfilled no-route order", async () => {
  const db = createDatabaseAfterChannelMigrations();
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("channel-merchant", "Channel Merchant", "channel-merchant@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,'active',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'))")
      .run("channel-product", "channel-merchant", "Channel Product", 4_000, "EGP", 20);
    insertOrder(db, "v3-sql-reader-order", "channel-customer");
    insertAllocation(db, "v3-sql-reader-order", "v3-sql-reader-allocation", "referral-channel-v2-full-share-to-sole-verified-path");
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("v3-sql-reader-order");

    const adapter = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async all<T>() {
                return { results: db.query(sql).all(...(values as (string | number | null)[])) as T[] };
              },
            };
          },
        };
      },
    } as ReferralV3HorizontalMerchantDb;
    const result = await loadReferralV3HorizontalMerchantEvidence(
      adapter, "v3-sql-reader-order", "v3-sql-reader-allocation", "channel-merchant",
    );
    expect(result.evidence.state).toBe("verified_absent");
    expect(result.evidence.authoritativeComplete).toBe(true);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("V3 horizontal merchant database reader proves route absence only from a complete order-bound query", async () => {
  const row = {
    orderId: "db-order", orderStatus: "fulfilled", orderMerchantId: "db-executor",
    orderProductId: "db-product", orderCanonicalProductId: "db-canonical",
    allocationId: "db-allocation", routeIntentCount: 0, journeyCount: 0, fulfilledEventCount: 0, fulfilledEventId: null,
    journeyId: null, resolutionPolicyVersion: null, pathSnapshotSha256: null, sessionPathSnapshotJson: null,
    sessionOrderId: null, sessionStatus: null, sessionStartingRouteId: null, sessionTerminalHopId: null,
    intentId: null, intentRouteId: null, intentJourneyId: null, intentTerminalHopId: null, intentSnapshotSha256: null,
    fulfilledEvidenceId: null, fulfilledEvidenceOrderId: null, fulfilledEvidenceAllocationId: null,
    fulfilledEvidenceJourneyId: null, fulfilledEvidenceRouteId: null, fulfilledEvidenceRouteIntentId: null,
    fulfilledEvidenceTerminalHopId: null, fulfilledEvidenceSnapshotSha256: null,
    hopId: null, hopIndex: null, routeId: null, predecessorHopId: null,
    originalProductId: null, originalMerchantId: null, originalMerchantRole: null, receivingProductId: null,
    receivingMerchantId: null, receivingMerchantRole: null, canonicalProductId: null, manufacturingYear: null, routeStatus: null,
  };
  const sqlSeen: string[] = [];
  const eligibilitySnapshot = JSON.stringify({
    policyVersion: HORIZONTAL_RULE,
    canonicalProductId: "db-canonical",
    executingMerchantId: "db-executor",
    decisions: [],
  });
  const eligibilitySnapshotSha256 = await sha256ForTest(eligibilitySnapshot);
  const db = {
    prepare(sql: string) {
      sqlSeen.push(sql);
      return {
        bind() { return this; },
        async all<T>() {
          if (sql.includes("FROM commission_allocations")) return { results: [{
            horizontal_referral_rule_version: HORIZONTAL_RULE,
            horizontal_referral_eligibility_snapshot: eligibilitySnapshot,
            horizontal_referral_eligibility_snapshot_sha256: eligibilitySnapshotSha256,
          } as T] };
          if (sql.includes("horizontal_referral_eligibility_decisions")) return { results: [] as T[] };
          return { results: [row as T] };
        },
      };
    },
  } as ReferralV3HorizontalMerchantDb;
  const result = await loadReferralV3HorizontalMerchantEvidence(
    db, "db-order", "db-allocation", "db-executor",
  );
  expect(result.evidence.state).toBe("verified_absent");
  expect(result.evidence.authoritativeComplete).toBe(true);
  expect(result.evidence.beneficiaryIds).toEqual([]);
  expect(sqlSeen.join("\n")).toContain("stockout_route_chain_hops");
  expect(sqlSeen.join("\n")).toContain("stockout_route_fulfilled_evidence");
});

test("V3 horizontal merchant database reader fails closed on partial or mismatched journey evidence", async () => {
  const row = {
    orderId: "db-order", orderStatus: "fulfilled", orderMerchantId: "db-executor",
    orderProductId: "db-product", orderCanonicalProductId: "db-canonical",
    allocationId: "db-allocation", routeIntentCount: 1, journeyCount: 0, fulfilledEventCount: 0,
  };
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async all<T>() { return { results: [row as T] }; },
      };
    },
  } as ReferralV3HorizontalMerchantDb;
  const result = await loadReferralV3HorizontalMerchantEvidence(
    db, "db-order", "db-allocation", "db-executor",
  );
  expect(result.evidence.state).toBe("unverified");
  expect(result.evidence.authoritativeComplete).toBe(false);
  expect(result.evidence.beneficiaryIds).toEqual([]);
});

test("V3 horizontal merchant database reader verifies and orders persisted route hops", async () => {
  const hops = [{
    hopIndex: 1, routeId: "db-route", originalProductId: "db-product-a",
    originalMerchantId: "db-origin", receivingProductId: "db-product-b",
    receivingMerchantId: "db-executor", canonicalProductId: "db-canonical",
    manufacturingYear: "2025", routeStatus: "restock_notified" as const,
  }];
  const canonicalSnapshot = buildStockoutRouteJourneySnapshot("db-policy-v1", hops);
  const digest = await sha256ForTest(canonicalSnapshot);
  const eligibilityDecision = {
    policyVersion: HORIZONTAL_RULE,
    merchantId: "db-origin",
    hopIndex: 1,
    routeHopId: "db-hop",
    canonicalProductId: "db-canonical",
    priorFulfilledSales: 3,
    stockAtDecision: 10,
    stockoutEpisodeId: null,
    entitlementCountBefore: 0,
    entitlementSequence: null,
    eligible: true,
    reason: "eligible_in_stock",
  };
  const eligibilitySnapshot = JSON.stringify({
    policyVersion: HORIZONTAL_RULE,
    canonicalProductId: "db-canonical",
    executingMerchantId: "db-executor",
    decisions: [eligibilityDecision],
  });
  const eligibilityDigest = await sha256ForTest(eligibilitySnapshot);
  const allocationRow = {
    horizontal_referral_rule_version: HORIZONTAL_RULE,
    horizontal_referral_eligibility_snapshot: eligibilitySnapshot,
    horizontal_referral_eligibility_snapshot_sha256: eligibilityDigest,
  };
  const eligibilityRow = {
    id: "db-eligibility-decision",
    order_id: "db-order",
    allocation_id: "db-allocation",
    policy_version: HORIZONTAL_RULE,
    idempotency_key: "horizontal-referral-eligibility:db-order:db-origin",
    merchant_id: "db-origin",
    hop_index: 1,
    route_hop_id: "db-hop",
    canonical_product_id: "db-canonical",
    snapshot_json: JSON.stringify(eligibilityDecision),
    prior_fulfilled_sales: 3,
    stock_at_decision: 10,
    stockout_episode_id: null,
    entitlement_count_before: 0,
    entitlement_sequence: null,
    eligible: 1,
    reason: "eligible_in_stock",
  };
  const row = {
    orderId: "db-order", orderStatus: "fulfilled", orderMerchantId: "db-executor",
    orderProductId: "db-product-b", orderCanonicalProductId: "db-canonical",
    allocationId: "db-allocation", routeIntentCount: 1, journeyCount: 1, fulfilledEventCount: 1, fulfilledEventId: "db-fulfilled-event",
    journeyId: "db-journey", resolutionPolicyVersion: "db-policy-v1", pathSnapshotSha256: digest, sessionPathSnapshotJson: canonicalSnapshot,
    sessionOrderId: "db-order", sessionStatus: "fulfilled", sessionStartingRouteId: "db-route",
    sessionTerminalHopId: "db-hop",
    intentId: "db-intent", intentRouteId: "db-route", intentJourneyId: "db-journey", intentTerminalHopId: "db-hop", intentSnapshotSha256: digest,
    fulfilledEvidenceId: "db-fulfilled-evidence", fulfilledEvidenceOrderId: "db-order",
    fulfilledEvidenceAllocationId: "db-allocation", fulfilledEvidenceJourneyId: "db-journey",
    fulfilledEvidenceRouteId: "db-route", fulfilledEvidenceRouteIntentId: "db-intent",
    fulfilledEvidenceTerminalHopId: "db-hop", fulfilledEvidenceSnapshotSha256: digest,
    hopId: "db-hop", hopIndex: 1, routeId: "db-route", predecessorHopId: null,
    originalProductId: "db-product-a", originalMerchantId: "db-origin", originalMerchantRole: "merchant",
    receivingProductId: "db-product-b", receivingMerchantId: "db-executor", receivingMerchantRole: "merchant",
    canonicalProductId: "db-canonical", manufacturingYear: "2025",
    routeStatus: "restock_notified" as const,
  };
  const makeDb = (mainRow = row) => ({
    prepare(sql: string) {
      return {
        bind() { return this; },
        async all<T>() {
          if (sql.includes("FROM commission_allocations")) return { results: [allocationRow as T] };
          if (sql.includes("horizontal_referral_eligibility_decisions")) return { results: [eligibilityRow as T] };
          return { results: [mainRow as T] };
        },
      };
    },
  }) as ReferralV3HorizontalMerchantDb;
  const db = makeDb();
  const result = await loadReferralV3HorizontalMerchantEvidence(
    db, "db-order", "db-allocation", "db-executor",
  );
  expect(result.evidence.state).toBe("verified_present");
  expect(result.recipientIdsInJourneyOrder).toEqual(["db-origin"]);
  expect(result.evidence.beneficiaryIds).not.toContain("db-executor");
  expect(result.evidence.evidenceIds).toContain("db-fulfilled-event");
  expect(result.journeyId).toBe("db-journey");

  const wrongRoleDb = makeDb({ ...row, originalMerchantRole: "customer" });
  const wrongRole = await loadReferralV3HorizontalMerchantEvidence(
    wrongRoleDb, "db-order", "db-allocation", "db-executor",
  );
  expect(wrongRole.evidence.state).toBe("unverified");

  const tamperedSnapshotDb = makeDb({ ...row, sessionPathSnapshotJson: "{}" });
  const tamperedSnapshot = await loadReferralV3HorizontalMerchantEvidence(
    tamperedSnapshotDb, "db-order", "db-allocation", "db-executor",
  );
  expect(tamperedSnapshot.evidence.state).toBe("unverified");

  const mismatchedIntentDb = makeDb({ ...row, intentTerminalHopId: "different-hop" });
  const mismatchedIntent = await loadReferralV3HorizontalMerchantEvidence(
    mismatchedIntentDb, "db-order", "db-allocation", "db-executor",
  );
  expect(mismatchedIntent.evidence.state).toBe("unverified");
});

test("V3 horizontal merchant evidence binds the verified persisted route and excludes the executor", async () => {
  const hops = [{
    hopId: "hop-1",
    journeyId: "journey-1",
    predecessorHopId: null,
    routeId: "route-1",
    hopIndex: 1,
    originalProductId: "product-1",
    originalMerchantId: "merchant-origin",
    receivingProductId: "product-2",
    receivingMerchantId: "merchant-executor",
    canonicalProductId: "canonical-1",
    manufacturingYear: "2024",
    routeStatus: "restock_notified" as const,
  }];
  const snapshot = buildStockoutRouteJourneySnapshot("route-policy-v1", hops.map(({ hopId, ...hop }) => hop));
  const digest = await sha256ForTest(snapshot);
  const eligibilitySnapshotSha256 = "f".repeat(64);
  const eligibilityEvidenceIds = ["eligibility-evidence-1"];
  const eligibleRecipientIds = ["merchant-origin"];
  const combinedDigest = await sha256ForTest(JSON.stringify({
    routeSnapshotSha256: digest,
    eligibilitySnapshotSha256,
    eligibilityEvidenceIds,
    eligibleRecipientIds,
  }));
  const result = await buildReferralV3HorizontalMerchantEvidence({
    state: "verified_present",
    orderId: "route-order",
    allocationId: "route-allocation",
    executingMerchantId: "merchant-executor",
    journeyId: "journey-1",
    resolutionPolicyVersion: "route-policy-v1",
    pathSnapshotSha256: digest,
    queryEvidenceId: "query-1",
    sessionOrderId: "route-order", sessionStatus: "fulfilled",
    sessionStartingRouteId: "route-1", sessionTerminalHopId: "hop-1",
    intentId: "intent-1", intentRouteId: "route-1", intentSnapshotSha256: digest,
    fulfilledEvidenceRouteId: "route-1", fulfilledEvidenceRouteIntentId: "intent-1",
    fulfilledEvidenceTerminalHopId: "hop-1", orderProductId: "product-2",
    orderCanonicalProductId: "canonical-1",
    routeIntentCount: 1,
    journeyCount: 1,
    fulfilledEvidenceId: "fulfilled-evidence-1",
    fulfilledEvidenceOrderId: "route-order",
    fulfilledEvidenceAllocationId: "route-allocation",
    fulfilledEvidenceJourneyId: "journey-1",
    fulfilledEvidenceSnapshotSha256: digest,
    fulfilledEventCount: 1,
    fulfilledEventId: "fulfilled-event-1",
    eligibilitySnapshotSha256,
    eligibilityEvidenceIds,
    eligibleRecipientIds,
    hops,
  });
  expect(result.evidence.state).toBe("verified_present");
  expect(result.recipientIdsInJourneyOrder).toEqual(["merchant-origin"]);
  expect(result.evidence.beneficiaryIds).toEqual(["merchant-origin"]);
  expect(result.recipientIdsInJourneyOrder).not.toContain("merchant-executor");
  expect(result.evidence.snapshotDigest).toBe(combinedDigest);
});

test("V3 horizontal merchant verified absence requires zero route intents and zero journeys", async () => {
  const result = await buildReferralV3HorizontalMerchantEvidence({
    state: "verified_absent",
    orderId: "plain-order",
    allocationId: "plain-allocation",
    executingMerchantId: "plain-merchant",
    routeIntentCount: 0,
    journeyCount: 0,
    queryEvidenceId: "route-absence-query",
  });
  expect(result.evidence.state).toBe("verified_absent");
  expect(result.evidence.snapshotDigest).toMatch(/^[0-9a-f]{64}$/);
  expect(result.recipientIdsInJourneyOrder).toEqual([]);
});

test("V3 horizontal merchant evidence rejects a route snapshot digest mismatch", async () => {
  const hops = [{
    hopId: "hop-x", journeyId: "journey-x", predecessorHopId: null, routeId: "route-x", hopIndex: 1,
    originalProductId: "product-x1", originalMerchantId: "merchant-x1",
    receivingProductId: "product-x2", receivingMerchantId: "merchant-x2",
    canonicalProductId: "canonical-x", manufacturingYear: "2024",
    routeStatus: "restock_notified" as const,
  }];
  await expect(buildReferralV3HorizontalMerchantEvidence({
    state: "verified_present",
    orderId: "order-x", allocationId: "allocation-x", executingMerchantId: "merchant-x2",
    journeyId: "journey-x", resolutionPolicyVersion: "route-policy-v1",
    routeIntentCount: 1, journeyCount: 1,
    sessionOrderId: "order-x", sessionStatus: "fulfilled",
    sessionStartingRouteId: "route-x", sessionTerminalHopId: "hop-x",
    intentId: "intent-x", intentRouteId: "route-x", intentSnapshotSha256: "0".repeat(64),
    fulfilledEvidenceRouteId: "route-x", fulfilledEvidenceRouteIntentId: "intent-x",
    fulfilledEvidenceTerminalHopId: "hop-x", orderProductId: "product-x2", orderCanonicalProductId: "canonical-x",
    pathSnapshotSha256: "0".repeat(64), queryEvidenceId: "query-x",
    fulfilledEvidenceId: "fulfilled-x", fulfilledEvidenceOrderId: "order-x",
    fulfilledEvidenceAllocationId: "allocation-x", fulfilledEvidenceJourneyId: "journey-x",
    fulfilledEvidenceSnapshotSha256: "0".repeat(64), fulfilledEventCount: 1, fulfilledEventId: "fulfilled-event-x", hops,
  })).rejects.toThrow(/digest does not match/);
});


test("V3 settlement planner rejects incomplete, duplicate, or misordered beneficiary chains", () => {
  const base = {
    orderEvidence: allPresentV3Evidence({
      verticalMerchant: ["root", "leaf"], verticalCustomer: ["customer-root"],
      horizontalMerchant: ["horizontal-merchant"],
    }),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolMinor: 100,
    horizontalPoolMinor: 0,
    verticalMerchantRecipients: [{ id: "root", depthFromRoot: 0 }, { id: "leaf", depthFromRoot: 2 }],
    verticalCustomerRecipients: [{ id: "customer-root", depthFromRoot: 0 }],
    horizontalMerchantRecipients: [{ id: "horizontal-merchant" }],
  };
  expect(() => buildReferralV3SettlementPlan(base)).toThrow(/contiguous root-to-leaf depths/);
  expect(() => buildReferralV3SettlementPlan({
    ...base,
    verticalMerchantRecipients: [{ id: "same", depthFromRoot: 0 }, { id: "same", depthFromRoot: 1 }],
  })).toThrow(/unique non-empty identities/);
  expect(() => buildReferralV3SettlementPlan({
    ...base,
    verticalMerchantRecipients: [],
  })).toThrow(/verified presence requires recipients/);
});


test("V3 settlement planner rejects a beneficiary equal to the order principal", () => {
  expect(() => buildReferralV3SettlementPlan({
    orderEvidence: allPresentV3Evidence({
      verticalMerchant: ["v3-merchant"], verticalCustomer: ["v3-customer"],
      horizontalMerchant: ["horizontal-merchant"],
    }),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolMinor: 10,
    horizontalPoolMinor: 0,
    verticalMerchantRecipients: [{ id: "v3-merchant", depthFromRoot: 0 }],
    verticalCustomerRecipients: [{ id: "v3-customer", depthFromRoot: 0 }],
    horizontalMerchantRecipients: [{ id: "horizontal-merchant" }],
  })).toThrow(/order principal/);
});


test("V3 settlement planner rejects recipient lists that differ from evidence-bound beneficiaries", () => {
  expect(() => buildReferralV3SettlementPlan({
    orderEvidence: allPresentV3Evidence(),
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    verticalPoolMinor: 10,
    horizontalPoolMinor: 0,
    verticalMerchantRecipients: [{ id: "forged-beneficiary", depthFromRoot: 0 }],
    verticalCustomerRecipients: [{ id: "vc-root", depthFromRoot: 0 }, { id: "vc-leaf", depthFromRoot: 1 }],
    horizontalMerchantRecipients: [{ id: "hm-first" }, { id: "hm-second" }],
  })).toThrow(/do not match the identities in the verified evidence snapshot/);
});


test("V3 evidence contract requires beneficiaries only for verified-present subpaths", () => {
  const presentWithoutRecipient = {
    ...validV3OrderEvidence(),
    verticalMerchant: {
      ...v3Evidence("verified_present", "v3-merchant", ["v3-merchant-referrer"], "referral_tree_edges.role_bound.merchant.fulfilled_order"),
      beneficiaryIds: [],
    },
  };
  expect(() => validateReferralV3OrderEvidence(presentWithoutRecipient)).toThrow(/verified presence requires beneficiary identities/);

  const absentWithRecipient = {
    ...validV3OrderEvidence(),
    verticalCustomer: {
      ...v3Evidence("verified_absent", "v3-customer", [], "referral_tree_edges.role_bound.customer.fulfilled_order"),
      beneficiaryIds: ["invented-customer-referrer"],
    },
  };
  expect(() => validateReferralV3OrderEvidence(absentWithRecipient)).toThrow(/non-present evidence cannot carry beneficiaries/);
});


test("V3 combined evidence digest is deterministic and binds ordered beneficiary identities", async () => {
  const first = validateReferralV3OrderEvidence(allPresentV3Evidence());
  const firstDigest = await digestReferralV3OrderEvidenceSnapshot(first);
  expect(firstDigest).toMatch(/^[0-9a-f]{64}$/);
  expect(await digestReferralV3OrderEvidenceSnapshot(first)).toBe(firstDigest);

  const changed = allPresentV3Evidence({
    verticalMerchant: ["different-root", "vm-middle", "vm-leaf"],
    verticalCustomer: ["vc-root", "vc-leaf"],
    horizontalMerchant: ["hm-first", "hm-second"],
  });
  const changedDigest = await digestReferralV3OrderEvidenceSnapshot(validateReferralV3OrderEvidence(changed));
  expect(changedDigest).not.toBe(firstDigest);
});


test("V3 horizontal merchant adapter rejects forged verified-absence counts at runtime", async () => {
  await expect(buildReferralV3HorizontalMerchantEvidence({
    state: "verified_absent",
    orderId: "bad-absence-order",
    allocationId: "bad-absence-allocation",
    executingMerchantId: "bad-absence-merchant",
    routeIntentCount: 1,
    journeyCount: 0,
    queryEvidenceId: "bad-absence-query",
  } as never)).rejects.toThrow(/requires zero route intents and zero journeys/);
});


test("V3 fulfillment preflight composes all three paths without producing settlement evidence", async () => {
  const db = createDatabaseAfterChannelMigrations();
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("preflight-merchant-composed", "Preflight Merchant", "preflight-merchant-composed@example.invalid", "hash", "salt", "merchant");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("preflight-customer-composed", "Preflight Customer", "preflight-customer-composed@example.invalid", "hash", "salt", "customer");
    insertChannelProductFixture(db,"channel-product","preflight-merchant-composed","Preflight Product",4_000,20);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_user_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,'EGP',2,(SELECT currency_definition_version_id FROM products WHERE id='channel-product'),?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("preflight-composed-order", "channel-product", "preflight-merchant-composed", "preflight-customer-composed", "Buyer", "01000000000", "Address", 1, 4_000, 4_000, 4_000, "accepted", 1, "commission-policy-v5-ordinary-250bp-shared-payers", "ordinary_sale", "commission-rate-v2-250bp", 250, "commission-payer-v2-shared-125bp", "shared", "commission-split-v2-50-20-20-10", 100, 50, 50, 4_050, 3_950);

    const adapter = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async all<T>() {
                return { results: db.query(sql).all(...(values as (string | number | null)[])) as T[] };
              },
              async first<T>() {
                return (db.query(sql).get(...(values as (string | number | null)[])) as T | null) ?? null;
              },
            };
          },
        };
      },
    } as ReferralV3FulfillmentPreflightDb;
    const result = await loadReferralV3FulfillmentPreflight(adapter, "preflight-composed-order");
    expect(result.status).toBe("resolved");
    if (result.status !== "resolved") throw new Error("expected complete V3 preflight");
    expect(result.verticalMerchant.evidence.state).toBe("verified_absent");
    expect(result.verticalCustomer?.evidence.state).toBe("verified_absent");
    expect(result.horizontalMerchant.evidence.state).toBe("verified_absent");
    expect(result.verticalMerchant.evidence.source).toBe("referral_tree_edges.role_bound.merchant.accepted_preflight");
    expect(result.verticalCustomer?.evidence.source).toBe("referral_tree_edges.role_bound.customer.accepted_preflight");
    expect(result.horizontalMerchant.evidence.source).toBe("stockout_route_order_intents.accepted_order_preflight");
    expect(result.preflightDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(result.snapshotCanonicalMaterial).not.toContain("horizontalCustomer");
    expect(() => validateReferralV3OrderEvidence({
      orderId: "preflight-composed-order",
      merchantId: "preflight-merchant-composed",
      customerId: "preflight-customer-composed",
      verticalMerchant: result.verticalMerchant.evidence,
      verticalCustomer: result.verticalCustomer!.evidence,
      horizontalMerchant: result.horizontalMerchant.evidence,
    })).toThrow(/approved order-bound source/);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("V3 fulfillment preflight fails closed when the accepted order has no customer principal", async () => {
  const db = createDatabaseAfterChannelMigrations();
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("channel-merchant", "Channel Merchant", "channel-merchant@example.invalid", "hash", "salt", "merchant");
     db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
       .run("channel-customer", "Channel Customer", "channel-customer@example.invalid", "hash", "salt", "customer");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,?,'active',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'))")
      .run("channel-product", "channel-merchant", "Channel Product", 4_000, "EGP", 20);
    insertOrder(db, "preflight-guest-order");
    const adapter = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async all<T>() {
                return { results: db.query(sql).all(...(values as (string | number | null)[])) as T[] };
              },
              async first<T>() {
                return (db.query(sql).get(...(values as (string | number | null)[])) as T | null) ?? null;
              },
            };
          },
        };
      },
    } as ReferralV3FulfillmentPreflightDb;
    const result = await loadReferralV3FulfillmentPreflight(adapter, "preflight-guest-order");
    expect(result.status).toBe("unverified");
    if (result.status === "order_unavailable") throw new Error("expected accepted guest order");
    expect(result.customerId).toBeNull();
    expect(result.verticalCustomer).toBeNull();
    expect(result.preflightDigest).toMatch(/^[0-9a-f]{64}$/);
  } finally {
    db.close();
  }
});
