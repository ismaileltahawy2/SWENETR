import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import { createAiTaskRun, transitionAiTaskRun } from "../src/lib/ai/task-state-ledger";
import { consumeApprovalAndAdvanceAiTask } from "../src/lib/ai/approval-task-transition";
import { recordTaskHumanApproval } from "../src/lib/ai/approval-evidence-ledger";


const task = {
  schemaVersion: 1 as const,
  taskId: "44444444-4444-4444-8444-444444444444",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "owner-1" },
  tenantId: "owner-1",
  intent: "merchant.policy.update",
  mode: "execute" as const,
  resourceScope: [{ type: "merchant_policy", id: "policy-01", tenantId: "owner-1" }],
  capabilityIds: ["merchant.policy.update"],
  policyVersion: "policy-v1",
  correlationId: "55555555-5555-4555-8555-555555555555",
  idempotencyKey: "merchant-policy-update-004",
  approvalRef: "approval-transition-001",
  createdAt: "2026-11-13T10:01:00.000Z",
  expiresAt: "2026-11-13T10:06:00.000Z",
};
const digest = `sha256:${"a".repeat(64)}`;
const approval = {
  schemaVersion: 1,
  approvalId: "approval-transition-001",
  actionDigest: digest,
  resourceType: "merchant_policy",
  resourceId: "policy-01",
  requesterId: "owner-1",
  approverId: "reviewer-2",
  policyVersion: "policy-v1",
  status: "approved" as const,
  approvedAt: "2026-11-13T10:02:00.000Z",
  expiresAt: "2026-11-13T10:05:30.000Z",
};
const now = "2026-11-13T10:05:00.000Z";
const actor = { kind: "system" as const, id: "ai-policy-engine" };

function createDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const migration of [
    "0185_ai_human_approval_one_time_consumption.sql",
    "0186_ai_task_state_ledger.sql",
    "0187_ai_task_state_transition_guards.sql",
    "0188_ai_approval_task_lifecycle_binding.sql",
    "0189_ai_task_result_ledger.sql",
    "0190_ai_task_result_persisted_window_guard.sql",
    "0191_ai_human_approval_evidence_ledger.sql",
    "0201_ai_action_manifest_ledger.sql",
  ]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}`, import.meta.url), "utf8"));
  }
  const adapter = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async run() {
          const result = sqlite.query(sql).run(...values as never[]);
          return { meta: { changes: result.changes } };
        },
        async first<T>() {
          return (sqlite.query(sql).get(...values as never[]) as T | null) ?? null;
        },
      };
    },
    async batch(statements: Array<{ runSync(): { changes: number } }>) {
      const transaction = sqlite.transaction(() => statements.map((statement) => statement.runSync()));
      return transaction().map((result) => ({ meta: { changes: result.changes } }));
    },
  };
  return { sqlite, db: adapter as unknown as Pick<D1Database, "prepare" | "batch"> };
}

async function prepareAwaitingApproval(db: Pick<D1Database, "prepare" | "batch">) {
  await createAiTaskRun(db, { task, now, actor });
  await transitionAiTaskRun(db, {
    taskId: task.taskId, from: "queued", to: "policy_checked",
    expectedVersion: 0, actor, reasonCode: "policy_checked", now,
  });
  await transitionAiTaskRun(db, {
    taskId: task.taskId, from: "policy_checked", to: "awaiting_approval",
    expectedVersion: 1, actor, reasonCode: "human_approval_required", now,
  });
  await db.prepare(`INSERT INTO ai_action_manifests
    (manifest_id,task_id,tenant_id,requester_id,capability_id,action_type,
     resource_type,resource_id,expected_version,policy_version,payload_json,manifest_digest,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      "66666666-6666-4666-8666-666666666666", task.taskId, task.tenantId,
      task.principal.id, task.capabilityIds[0], "merchant.policy.update",
      task.resourceScope[0].type, task.resourceScope[0].id, null, task.policyVersion,
      JSON.stringify({ policy: "new-value" }), digest, "2026-11-13T10:02:00.000Z",
    ).run();
  const recorded = await recordTaskHumanApproval(db, {
    taskId: task.taskId, approval, authenticatedApproverId: approval.approverId, now,
  });
  expect(recorded.recorded).toBe(true);
}

