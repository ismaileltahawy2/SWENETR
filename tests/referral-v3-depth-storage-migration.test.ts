import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

const migration = readFileSync(
  new URL("../migrations/0250_referral_v3_vertical_depth_budget_alignment.sql", import.meta.url),
  "utf8",
);

function createPreMigrationDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY);
    CREATE TABLE commission_referral_v3_evidence_snapshots(
      id TEXT PRIMARY KEY,
      snapshot_json TEXT NOT NULL
    );
    CREATE TABLE commission_referral_v3_settlements(
      id TEXT PRIMARY KEY,
      evidence_snapshot_id TEXT NOT NULL,
      status TEXT NOT NULL,
      vertical_source_pool_minor INTEGER NOT NULL,
      horizontal_source_pool_minor INTEGER NOT NULL,
      vertical_source_pool_tahawy TEXT NOT NULL,
      horizontal_source_pool_tahawy TEXT NOT NULL
    );
    CREATE TABLE tahawy_aggregation_book_entries(id TEXT);
    CREATE TABLE tahawy_aggregation_compensation_cases(id TEXT);
    CREATE TABLE commission_reserves(id TEXT);
    CREATE TABLE commission_referral_v3_settlement_lines (
      id TEXT PRIMARY KEY,
      settlement_id TEXT NOT NULL REFERENCES commission_referral_v3_settlements(id),
      source_mechanism_minor TEXT NOT NULL CHECK(source_mechanism_minor IN ('vertical','horizontal')),
      source_mechanism_tahawy TEXT NOT NULL CHECK(source_mechanism_tahawy IN ('vertical','horizontal')),
      effective_mechanism TEXT NOT NULL CHECK(effective_mechanism IN ('vertical','horizontal')),
      subpath TEXT CHECK(subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant') OR subpath IS NULL),
      recipient_id TEXT REFERENCES users(id),
      disposition TEXT NOT NULL CHECK(disposition IN ('reward','budget_surplus','held')),
      disposition_reason TEXT NOT NULL CHECK(disposition_reason IN ('eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')),
      amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>=0 AND amount_minor<=9007199254740991),
      amount_tahawy TEXT NOT NULL CHECK(length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*' AND (amount_tahawy='0' OR substr(amount_tahawy,1,1)<>'0')),
      depth_from_root INTEGER CHECK(depth_from_root IS NULL OR depth_from_root BETWEEN 0 AND 64),
      idempotency_key TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT(datetime('now')),
      UNIQUE(settlement_id,idempotency_key),
      CHECK(length(trim(idempotency_key))>0),
      CHECK(amount_minor>0 OR amount_tahawy<>'0'),
      CHECK((disposition='reward' AND disposition_reason='eligible_beneficiary' AND recipient_id IS NOT NULL)
        OR (disposition='held' AND disposition_reason='evidence_unverified' AND recipient_id IS NULL)
        OR (disposition='budget_surplus' AND disposition_reason IN ('verified_absent','fractional_remainder') AND recipient_id IS NULL)),
      CHECK((effective_mechanism='vertical' AND subpath IN ('vertical_merchant','vertical_customer'))
        OR (effective_mechanism='horizontal' AND subpath='horizontal_merchant')
        OR (subpath IS NULL AND disposition IN ('budget_surplus','held'))),
      CHECK((effective_mechanism='vertical'
          AND ((depth_from_root IS NOT NULL AND subpath IN ('vertical_merchant','vertical_customer'))
            OR (depth_from_root IS NULL AND subpath IS NULL AND disposition IN ('budget_surplus','held'))))
        OR (effective_mechanism='horizontal' AND depth_from_root IS NULL))
    );
    CREATE INDEX idx_referral_v3_settlement_lines_settlement
      ON commission_referral_v3_settlement_lines(settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism);
  `);
  db.query("INSERT INTO commission_referral_v3_evidence_snapshots(id,snapshot_json) VALUES (?,?)")
    .run("evidence-1", JSON.stringify({ evidence: { verticalMerchant: { state: "verified_present", beneficiaryIds: [] }, verticalCustomer: { state: "verified_absent" }, horizontalMerchant: { state: "verified_absent" } } }));
  db.query(`INSERT INTO commission_referral_v3_settlements(
    id,evidence_snapshot_id,status,vertical_source_pool_minor,horizontal_source_pool_minor,
    vertical_source_pool_tahawy,horizontal_source_pool_tahawy
  ) VALUES ('settlement-1','evidence-1','preparing',100,0,'100','0')`).run();

  const historicalRecipient = "historical-u64";
  db.query("INSERT INTO users(id) VALUES (?)").run(historicalRecipient);
  db.query(`INSERT INTO commission_referral_v3_settlement_lines(
    id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
    subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
    depth_from_root,idempotency_key
  ) VALUES ('historical-line','settlement-1','vertical','vertical','vertical',
    'vertical_merchant',?,'reward','eligible_beneficiary',1,'1',64,'historical-key')`).run(historicalRecipient);
  return db;
}

function insertEvidenceAndUsers(db: Database, maximumDepth: number) {
  const ids = Array.from({ length: maximumDepth + 1 }, (_, index) => `recipient-${index}`);
  const insertUser = db.query("INSERT INTO users(id) VALUES (?)");
  for (const id of ids) insertUser.run(id);
  const snapshot = JSON.stringify({
    evidence: {
      verticalMerchant: { state: "verified_present", beneficiaryIds: ids },
      verticalCustomer: { state: "verified_absent" },
      horizontalMerchant: { state: "verified_absent" },
    },
  });
  db.query("UPDATE commission_referral_v3_evidence_snapshots SET snapshot_json=? WHERE id='evidence-1'").run(snapshot);
}

function insertReward(db: Database, depth: number) {
  db.query(`INSERT INTO commission_referral_v3_settlement_lines(
    id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
    subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
    depth_from_root,idempotency_key
  ) VALUES (?,?,?,?,?,'vertical_merchant',?,'reward','eligible_beneficiary',1,'1',?,?)`).run(
    `line-${depth}`, "settlement-1", "vertical", "vertical", "vertical",
    `recipient-${depth}`, depth, `line-key-${depth}`,
  );
}

test("0250 preserves historical rows and aligns the V3 persisted depth budget to 1,024 edges", () => {
  const db = createPreMigrationDatabase();
  try {
    applyTestMigration(db, "0250_referral_v3_vertical_depth_budget_alignment.sql", migration);

    for (const name of [
      "trg_referral_v3_settlement_commit_guard",
      "trg_tahawy_aggregation_claim_source_owner_amount",
      "trg_tahawy_aggregation_source_not_terminal",
      "trg_tahawy_aggregation_claim_requires_held_source",
      "trg_tahawy_aggregation_claim_requires_fulfilled_order",
      "trg_tahawy_aggregation_claim_requires_source_amount",
      "trg_tahawy_v3_aggregation_locks_referral_reserve_update",
      "trg_tahawy_v3_aggregation_locks_referral_reserve_delete",
      "trg_tahawy_v3_aggregation_reserve_conservation",
      "trg_tahawy_compensation_case_source_guard",
    ]) {
      const trigger = db.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get(name) as { sql: string } | undefined;
      expect(trigger?.sql).toContain("commission_referral_v3_settlement_lines");
    }

    expect(db.query("SELECT depth_from_root FROM commission_referral_v3_settlement_lines WHERE id='historical-line'").get())
      .toEqual({ depth_from_root: 64 });

    insertEvidenceAndUsers(db, 1024);
    expect(() => insertReward(db, 65)).not.toThrow();
    expect(() => insertReward(db, 1023)).not.toThrow();
    expect(() => insertReward(db, 1024)).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_settlement_lines").get())
      .toEqual({ count: 3 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(() => db.query("UPDATE commission_referral_v3_settlement_lines SET amount_minor=2 WHERE id='line-65'").run())
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM commission_referral_v3_settlement_lines WHERE id='line-65'").run())
      .toThrow(/append-only/);
  } finally {
    db.close();
  }
});
