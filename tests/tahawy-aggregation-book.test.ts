import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrationNames = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();
let db: Database;

describe("migration inventory", () => {
  test("orders SQL migrations by numeric prefix and filename while allowing duplicate prefixes", () => {
    const ordered = [...migrationNames].sort((left, right) => {
      const leftVersion = Number(left.match(/^(\d+)_/)?.[1]);
      const rightVersion = Number(right.match(/^(\d+)_/)?.[1]);
      if (leftVersion !== rightVersion) return leftVersion - rightVersion;
      return left < right ? -1 : left > right ? 1 : 0;
    });

    expect(migrationNames).toEqual(ordered);
    expect(new Set(migrationNames).size).toBe(migrationNames.length);
  });
});

function insertUser(id: string, role: "customer" | "merchant" | "supplier" = "merchant") {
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
  db.query("UPDATE users SET role='merchant' WHERE id=?").run(row.account_user_id);

  db.query(`
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock)
    VALUES (?, 'aggregation-merchant', 'Test Product', 1000000, ?, 10)
  `).run(productId, sourceCurrency);
  const childUserId = row.account_user_id === "other-user" ? "aggregation-user" : "other-user";

  db.query(`
    INSERT INTO orders (
      id, product_id, merchant_id, customer_name, customer_phone,
      delivery_address, quantity, unit_price_minor, total_minor, currency, status
    ) VALUES (?, ?, 'aggregation-merchant', 'Test Customer',
      '0000000000', 'Test Address', 1, 1000000, 1000000, ?, 'accepted')
  `).run(orderId, productId, sourceCurrency);

  db.query(`
    INSERT INTO commission_allocations (
      id, order_id, idempotency_key, currency, gross_minor, commission_minor,
      project_share_minor, referral_share_minor, association_pool_minor,
      referral_tree_share_minor, transaction_referral_share_minor, rule_version,
      commission_rate_basis_points, commission_rate_version
    ) VALUES (?, ?, ?, ?, 1000000, 25000, 12500, 10000, 2500, 5000, 5000,
      'commission-split-v2-50-20-20-10', 250, 'commission-rate-v2-250bp')
  `).run(allocationId, orderId, `allocation:${sourceId}`, sourceCurrency);
  db.query("UPDATE orders SET status=? WHERE id=?").run(orderStatus, orderId);

  db.query(`
    INSERT INTO referral_tree_rewards (
      id, allocation_id, order_id, beneficiary_user_id, child_user_id,
      depth_from_root, amount_minor, currency, source_minor_digits, rule_version, ancestry_snapshot,
      attribution_evidence, status, amount_tahawy
    ) VALUES (?, ?, ?, ?, ?, 1, 1000, ?, 2, 'referral-tree-v1-parent-half-child',
      'test-ancestry', 'test-attribution', 'held', ?)
  `).run(sourceId, allocationId, orderId, row.account_user_id, childUserId, sourceCurrency, row.amount_tahawy);
}

