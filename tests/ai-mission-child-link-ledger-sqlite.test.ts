import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { D1Database } from "@cloudflare/workers-types";
import { persistAiMissionChildTask } from "../src/lib/ai/mission-child-task-ledger";
import { persistReadyMissionChildren } from "../src/lib/ai/mission-child-task-coordinator";
import { loadMissionChildAuditSnapshot } from "../src/lib/ai/mission-child-audit-snapshot";
import { loadMissionRecoverySnapshot } from "../src/lib/ai/mission-recovery-snapshot";
import { planPersistedMissionReconciliation } from "../src/lib/ai/mission-persisted-reconciliation";
import { transitionAiTaskRun } from "../src/lib/ai/task-state-ledger";
import { planPersistedMissionChildDispatchReadiness } from "../src/lib/ai/mission-persisted-dispatch-readiness";
import { planReadyMissionChildDispatches } from "../src/lib/ai/mission-child-dispatch-readiness";
import { projectPersistedMissionResults } from "../src/lib/ai/mission-persisted-result-projection";

const parentId = "11111111-1111-4111-8111-111111111111";
const childId = "33333333-3333-4333-8333-333333333333";
const tenantId = "tenant-1";
const principalId = "user-1";
const now = "2026-11-14T10:01:00.000Z";
const parentEnvelope = {
  schemaVersion: 1,
  taskId: parentId,
  parentTaskId: null,
  principal: { kind: "human", id: principalId },
  tenantId,
  intent: "mission.read",
  mode: "read",
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId }],
  capabilityIds: ["catalog.public.read"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T10:00:00.000Z",
  expiresAt: "2026-11-14T10:10:00.000Z",
};
const plan = {
  accepted: true,
  executable: false,
  goal: "Read catalog",
  orderedSteps: [{
    stepId: "catalog",
    capabilityId: "catalog.public.read",
    dependsOn: [],
    assignedAgentId: "catalog-guide",
  }],
};

function createDb(parent = parentEnvelope, storedPlan = plan) {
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
      "ai-task-event:" + parentId + ":0", parentId, principalId, parentEnvelope.createdAt,
    );
  db.query("UPDATE ai_task_runs SET state='policy_checked',version=1,updated_at=? WHERE task_id=? AND state='queued' AND version=0")
    .run(now, parentId);
  db.query(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,1,'queued','policy_checked','system','policy','task_policy_authorized',?)`).run(
      "ai-task-event:" + parentId + ":1", parentId, now,
    );
  db.query(`INSERT INTO ai_mission_plans
    (parent_task_id,tenant_id,principal_id,plan_json,plan_digest,created_at)
    VALUES (?,?,?,?,?,?)`).run(parentId, tenantId, principalId, JSON.stringify(storedPlan), createHash("sha256").update(JSON.stringify(storedPlan)).digest("hex"), now);
  return db;
}

function childEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    taskId: childId,
    parentTaskId: parentId,
    principal: { kind: "human", id: principalId },
    tenantId,
    intent: "catalog.public.read",
    mode: "read",
    resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId }],
    capabilityIds: ["catalog.public.read"],
    policyVersion: "policy-v1",
    correlationId: parentEnvelope.correlationId,
    createdAt: "2026-11-14T10:00:30.000Z",
    expiresAt: "2026-11-14T10:09:00.000Z",
    ...overrides,
  };
}

function insertChild(db: Database, envelope = childEnvelope(), rowMode = envelope.mode) {
  db.query(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?,?,?,?,NULL,NULL,?,'queued',0,?,?)`).run(
      childId, envelope.tenantId, envelope.principal.kind, envelope.principal.id,
      rowMode, JSON.stringify(envelope), envelope.createdAt, envelope.createdAt,
    );
}

function insertLink(db: Database, overrides: Record<string, unknown> = {}) {
  const link = {
    parent_task_id: parentId,
    step_id: "catalog",
    child_task_id: childId,
    tenant_id: tenantId,
    principal_id: principalId,
    assigned_agent_id: "catalog-guide",
    created_at: now,
    ...overrides,
  };
  db.query(`INSERT INTO ai_mission_child_links
    (parent_task_id,step_id,child_task_id,tenant_id,principal_id,assigned_agent_id,created_at)
    VALUES (?,?,?,?,?,?,?)`).run(
      link.parent_task_id, link.step_id, link.child_task_id, link.tenant_id,
      link.principal_id, link.assigned_agent_id, link.created_at,
    );
}

test("mission child link binds one immutable child task to its exact validated step", () => {
  const db = createDb();
  try {
    insertChild(db);
    insertLink(db);
    expect(db.query("SELECT parent_task_id,step_id,child_task_id,assigned_agent_id FROM ai_mission_child_links").get())
      .toEqual({
        parent_task_id: parentId, step_id: "catalog", child_task_id: childId,
        assigned_agent_id: "catalog-guide",
      });
    expect(() => db.query("UPDATE ai_mission_child_links SET step_id='other' WHERE child_task_id=?").run(childId)).toThrow();
    expect(() => db.query("DELETE FROM ai_mission_child_links WHERE child_task_id=?").run(childId)).toThrow();
  } finally {
    db.close();
  }
});

