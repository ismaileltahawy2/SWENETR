import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const parentId = "11111111-1111-4111-8111-111111111111";
const tenantId = "tenant-1";
const principalId = "user-1";
const now = "2026-11-14T10:01:00.000Z";
const envelope = {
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

function createDb() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const root = new URL("../migrations/", import.meta.url).pathname;
  for (const name of [
    "0186_ai_task_state_ledger.sql",
    "0187_ai_task_state_transition_guards.sql",
    "0205_ai_task_runs_start_queued.sql",
    "0207_ai_policy_checked_failure_transition.sql",
    "0208_ai_mission_plan_ledger.sql",
  ]) db.exec(readFileSync(root + name, "utf8"));

  db.query(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?,?,?,?,NULL,NULL,?,'queued',0,?,?)`).run(
      parentId, tenantId, "human", principalId, "read", JSON.stringify(envelope),
      envelope.createdAt, envelope.createdAt,
    );
  db.query(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,0,NULL,'queued','human',?,'task_created',?)`).run(
      "ai-task-event:" + parentId + ":0", parentId, principalId, envelope.createdAt,
    );
  db.query("UPDATE ai_task_runs SET state='policy_checked',version=1,updated_at=? WHERE task_id=? AND state='queued' AND version=0")
    .run(now, parentId);
  db.query(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,1,'queued','policy_checked','system','policy','task_policy_authorized',?)`).run(
      "ai-task-event:" + parentId + ":1", parentId, now,
    );
  return db;
}

function insertPlan(db: Database, overrides: Record<string, unknown> = {}) {
  const values = {
    parent_task_id: parentId,
    tenant_id: tenantId,
    principal_id: principalId,
    plan_json: JSON.stringify(plan),
    plan_digest: "a".repeat(64),
    created_at: now,
    ...overrides,
  };
  db.query(`INSERT INTO ai_mission_plans
    (parent_task_id,tenant_id,principal_id,plan_json,plan_digest,created_at)
    VALUES (?,?,?,?,?,?)`).run(
      values.parent_task_id, values.tenant_id, values.principal_id,
      values.plan_json, values.plan_digest, values.created_at,
    );
}

test("mission-plan migration binds immutable plans to a policy-checked root task", () => {
  const db = createDb();
  try {
    insertPlan(db);
    expect(db.query("SELECT parent_task_id,tenant_id,principal_id,plan_digest FROM ai_mission_plans").get())
      .toEqual({
        parent_task_id: parentId, tenant_id: tenantId, principal_id: principalId,
        plan_digest: "a".repeat(64),
      });
    expect(() => db.query("UPDATE ai_mission_plans SET plan_digest=? WHERE parent_task_id=?")
      .run("b".repeat(64), parentId)).toThrow();
    expect(() => db.query("DELETE FROM ai_mission_plans WHERE parent_task_id=?").run(parentId)).toThrow();
  } finally {
    db.close();
  }
});

test("mission-plan migration rejects widened capability, identity, time, and executable proposals", () => {
  const cases: Array<Record<string, unknown>> = [
    { tenant_id: "tenant-2" },
    { principal_id: "user-2" },
    { created_at: "2026-11-14T10:10:00.000Z" },
    { plan_json: JSON.stringify({ ...plan, executable: true }) },
    { plan_json: JSON.stringify({ ...plan, accepted: 1 }) },
    { plan_json: JSON.stringify({ ...plan, orderedSteps: [{ ...plan.orderedSteps[0], capabilityId: "platform.public.stats.read" }] }) },
    { plan_digest: "not-a-sha256-digest" },
    { plan_json: JSON.stringify({ ...plan, orderedSteps: [{ stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: [] }] }) },
    { plan_json: JSON.stringify({ ...plan, orderedSteps: [{ ...plan.orderedSteps[0], dependsOn: ["missing"] }] }) },
    { plan_json: JSON.stringify({ ...plan, orderedSteps: [{ ...plan.orderedSteps[0], dependsOn: ["catalog"] }] }) },
    { plan_json: JSON.stringify({ ...plan, orderedSteps: [{ ...plan.orderedSteps[0], dependsOn: ["catalog", "catalog"] }] }) },
    { plan_json: JSON.stringify({ ...plan, orderedSteps: [{ ...plan.orderedSteps[0], stepId: 7 }] }) },
    { plan_json: JSON.stringify({ ...plan, orderedSteps: [plan.orderedSteps[0], plan.orderedSteps[0]] }) },
  ];
  for (const override of cases) {
    const db = createDb();
    try {
      expect(() => insertPlan(db, override)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM ai_mission_plans").get()).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});