function seedAssociationEntitlement(sourceId: string, beneficiaryUserId = "association-beneficiary") {
  insertUser(beneficiaryUserId, "merchant");
  db.query(`
    INSERT INTO canonical_product_identities (
      id, brand, model, condition, canonical_key, verification_status, verified_at
    ) VALUES ('association-canonical', 'Test', 'Association Model', 'new',
      'association-test-model-new', 'verified', '2026-10-26T00:00:00Z')
  `).run();
  db.query(`
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
    VALUES ('association-sold-product', 'aggregation-merchant', 'Association Sale', 1000000, 'EGP', 10, 'association-canonical')
  `).run();
  db.query(`
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
    VALUES ('association-match-product', ?, 'Matching Association Product', 1000000, 'EGP', 10, 'association-canonical')
  `).run(beneficiaryUserId);
  db.query(`
    INSERT INTO orders (
      id, product_id, merchant_id, customer_name, customer_phone,
      delivery_address, quantity, unit_price_minor, total_minor, currency,
      status, canonical_product_id
    ) VALUES ('association-source-order', 'association-sold-product',
      'aggregation-merchant', 'Test Customer', '0000000000', 'Test Address',
      1, 1000000, 1000000, 'EGP', 'accepted', 'association-canonical')
  `).run();
  db.query(`
    INSERT INTO commission_allocations (
      id, order_id, idempotency_key, currency, gross_minor, commission_minor,
      project_share_minor, referral_share_minor, association_pool_minor,
      referral_tree_share_minor, transaction_referral_share_minor,
      commission_tahawy, project_share_tahawy, referral_tree_share_tahawy,
      transaction_referral_share_tahawy, association_share_tahawy,
      tahawy_rule_version, rule_version, commission_rate_basis_points, commission_rate_version
    ) VALUES ('association-source-allocation', 'association-source-order',
      'association-source-allocation-key', 'EGP', 1000000, 25000, 12500, 10000,
      2500, 5000, 5000, '25000', '12500', '5000', '5000', '2500',
      'tahawy-v1', 'commission-split-v2-50-20-20-10', 250, 'commission-rate-v2-250bp')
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
        status, canonical_product_id
      ) VALUES (?, 'association-match-product', ?, 'Test Customer',
        '0000000000', 'Test Address', 1, 1000000, 1000000, 'EGP',
        'accepted', 'association-canonical')
    `).run(saleOrderId, beneficiaryUserId);
    db.query(`
      INSERT INTO commission_allocations (
        id, order_id, idempotency_key, currency, gross_minor, commission_minor,
        project_share_minor, referral_share_minor, association_pool_minor,
        commission_rate_basis_points, commission_rate_version
      ) VALUES (?, ?, ?, 'EGP', 1000000, 25000, 12500, 10000, 2500, 250, 'commission-rate-v2-250bp')
    `).run(saleAllocationId, saleOrderId, `commission:${saleOrderId}`);
    db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ?").run(saleOrderId);
  }

  db.query(`
    INSERT INTO association_pool_rewards (
      id, allocation_id, order_id, merchant_id, matched_product_id,
      amount_minor, currency, source_minor_digits, status, eligibility_snapshot
    ) VALUES (?, 'association-source-allocation', 'association-source-order',
      ?, 'association-match-product', 1000, 'EGP', 2, 'held', 'verified-product-and-membership')
  `).run("association-legacy-reward-" + sourceId, beneficiaryUserId);
  db.query(`
    INSERT INTO association_reward_tahawy (
      id, allocation_id, order_id, merchant_id, matched_product_id,
      amount_tahawy, currency, source_minor_digits, rule_version, eligibility_snapshot, status
    ) VALUES (?, 'association-source-allocation', 'association-source-order',
      ?, 'association-match-product', '1000', 'EGP', 2,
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
    // This suite exercises the TAHAWY aggregation book and legacy 0079/0080
    // source-state rules, including fixtures that must create a historical
    // terminal source. The later 0160 blanket fail-closed Referral Tree
    // transition guard is tested against the full chain in dedicated suites.
    if (name === "0160_fail_closed_referral_tree_terminal_transitions.sql") continue;
    const sql = readFileSync(join(migrationDirectory, name), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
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

  test("rejects TAHAWY aggregation claims for customer accounts at the database boundary", () => {
    seedReferralEntitlement(claim());
    db.query("UPDATE users SET role='customer' WHERE id=?").run("aggregation-user");

    expect(() => insertEntry(claim(), false)).toThrow(/requires merchant account/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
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
    expect(() => insertEntry(claim(), false)).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("requires an existing source entitlement owned by the claiming account with the exact amount", () => {
    insertEntry(claim());
    expect(() => insertEntry(claim({
      id: "aggregation-claim-wrong-owner",
      account_user_id: "other-user",
      idempotency_key: "aggregate:wrong-owner",
    }), false)).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-wrong-amount",
      amount_tahawy: "200001",
      idempotency_key: "aggregate:wrong-amount",
    }), false)).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-missing-source",
      source_entitlement_id: "missing-entitlement",
      idempotency_key: "aggregate:missing-entitlement",
    }), false)).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-wrong-currency",
      source_currency: "USD",
      idempotency_key: "aggregate:wrong-currency",
    }), false)).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
    expect(() => insertEntry(claim({
      id: "aggregation-claim-missing-association-source",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: "missing-association-entitlement",
      idempotency_key: "aggregate:missing-association-entitlement",
    }), false)).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 1 });
  });

  test("rejects cancelled or reversed source entitlements", () => {
    seedReferralEntitlement(claim());
    db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'source-entitlement-1'").run();
    expect(() => insertEntry(claim(), false)).toThrow(
      /TAHAWY aggregation claim requires exact held source beneficiary/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries").get())
      .toEqual({ count: 0 });
  });

  test("rejects a reversed Association reward as an aggregation source", () => {
    seedAssociationEntitlement("association-source-reward");
    const guard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_tahawy_no_unpaired_reversal'",
    ).get() as { sql: string } | null;
    if (!guard?.sql) throw new Error("Missing paired Association reversal guard");
    db.exec("DROP TRIGGER trg_association_tahawy_no_unpaired_reversal");
    try {
      db.query("UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = 'association-source-reward'").run();
    } finally {
      db.exec(guard.sql);
    }
    expect(() => insertEntry(claim({
      id: "association-reversed-claim",
      account_user_id: "association-beneficiary",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: "association-source-reward",
      amount_tahawy: "1000",
      idempotency_key: "aggregate:association-reversed",
    }), false)).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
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
      "UPDATE tahawy_aggregation_book_entries SET source_currency = 'USD' WHERE id = 'aggregation-claim-1'",
    ).run()).toThrow();
    expect(() => db.query(
      "UPDATE tahawy_aggregation_book_entries SET source_minor_digits = 3 WHERE id = 'aggregation-claim-1'",
    ).run()).toThrow();
    expect(db.query(
      "SELECT amount_tahawy, source_currency, source_minor_digits FROM tahawy_aggregation_book_entries WHERE id = 'aggregation-claim-1'",
    ).get()).toEqual({
      amount_tahawy: "200000",
      source_currency: "EGP",
      source_minor_digits: 2,
    });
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

  test("requires reversal FX evidence to exactly match the original claim", () => {
    db.query(`
      INSERT INTO exchange_rate_snapshots
        (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "aggregation-fx-snapshot",
      "USD",
      "EGP",
      5_000_000_000,
      100_000_000,
      "approved-test-source",
      "2026-10-26T05:00:00Z",
      "2026-10-26T05:01:00Z",
    );

    insertEntry(claim({
      id: "aggregation-fx-claim",
      source_entitlement_id: "source-entitlement-fx",
      amount_tahawy: "200000",
      source_amount_minor: "1000",
      source_currency: "USD",
      source_fx_snapshot_id: "aggregation-fx-snapshot",
      source_fx_rule_version: "fx-minor-units-v1",
      source_fx_rate_source: "approved-test-source",
      source_fx_effective_at: "2026-10-26T05:00:00Z",
      source_fx_context: "USD/EGP:reporting",
      idempotency_key: "aggregate:source-entitlement-fx",
    }));

    expect(() => insertEntry(claim({
      id: "aggregation-fx-source-currency-mismatch",
      source_entitlement_id: "source-entitlement-fx-mismatch",
      amount_tahawy: "200000",
      source_amount_minor: "1000",
      source_currency: "EGP",
      source_fx_snapshot_id: "aggregation-fx-snapshot",
      source_fx_rule_version: "fx-minor-units-v1",
      source_fx_rate_source: "approved-test-source",
      source_fx_effective_at: "2026-10-26T05:00:00Z",
      source_fx_context: "USD/EGP:reporting",
      idempotency_key: "aggregate:source-entitlement-fx-mismatch",
    }))).toThrow(/must match its source currency and snapshot metadata/);
    expect(() => insertEntry(claim({
      id: "aggregation-fx-rate-source-mismatch",
      source_entitlement_id: "source-entitlement-fx-source-mismatch",
      amount_tahawy: "200000",
      source_amount_minor: "1000",
      source_currency: "USD",
      source_fx_snapshot_id: "aggregation-fx-snapshot",
      source_fx_rule_version: "fx-minor-units-v1",
      source_fx_rate_source: "different-source",
      source_fx_effective_at: "2026-10-26T05:00:00Z",
      source_fx_context: "USD/EGP:reporting",
      idempotency_key: "aggregate:source-entitlement-fx-source-mismatch",
    }))).toThrow(/must match its source currency and snapshot metadata/);
    expect(() => insertEntry(claim({
      id: "aggregation-fx-effective-time-mismatch",
      source_entitlement_id: "source-entitlement-fx-time-mismatch",
      amount_tahawy: "200000",
      source_amount_minor: "1000",
      source_currency: "USD",
      source_fx_snapshot_id: "aggregation-fx-snapshot",
      source_fx_rule_version: "fx-minor-units-v1",
      source_fx_rate_source: "approved-test-source",
      source_fx_effective_at: "2026-10-26T06:00:00Z",
      source_fx_context: "USD/EGP:reporting",
      idempotency_key: "aggregate:source-entitlement-fx-time-mismatch",
    }))).toThrow(/must match its source currency and snapshot metadata/);

    expect(() => insertEntry(claim({
      id: "aggregation-fx-reversal-wrong-context",
      entry_kind: "reversal",
      compensates_entry_id: "aggregation-fx-claim",
      source_entitlement_id: "source-entitlement-fx",
      amount_tahawy: "200000",
      source_amount_minor: "1000",
      source_currency: "USD",
      source_fx_snapshot_id: "aggregation-fx-snapshot",
      source_fx_rule_version: "fx-minor-units-v1",
      source_fx_rate_source: "approved-test-source",
      source_fx_effective_at: "2026-10-26T05:00:00Z",
      source_fx_context: "USD/EGP:settlement",
      idempotency_key: "reverse:aggregation-fx-claim",
    }))).toThrow(/must exactly compensate its original claim/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries",
    ).get()).toEqual({ count: 1 });
  });

  test("enforces unique idempotency keys", () => {
    insertEntry(claim());
    expect(() => insertEntry(claim({
      id: "aggregation-claim-duplicate-key",
      source_entitlement_id: "source-entitlement-2",
      idempotency_key: "aggregate:source-entitlement-1",
    }))).toThrow();
  });

  test("blocks an unclaimed Association TAHAWY reversal and preserves both held projections", () => {
    const sourceId = "reversed-association-source";
    seedAssociationEntitlement(sourceId);

    expect(() => db.query(
      "UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = ?",
    ).run(sourceId)).toThrow(/requires paired minor-unit and TAHAWY reconciliation controls/);

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id = ?",
    ).get(sourceId)).toEqual({ status: "held" });
    expect(db.query(
      "SELECT status FROM association_pool_rewards WHERE id = ?",
    ).get("association-legacy-reward-" + sourceId)).toEqual({ status: "held" });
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
    ).run("claimed-association-source")).toThrow();

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id = ?",
    ).get("claimed-association-source")).toEqual({ status: "held" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind = 'claim'",
    ).get()).toEqual({ count: 1 });
  });


  test("blocks Association TAHAWY reversal even after claim compensation until both projections have paired controls", () => {
    const sourceId = "compensated-association-source";
    const claimId = "compensated-association-claim";
    const minorRewardId = "association-legacy-reward-" + sourceId;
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

    expect(() => db.transaction(() => {
      insertEntry({
        ...original,
        id: "compensated-association-reversal",
        entry_kind: "reversal",
        idempotency_key: "reverse:compensated-association-source",
        compensates_entry_id: claimId,
      }, false);
      db.query(
        "UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = ?",
      ).run(sourceId);
    })()).toThrow(/requires paired minor-unit and TAHAWY reconciliation controls/);

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id = ?",
    ).get(sourceId)).toEqual({ status: "held" });
    expect(db.query(
      "SELECT status FROM association_pool_rewards WHERE id = ?",
    ).get(minorRewardId)).toEqual({ status: "held" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind = 'reversal' AND compensates_entry_id = ?",
    ).get(claimId)).toEqual({ count: 0 });
  });

  test("0157 preserves an already-terminal historical Association TAHAWY row without rewriting its paired pool projection", () => {
    const sourceId = "historical-divergent-association-source";
    const minorRewardId = "association-legacy-reward-" + sourceId;
    seedAssociationEntitlement(sourceId);

    // Model a terminal row that predates 0157. Drop only the new guard so the
    // fixture can represent that historical state; retain the 0080 terminal
    // immutability trigger and all source/ledger rows.
    db.query("DROP TRIGGER trg_association_tahawy_no_unpaired_reversal").run();
    db.query("UPDATE association_reward_tahawy SET status='reversed' WHERE id=?").run(sourceId);

    // Reinstall the current guard after the historical state exists.
    db.exec(readFileSync(join(migrationDirectory, "0157_association_tahawy_reversal_requires_paired_controls.sql"), "utf8"));

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id=?",
    ).get(sourceId)).toEqual({ status: "reversed" });
    expect(db.query(
      "SELECT status FROM association_pool_rewards WHERE id=?",
    ).get(minorRewardId)).toEqual({ status: "held" });

    // The migration is intentionally fail-closed for new transitions, not a
    // historical backfill. Existing terminal history remains immutable.
    expect(() => db.query(
      "UPDATE association_reward_tahawy SET status='held' WHERE id=?",
    ).run(sourceId)).toThrow(/terminal status is immutable/);
    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id=?",
    ).get(sourceId)).toEqual({ status: "reversed" });
    expect(db.query(
      "SELECT status FROM association_pool_rewards WHERE id=?",
    ).get(minorRewardId)).toEqual({ status: "held" });
  });

});


