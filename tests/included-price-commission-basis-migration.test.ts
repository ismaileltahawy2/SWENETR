import { Database } from "bun:sqlite";
import { afterAll, expect, test } from "bun:test";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";
import { COMMISSION_RATE_RULE_VERSION, calculateCommissionMinor, calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";

const fixtureDirectory = mkdtempSync(join(tmpdir(), "swenetr-included-price-"));
const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;
const migrationBaselines = new Map<string, string>();
let nextDatabaseId = 0;

function databaseFromMigrationPrefix(key: string, includeMigration: (name: string) => boolean) {
  let baselinePath = migrationBaselines.get(key);
  if (!baselinePath) {
    baselinePath = join(fixtureDirectory, `baseline-${migrationBaselines.size + 1}.sqlite`);
    const baseline = new Database(baselinePath);
    baseline.exec("PRAGMA foreign_keys = ON");
    for (const file of readdirSync(migrationDirectory)
      .filter((name) => /^\d+_.*\.sql$/.test(name) && includeMigration(name))
      .sort()) {
      const migration = readFileSync(join(migrationDirectory, file), "utf8");
      if (migration.replace(/--.*$/gm, "").trim().length > 0) applyTestMigration(baseline, file, migration);
    }
    baseline.close();
    migrationBaselines.set(key, baselinePath);
  }

  const casePath = join(fixtureDirectory, `case-${++nextDatabaseId}.sqlite`);
  copyFileSync(baselinePath, casePath);
  const db = new Database(casePath);
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}

function makeDb() {
  const db = databaseFromMigrationPrefix("full", () => true);
  const approvedEgpDefinitionId = seedApprovedEgpCurrencyFixture(db);
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("seller-a", "Seller A", "seller-a@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-a", "Customer A", "customer-a@example.invalid", "hash", "salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,currency,currency_minor_unit_precision,currency_definition_version_id) VALUES (?,?,?,?,?,'EGP',2,?)")
    .run("product-a", "seller-a", "Product A", 50_000, 3, approvedEgpDefinitionId);
  return db;
}

function makeDbBeforeIncludedPriceMigration() {
  const db = databaseFromMigrationPrefix(
    "before-included-price",
    (name) => name.localeCompare("0028_included_price_commission_basis.sql") < 0,
  );
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("seller-old", "Seller Old", "seller-old@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-old", "Customer Old", "customer-old@example.invalid", "hash", "salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("product-old", "seller-old", "Old Product", 50_000, 2);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("historical-order", "product-old", "seller-old", "Customer Old", "0000000000", "Historical address", 1, 50_500, 50_500, "accepted");
  db.exec(readFileSync(join(migrationDirectory, "0028_included_price_commission_basis.sql"), "utf8"));
  return db;
}

// Prebuild both migration prefixes during module setup, outside individual
// test deadlines. Tests still receive isolated database copies.
{
  const fullBaseline = databaseFromMigrationPrefix("full", () => true);
  fullBaseline.close();
  const historicalBaseline = databaseFromMigrationPrefix(
    "before-included-price",
    (name) => name.localeCompare("0028_included_price_commission_basis.sql") < 0,
  );
  historicalBaseline.close();
}

afterAll(() => rmSync(fixtureDirectory, { recursive: true, force: true }));

function insertAcceptedOrder(db: Database, id: string, explicitBasis?: number, quantity = 1) {
  const payableTotal = 50_500 * quantity;
  const commissionMinor = calculateCommissionMinor(payableTotal);
  const basis = explicitBasis ?? payableTotal;
  const productCurrency = db.query(
    "SELECT currency_minor_unit_precision,currency_definition_version_id FROM products WHERE id='product-a'",
  ).get() as { currency_minor_unit_precision:number|null; currency_definition_version_id:string|null } | null;
  const policyColumns = new Set((db.query("PRAGMA table_info(orders)").all() as Array<{name:string}>).map(row=>row.name));
  const columns = [
    "id","product_id","merchant_id","customer_name","customer_phone","delivery_address",
    "quantity","unit_price_minor","total_minor","commission_basis_minor","currency","status",
    "commission_snapshot_required","commission_policy_version","commission_transaction_kind",
    "commission_rate_rule_version","commission_rate_basis_points","commission_payer_rule_version",
    "commission_payer","commission_split_rule_version","commission_total_minor",
    "buyer_commission_minor","seller_commission_minor","buyer_payable_total_minor","seller_net_minor",
  ];
  const values:unknown[]=[
    id,"product-a","seller-a","Customer A","0000000000","Test address",quantity,50_500,
    payableTotal,basis,"EGP","accepted",1,"commission-policy-v4-ordinary-250bp-buyer-pays",
    "ordinary_sale","commission-rate-v2-250bp",250,"commission-payer-v1-buyer-full-fee",
    "buyer","commission-split-v2-50-20-20-10",commissionMinor,commissionMinor,0,
    payableTotal+commissionMinor,payableTotal,
  ];
  if(policyColumns.has("currency_minor_unit_precision")&&policyColumns.has("currency_definition_version_id")){
    columns.push("currency_minor_unit_precision","currency_definition_version_id");
    values.push(productCurrency?.currency_minor_unit_precision??null,productCurrency?.currency_definition_version_id??null);
  }
  if(policyColumns.has("commission_destination_policy_version")){
    columns.push("commission_destination_policy_version");
    values.push("commission-destination-v2-project50-association10-horizontal20-vertical20");
  }
  db.query(`INSERT INTO orders (${columns.join(",")}) VALUES (${columns.map(()=>"?").join(",")})`).run(...values);
}

function insertAllocation(db: Database, orderId: string, grossMinor: number) {
  const commissionMinor = calculateCommissionMinor(grossMinor);
  const parts = calculateFixedCommissionComponents(commissionMinor);
  const available=new Set((db.query("PRAGMA table_info(commission_allocations)").all() as Array<{name:string}>).map(row=>row.name));
  const columns=[
    "id","order_id","idempotency_key","currency","gross_minor","commission_minor",
    "commission_rate_rule_version","project_share_minor","referral_share_minor",
    "association_pool_minor","referral_tree_share_minor","transaction_referral_share_minor",
    "rule_version","referral_channel_rule_version","status",
  ];
  const values:unknown[]=[
    "allocation-"+orderId,orderId,"key-"+orderId,"EGP",grossMinor,commissionMinor,
    COMMISSION_RATE_RULE_VERSION,parts.projectShareMinor,
    parts.referralTreeShareMinor+parts.transactionReferralShareMinor,
    parts.associationPoolMinor,parts.referralTreeShareMinor,
    parts.transactionReferralShareMinor,parts.ruleVersion,
    "referral-channel-v2-full-share-to-sole-verified-path","pending",
  ];
  if(available.has("commission_destination_policy_version")){
    columns.push("commission_destination_policy_version");
    const order=db.query("SELECT commission_destination_policy_version FROM orders WHERE id=?").get(orderId) as {commission_destination_policy_version:string|null}|null;
    values.push(order?.commission_destination_policy_version??null);
  }
  db.query(`INSERT INTO commission_allocations (${columns.join(",")}) VALUES (${columns.map(()=>"?").join(",")})`).run(...values);
}

// Historical source-row fixture: preserve the original 1% amount and 50/40/10 split.
function insertLegacyAllocation(db: Database, orderId: string, grossMinor: number) {
  const commissionMinor = Number((BigInt(grossMinor) + 50n) / 100n);
  const weights = [50n, 40n, 10n];
  const parts = weights.map((weight, index) => ({
    index,
    amount: Number((BigInt(commissionMinor) * weight) / 100n),
    remainder: (BigInt(commissionMinor) * weight) % 100n,
  }));
  let left = commissionMinor - parts.reduce((sum, part) => sum + part.amount, 0);
  const priority = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1
  );
  for (let i = 0; left > 0; i += 1, left -= 1) priority[i].amount += 1;
  const shares = [...parts].sort((a, b) => a.index - b.index).map((part) => part.amount);
  const columns=["id","order_id","idempotency_key","currency","gross_minor","commission_minor","project_share_minor","referral_share_minor","association_pool_minor","status"];
  const values:unknown[]=["allocation-"+orderId,orderId,"key-"+orderId,"EGP",grossMinor,commissionMinor,shares[0],shares[1],shares[2],"pending"];
  const available=new Set((db.query("PRAGMA table_info(commission_allocations)").all() as Array<{name:string}>).map(row=>row.name));
  if(available.has("commission_destination_policy_version")){
    columns.push("commission_destination_policy_version");
    const order=db.query("SELECT commission_destination_policy_version FROM orders WHERE id=?").get(orderId) as {commission_destination_policy_version:string|null}|null;
    values.push(order?.commission_destination_policy_version??null);
  }
  db.query(`INSERT INTO commission_allocations (${columns.join(",")}) VALUES (${columns.map(()=>"?").join(",")})`).run(...values);
}

function currentAllocation(grossMinor: number) {
  return { grossMinor, ...calculateFixedCommissionComponents(calculateCommissionMinor(grossMinor)) };
}

test("legacy order inserts preserve their previous payable-total commission basis", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "legacy-order");
    expect(db.query("SELECT total_minor,commission_basis_minor FROM orders WHERE id=?").get("legacy-order"))
      .toEqual({ total_minor: 50_500, commission_basis_minor: 50_500 });
  } finally {
    db.close();
  }
});

