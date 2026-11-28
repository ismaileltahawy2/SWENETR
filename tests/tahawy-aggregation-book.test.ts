import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrationNames = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();
let db: Database;

const TEST_TREE_RULE = "registration-tree-v1-child-double-parent";
const TEST_REFERRAL_DISTRIBUTION_POLICY = "referral-distribution-v2-dual-vertical-independent-channels";
const TEST_COMMISSION_DESTINATION_POLICY = "commission-destination-v2-project50-association10-horizontal20-vertical20";

describe("migration inventory", () => {
  test("uses unique migration filenames and preserves known historical duplicate prefixes", () => {
    expect(new Set(migrationNames).size).toBe(migrationNames.length);
    const prefixCounts = migrationNames.reduce((counts, name) => {
      const prefix = name.match(/^(\d+)_/)?.[1] ?? "";
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
      return counts;
    }, new Map<string, number>());
    expect([...prefixCounts.entries()].filter(([, count]) => count > 1)).toEqual([
      ["0116", 2],
      ["0117", 2],
      ["0118", 3],
      ["0119", 2],
      ["0122", 2],
      ["0123", 2],
      ["0268", 2],
    ]);

    const currencySnapshotMigration = readFileSync(
      join(migrationDirectory, "0289_commission_snapshots_support_all_approved_currencies.sql"),
      "utf8",
    );
    const triggerNames = [...currencySnapshotMigration.matchAll(/CREATE TRIGGER\s+([A-Za-z0-9_]+)/g)]
      .map((match) => match[1]);
    expect(new Set(triggerNames).size).toBe(triggerNames.length);
  });
});

const TEST_CURRENCY_DEFINITIONS = {
  EGP: { numeric: "818", precision: 2, versionId: "test-iso4217-egp-818-minor2-v1" },
  USD: { numeric: "840", precision: 2, versionId: "test-iso4217-usd-840-minor2-v1" },
} as const;

function currencySnapshot(currency: string) {
  const snapshot = db.query(`
    SELECT d.iso_numeric_code,d.minor_unit_precision,d.id
    FROM currency_definition_registry_current c
    JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.currency_code=? AND c.registry_status='active' AND d.approval_status='approved'
  `).get(currency) as { iso_numeric_code: string; minor_unit_precision: number; id: string } | null;
  if (!snapshot) throw new Error(`Missing current approved test currency definition for ${currency}`);
  return { numeric: snapshot.iso_numeric_code, precision: snapshot.minor_unit_precision, versionId: snapshot.id };
}

function seedApprovedCurrencyFixtures() {
  const sourceRelease = "SIX-LIST-ONE-TEST-FIXTURE-2026-11-27";
  const sourceSha256 = "0".repeat(64);
  const approvedAt = "2026-11-27T00:00:00Z";
  const reason = "Synthetic fixture for an explicitly approved ISO currency definition";
  for (const [code, definition] of Object.entries(TEST_CURRENCY_DEFINITIONS)) {
    const current = db.query(`
      SELECT c.definition_version_id,c.registry_status,d.minor_unit_precision
      FROM currency_definition_registry_current c
      LEFT JOIN currency_definition_versions d ON d.id=c.definition_version_id
      WHERE c.currency_code=?
    `).get(code) as { definition_version_id: string | null; registry_status: string; minor_unit_precision: number | null } | null;
    if (current?.registry_status === "active" && current.minor_unit_precision === definition.precision
      && current.definition_version_id) continue;

    let approved = db.query(`
      SELECT id FROM currency_definition_versions
      WHERE currency_code=? AND approval_status='approved' AND minor_unit_precision=?
      ORDER BY approved_at DESC,id LIMIT 1
    `).get(code, definition.precision) as { id: string } | null;
    if (!approved) {
      db.query(`
        INSERT OR IGNORE INTO currency_definition_versions (
          id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,source_uri,
          source_release,source_evidence_reference,approval_status,effective_at,
          approved_by,approved_at,approval_reason
        ) VALUES (
          ?,?,?,?,'SIX_ISO_4217_MAINTENANCE_AGENCY',
          'https://www.six-group.com/dam/download/financial-information/data-center/iso-currency/lists/list-one.xml',
          ?,'Synthetic fixture only; not production source evidence','approved',?,
          'test-owner',?,?
        )
      `).run(definition.versionId, code, definition.numeric, definition.precision,
        sourceRelease, approvedAt, approvedAt, reason);
      approved = db.query(`
        SELECT id FROM currency_definition_versions
        WHERE id=? AND currency_code=? AND approval_status='approved' AND minor_unit_precision=?
      `).get(definition.versionId, code, definition.precision) as { id: string } | null;
    }
    if (!approved) throw new Error(`No approved test currency version exists for ${code}`);

    if (!current) {
      db.query(`
        INSERT INTO currency_definition_registry_events (
          id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
          source_release,source_sha256,actor_user_id,reason,created_at
        ) VALUES (?,?, 'activated',NULL,?,?,?,?,?,?)
      `).run(`test-currency-activation-${code}`, code, approved.id,
        sourceRelease, sourceSha256, "test-owner", reason, approvedAt);
      db.query(`
        INSERT OR IGNORE INTO currency_definition_registry_current (
          currency_code,definition_version_id,registry_status,source_release,source_sha256,
          changed_by,change_reason,changed_at
        ) VALUES (?,?,'active',?,?,?,?,?)
      `).run(code, approved.id, sourceRelease, sourceSha256, "test-owner", reason, approvedAt);
    } else if (current.registry_status === "withdrawn") {
      db.query(`
        INSERT INTO currency_definition_registry_events (
          id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
          source_release,source_sha256,actor_user_id,reason,created_at
        ) VALUES (?,?, 'activated',NULL,?,?,?,?,?,?)
      `).run(`test-currency-reactivation-${code}`, code, approved.id,
        sourceRelease, sourceSha256, "test-owner", reason, approvedAt);
      db.query(`
        UPDATE currency_definition_registry_current SET definition_version_id=?,registry_status='active',
          source_release=?,source_sha256=?,changed_by=?,change_reason=?,changed_at=? WHERE currency_code=?
      `).run(approved.id, sourceRelease, sourceSha256, "test-owner", reason, approvedAt, code);
    } else {
      db.query(`
        INSERT INTO currency_definition_registry_events (
          id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
          source_release,source_sha256,actor_user_id,reason,created_at
        ) VALUES (?,?, 'superseded',?,?,?,?,?,?,?)
      `).run(`test-currency-superseded-${code}`, code, current.definition_version_id, approved.id,
        sourceRelease, sourceSha256, "test-owner", reason, approvedAt);
      db.query(`
        UPDATE currency_definition_registry_current SET definition_version_id=?,registry_status='active',
          source_release=?,source_sha256=?,changed_by=?,change_reason=?,changed_at=? WHERE currency_code=?
      `).run(approved.id, sourceRelease, sourceSha256, "test-owner", reason, approvedAt, code);
    }
    db.query(`
      UPDATE products SET currency_minor_unit_precision=?,currency_definition_version_id=?
      WHERE currency=?
    `).run(definition.precision, approved.id, code);
  }
}

