import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { D1Database } from "@cloudflare/workers-types";
import { persistAiMissionChildTask } from "../src/lib/ai/mission-child-task-ledger";
import { claimAiMissionChildExecution, inspectAiMissionChildExecutionClaim, transitionClaimedMissionChildToPolicyChecked, inspectClaimedMissionChildForDispatch } from "../src/lib/ai/mission-child-claim-ledger";
import { transitionAiTaskRun } from "../src/lib/ai/task-state-ledger";
import { loadMissionRecoverySnapshot } from "../src/lib/ai/mission-recovery-snapshot";
import { planPersistedMissionChildDispatchReadiness } from "../src/lib/ai/mission-persisted-dispatch-readiness";
import { authorizeClaimedMissionChildForDispatch } from "../src/lib/ai/mission-child-final-authorization";
import { commitAuthorizedMissionChildDispatch } from "../src/lib/ai/mission-child-dispatch-ledger";
import { authorizeAndCommitMissionChildDispatch } from "../src/lib/ai/mission-child-dispatch-service";
import { claimMissionChildExecutionLease, inspectMissionChildExecutionReadiness, startMissionChildExecution, settleMissionChildExecutionLease } from "../src/lib/ai/mission-child-execution-ledger";
import { prepareMissionChildExecution } from "../src/lib/ai/mission-child-execution-service";
import { createMissionChildEffectContract, hashMissionChildEffectPayload, prepareMissionChildEffect, recordMissionChildEffectOutcome, recordMissionChildEffectReconciliation, inspectMissionChildEffectRecovery } from "../src/lib/ai/mission-child-effect-journal";

const parentId = "11111111-1111-4111-8111-111111111111";
const childId = "33333333-3333-4333-8333-333333333333";
const tenantId = "tenant-1";
const principalId = "user-1";
const now = "2026-11-15T07:00:00.000Z";
const parent = {
  schemaVersion: 1, taskId: parentId, parentTaskId: null,
  principal: { kind: "human", id: principalId }, tenantId,
  intent: "mission.read", mode: "read",
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId }],
  capabilityIds: ["catalog.public.read"], policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-15T06:59:00.000Z",
  expiresAt: "2026-11-15T07:10:00.000Z",
};
const plan = {
  accepted: true, executable: false, goal: "Read catalog",
  orderedSteps: [{
    stepId: "catalog", capabilityId: "catalog.public.read",
    dependsOn: [], assignedAgentId: "catalog-guide",
  }],
};
const child = {
  schemaVersion: 1, taskId: childId, parentTaskId: parentId,
  principal: { kind: "human", id: principalId }, tenantId,
  intent: "catalog.public.read", mode: "read",
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId }],
  capabilityIds: ["catalog.public.read"], policyVersion: "policy-v1",
  correlationId: parent.correlationId,
  createdAt: "2026-11-15T06:59:30.000Z",
  expiresAt: "2026-11-15T07:09:00.000Z",
};

function asD1(db: Database): Pick<D1Database, "prepare" | "batch"> {
  const adapter = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        runSync() { return db.query(sql).run(...values as never[]); },
        first() { return db.query(sql).get(...values as never[]); },
      };
    },
    async batch(statements: Array<{ runSync(): { changes: number } }>) {
      const transaction = db.transaction(() => statements.map((statement) => statement.runSync()));
      return transaction().map((result) => ({ meta: { changes: result.changes } }));
    },
  };
  return adapter as unknown as Pick<D1Database, "prepare" | "batch">;
}