test("merchant-listed order accepts commission only on the exact listed sale total", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "listed-order", 50_500);
    expect(() => insertAllocation(db, "listed-order", 50_000)).toThrow();
    insertAllocation(db, "listed-order", 50_500);
    const expected = currentAllocation(50_500);
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get("listed-order"))
      .toEqual({
        gross_minor: 50_500,
        commission_minor: expected.commissionMinor,
        project_share_minor: expected.projectShareMinor,
        referral_share_minor: expected.referralTreeShareMinor + expected.transactionReferralShareMinor,
        association_pool_minor: expected.associationPoolMinor,
      });
  } finally {
    db.close();
  }
});

test("allocated order's commission basis cannot be rewritten", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "immutable-order", 50_500);
    insertAllocation(db, "immutable-order", 50_500);
    expect(() => db.query("UPDATE orders SET commission_basis_minor=50500 WHERE id='immutable-order'").run()).not.toThrow();
    expect(() => db.query("UPDATE orders SET commission_basis_minor=50499 WHERE id='immutable-order'").run()).toThrow();
  } finally {
    db.close();
  }
});


test("migration backfills a populated pre-migration database without changing historical order totals", () => {
  const db = makeDbBeforeIncludedPriceMigration();
  try {
    expect(db.query("SELECT total_minor,unit_price_minor,commission_basis_minor FROM orders WHERE id=?").get("historical-order"))
      .toEqual({ total_minor: 50_500, unit_price_minor: 50_500, commission_basis_minor: 50_500 });
    insertLegacyAllocation(db, "historical-order", 50_500);
    expect(db.query("SELECT gross_minor FROM commission_allocations WHERE order_id=?").get("historical-order"))
      .toEqual({ gross_minor: 50_500 });
  } finally {
    db.close();
  }
});


