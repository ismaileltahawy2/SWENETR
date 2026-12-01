import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import { createAiTaskRun, transitionAiTaskRun } from "../src/lib/ai/task-state-ledger";
import { persistAiTaskResult } from "../src/lib/ai/task-result-ledger";

const task = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "merchant-1" },
  tenantId: "merchant-1",
  intent: "orders.merchant.read-own",
  mode: "read" as const,
  resourceScope: [{ type: "merchant_order", id: "merchant-1", tenantId: "merchant-1" }],
  capabilityIds: ["orders.merchant.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

function setup() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const path of [
    "migrations/0186_ai_task_state_ledger.sql",
    "migrations/0187_ai_task_state_transition_guards.sql",
    "migrations/0189_ai_task_result_ledger.sql",
    "migrations/0190_ai_task_result_persisted_window_guard.sql",
    "migrations/0193_ai_read_prepare_terminal_success.sql",
  ]) sqlite.exec(readFileSync(path, "utf8"));

  const db = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async first<T>() {
          return (sqlite.query(sql).get(...values as never[]) as T | null) ?? null;
        },
        async run() {
          const result = sqlite.query(sql).run(...values as never[]);
          return { meta: { changes: result.changes } };
        },
        runSync() { return sqlite.query(sql).run(...values as never[]); },
      };
    },
    async batch(statements: Array<{ runSync(): { changes: number } }>) {
      const transaction = sqlite.transaction(() => statements.map((statement) => statement.runSync()));
      return transaction().map((result) => ({ meta: { changes: result.changes } }));
    },
  };
  return { sqlite, db: db as unknown as Pick<D1Database, "prepare" | "batch"> };
}

describe("integrated AI read task lifecycle", () => {
  test("database does not let an execute task skip its approved executing state", async () => {
    const { sqlite, db } = setup();
    const executeTask = {
      ...task,
      taskId: "33333333-3333-4333-8333-333333333333",
      mode: "execute" as const,
      intent: "reserved.execution.placeholder",
      capabilityIds: ["reserved.execution.placeholder"],
      idempotencyKey: "execute-task-idempotency-1",
      approvalRef: "approval-333",
    };
    const actor = { kind: "human" as const, id: "merchant-1" };
    try {
      expect(await createAiTaskRun(db, {
        task: executeTask, now: executeTask.createdAt, actor,
      })).toMatchObject({ ok: true, state: "queued" });
      expect(await transitionAiTaskRun(db, {
        taskId: executeTask.taskId, from: "queued", to: "policy_checked",
        expectedVersion: 0, actor, reasonCode: "test_policy_check",
        now: "2026-11-13T10:00:10.000Z",
      })).toMatchObject({ ok: true, state: "policy_checked" });
      expect(await transitionAiTaskRun(db, {
        taskId: executeTask.taskId, from: "policy_checked", to: "dispatched",
        expectedVersion: 1, actor, reasonCode: "test_dispatch",
        now: "2026-11-13T10:00:20.000Z",
      })).toMatchObject({ ok: true, state: "dispatched" });
      expect(await transitionAiTaskRun(db, {
        taskId: executeTask.taskId, from: "dispatched", to: "succeeded",
        expectedVersion: 2, actor, reasonCode: "forbidden_execution_bypass",
        now: "2026-11-13T10:00:30.000Z",
      })).toEqual({ ok: false, reason: "state_conflict" });
      expect(sqlite.query(
        "SELECT state,version FROM ai_task_runs WHERE task_id=?",
      ).get(executeTask.taskId)).toEqual({ state: "dispatched", version: 2 });
    } finally {
      sqlite.close();
    }
  });

  test("records authorization, read result and terminal success in one auditable path", async () => {
    const { sqlite, db } = setup();
    const actor = { kind: "human" as const, id: "merchant-1" };
    try {
      expect(await createAiTaskRun(db, { task, now: task.createdAt, actor }))
        .toMatchObject({ ok: true, state: "queued", version: 0 });

      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked",
        expectedVersion: 0, actor: { kind: "system", id: "swenetr-ai-policy" },
        reasonCode: "task_policy_authorized", now: "2026-11-13T10:00:10.000Z",
      })).toMatchObject({ ok: true, state: "policy_checked", version: 1 });

      expect(await persistAiTaskResult(db, {
        task,
        result: {
          schemaVersion: 1, taskId: task.taskId, tenantId: task.tenantId,
          status: "completed", summary: "Merchant order projection read.",
          evidence: [{ resourceType: "merchant_order", resourceId: "merchant-1" }],
          warnings: [], producedAt: "2026-11-13T10:00:20.000Z",
          sideEffectsPerformed: false,
        },
      })).toEqual({ persisted: true, taskId: task.taskId, repeated: false });

      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "policy_checked", to: "dispatched",
        expectedVersion: 1, actor: { kind: "system", id: "swenetr-ai-read-adapter" },
        reasonCode: "read_adapter_completed", now: "2026-11-13T10:00:21.000Z",
      })).toMatchObject({ ok: true, state: "dispatched", version: 2 });

      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "dispatched", to: "succeeded",
        expectedVersion: 2, actor: { kind: "system", id: "swenetr-ai-read-adapter" },
        reasonCode: "read_result_persisted", now: "2026-11-13T10:00:22.000Z",
      })).toMatchObject({ ok: true, state: "succeeded", version: 3 });

      expect(sqlite.query(
        "SELECT state,version FROM ai_task_runs WHERE task_id=?",
      ).get(task.taskId)).toEqual({ state: "succeeded", version: 3 });
      expect(sqlite.query(
        "SELECT to_state FROM ai_task_state_events WHERE task_id=? ORDER BY version",
      ).all(task.taskId)).toEqual([
        { to_state: "queued" },
        { to_state: "policy_checked" },
        { to_state: "dispatched" },
        { to_state: "succeeded" },
      ]);
      expect(sqlite.query(
        "SELECT status,json_extract(result_json,'$.sideEffectsPerformed') AS side_effects FROM ai_task_results WHERE task_id=?",
      ).get(task.taskId)).toEqual({ status: "completed", side_effects: 0 });
    } finally {
      sqlite.close();
    }
  });
});
