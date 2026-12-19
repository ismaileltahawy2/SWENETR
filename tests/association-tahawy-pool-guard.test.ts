import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { snapshotCommissionPayerTahawyOrderLine } from "../src/lib/commerce/commission-payer-tahawy";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrationNames = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();
let db: Database;

const TEST_TREE_RULE = "registration-tree-v1-child-double-parent";
const TEST_REFERRAL_DISTRIBUTION_POLICY = "referral-distribution-v2-dual-vertical-independent-channels";
const TEST_COMMISSION_DESTINATION_POLICY = "commission-destination-v2-project50-association10-horizontal20-vertical20";

function insertUser(id: string, role: "customer" | "merchant" | "supplier") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.test`, "hash", "salt", role);
}

function currentEgpCurrencySnapshot() {
  const row = db.query(`
    SELECT d.id,d.minor_unit_precision
    FROM currency_definition_registry_current c
    JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved'
  `).get() as { id: string; minor_unit_precision: number } | null;
  if (!row) throw new Error("Association test requires the current approved EGP currency definition");
  return row;
}

function insertEgpProduct(id: string, ownerId: string, title: string, priceMinor: number, stock: number, canonicalProductId: string) {
  const currency = currentEgpCurrencySnapshot();
  db.query(`
    INSERT INTO products (
      id,owner_id,title,price_minor,currency,stock,canonical_product_id,
      currency_minor_unit_precision,currency_definition_version_id
    ) VALUES (?,?,?,?,'EGP',?,?,?,?)
  `).run(id, ownerId, title, priceMinor, stock, canonicalProductId, currency.minor_unit_precision, currency.id);
}

function seedFulfilledOrderAndAllocation(fulfillOrder = true, associationShareTahawy = "2500000000", associationSales = 3, orderCanonicalProductId: string | null = "canonical-product", customerUserId = "customer") {
  const egpCurrency = currentEgpCurrencySnapshot();
  const associationShare = BigInt(associationShareTahawy);
  if (associationShare <= 0n || associationShare % 10_000_000n !== 0n) {
    throw new Error("Association fixture share must map exactly to a 10% slice of a 250bp commission.");
  }
  const grossMinorBig = associationShare / 250_000n;
  const commissionMinorBig = grossMinorBig / 40n;
  if (grossMinorBig > BigInt(Number.MAX_SAFE_INTEGER) || commissionMinorBig % 10n !== 0n) {
    throw new Error("Association fixture gross and commission must remain exact safe minor-unit integers.");
  }
  const grossMinor = Number(grossMinorBig);
  const commissionMinor = Number(commissionMinorBig);
  const projectShareMinor = Number(commissionMinorBig / 2n);
  const referralShareMinor = Number(commissionMinorBig * 40n / 100n);
  const associationPoolMinor = Number(commissionMinorBig / 10n);
  const referralTreeShareMinor = Number(commissionMinorBig / 5n);
  const transactionReferralShareMinor = Number(commissionMinorBig / 5n);
  const commissionTahawy = (associationShare * 10n).toString();
  const projectShareTahawy = (associationShare * 5n).toString();
  const referralTreeShareTahawy = (associationShare * 2n).toString();
  const transactionReferralShareTahawy = (associationShare * 2n).toString();

  insertUser("customer", "customer");
  insertUser("seller", "merchant");
  insertUser("association-merchant", "merchant");

  db.query(`
    INSERT INTO canonical_product_identities (
      id, brand, model, condition, canonical_key, verification_status, verified_at
    ) VALUES ('canonical-product', 'Test', 'Model', 'new', 'test-model-new', 'verified', '2026-10-26T00:00:00Z')
  `).run();

  insertEgpProduct("sold-product", "seller", "Test Product", grossMinor, 10, "canonical-product");
  insertEgpProduct("association-product", "association-merchant", "Same Test Product", 10000, 10, "canonical-product");

  const payerSnapshot = snapshotCommissionPayerTahawyOrderLine({
    lineId: "association-order-key",
    merchantId: "seller",
    unitPriceMinor: grossMinor,
    quantity: 1,
    currency: "EGP",
    currencyMinorUnitPrecision: egpCurrency.minor_unit_precision,
    currencyDefinitionVersionId: egpCurrency.id,
  });
  const payerSnapshotJson = JSON.stringify(payerSnapshot);
  const payerSnapshotSha256 = createHash("sha256").update(payerSnapshotJson).digest("hex");

  const orderColumns = [
    "id", "idempotency_key", "product_id", "merchant_id", "customer_user_id", "customer_name", "customer_phone",
    "delivery_address", "quantity", "unit_price_minor", "total_minor", "commission_basis_minor",
    "currency", "currency_minor_unit_precision", "currency_definition_version_id", "status",
    "canonical_product_id", "commission_snapshot_required", "commission_policy_version",
    "commission_transaction_kind", "commission_rate_rule_version", "commission_rate_basis_points",
    "commission_payer_rule_version", "commission_payer", "commission_split_rule_version",
    "commission_total_minor", "buyer_commission_minor", "seller_commission_minor",
    "buyer_payable_total_minor", "seller_net_minor", "referral_tree_rule_version",
    "referral_distribution_policy_version", "commission_destination_policy_version",
    "commission_payer_tahawy_rule_version", "commission_total_tahawy", "buyer_commission_tahawy",
    "seller_commission_tahawy", "budget_surplus_remainder_tahawy",
    "commission_payer_tahawy_snapshot_json", "commission_payer_tahawy_snapshot_sha256",
  ];
  const buyerCommissionMinor = commissionMinor / 2;
  const sellerCommissionMinor = commissionMinor - buyerCommissionMinor;
  const orderValues = [
    "association-order", "association-order-key", "sold-product", "seller", customerUserId, "Test Customer",
    "0000000000", "Test Address", 1, grossMinor, grossMinor, grossMinor, "EGP",
    egpCurrency.minor_unit_precision, egpCurrency.id, "accepted", orderCanonicalProductId, 1,
    "commission-policy-v5-ordinary-250bp-shared-payers", "ordinary_sale",
    "commission-rate-v2-250bp", 250, "commission-payer-v2-shared-125bp", "shared",
    "commission-split-v2-50-20-20-10", commissionMinor, buyerCommissionMinor,
    sellerCommissionMinor, grossMinor + buyerCommissionMinor, grossMinor - sellerCommissionMinor,
    TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY,
    payerSnapshot.payerRuleVersion, payerSnapshot.commissionTahawy, payerSnapshot.buyerCommissionTahawy,
    payerSnapshot.sellerCommissionTahawy, payerSnapshot.budgetSurplusRemainderTahawy,
    payerSnapshotJson, payerSnapshotSha256,
  ];
  db.query(`INSERT INTO orders (${orderColumns.join(",")}) VALUES (${orderColumns.map(() => "?").join(",")})`).run(...orderValues);

  db.query(`
    INSERT INTO commission_allocations (
      id, order_id, idempotency_key, currency, gross_minor, commission_minor,
      commission_rate_rule_version, project_share_minor, referral_share_minor, association_pool_minor,
      referral_tree_share_minor, transaction_referral_share_minor,
      commission_tahawy, project_share_tahawy, referral_tree_share_tahawy,
      transaction_referral_share_tahawy, association_share_tahawy,
      tahawy_rule_version, rule_version, referral_channel_rule_version,
      referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
    ) VALUES (
      'association-allocation', 'association-order', 'association-allocation-key',
      'EGP', ?, ?, 'commission-rate-v2-250bp', ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      'tahawy-v1', 'commission-split-v2-50-20-20-10',
      'referral-channel-v2-full-share-to-sole-verified-path',?,?,?
    )
  `).run(
    grossMinor, commissionMinor, projectShareMinor, referralShareMinor, associationPoolMinor,
    referralTreeShareMinor, transactionReferralShareMinor, commissionTahawy, projectShareTahawy,
    referralTreeShareTahawy, transactionReferralShareTahawy, associationShareTahawy,
    TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY,
  );

  if (fulfillOrder) db.query("UPDATE orders SET status = 'fulfilled' WHERE id = 'association-order'").run();

  // The Association recipient must independently have three completed sales of
  // this exact canonical product. Seed real fulfilled order rows for that guard.
  if (fulfillOrder) {
    for (let index = 1; index <= associationSales; index += 1) {
      const saleOrderId = `association-merchant-sale-${index}`;
      db.query(`
        INSERT INTO orders (
          id, product_id, merchant_id, customer_user_id, customer_name, customer_phone,
          delivery_address, quantity, unit_price_minor, total_minor, commission_basis_minor, currency,
          currency_minor_unit_precision, currency_definition_version_id,
          status, canonical_product_id, commission_snapshot_required,commission_policy_version,
          commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,
          commission_payer_rule_version,commission_payer,commission_split_rule_version,
          commission_total_minor,buyer_commission_minor,seller_commission_minor,
          buyer_payable_total_minor,seller_net_minor,
          referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
        ) VALUES (?, 'association-product', 'association-merchant', 'customer', ?, '0000000000',
          'Test Address', 1, 10000, 10000, 10000, 'EGP', ?, ?, 'accepted', 'canonical-product',1,
          'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
          'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
          'commission-split-v2-50-20-20-10',250,125,125,10125,9875,?,?,?)
      `).run(saleOrderId, `Customer ${index}`, egpCurrency.minor_unit_precision, egpCurrency.id, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);
      db.query(`
        INSERT INTO commission_allocations (
          id, order_id, idempotency_key, currency, gross_minor, commission_minor,
          commission_rate_rule_version,project_share_minor,referral_share_minor,
          association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
          rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
        ) VALUES (?, ?, ?, 'EGP', 10000, 250,'commission-rate-v2-250bp',
          125,100,25,50,50,'commission-split-v2-50-20-20-10',
          'referral-channel-v2-full-share-to-sole-verified-path',?,?,?)
      `).run(`allocation-${saleOrderId}`, saleOrderId, `commission:${saleOrderId}`, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);
      db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ?").run(saleOrderId);
    }
  }
}
function seedCompletedSalesForMerchant(merchantId: string, productId: string, prefix: string) {
  const egpCurrency = currentEgpCurrencySnapshot();
  for (let index = 1; index <= 3; index += 1) {
    const orderId = `${prefix}-sale-${index}`;
    db.query(`
      INSERT INTO orders (
        id, product_id, merchant_id, customer_user_id, customer_name, customer_phone,
        delivery_address, quantity, unit_price_minor, total_minor, commission_basis_minor, currency,
      currency_minor_unit_precision, currency_definition_version_id,
        status, canonical_product_id, commission_snapshot_required,commission_policy_version,
        commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,
        commission_payer_rule_version,commission_payer,commission_split_rule_version,
        commission_total_minor,buyer_commission_minor,seller_commission_minor,
        buyer_payable_total_minor,seller_net_minor,
      referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
      ) VALUES (?, ?, ?, 'customer', ?, '0000000000', 'Test Address', 1, 10000, 10000, 10000,
        'EGP', ?, ?, 'accepted', 'canonical-product',1,
        'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
        'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
        'commission-split-v2-50-20-20-10',250,125,125,10125,9875,?,?,?)
    `).run(orderId, productId, merchantId, `Customer ${index}`, egpCurrency.minor_unit_precision, egpCurrency.id, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);
    db.query(`
      INSERT INTO commission_allocations (
        id, order_id, idempotency_key, currency, gross_minor, commission_minor,
        commission_rate_rule_version,project_share_minor,referral_share_minor,
        association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
        rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
      ) VALUES (?, ?, ?, 'EGP', 10000, 250,'commission-rate-v2-250bp',
        125,100,25,50,50,'commission-split-v2-50-20-20-10',
        'referral-channel-v2-full-share-to-sole-verified-path',?,?,?)
    `).run(`allocation-${orderId}`, orderId, `commission:${orderId}`, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);
    db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ?").run(orderId);
  }
}

function insertAssociationReward(
  amountTahawy: string,
  id = "association-reward",
  status = "held",
  merchantId = "association-merchant",
  productId = "association-product",
) {
  db.query(`
    INSERT INTO association_reward_tahawy (
      id, allocation_id, order_id, merchant_id, matched_product_id,
      amount_tahawy, currency, rule_version, eligibility_snapshot, status
    ) VALUES (
      ?, 'association-allocation', 'association-order', ?, ?,
      ?, 'EGP', 'commission-split-v2-50-20-20-10',
      'verified-product-and-membership', ?
    )
  `).run(id, merchantId, productId, amountTahawy, status);
}

function resetDatabase(associationShareTahawy = "2500000000", fulfillOrder = true, associationSales = 3, orderCanonicalProductId: string | null = "canonical-product", customerUserId = "customer") {
  db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of migrationNames) {
    const sql = readFileSync(join(migrationDirectory, name), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, name, sql);
  }
  seedApprovedEgpCurrencyFixture(db);
  seedFulfilledOrderAndAllocation(fulfillOrder, associationShareTahawy, associationSales, orderCanonicalProductId, customerUserId);
}

beforeEach(() => {
  resetDatabase();
});

afterEach(() => db.close());

describe("TAHAWY Association pool context guard", () => {
  test("rejects non-canonical TAHAWY amount strings", () => {
    for (const amount of ["0", "01000", "000", "0001000", "-1", "+1", "1.5", " 1", "1 ", "", "١"]) {
      expect(() => insertAssociationReward(amount, "noncanonical-" + amount.length + "-" + amount.charCodeAt(0))).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
        .toEqual({ count: 0 });
    }
  });
  test("rejects both Association reward ledgers for seller and buyer transaction principals at the database boundary", () => {
    db.close();
    // The persisted customer account is the buyer principal. Keep it distinct
    // from the merchant account so the order fixture satisfies the authenticated
    // customer invariant, then assert the DB guard rejects a reward addressed to
    // that exact buyer identity.
    resetDatabase("2500000000", true, 3, "canonical-product", "customer");

    expect(() => insertAssociationReward("100", "seller-principal-tahawy", "held", "seller", "sold-product"))
      .toThrow();
    expect(() => insertAssociationReward("100", "buyer-principal-tahawy", "held", "customer", "association-product"))
      .toThrow(/transaction principal/);

    const insertMinor = (id: string, merchantId: string, productId: string) => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (?, 'association-allocation', 'association-order', ?, ?, 1, 'EGP', 'held', 'test-snapshot')
    `).run(id, merchantId, productId);

    expect(() => insertMinor("seller-principal-minor", "seller", "sold-product"))
      .toThrow();
    expect(() => insertMinor("buyer-principal-minor", "customer", "association-product"))
      .toThrow(/transaction principal/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get()).toEqual({ count: 0 });
  });

  test("rejects identity-changing updates that redirect either Association ledger to a transaction principal", () => {
    db.close();
    resetDatabase("2500000000", true, 3, "canonical-product", "customer");

    insertAssociationReward(
      "100",
      "update-principal-tahawy",
      "held",
      "association-merchant",
      "association-product",
    );
    db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'update-principal-minor', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run();

    for (const principalId of ["seller", "customer"]) {
      expect(() => db.query(
        "UPDATE association_reward_tahawy SET merchant_id = ? WHERE id = 'update-principal-tahawy'",
      ).run(principalId)).toThrow(/transaction principal/);
      expect(() => db.query(
        "UPDATE association_pool_rewards SET merchant_id = ? WHERE id = 'update-principal-minor'",
      ).run(principalId)).toThrow(/transaction principal/);
    }

    expect(db.query(
      "SELECT merchant_id FROM association_reward_tahawy WHERE id = 'update-principal-tahawy'",
    ).get()).toEqual({ merchant_id: "association-merchant" });
    expect(db.query(
      "SELECT merchant_id FROM association_pool_rewards WHERE id = 'update-principal-minor'",
    ).get()).toEqual({ merchant_id: "association-merchant" });
  });

  test("rejects both Association ledgers before the recipient has three exact-product fulfilled sales", () => {
    db.close();
    resetDatabase("2500000000", true, 2);

    expect(() => insertAssociationReward("100", "below-threshold-tahawy-reward")).toThrow();
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'below-threshold-minor-reward', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
  });

  test("rejects minor-unit and TAHAWY Association rewards when the matched listing is out of stock", () => {
    db.query("UPDATE products SET stock=0 WHERE id='association-product'").run();

    expect(() => insertAssociationReward("100", "stockout-tahawy-reward")).toThrow();
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'stockout-minor-reward', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
  });

  test("rejects both Association reward ledgers when merchant membership is suspended", () => {
    db.query("UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id='association-merchant'").run();

    expect(() => insertAssociationReward("100", "suspended-membership-tahawy")).toThrow();
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'suspended-membership-minor', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
  });

  test("rejects both Association reward ledgers when verified identity has no timestamp", () => {
    // Simulate a legacy/corrupt row that predates the current status/timestamp
    // invariant. Keep the production trigger intact outside this isolated fixture.
    db.exec("DROP TRIGGER trg_canonical_product_identity_review_timestamp_guard");
    db.query("UPDATE canonical_product_identities SET verified_at=NULL WHERE id='canonical-product'").run();

    expect(() => insertAssociationReward("100", "missing-identity-timestamp-tahawy"))
      .toThrow(/complete timestamped canonical eligibility/);
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'missing-identity-timestamp-minor', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow(/complete timestamped canonical eligibility/);
  });

  test("records immutable TAHAWY review evidence when canonical identity is unverified", () => {
    db.query("UPDATE canonical_product_identities SET verification_status='unverified', verified_at=NULL WHERE id='canonical-product'").run();

    db.query(`
      INSERT INTO association_tahawy_review_holds (
        id, allocation_id, order_id, canonical_product_id, amount_tahawy,
        currency, rule_version, identity_verification_status, identity_verified_at,
        reason, status, idempotency_key
      ) VALUES (
        'association-review-hold', 'association-allocation', 'association-order',
        'canonical-product', '2500000000', 'EGP', 'commission-split-v2-50-20-20-10',
        'unverified', NULL, 'canonical_identity_needs_review', 'held',
        'association-tahawy-review-hold:association-allocation'
      )
    `).run();

    expect(db.query("SELECT amount_tahawy,identity_verification_status,reason,status FROM association_tahawy_review_holds WHERE id='association-review-hold'").get())
      .toEqual({
        amount_tahawy: "2500000000",
        identity_verification_status: "unverified",
        reason: "canonical_identity_needs_review",
        status: "held",
      });

    expect(() => db.query(`
      INSERT OR REPLACE INTO association_tahawy_review_holds (
        id, allocation_id, order_id, canonical_product_id, amount_tahawy,
        currency, rule_version, identity_verification_status, identity_verified_at,
        reason, status, idempotency_key
      ) VALUES (
        'association-review-hold', 'association-allocation', 'association-order',
        'canonical-product', '2500000000', 'EGP', 'commission-split-v2-50-20-20-10',
        'unverified', NULL, 'canonical_identity_needs_review', 'held',
        'association-tahawy-review-hold:association-allocation'
      )
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query("SELECT amount_tahawy FROM association_tahawy_review_holds WHERE id='association-review-hold'").get())
      .toEqual({ amount_tahawy: "2500000000" });

    db.query("UPDATE canonical_product_identities SET verification_status='verified', verified_at='2026-10-26T00:00:00Z' WHERE id='canonical-product'").run();
    expect(() => insertAssociationReward("100", "reward-after-review-hold"))
      .toThrow();
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'minor-after-review-hold', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow();
    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'surplus-after-review-hold', 'association-allocation', 'association', '1',
        'EGP', 'confirmed_unearned', 'budget-surplus-tahawy:association-allocation:association-no-eligible'
      )
    `).run()).toThrow();

    expect(() => db.query("UPDATE association_tahawy_review_holds SET amount_tahawy='999' WHERE id='association-review-hold'").run())
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM association_tahawy_review_holds WHERE id='association-review-hold'").run())
      .toThrow(/cannot be deleted/);
  });

  test("records a TAHAWY review hold when verified identity has a blank timestamp", () => {
    db.query("UPDATE canonical_product_identities SET verification_status='verified', verified_at='   ' WHERE id='canonical-product'").run();

    db.query(`
      INSERT INTO association_tahawy_review_holds (
        id, allocation_id, order_id, canonical_product_id, amount_tahawy,
        currency, rule_version, identity_verification_status, identity_verified_at,
        reason, status, idempotency_key
      ) VALUES (
        'blank-timestamp-review-hold', 'association-allocation', 'association-order',
        'canonical-product', '2500000000', 'EGP', 'commission-split-v2-50-20-20-10',
        'verified', '   ', 'canonical_identity_needs_review', 'held',
        'association-tahawy-review-hold:association-allocation'
      )
    `).run();

    expect(db.query("SELECT identity_verification_status,identity_verified_at FROM association_tahawy_review_holds WHERE id='blank-timestamp-review-hold'").get())
      .toEqual({ identity_verification_status: "verified", identity_verified_at: "   " });
  });

  test("records a TAHAWY review hold when the order has no canonical product identity", () => {
    db.close();
    resetDatabase("2500000000", true, 3, null);

    db.query(`
      INSERT INTO association_tahawy_review_holds (
        id, allocation_id, order_id, canonical_product_id, amount_tahawy,
        currency, rule_version, identity_verification_status, identity_verified_at,
        reason, status, idempotency_key
      ) VALUES (
        'missing-canonical-review-hold', 'association-allocation', 'association-order',
        NULL, '2500000000', 'EGP', 'commission-split-v2-50-20-20-10',
        NULL, NULL, 'canonical_identity_needs_review', 'held',
        'association-tahawy-review-hold:association-allocation'
      )
    `).run();

    expect(db.query("SELECT canonical_product_id,identity_verification_status,identity_verified_at FROM association_tahawy_review_holds WHERE id='missing-canonical-review-hold'").get())
      .toEqual({ canonical_product_id: null, identity_verification_status: null, identity_verified_at: null });
  });

  test("rejects a TAHAWY review hold when canonical identity is already fully verified", () => {
    expect(() => db.query(`
      INSERT INTO association_tahawy_review_holds (
        id, allocation_id, order_id, canonical_product_id, amount_tahawy,
        currency, rule_version, identity_verification_status, identity_verified_at,
        reason, status, idempotency_key
      ) VALUES (
        'invalid-association-review-hold', 'association-allocation', 'association-order',
        'canonical-product', '2500000000', 'EGP', 'commission-split-v2-50-20-20-10',
        'verified', '2026-10-26T00:00:00Z', 'canonical_identity_needs_review', 'held',
        'association-tahawy-review-hold:association-allocation'
      )
    `).run()).toThrow(/exact unverified identity evidence/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_tahawy_review_holds").get())
      .toEqual({ count: 0 });
  });

  test("rejects zero-value minor-unit Association reward rows", () => {
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'zero-minor-association-reward', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 0, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow(/Association minor-unit reward must be positive/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
  });

  test("accepts a reward no greater than the immutable pool", () => {
    insertAssociationReward("2500000000");
    expect(db.query("SELECT amount_tahawy FROM association_reward_tahawy WHERE id = 'association-reward'").get())
      .toEqual({ amount_tahawy: "2500000000" });
  });

  test("rejects a single reward larger than the immutable pool", () => {
    expect(() => insertAssociationReward("2500000001")).toThrow(/must fit the fulfilled order allocation pool|TAHAWY Association rewards and net surplus exceed the remaining allocation pool|canonical positive decimal integer/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
  });

  test("prevents the same merchant from claiming the same allocation pool twice", () => {
    insertAssociationReward("1500000000", "association-reward-first");
    expect(() => insertAssociationReward("400", "association-reward-duplicate")).toThrow();
    expect(db.query(
      "SELECT id, amount_tahawy FROM association_reward_tahawy",
    ).all()).toEqual([{ id: "association-reward-first", amount_tahawy: "1500000000" }]);
  });

  test("rejects aggregate rewards that exceed the pool using exact decimal arithmetic", () => {
    insertAssociationReward("1500000000", "association-reward-first");
    insertUser("merchant-two-association", "merchant");
    insertEgpProduct("association-product-2", "merchant-two-association", "Another matching product", 10000, 10, "canonical-product");
    seedCompletedSalesForMerchant("merchant-two-association", "association-product-2", "merchant-two-product-2");

    expect(() => insertAssociationReward(
      "1000000001",
      "association-reward-second",
      "held",
      "merchant-two-association",
      "association-product-2",
    )).toThrow(/must fit the fulfilled order allocation pool|TAHAWY Association rewards and net surplus exceed the remaining allocation pool|canonical positive decimal integer/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT amount_tahawy FROM association_reward_tahawy").get())
      .toEqual({ amount_tahawy: "1500000000" });
  });

  test("accepts aggregate rewards exactly equal to the pool", () => {
    insertAssociationReward("1500000000", "association-reward-first");
    insertUser("merchant-two-association", "merchant");
    insertEgpProduct("association-product-2", "merchant-two-association", "Another matching product", 10000, 10, "canonical-product");
    seedCompletedSalesForMerchant("merchant-two-association", "association-product-2", "merchant-two-product-2");

    insertAssociationReward(
      "1000000000",
      "association-reward-second",
      "held",
      "merchant-two-association",
      "association-product-2",
    );
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 2 });

    // The aggregate cap must not be bypassable by increasing a reward after insertion.
    expect(() => db.query(
      "UPDATE association_reward_tahawy SET amount_tahawy = '601' WHERE id = 'association-reward-first'",
    ).run()).toThrow(/facts are immutable/);
    expect(db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE id = 'association-reward-first'",
    ).get()).toEqual({ amount_tahawy: "1500000000" });
  });

  test("uses exact decimal arithmetic for pool totals beyond JavaScript safe integers", () => {
    db.close();
    resetDatabase("10000000000000000000");

    insertAssociationReward("6000000000000000000", "association-large-first");
    insertUser("merchant-two-association", "merchant");
    insertEgpProduct("association-product-large-2", "merchant-two-association", "Large-pool matching product", 10000, 10, "canonical-product");
    seedCompletedSalesForMerchant("merchant-two-association", "association-product-large-2", "merchant-two-product-large-2");

    expect(() => insertAssociationReward(
      "4000000000000000001",
      "association-large-second",
      "held",
      "merchant-two-association",
      "association-product-large-2",
    )).toThrow(/must fit the fulfilled order allocation pool|TAHAWY Association rewards and net surplus exceed the remaining allocation pool|canonical positive decimal integer/);
    expect(db.query("SELECT amount_tahawy FROM association_reward_tahawy").get())
      .toEqual({ amount_tahawy: "6000000000000000000" });
  });



  test("rejects zero-value Association rewards", () => {
    expect(() => insertAssociationReward("0")).toThrow(/must fit the fulfilled order allocation pool|TAHAWY Association rewards and net surplus exceed the remaining allocation pool|canonical positive decimal integer/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
  });

  test("rejects non-canonical leading-zero TAHAWY amounts", () => {
    expect(() => insertAssociationReward("01000")).toThrow(/must fit the fulfilled order allocation pool|TAHAWY Association rewards and net surplus exceed the remaining allocation pool|canonical positive decimal integer/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
  });

  test("Association reward source facts cannot be deleted or reassigned", () => {
    insertAssociationReward("400", "association-reward-immutable");
    // Use a real alternate owner so this assertion proves the immutability guard,
    // rather than passing because of a foreign-key failure.
    insertUser("merchant-two-association", "merchant");

    expect(() => db.query(
      "DELETE FROM association_reward_tahawy WHERE id = 'association-reward-immutable'",
    ).run()).toThrow(/cannot be deleted; use reviewed compensating entries/);

    expect(() => db.query(
      "UPDATE association_reward_tahawy SET merchant_id = 'merchant-two-association' WHERE id = 'association-reward-immutable'",
    ).run()).toThrow(/facts are immutable/);

    expect(db.query(
      "SELECT id, allocation_id, order_id, merchant_id, amount_tahawy FROM association_reward_tahawy WHERE id = 'association-reward-immutable'",
    ).get()).toEqual({
      id: "association-reward-immutable",
      allocation_id: "association-allocation",
      order_id: "association-order",
      merchant_id: "association-merchant",
      amount_tahawy: "400",
    });
  });

  test("keeps every Association payout state disabled", () => {
    insertAssociationReward("2500000000");
    for (const status of ["eligible", "payable", "paid"]) {
      expect(() => db.query(
        "UPDATE association_reward_tahawy SET status = ? WHERE id = 'association-reward'",
      ).run(status)).toThrow();
      expect(db.query("SELECT status FROM association_reward_tahawy WHERE id = 'association-reward'")
        .get()).toEqual({ status: "held" });
      expect(() => insertAssociationReward("2500000000", `direct-${status}-attempt`, status)).toThrow();
    }
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 1 });
  });

  test("rejects association rewards before order fulfillment", () => {
    db.close();
    resetDatabase("2500000000", false);
    expect(() => insertAssociationReward("2500000000")).toThrow();
    expect(db.query("SELECT status FROM orders WHERE id = 'association-order'").get())
      .toEqual({ status: "accepted" });
  });
});