test("mission child link rejects identity, scope, capability, resource, and assignment widening", () => {
  const cases: Array<{ child?: Record<string, unknown>; link?: Record<string, unknown>; rowMode?: string }> = [
    { child: { tenantId: "tenant-2" } },
    { child: { principal: { kind: "human", id: "user-2" } } },
    { child: { parentTaskId: "44444444-4444-4444-8444-444444444444" } },
    { child: { mode: "execute" } },
    { child: { mode: "execute" }, rowMode: "read" },
    { child: { correlationId: "55555555-5555-4555-8555-555555555555" } },
    { child: { policyVersion: "policy-v2" } },
    { child: { createdAt: "2026-11-14T09:59:00.000Z" } },
    { child: { expiresAt: "2026-11-14T10:11:00.000Z" } },
    { child: { capabilityIds: ["catalog.public.read", "platform.public.stats.read"] } },
    { child: { resourceScope: [{ type: "public_catalog_product", id: "outside", tenantId }] } },
    { link: { step_id: "missing" } },
    { link: { assigned_agent_id: "buyer-support" } },
    { link: { tenant_id: "tenant-2" } },
    { link: { principal_id: "user-2" } },
  ];
  for (const entry of cases) {
    const db = createDb();
    try {
      insertChild(db, childEnvelope(entry.child), entry.rowMode ?? childEnvelope(entry.child).mode);
      expect(() => insertLink(db, entry.link)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_links").get()).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});


test("mission child link rejects a parent envelope whose mode or identity differs from its task row", () => {
  const invalidParents = [
    { ...parentEnvelope, mode: "execute" },
    { ...parentEnvelope, tenantId: "tenant-2" },
    { ...parentEnvelope, principal: { kind: "human", id: "user-2" } },
    { ...parentEnvelope, parentTaskId: "44444444-4444-4444-8444-444444444444" },
  ];
  for (const parent of invalidParents) {
    const db = createDb(parent);
    try {
      insertChild(db);
      expect(() => insertLink(db)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_links").get()).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});


function asD1(db: Database): Pick<D1Database, "prepare" | "batch"> {
  const adapter = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        runSync() { return db.query(sql).run(...values as never[]); },
      };
    },
    async batch(statements: Array<{ runSync(): { changes: number } }>) {
      const transaction = db.transaction(() => statements.map((statement) => statement.runSync()));
      return transaction().map((result) => ({ meta: { changes: result.changes } }));
    },
  };
  return adapter as unknown as Pick<D1Database, "prepare" | "batch">;
}

test("persists an independently authorized child, audit event, and immutable step link atomically", async () => {
  const db = createDb();
  try {
    const child = childEnvelope();
    const result = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope,
      plan,
      stepId: "catalog",
      childTask: child,
      authorizationContext: {
        authenticated: true,
        actorId: principalId,
        role: "customer",
        tenantId,
        now,
        resourceOwners: {},
      },
      now,
    });
    expect(result).toEqual({
      ok: true,
      taskId: childId,
      parentTaskId: parentId,
      stepId: "catalog",
      assignedAgentId: "catalog-guide",
      state: "queued",
      version: 0,
      executable: false,
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
    expect(db.query("SELECT to_state,reason_code FROM ai_task_state_events WHERE task_id=?").get(childId))
      .toEqual({ to_state: "queued", reason_code: "mission_child_created" });
    expect(db.query("SELECT step_id,child_task_id FROM ai_mission_child_links WHERE parent_task_id=?").get(parentId))
      .toEqual({ step_id: "catalog", child_task_id: childId });
  } finally {
    db.close();
  }
});

test("does not persist a child when independent session authorization fails", async () => {
  const db = createDb();
  try {
    const result = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope,
      plan,
      stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true,
        actorId: "different-user",
        role: "customer",
        tenantId,
        now,
        resourceOwners: {},
      },
      now,
    });
    expect(result).toEqual({ ok: false, reason: "authorization_rejected" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_links").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("rolls back child task and audit event if the database rejects the parent-step link", async () => {
  const db = createDb();
  try {
    insertChild(db);
    insertLink(db);
    const duplicateChild = {
      ...childEnvelope(),
      taskId: "44444444-4444-4444-8444-444444444444",
    };
    const result = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope,
      plan,
      stepId: "catalog",
      childTask: duplicateChild,
      authorizationContext: {
        authenticated: true,
        actorId: principalId,
        role: "customer",
        tenantId,
        now,
        resourceOwners: {},
      },
      now,
    });
    expect(result).toEqual({ ok: false, reason: "persistence_conflict" });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_task_runs WHERE task_id=?")
      .get(duplicateChild.taskId)).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
      .get(duplicateChild.taskId)).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("coordinator persists only dependency-ready candidates within the concurrency window", async () => {
  const db = createDb();
  try {
    const result = await persistReadyMissionChildren({
      db: asD1(db),
      parentTask: parentEnvelope,
      plan,
      states: { catalog: "pending" },
      candidates: [{
        stepId: "catalog",
        childTask: childEnvelope(),
        authorizationContext: {
          authenticated: true,
          actorId: principalId,
          role: "customer",
          tenantId,
          now,
          resourceOwners: {},
        },
      }],
      now,
      maxConcurrency: 1,
    });
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      selectedStepIds: ["catalog"],
      results: [{ stepId: "catalog", result: { ok: true, state: "queued" } }],
    });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_links").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("coordinator rejects a candidate whose prerequisite has not succeeded without writing", async () => {
  const db = createDb();
  const dependentPlan = {
    ...plan,
    orderedSteps: [
      ...plan.orderedSteps,
      {
        stepId: "catalog-followup",
        capabilityId: "catalog.public.read",
        dependsOn: ["catalog"],
        assignedAgentId: "catalog-guide",
      },
    ],
  };
  try {
    const result = await persistReadyMissionChildren({
      db: asD1(db),
      parentTask: parentEnvelope,
      plan: dependentPlan,
      states: { catalog: "pending", "catalog-followup": "pending" },
      candidates: [{
        stepId: "catalog-followup",
        childTask: {
          ...childEnvelope(),
          taskId: "44444444-4444-4444-8444-444444444444",
        },
        authorizationContext: {
          authenticated: true,
          actorId: principalId,
          role: "customer",
          tenantId,
          now,
          resourceOwners: {},
        },
      }],
      now,
    });
    expect(result).toEqual({
      accepted: false,
      executable: false,
      reason: "candidate_not_ready",
    });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_task_runs WHERE task_id<>?")
      .get(parentId)).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_links").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


function asD1Read(db: Database): Pick<D1Database, "prepare" | "batch"> {
  const adapter = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        allSync() { return db.query(sql).all(...values as never[]); },
        first() { return db.query(sql).get(...values as never[]); },
      };
    },
    async batch(statements: Array<{ allSync(): unknown[] }>) {
      const transaction = db.transaction(() => statements.map((statement) => statement.allSync()));
      return transaction().map((results) => ({ results }));
    },
  };
  return adapter as unknown as Pick<D1Database, "prepare" | "batch">;
}

test("loads a parent-bound child snapshot only after verifying its complete audit chain", async () => {
  const db = createDb();
  try {
    const child = childEnvelope();
    const persisted = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope,
      plan: plan as never,
      stepId: "catalog",
      childTask: child,
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    expect(persisted).toMatchObject({ ok: true, state: "queued" });

    const snapshot = await loadMissionChildAuditSnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer", now,
    });
    expect(snapshot).toMatchObject({
      ok: true, executable: false, parentTaskId: parentId,
      children: [{
        stepId: "catalog", taskId: childId, assignedAgentId: "catalog-guide",
        state: "queued", version: 0, latestEventAt: now,
      }],
    });
  } finally {
    db.close();
  }
});

test("fails closed when the root mission audit history is incomplete", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    db.exec("DROP TRIGGER trg_ai_task_state_events_no_delete");
    db.query("DELETE FROM ai_task_state_events WHERE task_id=? AND version=0").run(parentId);
    const snapshot = await loadMissionChildAuditSnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
    });
    expect(snapshot).toEqual({
      ok: false, executable: false, reason: "parent_scope_mismatch",
    });
  } finally {
    db.close();
  }
});