test("0164 rejects INSERT OR REPLACE for TAHAWY aggregation claims and compensations", () => {
  db.exec("PRAGMA recursive_triggers = OFF");
  const original = claim();
  insertEntry(original);

  expect(() => db.query(`INSERT OR REPLACE INTO tahawy_aggregation_book_entries
    SELECT 'aggregation-claim-replacement',account_user_id,entry_kind,route_choice,
      source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,
      source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,
      source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,
      choice_policy_version,idempotency_key,compensates_entry_id,created_at
    FROM tahawy_aggregation_book_entries WHERE id='aggregation-claim-1'`).run())
    .toThrow(/TAHAWY aggregation entry identities cannot be replaced/);

  expect(() => db.query(`INSERT OR REPLACE INTO tahawy_aggregation_book_entries
    SELECT id,account_user_id,entry_kind,route_choice,source_entitlement_type,
      source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
      source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,
      source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,
      choice_policy_version,idempotency_key,compensates_entry_id,created_at
    FROM tahawy_aggregation_book_entries WHERE id='aggregation-claim-1'`).run())
    .toThrow(/TAHAWY aggregation entry identities cannot be replaced/);

  const reversal = claim({
    id: "aggregation-reversal-1",
    entry_kind: "reversal",
    idempotency_key: "aggregate:source-entitlement-1:reversal",
    compensates_entry_id: original.id,
  });
  insertEntry(reversal, false);

  expect(() => db.query(`INSERT OR REPLACE INTO tahawy_aggregation_book_entries
    SELECT 'aggregation-reversal-replacement',account_user_id,entry_kind,route_choice,
      source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,
      source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,
      source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,
      choice_policy_version,idempotency_key,compensates_entry_id,created_at
    FROM tahawy_aggregation_book_entries WHERE id='aggregation-reversal-1'`).run())
    .toThrow(/TAHAWY aggregation entry identities cannot be replaced/);

  expect(db.query("SELECT id,entry_kind,amount_tahawy FROM tahawy_aggregation_book_entries ORDER BY id").all())
    .toEqual([
      { id: "aggregation-claim-1", entry_kind: "claim", amount_tahawy: "200000" },
      { id: "aggregation-reversal-1", entry_kind: "reversal", amount_tahawy: "200000" },
    ]);
});


