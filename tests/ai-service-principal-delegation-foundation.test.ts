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
const missionId = "44444444-4444-4444-8444-444444444444";
const parentTaskId = "11111111-1111-4111-8111-111111111111";
const childTaskId = "33333333-3333-4333-8333-333333333333";
const nestedTaskId = "77777777-7777-4777-8777-777777777777";
const correlationId = "22222222-2222-4222-8222-222222222222";
const resource = { type: "test_resource", id: "resource-1", tenantId: "tenant-1" };

function insertTask(db: Database, input: {
  taskId: string; parentTaskId: string | null; agentId: string;
  resources?: unknown[]; capabilities?: string[]; mode?: "read" | "prepare" | "execute";
  tenantId?: string; policyVersion?: string; version?: number;
}) {
  const tenantId = input.tenantId ?? "tenant-1";
  const envelope = {
    schemaVersion: 1, taskId: input.taskId, parentTaskId: input.parentTaskId,
    principal: { kind: "agent", id: input.agentId },
    tenantId, intent: "test", mode: input.mode ?? "read",
    resourceScope: input.resources ?? [resource],
    capabilityIds: input.capabilities ?? ["test.read"],
    policyVersion: input.policyVersion ?? "policy-v1",
    correlationId, createdAt: now, expiresAt: later,
  };
  db.query(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
     approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?, 'agent', ?, ?,NULL,NULL,?,'queued',?,?,?)`).run(
      input.taskId, tenantId, input.agentId, input.mode ?? "read",
      JSON.stringify(envelope), input.version ?? 0, now, now,
    );
}

function insertPrincipal(db: Database, input: {
  principalId: string; agentId: string;
}) {
  db.query(`INSERT INTO ai_service_principals
    (principal_id,tenant_id,agent_id,agent_version,created_at)
    VALUES (?, 'tenant-1', ?, 'v1', ?)`).run(input.principalId, input.agentId, now);
  db.query(`INSERT INTO ai_service_principal_status_events
    (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
    VALUES (?,?,0,'active','provisioned','human','owner-1',?)`)
    .run("status-" + input.principalId, input.principalId, now);
}

function seedRoot(db: Database) {
  insertTask(db, { taskId: parentTaskId, parentTaskId: null, agentId: "orchestrator" });
  insertTask(db, { taskId: childTaskId, parentTaskId: parentTaskId, agentId: "order-specialist" });
  insertPrincipal(db, { principalId: "workload-orchestrator", agentId: "orchestrator" });
  insertPrincipal(db, { principalId: "workload-specialist", agentId: "order-specialist" });
}

function insertGrant(db: Database, input: {
  grantId: string; parentTaskId: string; childTaskId: string;
  delegatedByAgentId?: string; delegateAgentId?: string;
  delegatedByPrincipalId?: string; delegatePrincipalId?: string;
  resources?: unknown[]; capabilities?: string[];
  modeCeiling?: "read" | "prepare"; riskCeiling?: "low" | "material";
  parentTaskVersion?: number; expiresAt?: string; revocationRef?: string;
  nonce?: string; mission?: string; requesterId?: string;
}) {
  db.query(`INSERT INTO ai_delegation_grants
    (grant_id,schema_version,mission_id,parent_task_id,child_task_id,
     delegated_by_agent_id,delegate_agent_id,delegated_by_principal_id,delegate_principal_id,
     requester_kind,requester_id,tenant_id,resources_json,capability_ids_json,
     mode_ceiling,risk_ceiling,policy_version,parent_task_version,correlation_id,
     nonce,issued_at,expires_at,revocation_ref,grant_digest)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      input.grantId, 2, input.mission ?? missionId, input.parentTaskId, input.childTaskId,
      input.delegatedByAgentId ?? "orchestrator", input.delegateAgentId ?? "order-specialist",
      input.delegatedByPrincipalId ?? "workload-orchestrator",
      input.delegatePrincipalId ?? "workload-specialist",
      "human", input.requesterId ?? "owner-1", "tenant-1",
      JSON.stringify(input.resources ?? [resource]),
      JSON.stringify(input.capabilities ?? ["test.read"]),
      input.modeCeiling ?? "read", input.riskCeiling ?? "low", "policy-v1",
      input.parentTaskVersion ?? 0, correlationId,
      input.nonce ?? ("nonce-" + input.grantId.padEnd(16, "x")),
      now, input.expiresAt ?? later, input.revocationRef ?? ("revoke-ref-" + input.grantId),
      digest,
    );
}

