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
  ).run(id, id, `${id}@example.test`, "test-hash", "test-salt", "customer");
}

function insertClaim(id: string, overrides: Record<string, string | null> = {}) {
  const row = {
    id,
    account_user_id: "precision-context-user",
    entry_kind: "claim",
    route_choice: "swenetr_threshold",
    source_entitlement_type: "referral_tree_reward",
    source_entitlement_id: "source-entitlement-precision",
    amount_tahawy: "200000",
    source_amount_minor: null,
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
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  insertUser("precision-context-user");
});

afterEach(() => db.close());

describe("TAHAWY aggregation source precision integrity", () => {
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
});