test("0181 binds Association TAHAWY claims to the exact held minor-unit projection", () => {
  const sourceId = "association-claim-paired-lock";
  const minorRewardId = "association-legacy-reward-" + sourceId;
  seedAssociationEntitlement(sourceId);

  const associationClaim = claim({
    id: "association-claim-paired-lock-entry",
    account_user_id: "association-beneficiary",
    source_entitlement_type: "association_reward_tahawy",
    source_entitlement_id: sourceId,
    amount_tahawy: "1000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    idempotency_key: "aggregate:association-claim-paired-lock",
  });
  insertEntry(associationClaim, false);

  expect(db.query(
    "SELECT entry_kind,source_entitlement_id,amount_tahawy,source_amount_minor FROM tahawy_aggregation_book_entries WHERE id=?",
  ).get(associationClaim.id)).toEqual({
    entry_kind: "claim",
    source_entitlement_id: sourceId,
    amount_tahawy: "1000",
    source_amount_minor: "1000",
  });

  // The paired minor-unit leg is part of the claim's reservation, not a
  // separately mutable destination. Even a non-terminal status change is blocked.
  expect(() => db.query(
    "UPDATE association_pool_rewards SET status='pending' WHERE id=?",
  ).run(minorRewardId)).toThrow(/reserved by an active TAHAWY aggregation claim/);
  expect(db.query(
    "SELECT status FROM association_pool_rewards WHERE id=?",
  ).get(minorRewardId)).toEqual({ status: "held" });
});

