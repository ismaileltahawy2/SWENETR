import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0400_persist_no_approval_authorization_authority_snapshots.sql"),
  "utf8",
);
const authoritySchemaMigration = readFileSync(
  join(import.meta.dir, "../migrations/0221_agent_effect_no_approval_authority_binding.sql"),
  "utf8",
);
const source = readFileSync(
  join(import.meta.dir, "../src/lib/agents/authorize-no-approval-agent-effect.server.ts"),
  "utf8",
);

function database() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE agent_capability_grants (grant_id TEXT PRIMARY KEY);
    CREATE TABLE agent_policy_decisions (decision_id TEXT PRIMARY KEY);
    CREATE TABLE agent_effect_intents (
      effect_id TEXT PRIMARY KEY,
      grant_id TEXT NOT NULL REFERENCES agent_capability_grants(grant_id),
      policy_decision_id TEXT NOT NULL REFERENCES agent_policy_decisions(decision_id),
      workload_id TEXT NOT NULL,
      lease_id TEXT NOT NULL,
      effect_sha256 TEXT NOT NULL,
      payload_sha256 TEXT NOT NULL
    );
    CREATE TABLE agent_effect_no_approval_authorizations (
      authorization_id TEXT PRIMARY KEY,
      effect_id TEXT NOT NULL UNIQUE REFERENCES agent_effect_intents(effect_id),
      workload_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      lease_id TEXT NOT NULL,
      lease_generation INTEGER NOT NULL,
      effect_sha256 TEXT NOT NULL,
      payload_sha256 TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      created_at_epoch_seconds INTEGER NOT NULL
    );
    CREATE TRIGGER trg_agent_effect_no_approval_authorization_no_update
    BEFORE UPDATE ON agent_effect_no_approval_authorizations
    BEGIN
      SELECT RAISE(ABORT,'no-approval authorization evidence is immutable');
    END;
    CREATE TRIGGER trg_agent_effect_no_approval_authorization_no_delete
    BEFORE DELETE ON agent_effect_no_approval_authorizations
    BEGIN
      SELECT RAISE(ABORT,'no-approval authorization evidence is retained');
    END;
    INSERT INTO agent_capability_grants VALUES ('grant-1'),('grant-2');
    INSERT INTO agent_policy_decisions VALUES ('policy-1'),('policy-2');
    INSERT INTO agent_effect_intents VALUES
      ('effect-1','grant-1','policy-1','workload-1','lease-1',
       'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
       'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'),
      ('effect-2','grant-2','policy-2','workload-2','lease-2',
       'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
       'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd');
    INSERT INTO agent_effect_no_approval_authorizations (
      authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,
      effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds
    ) VALUES
      ('authorization-1','effect-1','workload-1','agent-1','lease-1',1,
       'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
       'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
       'idempotency-1',1);
  `);

  const alterStatements = authoritySchemaMigration.match(
    /ALTER TABLE agent_effect_no_approval_authorizations\s+ADD COLUMN [^;]+;/g,
  ) ?? [];
  if (alterStatements.length !== 2) {
    db.close();
    throw new Error("Migration 0221 authority snapshot ALTER statements could not be extracted.");
  }
  for (const statement of alterStatements) db.exec(statement);

  const authorityBindingTrigger = authoritySchemaMigration.match(
    /CREATE TRIGGER trg_agent_effect_no_approval_authorization_authority_binding[\s\S]*?END;/,
  )?.[0];
  if (!authorityBindingTrigger) {
    db.close();
    throw new Error("Migration 0221 exact authority-binding trigger could not be extracted.");
  }
  db.exec(authorityBindingTrigger);
  return db;
}

describe("no-approval authorization authority snapshot migration", () => {
  test("backfills legacy authority snapshots using the actual migration 0221 schema", () => {
    expect(migration).not.toContain("ADD COLUMN grant_id");
    expect(migration).not.toContain("ADD COLUMN policy_decision_id");
    const db = database();
    try {
      const originalColumns = db.query(
        "PRAGMA table_info(agent_effect_no_approval_authorizations)",
      ).all() as Array<{ name: string }>;
      expect(originalColumns.some(column => column.name === "grant_id")).toBe(true);
      expect(originalColumns.some(column => column.name === "policy_decision_id")).toBe(true);
      expect(db.query("SELECT grant_id,policy_decision_id FROM agent_effect_no_approval_authorizations WHERE authorization_id='authorization-1'").get())
        .toEqual({grant_id:null,policy_decision_id:null});

      db.exec(migration);
      expect(db.query(`
        SELECT grant_id,policy_decision_id
        FROM agent_effect_no_approval_authorizations
        WHERE authorization_id='authorization-1'
      `).get()).toEqual({grant_id:"grant-1",policy_decision_id:"policy-1"});

      const foreignKeys = db.query(
        "PRAGMA foreign_key_list(agent_effect_no_approval_authorizations)",
      ).all() as Array<{ from: string; table: string; to: string }>;
      expect(foreignKeys.some(key =>
        key.from === "grant_id" && key.table === "agent_capability_grants" && key.to === "grant_id",
      )).toBe(true);
      expect(foreignKeys.some(key =>
        key.from === "policy_decision_id" && key.table === "agent_policy_decisions" && key.to === "decision_id",
      )).toBe(true);
      expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);

      expect(() => db.query(`
        UPDATE agent_effect_no_approval_authorizations
        SET grant_id='grant-2'
        WHERE authorization_id='authorization-1'
      `).run()).toThrow();
      expect(() => db.query(`
        DELETE FROM agent_effect_no_approval_authorizations
        WHERE authorization_id='authorization-1'
      `).run()).toThrow();
    } finally {
      db.close();
    }
  });

  test("rejects missing or mismatched authority snapshots on new authorization rows", () => {
    const db = database();
    try {
      db.exec(migration);
      const insert = db.query(`
        INSERT INTO agent_effect_no_approval_authorizations
        (authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,
         effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds,
         grant_id,policy_decision_id)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      `);
      const base = [
        "authorization-2","effect-2","workload-2","agent-2","lease-2",1,
        "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
        "idempotency-2",2,
      ] as const;
      expect(() => insert.run(...base,"grant-1","policy-2")).toThrow();
      expect(() => insert.run(...base,null,"policy-2")).toThrow();
      expect(() => insert.run(...base,"grant-2",null)).toThrow();
      expect(() => insert.run(...base,"grant-2","policy-1")).toThrow();
      const wrongWorkload: Array<string | number> = [...base];
      wrongWorkload[2] = "workload-not-bound-to-effect";
      expect(() => insert.run(...wrongWorkload,"grant-2","policy-2")).toThrow();
      expect(() => insert.run(...base,"grant-2","policy-2")).not.toThrow();
    } finally {
      db.close();
    }
  });

  test("service persists and verifies the same immutable authority snapshots", () => {
    expect(source).toContain("authorization.grant_id,authorization.policy_decision_id");
    expect(source).toContain("grant_id,policy_decision_id,effect_sha256");
    expect(source).toContain("row.grant_id");
    expect(source).toContain("row.policy_decision_id");
  });

  test("revalidates the exact task, tenant, dispatch, lease, grant and policy scope on every authorization read", () => {
    const queryStart = source.indexOf("SELECT e.effect_id");
    const queryEnd = source.indexOf("LIMIT 1", queryStart);
    expect(queryStart).toBeGreaterThanOrEqual(0);
    expect(queryEnd).toBeGreaterThan(queryStart);
    const initialQuery = source.slice(queryStart, queryEnd);
    for (const predicate of [
      "t.tenant_id=m.tenant_id",
      "d.task_id=t.task_id",
      "d.workload_id=e.workload_id",
      "d.grant_id=e.grant_id",
      "d.policy_decision_id=e.policy_decision_id",
      "l.task_id=t.task_id",
      "l.dispatch_id=d.dispatch_id",
      "l.workload_id=e.workload_id",
      "g.workload_id=e.workload_id",
      "c.capability_id=t.required_capability_id",
      "p.workload_id=e.workload_id",
      "p.grant_id=e.grant_id",
      "g.tenant_id AS grant_tenant_id",
      "p.tenant_id AS policy_tenant_id",
    ]) expect(initialQuery).toContain(predicate);
    for (const comparison of [
      "row.grant_tenant_id !== row.tenant_id",
      "row.grant_resource_type !== row.resource_type",
      "row.grant_resource_id !== row.resource_id",
      "row.grant_operation !== row.operation",
      "row.grant_policy_version !== row.policy_version",
      "row.policy_tenant_id !== row.tenant_id",
      "row.policy_resource_type !== row.resource_type",
      "row.policy_resource_id !== row.resource_id",
      "row.policy_operation !== row.operation",
    ]) expect(source).toContain(comparison);
    const raceStart = source.indexOf("const liveAfterRace = await db.prepare(");
    const raceEnd = source.indexOf("LIMIT 1", raceStart);
    expect(raceStart).toBeGreaterThan(queryEnd);
    expect(raceEnd).toBeGreaterThan(raceStart);
    const liveQuery = source.slice(raceStart, raceEnd);
    for (const predicate of [
      "g.tenant_id=t.tenant_id",
      "g.resource_type=e.resource_type",
      "g.resource_id=e.resource_id",
      "g.operation=e.operation",
      "g.policy_version=e.policy_version",
      "p.tenant_id=t.tenant_id",
      "p.resource_type=e.resource_type",
      "p.resource_id=e.resource_id",
      "p.operation=e.operation",
      "p.policy_version=e.policy_version",
      "t.assigned_agent_id=?",
      "l.lease_generation=?",
      "NOT EXISTS (SELECT 1 FROM agent_approval_records approval",
    ]) expect(liveQuery).toContain(predicate);
    expect(source).toContain("liveAfterRace?.valid === 1");
  });
  test("service contains unexpected crypto, D1, and reconciliation failures as integrity errors", () => {
    const boundaryComment = source.indexOf("Any unexpected crypto, D1 read");
    const outerTry = source.indexOf("try {", boundaryComment);
    const outerCatch = source.lastIndexOf('return { status: "integrity_error" };');
    expect(boundaryComment).toBeGreaterThanOrEqual(0);
    expect(outerTry).toBeGreaterThan(boundaryComment);
    expect(outerCatch).toBeGreaterThan(outerTry);
    for (const operation of [
      "const tokenHash = await sha256Hex(input.leaseToken)",
      "const payloadHash = await sha256Hex(row.payload_json)",
      "crypto.randomUUID()",
      "await db.batch([",
      "const raced = await db.prepare(",
    ]) {
      const operationPosition = source.indexOf(operation);
      expect(operationPosition).toBeGreaterThan(outerTry);
      expect(operationPosition).toBeLessThan(outerCatch);
    }
    expect(source.slice(outerCatch)).toContain('return { status: "integrity_error" };');
  });

});