describe("TAHAWY Association floor remainder to Budget Surplus", () => {
  test("allows equal floor shares plus exactly the confirmed remainder, and rejects over-allocation", () => {
    resetDatabase("2500000000", true);
    insertAssociationReward("333", "association-floor-first");
    insertUser("association-merchant-two", "merchant");
    insertUser("association-merchant-three", "merchant");
    insertEgpProduct("association-floor-product-2", "association-merchant-two", "Second matching product", 10000, 10, "canonical-product");
    seedCompletedSalesForMerchant("association-merchant-two", "association-floor-product-2", "association-floor-product-2");
    insertEgpProduct("association-floor-product-3", "association-merchant-three", "Third matching product", 10000, 10, "canonical-product");
    seedCompletedSalesForMerchant("association-merchant-three", "association-floor-product-3", "association-floor-product-3");
    insertAssociationReward("333", "association-floor-second", "held", "association-merchant-two", "association-floor-product-2");
    insertAssociationReward("333", "association-floor-third", "held", "association-merchant-three", "association-floor-product-3");

    db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-floor-remainder', 'association-allocation', 'association', '1',
        'EGP', 'fractional_settlement_remainder', 'budget-surplus-tahawy:association-allocation:association-floor-remainder'
      )
    `).run();

    expect(db.query(`
      SELECT
        (SELECT amount_tahawy FROM association_reward_tahawy WHERE id='association-floor-first') AS first_share,
        (SELECT amount_tahawy FROM association_reward_tahawy WHERE id='association-floor-second') AS second_share,
        (SELECT amount_tahawy FROM association_reward_tahawy WHERE id='association-floor-third') AS third_share,
        (SELECT amount_tahawy FROM budget_surplus_tahawy_entries WHERE id='association-floor-remainder') AS remainder
    `).get()).toEqual({ first_share: "333", second_share: "333", third_share: "333", remainder: "1" });

    expect(() => insertAssociationReward(
      "1", "association-floor-overallocation", "held", "association-merchant-two", "association-floor-product-2",
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get()).toEqual({ count: 3 });
    expect(db.query("SELECT amount_tahawy FROM budget_surplus_tahawy_entries WHERE id='association-floor-remainder'").get())
      .toEqual({ amount_tahawy: "1" });

    // A second disposition for the same allocation/component/reason is not a retry;
    // the immutable unique key must reject it even if the caller changes its key.
    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-floor-remainder-duplicate', 'association-allocation', 'association', '1',
        'EGP', 'fractional_settlement_remainder',
        'budget-surplus-tahawy:association-allocation:association-floor-remainder-retry'
      )
    `).run()).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries WHERE allocation_id='association-allocation' AND component_key='association' AND reason='fractional_settlement_remainder'").get())
      .toEqual({ count: 1 });
  });
});