test("merchant-listed quantity-three order preserves listed total as commission basis", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "listed-order-qty-three", 151_500, 3);
    expect(db.query("SELECT quantity,unit_price_minor,total_minor,commission_basis_minor FROM orders WHERE id=?").get("listed-order-qty-three"))
      .toEqual({ quantity: 3, unit_price_minor: 50_500, total_minor: 151_500, commission_basis_minor: 151_500 });

    insertAllocation(db, "listed-order-qty-three", 151_500);
    const expected = currentAllocation(151_500);
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get("listed-order-qty-three"))
      .toEqual({
        gross_minor: 151_500,
        commission_minor: expected.commissionMinor,
        project_share_minor: expected.projectShareMinor,
        referral_share_minor: expected.referralTreeShareMinor + expected.transactionReferralShareMinor,
        association_pool_minor: expected.associationPoolMinor,
      });
  } finally {
    db.close();
  }
});


test("current merchant-listed order SQL records the listed total and allocates commission separately and atomically", () => {
  const db = makeDb();
  try {
    const orderId = "worker-contract-order";
    const orderPrice = calculateMerchantListedOrderPrice(50_000, 3);
    const allocation = currentAllocation(orderPrice.commissionBasisMinor);

    const completeSale = db.transaction(() => {
      db.query(`INSERT INTO orders (
        id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
        quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
        currency_minor_unit_precision,currency_definition_version_id,status,
        commission_snapshot_required,commission_policy_version,commission_transaction_kind,
        commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
        commission_payer,commission_split_rule_version,commission_total_minor,
        buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,2,
        (SELECT currency_definition_version_id FROM products WHERE id='product-a'),'accepted',1,
        'commission-policy-v4-ordinary-250bp-buyer-pays','ordinary_sale',
        'commission-rate-v2-250bp',250,'commission-payer-v1-buyer-full-fee',
        'buyer','commission-split-v2-50-20-20-10',?,?,0,?,?)`)
        .run(orderId, "product-a", "seller-a", "Customer A", "0000000000", "Test address", 3, orderPrice.payableUnitMinor, orderPrice.payableTotalMinor, orderPrice.commissionBasisMinor, "EGP", allocation.commissionMinor, allocation.commissionMinor, orderPrice.payableTotalMinor + allocation.commissionMinor, orderPrice.payableTotalMinor);

      const inserted = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_user_id,referral_channel_rule_version,status) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("worker-contract-allocation", orderId, "commission:" + orderId, "EGP", orderPrice.commissionBasisMinor, allocation.commissionMinor, COMMISSION_RATE_RULE_VERSION, allocation.projectShareMinor, allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor, allocation.associationPoolMinor, allocation.referralTreeShareMinor, allocation.transactionReferralShareMinor, allocation.ruleVersion, "referral-channel-v2-full-share-to-sole-verified-path", orderId, "seller-a", orderPrice.commissionBasisMinor, orderId);
      expect(inserted.changes).toBe(1);

      const fulfilled = db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run(orderId, "seller-a", "worker-contract-allocation");
      expect(fulfilled.changes).toBe(1);

      return { orderPrice, allocation };
    });

    const result = completeSale();
    expect(result.orderPrice).toEqual({
      baseUnitMinor: 50_000,
      payableUnitMinor: 50_000,
      merchantUnitGrossMinor: 50_000,
      merchantGrossTotalMinor: 150_000,
      quantity: 3,
      commissionBasisMinor: 150_000,
      payableTotalMinor: 150_000,
    });
    expect(result.allocation).toMatchObject({
      grossMinor: 150_000,
      commissionMinor: 3_750,
      projectShareMinor: 1_875,
      referralTreeShareMinor: 750,
      transactionReferralShareMinor: 750,
      associationPoolMinor: 375,
    });
    expect(db.query("SELECT status,unit_price_minor,total_minor,commission_basis_minor FROM orders WHERE id=?").get(orderId))
      .toEqual({ status: "fulfilled", unit_price_minor: 50_000, total_minor: 150_000, commission_basis_minor: 150_000 });
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get(orderId))
      .toEqual({ gross_minor: 150_000, commission_minor: 3_750, project_share_minor: 1_875, referral_share_minor: 1_500, association_pool_minor: 375 });
  } finally {
    db.close();
  }
});