async function setup() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const root = new URL("../migrations/", import.meta.url).pathname;
  for (const name of [
    "0186_ai_task_state_ledger.sql",
    "0187_ai_task_state_transition_guards.sql",
    "0205_ai_task_runs_start_queued.sql",
    "0207_ai_policy_checked_failure_transition.sql",
    "0208_ai_mission_plan_ledger.sql",
    "0209_ai_mission_child_links.sql",
    "0210_ai_mission_dependency_persistence_guard.sql",
    "0211_ai_mission_child_execution_claims.sql",
    "0212_ai_mission_child_claim_guards.sql",
    "0213_ai_mission_child_claim_event_guard.sql",
    "0214_ai_mission_child_claim_insert_guard.sql",
    "0215_ai_mission_child_claim_lease_bound.sql",
    "0216_ai_mission_child_claim_dispatch_binding.sql",
    "0217_ai_mission_child_dispatch_receipts.sql",
    "0218_ai_mission_child_execution_leases.sql",
    "0219_ai_mission_child_execution_phase.sql",
    "0220_ai_mission_child_effect_journal.sql",
    "0221_ai_mission_child_effect_reconciliation.sql",
    "0222_ai_mission_child_execution_start_binding.sql",
    "0223_ai_mission_child_execution_effect_settlement_guard.sql",
    "0224_ai_mission_child_execution_claim_deadline.sql",
    "0225_ai_mission_child_effect_start_timestamp_guard.sql",
    "0226_ai_mission_child_execution_settlement_start_time.sql",
  ]) db.exec(readFileSync(root + name, "utf8"));

  db.query(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?,?,?,?,NULL,NULL,?,'queued',0,?,?)`).run(
    parentId, tenantId, "human", principalId, "read", JSON.stringify(parent),
    parent.createdAt, parent.createdAt,
  );
  db.query(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,0,NULL,'queued','human',?,'task_created',?)`).run(
    `ai-task-event:${parentId}:0`, parentId, principalId, parent.createdAt,
  );
  db.query("UPDATE ai_task_runs SET state='policy_checked',version=1,updated_at=? WHERE task_id=? AND state='queued' AND version=0")
    .run(now, parentId);
  db.query(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,1,'queued','policy_checked','system','policy','task_policy_authorized',?)`).run(
    `ai-task-event:${parentId}:1`, parentId, now,
  );
  const serializedPlan = JSON.stringify(plan);
  db.query(`INSERT INTO ai_mission_plans
    (parent_task_id,tenant_id,principal_id,plan_json,plan_digest,created_at)
    VALUES (?,?,?,?,?,?)`).run(
    parentId, tenantId, principalId, serializedPlan,
    createHash("sha256").update(serializedPlan).digest("hex"), now,
  );

  const persisted = await persistAiMissionChildTask(asD1(db), {
    parentTask: parent, plan: plan as never, stepId: "catalog", childTask: child,
    authorizationContext: {
      authenticated: true, actorId: principalId, role: "customer",
      tenantId, now, resourceOwners: {},
    },
    now,
  });
  expect(persisted).toMatchObject({ ok: true, state: "queued" });
  return db;
}

const claimInput = (overrides: Record<string, unknown> = {}) => ({
  taskId: childId, parentTaskId: parentId, tenantId, principalId,
  workerId: "worker-alpha", leaseToken: "lease-token-00000001",
  expectedTaskVersion: 0, expectedParentVersion: 1,
  now, leaseExpiresAt: "2026-11-15T07:02:00.000Z",
  ...overrides,
});

async function commitTestDispatch(db: Database) {
  return commitAuthorizedMissionChildDispatch(asD1(db), {
    taskId: childId,
    parentTaskId: parentId,
    tenantId,
    principalId,
    workerId: "worker-alpha",
    leaseToken: "lease-token-00000001",
    expectedTaskVersion: 1,
    expectedParentVersion: 1,
    attempt: 1,
    agentId: "catalog-guide",
    authorizationCheckedAt: "2026-11-15T07:00:40.000Z",
    dispatchedAt: "2026-11-15T07:00:45.000Z",
  });
}

test("mission child claim is exclusive while its durable lease is active", async () => {
  const db = await setup();
  try {
    const first = await claimAiMissionChildExecution(asD1(db), claimInput());
    const replay = await claimAiMissionChildExecution(asD1(db), claimInput());
    const second = await claimAiMissionChildExecution(asD1(db), claimInput({
      workerId: "worker-beta", leaseToken: "lease-token-00000002",
    }));
    expect(first).toMatchObject({
      ok: true, executable: false, attempt: 1, reclaimed: false,
      taskVersion: 0, parentVersion: 1,
    });
    expect(replay).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    expect(second).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claim_events").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
    const recovery = await loadMissionRecoverySnapshot(asD1(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now: "2026-11-15T07:00:30.000Z", staleAfterMs: 0,
    });
    expect(recovery).toMatchObject({
      ok: true, executable: false,
      recovery: {
        timeoutCandidates: [], staleRequiresReconciliation: [],
        leased: [{ taskId: childId, leaseExpiresAt: "2026-11-15T07:02:00.000Z" }],
      },
    });
    const readiness = await planPersistedMissionChildDispatchReadiness(asD1(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now: "2026-11-15T07:00:30.000Z",
      authorizationByTaskId: {
        [childId]: {
          authenticated: true, actorId: principalId, role: "customer",
          tenantId, now: "2026-11-15T07:00:30.000Z", resourceOwners: {},
        },
      },
      handlers: {},
    });
    expect(readiness).toMatchObject({
      accepted: true, executable: false,
      readiness: {
        ready: [],
        deferred: [{ taskId: childId, reason: "active_claim" }],
      },
    });
    const afterExpiry = await planPersistedMissionChildDispatchReadiness(asD1(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now: "2026-11-15T07:02:00.000Z",
      authorizationByTaskId: {
        [childId]: {
          authenticated: true, actorId: principalId, role: "customer",
          tenantId, now: "2026-11-15T07:02:00.000Z", resourceOwners: {},
        },
      },
      handlers: {},
    });
    expect(afterExpiry).toMatchObject({
      accepted: true, executable: false,
      readiness: {
        ready: [],
        deferred: [{ taskId: childId, reason: "handler_unavailable" }],
      },
    });
  } finally { db.close(); }
});

test("expired mission child lease can be reclaimed once with a new durable attempt", async () => {
  const db = await setup();
  try {
    const first = await claimAiMissionChildExecution(asD1(db), claimInput());
    expect(first).toMatchObject({ ok: true, attempt: 1 });
    const reclaimed = await claimAiMissionChildExecution(asD1(db), claimInput({
      workerId: "worker-beta", leaseToken: "lease-token-00000002",
      now: "2026-11-15T07:02:01.000Z",
      leaseExpiresAt: "2026-11-15T07:04:00.000Z",
    }));
    expect(reclaimed).toMatchObject({
      ok: true, executable: false, attempt: 2, reclaimed: true,
      workerId: "worker-beta",
    });
    expect(db.query("SELECT event_type,attempt FROM ai_mission_child_claim_events ORDER BY attempt").all())
      .toEqual([{ event_type: "claimed", attempt: 1 }, { event_type: "reclaimed", attempt: 2 }]);
  } finally { db.close(); }
});

test("claim rejects stale parent versions and cancelled parent missions", async () => {
  const db = await setup();
  try {
    const stale = await claimAiMissionChildExecution(asD1(db), claimInput({
      expectedParentVersion: 0,
    }));
    expect(stale).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    const cancelled = await transitionAiTaskRun(asD1(db), {
      taskId: parentId, from: "policy_checked", to: "cancelled",
      expectedVersion: 1, actor: { kind: "human", id: principalId },
      reasonCode: "owner_cancelled", now: "2026-11-15T07:00:01.000Z",
    });
    expect(cancelled).toMatchObject({ ok: true, state: "cancelled", version: 2 });
    const rejected = await claimAiMissionChildExecution(asD1(db), claimInput({
      expectedParentVersion: 2,
      now: "2026-11-15T07:00:02.000Z",
      leaseExpiresAt: "2026-11-15T07:02:00.000Z",
    }));
    expect(rejected).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("claim enforces bounded positive lease duration before touching storage", async () => {
  const db = await setup();
  try {
    const result = await claimAiMissionChildExecution(asD1(db), claimInput({
      leaseExpiresAt: "2026-11-15T07:06:00.000Z",
    }));
    expect(result).toEqual({ ok: false, executable: false, reason: "invalid_input" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("claim rejects a child whose queued version changed after readiness was observed", async () => {
  const db = await setup();
  try {
    const transitioned = await transitionAiTaskRun(asD1(db), {
      taskId: childId, from: "queued", to: "policy_checked",
      expectedVersion: 0, actor: { kind: "system", id: "policy" },
      reasonCode: "child_policy_checked", now: "2026-11-15T07:00:01.000Z",
    });
    expect(transitioned).toMatchObject({ ok: true, state: "policy_checked", version: 1 });
    const rejected = await claimAiMissionChildExecution(asD1(db), claimInput({
      expectedTaskVersion: 1,
      now: "2026-11-15T07:00:02.000Z",
      leaseExpiresAt: "2026-11-15T07:02:00.000Z",
    }));
    expect(rejected).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claim_events").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("claim rejects an expired child envelope even while its parent remains valid", async () => {
  const db = await setup();
  try {
    const rejected = await claimAiMissionChildExecution(asD1(db), claimInput({
      now: "2026-11-15T07:09:01.000Z",
      leaseExpiresAt: "2026-11-15T07:11:00.000Z",
    }));
    expect(rejected).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("claim rejects an expired root mission envelope", async () => {
  const db = await setup();
  try {
    const rejected = await claimAiMissionChildExecution(asD1(db), claimInput({
      now: "2026-11-15T07:10:01.000Z",
      leaseExpiresAt: "2026-11-15T07:12:00.000Z",
    }));
    expect(rejected).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("claim inspection confirms exact worker ownership and current parent/child versions", async () => {
  const db = await setup();
  try {
    const claimed = await claimAiMissionChildExecution(asD1(db), claimInput());
    expect(claimed).toMatchObject({ ok: true, attempt: 1 });
    const inspected = await inspectAiMissionChildExecutionClaim(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    expect(inspected).toMatchObject({
      accepted: true, executable: false, attempt: 1,
      taskVersion: 0, parentVersion: 1,
      leaseExpiresAt: "2026-11-15T07:02:00.000Z",
    });
    const wrongOwner = await inspectAiMissionChildExecutionClaim(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-beta", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    expect(wrongOwner).toEqual({ accepted: false, executable: false, reason: "claim_not_owned" });
    const expired = await inspectAiMissionChildExecutionClaim(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:02:00.000Z",
    });
    expect(expired).toEqual({ accepted: false, executable: false, reason: "claim_not_owned" });
  } finally { db.close(); }
});

test("claim inspection fails closed after the parent version or state changes", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    const cancelled = await transitionAiTaskRun(asD1(db), {
      taskId: parentId, from: "policy_checked", to: "cancelled",
      expectedVersion: 1, actor: { kind: "human", id: principalId },
      reasonCode: "owner_cancelled", now: "2026-11-15T07:00:01.000Z",
    });
    expect(cancelled).toMatchObject({ ok: true, state: "cancelled", version: 2 });
    const inspected = await inspectAiMissionChildExecutionClaim(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:02.000Z",
    });
    expect(inspected).toEqual({ accepted: false, executable: false, reason: "claim_not_owned" });
  } finally { db.close(); }
});

test("database guards reject early claim replacement and claim deletion", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    expect(() => db.query(`UPDATE ai_mission_child_claims
      SET attempt=attempt+1,claimed_at=?,lease_expires_at=?
      WHERE task_id=?`).run(
      "2026-11-15T07:01:00.000Z", "2026-11-15T07:03:00.000Z", childId,
    )).toThrow();
    expect(() => db.query("DELETE FROM ai_mission_child_claims WHERE task_id=?").run(childId))
      .toThrow();
    expect(db.query("SELECT attempt FROM ai_mission_child_claims WHERE task_id=?").get(childId))
      .toEqual({ attempt: 1 });
  } finally { db.close(); }
});

test("database guard rejects claim audit events without a matching current claim", async () => {
  const db = await setup();
  try {
    expect(() => db.query(`INSERT INTO ai_mission_child_claim_events
      (id,task_id,attempt,event_type,worker_id,task_version,parent_version,occurred_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(
      "forged-claim-event", childId, 1, "claimed", "worker-forged", 0, 1, now,
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claim_events").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("database guard rejects an initial claim without a live linked queued child", async () => {
  const db = await setup();
  try {
    expect(() => db.query(`INSERT INTO ai_mission_child_claims
      (task_id,parent_task_id,tenant_id,principal_id,worker_id,lease_token,
       task_version,parent_version,attempt,claimed_at,lease_expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      childId, parentId, tenantId, principalId, "worker-forged",
      "forged-lease-token-000001", 9, 9, 1, now, "2026-11-15T07:02:00.000Z",
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("database enforces the five-minute lease ceiling for direct inserts", async () => {
  const db = await setup();
  try {
    expect(() => db.query(`INSERT INTO ai_mission_child_claims
      (task_id,parent_task_id,tenant_id,principal_id,worker_id,lease_token,
       task_version,parent_version,attempt,claimed_at,lease_expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      childId, parentId, tenantId, principalId, "worker-alpha",
      "lease-token-00000001", 0, 1, 1, now, "2026-11-15T07:06:00.000Z",
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("parallel workers cannot acquire the same child lease", async () => {
  const db = await setup();
  try {
    const [left, right] = await Promise.all([
      claimAiMissionChildExecution(asD1(db), claimInput({
        workerId: "worker-left", leaseToken: "lease-token-parallel-01",
      })),
      claimAiMissionChildExecution(asD1(db), claimInput({
        workerId: "worker-right", leaseToken: "lease-token-parallel-02",
      })),
    ]);
    const successes = [left, right].filter((result) => result.ok);
    const conflicts = [left, right].filter((result) =>
      !result.ok && result.reason === "claim_conflict");
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claim_events").get())
      .toEqual({ count: 1 });
  } finally { db.close(); }
});

test("claim inspection rejects a child whose state version advanced after acquisition", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    const transitioned = await transitionAiTaskRun(asD1(db), {
      taskId: childId, from: "queued", to: "policy_checked",
      expectedVersion: 0, actor: { kind: "system", id: "policy" },
      reasonCode: "child_policy_checked", now: "2026-11-15T07:00:01.000Z",
    });
    expect(transitioned).toMatchObject({ ok: true, state: "policy_checked", version: 1 });
    const inspected = await inspectAiMissionChildExecutionClaim(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:02.000Z",
    });
    expect(inspected).toEqual({ accepted: false, executable: false, reason: "claim_not_owned" });
  } finally { db.close(); }
});

test("claim rejects a child row whose last update is later than the claim clock", async () => {
  const db = await setup();
  try {
    db.query("UPDATE ai_task_runs SET updated_at=? WHERE task_id=?")
      .run("2026-11-15T07:00:02.000Z", childId);
    const rejected = await claimAiMissionChildExecution(asD1(db), claimInput({
      now: "2026-11-15T07:00:01.000Z",
      leaseExpiresAt: "2026-11-15T07:02:00.000Z",
    }));
    expect(rejected).toEqual({ ok: false, executable: false, reason: "claim_conflict" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("database guard rejects a direct claim when child or parent rows are future-dated", async () => {
  for (const target of ["child", "parent"] as const) {
    const db = await setup();
    try {
      const taskId = target === "child" ? childId : parentId;
      db.query("UPDATE ai_task_runs SET updated_at=? WHERE task_id=?")
        .run("2026-11-15T07:00:02.000Z", taskId);
      expect(() => db.query(`INSERT INTO ai_mission_child_claims
        (task_id,parent_task_id,tenant_id,principal_id,worker_id,lease_token,
         task_version,parent_version,attempt,claimed_at,lease_expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
        childId, parentId, tenantId, principalId, "worker-forged",
        "forged-lease-token-000001", 0, 1, 1, now, "2026-11-15T07:02:00.000Z",
      )).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  }
});

test("claim inspection rejects future-dated parent or child task rows", async () => {
  for (const target of ["child", "parent"] as const) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      const taskId = target === "child" ? childId : parentId;
      db.query("UPDATE ai_task_runs SET updated_at=? WHERE task_id=?")
        .run("2026-11-15T07:00:02.000Z", taskId);
      const inspected = await inspectAiMissionChildExecutionClaim(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 0, expectedParentVersion: 1,
        now: "2026-11-15T07:00:01.000Z",
      });
      expect(inspected).toEqual({
        accepted: false, executable: false, reason: "claim_not_owned",
      });
    } finally { db.close(); }
  }
});

test("claim acquisition rejects child and parent envelope identity or mode drift", async () => {
  const cases = [
    { taskId: childId, path: "$.taskId", value: "44444444-4444-4444-8444-444444444444" },
    { taskId: childId, path: "$.mode", value: "write" },
    { taskId: parentId, path: "$.taskId", value: "55555555-5555-4555-8555-555555555555" },
    { taskId: childId, path: "$.principal.kind", value: "agent" },
    { taskId: parentId, path: "$.principal.kind", value: "agent" },
    { taskId: parentId, path: "$.mode", value: "write" },
  ];
  for (const item of cases) {
    const db = await setup();
    try {
      db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,?,?) WHERE task_id=?")
        .run(item.path, item.value, item.taskId);
      const rejected = await claimAiMissionChildExecution(asD1(db), claimInput());
      expect(rejected).toEqual({
        ok: false, executable: false, reason: "claim_conflict",
      });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  }
});

test("database insert trigger rejects claims when an immutable envelope identity is corrupted", async () => {
  const db = await setup();
  try {
    db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,'$.taskId',?) WHERE task_id=?")
      .run("44444444-4444-4444-8444-444444444444", childId);
    expect(() => db.query(`INSERT INTO ai_mission_child_claims
      (task_id,parent_task_id,tenant_id,principal_id,worker_id,lease_token,
       task_version,parent_version,attempt,claimed_at,lease_expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      childId, parentId, tenantId, principalId, "worker-forged",
      "forged-lease-token-000001", 0, 1, 1, now, "2026-11-15T07:02:00.000Z",
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("claim lease cannot outlive either the child or root mission deadline", async () => {
  for (const target of ["child", "parent"] as const) {
    const db = await setup();
    try {
      const taskId = target === "child" ? childId : parentId;
      db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,'$.expiresAt',?) WHERE task_id=?")
        .run("2026-11-15T07:01:00.000Z", taskId);
      const rejected = await claimAiMissionChildExecution(asD1(db), claimInput({
        leaseExpiresAt: "2026-11-15T07:02:00.000Z",
      }));
      expect(rejected).toEqual({
        ok: false, executable: false, reason: "claim_conflict",
      });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  }
});

test("database insert guard rejects a lease extending beyond an envelope deadline", async () => {
  const db = await setup();
  try {
    db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,'$.expiresAt',?) WHERE task_id=?")
      .run("2026-11-15T07:01:00.000Z", childId);
    expect(() => db.query(`INSERT INTO ai_mission_child_claims
      (task_id,parent_task_id,tenant_id,principal_id,worker_id,lease_token,
       task_version,parent_version,attempt,claimed_at,lease_expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      childId, parentId, tenantId, principalId, "worker-forged",
      "forged-lease-token-000001", 0, 1, 1, now, "2026-11-15T07:02:00.000Z",
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("claim inspection revalidates child and parent envelope identity and read mode", async () => {
  const cases = [
    { taskId: childId, path: "$.taskId", value: "44444444-4444-4444-8444-444444444444" },
    { taskId: childId, path: "$.mode", value: "write" },
    { taskId: parentId, path: "$.mode", value: "write" },
    { taskId: childId, path: "$.principal.kind", value: "agent" },
    { taskId: parentId, path: "$.principal.kind", value: "agent" },
  ];
  for (const item of cases) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,?,?) WHERE task_id=?")
        .run(item.path, item.value, item.taskId);
      const inspected = await inspectAiMissionChildExecutionClaim(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 0, expectedParentVersion: 1,
        now: "2026-11-15T07:00:01.000Z",
      });
      expect(inspected).toEqual({
        accepted: false, executable: false, reason: "claim_not_owned",
      });
    } finally { db.close(); }
  }
});

test("claim inspection rejects a lease that no longer fits within either task deadline", async () => {
  for (const target of ["child", "parent"] as const) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      const taskId = target === "child" ? childId : parentId;
      db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,'$.expiresAt',?) WHERE task_id=?")
        .run("2026-11-15T07:00:30.000Z", taskId);
      const inspected = await inspectAiMissionChildExecutionClaim(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 0, expectedParentVersion: 1,
        now: "2026-11-15T07:00:01.000Z",
      });
      expect(inspected).toEqual({
        accepted: false, executable: false, reason: "claim_not_owned",
      });
    } finally { db.close(); }
  }
});

test("database insert trigger rejects non-human principal kinds in either task envelope", async () => {
  for (const taskId of [childId, parentId]) {
    const db = await setup();
    try {
      db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,'$.principal.kind',?) WHERE task_id=?")
        .run("agent", taskId);
      expect(() => db.query(`INSERT INTO ai_mission_child_claims
        (task_id,parent_task_id,tenant_id,principal_id,worker_id,lease_token,
         task_version,parent_version,attempt,claimed_at,lease_expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
        childId, parentId, tenantId, principalId, "worker-forged",
        "forged-lease-token-000001", 0, 1, 1, now, "2026-11-15T07:02:00.000Z",
      )).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_claims").get())
        .toEqual({ count: 0 });
    } finally { db.close(); }
  }
});

test("database reclaim trigger rejects a changed principal kind in either envelope", async () => {
  for (const taskId of [childId, parentId]) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      db.query("UPDATE ai_task_runs SET envelope_json=json_set(envelope_json,'$.principal.kind',?) WHERE task_id=?")
        .run("agent", taskId);
      expect(() => db.query(`UPDATE ai_mission_child_claims
        SET worker_id=?,lease_token=?,attempt=attempt+1,claimed_at=?,lease_expires_at=?
        WHERE task_id=?`).run(
        "worker-reclaimer", "reclaimed-lease-token-0001",
        "2026-11-15T07:03:00.000Z", "2026-11-15T07:04:00.000Z", childId,
      )).toThrow();
      expect(db.query("SELECT attempt FROM ai_mission_child_claims WHERE task_id=?").get(childId))
        .toEqual({ attempt: 1 });
    } finally { db.close(); }
  }
});

test("claimed child advances to policy_checked with its claim version and audit event atomically", async () => {
  const db = await setup();
  try {
    const claimed = await claimAiMissionChildExecution(asD1(db), claimInput());
    expect(claimed).toMatchObject({ ok: true, executable: false, taskVersion: 0, parentVersion: 1 });
    const advanced = await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    expect(advanced).toMatchObject({
      accepted: true, executable: false, taskId: childId, parentTaskId: parentId,
      workerId: "worker-alpha", attempt: 1, taskVersion: 1,
      parentVersion: 1, state: "policy_checked",
      leaseExpiresAt: "2026-11-15T07:02:00.000Z",
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "policy_checked", version: 1 });
    expect(db.query("SELECT task_version,parent_version,attempt FROM ai_mission_child_claims WHERE task_id=?").get(childId))
      .toEqual({ task_version: 1, parent_version: 1, attempt: 1 });
    expect(db.query("SELECT from_state,to_state,version,actor_kind,actor_id,reason_code FROM ai_task_state_events WHERE task_id=? ORDER BY version")
      .all(childId)).toEqual([
        { from_state: null, to_state: "queued", version: 0, actor_kind: "human", actor_id: principalId, reason_code: "task_created" },
        { from_state: "queued", to_state: "policy_checked", version: 1, actor_kind: "system", actor_id: "mission-child-dispatch-gate", reason_code: "claimed_child_policy_checked" },
      ]);
  } finally { db.close(); }
});

test("claim-bound child transition fails closed for wrong owner, expired lease, or stale parent", async () => {
  for (const mode of ["wrong_owner", "expired_lease", "stale_parent"] as const) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      if (mode === "stale_parent") {
        await transitionAiTaskRun(asD1(db), {
          taskId: parentId, from: "policy_checked", to: "cancelled",
          expectedVersion: 1, actor: { kind: "human", id: principalId },
          reasonCode: "owner_cancelled", now: "2026-11-15T07:00:10.000Z",
        });
      }
      const advanced = await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: mode === "wrong_owner" ? "worker-beta" : "worker-alpha",
        leaseToken: "lease-token-00000001",
        expectedTaskVersion: 0, expectedParentVersion: 1,
        now: mode === "expired_lease" ? "2026-11-15T07:02:00.000Z" : "2026-11-15T07:00:30.000Z",
      });
      expect(advanced).toEqual({
        accepted: false, executable: false, reason: "claim_not_owned",
      });
      expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
        .toEqual({ state: "queued", version: 0 });
      expect(db.query("SELECT task_version,attempt FROM ai_mission_child_claims WHERE task_id=?").get(childId))
        .toEqual({ task_version: 0, attempt: 1 });
      expect(db.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=? AND version=1").get(childId))
        .toEqual({ count: 0 });
    } finally { db.close(); }
  }
});

test("database rejects claim-version advancement unless it exactly follows the child state transition", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    expect(() => db.query("UPDATE ai_mission_child_claims SET task_version=task_version+1 WHERE task_id=?")
      .run(childId)).toThrow();
    expect(db.query("SELECT task_version,attempt FROM ai_mission_child_claims WHERE task_id=?").get(childId))
      .toEqual({ task_version: 0, attempt: 1 });
  } finally { db.close(); }
});

test("post-transition claim inspection validates the new child version and audit event", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    const advanced = await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    expect(advanced).toMatchObject({ accepted: true, taskVersion: 1 });
    const inspected = await inspectClaimedMissionChildForDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1,
      now: "2026-11-15T07:00:45.000Z",
    });
    expect(inspected).toMatchObject({
      accepted: true, executable: false, taskId: childId, parentTaskId: parentId,
      attempt: 1, taskVersion: 1, parentVersion: 1, state: "policy_checked",
    });
    const wrongVersion = await inspectClaimedMissionChildForDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:45.000Z",
    });
    expect(wrongVersion).toEqual({
      accepted: false, executable: false, reason: "claim_not_owned",
    });
  } finally { db.close(); }
});

test("post-transition dispatch inspection rejects a cancelled parent and expired lease", async () => {
  for (const mode of ["cancelled_parent", "expired_lease"] as const) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 0, expectedParentVersion: 1,
        now: "2026-11-15T07:00:30.000Z",
      });
      if (mode === "cancelled_parent") {
        await transitionAiTaskRun(asD1(db), {
          taskId: parentId, from: "policy_checked", to: "cancelled",
          expectedVersion: 1, actor: { kind: "human", id: principalId },
          reasonCode: "owner_cancelled", now: "2026-11-15T07:00:40.000Z",
        });
      }
      const inspected = await inspectClaimedMissionChildForDispatch(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 1, expectedParentVersion: 1,
        now: mode === "expired_lease" ? "2026-11-15T07:02:00.000Z" : "2026-11-15T07:00:45.000Z",
      });
      expect(inspected).toEqual({
        accepted: false, executable: false, reason: "claim_not_owned",
      });
    } finally { db.close(); }
  }
});