function insertUser(id: string, role: "customer" | "merchant" | "supplier" = "customer") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.test`, "hash", "salt", role);
}

function claim(overrides: Record<string, string | null> = {}) {
  return {
    id: "aggregation-claim-1",
    account_user_id: "aggregation-user",
    entry_kind: "claim",
    route_choice: "swenetr_threshold",
    source_entitlement_type: "referral_tree_reward",
    source_entitlement_id: "source-entitlement-1",
    amount_tahawy: "200000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    source_minor_digits: "2",
    source_fx_snapshot_id: null,
    source_fx_rule_version: null,
    source_fx_rate_source: null,
    source_fx_effective_at: null,
    source_fx_context: null,
    choice_confirmed_at: "2026-10-26T05:00:00Z",
    choice_policy_version: "tahawy-aggregation-choice-v1",
    idempotency_key: "aggregate:source-entitlement-1",
    compensates_entry_id: null,
    ...overrides,
  };
}

function seedReferralEntitlement(
  row: ReturnType<typeof claim>,
  orderStatus: "accepted" | "fulfilled" = "fulfilled",
) {
  const sourceId = row.source_entitlement_id;
  const orderId = `aggregation-order-${sourceId}`;
  const allocationId = `aggregation-allocation-${sourceId}`;
  const productId = `aggregation-product-${sourceId}`;
  const sourceCurrency = row.source_currency;
  const currency = currencySnapshot(sourceCurrency);

  db.query(`
    INSERT INTO products (
      id, owner_id, title, price_minor, currency, currency_minor_unit_precision,
      currency_definition_version_id, stock
    ) VALUES (?, 'aggregation-merchant', 'Test Product', 1000000, ?, ?, ?, 10)
  `).run(productId, sourceCurrency, currency.precision, currency.versionId);
  const childUserId = row.account_user_id === "other-user" ? "aggregation-user" : "other-user";

  db.query(`
    INSERT INTO orders (
      id, product_id, merchant_id, customer_name, customer_phone,
      delivery_address, quantity, unit_price_minor, total_minor, currency,
      currency_minor_unit_precision, currency_definition_version_id,
      commission_basis_minor, status, commission_snapshot_required,
      commission_policy_version, commission_transaction_kind,
      commission_rate_rule_version, commission_rate_basis_points,
      commission_payer_rule_version, commission_payer,
      commission_split_rule_version, commission_total_minor,
      buyer_commission_minor, seller_commission_minor,
      buyer_payable_total_minor, seller_net_minor,
      referral_tree_rule_version, referral_distribution_policy_version, commission_destination_policy_version
    ) VALUES (?, ?, 'aggregation-merchant', 'Test Customer',
      '0000000000', 'Test Address', 1, 1000000, 1000000, ?, ?, ?,
      1000000, 'accepted', 1,
      'commission-policy-v5-ordinary-250bp-shared-payers', 'ordinary_sale',
      'commission-rate-v2-250bp', 250, 'commission-payer-v2-shared-125bp',
      'shared', 'commission-split-v2-50-20-20-10', 25000, 12500, 12500, 1012500, 987500, ?, ?, ?)
  `).run(orderId, productId, sourceCurrency, currency.precision, currency.versionId, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);

  db.query(`
    INSERT INTO commission_allocations (
      id, order_id, idempotency_key, currency, gross_minor, commission_minor,
      commission_rate_rule_version, project_share_minor, referral_share_minor,
      association_pool_minor, referral_tree_share_minor,
      transaction_referral_share_minor, rule_version, referral_channel_rule_version,
      referral_tree_rule_version, referral_distribution_policy_version, commission_destination_policy_version
    ) VALUES (?, ?, ?, ?, 1000000, 25000, 'commission-rate-v2-250bp',
      12500, 10000, 2500, 5000, 5000,
      'commission-split-v2-50-20-20-10',
      'referral-channel-v2-full-share-to-sole-verified-path', 'registration-tree-v1-child-double-parent', 'referral-distribution-v2-dual-vertical-independent-channels', 'commission-destination-v2-project50-association10-horizontal20-vertical20')
  `).run(allocationId, orderId, `allocation:${sourceId}`, sourceCurrency);

  if (orderStatus === "fulfilled") {
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
  }

  db.query(`
    INSERT INTO referral_tree_rewards (
      id, allocation_id, order_id, beneficiary_user_id, child_user_id,
      depth_from_root, amount_minor, currency, rule_version, ancestry_snapshot,
      attribution_evidence, status, amount_tahawy
    ) VALUES (?, ?, ?, ?, ?, 1, 1000, ?, 'referral-tree-v1-parent-half-child',
      'test-ancestry', 'test-attribution', 'held', ?)
  `).run(sourceId, allocationId, orderId, row.account_user_id, childUserId, sourceCurrency, row.amount_tahawy);
}

function seedAssociationEntitlement(sourceId: string, beneficiaryUserId = "association-beneficiary", includeMinorReward = true) {
  const currency = currencySnapshot("EGP");
  insertUser(beneficiaryUserId, "merchant");
  db.query(`
    INSERT INTO canonical_product_identities (
      id, brand, model, condition, canonical_key, verification_status, verified_at
    ) VALUES ('association-canonical', 'Test', 'Association Model', 'new',
      'association-test-model-new', 'verified', '2026-10-26T00:00:00Z')
  `).run();
  db.query(`
    INSERT INTO products (
      id, owner_id, title, price_minor, currency, currency_minor_unit_precision,
      currency_definition_version_id, stock, canonical_product_id
    ) VALUES ('association-sold-product', 'aggregation-merchant', 'Association Sale',
      1000000, 'EGP', ?, ?, 10, 'association-canonical')
  `).run(currency.precision, currency.versionId, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);
  db.query(`
    INSERT INTO products (
      id, owner_id, title, price_minor, currency, currency_minor_unit_precision,
      currency_definition_version_id, stock, canonical_product_id
    ) VALUES ('association-match-product', ?, 'Matching Association Product',
      1000000, 'EGP', ?, ?, 10, 'association-canonical')
  `).run(beneficiaryUserId, currency.precision, currency.versionId);
  db.query(`
    INSERT INTO orders (
      id, product_id, merchant_id, customer_name, customer_phone,
      delivery_address, quantity, unit_price_minor, total_minor, currency,
      currency_minor_unit_precision, currency_definition_version_id,
      commission_basis_minor, status, canonical_product_id,
      commission_snapshot_required, commission_policy_version,
      commission_transaction_kind, commission_rate_rule_version,
      commission_rate_basis_points, commission_payer_rule_version,
      commission_payer, commission_split_rule_version,
      commission_total_minor, buyer_commission_minor, seller_commission_minor,
      buyer_payable_total_minor, seller_net_minor,
      referral_tree_rule_version, referral_distribution_policy_version, commission_destination_policy_version
    ) VALUES ('association-source-order', 'association-sold-product',
      'aggregation-merchant', 'Test Customer', '0000000000', 'Test Address',
      1, 1000000, 1000000, 'EGP', ?, ?, 1000000, 'accepted', 'association-canonical',
      1, 'commission-policy-v5-ordinary-250bp-shared-payers', 'ordinary_sale',
      'commission-rate-v2-250bp', 250, 'commission-payer-v2-shared-125bp',
      'shared', 'commission-split-v2-50-20-20-10',
      25000, 12500, 12500, 1012500, 987500, ?, ?, ?)
  `).run(currency.precision, currency.versionId);
  db.query(`
    INSERT INTO commission_allocations (
      id, order_id, idempotency_key, currency, gross_minor, commission_minor,
      commission_rate_rule_version, project_share_minor, referral_share_minor,
      association_pool_minor, referral_tree_share_minor,
      transaction_referral_share_minor, referral_channel_rule_version,
      commission_tahawy, project_share_tahawy, referral_tree_share_tahawy,
      transaction_referral_share_tahawy, association_share_tahawy,
      tahawy_rule_version, rule_version,
      referral_tree_rule_version, referral_distribution_policy_version, commission_destination_policy_version
    ) VALUES ('association-source-allocation', 'association-source-order',
      'association-source-allocation-key', 'EGP', 1000000, 25000,
      'commission-rate-v2-250bp', 12500, 10000, 2500, 5000, 5000,
      'referral-channel-v2-full-share-to-sole-verified-path',
      '25000', '12500', '5000', '5000', '2500',
      'tahawy-v1', 'commission-split-v2-50-20-20-10', 'registration-tree-v1-child-double-parent', 'referral-distribution-v2-dual-vertical-independent-channels', 'commission-destination-v2-project50-association10-horizontal20-vertical20')
  `).run();
  db.query("UPDATE orders SET status = 'fulfilled' WHERE id = 'association-source-order'").run();

  // Eligibility is based on three completed sales by the receiving merchant,
  // not the seller's source order. Seed those sales before either reward ledger.
  for (let index = 1; index <= 3; index += 1) {
    const saleOrderId = `association-beneficiary-sale-${sourceId}-${index}`;
    const saleAllocationId = `association-beneficiary-allocation-${sourceId}-${index}`;
    db.query(`
      INSERT INTO orders (
        id, product_id, merchant_id, customer_name, customer_phone,
        delivery_address, quantity, unit_price_minor, total_minor, currency,
        currency_minor_unit_precision, currency_definition_version_id,
        commission_basis_minor, status, canonical_product_id,
        commission_snapshot_required, commission_policy_version,
        commission_transaction_kind, commission_rate_rule_version,
        commission_rate_basis_points, commission_payer_rule_version,
        commission_payer, commission_split_rule_version,
        commission_total_minor, buyer_commission_minor, seller_commission_minor,
        buyer_payable_total_minor, seller_net_minor,
      referral_tree_rule_version, referral_distribution_policy_version, commission_destination_policy_version
      ) VALUES (?, 'association-match-product', ?, 'Test Customer',
        '0000000000', 'Test Address', 1, 1000000, 1000000, 'EGP', ?, ?,
        1000000, 'accepted', 'association-canonical',
        1, 'commission-policy-v5-ordinary-250bp-shared-payers', 'ordinary_sale',
        'commission-rate-v2-250bp', 250, 'commission-payer-v2-shared-125bp',
        'shared', 'commission-split-v2-50-20-20-10',
        25000, 12500, 12500, 1012500, 987500, ?, ?, ?)
    `).run(saleOrderId, beneficiaryUserId, currency.precision, currency.versionId, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY);
    db.query(`
      INSERT INTO commission_allocations (
        id, order_id, idempotency_key, currency, gross_minor, commission_minor,
        commission_rate_rule_version, project_share_minor, referral_share_minor,
        association_pool_minor, referral_tree_share_minor,
        transaction_referral_share_minor, referral_channel_rule_version, rule_version,
        referral_tree_rule_version, referral_distribution_policy_version, commission_destination_policy_version
      ) VALUES (?, ?, ?, 'EGP', 1000000, 25000, 'commission-rate-v2-250bp',
        12500, 10000, 2500, 5000, 5000,
        'referral-channel-v2-full-share-to-sole-verified-path',
        'commission-split-v2-50-20-20-10', 'registration-tree-v1-child-double-parent', 'referral-distribution-v2-dual-vertical-independent-channels', 'commission-destination-v2-project50-association10-horizontal20-vertical20')
    `).run(saleAllocationId, saleOrderId, `commission:${saleOrderId}`);
    db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ?").run(saleOrderId);
  }

  if (includeMinorReward) {
    db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (?, 'association-source-allocation', 'association-source-order',
        ?, 'association-match-product', 1000, 'EGP', 'held', 'verified-product-and-membership')
    `).run("association-legacy-reward-" + sourceId, beneficiaryUserId);
  }
  db.query(`
    INSERT INTO association_reward_tahawy (
      id, allocation_id, order_id, merchant_id, matched_product_id,
      amount_tahawy, currency, rule_version, eligibility_snapshot, status
    ) VALUES (?, 'association-source-allocation', 'association-source-order',
      ?, 'association-match-product', '1000', 'EGP',
      'commission-split-v2-50-20-20-10', 'verified-product-and-membership', 'held')
  `).run(sourceId, beneficiaryUserId);
}

