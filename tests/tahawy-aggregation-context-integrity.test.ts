import { Database } from "bun:sqlite";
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

function insertUser(id: string) {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.test`, "test-hash", "test-salt", "customer");
}

function seedReferralEntitlement(row: ReturnType<typeof claim>) {
  const sourceId = row.source_entitlement_id;
  const orderId = `precision-order-${sourceId}`;
  const allocationId = `precision-allocation-${sourceId}`;
  const productId = `precision-product-${sourceId}`;
  const sourceCurrency = row.source_currency;
  const currencyDefinition = db.query(`
    SELECT d.id,d.minor_unit_precision
    FROM currency_definition_registry_current c
    JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.currency_code=? AND c.registry_status='active' AND d.approval_status='approved'
  `).get(sourceCurrency) as { id: string; minor_unit_precision: number } | null;
  if (!currencyDefinition) throw new Error(`Missing current approved test currency definition for ${sourceCurrency}`);
  const childUserId = row.account_user_id === "other-user" ? "precision-context-user" : "other-user";

  // Seed every referenced principal before product/order/reward rows to respect FKs.
  for (const [userId, role] of [["aggregation-merchant","merchant"],[childUserId,"customer"]] as const) {
    const existing = db.query("SELECT id FROM users WHERE id=?").get(userId);
    if (!existing) {
      db.query(`
        INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
        VALUES (?, ?, ?, 'test-hash', 'test-salt', ?)
      `).run(userId, userId, `${userId}@example.test`, role);
    }
  }

  db.query(`
    INSERT INTO products (
      id, owner_id, title, price_minor, currency, stock,
      currency_minor_unit_precision, currency_definition_version_id
    )
    VALUES (?, 'aggregation-merchant', 'Precision Test Product', 1000000, ?, 10, ?, ?)
  `).run(productId, sourceCurrency, currencyDefinition.minor_unit_precision, currencyDefinition.id);

  if (sourceCurrency === "EGP") {
    db.query(`
      INSERT INTO orders (
        id, product_id, merchant_id, customer_user_id, customer_name, customer_phone,
        delivery_address, quantity, unit_price_minor, total_minor, currency,
        commission_basis_minor, status, commission_snapshot_required,
        commission_policy_version, commission_transaction_kind,
        commission_rate_rule_version, commission_rate_basis_points,
        commission_payer_rule_version, commission_payer,
        commission_split_rule_version, commission_total_minor,
        buyer_commission_minor, seller_commission_minor,
        buyer_payable_total_minor, seller_net_minor,
        referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version,
        currency_minor_unit_precision, currency_definition_version_id
      ) VALUES (?, ?, 'aggregation-merchant', 'test-order-customer', 'Test Customer',
        '0000000000', 'Test Address', 1, 1000000, 1000000, 'EGP',
        1000000, 'accepted', 1,
        'commission-policy-v5-ordinary-250bp-shared-payers', 'ordinary_sale',
        'commission-rate-v2-250bp', 250, 'commission-payer-v2-shared-125bp',
        'shared', 'commission-split-v2-50-20-20-10', 25000, 12500, 12500, 1012500, 987500,
        ?, ?, ?, ?, ?)
    `).run(orderId, productId, TEST_TREE_RULE, TEST_REFERRAL_DISTRIBUTION_POLICY, TEST_COMMISSION_DESTINATION_POLICY, currencyDefinition.minor_unit_precision, currencyDefinition.id);
  } else {
    db.query(`
      INSERT INTO orders (
        id, product_id, merchant_id, customer_user_id, customer_name, customer_phone,
        delivery_address, quantity, unit_price_minor, total_minor, currency,
        currency_minor_unit_precision, currency_definition_version_id, status
      ) VALUES (?, ?, 'aggregation-merchant', 'test-order-customer', 'Test Customer',
        '0000000000', 'Test Address', 1, 1000000, 1000000, ?, ?, ?, 'accepted')
    `).run(orderId, productId, sourceCurrency, currencyDefinition.minor_unit_precision, currencyDefinition.id);
  }

  db.query(`
    INSERT INTO commission_allocations (
      id, order_id, idempotency_key, currency, gross_minor, commission_minor,
      commission_rate_rule_version, project_share_minor, referral_share_minor,
      association_pool_minor, referral_tree_share_minor,
      transaction_referral_share_minor, rule_version, referral_channel_rule_version,
      referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
    ) VALUES (?, ?, ?, ?, 1000000, 25000, 'commission-rate-v2-250bp',
      12500, 10000, 2500, 5000, 5000,
      'commission-split-v2-50-20-20-10',
      'referral-channel-v2-full-share-to-sole-verified-path',
      'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')
  `).run(allocationId, orderId, `precision-allocation:${sourceId}`, sourceCurrency);

  db.query(`
    INSERT INTO referral_tree_rewards (
      id, allocation_id, order_id, beneficiary_user_id, child_user_id,
      depth_from_root, amount_minor, currency, rule_version, ancestry_snapshot,
      attribution_evidence, status, amount_tahawy
    ) VALUES (?, ?, ?, ?, ?, 1, 1000, ?, 'referral-tree-v1-parent-half-child',
      'test-ancestry', 'test-attribution', 'held', ?)
  `).run(sourceId, allocationId, orderId, row.account_user_id, childUserId, sourceCurrency, row.amount_tahawy);

  // EGP fixtures use the current immutable buyer-paid snapshot. Foreign-currency
  // rows model pre-policy historical evidence and bypass only the legacy snapshot gate.
  if (sourceCurrency === "EGP") {
    db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ? AND status = 'accepted'").run(orderId);
  } else {
    const guards = db.query(
      `SELECT name, sql FROM sqlite_master
       WHERE type='trigger' AND tbl_name='orders'
         AND name IN (
           'trg_orders_fulfillment_requires_buyer_commission_snapshot',
           'trg_fulfilled_order_requires_buyer_paid_snapshot'
         ) ORDER BY name`,
    ).all() as Array<{ name: string; sql: string }>;
    for (const guard of guards) db.exec(`DROP TRIGGER "${guard.name}"`);
    try {
      db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ? AND status = 'accepted'").run(orderId);
    } finally {
      for (const guard of guards) db.exec(guard.sql);
    }
  }
}

function claim(overrides: Record<string, string | null> = {}) {
  const id = overrides.id ?? "seed-referral-entitlement";
  return {
    id,
    account_user_id: "precision-context-user",
    entry_kind: "claim",
    route_choice: "swenetr_threshold",
    source_entitlement_type: "referral_tree_reward",
    source_entitlement_id: "source-entitlement-precision",
    amount_tahawy: "200000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    source_minor_digits: "2",
    source_fx_snapshot_id: null,
    source_fx_rule_version: null,
    source_fx_rate_source: null,
    source_fx_effective_at: null,
    source_fx_context: null,
    choice_confirmed_at: "2026-10-26T14:00:00Z",
    choice_policy_version: "tahawy-aggregation-choice-v1",
    idempotency_key: `aggregate:${id}`,
    compensates_entry_id: null,
    ...overrides,
  };
}

function insertClaim(id: string, overrides: Record<string, string | null> = {}) {
  const row = claim({ ...overrides, id });
  if (row.entry_kind === "claim" && row.source_entitlement_type === "referral_tree_reward") {
    const source = db.query("SELECT id FROM referral_tree_rewards WHERE id = ?").get(row.source_entitlement_id);
    if (!source) seedReferralEntitlement(row);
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
  seedApprovedEgpCurrencyFixture(db);
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES ('test-order-customer','Test Order Customer','test-order-customer@example.test','hash','salt','customer')").run();
  insertUser("precision-context-user");
});

afterEach(() => db.close());

describe("TAHAWY aggregation source precision integrity", () => {
  test("rejects claiming another account's existing referral entitlement", () => {
    insertUser("other-user");
    insertClaim("owned-source-claim");
    const sourceOwnedByPrecisionUser = claim({
      id: "unclaimed-other-source",
      source_entitlement_id: "source-entitlement-owned-by-precision-user",
    });
    seedReferralEntitlement(sourceOwnedByPrecisionUser);

    expect(() => insertClaim("wrong-owner-source-claim", {
      account_user_id: "other-user",
      source_entitlement_id: "source-entitlement-owned-by-precision-user",
      idempotency_key: "aggregate:wrong-owner-source-claim",
    })).toThrow(/must match an existing beneficiary-owned source entitlement|must preserve its exact source minor amount and currency/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 1 });
  });

  test("rejects a reversal that changes the original choice-confirmation timestamp", () => {
    insertClaim("choice-timestamp-claim");
    expect(() => insertClaim("choice-timestamp-reversal", {
      entry_kind: "reversal",
      compensates_entry_id: "choice-timestamp-claim",
      choice_confirmed_at: "2026-10-26T14:00:01Z",
      idempotency_key: "reverse:choice-timestamp-claim",
    })).toThrow(/must exactly compensate its original claim/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 1 });
  });

  test("rejects a reversal that changes the original choice policy version", () => {
    insertClaim("choice-policy-claim");
    expect(() => insertClaim("choice-policy-reversal", {
      entry_kind: "reversal",
      compensates_entry_id: "choice-policy-claim",
      choice_policy_version: "tahawy-aggregation-choice-v2",
      idempotency_key: "reverse:choice-policy-claim",
    })).toThrow(/must exactly compensate its original claim/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 1 });
  });

  test("rejects a reversal when source currency precision differs from its original claim", () => {
    insertClaim("precision-claim");
    expect(() => insertClaim("precision-reversal", {
      entry_kind: "reversal",
      compensates_entry_id: "precision-claim",
      source_minor_digits: "3",
      idempotency_key: "reverse:precision-claim",
    })).toThrow(/must exactly compensate its original claim/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 1 });
  });

  test("rejects a reversal whose FX evidence references a nonexistent rate snapshot", () => {
    insertClaim("fx-context-claim", {
      source_entitlement_id: "source-entitlement-fx-context",
      idempotency_key: "aggregate:fx-context-claim",
    });
    expect(() => insertClaim("fx-context-reversal", {
      entry_kind: "reversal",
      compensates_entry_id: "fx-context-claim",
      source_fx_snapshot_id: "missing-snapshot",
      source_fx_rule_version: "fx-minor-units-v1",
      source_fx_rate_source: "test",
      source_fx_effective_at: "2026-10-26T14:00:00Z",
      source_fx_context: "test-context",
      idempotency_key: "reverse:fx-context-claim",
    })).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 1 });
  });

  test("rejects claiming a referral entitlement after it is cancelled", () => {
    const sourceId = "cancelled-source-entitlement";
    const row = claim({
      source_entitlement_id: sourceId,
      idempotency_key: "aggregate:cancelled-source",
    });
    seedReferralEntitlement(row);
    db.query("UPDATE referral_tree_rewards SET status = 'cancelled' WHERE id = ?").run(sourceId);

    expect(() => insertClaim("cancelled-source-claim", {
      source_entitlement_id: sourceId,
      idempotency_key: "aggregate:cancelled-source-attempt",
    })).toThrow(/cannot claim a cancelled or reversed source entitlement|cannot claim a cancelled, reversed, or non-reserved source entitlement/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 0 });
  });

  test("rejects claiming a referral entitlement after it is reversed", () => {
    const sourceId = "reversed-source-entitlement";
    const row = claim({
      source_entitlement_id: sourceId,
      idempotency_key: "aggregate:reversed-source",
    });
    seedReferralEntitlement(row);
    db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = ?").run(sourceId);

    expect(() => insertClaim("reversed-source-claim", {
      source_entitlement_id: sourceId,
      idempotency_key: "aggregate:reversed-source-attempt",
    })).toThrow(/cannot claim a cancelled or reversed source entitlement|cannot claim a cancelled, reversed, or non-reserved source entitlement/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 0 });
  });


  test("requires a compensating ledger reversal before cancelling a claimed referral entitlement", () => {
    const sourceId = "claimed-referral-source-cancel";
    insertClaim("claimed-referral-source-cancel-claim", {
      source_entitlement_id: sourceId,
      idempotency_key: "aggregate:claimed-referral-source-cancel",
    });

    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status = 'cancelled' WHERE id = ?",
    ).run(sourceId)).toThrow(/requires a compensating reversal before source cancellation or reversal/);

    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id = ?",
    ).get(sourceId)).toEqual({ status: "held" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind = 'claim'",
    ).get()).toEqual({ count: 1 });
  });


  test("rejects a second compensating reversal for the same immutable claim", () => {
    const claimId = "single-reversal-claim";
    insertClaim(claimId, {
      source_entitlement_id: "single-reversal-source",
      idempotency_key: "aggregate:single-reversal-source",
    });
    insertClaim("single-reversal-first", {
      entry_kind: "reversal",
      source_entitlement_id: "single-reversal-source",
      compensates_entry_id: claimId,
      idempotency_key: "reverse:single-reversal-first",
    });

    expect(() => insertClaim("single-reversal-second", {
      entry_kind: "reversal",
      source_entitlement_id: "single-reversal-source",
      compensates_entry_id: claimId,
      idempotency_key: "reverse:single-reversal-second",
    })).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE compensates_entry_id = ? AND entry_kind = 'reversal'",
    ).get(claimId)).toEqual({ count: 1 });
  });

  test("allows an exact reversal replay only through its original idempotency key", () => {
    const claimId = "reversal-idempotency-claim";
    insertClaim(claimId, {
      source_entitlement_id: "reversal-idempotency-source",
      idempotency_key: "aggregate:reversal-idempotency-source",
    });
    const reversalId = "reversal-idempotency-entry";
    const reversal = {
      entry_kind: "reversal",
      source_entitlement_id: "reversal-idempotency-source",
      compensates_entry_id: claimId,
      idempotency_key: "reverse:reversal-idempotency-source",
    } as const;
    insertClaim(reversalId, reversal);

    expect(() => insertClaim("reversal-idempotency-replay-new-id", reversal)).toThrow();
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE compensates_entry_id = ? AND entry_kind = 'reversal'",
    ).get(claimId)).toEqual({ count: 1 });
  });

  test("allows referral source cancellation after an exact compensating reversal is recorded", () => {
    const sourceId = "compensated-referral-source";
    const claimId = "compensated-referral-claim";
    insertClaim(claimId, {
      source_entitlement_id: sourceId,
      idempotency_key: "aggregate:compensated-referral-source",
    });
    insertClaim("compensated-referral-reversal", {
      entry_kind: "reversal",
      source_entitlement_id: sourceId,
      idempotency_key: "reverse:compensated-referral-source",
      compensates_entry_id: claimId,
    });

    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status = 'cancelled' WHERE id = ?",
    ).run(sourceId)).not.toThrow();

    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id = ?",
    ).get(sourceId)).toEqual({ status: "cancelled" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind = 'reversal' AND compensates_entry_id = ?",
    ).get(claimId)).toEqual({ count: 1 });
  });


  test("terminal referral source states cannot be reopened", () => {
    const sourceId = "terminal-referral-source";
    seedReferralEntitlement(claim({
      source_entitlement_id: sourceId,
      idempotency_key: "seed:terminal-referral-source",
    }));

    db.query("UPDATE referral_tree_rewards SET status = 'cancelled' WHERE id = ?").run(sourceId);
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status = 'held' WHERE id = ?",
    ).run(sourceId)).toThrow(/terminal status is immutable/);
    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id = ?",
    ).get(sourceId)).toEqual({ status: "cancelled" });
  });


});