test("final claimed-child authorization fails closed when no deployment handler is bound", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const result = await authorizeClaimedMissionChildForDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1,
      role: "customer", now: "2026-11-15T07:00:45.000Z",
      authorization: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now: "2026-11-15T07:00:45.000Z", resourceOwners: {},
      },
    });
    expect(result).toMatchObject({
      accepted: false, executable: false, reason: "handler_unavailable",
      detail: "catalog-guide",
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "policy_checked", version: 1 });
  } finally { db.close(); }
});

test("final claimed-child authorization rejects identity drift and an empty trusted registry", async () => {
  for (const mode of ["identity_drift", "missing_handler"] as const) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 0, expectedParentVersion: 1,
        now: "2026-11-15T07:00:30.000Z",
      });
      const result = await authorizeClaimedMissionChildForDispatch(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 1, expectedParentVersion: 1,
        role: "customer", now: "2026-11-15T07:00:45.000Z",
        authorization: {
          authenticated: true,
          actorId: mode === "identity_drift" ? "different-user" : principalId,
          role: "customer", tenantId, now: "2026-11-15T07:00:45.000Z",
          resourceOwners: {},
        },
      });
      expect(result).toMatchObject({
        accepted: false, executable: false,
        reason: mode === "identity_drift" ? "authorization_context_invalid" : "handler_unavailable",
      });
    } finally { db.close(); }
  }
});


