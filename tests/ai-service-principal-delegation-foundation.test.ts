import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

function createDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
  return sqlite;
}

const now = "2099-11-20T18:00:00.000Z";
const later = "2099-11-20T19:00:00.000Z";
const digest = "sha256:" + "a".repeat(64);
const parentTaskId = "parent-task-0001";
const childTaskId = "child-task-0001";
const resource = { type: "test_resource", id: "resource-1", tenantId: "tenant-1" };

function insertTask(db: Database, input: {
  taskId: string; parentTaskId: string | null; principalKind: "human" | "agent";
  principalId: string; capabilities?: string[]; resources?: unknown[];
  tenantId?: string; mode?: "read" | "prepare" | "execute";
}) {
  const tenantId = input.tenantId ?? "tenant-1";
  const envelope = {
    schemaVersion: 1, taskId: input.taskId, parentTaskId: input.parentTaskId,
    principal: { kind: input.principalKind, id: input.principalId },
    tenantId, intent: "test", mode: input.mode ?? "prepare",
    resourceScope: input.resources ?? [resource],
    capabilityIds: input.capabilities ?? ["test.read"], policyVersion: "policy-v1",
    correlationId: "correlation-" + input.taskId,
    createdAt: now, expiresAt: later,
  };
  db.query(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
     approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?,?,?,?,NULL,NULL,?,'queued',0,?,?)`).run(
      input.taskId, tenantId, input.principalKind, input.principalId,
      input.mode ?? "prepare", JSON.stringify(envelope), now, now,
    );
}

function insertPrincipal(db: Database, principalId = "agent-finance-1") {
  db.query(`INSERT INTO ai_service_principals
    (principal_id,tenant_id,agent_id,agent_version,created_at)
    VALUES (?,?,?,?,?)`).run(principalId, "tenant-1", "finance-reconciliation", "v1", now);
  db.query(`INSERT INTO ai_service_principal_status_events
    (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
    VALUES (?,?,0,'active','provisioned','human','owner-1',?)`)
    .run("status-" + principalId, principalId, now);
}

function insertGrant(db: Database, input: {
  grantId: string; parentGrantId: string | null; parentTaskId: string; childTaskId: string;
  principalId?: string; issuerKind?: "human" | "agent"; issuerId?: string;
  capabilities?: string[]; resources?: unknown[];
  mode?: "read" | "prepare" | "execute"; risk?: "R0" | "R1" | "R2" | "R3" | "R4" | "R5";
  expiresAt?: string; nonce?: string;
}) {
  const issuerKind = input.issuerKind ?? (input.parentGrantId ? "agent" : "human");
  const issuerId = input.issuerId ?? (input.parentGrantId ? "agent-finance-1" : "owner-1");
  db.query(`INSERT INTO ai_delegation_grants
    (grant_id,tenant_id,parent_grant_id,parent_task_id,child_task_id,issuer_kind,issuer_id,
     subject_principal_id,capability_ids_json,resource_scope_json,mode,risk_tier,
     policy_version,issued_at,expires_at,nonce,grant_digest)
    VALUES (?,'tenant-1',?,?,?,?,?,?,?,?,?,?, 'policy-v1',?,?,?,?)`).run(
      input.grantId, input.parentGrantId, input.parentTaskId, input.childTaskId,
      issuerKind, issuerId, input.principalId ?? "agent-finance-1",
      JSON.stringify(input.capabilities ?? ["test.read"]),
      JSON.stringify(input.resources ?? [resource]),
      input.mode ?? "prepare", input.risk ?? "R2", now, input.expiresAt ?? later,
      input.nonce ?? ("nonce-" + input.grantId.padEnd(16, "x")), digest,
    );
}

describe("AI service-principal and delegation persistence foundation", () => {
  test("stores workload identity independently from a human account", () => {
    const db = createDatabase();
    try {
      insertPrincipal(db);
      expect(db.query("SELECT principal_id,tenant_id,agent_id FROM ai_active_service_principals").get())
        .toEqual({ principal_id: "agent-finance-1", tenant_id: "tenant-1", agent_id: "finance-reconciliation" });
      expect(() => db.query("UPDATE ai_service_principals SET agent_id='owner-1' WHERE principal_id='agent-finance-1'").run())
        .toThrow("service principal identity is immutable");
    } finally { db.close(); }
  });

  test("stores only credential digests and makes revocation effective", () => {
    const db = createDatabase();
    try {
      insertPrincipal(db);
      db.query(`INSERT INTO ai_service_principal_credentials
        (credential_id,principal_id,credential_digest,not_before,expires_at,created_at)
        VALUES ('cred-1','agent-finance-1',?,?,?,?)`).run(digest, now, later, now);
      db.query(`INSERT INTO ai_service_credential_revocations
        (revocation_id,credential_id,reason_code,actor_kind,actor_id,revoked_at)
        VALUES ('revoke-cred-1','cred-1','rotation','human','owner-1',?)`).run(now);
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_service_credentials").get())
        .toEqual({ count: 0 });
      expect(() => db.query("DELETE FROM ai_service_principal_credentials WHERE credential_id='cred-1'").run())
        .toThrow("service principal credentials are retained for audit");
    } finally { db.close(); }
  });

  test("requires exact parent-child task identity and an active service principal", () => {
    const db = createDatabase();
    try {
      insertTask(db, { taskId: parentTaskId, parentTaskId: null, principalKind: "human", principalId: "owner-1" });
      insertTask(db, { taskId: childTaskId, parentTaskId: parentTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      insertPrincipal(db);
      insertGrant(db, { grantId: "grant-root-0001", parentGrantId: null, parentTaskId, childTaskId });
      expect(db.query("SELECT grant_id FROM ai_active_delegation_grants").get())
        .toEqual({ grant_id: "grant-root-0001" });
      expect(() => db.query(`INSERT INTO ai_delegation_grant_revocations
        (revocation_id,grant_id,reason_code,actor_kind,actor_id,revoked_at)
        VALUES ('rev-root','grant-root-0001','cancelled','human','owner-1',?)`).run(now)).not.toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  });

  test("rejects a child grant that expands parent capabilities or expiry", () => {
    const db = createDatabase();
    try {
      insertTask(db, { taskId: parentTaskId, parentTaskId: null, principalKind: "human", principalId: "owner-1" });
      insertTask(db, { taskId: childTaskId, parentTaskId: parentTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      insertPrincipal(db);
      insertGrant(db, { grantId: "grant-root-0001", parentGrantId: null, parentTaskId, childTaskId });
      const nestedTask = "nested-task-0001";
      insertTask(db, { taskId: nestedTask, parentTaskId: childTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      expect(() => insertGrant(db, {
        grantId: "grant-child-0001", parentGrantId: "grant-root-0001",
        parentTaskId: childTaskId, childTaskId: nestedTask,
        capabilities: ["test.read", "finance.write"],
      })).toThrow("child delegation must be a strict subset of its active parent grant");
      expect(() => insertGrant(db, {
        grantId: "grant-child-0002", parentGrantId: "grant-root-0001",
        parentTaskId: childTaskId, childTaskId: nestedTask,
        expiresAt: "2099-11-20T20:00:00.000Z",
      })).toThrow("child delegation must be a strict subset of its active parent grant");
    } finally { db.close(); }
  });

  test("revokes all descendant grants when an ancestor is revoked", () => {
    const db = createDatabase();
    try {
      insertTask(db, { taskId: parentTaskId, parentTaskId: null, principalKind: "human", principalId: "owner-1" });
      insertTask(db, { taskId: childTaskId, parentTaskId: parentTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      insertPrincipal(db);
      insertGrant(db, { grantId: "grant-root-0001", parentGrantId: null, parentTaskId, childTaskId });
      const nestedTask = "nested-task-0001";
      insertTask(db, { taskId: nestedTask, parentTaskId: childTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      insertGrant(db, { grantId: "grant-child-0001", parentGrantId: "grant-root-0001", parentTaskId: childTaskId, childTaskId: nestedTask });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 2 });
      db.query(`INSERT INTO ai_delegation_grant_revocations
        (revocation_id,grant_id,reason_code,actor_kind,actor_id,revoked_at)
        VALUES ('rev-root','grant-root-0001','parent_cancelled','human','owner-1',?)`).run(now);
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  });

  test("does not issue a child grant from an already revoked ancestor", () => {
    const db = createDatabase();
    try {
      insertTask(db, { taskId: parentTaskId, parentTaskId: null, principalKind: "human", principalId: "owner-1" });
      insertTask(db, { taskId: childTaskId, parentTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      insertPrincipal(db);
      insertGrant(db, { grantId: "grant-root-0001", parentGrantId: null, parentTaskId, childTaskId });
      db.query(`INSERT INTO ai_delegation_grant_revocations
        (revocation_id,grant_id,reason_code,actor_kind,actor_id,revoked_at)
        VALUES ('rev-root','grant-root-0001','owner_revoked','human','owner-1',?)`).run(now);
      const nestedTask = "nested-task-0001";
      insertTask(db, { taskId: nestedTask, parentTaskId: childTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      expect(() => insertGrant(db, {
        grantId: "grant-child-after-revoke", parentGrantId: "grant-root-0001",
        parentTaskId: childTaskId, childTaskId: nestedTask,
      })).toThrow("child delegation must be a strict subset of its active parent grant");
    } finally { db.close(); }
  });

  test("makes service-principal revocation terminal and removes its grants from the active view", () => {
    const db = createDatabase();
    try {
      insertTask(db, { taskId: parentTaskId, parentTaskId: null, principalKind: "human", principalId: "owner-1" });
      insertTask(db, { taskId: childTaskId, parentTaskId: parentTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      insertPrincipal(db);
      insertGrant(db, { grantId: "grant-root-0001", parentGrantId: null, parentTaskId, childTaskId });
      db.query(`INSERT INTO ai_service_principal_status_events
        (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
        VALUES ('status-revoked','agent-finance-1',1,'revoked','credential_compromise','human','owner-1',?)`).run(now);
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 0 });
      expect(() => db.query(`INSERT INTO ai_service_principal_status_events
        (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
        VALUES ('status-reactivated','agent-finance-1',2,'active','reactivation','human','owner-1',?)`).run(now))
        .toThrow("revoked service principal identity cannot be reactivated");
    } finally { db.close(); }
  });

  test("keeps grants and revocation evidence immutable", () => {
    const db = createDatabase();
    try {
      insertTask(db, { taskId: parentTaskId, parentTaskId: null, principalKind: "human", principalId: "owner-1" });
      insertTask(db, { taskId: childTaskId, parentTaskId: parentTaskId, principalKind: "agent", principalId: "agent-finance-1" });
      insertPrincipal(db);
      insertGrant(db, { grantId: "grant-root-0001", parentGrantId: null, parentTaskId, childTaskId });
      expect(() => db.query("UPDATE ai_delegation_grants SET risk_tier='R0' WHERE grant_id='grant-root-0001'").run())
        .toThrow("delegation grants are immutable; revoke and issue a new grant");
      expect(() => db.query("DELETE FROM ai_delegation_grants WHERE grant_id='grant-root-0001'").run())
        .toThrow("delegation grants are append-only");
    } finally { db.close(); }
  });
});
