import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migrationPath = join(new URL("../migrations/", import.meta.url).pathname,
  "0165_referral_tree_edge_role_at_creation_snapshots.sql");

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('customer','merchant','supplier'))
    );
    CREATE TABLE user_referral_codes (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      referral_code TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'active'
    );
    CREATE TABLE referral_tree_edges (
      id TEXT PRIMARY KEY,
      parent_user_id TEXT NOT NULL REFERENCES users(id),
      child_user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
      referral_code_snapshot TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','verified','rejected','reversed')),
      verification_evidence TEXT,
      rule_version TEXT NOT NULL DEFAULT 'referral-tree-v1-parent-half-child',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      verified_at TEXT,
      CHECK (parent_user_id <> child_user_id)
    );
    INSERT INTO users (id,role) VALUES
      ('legacy-parent','merchant'),
      ('legacy-child','merchant'),
      ('new-parent','customer'),
      ('new-child','customer');
    INSERT INTO user_referral_codes (user_id,referral_code,status) VALUES ('new-parent','NEW-PARENT','active');
    INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status)
      VALUES ('legacy-edge','legacy-parent','legacy-child','LEGACY','verified');
  `);
  db.exec(readFileSync(migrationPath, "utf8"));
  return db;
}

test("migration preserves legacy referral edges without fabricating historical roles", () => {
  const db = createDatabase();
  try {
    expect(db.query("SELECT parent_role_at_creation,child_role_at_creation FROM referral_tree_edges WHERE id='legacy-edge'").get())
      .toEqual({ parent_role_at_creation: null, child_role_at_creation: null });
  } finally {
    db.close();
  }
});

test("new referral edges require role snapshots matching both users at insertion", () => {
  const db = createDatabase();
  try {
    expect(() => db.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,parent_role_at_creation,child_role_at_creation)
      VALUES ('missing-role','new-parent','new-child','NEW','verified',NULL,'customer')`).run()).toThrow(/role-at-creation snapshots/);

    expect(() => db.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,parent_role_at_creation,child_role_at_creation)
      VALUES ('wrong-role','new-parent','new-child','NEW','verified','merchant','customer')`).run()).toThrow(/role-at-creation snapshots/);

    db.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,parent_role_at_creation,child_role_at_creation)
      VALUES ('new-edge','new-parent','new-child','NEW','verified','customer','customer')`).run();

    expect(db.query("SELECT parent_role_at_creation,child_role_at_creation FROM referral_tree_edges WHERE id='new-edge'").get())
      .toEqual({ parent_role_at_creation: "customer", child_role_at_creation: "customer" });
  } finally {
    db.close();
  }
});

test("role-at-creation snapshots are immutable", () => {
  const db = createDatabase();
  try {
    db.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,parent_role_at_creation,child_role_at_creation)
      VALUES ('new-edge','new-parent','new-child','NEW','verified','customer','customer')`).run();

    expect(() => db.query("UPDATE referral_tree_edges SET parent_role_at_creation='merchant' WHERE id='new-edge'").run())
      .toThrow(/role-at-creation snapshots are immutable/);
    db.query("UPDATE users SET role='merchant' WHERE id='new-parent'").run();
    expect(db.query("SELECT parent_role_at_creation,child_role_at_creation FROM referral_tree_edges WHERE id='new-edge'").get())
      .toEqual({ parent_role_at_creation: "customer", child_role_at_creation: "customer" });
  } finally {
    db.close();
  }
});


test("registration edge insert query persists both roles from the inserted child and verified referrer", () => {
  const db = createDatabase();
  try {
    db.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at,parent_role_at_creation,child_role_at_creation)
      SELECT ?,user_referral_codes.user_id,?,user_referral_codes.referral_code,'verified',
        json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),
        datetime('now'),parent.role,child.role
      FROM user_referral_codes
      JOIN users parent ON parent.id=user_referral_codes.user_id
      JOIN users child ON child.id=?
      WHERE user_referral_codes.user_id=?
        AND upper(user_referral_codes.referral_code)=upper(?)
        AND user_referral_codes.status='active'
        AND user_referral_codes.user_id<>?`).run(
      "new-edge", "new-child", "session-new-child", "new-child",
      "new-parent", "NEW-PARENT", "new-child",
    );
    expect(db.query("SELECT parent_role_at_creation,child_role_at_creation FROM referral_tree_edges WHERE id='new-edge'").get())
      .toEqual({ parent_role_at_creation: "customer", child_role_at_creation: "customer" });
  } finally {
    db.close();
  }
});