test("final authorization rejects the removed caller handler field", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const callerInput = {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1,
      role: "customer" as const, now: "2026-11-15T07:00:45.000Z",
      authorization: {
        authenticated: true, actorId: principalId, role: "customer" as const,
        tenantId, now: "2026-11-15T07:00:45.000Z", resourceOwners: {},
      },
      handlers: { "catalog-guide": async () => ({}) },
    };
    const result = await authorizeClaimedMissionChildForDispatch(asD1(db), callerInput);
    expect(result).toMatchObject({ accepted: false, executable: false, reason: "invalid_input" });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "policy_checked", version: 1 });
  } finally { db.close(); }
});

test("final authorization rejects a caller handler accessor without evaluating it", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    let getterCalled = false;
    const handlers = Object.defineProperty({}, "catalog-guide", {
      enumerable: true,
      get() { getterCalled = true; return async () => ({}); },
    });
    const result = await authorizeClaimedMissionChildForDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1,
      role: "customer", now: "2026-11-15T07:00:45.000Z",
      authorization: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now: "2026-11-15T07:00:45.000Z", resourceOwners: {},
      },
      handlers,
    });
    expect(result).toMatchObject({
      accepted: false, executable: false, reason: "invalid_input",
    });
    expect(getterCalled).toBe(false);
  } finally { db.close(); }
});