test("fails closed when a child audit event is missing or its chain is tampered", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    db.exec("DROP TRIGGER trg_ai_task_state_events_no_delete");
    db.query("DELETE FROM ai_task_state_events WHERE task_id=?").run(childId);
    const snapshot = await loadMissionChildAuditSnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer", now,
    });
    expect(snapshot).toMatchObject({
      ok: false, executable: false, reason: "audit_chain_invalid",
      stepId: "catalog", auditReason: "invalid_event_count",
    });
  } finally {
    db.close();
  }
});


test("composes verified child ledger, lifecycle, and recovery into one read-only snapshot", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const result = await loadMissionRecoverySnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer", now, staleAfterMs: 300_000, maxConcurrency: 1,
    });
    expect(result).toMatchObject({
      ok: true, executable: false, parentTaskId: parentId,
      parentState: "policy_checked", parentVersion: 1,
      children: [{
        stepId: "catalog", taskId: childId, state: "queued", version: 0,
      }],
      projection: {
        accepted: true, executable: false,
        progress: { states: { catalog: "pending" } },
        unresolvedStepIds: ["catalog"],
      },
      recovery: {
        accepted: true, executable: false,
        healthy: [childId], terminal: [], timeoutCandidates: [],
      },
      cancellation: {
        accepted: true, executable: false,
        cancellable: [{
          stepId: "catalog", taskId: childId, state: "queued", version: 0,
          to: "cancelled", reasonCode: "mission_cancel_requested",
        }],
        alreadyTerminal: [],
        requiresInFlightResolution: [],
      },
    });
  } finally {
    db.close();
  }
});


test("composes the verified persisted snapshot with server authorization and handler readiness", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    let handlerCalls = 0;
    const result = await planPersistedMissionChildDispatchReadiness(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
      authorizationByTaskId: {
        [childId]: {
          authenticated: true, actorId: principalId, role: "customer",
          tenantId, now, resourceOwners: {},
        },
      },
      handlers: {
        "catalog-guide": async () => {
          handlerCalls += 1;
          return {};
        },
      },
    });
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      parentTaskId: parentId,
      parentVersion: 0,
      readiness: {
        accepted: true,
        executable: false,
        ready: [{
          stepId: "catalog", taskId: childId, expectedVersion: 0,
          agentId: "catalog-guide",
        }],
      },
    });
    expect(handlerCalls).toBe(0);
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});