test("0181 rejects Association claims when the paired minor-unit projection is not held or does not match", () => {
  const sourceId = "association-claim-paired-not-held";
  const minorRewardId = "association-legacy-reward-" + sourceId;
  seedAssociationEntitlement(sourceId);

  db.query("UPDATE association_pool_rewards SET status='pending' WHERE id=?").run(minorRewardId);
  const associationClaim = claim({
    id: "association-claim-paired-not-held-entry",
    account_user_id: "association-beneficiary",
    source_entitlement_type: "association_reward_tahawy",
    source_entitlement_id: sourceId,
    amount_tahawy: "1000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    idempotency_key: "aggregate:association-claim-paired-not-held",
  });
  expect(() => insertEntry(associationClaim, false)).toThrow(
    /exact held paired minor-unit projection/,
  );

  expect(() => insertEntry({
    ...associationClaim,
    id: "association-claim-paired-wrong-amount",
    amount_tahawy: "1001",
    source_amount_minor: "1001",
    idempotency_key: "aggregate:association-claim-paired-wrong-amount",
  }, false)).toThrow(/exact held paired minor-unit projection/);
  expect(db.query(
    "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind='claim'",
  ).get()).toEqual({ count: 0 });
});


test("0182 requires Referral Tree aggregation claims to match the exact held source snapshot", () => {
  const source = claim({
    id: "referral-exact-source-fixture",
    source_entitlement_id: "referral-exact-source",
    amount_tahawy: "200000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    idempotency_key: "aggregate:referral-exact-source-fixture",
  });
  seedReferralEntitlement(source);

  const valid = {
    ...source,
    id: "referral-exact-source-valid-claim",
    idempotency_key: "aggregate:referral-exact-source-valid-claim",
  };
  insertEntry(valid, false);

  const mismatches = [
    { amount_tahawy: "200001" },
    { source_amount_minor: "1001" },
    { source_currency: "USD" },
    { source_minor_digits: 3 },
  ] as const;
  for (const [index, mutation] of mismatches.entries()) {
    expect(() => insertEntry({
      ...source,
      ...mutation,
      id: `referral-exact-source-invalid-${index}`,
      idempotency_key: `aggregate:referral-exact-source-invalid-${index}`,
    }, false)).toThrow(/must match its exact held source snapshot/);
  }

  expect(db.query(
    "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_id='referral-exact-source'",
  ).get()).toEqual({ count: 1 });
});