test("current merchant-listed order SQL preserves the listed total and allocates commission separately", () => {
  const db = makeDb();
  try {
    const orderId = "merchant-listed-order";
    const orderPrice = calculateMerchantListedOrderPrice(50_000, 3);
    const allocation = currentAllocation(orderPrice.commissionBasisMinor);

    db.query(`INSERT INTO orders (
        id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
        quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
        currency_minor_unit_precision,currency_definition_version_id,status,
        commission_snapshot_required,commission_policy_version,commission_transaction_kind,
        commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
        commission_payer,commission_split_rule_version,commission_total_minor,
        buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,2,
        (SELECT currency_definition_version_id FROM products WHERE id='product-a'),'accepted',1,
        'commission-policy-v4-ordinary-250bp-buyer-pays','ordinary_sale',
        'commission-rate-v2-250bp',250,'commission-payer-v1-buyer-full-fee',
        'buyer','commission-split-v2-50-20-20-10',?,?,0,?,?)`)
      .run(orderId, "product-a", "seller-a", "Customer A", "0000000000", "Test address", orderPrice.quantity, orderPrice.payableUnitMinor, orderPrice.payableTotalMinor, orderPrice.commissionBasisMinor, "EGP", allocation.commissionMinor, allocation.commissionMinor, orderPrice.payableTotalMinor + allocation.commissionMinor, orderPrice.payableTotalMinor);

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,referral_channel_rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')")
      .run("allocation-" + orderId, orderId, "key-" + orderId, "EGP", orderPrice.commissionBasisMinor, allocation.commissionMinor, COMMISSION_RATE_RULE_VERSION, allocation.projectShareMinor, allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor, allocation.associationPoolMinor, allocation.referralTreeShareMinor, allocation.transactionReferralShareMinor, allocation.ruleVersion, "referral-channel-v2-full-share-to-sole-verified-path");

    expect(db.query("SELECT unit_price_minor,total_minor,commission_basis_minor FROM orders WHERE id=?").get(orderId))
      .toEqual({ unit_price_minor: 50_000, total_minor: 150_000, commission_basis_minor: 150_000 });
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get(orderId))
      .toEqual({ gross_minor: 150_000, commission_minor: 3_750, project_share_minor: 1_875, referral_share_minor: 1_500, association_pool_minor: 375 });
  } finally {
    db.close();
  }
});