function insertEntry(row: ReturnType<typeof claim>, seedSource = true) {
  if (seedSource && row.entry_kind === "claim" && row.source_entitlement_type === "referral_tree_reward") {
    const existing = db.query("SELECT id FROM referral_tree_rewards WHERE id = ?").get(row.source_entitlement_id);
    if (!existing) seedReferralEntitlement(row);
  }

  db.query(`
    INSERT INTO tahawy_aggregation_book_entries (
      id, account_user_id, entry_kind, route_choice, source_entitlement_type,
      source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
      source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
      source_fx_rate_source, source_fx_effective_at, source_fx_context,
      choice_confirmed_at, choice_policy_version, idempotency_key, compensates_entry_id
    ) VALUES (
      $id, $account_user_id, $entry_kind, $route_choice, $source_entitlement_type,
      $source_entitlement_id, $amount_tahawy, $source_amount_minor, $source_currency,
      $source_minor_digits, $source_fx_snapshot_id, $source_fx_rule_version,
      $source_fx_rate_source, $source_fx_effective_at, $source_fx_context,
      $choice_confirmed_at, $choice_policy_version, $idempotency_key, $compensates_entry_id
    )
  `).run(row);
}

beforeEach(() => {
  db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of migrationNames) {
    const sql = readFileSync(join(migrationDirectory, name), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, name, sql);
  }
  seedApprovedCurrencyFixtures();
  insertUser("aggregation-user");
  insertUser("other-user");
  insertUser("aggregation-merchant", "merchant");
});