describe("AI service-principal and V2 delegation persistence foundation", () => {
  test("stores workload identity independently from human accounts", () => {
    const db = createDatabase();
    try {
      insertPrincipal(db, { principalId: "workload-orchestrator", agentId: "orchestrator" });
      expect(db.query("SELECT principal_id,tenant_id,agent_id FROM ai_active_service_principals").get())
        .toEqual({ principal_id: "workload-orchestrator", tenant_id: "tenant-1", agent_id: "orchestrator" });
      expect(() => db.query("UPDATE ai_service_principals SET agent_id='owner-1' WHERE principal_id='workload-orchestrator'").run())
        .toThrow("service principal identity is immutable");
    } finally { db.close(); }
  });

  test("stores only credential digests and makes credential revocation effective", () => {
    const db = createDatabase();
    try {
      insertPrincipal(db, { principalId: "workload-orchestrator", agentId: "orchestrator" });
      db.query(`INSERT INTO ai_service_principal_credentials
        (credential_id,principal_id,credential_digest,not_before,expires_at,created_at)
        VALUES ('cred-1','workload-orchestrator',?,?,?,?)`).run(digest, now, later, now);
      db.query(`INSERT INTO ai_service_credential_revocations
        (revocation_id,credential_id,reason_code,actor_kind,actor_id,revoked_at)
        VALUES ('revoke-cred-1','cred-1','rotation','human','owner-1',?)`).run(now);
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_service_credentials").get())
        .toEqual({ count: 0 });
      expect(() => db.query("DELETE FROM ai_service_principal_credentials WHERE credential_id='cred-1'").run())
        .toThrow("service principal credentials are retained for audit");
    } finally { db.close(); }
  });

  test("persists a V2 grant bound to exact parent/child tasks, mission, requester and workload identities", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      insertGrant(db, { grantId: "55555555-5555-4555-8555-555555555555", parentTaskId, childTaskId });
      expect(db.query(`SELECT schema_version,mission_id,parent_task_version,delegated_by_agent_id,
        delegate_agent_id,requester_kind,requester_id,mode_ceiling,risk_ceiling
        FROM ai_delegation_grants`).get()).toEqual({
          schema_version: 2, mission_id: missionId, parent_task_version: 0,
          delegated_by_agent_id: "orchestrator", delegate_agent_id: "order-specialist",
          requester_kind: "human", requester_id: "owner-1", mode_ceiling: "read", risk_ceiling: "low",
        });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 1 });
    } finally { db.close(); }
  });

  test("rejects stale parent versions and mode escalation", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      expect(() => insertGrant(db, {
        grantId: "55555555-5555-4555-8555-555555555555",
        parentTaskId, childTaskId, parentTaskVersion: 1,
      })).toThrow("V2 delegation grant must bind exact active tasks");
      expect(() => insertGrant(db, {
        grantId: "66666666-6666-4666-8666-666666666666",
        parentTaskId, childTaskId, modeCeiling: "prepare",
      })).toThrow("V2 delegation grant must bind exact active tasks");
    } finally { db.close(); }
  });

  test("rejects grant capability/resource expansion and child scope expansion", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      expect(() => insertGrant(db, {
        grantId: "55555555-5555-4555-8555-555555555555",
        parentTaskId, childTaskId, capabilities: ["test.read", "finance.write"],
      })).toThrow("V2 delegation grant must bind exact active tasks");
      expect(() => insertGrant(db, {
        grantId: "66666666-6666-4666-8666-666666666666",
        parentTaskId, childTaskId,
        resources: [resource, { type: "outside", id: "outside-1", tenantId: "tenant-1" }],
      })).toThrow("V2 delegation grant must bind exact active tasks");
      const childExtraResource = { type: "outside", id: "outside-1", tenantId: "tenant-1" };
      insertTask(db, {
        taskId: "88888888-8888-4888-8888-888888888888",
        parentTaskId, agentId: "order-specialist", resources: [resource, childExtraResource],
      });
      expect(() => insertGrant(db, {
        grantId: "99999999-9999-4999-8999-999999999999",
        parentTaskId, childTaskId: "88888888-8888-4888-8888-888888888888",
      })).toThrow("V2 child task exceeds persisted grant capability or resource scope");
    } finally { db.close(); }
  });

  test("rejects malformed resource objects and empty capability identifiers", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      const base = {
        parentTaskId, childTaskId,
      };
      expect(() => insertGrant(db, {
        ...base,
        grantId: "55555555-5555-4555-8555-555555555555",
        resources: [{ type: "test_resource", id: "resource-1" }],
      })).toThrow("V2 delegation grant must bind exact active tasks");
      expect(() => insertGrant(db, {
        ...base,
        grantId: "66666666-6666-4666-8666-666666666666",
        resources: ["not-an-object"],
      })).toThrow("V2 delegation grant must bind exact active tasks");
      expect(() => insertGrant(db, {
        ...base,
        grantId: "77777777-7777-4777-8777-777777777777",
        capabilities: ["test.read", "  "],
      })).toThrow("V2 delegation grant must bind exact active tasks");
      expect(db.query("SELECT COUNT(*) AS count FROM ai_delegation_grants").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  });

  test("requires nested delegation to retain requester, mission, agent identity and parent authority", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      insertPrincipal(db, { principalId: "workload-worker", agentId: "worker-agent" });
      insertGrant(db, { grantId: "55555555-5555-4555-8555-555555555555", parentTaskId, childTaskId });
      insertTask(db, { taskId: nestedTaskId, parentTaskId: childTaskId, agentId: "worker-agent" });
      insertGrant(db, {
        grantId: "77777777-7777-4777-8777-777777777777",
        parentTaskId: childTaskId, childTaskId: nestedTaskId,
        delegatedByAgentId: "order-specialist", delegateAgentId: "worker-agent",
        delegatedByPrincipalId: "workload-specialist", delegatePrincipalId: "workload-worker",
      });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 2 });
      const alternateChildTaskId = "88888888-8888-4888-8888-888888888888";
      insertTask(db, { taskId: alternateChildTaskId, parentTaskId: childTaskId, agentId: "worker-agent" });
      expect(() => insertGrant(db, {
        grantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        parentTaskId: childTaskId, childTaskId: alternateChildTaskId,
        delegatedByAgentId: "order-specialist", delegateAgentId: "worker-agent",
        delegatedByPrincipalId: "workload-specialist", delegatePrincipalId: "workload-worker",
        requesterId: "other-requester",
      })).toThrow("V2 child delegation exceeds its parent grant authority");
    } finally { db.close(); }
  });

  test("ancestor grant revocation invalidates all descendant grants and blocks further delegation", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      insertPrincipal(db, { principalId: "workload-worker", agentId: "worker-agent" });
      insertGrant(db, { grantId: "55555555-5555-4555-8555-555555555555", parentTaskId, childTaskId });
      insertTask(db, { taskId: nestedTaskId, parentTaskId: childTaskId, agentId: "worker-agent" });
      insertGrant(db, {
        grantId: "77777777-7777-4777-8777-777777777777",
        parentTaskId: childTaskId, childTaskId: nestedTaskId,
        delegatedByAgentId: "order-specialist", delegateAgentId: "worker-agent",
        delegatedByPrincipalId: "workload-specialist", delegatePrincipalId: "workload-worker",
      });
      db.query(`INSERT INTO ai_delegation_grant_revocations
        (revocation_id,grant_id,revocation_ref,reason_code,actor_kind,actor_id,revoked_at)
        VALUES ('rev-root','55555555-5555-4555-8555-555555555555','revoke-ref-55555555-5555-4555-8555-555555555555','owner_revoked','human','owner-1',?)`).run(now);
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  });

  test("rejects malformed timestamps in workload status, credential and delegation records", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      expect(() => db.query(`INSERT INTO ai_service_principal_status_events
        (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
        VALUES ('status-invalid-time','workload-orchestrator',1,'suspended','security_hold','human','owner-1',?)`)
        .run("not-a-timestamp")).toThrow();
      expect(() => db.query(`INSERT INTO ai_service_principal_credentials
        (credential_id,principal_id,credential_digest,not_before,expires_at,created_at)
        VALUES ('credential-invalid-time','workload-orchestrator',?,?,?,?)`)
        .run(digest, "not-a-timestamp", later, now)).toThrow();
      expect(() => insertGrant(db, {
        grantId: "55555555-5555-4555-8555-555555555555",
        parentTaskId, childTaskId, expiresAt: "not-a-timestamp",
      })).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM ai_service_principal_status_events").get())
        .toEqual({ count: 1 });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_service_principal_credentials").get())
        .toEqual({ count: 0 });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_delegation_grants").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  });

  test("rejects backdated service-principal status events", () => {
    const db = createDatabase();
    try {
      insertPrincipal(db, { principalId: "workload-orchestrator", agentId: "orchestrator" });
      expect(() => db.query(`INSERT INTO ai_service_principal_status_events
        (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
        VALUES ('status-backdated','workload-orchestrator',1,'suspended','security_hold','human','owner-1',?)`)
        .run("2099-11-20T17:59:59.000Z"))
        .toThrow("service principal status timestamp must be monotonic");
      expect(db.query("SELECT COUNT(*) AS count FROM ai_service_principal_status_events")
        .get()).toEqual({ count: 1 });
    } finally { db.close(); }
  });

  test("makes service-principal revocation terminal and invalidates its grants", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      insertGrant(db, { grantId: "55555555-5555-4555-8555-555555555555", parentTaskId, childTaskId });
      db.query(`INSERT INTO ai_service_principal_status_events
        (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
        VALUES ('status-revoked','workload-specialist',1,'revoked','credential_compromise','human','owner-1',?)`).run(now);
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 0 });
      expect(() => db.query(`INSERT INTO ai_service_principal_status_events
        (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
        VALUES ('status-reactivated','workload-specialist',2,'active','reactivation','human','owner-1',?)`).run(now))
        .toThrow("revoked service principal identity cannot be reactivated");
    } finally { db.close(); }
  });

  test("rejects cyclic parent-task ancestry before persisting a grant", () => {
    const db = createDatabase();
    try {
      insertTask(db, { taskId: parentTaskId, parentTaskId: childTaskId, agentId: "orchestrator" });
      insertTask(db, { taskId: childTaskId, parentTaskId, agentId: "order-specialist" });
      insertPrincipal(db, { principalId: "workload-orchestrator", agentId: "orchestrator" });
      insertPrincipal(db, { principalId: "workload-specialist", agentId: "order-specialist" });
      expect(() => insertGrant(db, {
        grantId: "55555555-5555-4555-8555-555555555555", parentTaskId, childTaskId,
      })).toThrow("V2 delegation grant must bind exact active tasks");
    } finally { db.close(); }
  });

  test("parent task version changes invalidate its persisted grants", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      insertGrant(db, { grantId: "55555555-5555-4555-8555-555555555555", parentTaskId, childTaskId });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 1 });
      db.query("UPDATE ai_task_runs SET version=version+1 WHERE task_id=?").run(parentTaskId);
      expect(db.query("SELECT COUNT(*) AS count FROM ai_active_delegation_grants").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  });

  test("keeps grants and revocation evidence immutable", () => {
    const db = createDatabase();
    try {
      seedRoot(db);
      insertGrant(db, { grantId: "55555555-5555-4555-8555-555555555555", parentTaskId, childTaskId });
      expect(() => db.query("UPDATE ai_delegation_grants SET risk_ceiling='material' WHERE grant_id='55555555-5555-4555-8555-555555555555'").run())
        .toThrow("delegation grants are immutable; revoke and issue a new grant");
      expect(() => db.query("DELETE FROM ai_delegation_grants WHERE grant_id='55555555-5555-4555-8555-555555555555'").run())
        .toThrow("delegation grants are append-only");
    } finally { db.close(); }
  });
});