describe("atomic approval consumption and task lifecycle binding", () => {
  test("consumes approval and advances the persisted task with one statement", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await prepareAwaitingApproval(db);
      await expect(consumeApprovalAndAdvanceAiTask(db, {
        taskId: task.taskId, approvalId: approval.approvalId, now,
      })).resolves.toEqual({
        advanced: true, approvalId: approval.approvalId, taskId: task.taskId,
        state: "executing", consumedAt: now,
      });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "executing", version: 3 });
      expect(sqlite.query(
        "SELECT from_state,to_state,actor_kind,actor_id,reason_code FROM ai_task_state_events WHERE task_id=? ORDER BY version DESC LIMIT 1",
      ).get(task.taskId)).toEqual({
        from_state: "awaiting_approval", to_state: "executing",
        actor_kind: "human", actor_id: approval.approverId,
        reason_code: "human_approval_consumed",
      });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions")
        .get()).toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("approval evidence cannot be recorded using a caller-claimed approver identity", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked",
        expectedVersion: 0, actor, reasonCode: "policy_checked", now,
      });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "policy_checked", to: "awaiting_approval",
        expectedVersion: 1, actor, reasonCode: "human_approval_required", now,
      });
      await expect(recordTaskHumanApproval(db, {
        taskId: task.taskId, approval, authenticatedApproverId: "attacker-claimed-id", now,
      })).resolves.toEqual({ recorded: false, reason: "approver_identity_mismatch" });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_records")
        .get()).toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("approval digest cannot be supplied or substituted by the caller", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked",
        expectedVersion: 0, actor, reasonCode: "policy_checked", now,
      });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "policy_checked", to: "awaiting_approval",
        expectedVersion: 1, actor, reasonCode: "human_approval_required", now,
      });
      const forgedApproval = { ...approval, actionDigest: `sha256:${"f".repeat(64)}` };
      await expect(recordTaskHumanApproval(db, {
        taskId: task.taskId, approval: forgedApproval,
        authenticatedApproverId: approval.approverId, now,
      })).resolves.toMatchObject({
        recorded: false, reason: "approval_preflight_rejected",
      });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_records")
        .get()).toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("direct consumption without a persisted approval record is rejected by SQL", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked",
        expectedVersion: 0, actor, reasonCode: "policy_checked", now,
      });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "policy_checked", to: "awaiting_approval",
        expectedVersion: 1, actor, reasonCode: "human_approval_required", now,
      });
      expect(() => sqlite.prepare(`INSERT INTO ai_human_approval_consumptions
        (approval_id,task_id,requester_id,approver_id,resource_type,resource_id,
         action_digest,policy_version,consumed_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(
          approval.approvalId, task.taskId, task.principal.id, approval.approverId,
          approval.resourceType, approval.resourceId, digest, task.policyVersion, now,
        )).toThrow();
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "awaiting_approval", version: 2 });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions")
        .get()).toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("cannot consume an approval for a task that has not reached awaiting_approval", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      await expect(consumeApprovalAndAdvanceAiTask(db, {
        taskId: task.taskId, approvalId: approval.approvalId, now,
      })).resolves.toMatchObject({
        advanced: false, reason: "approval_evidence_missing",
      });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0 });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions")
        .get()).toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("a second consumption cannot advance the task or create another event", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await prepareAwaitingApproval(db);
      const request = { taskId: task.taskId, approvalId: approval.approvalId, now };
      await consumeApprovalAndAdvanceAiTask(db, request);
      await expect(consumeApprovalAndAdvanceAiTask(db, request)).resolves.toMatchObject({
        advanced: false, reason: "approval_already_consumed",
      });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "executing", version: 3 });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 4 });
    } finally {
      sqlite.close();
    }
  });

  test("the SQL boundary rejects a different resource or approval reference", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await prepareAwaitingApproval(db);
      await expect(consumeApprovalAndAdvanceAiTask(db, {
        taskId: task.taskId, approvalId: "another-approval", now,
      })).resolves.toMatchObject({
        advanced: false, reason: "approval_evidence_missing",
      });
      expect(sqlite.query("SELECT state FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "awaiting_approval" });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions")
        .get()).toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });
});