test("persisted dispatch readiness uses the authorization snapshot captured before asynchronous ledger reads", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const context = {
      authenticated: true, actorId: principalId, role: "customer" as const,
      tenantId, now, resourceOwners: {},
    };
    const pending = planPersistedMissionChildDispatchReadiness(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
      authorizationByTaskId: { [childId]: context },
      handlers: { "catalog-guide": async () => ({}) },
    });
    // The caller mutates its original object after dispatch planning has
    // synchronously snapshotted it but before the asynchronous DB read resolves.
    context.actorId = "attacker";
    const result = await pending;
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      readiness: {
        accepted: true,
        executable: false,
        ready: [{ stepId: "catalog", taskId: childId, expectedVersion: 0 }],
      },
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});

test("persisted dispatch readiness fails closed when per-child authorization context is missing", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const result = await planPersistedMissionChildDispatchReadiness(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
      authorizationByTaskId: {},
      handlers: { "catalog-guide": async () => ({}) },
    });
    expect(result).toEqual({
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});

test("persisted dispatch readiness never invokes an authorization-context getter", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    let getterCalls = 0;
    const authorizationByTaskId = Object.defineProperty({}, childId, {
      enumerable: true,
      get() {
        getterCalls += 1;
        return {
          authenticated: true, actorId: principalId, role: "customer",
          tenantId, now, resourceOwners: {},
        };
      },
    });
    const result = await planPersistedMissionChildDispatchReadiness(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
      authorizationByTaskId: authorizationByTaskId as never,
      handlers: { "catalog-guide": async () => ({}) },
    });
    expect(result).toEqual({
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    });
    expect(getterCalls).toBe(0);
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});

test("persisted dispatch readiness rejects authorization maps with extra child grants", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const authorizationByTaskId = {
      [childId]: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      "99999999-9999-4999-8999-999999999999": {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
    };
    const result = await planPersistedMissionChildDispatchReadiness(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
      authorizationByTaskId,
      handlers: { "catalog-guide": async () => ({}) },
    });
    expect(result).toEqual({
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});

test("persisted dispatch readiness rejects inherited authorization-map prototypes", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const authorizationByTaskId = Object.assign(
      Object.create({ [childId]: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      } }),
      {},
    );
    const result = await planPersistedMissionChildDispatchReadiness(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
      authorizationByTaskId,
      handlers: { "catalog-guide": async () => ({}) },
    });
    expect(result).toEqual({
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});

test("mission cancellation projection never proposes force-cancelling an executing child", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const transitions = [
      { from: "queued", to: "policy_checked", expectedVersion: 0, at: "2026-11-14T10:01:01.000Z" },
      { from: "policy_checked", to: "dispatched", expectedVersion: 1, at: "2026-11-14T10:01:02.000Z" },
      { from: "dispatched", to: "executing", expectedVersion: 2, at: "2026-11-14T10:01:03.000Z" },
    ] as const;
    for (const transition of transitions) {
      const result = await transitionAiTaskRun(asD1(db), {
        taskId: childId,
        from: transition.from,
        to: transition.to,
        expectedVersion: transition.expectedVersion,
        actor: { kind: "system", id: "mission-test-worker" },
        reasonCode: "mission_test_transition",
        now: transition.at,
      });
      expect(result).toMatchObject({ ok: true, state: transition.to });
    }

    const snapshot = await loadMissionRecoverySnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer", now: "2026-11-14T10:01:04.000Z",
      staleAfterMs: 300_000,
    });
    expect(snapshot).toMatchObject({
      ok: true,
      cancellation: {
        accepted: true,
        executable: false,
        cancellable: [],
        alreadyTerminal: [],
        requiresInFlightResolution: [childId],
      },
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "executing", version: 3 });
  } finally {
    db.close();
  }
});

test("persisted reconciliation planner uses verified storage and never advances a parent task", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const result = await planPersistedMissionReconciliation(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer", now, staleAfterMs: 300_000,
    });
    expect(result).toMatchObject({
      accepted: true, executable: false,
      snapshot: { parentTaskId: parentId, parentState: "policy_checked", parentVersion: 1, childCount: 1 },
      reconciliation: {
        accepted: true, executable: false, ready: false,
        reason: "projection_not_accepted",
      },
      cancellation: {
        accepted: true, executable: false,
        cancellable: [{
          stepId: "catalog", taskId: childId, state: "queued", version: 0,
          to: "cancelled", reasonCode: "mission_cancel_requested",
        }],
      },
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(parentId))
      .toEqual({ state: "policy_checked", version: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?").get(parentId))
      .toEqual({ count: 2 });
  } finally {
    db.close();
  }
});


test("refuses to build recovery snapshots from a tampered stored mission plan", async () => {
  const db = createDb();
  try {
    db.exec("DROP TRIGGER trg_ai_mission_plans_no_update");
    db.query("UPDATE ai_mission_plans SET plan_digest=? WHERE parent_task_id=?")
      .run("f".repeat(64), parentId);
    const result = await loadMissionChildAuditSnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
    });
    expect(result).toEqual({
      ok: false, executable: false, reason: "stored_plan_unavailable",
    });
  } finally {
    db.close();
  }
});