test("authorized child dispatch commits state, immutable receipt and event atomically", async () => {
  const db = await setup();
  try {
    const claim = await claimAiMissionChildExecution(asD1(db), claimInput());
    expect(claim).toMatchObject({ ok: true, attempt: 1, taskVersion: 0 });
    const transitioned = await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    expect(transitioned).toMatchObject({ accepted: true, taskVersion: 1 });
    const committed = await commitAuthorizedMissionChildDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1, attempt: 1,
      agentId: "catalog-guide",
      authorizationCheckedAt: "2026-11-15T07:00:40.000Z",
      dispatchedAt: "2026-11-15T07:00:45.000Z",
    });
    expect(committed).toMatchObject({
      accepted: true, executable: false, state: "dispatched",
      taskVersion: 2, parentVersion: 1, agentId: "catalog-guide",
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "dispatched", version: 2 });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_dispatches WHERE task_id=?").get(childId))
      .toEqual({ count: 1 });
    expect(db.query("SELECT from_state,to_state,reason_code FROM ai_task_state_events WHERE task_id=? AND version=2").get(childId))
      .toEqual({
        from_state: "policy_checked", to_state: "dispatched",
        reason_code: "final_authorization_dispatched",
      });
    const replay = await commitAuthorizedMissionChildDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1, attempt: 1,
      agentId: "catalog-guide",
      authorizationCheckedAt: "2026-11-15T07:00:40.000Z",
      dispatchedAt: "2026-11-15T07:00:46.000Z",
    });
    expect(replay).toMatchObject({ accepted: false, executable: false });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_dispatches WHERE task_id=?").get(childId))
      .toEqual({ count: 1 });
  } finally { db.close(); }
});

test("dispatch receipt cannot be updated or deleted", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    await commitAuthorizedMissionChildDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1, attempt: 1,
      agentId: "catalog-guide",
      authorizationCheckedAt: "2026-11-15T07:00:40.000Z",
      dispatchedAt: "2026-11-15T07:00:45.000Z",
    });
    expect(() => db.query("UPDATE ai_mission_child_dispatches SET agent_id='other' WHERE task_id=?").run(childId))
      .toThrow();
    expect(() => db.query("DELETE FROM ai_mission_child_dispatches WHERE task_id=?").run(childId))
      .toThrow();
  } finally { db.close(); }
});


test("dispatch service fails closed without a deployment-owned handler binding", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const result = await authorizeAndCommitMissionChildDispatch(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 1, expectedParentVersion: 1, role: "customer",
      authorizationCheckedAt: "2026-11-15T07:00:40.000Z",
      dispatchedAt: "2026-11-15T07:00:45.000Z",
      authorization: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now: "2026-11-15T07:00:40.000Z", resourceOwners: {},
      },
    });
    expect(result).toMatchObject({
      accepted: false, executable: false, stage: "authorization",
      reason: "handler_unavailable", detail: "catalog-guide",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_dispatches WHERE task_id=?").get(childId))
      .toEqual({ count: 0 });
  } finally { db.close(); }
});


test("durable execution preparation reserves and revalidates the full chain without starting a handler", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    expect(dispatched).toMatchObject({ accepted: true, executable: false });
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    const prepared = await prepareMissionChildExecution(asD1(db), {
      executionId: "execution-prepared-0001",
      dispatchId: dispatched.dispatchId,
      taskId: childId,
      workerId: "worker-executor",
      leaseToken: "execution-prepared-token-0001",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
      inspectedAt: "2026-11-15T07:00:47.000Z",
    });
    expect(prepared).toMatchObject({
      accepted: true, executable: false, state: "reserved",
      executionId: "execution-prepared-0001", dispatchId: dispatched.dispatchId,
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      agentId: "catalog-guide", attempt: 1,
      nextGate: "trusted_handler_binding",
    });
    expect(db.query("SELECT execution_phase,status FROM ai_mission_child_execution_leases WHERE execution_id=?").get("execution-prepared-0001"))
      .toEqual({ execution_phase: "reserved", status: "claimed" });
  } finally { db.close(); }
});

