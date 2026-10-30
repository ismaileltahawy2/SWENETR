import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("user role assignment migration backfills legacy account roles without changing users", () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(`CREATE TABLE users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`);
    db.query("INSERT INTO users (id, role, created_at) VALUES (?, ?, ?)")
      .run("legacy-customer", "customer", "2026-10-01 10:00:00");
    db.query("INSERT INTO users (id, role, created_at) VALUES (?, ?, ?)")
      .run("legacy-merchant", "merchant", "2026-10-02 11:00:00");

    const migration = readFileSync(new URL("../migrations/0136_user_role_assignments.sql", import.meta.url), "utf8");
    db.exec(migration);

    const assignments = db.query(
      "SELECT user_id, role_key, assignment_status, verification_status, source, requested_at FROM user_role_assignments ORDER BY user_id",
    ).all();
    expect(assignments).toEqual([
      { user_id: "legacy-customer", role_key: "customer", assignment_status: "active", verification_status: "unverified", source: "legacy_migration", requested_at: "2026-10-01 10:00:00" },
      { user_id: "legacy-merchant", role_key: "merchant", assignment_status: "active", verification_status: "unverified", source: "legacy_migration", requested_at: "2026-10-02 11:00:00" },
    ]);
    expect(db.query("SELECT id, role FROM users ORDER BY id").all()).toEqual([
      { id: "legacy-customer", role: "customer" },
      { id: "legacy-merchant", role: "merchant" },
    ]);
  } finally {
    db.close();
  }
});

test("user role assignments reject blank or non-canonical role keys and invalid states", () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL, created_at TEXT NOT NULL)");
    db.exec("INSERT INTO users (id, role, created_at) VALUES ('user-1', 'customer', datetime('now'))");
    db.exec(readFileSync(new URL("../migrations/0136_user_role_assignments.sql", import.meta.url), "utf8"));

    const insert = db.query(`INSERT INTO user_role_assignments
      (id,user_id,role_key,assignment_status,verification_status,source)
      VALUES (?,?,?,?,?,?)`);
    expect(() => insert.run("blank-role", "user-1", " ", "active", "unverified", "self_service")).toThrow();
    expect(() => insert.run("upper-role", "user-1", "Merchant", "active", "unverified", "self_service")).toThrow();
    expect(() => insert.run("padded-role", "user-1", " merchant ", "active", "unverified", "self_service")).toThrow();
    expect(() => insert.run("bad-status", "user-1", "merchant", "enabled", "unverified", "self_service")).toThrow();
    expect(() => insert.run("bad-verification", "user-1", "merchant", "active", "approved", "self_service")).toThrow();
  } finally {
    db.close();
  }
});

test("user role assignments are unique per user and role and cascade with account deletion", () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL, created_at TEXT NOT NULL)");
    db.exec("INSERT INTO users (id, role, created_at) VALUES ('user-1', 'customer', datetime('now'))");
    db.exec(readFileSync(new URL("../migrations/0136_user_role_assignments.sql", import.meta.url), "utf8"));

    const insert = db.query(`INSERT INTO user_role_assignments
      (id,user_id,role_key,assignment_status,verification_status,source)
      VALUES (?,?,?,?,?,?)`);
    insert.run("merchant-role-1", "user-1", "merchant", "pending", "pending", "self_service");
    expect(() => insert.run("merchant-role-2", "user-1", "merchant", "pending", "pending", "self_service")).toThrow();
    insert.run("supplier-role-1", "user-1", "supplier", "pending", "unverified", "self_service");
    expect((db.query("SELECT COUNT(*) AS count FROM user_role_assignments WHERE user_id='user-1'").get() as { count: number }).count).toBe(2);

    db.query("DELETE FROM users WHERE id='user-1'").run();
    expect((db.query("SELECT COUNT(*) AS count FROM user_role_assignments").get() as { count: number }).count).toBe(0);
  } finally {
    db.close();
  }
});