test("loads expired missions so recovery can propose timeout without mutating the ledger", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const result = await loadMissionRecoverySnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer",
      now: "2026-11-14T10:10:00.000Z",
      staleAfterMs: 300_000,
    });
    expect(result).toMatchObject({
      ok: true,
      executable: false,
      recovery: {
        accepted: true,
        executable: false,
        timeoutCandidates: [{
          taskId: childId,
          state: "queued",
          requiresDeadlineTimeoutFlag: true,
        }],
      },
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(parentId))
      .toEqual({ state: "policy_checked", version: 1 });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});


test("persisted result projection is bound to the verified audit snapshot and does not mutate task state", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const result = await projectPersistedMissionResults(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now, staleAfterMs: 300_000, results: [],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false, parentTaskId: parentId,
      parentVersion: 1,
      progress: { outcome: "running" },
      terminalParentState: null,
      summary: { total: 0, succeeded: 0, failed: 0, blocked: 0, needsInput: 0 },
    });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(parentId))
      .toEqual({ state: "policy_checked", version: 1 });
    expect(db.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(childId))
      .toEqual({ state: "queued", version: 0 });
  } finally {
    db.close();
  }
});

test("persisted result projection rejects duplicate, unknown, and state-inconsistent results", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const resultPayload = {
      schemaVersion: 1, taskId: childId, tenantId, status: "completed",
      summary: "Catalog read", evidence: [{
        resourceType: "public_catalog_product", resourceId: "catalog-root",
      }], warnings: [], producedAt: now, sideEffectsPerformed: false,
      output: { products: [] },
    };
    const args = {
      parentTaskId: parentId, tenantId, principalId, role: "customer" as const,
      now, staleAfterMs: 300_000,
    };
    expect(await projectPersistedMissionResults(asD1Read(db), {
      ...args, results: [{ taskId: childId, result: resultPayload }],
    })).toMatchObject({
      accepted: false, executable: false, reason: "result_state_mismatch",
      taskId: childId,
    });
    expect(await projectPersistedMissionResults(asD1Read(db), {
      ...args, results: [{ taskId: "99999999-9999-4999-8999-999999999999", result: resultPayload }],
    })).toMatchObject({ accepted: false, reason: "unknown_child" });
    expect(await projectPersistedMissionResults(asD1Read(db), {
      ...args, results: [
        { taskId: childId, result: resultPayload },
        { taskId: childId, result: resultPayload },
      ],
    })).toMatchObject({ accepted: false, reason: "duplicate_result" });
  } finally {
    db.close();
  }
});

test("persisted result projection rejects accessor-backed result collection without invoking getters", async () => {
  let getterCalls = 0;
  const hostile = Object.defineProperty({}, "0", {
    enumerable: true,
    get() { getterCalls += 1; return { taskId: childId, result: {} }; },
  });
  Object.defineProperty(hostile, "length", { value: 1, enumerable: false });
  const result = await projectPersistedMissionResults({} as never, {
    parentTaskId: parentId, tenantId, principalId, role: "customer",
    now, staleAfterMs: 300_000, results: hostile,
  });
  expect(result).toMatchObject({ accepted: false, executable: false, reason: "invalid_results" });
  expect(getterCalls).toBe(0);
});


test("rejects a child transition committed between audit snapshot reads", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const base = asD1Read(db);
    let batchCount = 0;
    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: never[]) {
        const result = await base.batch(statements as never);
        batchCount += 1;
        if (batchCount === 2) {
          const transition = await transitionAiTaskRun(asD1(db), {
            taskId: childId, from: "queued", to: "policy_checked",
            expectedVersion: 0,
            actor: { kind: "system", id: "snapshot-race-test" },
            reasonCode: "snapshot_race_test",
            now: "2026-11-14T10:01:01.000Z",
          });
          expect(transition).toMatchObject({ ok: true, state: "policy_checked", version: 1 });
        }
        return result;
      },
    } as unknown as Pick<D1Database, "prepare" | "batch">;
    const result = await loadMissionChildAuditSnapshot(racingDb, {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer", now: "2026-11-14T10:01:02.000Z",
    });
    expect(result).toMatchObject({
      ok: false, executable: false, reason: "audit_chain_invalid",
    });
  } finally {
    db.close();
  }
});


test("persisted result projection rejects a child transition during result aggregation", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const base = asD1Read(db);
    let batchCount = 0;
    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: never[]) {
        const result = await base.batch(statements as never);
        batchCount += 1;
        if (batchCount === 3) {
          const transition = await transitionAiTaskRun(asD1(db), {
            taskId: childId, from: "queued", to: "policy_checked",
            expectedVersion: 0,
            actor: { kind: "system", id: "result-race-test" },
            reasonCode: "result_race_test",
            now: "2026-11-14T10:01:01.000Z",
          });
          expect(transition).toMatchObject({ ok: true, state: "policy_checked", version: 1 });
        }
        return result;
      },
    } as unknown as Pick<D1Database, "prepare" | "batch">;
    const result = await projectPersistedMissionResults(racingDb, {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now: "2026-11-14T10:01:02.000Z", staleAfterMs: 300_000, results: [],
    });
    expect(result).toMatchObject({
      accepted: false, executable: false, reason: "snapshot_changed",
    });
  } finally {
    db.close();
  }
});


