import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE tahawy_aggregation_compensation_cases (
      id TEXT PRIMARY KEY, claim_entry_id TEXT, requester_user_id TEXT,
      amount_minor INTEGER, amount_tahawy TEXT, source_entitlement_type TEXT,
      source_entitlement_id TEXT, beneficiary_user_id TEXT, hold_line_id TEXT,
      source_mechanism_tahawy TEXT, source_mechanism_minor TEXT
    );
    CREATE TABLE tahawy_aggregation_compensation_approvals (
      id TEXT PRIMARY KEY, case_id TEXT, approver_user_id TEXT
    );
    CREATE TABLE tahawy_aggregation_book_entries (
      id TEXT PRIMARY KEY, entry_kind TEXT, compensates_entry_id TEXT
    );
    CREATE TABLE tahawy_aggregation_compensation_case_events (
      id TEXT PRIMARY KEY, case_id TEXT, event_type TEXT, actor_user_id TEXT
    );
    CREATE TABLE tahawy_aggregation_compensation_return_entries (
      id TEXT PRIMARY KEY, case_id TEXT, approval_id TEXT, claim_entry_id TEXT,
      reversal_entry_id TEXT, instrument_kind TEXT, amount_minor INTEGER,
      amount_tahawy TEXT, source_entitlement_type TEXT, source_entitlement_id TEXT,
      beneficiary_user_id TEXT, hold_line_id TEXT, source_mechanism TEXT
    );
  `);
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0255_tahawy_compensation_completion_requires_all_legs.sql"), "utf8"));
});

afterEach(() => db.close());

function seedCase(amountMinor: number) {
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_cases
      (id,claim_entry_id,requester_user_id,amount_minor,amount_tahawy,
       source_entitlement_type,source_entitlement_id,beneficiary_user_id,
       hold_line_id,source_mechanism_tahawy,source_mechanism_minor)
    VALUES ('case-1','claim-1','beneficiary',?,'700',
      'referral_v3_settlement_line','line-1','beneficiary',
      'hold-line-1','vertical','horizontal')
  `).run(amountMinor);
  db.query("INSERT INTO tahawy_aggregation_compensation_approvals VALUES ('approval-1','case-1','owner')").run();
  db.query("INSERT INTO tahawy_aggregation_book_entries VALUES ('claim-1','claim',NULL)").run();
  db.query("INSERT INTO tahawy_aggregation_book_entries VALUES ('reversal-1','reversal','claim-1')").run();
  db.query("INSERT INTO tahawy_aggregation_compensation_case_events VALUES ('approved-1','case-1','approved','owner')").run();
}

function addLeg(kind: "cash_entitlement" | "tahawy_source_pool") {
  const cash = kind === "cash_entitlement";
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_return_entries
      (id,case_id,approval_id,claim_entry_id,reversal_entry_id,instrument_kind,
       amount_minor,amount_tahawy,source_entitlement_type,source_entitlement_id,
       beneficiary_user_id,hold_line_id,source_mechanism)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    `return-${kind}`,"case-1","approval-1","claim-1","reversal-1",kind,
    cash ? 250 : null,cash ? null : "700","referral_v3_settlement_line",
    "line-1","beneficiary","hold-line-1",cash ? "horizontal" : "vertical",
  );
}

function complete() {
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_case_events
      (id,case_id,event_type,actor_user_id)
    VALUES ('completed-1','case-1','completed','owner')
  `).run();
}

describe("TAHAWY compensation completion legs", () => {
  test("requires both exact positive legs for a cash-backed line", () => {
    seedCase(250);
    addLeg("tahawy_source_pool");
    expect(() => complete()).toThrow(/every positive return leg/);
    addLeg("cash_entitlement");
    expect(() => complete()).not.toThrow();
  });

  test("requires the TAHAWY leg for a cashless or zero-cash line and rejects cash", () => {
    seedCase(0);
    addLeg("tahawy_source_pool");
    expect(() => complete()).not.toThrow();
  });

  test("rejects completion when the reversal is missing", () => {
    seedCase(250);
    addLeg("tahawy_source_pool");
    addLeg("cash_entitlement");
    db.query("DELETE FROM tahawy_aggregation_book_entries WHERE id='reversal-1'").run();
    expect(() => complete()).toThrow(/every positive return leg/);
  });
});