test("execution lease is acquired once for a durable dispatch receipt and never executes a handler", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    expect(dispatched).toMatchObject({ accepted: true, executable: false });
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    const leaseInput = {
      executionId: "execution-0001", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "worker-executor",
      leaseToken: "execution-lease-token-0001",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
    };
    const acquired = await claimMissionChildExecutionLease(asD1(db), leaseInput);
    expect(acquired).toMatchObject({ accepted: true, executable: false, status: "claimed" });
    const ready = await inspectMissionChildExecutionReadiness(asD1(db), {
      executionId: "execution-0001", workerId: "worker-executor",
      leaseToken: "execution-lease-token-0001",
      inspectedAt: "2026-11-15T07:00:47.000Z",
    });
    expect(ready).toMatchObject({
      accepted: true, executable: false, state: "reserved",
      dispatchId: dispatched.dispatchId, taskId: childId,
      parentTaskId: parentId, agentId: "catalog-guide", attempt: 1,
      nextGate: "trusted_handler_binding",
    });
    const wrongOwner = await inspectMissionChildExecutionReadiness(asD1(db), {
      executionId: "execution-0001", workerId: "worker-other",
      leaseToken: "execution-lease-token-0001",
      inspectedAt: "2026-11-15T07:00:47.000Z",
    });
    expect(wrongOwner).toMatchObject({ accepted: false, executable: false, reason: "execution_not_ready" });
    const duplicate = await claimMissionChildExecutionLease(asD1(db), {
      ...leaseInput, executionId: "execution-0002", workerId: "worker-other",
      leaseToken: "execution-lease-token-0002",
    });
    expect(duplicate).toMatchObject({ accepted: false, executable: false });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_execution_leases WHERE task_id=?").get(childId))
      .toEqual({ count: 1 });
  } finally { db.close(); }
});

test("execution lease settles once and rejects completion after expiry", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    const acquired = await claimMissionChildExecutionLease(asD1(db), {
      executionId: "execution-0003", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "worker-executor",
      leaseToken: "execution-lease-token-0003",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
    });
    expect(acquired).toMatchObject({ accepted: true });
    const started = await startMissionChildExecution(asD1(db), {
      executionId: "execution-0003", workerId: "worker-executor",
      leaseToken: "execution-lease-token-0003",
      startedAt: "2026-11-15T07:00:50.000Z",
    });
    expect(started).toMatchObject({ accepted: true, executable: false, phase: "running" });
    const premature = await settleMissionChildExecutionLease(asD1(db), {
      executionId: "execution-0003", workerId: "worker-executor",
      leaseToken: "execution-lease-token-0003",
      finishedAt: "2026-11-15T07:00:49.000Z",
      status: "completed", outcomeCode: "handler_completed",
    });
    expect(premature).toEqual({
      accepted: false, executable: false, reason: "lease_not_owned",
    });
    expect(() => db.query(`UPDATE ai_mission_child_execution_leases
      SET status='completed',execution_phase='completed',finished_at=?,outcome_code=?
      WHERE execution_id=?`).run(
      "2026-11-15T07:00:49.000Z", "handler_completed", "execution-0003",
    )).toThrow();
    expect(db.query("SELECT execution_started_at FROM ai_mission_child_execution_leases WHERE execution_id=?")
      .get("execution-0003")).toEqual({ execution_started_at: "2026-11-15T07:00:50.000Z" });
    const settled = await settleMissionChildExecutionLease(asD1(db), {
      executionId: "execution-0003", workerId: "worker-executor",
      leaseToken: "execution-lease-token-0003",
      finishedAt: "2026-11-15T07:01:00.000Z",
      status: "completed", outcomeCode: "handler_completed",
    });
    expect(settled).toMatchObject({ accepted: true, status: "completed" });
    const replay = await settleMissionChildExecutionLease(asD1(db), {
      executionId: "execution-0003", workerId: "worker-executor",
      leaseToken: "execution-lease-token-0003",
      finishedAt: "2026-11-15T07:01:01.000Z",
      status: "completed", outcomeCode: "handler_completed",
    });
    expect(replay).toMatchObject({ accepted: false });
  } finally { db.close(); }
});

test("expired reservation is distinguishable from an expired running execution", async () => {
  for (const mode of ["reserved", "running"] as const) {
    const db = await setup();
    try {
      await claimAiMissionChildExecution(asD1(db), claimInput());
      await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
        taskId: childId, parentTaskId: parentId, tenantId, principalId,
        workerId: "worker-alpha", leaseToken: "lease-token-00000001",
        expectedTaskVersion: 0, expectedParentVersion: 1,
        now: "2026-11-15T07:00:30.000Z",
      });
      const dispatched = await commitTestDispatch(db);
      if (!dispatched.accepted) throw new Error("dispatch commit expected");
    const lease = await claimMissionChildExecutionLease(asD1(db), {
      executionId: "effect-execution-01", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "effect-worker",
      leaseToken: "effect-execution-token-0001",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
    });
    expect(lease).toMatchObject({ accepted: true });
    const started = await startMissionChildExecution(asD1(db), {
      executionId: "effect-execution-01", workerId: "effect-worker",
      leaseToken: "effect-execution-token-0001",
      startedAt: "2026-11-15T07:00:47.000Z",
    });
    expect(started).toMatchObject({ accepted: true, phase: "running" });
    const contract = createMissionChildEffectContract({
      taskId: childId, agentId: "catalog-guide", attempt: 1, effectName: "publish-order",
    }, "provider_keyed");
    if (!contract) throw new Error("effect contract expected");
    const forged = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-forged-01", executionId: "effect-execution-01",
      taskId: childId, agentId: "catalog-guide", attempt: 1,
      contract: { ...contract, idempotencyKey: "attacker-chosen-key" },
      target: "orders-provider", operation: "create-order",
      payload: { orderId: "order-1" }, preparedAt: "2026-11-15T07:00:48.000Z",
    });
    expect(forged).toMatchObject({ accepted: false, executable: false, reason: "invalid_input" });
    let payloadGetterCalls = 0;
    const accessorPayload = Object.defineProperty({}, "orderId", {
      enumerable: true,
      get() {
        payloadGetterCalls += 1;
        return "order-unsafe";
      },
    });
    const invalidPayload = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-invalid-payload-01", executionId: "effect-execution-01",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "create-order",
      payload: accessorPayload, preparedAt: "2026-11-15T07:00:48.000Z",
    });
    expect(invalidPayload).toMatchObject({ accepted: false, executable: false, reason: "invalid_input" });
    expect(payloadGetterCalls).toBe(0);
    const intent = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-intent-01", executionId: "effect-execution-01",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "create-order",
      payload: { orderId: "order-1" }, preparedAt: "2026-11-15T07:00:48.000Z",
    });
    expect(intent).toMatchObject({ accepted: true, executable: false });
    expect(await inspectMissionChildEffectRecovery(asD1(db), "effect-intent-01"))
      .toMatchObject({ found: true, executable: false, state: "prepared_unresolved" });
    expect(await inspectMissionChildEffectRecovery(asD1(db), "missing-effect"))
      .toMatchObject({ found: false, state: "not_found" });
    expect(await inspectMissionChildEffectRecovery(asD1(db), ""))
      .toMatchObject({ found: false, state: "invalid_input" });
    expect(db.query("SELECT effect_name,idempotency_key FROM ai_mission_child_effect_intents WHERE effect_id=?").get("effect-intent-01"))
      .toEqual({ effect_name: "publish-order", idempotency_key: contract.idempotencyKey });
    expect(db.query("SELECT payload_sha256 FROM ai_mission_child_effect_intents WHERE effect_id=?").get("effect-intent-01"))
      .toEqual({ payload_sha256: await hashMissionChildEffectPayload({ orderId: "order-1" }) });
    const mismatchedReplay = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-intent-02", executionId: "effect-execution-01",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "create-order",
      payload: { orderId: "order-2" }, preparedAt: "2026-11-15T07:00:49.000Z",
    });
    expect(mismatchedReplay).toMatchObject({
      accepted: false, executable: false, reason: "idempotency_payload_mismatch",
    });
    const changedOperationReplay = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-intent-04", executionId: "effect-execution-01",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "cancel-order",
      payload: { orderId: "order-1" }, preparedAt: "2026-11-15T07:00:49.000Z",
    });
    expect(changedOperationReplay).toMatchObject({
      accepted: false, executable: false, reason: "idempotency_payload_mismatch",
    });
    const samePayloadReplay = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-intent-03", executionId: "effect-execution-01",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "create-order",
      payload: { orderId: "order-1" }, preparedAt: "2026-11-15T07:00:49.000Z",
    });
    expect(samePayloadReplay).toMatchObject({
      accepted: false, executable: false, reason: "effect_already_prepared",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_effect_outcomes").get())
      .toEqual({ count: 0 });
    const outcome = await recordMissionChildEffectOutcome(asD1(db), {
      outcomeId: "effect-outcome-01", effectId: "effect-intent-01",
      outcome: "succeeded", providerReceiptId: "provider-order-778",
      evidenceSha256: "b".repeat(64), observedAt: "2026-11-15T07:00:50.000Z",
    });
    expect(outcome).toMatchObject({ accepted: true, executable: false, outcome: "succeeded" });
    expect(() => db.query(`INSERT INTO ai_mission_child_effect_reconciliations
      (reconciliation_id,effect_id,resolved_outcome,provider_receipt_id,evidence_sha256,reconciled_at,reconciler_id)
      VALUES (?,?,?,?,?,?,?)`).run(
        "invalid-reconciliation", "effect-intent-01", "succeeded", "provider-order-778",
        "3".repeat(64), "2026-11-15T07:00:52.000Z", "auditor",
      )).toThrow();
    expect(() => db.query("UPDATE ai_mission_child_effect_outcomes SET outcome='failed' WHERE effect_id=?").run("effect-intent-01"))
      .toThrow();
    const replay = await recordMissionChildEffectOutcome(asD1(db), {
      outcomeId: "effect-outcome-02", effectId: "effect-intent-01",
      outcome: "succeeded", providerReceiptId: "provider-order-778",
      evidenceSha256: "b".repeat(64), observedAt: "2026-11-15T07:00:51.000Z",
    });
    expect(replay).toMatchObject({ accepted: false });
    expect(() => db.query("UPDATE ai_mission_child_effect_intents SET operation=? WHERE effect_id=?").run("change", "effect-intent-01")).toThrow();
    expect(() => db.query("DELETE FROM ai_mission_child_effect_outcomes WHERE effect_id=?").run("effect-intent-01")).toThrow();
  } finally { db.close(); }
});

