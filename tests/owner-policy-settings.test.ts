import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

function migratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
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

test("owner project-share exception mutation requires verified-IP throttling after idempotent replay", () => {
  const source = readFileSync(new URL("../src/lib/api/owner-policy.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const updateOwnerProjectShareException");
  const handler = source.slice(start);
  const replay = handler.indexOf("if (prior)");
  const gate = handler.indexOf("const ip = requestIp()");
  const settingRead = handler.indexOf("SELECT enabled,version FROM owner_policy_settings");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("requireSameOriginRequest()");
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain("digestKey(\"owner-policy:\" + actor.id + \":\" + ip)");
  expect(handler).toContain("incrementRateLimit(db, rateKey)");
  expect(handler).toContain("if (attempts > 10)");
  expect(replay).toBeGreaterThanOrEqual(0);
  expect(gate).toBeGreaterThan(replay);
  expect(settingRead).toBeGreaterThan(gate);
});


test("owner project-share exception never reports a change when post-batch audit or setting readback is unavailable", () => {
  const source = readFileSync(new URL("../src/lib/api/owner-policy.functions.ts", import.meta.url), "utf8");
  expect(source).toContain("reconciliation_unconfirmed");
  expect(source).toContain("verification_unconfirmed");
  expect(source).toContain("لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل السياسة");
  expect(source).toContain("لا تكرر العملية قبل مراجعة حالة السياسة");
});
