import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function migratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("owner-policy-owner", "Owner Policy Owner", "owner-policy-owner@example.invalid", "hash", "salt", "merchant");
  return db;
}

test("project-share exception policy is inserted disabled at version zero", () => {
  const db = migratedDatabase();
  try {
    expect(db.query("SELECT policy_key,enabled,version,updated_by,updated_at FROM owner_policy_settings WHERE policy_key='project_share_exception'").get()).toEqual({
      policy_key: "project_share_exception",
      enabled: 0,
      version: 0,
      updated_by: null,
      updated_at: null,
    });
  } finally {
    db.close();
  }
});

test("owner policy settings reject updates without a matching audit event", () => {
  const db = migratedDatabase();
  try {
    expect(() => db.query("UPDATE owner_policy_settings SET enabled=1,version=1,updated_by=?,updated_at=? WHERE policy_key='project_share_exception'")
      .run("owner-policy-owner", "2026-10-26T22:30:00.000Z"))
      .toThrow(/owner policy setting update requires matching audit event/);

    expect(db.query("SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'").get())
      .toEqual({ enabled: 0, version: 0 });
  } finally {
    db.close();
  }
});

test("a matching audit event permits a versioned policy update, while audit rows remain immutable", () => {
  const db = migratedDatabase();
  try {
    const timestamp = "2026-10-26T22:30:00.000Z";
    db.query("INSERT INTO owner_policy_audit_events (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,idempotency_key,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("owner-policy-event-1", "project_share_exception", "owner-policy-owner", "enabled", 0, 1, 0, 1, "owner-policy-idem-1", "Owner explicitly approved project share exception", timestamp);

    db.query("UPDATE owner_policy_settings SET enabled=1,version=1,updated_by=?,updated_at=? WHERE policy_key='project_share_exception'")
      .run("owner-policy-owner", timestamp);

    expect(db.query("SELECT enabled,version,updated_by,updated_at FROM owner_policy_settings WHERE policy_key='project_share_exception'").get()).toEqual({
      enabled: 1,
      version: 1,
      updated_by: "owner-policy-owner",
      updated_at: timestamp,
    });

    expect(() => db.query("UPDATE owner_policy_audit_events SET reason='rewritten' WHERE id='owner-policy-event-1'").run())
      .toThrow(/owner policy audit events are immutable/);
    expect(() => db.query("DELETE FROM owner_policy_audit_events WHERE id='owner-policy-event-1'").run())
      .toThrow(/owner policy audit events are immutable/);
  } finally {
    db.close();
  }
});

test("owner policy audit idempotency keys cannot be reused", () => {
  const db = migratedDatabase();
  try {
    const insert = db.query("INSERT INTO owner_policy_audit_events (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,idempotency_key,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    const first = ["owner-policy-event-1", "project_share_exception", "owner-policy-owner", "enabled", 0, 1, 0, 1, "owner-policy-idem-1", "Owner explicitly approved project share exception", "2026-10-26T22:30:00.000Z"] as const;
    insert.run(...first);
    expect(() => insert.run("owner-policy-event-2", "project_share_exception", "owner-policy-owner", "enabled", 0, 1, 0, 1, "owner-policy-idem-1", "Duplicate idempotency key", "2026-10-26T22:31:00.000Z"))
      .toThrow(/UNIQUE constraint failed: owner_policy_audit_events.idempotency_key/);
  } finally {
    db.close();
  }
});


test("owner policy audit rows cannot claim a stale or fabricated prior state", () => {
  const db = migratedDatabase();
  try {
    expect(() => db.query("INSERT INTO owner_policy_audit_events (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,idempotency_key,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("owner-policy-stale-event", "project_share_exception", "owner-policy-owner", "disabled", 1, 0, 4, 5, "owner-policy-stale-idem", "Attempt to describe a stale state", "2026-10-26T22:32:00.000Z"))
      .toThrow(/owner policy audit event does not match current setting state/);

    expect(db.query("SELECT COUNT(*) AS count FROM owner_policy_audit_events").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("0168 prevents replacement or deletion of owner policy state and replacement of its audit history", () => {
  const db = migratedDatabase();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    const settingBefore = db.query(
      "SELECT policy_key,enabled,version,updated_by,updated_at FROM owner_policy_settings WHERE policy_key='project_share_exception'",
    ).get();

    expect(() => db.query(`INSERT OR REPLACE INTO owner_policy_settings
      (policy_key,enabled,version,updated_by,updated_at)
      VALUES ('project_share_exception',1,99,'owner-policy-owner','2026-11-09T21:00:00.000Z')`).run())
      .toThrow(/owner policy setting identities cannot be replaced/);
    expect(() => db.query(
      "DELETE FROM owner_policy_settings WHERE policy_key='project_share_exception'",
    ).run()).toThrow(/owner policy settings cannot be deleted/);
    expect(db.query(
      "SELECT policy_key,enabled,version,updated_by,updated_at FROM owner_policy_settings WHERE policy_key='project_share_exception'",
    ).get()).toEqual(settingBefore);

    const timestamp = "2026-11-09T21:00:00.000Z";
    db.query(`INSERT INTO owner_policy_audit_events
      (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,
       previous_version,next_version,idempotency_key,reason,created_at)
      VALUES ('owner-policy-replace-original','project_share_exception',
        'owner-policy-owner','enabled',0,1,0,1,
        'owner-policy-replace-key','Approved test state transition',?)`).run(timestamp);

    // Isolate the append-only identity guard from the independent state-lineage guard.
    db.exec("DROP TRIGGER trg_owner_policy_audit_matches_current_state");
    expect(() => db.query(`INSERT OR REPLACE INTO owner_policy_audit_events
      SELECT 'owner-policy-replacement',policy_key,actor_user_id,action,
        previous_enabled,next_enabled,previous_version,next_version,
        idempotency_key,reason,created_at
      FROM owner_policy_audit_events WHERE id='owner-policy-replace-original'`).run())
      .toThrow(/owner policy audit identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO owner_policy_audit_events
      SELECT id,policy_key,actor_user_id,action,previous_enabled,next_enabled,
        previous_version,next_version,idempotency_key,reason,created_at
      FROM owner_policy_audit_events WHERE id='owner-policy-replace-original'`).run())
      .toThrow(/owner policy audit identities cannot be replaced/);

    expect(db.query(`SELECT id,policy_key,actor_user_id,idempotency_key,reason
      FROM owner_policy_audit_events`).all()).toEqual([{
      id: "owner-policy-replace-original",
      policy_key: "project_share_exception",
      actor_user_id: "owner-policy-owner",
      idempotency_key: "owner-policy-replace-key",
      reason: "Approved test state transition",
    }]);
  } finally {
    db.close();
  }
});


test("a zero-row owner policy update rolls back its preceding audit insert", () => {
  const db = migratedDatabase();
  try {
    const timestamp = "2026-11-13T09:55:00.000Z";
    db.exec("CREATE TRIGGER suppress_owner_policy_update BEFORE UPDATE ON owner_policy_settings BEGIN SELECT RAISE(IGNORE); END");
    const attempt = db.transaction(() => {
      db.query(`INSERT INTO owner_policy_audit_events
        (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,
         previous_version,next_version,idempotency_key,reason,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run("owner-policy-zero-row", "project_share_exception", "owner-policy-owner",
          "enabled", 0, 1, 0, 1, "owner-policy-zero-row-key",
          "Owner approved but update was suppressed", timestamp);

      db.query(`UPDATE owner_policy_settings
        SET enabled=1,version=1,updated_by='owner-policy-owner',updated_at=?
        WHERE policy_key='project_share_exception' AND enabled=0 AND version=0`).run(timestamp);

      // Production's conditional sentinel: if the exact state and audit pair
      // do not both exist, the NULL reason must violate the NOT NULL constraint.
      db.query(`INSERT INTO owner_policy_audit_events
        (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,
         previous_version,next_version,idempotency_key,reason,created_at)
        SELECT 'owner-policy-guard','project_share_exception','owner-policy-owner',
          'enabled',0,1,0,1,'owner-policy-zero-row-key',NULL,?
        WHERE NOT EXISTS (
          SELECT 1 FROM owner_policy_settings s
          WHERE s.policy_key='project_share_exception' AND s.enabled=1
            AND s.version=1 AND s.updated_by='owner-policy-owner' AND s.updated_at=?
            AND EXISTS (SELECT 1 FROM owner_policy_audit_events e
              WHERE e.id='owner-policy-zero-row' AND e.actor_user_id='owner-policy-owner'
                AND e.next_enabled=1 AND e.next_version=1)
        )`).run(timestamp,timestamp);
    });

    expect(() => attempt()).toThrow();
    expect(db.query("SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'").get())
      .toEqual({ enabled: 0, version: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM owner_policy_audit_events").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("owner policy endpoint includes a batch sentinel for conditional update failure", () => {
  const source = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const updateOwnerProjectShareException");
  const end = source.indexOf("export const getMyTahawyAggregationLedgerStatus", start);
  const handler = source.slice(start, end);

  expect(handler).toContain("INSERT INTO owner_policy_audit_events");
  expect(handler).toContain("WHERE NOT EXISTS (");
  expect(handler).toContain("AND s.enabled=? AND s.version=? AND s.updated_by=? AND s.updated_at=?");
  expect(handler).toContain("AND e.idempotency_key=? AND e.reason=? AND e.created_at=?");
  expect(handler).toContain("NOT NULL");
});


test("owner policy handlers authorize and read back on one first-primary session", () => {
  const source = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
  for (const [startMarker, endMarker] of [
    ["export const getOwnerBudgetSurplusLedger", "export const updateOwnerProjectShareException"],
    ["export const updateOwnerProjectShareException", "export const getMyTahawyAggregationLedgerStatus"],
    ["export const reviewCanonicalProductIdentity", "export const submitPublicMessage"],
  ]) {
    const start = source.indexOf(startMarker);
    const end = source.indexOf(endMarker, start);
    const handler = source.slice(start, end);
    expect(handler).toContain('requireDb().withSession("first-primary")');
    expect(handler).toContain("currentUser(db)");
    expect(handler).not.toContain("currentUser()");
    expect(handler).not.toContain("requireDb().prepare(");
  }
});