test("persisted mission entry points reject accessor-backed request fields before database access", async () => {
  let calls = 0;
  const hostileAuditInput = Object.defineProperty({}, "parentTaskId", {
    enumerable: true, get() { calls += 1; return parentId; },
  });
  expect(await loadMissionChildAuditSnapshot({} as never, hostileAuditInput as never))
    .toMatchObject({ ok: false, executable: false, reason: "invalid_input" });
  expect(await loadMissionRecoverySnapshot({} as never, hostileAuditInput as never))
    .toMatchObject({ ok: false, executable: false, reason: "child_snapshot_failed" });
  expect(await planPersistedMissionReconciliation({} as never, hostileAuditInput as never))
    .toMatchObject({ accepted: false, executable: false, reason: "snapshot_unavailable" });
  expect(calls).toBe(0);
});

test("child persistence boundaries reject accessor-backed payloads without invoking getters", async () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "now", {
    enumerable: true, get() { calls += 1; return now; },
  });
  expect(await persistAiMissionChildTask({} as never, hostile as never))
    .toMatchObject({ ok: false, reason: "invalid_input" });
  expect(await persistReadyMissionChildren(hostile as never))
    .toMatchObject({ accepted: false, executable: false, reason: "invalid_plan_or_snapshot" });
  expect(calls).toBe(0);
});

test("persisted dispatch readiness rejects accessor-backed request fields without invoking getters", async () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "parentTaskId", {
    enumerable: true, get() { calls += 1; return parentId; },
  });
  expect(await planPersistedMissionChildDispatchReadiness({} as never, hostile as never))
    .toMatchObject({ accepted: false, executable: false, reason: "snapshot_unavailable" });
  expect(calls).toBe(0);
});


test("audit snapshot accepts partial child materialization and keeps uncreated dependencies pending", async () => {
  const multiPlan = {
    ...plan,
    orderedSteps: [
      { stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
      { stepId: "catalog_followup", capabilityId: "catalog.public.read", dependsOn: ["catalog"], assignedAgentId: "catalog-guide" },
    ],
  };
  const db = createDb(parentEnvelope, multiPlan);
  try {
    const persisted = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: multiPlan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    expect(persisted).toMatchObject({ ok: true, stepId: "catalog", state: "queued" });
    const snapshot = await loadMissionChildAuditSnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
    });
    expect(snapshot).toMatchObject({
      ok: true, executable: false, parentTaskId: parentId,
      children: [{ stepId: "catalog", taskId: childId, state: "queued", version: 0 }],
    });
    if (snapshot.ok) {
      const progress = (await loadMissionRecoverySnapshot(asD1Read(db), {
        parentTaskId: parentId, tenantId, principalId, role: "customer",
        now, staleAfterMs: 300_000,
      }));
      expect(progress).toMatchObject({
        ok: true, executable: false,
        projection: {
          progress: {
            states: { catalog: "pending", catalog_followup: "pending" },
            readyForAuthorization: ["catalog"],
          },
        },
      });
    }
  } finally {
    db.close();
  }
});


test("database prevents persisting a dependent child until its prerequisite succeeds", async () => {
  const multiPlan = {
    ...plan,
    orderedSteps: [
      { stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
      { stepId: "catalog_followup", capabilityId: "catalog.public.read", dependsOn: ["catalog"], assignedAgentId: "catalog-guide" },
    ],
  };
  const db = createDb(parentEnvelope, multiPlan);
  try {
    const first = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: multiPlan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    expect(first).toMatchObject({ ok: true, state: "queued" });

    const secondId = "44444444-4444-4444-8444-444444444444";
    const secondTask = childEnvelope({ taskId: secondId });
    const early = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: multiPlan as never, stepId: "catalog_followup",
      childTask: secondTask,
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now: "2026-11-14T10:01:01.000Z", resourceOwners: {},
      },
      now: "2026-11-14T10:01:01.000Z",
    });
    expect(early).toMatchObject({ ok: false, reason: "persistence_conflict" });

    for (const [from, to, expectedVersion, at] of [
      ["queued", "policy_checked", 0, "2026-11-14T10:01:02.000Z"],
      ["policy_checked", "dispatched", 1, "2026-11-14T10:01:03.000Z"],
      ["dispatched", "succeeded", 2, "2026-11-14T10:01:04.000Z"],
    ] as const) {
      const transition = await transitionAiTaskRun(asD1(db), {
        taskId: childId, from, to, expectedVersion,
        actor: { kind: "system", id: "dependency-guard-test" },
        reasonCode: "dependency_guard_test", now: at,
      });
      expect(transition).toMatchObject({ ok: true, state: to, version: expectedVersion + 1 });
    }

    const backdated = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: multiPlan as never, stepId: "catalog_followup",
      childTask: secondTask,
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now: "2026-11-14T10:01:03.000Z", resourceOwners: {},
      },
      now: "2026-11-14T10:01:03.000Z",
    });
    expect(backdated).toMatchObject({ ok: false, reason: "persistence_conflict" });

    const afterSuccess = await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: multiPlan as never, stepId: "catalog_followup",
      childTask: secondTask,
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now: "2026-11-14T10:01:05.000Z", resourceOwners: {},
      },
      now: "2026-11-14T10:01:05.000Z",
    });
    expect(afterSuccess).toMatchObject({ ok: true, stepId: "catalog_followup", state: "queued" });
    const snapshot = await loadMissionChildAuditSnapshot(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now: "2026-11-14T10:01:06.000Z",
    });
    expect(snapshot).toMatchObject({
      ok: true,
      children: [
        { stepId: "catalog", taskId: childId, state: "succeeded", version: 3 },
        { stepId: "catalog_followup", taskId: secondId, state: "queued", version: 0 },
      ],
    });
  } finally {
    db.close();
  }
});