test("0181 keeps the Association paired projection locked even after a TAHAWY claim reversal", () => {
  const sourceId = "association-claim-reversed-paired-lock";
  const minorRewardId = "association-legacy-reward-" + sourceId;
  seedAssociationEntitlement(sourceId);
  const original = claim({
    id: "association-claim-reversed-paired-lock-entry",
    account_user_id: "association-beneficiary",
    source_entitlement_type: "association_reward_tahawy",
    source_entitlement_id: sourceId,
    amount_tahawy: "1000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    idempotency_key: "aggregate:association-claim-reversed-paired-lock",
  });
  insertEntry(original, false);
  insertEntry({
    ...original,
    id: "association-claim-reversed-paired-lock-reversal",
    entry_kind: "reversal",
    idempotency_key: "aggregate:association-claim-reversed-paired-lock:reversal",
    compensates_entry_id: original.id,
  }, false);

  // A TAHAWY-book reversal alone is not the paired-projection compensation
  // workflow required by 0157. The minor-unit row remains reserved.
  expect(() => db.query(
    "UPDATE association_pool_rewards SET status='pending' WHERE id=?",
  ).run(minorRewardId)).toThrow(/reserved by a TAHAWY aggregation claim/);
  expect(db.query(
    "SELECT status FROM association_pool_rewards WHERE id=?",
  ).get(minorRewardId)).toEqual({ status: "held" });
});