describe("TAHAWY Association unearned pool disposition", () => {
  test("accepts the complete Association pool as confirmed unearned when no eligible merchants qualify", () => {
    resetDatabase("2500000000", true, 2);
    db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-no-eligible-surplus', 'association-allocation', 'association', '2500000000',
        'EGP', 'confirmed_unearned', 'budget-surplus-tahawy:association-allocation:association-no-eligible'
      )
    `).run();

    expect(db.query(
      "SELECT amount_tahawy,reason FROM budget_surplus_tahawy_entries WHERE id='association-no-eligible-surplus'",
    ).get()).toEqual({ amount_tahawy: "2500000000", reason: "confirmed_unearned" });

    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-no-eligible-overflow', 'association-allocation', 'association', '1',
        'EGP', 'confirmed_unearned', 'budget-surplus-tahawy:association-allocation:association-no-eligible-overflow'
      )
    `).run()).toThrow();
  });
});


describe("TAHAWY Association completed reversal capacity", () => {
  test("does not restore Association pool capacity until the linked reversal has a terminal reversed event", () => {
    resetDatabase("2500000000");
    db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-correction-source', 'association-allocation', 'association', '2499999500',
        'EGP', 'confirmed_unearned', 'association-correction-source-key'
      )
    `).run();

    db.query(`
      INSERT INTO budget_surplus_correction_cases (
        id, source_kind, source_entry_id, allocation_id, component_key, currency,
        source_amount_text, correction_amount_text, requester_user_id, request_reason, idempotency_key
      ) VALUES (
        'association-correction-case', 'tahawy', 'association-correction-source',
        'association-allocation', 'association', 'EGP', '2499999500', '300',
        'independent-requester', 'Verified source entry requires partial correction',
        'association-correction-request-key'
      )
    `).run();
    db.query(`
      INSERT INTO budget_surplus_correction_events (id, case_id, event_type, actor_user_id)
      VALUES ('association-correction-request-event', 'association-correction-case', 'requested', 'independent-requester')
    `).run();
    db.query(`
      INSERT INTO budget_surplus_correction_approvals (id, case_id, approver_user_id, approval_reason, idempotency_key)
      VALUES ('association-correction-approval', 'association-correction-case', 'owner',
        'Approved after independent review', 'association-correction-approval-key')
    `).run();
    db.query(`
      INSERT INTO budget_surplus_correction_events (id, case_id, event_type, actor_user_id)
      VALUES ('association-correction-approved-event', 'association-correction-case', 'approved', 'owner')
    `).run();
    db.query(`
      INSERT INTO budget_surplus_correction_reversal_entries (
        id, case_id, source_kind, source_entry_id, allocation_id, component_key, currency, amount_text, idempotency_key
      ) VALUES (
        'association-correction-reversal', 'association-correction-case', 'tahawy',
        'association-correction-source', 'association-allocation', 'association', 'EGP', '300',
        'association-correction-reversal-key'
      )
    `).run();

    // The reversal row exists and is approved, but the terminal "reversed" event
    // has not been written. Its 300 TAHAWY must not increase pool capacity.
    expect(() => insertAssociationReward("800", "prematurely-restored-association-capacity"))
      .toThrow(/TAHAWY Association rewards and net surplus exceed the remaining allocation pool/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });

    db.query(`
      INSERT INTO budget_surplus_correction_events (id, case_id, event_type, actor_user_id)
      VALUES ('association-correction-reversed-event', 'association-correction-case', 'reversed', 'owner')
    `).run();

    insertAssociationReward("800", "completed-reversal-restored-association-capacity");
    expect(db.query("SELECT amount_tahawy FROM association_reward_tahawy WHERE id='completed-reversal-restored-association-capacity'").get())
      .toEqual({ amount_tahawy: "800" });
  });
});


describe("TAHAWY Budget Surplus source immutability", () => {
  test("prevents changing or deleting an original TAHAWY surplus disposition", () => {
    resetDatabase("2500000000", true, 3);
    db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'immutable-association-surplus', 'association-allocation', 'association', '2500000000',
        'EGP', 'confirmed_unearned', 'immutable-association-surplus-key'
      )
    `).run();

    expect(() => db.query(
      "UPDATE budget_surplus_tahawy_entries SET amount_tahawy='999' WHERE id='immutable-association-surplus'",
    ).run()).toThrow();
    expect(() => db.query(
      "UPDATE budget_surplus_tahawy_entries SET allocation_id='other-allocation' WHERE id='immutable-association-surplus'",
    ).run()).toThrow();
    expect(() => db.query(
      "DELETE FROM budget_surplus_tahawy_entries WHERE id='immutable-association-surplus'",
    ).run()).toThrow();

    expect(db.query(`
      SELECT id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key
      FROM budget_surplus_tahawy_entries WHERE id='immutable-association-surplus'
    `).get()).toEqual({
      id: "immutable-association-surplus",
      allocation_id: "association-allocation",
      component_key: "association",
      amount_tahawy: "2500000000",
      currency: "EGP",
      reason: "confirmed_unearned",
      idempotency_key: "immutable-association-surplus-key",
    });
  });
});