test("direct child dispatch readiness rejects accessor-backed request fields without invoking getters", () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "parentTask", {
    enumerable: true,
    get() { calls += 1; return parentEnvelope; },
  });
  expect(planReadyMissionChildDispatches(hostile as never))
    .toMatchObject({ accepted: false, executable: false, reason: "invalid_parent" });
  expect(calls).toBe(0);
});


test("persisted result projection accepts policy-rejected children without synthetic result records", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const rejected = await transitionAiTaskRun(asD1(db), {
      taskId: childId, from: "queued", to: "rejected", expectedVersion: 0,
      actor: { kind: "system", id: "policy" },
      reasonCode: "policy_rejected", now: "2026-11-14T10:01:01.000Z",
    });
    expect(rejected).toMatchObject({ ok: true, state: "rejected", version: 1 });
    const projection = await projectPersistedMissionResults(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now: "2026-11-14T10:01:02.000Z", staleAfterMs: 300_000, results: [],
    });
    expect(projection).toMatchObject({
      accepted: true, executable: false,
      progress: { outcome: "failed", states: { catalog: "failed" } },
      terminalParentState: "failed",
      summary: { total: 0 },
    });
  } finally {
    db.close();
  }
});


test("rejects a child link inserted while the audit snapshot is being assembled", async () => {
  const multiPlan = {
    ...plan,
    orderedSteps: [
      { stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
      { stepId: "catalog_followup", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
    ],
  };
  const db = createDb(parentEnvelope, multiPlan);
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: multiPlan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const base = asD1Read(db);
    let batchCount = 0;
    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: never[]) {
        const result = await base.batch(statements as never);
        batchCount += 1;
        if (batchCount === 2) {
          const inserted = await persistAiMissionChildTask(asD1(db), {
            parentTask: parentEnvelope, plan: multiPlan as never,
            stepId: "catalog_followup",
            childTask: childEnvelope({ taskId: "44444444-4444-4444-8444-444444444444" }),
            authorizationContext: {
              authenticated: true, actorId: principalId, role: "customer",
              tenantId, now: "2026-11-14T10:01:01.000Z", resourceOwners: {},
            },
            now: "2026-11-14T10:01:01.000Z",
          });
          expect(inserted).toMatchObject({ ok: true, stepId: "catalog_followup" });
        }
        return result;
      },
    } as unknown as Pick<D1Database, "prepare" | "batch">;
    const snapshot = await loadMissionChildAuditSnapshot(racingDb, {
      parentTaskId: parentId, tenantId, principalId,
      role: "customer", now: "2026-11-14T10:01:02.000Z",
    });
    expect(snapshot).toMatchObject({
      ok: false, executable: false, reason: "snapshot_changed",
    });
  } finally {
    db.close();
  }
});


test("persisted dispatch readiness freezes authorization and handler registries before awaiting storage", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const authorizationMap: Record<string, unknown> = {
      [childId]: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
    };
    const handlers: Record<string, (() => Promise<unknown>) | undefined> = {
      "catalog-guide": async () => ({}),
    };
    const base = asD1Read(db);
    let mutated = false;
    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: never[]) {
        const result = await base.batch(statements as never);
        if (!mutated) {
          mutated = true;
          authorizationMap[childId] = {
            authenticated: true, actorId: "attacker", role: "customer",
            tenantId, now, resourceOwners: {},
          };
          handlers["catalog-guide"] = undefined;
        }
        return result;
      },
    } as unknown as Pick<D1Database, "prepare" | "batch">;
    const result = await planPersistedMissionChildDispatchReadiness(racingDb, {
      parentTaskId: parentId, tenantId, principalId, role: "customer", now,
      authorizationByTaskId: authorizationMap as never,
      handlers,
    });
    expect(result).toMatchObject({
      accepted: true, executable: false,
      readiness: {
        accepted: true, ready: [{
          stepId: "catalog", taskId: childId, agentId: "catalog-guide",
        }],
      },
    });
  } finally {
    db.close();
  }
});


test("persisted child dispatch readiness rejects queued children after the parent mission is cancelled", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const cancelled = await transitionAiTaskRun(asD1(db), {
      taskId: parentId,
      from: "policy_checked",
      to: "cancelled",
      expectedVersion: 1,
      actor: { kind: "human", id: principalId },
      reasonCode: "mission_cancelled",
      now: "2026-11-14T10:01:01.000Z",
    });
    expect(cancelled).toMatchObject({ ok: true, state: "cancelled", version: 2 });

    const requestNow = "2026-11-14T10:01:02.000Z";
    const result = await planPersistedMissionChildDispatchReadiness(asD1Read(db), {
      parentTaskId: parentId,
      tenantId,
      principalId,
      role: "customer",
      now: requestNow,
      authorizationByTaskId: {
        [childId]: {
          authenticated: true, actorId: principalId, role: "customer",
          tenantId, now: requestNow, resourceOwners: {},
        },
      },
      handlers: { "catalog-guide": async () => ({}) },
    });
    expect(result).toEqual({
      accepted: false,
      executable: false,
      reason: "parent_not_dispatchable",
      detail: "cancelled",
    });
  } finally {
    db.close();
  }
});