test("0183 rejects claims against legacy sources without a source-time precision snapshot", () => {
  const source = claim({
    id: "legacy-source-precision-claim",
    source_entitlement_id: "legacy-source-precision",
    idempotency_key: "aggregate:legacy-source-precision",
  });
  seedReferralEntitlement(source);
  db.query("DROP TRIGGER trg_referral_tree_reward_precision_immutable").run();
  db.query("UPDATE referral_tree_rewards SET source_minor_digits=NULL WHERE id=?")
    .run(source.source_entitlement_id);

  expect(() => insertEntry(source, false)).toThrow(
    /must match its exact held source snapshot/,
  );
  expect(db.query(
    "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_id=?",
  ).get(source.source_entitlement_id)).toEqual({ count: 0 });
});

test("0183 keeps source-time precision immutable on both TAHAWY source families", () => {
  const referral = claim({
    id: "precision-immutable-referral-claim",
    source_entitlement_id: "precision-immutable-referral",
    idempotency_key: "aggregate:precision-immutable-referral",
  });
  seedReferralEntitlement(referral);
  expect(() => db.query(
    "UPDATE referral_tree_rewards SET source_minor_digits=3 WHERE id=?",
  ).run(referral.source_entitlement_id)).toThrow(/source-time currency precision is immutable/);

  seedAssociationEntitlement("precision-immutable-association");
  expect(() => db.query(
    "UPDATE association_reward_tahawy SET source_minor_digits=3 WHERE id=?",
  ).run("precision-immutable-association")).toThrow(/source-time currency precision is immutable/);
  expect(() => db.query(
    "UPDATE association_pool_rewards SET source_minor_digits=3 WHERE id=?",
  ).run("association-legacy-reward-precision-immutable-association")).toThrow(/source-time currency precision is immutable/);
});


test("0181 rejects Association claims with a different source-time currency precision", () => {
  const sourceId = "association-claim-wrong-precision";
  seedAssociationEntitlement(sourceId);
  const associationClaim = claim({
    id: "association-claim-wrong-precision-entry",
    account_user_id: "association-beneficiary",
    source_entitlement_type: "association_reward_tahawy",
    source_entitlement_id: sourceId,
    amount_tahawy: "1000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    source_minor_digits: "3",
    idempotency_key: "aggregate:association-claim-wrong-precision",
  });
  expect(() => insertEntry(associationClaim, false)).toThrow(
    /exact held paired minor-unit projection/,
  );
  expect(db.query(
    "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_id=?",
  ).get(sourceId)).toEqual({ count: 0 });
});


test("0181 rejects Association claims when the paired minor-unit precision differs from the TAHAWY source", () => {
  const sourceId = "association-claim-paired-precision-mismatch";
  seedAssociationEntitlement(sourceId);
  const pairId = "association-legacy-reward-" + sourceId;
  db.query("DROP TRIGGER trg_association_pool_reward_precision_immutable").run();
  db.query("UPDATE association_pool_rewards SET source_minor_digits=3 WHERE id=?").run(pairId);

  const associationClaim = claim({
    id: "association-claim-paired-precision-mismatch-entry",
    account_user_id: "association-beneficiary",
    source_entitlement_type: "association_reward_tahawy",
    source_entitlement_id: sourceId,
    amount_tahawy: "1000",
    source_amount_minor: "1000",
    source_currency: "EGP",
    source_minor_digits: "2",
    idempotency_key: "aggregate:association-claim-paired-precision-mismatch",
  });
  expect(() => insertEntry(associationClaim, false)).toThrow(
    /exact held paired minor-unit projection/,
  );
  expect(db.query(
    "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_id=?",
  ).get(sourceId)).toEqual({ count: 0 });
});
