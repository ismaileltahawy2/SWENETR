import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrationNames = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();

let db: Database;

function insertUser(id: string) {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.test`, "test-hash", "test-salt", "merchant");
}

function seedReferralEntitlement(row: ReturnType<typeof claim>) {
  const sourceId = row.source_entitlement_id;
  const orderId = `precision-order-${sourceId}`;
  const allocationId = `precision-allocation-${sourceId}`;
  const productId = `precision-product-${sourceId}`;
  const sourceCurrency = row.source_currency;
  const childUserId = row.account_user_id === "other-user" ? "precision-context-user" : "other-user";

  // Seed every referenced principal before product/order/reward rows to respect FKs.
  for (const userId of new Set(["aggregation-merchant", childUserId])) {
    db.query(`
      INSERT OR IGNORE INTO users (id,full_name,email,password_hash,password_salt,role)
      VALUES (?, ?, ?, 'test-hash', 'test-salt', 'merchant')
    `).run(userId, userId, `${userId}@example.test`);
  }

  db.query(`
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock)
    VALUES (?, 'aggregation-merchant', 'Precision Test Product', 1000000, ?, 10)
  `).run(productId, sourceCurrency);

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
  `).run(allocationId, orderId, `precision-allocation:${sourceId}`, sourceCurrency);

  db.query("UPDATE users SET role='merchant' WHERE id=?").run(row.account_user_id);
  db.query(`
    INSERT INTO referral_tree_rewards (
      id, allocation_id, order_id, beneficiary_user_id, child_user_id,
      depth_from_root, amount_minor, currency, rule_version, ancestry_snapshot,
      attribution_evidence, status, amount_tahawy
    ) VALUES (?, ?, ?, ?, ?, 1, 1000, ?, 'referral-tree-v1-parent-half-child',
      'test-ancestry', 'test-attribution', 'held', ?)
  `).run(sourceId, allocationId, orderId, row.account_user_id, childUserId, sourceCurrency, row.amount_tahawy);

  // Match production lifecycle: persist allocation and source entitlement before fulfillment.
  db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ? AND status = 'accepted'").run(orderId);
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
    // This suite characterizes the legacy 0079/0080 claim-compensation
    // contract in isolation. The later 0160 global fail-closed Referral Tree
    // transition guard is exercised against the complete migration chain in
    // commission-reserve-terminal-states.test.ts and the historical-tail test.
    if (name === "0160_fail_closed_referral_tree_terminal_transitions.sql") continue;
    const sql = readFileSync(join(migrationDirectory, name), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  insertUser("precision-context-user");
});

afterEach(() => db.close());

describe("TAHAWY aggregation source precision integrity", () => {
  test("rejects claiming another account's existing referral entitlement", () => {
    insertUser("other-user");
    insertClaim("owned-source-claim");

    const noReplace = db.query("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_aggregation_book_no_replace'").get() as { sql: string } | null;
    if (!noReplace?.sql) throw new Error("Missing TAHAWY aggregation no-replace guard");
    db.exec("DROP TRIGGER trg_tahawy_aggregation_book_no_replace");
    try {
      expect(() => insertClaim("wrong-owner-source-claim", {
        account_user_id: "other-user",
        source_entitlement_id: "source-entitlement-precision",
        idempotency_key: "aggregate:wrong-owner-source-claim",
      })).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
    } finally {
      db.exec(noReplace.sql);
    }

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
    })).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);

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
    })).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);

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