test("persisted result projection keeps the original request snapshot across its confirmation read", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const request = {
      parentTaskId: parentId, tenantId, principalId, role: "customer" as const,
      now, staleAfterMs: 300_000, results: [],
    };
    const base = asD1Read(db);
    let mutated = false;
    const racingDb = {
      prepare: base.prepare.bind(base),
      async batch(statements: never[]) {
        const result = await base.batch(statements as never);
        if (!mutated) {
          mutated = true;
          request.parentTaskId = "99999999-9999-4999-8999-999999999999";
        }
        return result;
      },
    } as unknown as Pick<D1Database, "prepare" | "batch">;
    const projection = await projectPersistedMissionResults(racingDb, request);
    expect(projection).toMatchObject({
      accepted: true, executable: false, parentTaskId: parentId,
      progress: { outcome: "running" },
    });
  } finally {
    db.close();
  }
});


test("persisted result projection accepts handler-failed children without synthetic result records", async () => {
  const db = createDb();
  try {
    await persistAiMissionChildTask(asD1(db), {
      parentTask: parentEnvelope, plan: plan as never, stepId: "catalog",
      childTask: childEnvelope(),
      authorizationContext: {
        authenticated: true, actorId: principalId, role: "customer",
        tenantId, now, resourceOwners: {},
      },
      now,
    });
    const policy = await transitionAiTaskRun(asD1(db), {
      taskId: childId, from: "queued", to: "policy_checked", expectedVersion: 0,
      actor: { kind: "system", id: "policy" },
      reasonCode: "policy_checked", now: "2026-11-14T10:01:01.000Z",
    });
    expect(policy).toMatchObject({ ok: true, state: "policy_checked", version: 1 });
    const failed = await transitionAiTaskRun(asD1(db), {
      taskId: childId, from: "policy_checked", to: "failed", expectedVersion: 1,
      actor: { kind: "system", id: "agent-orchestrator" },
      reasonCode: "handler_failed", now: "2026-11-14T10:01:02.000Z",
    });
    expect(failed).toMatchObject({ ok: true, state: "failed", version: 2 });
    const projection = await projectPersistedMissionResults(asD1Read(db), {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      now: "2026-11-14T10:01:03.000Z", staleAfterMs: 300_000, results: [],
    });
    expect(projection).toMatchObject({
      accepted: true, executable: false,
      progress: { outcome: "failed", states: { catalog: "failed" } },
      terminalParentState: "failed",
      summary: { total: 0 },
    });
  } finally {
    db.close();
  }
});


test("coordinator rejects malformed candidate batches before any database write", async () => {
  const db = createDb();
  try {
    const missing = await persistReadyMissionChildren({
      db: asD1(db), parentTask: parentEnvelope, plan,
      states: { catalog: "pending" }, now,
    } as never);
    expect(missing).toEqual({
      accepted: false, executable: false, reason: "invalid_plan_or_snapshot",
    });

    const malformed = await persistReadyMissionChildren({
      db: asD1(db), parentTask: parentEnvelope, plan,
      states: { catalog: "pending" }, candidates: [null], now,
    } as never);
    expect(malformed).toEqual({
      accepted: false, executable: false, reason: "invalid_plan_or_snapshot",
    });

    expect(db.query("SELECT COUNT(*) AS count FROM ai_task_runs WHERE task_id<>?")
      .get(parentId)).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_links").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("coordinator reports partial persistence explicitly when one child commit conflicts", async () => {
  const db = createDb();
  const independentPlan = {
    ...plan,
    orderedSteps: [
      { stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
      { stepId: "catalog-followup", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
    ],
  };
  const candidate = {
    childTask: childEnvelope(),
    authorizationContext: {
      authenticated: true, actorId: principalId, role: "customer" as const,
      tenantId, now, resourceOwners: {},
    },
  };
  try {
    const result = await persistReadyMissionChildren({
      db: asD1(db),
      parentTask: parentEnvelope,
      plan: independentPlan as never,
      states: { catalog: "pending", "catalog-followup": "pending" },
      candidates: [
        { stepId: "catalog", ...candidate },
        { stepId: "catalog-followup", ...candidate },
      ],
      now,
      maxConcurrency: 2,
    });
    expect(result).toMatchObject({
      accepted: true, executable: false,
      selectedStepIds: ["catalog", "catalog-followup"],
      persistence: {
        outcome: "partial", selectedCount: 2,
        persistedStepIds: ["catalog"],
        failedStepIds: ["catalog-followup"],
      },
      results: [
        { stepId: "catalog", result: { ok: true } },
        { stepId: "catalog-followup", result: { ok: false, reason: "persistence_conflict" } },
      ],
    });
    expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_child_links").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});