afterEach(() => db.close());

describe("isolated TAHAWY aggregation book", () => {
  test("stores a confirmed route choice without minting or moving live currency", () => {
    insertEntry(claim());
    expect(db.query("SELECT account_user_id, route_choice, amount_tahawy, source_currency FROM tahawy_aggregation_book_entries WHERE id = ?")
      .get("aggregation-claim-1")).toEqual({
        account_user_id: "aggregation-user",
        route_choice: "swenetr_threshold",
        amount_tahawy: "200000",
        source_currency: "EGP",
      });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries").get()).toEqual({ count: 0 });
    // Aggregation choice is an immutable record-only claim, not a payout-state transition.
    // Held sources remain held; the claim must not mark them eligible or settle them.
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id = ?")
      .get("source-entitlement-1")).toEqual({ status: "held" });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries").get()).toEqual({ count: 0 });
    db.query("DROP TRIGGER trg_referral_tree_reward_no_payout_update").run();
    expect(() => db.query("UPDATE referral_tree_rewards SET status = 'eligible' WHERE id = ?")
      .run("source-entitlement-1")).toThrow(/reserved in TAHAWY aggregation book/);
  });

  test("rejects a matching foreign-currency source entitlement at the SQL claim boundary", () => {
    const usdClaim = claim({
      id: "aggregation-usd-claim",
      source_entitlement_id: "source-entitlement-usd-claim",
      source_currency: "USD",
      source_minor_digits: "2",
      idempotency_key: "aggregate:usd-source",
    });
    seedReferralEntitlement(usdClaim);

    expect(() => insertEntry(usdClaim, false)).toThrow(
      /new TAHAWY aggregation claims require EGP source currency and two minor digits/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("rejects EGP TAHAWY claims whose source precision is not exactly two digits", () => {
    const threeDigitClaim = claim({
      id: "aggregation-egp-three-digit-claim",
      source_entitlement_id: "source-entitlement-egp-three-digit",
      source_currency: "EGP",
      source_minor_digits: "3",
      idempotency_key: "aggregate:egp-three-digit",
    });
    seedReferralEntitlement(threeDigitClaim);

    expect(() => insertEntry(threeDigitClaim, false)).toThrow(
      /new TAHAWY aggregation claims require EGP source currency and two minor digits/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("permits an exact reversal of a historical foreign-currency claim after the EGP-only migration", () => {
    const historicalClaim = claim({
      id: "historical-usd-claim",
      source_entitlement_id: "historical-usd-entitlement",
      source_currency: "USD",
      source_minor_digits: "2",
      idempotency_key: "aggregate:historical-usd-entitlement",
    });
    seedReferralEntitlement(historicalClaim);

    // Simulate a valid legacy claim created before migration 0160 existed.
    db.query("DROP TRIGGER trg_tahawy_aggregation_new_claim_egp_precision_only").run();
    insertEntry(historicalClaim, false);
    const historicalBefore = db.query(
      "SELECT * FROM tahawy_aggregation_book_entries WHERE id = ?",
    ).get(historicalClaim.id);

    db.exec(readFileSync(
      join(migrationDirectory, "0160_tahawy_aggregation_new_claims_egp_precision_only.sql"),
      "utf8",
    ));

    expect(db.query(
      "SELECT * FROM tahawy_aggregation_book_entries WHERE id = ?",
    ).get(historicalClaim.id)).toEqual(historicalBefore);

    expect(() => insertEntry({
      ...historicalClaim,
      id: "historical-usd-reversal",
      entry_kind: "reversal",
      compensates_entry_id: historicalClaim.id,
      idempotency_key: "reverse:historical-usd-entitlement",
    }, false)).not.toThrow();

    expect(db.query(
      "SELECT entry_kind, source_currency, source_minor_digits FROM tahawy_aggregation_book_entries ORDER BY id",
    ).all()).toEqual([
      { entry_kind: "claim", source_currency: "USD", source_minor_digits: 2 },
      { entry_kind: "reversal", source_currency: "USD", source_minor_digits: 2 },
    ]);
  });

  test("rejects route claims while the source order is not fulfilled", () => {
    seedReferralEntitlement(claim(), "accepted");
    expect(() => insertEntry(claim(), false)).toThrow(/requires a fulfilled source order/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("rejects a source that has already left the held state", () => {
    seedReferralEntitlement(claim());
    db.query("DROP TRIGGER trg_referral_tree_reward_no_payout_update").run();
    db.query("UPDATE referral_tree_rewards SET status = 'eligible' WHERE id = ?")
      .run("source-entitlement-1");
    expect(() => insertEntry(claim(), false)).toThrow(/requires a held source entitlement/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("requires an existing source entitlement owned by the claiming account with the exact amount", () => {
    insertEntry(claim());

    // Use fresh, still-unclaimed source entitlements for these negative cases.
    // Reusing the first source would correctly hit the already-reserved/immutable
    // claim guard before the beneficiary-ownership and amount guards are evaluated.
    const wrongOwnerSource = claim({
      id: "source-entitlement-wrong-owner",
      source_entitlement_id: "source-entitlement-wrong-owner",
      idempotency_key: "seed:source-entitlement-wrong-owner",
    });
    seedReferralEntitlement(wrongOwnerSource);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-wrong-owner",
      source_entitlement_id: "source-entitlement-wrong-owner",
      account_user_id: "other-user",
      idempotency_key: "aggregate:wrong-owner",
    }), false)).toThrow(/must match an existing beneficiary-owned source entitlement|must preserve its exact source minor amount and currency/);

    const wrongAmountSource = claim({
      id: "source-entitlement-wrong-amount",
      source_entitlement_id: "source-entitlement-wrong-amount",
      idempotency_key: "seed:source-entitlement-wrong-amount",
    });
    seedReferralEntitlement(wrongAmountSource);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-wrong-amount",
      source_entitlement_id: "source-entitlement-wrong-amount",
      amount_tahawy: "200001",
      idempotency_key: "aggregate:wrong-amount",
    }), false)).toThrow(/must match an existing beneficiary-owned source entitlement|must preserve its exact source minor amount and currency/);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-missing-source",
      source_entitlement_id: "missing-entitlement",
      idempotency_key: "aggregate:missing-entitlement",
    }), false)).toThrow(/must match an existing beneficiary-owned source entitlement|must preserve its exact source minor amount and currency/);
    const usdSource = claim({
      id: "source-entitlement-usd",
      source_entitlement_id: "source-entitlement-usd",
      source_currency: "USD",
      idempotency_key: "seed:source-entitlement-usd",
    });
    seedReferralEntitlement(usdSource);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-wrong-currency",
      source_entitlement_id: "source-entitlement-usd",
      source_currency: "EGP",
      idempotency_key: "aggregate:wrong-currency",
    }), false)).toThrow(/must match an existing beneficiary-owned source entitlement|must preserve its exact source minor amount and currency/);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-missing-association-source",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: "missing-association-entitlement",
      idempotency_key: "aggregate:missing-association-entitlement",
    }), false)).toThrow(/must match an existing beneficiary-owned source entitlement|must preserve its exact source minor amount and currency/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 1 });
  });

  test("rejects cancelled or reversed source entitlements", () => {
    seedReferralEntitlement(claim());
    db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'source-entitlement-1'").run();
    expect(() => insertEntry(claim(), false)).toThrow(
      /cannot claim a cancelled or reversed source entitlement|cannot claim a cancelled, reversed, or non-reserved source entitlement/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("rejects a reversed Association reward as an aggregation source", () => {
    seedAssociationEntitlement("association-source-reward");
    db.query("UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = 'association-source-reward'").run();
    expect(() => insertEntry(claim({
      id: "association-reversed-claim",
      account_user_id: "association-beneficiary",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: "association-source-reward",
      amount_tahawy: "1000",
      idempotency_key: "aggregate:association-reversed",
    }), false)).toThrow(/cannot claim a cancelled or reversed source entitlement|cannot claim a cancelled, reversed, or non-reserved source entitlement/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("prevents the same source entitlement from being claimed through both routes", () => {
    insertEntry(claim());
    expect(() => insertEntry(claim({
      id: "aggregation-claim-2",
      route_choice: "direct_live_currency",
      idempotency_key: "aggregate:source-entitlement-1:live",
    }))).toThrow();
  });

  test("records live-currency route metadata without writing either surplus ledger", () => {
    insertEntry(claim({
      id: "direct-route-metadata-only",
      route_choice: "direct_live_currency",
      source_entitlement_id: "direct-route-source",
      idempotency_key: "aggregate:direct-route-metadata-only",
    }));
    expect(db.query(
      "SELECT route_choice, entry_kind FROM tahawy_aggregation_book_entries WHERE id = ?",
    ).get("direct-route-metadata-only")).toEqual({
      route_choice: "direct_live_currency",
      entry_kind: "claim",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries").get()).toEqual({ count: 0 });
  });

  test("requires reversals to exactly match the original claim and account", () => {
    insertEntry(claim());
    expect(() => insertEntry(claim({
      id: "aggregation-reversal-invalid",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:wrong-amount",
      amount_tahawy: "199999",
    }))).toThrow();
    expect(() => insertEntry(claim({
      id: "aggregation-reversal-wrong-owner",
      entry_kind: "reversal",
      account_user_id: "other-user",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:wrong-owner",
    }))).toThrow();
    expect(() => insertEntry(claim({
      id: "aggregation-reversal-wrong-nullable-source-amount",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:wrong-nullable-source-amount",
      source_amount_minor: "1",
    }))).toThrow();
    expect(() => insertEntry(claim({
      id: "aggregation-reversal-wrong-currency-context",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:wrong-currency-context",
      source_currency: "USD",
    }))).toThrow();
    expect(() => insertEntry(claim({
      id: "aggregation-reversal-wrong-route",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:wrong-route",
      route_choice: "direct_live_currency",
    }))).toThrow();
    expect(() => insertEntry(claim({
      id: "aggregation-reversal-wrong-choice-timestamp",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:wrong-choice-timestamp",
      choice_confirmed_at: "2026-10-26T05:00:01Z",
    }))).toThrow(/must exactly compensate its original claim/);
    insertEntry(claim({
      id: "aggregation-reversal-valid",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:exact-claim",
    }));
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get()).toEqual({ count: 2 });
    expect(() => insertEntry(claim({
      id: "aggregation-reversal-duplicate",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-claim-1",
      idempotency_key: "reverse:duplicate-claim",
    }))).toThrow();
  });

  test("keeps original currency metadata and exact TAHAWY values immutable", () => {
    insertEntry(claim());
    expect(() => db.query(
      "UPDATE tahawy_aggregation_book_entries SET amount_tahawy = '300000' WHERE id = 'aggregation-claim-1'",
    ).run()).toThrow();
    expect(() => db.query(
      "DELETE FROM tahawy_aggregation_book_entries WHERE id = 'aggregation-claim-1'",
    ).run()).toThrow();
  });

  test("requires source minor amount to match the exact entitlement record", () => {
    expect(() => insertEntry(claim({
      id: "missing-source-minor-amount",
      source_entitlement_id: "source-missing-minor-amount",
      source_amount_minor: null,
      idempotency_key: "aggregate:source-missing-minor-amount",
    }))).toThrow(/must preserve its exact source minor amount and currency/);

    expect(() => insertEntry(claim({
      id: "mismatched-source-minor-amount",
      source_entitlement_id: "source-mismatched-minor-amount",
      source_amount_minor: "999",
      idempotency_key: "aggregate:source-mismatched-minor-amount",
    }))).toThrow(/must preserve its exact source minor amount and currency/);
  });

  test("rejects malformed amount, currency, and incomplete FX evidence", () => {
    expect(() => insertEntry(claim({ id: "bad-amount", amount_tahawy: "2.5", source_entitlement_id: "source-2", idempotency_key: "aggregate:source-2" }))).toThrow();
    expect(() => insertEntry(claim({ id: "leading-zero-amount", amount_tahawy: "0200", source_entitlement_id: "source-2b", idempotency_key: "aggregate:source-2b" }))).toThrow();
    expect(() => insertEntry(claim({ id: "leading-zero-source-amount", source_amount_minor: "0200", source_entitlement_id: "source-2c", idempotency_key: "aggregate:source-2c" }))).toThrow();
    expect(() => insertEntry(claim({ id: "bad-currency", source_currency: "egp", source_entitlement_id: "source-3", idempotency_key: "aggregate:source-3" }))).toThrow();
    expect(() => insertEntry(claim({
      id: "bad-fx-evidence",
      source_entitlement_id: "source-4",
      idempotency_key: "aggregate:source-4",
      source_fx_rule_version: "fx-v1",
    }))).toThrow();
  });

  test("rejects project-level or undefined sources that are not beneficiary-owned reward rows", () => {
    expect(() => insertEntry(claim({
      id: "project-source",
      source_entitlement_type: "commission_component_accrual",
      source_entitlement_id: "project-component",
      idempotency_key: "aggregate:project-component",
    }))).toThrow();
    expect(() => insertEntry(claim({
      id: "unledgered-transaction-referral",
      source_entitlement_type: "transaction_referral_reward",
      source_entitlement_id: "transaction-referral-source",
      idempotency_key: "aggregate:transaction-referral-source",
    }))).toThrow();
    expect(() => insertEntry(claim({
      id: "unknown-source",
      source_entitlement_type: "other_approved",
      source_entitlement_id: "unknown-source-id",
      idempotency_key: "aggregate:unknown-source",
    }))).toThrow();
  });

  test("rejects FX evidence on every new TAHAWY aggregation claim", () => {
    db.query(`
      INSERT INTO exchange_rate_snapshots
        (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "aggregation-fx-snapshot",
      "EGP",
      "USD",
      5_000_000_000,
      100_000_000,
      "display-only-test-source",
      "2026-10-26T05:00:00Z",
      "2026-10-26T05:01:00Z",
    );

    expect(() => insertEntry(claim({
      id: "aggregation-fx-claim",
      source_entitlement_id: "source-entitlement-fx",
      source_fx_snapshot_id: "aggregation-fx-snapshot",
      source_fx_rule_version: "fx-display-v1",
      source_fx_rate_source: "display-only-test-source",
      source_fx_effective_at: "2026-10-26T05:00:00Z",
      source_fx_context: "EGP/USD:product-display",
      idempotency_key: "aggregate:source-entitlement-fx",
    }))).toThrow(/new TAHAWY aggregation claims cannot use FX evidence/);

    expect(() => insertEntry(claim({
      id: "aggregation-partial-fx-claim",
      source_entitlement_id: "source-entitlement-partial-fx",
      source_fx_context: "EGP/USD:product-display",
      idempotency_key: "aggregate:source-entitlement-partial-fx",
    }))).toThrow(/new TAHAWY aggregation claims cannot use FX evidence/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 0 });
  });

  test("enforces unique idempotency keys", () => {
    insertEntry(claim());
    expect(() => insertEntry(claim({
      id: "aggregation-claim-duplicate-key",
      source_entitlement_id: "source-entitlement-2",
      idempotency_key: "aggregate:source-entitlement-1",
    }))).toThrow();
  });

  test("allows a positive TAHAWY Association claim when no live-currency minor reward exists", () => {
    const sourceId = "fractional-association-source";
    seedAssociationEntitlement(sourceId, "association-beneficiary", false);

    insertEntry(claim({
      id: "fractional-association-claim",
      account_user_id: "association-beneficiary",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: sourceId,
      amount_tahawy: "1000",
      source_amount_minor: "0",
      idempotency_key: "aggregate:fractional-association-source",
    }), false);

    expect(db.query(`
      SELECT source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor
      FROM tahawy_aggregation_book_entries WHERE id='fractional-association-claim'
    `).get()).toEqual({
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: sourceId,
      amount_tahawy: "1000",
      source_amount_minor: "0",
    });
  });

  test("rejects claiming a reversed Association entitlement", () => {
    seedAssociationEntitlement("reversed-association-source");
    db.query(
      "UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = ?",
    ).run("reversed-association-source");

    expect(() => insertEntry(claim({
      id: "reversed-association-claim",
      account_user_id: "association-beneficiary",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: "reversed-association-source",
      amount_tahawy: "1000",
      source_currency: "EGP",
      source_amount_minor: "1000",
      idempotency_key: "aggregate:reversed-association-source",
    }), false)).toThrow(/cannot claim a cancelled or reversed source entitlement|cannot claim a cancelled, reversed, or non-reserved source entitlement/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 0 });
  });


  test("requires a compensating ledger reversal before reversing a claimed Association entitlement", () => {
    seedAssociationEntitlement("claimed-association-source");
    insertEntry(claim({
      id: "claimed-association-source-claim",
      account_user_id: "association-beneficiary",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: "claimed-association-source",
      amount_tahawy: "1000",
      source_currency: "EGP",
      source_amount_minor: "1000",
      idempotency_key: "aggregate:claimed-association-source",
    }), false);

    expect(() => db.query(
      "UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = ?",
    ).run("claimed-association-source")).toThrow(
      /requires a compensating reversal before source reversal/,
    );

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id = ?",
    ).get("claimed-association-source")).toEqual({ status: "held" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind = 'claim'",
    ).get()).toEqual({ count: 1 });
  });


  test("allows Association source reversal after an exact compensating ledger entry", () => {
    const sourceId = "compensated-association-source";
    const claimId = "compensated-association-claim";
    seedAssociationEntitlement(sourceId);
    const original = claim({
      id: claimId,
      account_user_id: "association-beneficiary",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: sourceId,
      amount_tahawy: "1000",
      source_currency: "EGP",
      source_amount_minor: "1000",
      idempotency_key: "aggregate:compensated-association-source",
    });
    insertEntry(original, false);
    insertEntry({
      ...original,
      id: "compensated-association-reversal",
      entry_kind: "reversal",
      idempotency_key: "reverse:compensated-association-source",
      compensates_entry_id: claimId,
    }, false);

    expect(() => db.query(
      "UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = ?",
    ).run(sourceId)).not.toThrow();

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id = ?",
    ).get(sourceId)).toEqual({ status: "reversed" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind = 'reversal' AND compensates_entry_id = ?",
    ).get(claimId)).toEqual({ count: 1 });
  });


  test("a reversed Association TAHAWY entitlement cannot be reopened", () => {
    seedAssociationEntitlement("terminal-association-source");

    db.query(
      "UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = ?",
    ).run("terminal-association-source");

    expect(() => db.query(
      "UPDATE association_reward_tahawy SET status = 'held' WHERE id = ?",
    ).run("terminal-association-source")).toThrow(/terminal status is immutable/);

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id = ?",
    ).get("terminal-association-source")).toEqual({ status: "reversed" });
  });

});


describe("TAHAWY aggregation REPLACE protection", () => {
  test("rejects replacement of both original claims and their compensating reversals", () => {
    const original = claim();
    insertEntry(original);

    expect(() => db.query(`
      INSERT OR REPLACE INTO referral_tree_rewards (
        id, allocation_id, order_id, beneficiary_user_id, child_user_id,
        depth_from_root, amount_minor, currency, rule_version, ancestry_snapshot,
        attribution_evidence, status, amount_tahawy
      )
      SELECT id, allocation_id, order_id, beneficiary_user_id, child_user_id,
        depth_from_root, 1000, currency, rule_version, ancestry_snapshot,
        attribution_evidence, status, '999'
      FROM referral_tree_rewards WHERE id='source-entitlement-1'
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query("SELECT amount_tahawy FROM referral_tree_rewards WHERE id='source-entitlement-1'")
      .get()).toEqual({ amount_tahawy: "200000" });

    const replaceSql = `
      INSERT OR REPLACE INTO tahawy_aggregation_book_entries (
        id, account_user_id, entry_kind, route_choice, source_entitlement_type,
        source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
        source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
        source_fx_rate_source, source_fx_effective_at, source_fx_context,
        choice_confirmed_at, choice_policy_version, idempotency_key, compensates_entry_id
      ) VALUES (
        $id, $account_user_id, $entry_kind, $route_choice, $source_entitlement_type,
        $source_entitlement_id, $amount_tahawy, $source_amount_minor, $source_currency,
        $source_minor_digits, $source_fx_snapshot_id, $source_fx_rule_version,
        $source_fx_rate_source, $source_fx_effective_at, $source_fx_context,
        $choice_confirmed_at, $choice_policy_version, $idempotency_key, $compensates_entry_id
      )
    `;

    expect(() => db.query(replaceSql).run({
      ...original,
      choice_policy_version: "tampered-policy-v2",
    })).toThrow(/cannot be replaced/);
    expect(db.query("SELECT route_choice,amount_tahawy FROM tahawy_aggregation_book_entries WHERE id=?")
      .get(original.id)).toEqual({ route_choice: "swenetr_threshold", amount_tahawy: "200000" });

    const reversal = {
      ...original,
      id: "aggregation-reversal-1",
      entry_kind: "reversal",
      idempotency_key: "aggregate-reversal:source-entitlement-1",
      compensates_entry_id: original.id,
    };
    insertEntry(reversal, false);
    expect(() => db.query(replaceSql).run({
      ...reversal,
      choice_policy_version: "tampered-policy-v2",
    })).toThrow(/cannot be replaced/);
    expect(db.query("SELECT route_choice,entry_kind,compensates_entry_id FROM tahawy_aggregation_book_entries WHERE id=?")
      .get(reversal.id)).toEqual({
        route_choice: "swenetr_threshold",
        entry_kind: "reversal",
        compensates_entry_id: original.id,
      });
  });
});
