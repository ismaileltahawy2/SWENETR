import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE tahawy_aggregation_compensation_cases (
      id TEXT PRIMARY KEY, claim_entry_id TEXT UNIQUE, idempotency_key TEXT UNIQUE
    );
    CREATE TABLE tahawy_aggregation_compensation_case_events (
      id TEXT PRIMARY KEY, case_id TEXT, sequence INTEGER,
      idempotency_key TEXT UNIQUE, UNIQUE(case_id,sequence)
    );
    CREATE TABLE tahawy_aggregation_compensation_approvals (
      id TEXT PRIMARY KEY, case_id TEXT UNIQUE, idempotency_key TEXT UNIQUE
    );
    CREATE TABLE tahawy_aggregation_compensation_return_entries (
      id TEXT PRIMARY KEY, claim_entry_id TEXT, instrument_kind TEXT,
      source_entitlement_type TEXT, source_entitlement_id TEXT,
      idempotency_key TEXT UNIQUE,
      UNIQUE(claim_entry_id,instrument_kind),
      UNIQUE(source_entitlement_type,source_entitlement_id,instrument_kind)
    );
  `);
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0275_tahawy_compensation_evidence_no_replace_guards.sql"), "utf8"));
});

afterEach(() => db.close());

describe("TAHAWY compensation evidence REPLACE protection", () => {
  test("blocks replacement through primary and business-unique keys", () => {
    db.query("INSERT INTO tahawy_aggregation_compensation_cases VALUES ('case-1','claim-1','case-key-1')").run();
    db.query("INSERT INTO tahawy_aggregation_compensation_case_events VALUES ('event-1','case-1',1,'event-key-1')").run();
    db.query("INSERT INTO tahawy_aggregation_compensation_approvals VALUES ('approval-1','case-1','approval-key-1')").run();
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_return_entries
      VALUES ('return-1','claim-1','tahawy_source_pool','referral_v3_tahawy_only_settlement_line','line-1','return-key-1')
    `).run();

    expect(() => db.query(`
      INSERT OR REPLACE INTO tahawy_aggregation_compensation_cases
      VALUES ('replacement-case','claim-1','replacement-case-key')
    `).run()).toThrow(/cannot be replaced/);

    expect(() => db.query(`
      INSERT OR REPLACE INTO tahawy_aggregation_compensation_case_events
      VALUES ('replacement-event','case-1',1,'replacement-event-key')
    `).run()).toThrow(/cannot be replaced/);

    expect(() => db.query(`
      INSERT OR REPLACE INTO tahawy_aggregation_compensation_approvals
      VALUES ('replacement-approval','case-1','replacement-approval-key')
    `).run()).toThrow(/cannot be replaced/);

    expect(() => db.query(`
      INSERT OR REPLACE INTO tahawy_aggregation_compensation_return_entries
      VALUES ('replacement-return','claim-1','tahawy_source_pool',
        'referral_v3_tahawy_only_settlement_line','line-1','replacement-return-key')
    `).run()).toThrow(/cannot be replaced/);

    expect(db.query("SELECT id,claim_entry_id FROM tahawy_aggregation_compensation_cases").all())
      .toEqual([{ id: "case-1", claim_entry_id: "claim-1" }]);
    expect(db.query("SELECT id,sequence FROM tahawy_aggregation_compensation_case_events").all())
      .toEqual([{ id: "event-1", sequence: 1 }]);
    expect(db.query("SELECT id,case_id FROM tahawy_aggregation_compensation_approvals").all())
      .toEqual([{ id: "approval-1", case_id: "case-1" }]);
    expect(db.query("SELECT id,source_entitlement_id FROM tahawy_aggregation_compensation_return_entries").all())
      .toEqual([{ id: "return-1", source_entitlement_id: "line-1" }]);
  });
});