test("external effect intent is rejected unless its execution is running", async () => {
  const db = await setup();
  try {
    const contract = createMissionChildEffectContract({
      taskId: childId, agentId: "catalog-guide", attempt: 1, effectName: "publish-order",
    }, "manual_no_retry");
    if (!contract) throw new Error("effect contract expected");
    const result = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-invalid-01", executionId: "missing-execution",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "create-order",
      payload: { orderId: "order-invalid" }, preparedAt: "2026-11-15T07:00:48.000Z",
    });
    expect(result).toMatchObject({ accepted: false, executable: false });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_effect_intents").get())
      .toEqual({ count: 0 });
  } finally { db.close(); }
});

test("unknown external effect is reconciled with new immutable evidence, never replayed", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    await claimMissionChildExecutionLease(asD1(db), {
      executionId: "effect-reconcile-execution", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "effect-worker",
      leaseToken: "effect-reconcile-token-0001",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
    });
    await startMissionChildExecution(asD1(db), {
      executionId: "effect-reconcile-execution", workerId: "effect-worker",
      leaseToken: "effect-reconcile-token-0001", startedAt: "2026-11-15T07:00:47.000Z",
    });
    const contract = createMissionChildEffectContract({
      taskId: childId, agentId: "catalog-guide", attempt: 1, effectName: "charge-payment",
    }, "provider_keyed");
    if (!contract) throw new Error("effect contract expected");
    const intent = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-unknown-01", executionId: "effect-reconcile-execution",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "payment-provider", operation: "charge", payload: { paymentId: "payment-1", amount: 120, currency: "EGP" },
      preparedAt: "2026-11-15T07:00:48.000Z",
    });
    expect(intent).toMatchObject({ accepted: true });
    const unknown = await recordMissionChildEffectOutcome(asD1(db), {
      outcomeId: "effect-unknown-outcome", effectId: "effect-unknown-01",
      outcome: "outcome_unknown", providerReceiptId: null,
      evidenceSha256: "f".repeat(64), observedAt: "2026-11-15T07:00:55.000Z",
    });
    expect(unknown).toMatchObject({ accepted: true, outcome: "outcome_unknown" });
    expect(await inspectMissionChildEffectRecovery(asD1(db), "effect-unknown-01"))
      .toMatchObject({ found: true, state: "outcome_unknown", outcomeId: "effect-unknown-outcome" });
    const reconciled = await recordMissionChildEffectReconciliation(asD1(db), {
      reconciliationId: "effect-reconcile-01", effectId: "effect-unknown-01",
      resolvedOutcome: "succeeded", providerReceiptId: "payment-charge-9001",
      evidenceSha256: "1".repeat(64), reconciledAt: "2026-11-15T07:01:10.000Z",
      reconcilerId: "finance-reconciliation-agent",
    });
    expect(reconciled).toMatchObject({ accepted: true, executable: false, resolvedOutcome: "succeeded" });
    expect(db.query("SELECT outcome FROM ai_mission_child_effect_outcomes WHERE effect_id=?").get("effect-unknown-01"))
      .toEqual({ outcome: "outcome_unknown" });
    expect(db.query("SELECT resolved_outcome,provider_receipt_id FROM ai_mission_child_effect_reconciliations WHERE effect_id=?").get("effect-unknown-01"))
      .toEqual({ resolved_outcome: "succeeded", provider_receipt_id: "payment-charge-9001" });
    expect(await inspectMissionChildEffectRecovery(asD1(db), "effect-unknown-01"))
      .toMatchObject({
        found: true, executable: false, state: "reconciled",
        resolvedOutcome: "succeeded", reconciliationId: "effect-reconcile-01",
      });
    const replay = await recordMissionChildEffectReconciliation(asD1(db), {
      reconciliationId: "effect-reconcile-02", effectId: "effect-unknown-01",
      resolvedOutcome: "failed", providerReceiptId: "payment-charge-9001",
      evidenceSha256: "2".repeat(64), reconciledAt: "2026-11-15T07:01:11.000Z",
      reconcilerId: "finance-reconciliation-agent",
    });
    expect(replay).toMatchObject({ accepted: false });
    expect(() => db.query("DELETE FROM ai_mission_child_effect_reconciliations WHERE effect_id=?").run("effect-unknown-01")).toThrow();
  } finally { db.close(); }
});


test("execution start revalidates parent authorization atomically and remains reserved after cancellation", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    const lease = await claimMissionChildExecutionLease(asD1(db), {
      executionId: "execution-parent-cancelled", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "worker-executor",
      leaseToken: "execution-parent-cancelled-token",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
    });
    expect(lease).toMatchObject({ accepted: true });
    const cancelled = await transitionAiTaskRun(asD1(db), {
      taskId: parentId, from: "policy_checked", to: "cancelled",
      expectedVersion: 1, actor: { kind: "human", id: principalId },
      reasonCode: "owner_cancelled", now: "2026-11-15T07:00:49.000Z",
    });
    expect(cancelled).toMatchObject({ ok: true, state: "cancelled" });
    expect(() => db.query(`UPDATE ai_mission_child_execution_leases
      SET execution_phase='running',execution_started_at=?
      WHERE execution_id=?`).run(
      "2026-11-15T07:00:50.000Z", "execution-parent-cancelled",
    )).toThrow();
    const started = await startMissionChildExecution(asD1(db), {
      executionId: "execution-parent-cancelled", workerId: "worker-executor",
      leaseToken: "execution-parent-cancelled-token",
      startedAt: "2026-11-15T07:00:50.000Z",
    });
    expect(started).toEqual({
      accepted: false, executable: false, reason: "lease_not_owned",
    });
    expect(db.query("SELECT execution_phase,status FROM ai_mission_child_execution_leases WHERE execution_id=?")
      .get("execution-parent-cancelled")).toEqual({
      execution_phase: "reserved", status: "claimed",
    });
  } finally { db.close(); }
});

