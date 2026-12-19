import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0359_agent_approval_full_lifetime_authority_guards.sql"),
  "utf8",
);

type ExpiryOverrides = {
  lease?: number;
  dispatch?: number;
  workload?: number;
  grant?: number;
  policy?: number | null;
  deadline?: number | null;
  reviewerGrant?: number;
};

function createDatabase(overrides: ExpiryOverrides = {}) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE agent_approval_records (
      approval_id TEXT PRIMARY KEY, effect_id TEXT,
      expires_at_epoch_seconds INTEGER, authority_class TEXT, reviewer_grant_id TEXT
    );
    CREATE TABLE agent_effect_intents (
      effect_id TEXT PRIMARY KEY, expires_at_epoch_seconds INTEGER, lease_id TEXT, dispatch_id TEXT,
      workload_id TEXT, grant_id TEXT, policy_decision_id TEXT, task_id TEXT
    );
    CREATE TABLE agent_task_leases (lease_id TEXT PRIMARY KEY, expires_at_epoch_seconds INTEGER);
    CREATE TABLE agent_task_dispatches (dispatch_id TEXT PRIMARY KEY, expires_at_epoch_seconds INTEGER);
    CREATE TABLE agent_workload_identities (workload_id TEXT PRIMARY KEY, expires_at_epoch_seconds INTEGER);
    CREATE TABLE agent_capability_grants (grant_id TEXT PRIMARY KEY, expires_at_epoch_seconds INTEGER);
    CREATE TABLE agent_policy_decisions (decision_id TEXT PRIMARY KEY, expires_at_epoch_seconds INTEGER);
    CREATE TABLE agent_tasks (task_id TEXT PRIMARY KEY, deadline_epoch_seconds INTEGER);
    CREATE TABLE agent_reviewer_grants (grant_id TEXT PRIMARY KEY, expires_at_epoch_seconds INTEGER);
  `);
  db.exec(migration);
  db.query("INSERT INTO agent_effect_intents VALUES ('effect-1',500,'lease-1','dispatch-1','workload-1','grant-1','policy-1','task-1')").run();
  db.query("INSERT INTO agent_task_leases VALUES ('lease-1',?)").run(overrides.lease ?? 500);
  db.query("INSERT INTO agent_task_dispatches VALUES ('dispatch-1',?)").run(overrides.dispatch ?? 500);
  db.query("INSERT INTO agent_workload_identities VALUES ('workload-1',?)").run(overrides.workload ?? 500);
  db.query("INSERT INTO agent_capability_grants VALUES ('grant-1',?)").run(overrides.grant ?? 500);
  db.query("INSERT INTO agent_policy_decisions VALUES ('policy-1',?)").run(overrides.policy === undefined ? 500 : overrides.policy);
  db.query("INSERT INTO agent_tasks VALUES ('task-1',?)").run(overrides.deadline === undefined ? 500 : overrides.deadline);
  db.query("INSERT INTO agent_reviewer_grants VALUES ('reviewer-1',?)").run(overrides.reviewerGrant ?? 500);
  return db;
}

function insertApproval(db: Database, authorityClass: "owner" | "human" = "owner") {
  db.query(
    "INSERT INTO agent_approval_records (approval_id,effect_id,expires_at_epoch_seconds,authority_class,reviewer_grant_id) VALUES ('approval-1','effect-1',300,?,?)",
  ).run(authorityClass, authorityClass === "human" ? "reviewer-1" : null);
}

describe("agent approval full-lifetime D1 guards", () => {
  let databases: Database[] = [];
  afterEach(() => {
    for (const db of databases) db.close();
    databases = [];
  });

  function fixture(overrides: ExpiryOverrides = {}) {
    const db = createDatabase(overrides);
    databases.push(db);
    return db;
  }

  test("accepts approval only when all bounded authorities cover its complete lifetime", () => {
    const db = fixture();
    expect(() => insertApproval(db)).not.toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM agent_approval_records").get()).toEqual({ count: 1 });
  });

  test("accepts a tenant-human approval when its reviewer grant covers the effect lifetime", () => {
    const db = fixture();
    expect(() => insertApproval(db, "human")).not.toThrow();
  });

  test("rejects a tenant-human approval when its reviewer grant expires early", () => {
    const db = fixture({ reviewerGrant: 499 });
    expect(() => insertApproval(db, "human")).toThrow();
  });

  test("rejects a lease that expires before the approval", () => {
    const db = fixture({ lease: 499 });
    expect(() => insertApproval(db)).toThrow();
  });

  test("rejects a dispatch that expires before the approval", () => {
    const db = fixture({ dispatch: 499 });
    expect(() => insertApproval(db)).toThrow();
  });

  test("rejects a workload identity that expires before the approval", () => {
    const db = fixture({ workload: 499 });
    expect(() => insertApproval(db)).toThrow();
  });

  test("rejects a capability grant that expires before the approval", () => {
    const db = fixture({ grant: 499 });
    expect(() => insertApproval(db)).toThrow();
  });

  test("rejects a bounded policy decision that expires before the approval", () => {
    const db = fixture({ policy: 499 });
    expect(() => insertApproval(db)).toThrow();
  });

  test("rejects a task deadline that precedes approval expiry", () => {
    const db = fixture({ deadline: 499 });
    expect(() => insertApproval(db)).toThrow();
  });

  test("permits an unbounded policy decision and an absent task deadline", () => {
    const db = fixture({ policy: null, deadline: null });
    expect(() => insertApproval(db)).not.toThrow();
  });
});