describe("TAHAWY Association REPLACE protection", () => {
  test("rejects REPLACE collisions against TAHAWY component accrual and Association reward evidence", () => {
    db.query(`
      INSERT INTO commission_component_accruals (
        id, allocation_id, order_id, component_key, amount_tahawy,
        currency, rule_version, idempotency_key
      ) VALUES (
        'replace-protected-component-accrual', 'association-allocation', 'association-order',
        'association', '2500000000', 'EGP', 'commission-split-v2-50-20-20-10',
        'replace-protected-component-accrual-key'
      )
    `).run();
    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_component_accruals (
        id, allocation_id, order_id, component_key, amount_tahawy,
        currency, rule_version, idempotency_key
      ) VALUES (
        'replacement-component-accrual-id', 'association-allocation', 'association-order',
        'association', '2500000000', 'EGP', 'commission-split-v2-50-20-20-10',
        'replacement-component-accrual-key'
      )
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query("SELECT amount_tahawy FROM commission_component_accruals WHERE id='replace-protected-component-accrual'").get())
      .toEqual({ amount_tahawy: "2500000000" });

    insertAssociationReward("400", "replace-protected-association-reward");
    expect(() => db.query(`
      INSERT OR REPLACE INTO association_reward_tahawy (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_tahawy, currency, rule_version, eligibility_snapshot, status
      ) VALUES (
        'replace-protected-association-reward', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', '300', 'EGP',
        'commission-split-v2-50-20-20-10', 'replacement-attempt', 'held'
      )
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT amount_tahawy,eligibility_snapshot FROM association_reward_tahawy WHERE id='replace-protected-association-reward'",
    ).get()).toEqual({ amount_tahawy: "400", eligibility_snapshot: "verified-product-and-membership" });

    expect(() => db.query(`
      INSERT OR REPLACE INTO association_reward_tahawy (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_tahawy, currency, rule_version, eligibility_snapshot, status
      ) VALUES (
        'replacement-by-association-beneficiary', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', '350', 'EGP',
        'commission-split-v2-50-20-20-10', 'replacement-by-unique-beneficiary', 'held'
      )
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 1 });

  });
});
