import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE commission_referral_v3_policy_enrollments (
      id TEXT PRIMARY KEY, allocation_id TEXT UNIQUE, order_id TEXT UNIQUE,
      idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_referral_v3_evidence_snapshots (
      id TEXT PRIMARY KEY, enrollment_id TEXT UNIQUE, allocation_id TEXT UNIQUE,
      order_id TEXT UNIQUE, idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_referral_v3_settlements (
      id TEXT PRIMARY KEY, enrollment_id TEXT UNIQUE, evidence_snapshot_id TEXT UNIQUE,
      reserve_id TEXT UNIQUE, allocation_id TEXT UNIQUE, order_id TEXT UNIQUE,
      idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_referral_v3_pool_transfers (
      id TEXT PRIMARY KEY, settlement_id TEXT, source_mechanism TEXT,
      idempotency_key TEXT UNIQUE, UNIQUE(settlement_id,source_mechanism)
    );
    CREATE TABLE commission_referral_v3_settlement_lines (
      id TEXT PRIMARY KEY, settlement_id TEXT, idempotency_key TEXT UNIQUE,
      UNIQUE(settlement_id,idempotency_key)
    );
  `);
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0276_referral_v3_tahawy_evidence_no_replace_guards.sql"), "utf8"));
});

afterEach(() => db.close());

describe("referral V3 evidence REPLACE protection", () => {
  test("rejects replacement collisions on each immutable evidence ledger", () => {
    db.query("INSERT INTO commission_referral_v3_policy_enrollments VALUES ('enrollment-1','allocation-1','order-1','enrollment-key-1')").run();
    db.query("INSERT INTO commission_referral_v3_evidence_snapshots VALUES ('snapshot-1','enrollment-1','allocation-1','order-1','snapshot-key-1')").run();
    db.query("INSERT INTO commission_referral_v3_settlements VALUES ('settlement-1','enrollment-1','snapshot-1','reserve-1','allocation-1','order-1','settlement-key-1')").run();
    db.query("INSERT INTO commission_referral_v3_pool_transfers VALUES ('transfer-1','settlement-1','vertical','transfer-key-1')").run();
    db.query("INSERT INTO commission_referral_v3_settlement_lines VALUES ('line-1','settlement-1','line-key-1')").run();

    expect(() => db.query("INSERT OR REPLACE INTO commission_referral_v3_policy_enrollments VALUES ('replacement-enrollment','allocation-1','other-order','other-key')").run()).toThrow(/cannot be replaced/);
    expect(() => db.query("INSERT OR REPLACE INTO commission_referral_v3_evidence_snapshots VALUES ('replacement-snapshot','enrollment-1','other-allocation','other-order','other-key')").run()).toThrow(/cannot be replaced/);
    expect(() => db.query("INSERT OR REPLACE INTO commission_referral_v3_settlements VALUES ('replacement-settlement','other-enrollment','other-snapshot','other-reserve','other-allocation','other-order','settlement-key-1')").run()).toThrow(/cannot be replaced/);
    expect(() => db.query("INSERT OR REPLACE INTO commission_referral_v3_pool_transfers VALUES ('replacement-transfer','settlement-1','vertical','other-key')").run()).toThrow(/cannot be replaced/);
    expect(() => db.query("INSERT OR REPLACE INTO commission_referral_v3_settlement_lines VALUES ('replacement-line','settlement-1','line-key-1')").run()).toThrow(/cannot be replaced/);

    expect(db.query("SELECT id FROM commission_referral_v3_policy_enrollments").all()).toEqual([{ id: "enrollment-1" }]);
    expect(db.query("SELECT id FROM commission_referral_v3_evidence_snapshots").all()).toEqual([{ id: "snapshot-1" }]);
    expect(db.query("SELECT id FROM commission_referral_v3_settlements").all()).toEqual([{ id: "settlement-1" }]);
    expect(db.query("SELECT id FROM commission_referral_v3_pool_transfers").all()).toEqual([{ id: "transfer-1" }]);
    expect(db.query("SELECT id FROM commission_referral_v3_settlement_lines").all()).toEqual([{ id: "line-1" }]);
  });
});