test("execution reservation is rejected if it would outlive its dispatch claim", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    const lease = await claimMissionChildExecutionLease(asD1(db), {
      executionId: "execution-expired-claim", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "worker-executor",
      leaseToken: "execution-expired-claim-token",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:03:00.000Z",
    });
    expect(lease).toEqual({
      accepted: false, executable: false, reason: "dispatch_unavailable",
    });
    expect(() => db.query(`INSERT INTO ai_mission_child_execution_leases
      (execution_id,dispatch_id,task_id,worker_id,lease_token,lease_expires_at,started_at,status)
      VALUES (?,?,?,?,?,?,?,'claimed')`).run(
      "execution-direct-overrun", dispatched.dispatchId, childId,
      "worker-direct", "direct-execution-token-0001",
      "2026-11-15T07:03:00.000Z", "2026-11-15T07:00:46.000Z",
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_execution_leases")
      .get()).toEqual({ count: 0 });
  } finally { db.close(); }
});


test("execution settlement waits for every prepared effect receipt and unknown-outcome reconciliation", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    await claimMissionChildExecutionLease(asD1(db), {
      executionId: "execution-effect-settlement", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "worker-executor",
      leaseToken: "execution-effect-settlement-token",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
    });
    const started = await startMissionChildExecution(asD1(db), {
      executionId: "execution-effect-settlement", workerId: "worker-executor",
      leaseToken: "execution-effect-settlement-token",
      startedAt: "2026-11-15T07:00:47.000Z",
    });
    expect(started).toMatchObject({ accepted: true, phase: "running" });
    const contract = createMissionChildEffectContract({
      taskId: childId, agentId: "catalog-guide", attempt: 1, effectName: "publish-order",
    }, "manual_no_retry");
    if (!contract) throw new Error("effect contract expected");
    const intent = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-settlement-01", executionId: "execution-effect-settlement",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "publish",
      payload: { orderId: "order-settlement-1" },
      preparedAt: "2026-11-15T07:00:48.000Z",
    });
    expect(intent).toMatchObject({ accepted: true, executable: false });

    const unresolved = await settleMissionChildExecutionLease(asD1(db), {
      executionId: "execution-effect-settlement", workerId: "worker-executor",
      leaseToken: "execution-effect-settlement-token",
      finishedAt: "2026-11-15T07:00:50.000Z",
      status: "completed", outcomeCode: "handler_completed",
    });
    expect(unresolved).toEqual({
      accepted: false, executable: false, reason: "lease_not_owned",
    });
    expect(() => db.query(`UPDATE ai_mission_child_execution_leases
      SET status='completed',execution_phase='completed',finished_at=?,outcome_code=?
      WHERE execution_id=?`).run(
      "2026-11-15T07:00:50.000Z", "handler_completed", "execution-effect-settlement",
    )).toThrow();

    const unknown = await recordMissionChildEffectOutcome(asD1(db), {
      outcomeId: "effect-settlement-unknown", effectId: "effect-settlement-01",
      outcome: "outcome_unknown", providerReceiptId: null,
      evidenceSha256: "a".repeat(64), observedAt: "2026-11-15T07:00:51.000Z",
    });
    expect(unknown).toMatchObject({ accepted: true, outcome: "outcome_unknown" });
    const stillUnknown = await settleMissionChildExecutionLease(asD1(db), {
      executionId: "execution-effect-settlement", workerId: "worker-executor",
      leaseToken: "execution-effect-settlement-token",
      finishedAt: "2026-11-15T07:00:52.000Z",
      status: "completed", outcomeCode: "handler_completed",
    });
    expect(stillUnknown).toEqual({
      accepted: false, executable: false, reason: "lease_not_owned",
    });

    const reconciled = await recordMissionChildEffectReconciliation(asD1(db), {
      reconciliationId: "effect-settlement-reconciliation",
      effectId: "effect-settlement-01", resolvedOutcome: "succeeded",
      providerReceiptId: "provider-receipt-settlement-1",
      evidenceSha256: "c".repeat(64),
      reconciledAt: "2026-11-15T07:00:55.000Z",
      reconcilerId: "independent-auditor",
    });
    expect(reconciled).toMatchObject({ accepted: true, resolvedOutcome: "succeeded" });
    const settled = await settleMissionChildExecutionLease(asD1(db), {
      executionId: "execution-effect-settlement", workerId: "worker-executor",
      leaseToken: "execution-effect-settlement-token",
      finishedAt: "2026-11-15T07:00:56.000Z",
      status: "completed", outcomeCode: "handler_completed",
    });
    expect(settled).toMatchObject({
      accepted: true, status: "completed", phase: "completed",
    });
  } finally { db.close(); }
});


test("effect intent cannot be timestamped before the persisted execution start", async () => {
  const db = await setup();
  try {
    await claimAiMissionChildExecution(asD1(db), claimInput());
    await transitionClaimedMissionChildToPolicyChecked(asD1(db), {
      taskId: childId, parentTaskId: parentId, tenantId, principalId,
      workerId: "worker-alpha", leaseToken: "lease-token-00000001",
      expectedTaskVersion: 0, expectedParentVersion: 1,
      now: "2026-11-15T07:00:30.000Z",
    });
    const dispatched = await commitTestDispatch(db);
    if (!dispatched.accepted) throw new Error("dispatch commit expected");
    await claimMissionChildExecutionLease(asD1(db), {
      executionId: "execution-effect-start-time", dispatchId: dispatched.dispatchId,
      taskId: childId, workerId: "worker-executor",
      leaseToken: "execution-effect-start-time-token",
      startedAt: "2026-11-15T07:00:46.000Z",
      leaseExpiresAt: "2026-11-15T07:01:46.000Z",
    });
    await startMissionChildExecution(asD1(db), {
      executionId: "execution-effect-start-time", workerId: "worker-executor",
      leaseToken: "execution-effect-start-time-token",
      startedAt: "2026-11-15T07:00:47.000Z",
    });
    const contract = createMissionChildEffectContract({
      taskId: childId, agentId: "catalog-guide", attempt: 1, effectName: "publish-order",
    }, "manual_no_retry");
    if (!contract) throw new Error("effect contract expected");
    const beforeStart = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-before-start", executionId: "execution-effect-start-time",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "publish",
      payload: { orderId: "order-before-start" },
      preparedAt: "2026-11-15T07:00:46.500Z",
    });
    expect(beforeStart).toMatchObject({
      accepted: false, executable: false, reason: "persistence_failed",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_effect_intents")
      .get()).toEqual({ count: 0 });
    const afterStart = await prepareMissionChildEffect(asD1(db), {
      effectId: "effect-after-start", executionId: "execution-effect-start-time",
      taskId: childId, agentId: "catalog-guide", attempt: 1, contract,
      target: "orders-provider", operation: "publish",
      payload: { orderId: "order-after-start" },
      preparedAt: "2026-11-15T07:00:48.000Z",
    });
    expect(afterStart).toMatchObject({ accepted: true, executable: false });
  } finally { db.close(); }
});