test("expanded allocated-order attribution trigger replaces the legacy narrow trigger", () => {
  const db = makeDb();
  try {
    const trigger = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_allocated_order_attribution_immutable'",
    ).get() as { sql: string } | null;

    expect(trigger?.sql).toBeTruthy();
    for (const field of [
      "product_id",
      "merchant_id",
      "quantity",
      "unit_price_minor",
      "total_minor",
      "currency",
      "canonical_product_id",
      "referral_code",
    ]) {
      expect(trigger?.sql).toContain(field);
    }
  } finally {
    db.close();
  }
});

test("allocated order payable total and currency remain immutable", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "immutable-total-currency-order", 50_500);
    insertAllocation(db, "immutable-total-currency-order", 50_500);

    expect(() => db.query(
      "UPDATE orders SET total_minor=50501, commission_basis_minor=50501 WHERE id='immutable-total-currency-order'",
    ).run()).toThrow();
    expect(() => db.query(
      "UPDATE orders SET currency='USD' WHERE id='immutable-total-currency-order'",
    ).run()).toThrow();

    expect(db.query(
      "SELECT total_minor,currency,commission_basis_minor FROM orders WHERE id='immutable-total-currency-order'",
    ).get()).toEqual({
      total_minor: 50_500,
      currency: "EGP",
      commission_basis_minor: 50_500,
    });
  } finally {
    db.close();
  }
});

test("allocated order referral attribution cannot be rewritten", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "immutable-referral-order", 50_500);
    insertAllocation(db, "immutable-referral-order", 50_500);

    expect(() => db.query(
      "UPDATE orders SET referral_code='replacement-referral' WHERE id='immutable-referral-order'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT referral_code FROM orders WHERE id='immutable-referral-order'",
    ).get()).toEqual({ referral_code: null });
  } finally {
    db.close();
  }
});

