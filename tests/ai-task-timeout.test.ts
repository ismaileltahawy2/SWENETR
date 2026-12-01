import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import { persistAiTaskResult } from "../src/lib/ai/task-result-ledger";
import { timeoutUnfinishedAiTask } from "../src/lib/ai/task-timeout";
import { createAiTaskRun, transitionAiTaskRun } from "../src/lib/ai/task-state-ledger";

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
  idempotencyKey: "read-timeout-request-1",
  policyVersion: "commerce-ai-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

function makeDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const path of [
    "migrations/0186_ai_task_state_ledger.sql",
    "migrations/0187_ai_task_state_transition_guards.sql",
    "migrations/0189_ai_task_result_ledger.sql",
    "migrations/0190_ai_task_result_persisted_window_guard.sql",
    "migrations/0193_ai_read_prepare_terminal_success.sql",
    "migrations/0194_ai_task_result_output_guard.sql",
    "migrations/0198_ai_read_prepare_expiry_transitions.sql",
    "migrations/0199_ai_result_requires_active_task.sql",
    "migrations/0200_ai_timeout_requires_expiry_and_no_result.sql",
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
        runSync() {
          return sqlite.query(sql).run(...values as never[]);
        },
      };
    },
    async batch(statements: Array<{ runSync(): { changes: number } }>) {
      const transaction = sqlite.transaction(() => statements.map((statement) => statement.runSync()));
      return transaction().map((result) => ({ meta: { changes: result.changes } }));
    },
  };
  return { sqlite, db: db as unknown as Pick<D1Database, "prepare" | "batch"> };
}

const actor = { kind: "human" as const, id: "merchant-1" };
const createdAt = "2026-11-13T10:01:00.000Z";
const expiredAt = "2026-11-13T10:06:00.000Z";

async function createTask(
  db: Pick<D1Database, "prepare" | "batch">,
  taskInput = task,
  advanceToPolicyChecked = false,
) {
  await createAiTaskRun(db, { task: taskInput, now: createdAt, actor });
  if (advanceToPolicyChecked) {
    await transitionAiTaskRun(db, {
      taskId: taskInput.taskId,
      from: "queued",
      to: "policy_checked",
      expectedVersion: 0,
      actor: { kind: "system", id: "policy" },
      reasonCode: "policy_checked",
      now: "2026-11-13T10:02:00.000Z",
    });
  }
}

const result = {
  schemaVersion: 1 as const,
  taskId: task.taskId,
  tenantId: task.tenantId,
  status: "completed" as const,
  summary: "Read result.",
  evidence: [{ resourceType: "merchant_order", resourceId: "merchant-1" }],
  warnings: [],
  producedAt: "2026-11-13T10:03:00.000Z",
  sideEffectsPerformed: false as const,
  output: { orders: [] },
};

describe("abandoned AI read/prepare task timeout", () => {
  test("expires queued and policy-checked tasks after the immutable deadline", async () => {
    const queued = makeDatabase();
    const checked = makeDatabase();
    try {
      await createTask(queued.db);
      expect(await timeoutUnfinishedAiTask(queued.db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1", now: expiredAt,
      })).toEqual({ timedOut: true, taskId: task.taskId, repeated: false });
      expect(queued.sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "timed_out", version: 1 });

      await createTask(checked.db, task, true);
      expect(await timeoutUnfinishedAiTask(checked.db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1", now: expiredAt,
      })).toEqual({ timedOut: true, taskId: task.taskId, repeated: false });
      expect(checked.sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "timed_out", version: 2 });
    } finally {
      queued.sqlite.close();
      checked.sqlite.close();
    }
  });

  test("rejects non-ISO timeout timestamps before attempting a state transition", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await createTask(db);
      expect(await timeoutUnfinishedAiTask(db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1",
        now: "November 13, 2026",
      })).toEqual({ timedOut: false, reason: "not_expired" });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("does not time out before expiry or when a result already exists", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await createTask(db, task, true);
      expect(await timeoutUnfinishedAiTask(db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1",
        now: "2026-11-13T10:04:59.000Z",
      })).toEqual({ timedOut: false, reason: "not_expired" });
      expect((await persistAiTaskResult(db, { task, result })).persisted).toBe(true);
      expect(await timeoutUnfinishedAiTask(db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1", now: expiredAt,
      })).toEqual({ timedOut: false, reason: "result_already_persisted" });
    } finally {
      sqlite.close();
    }
  });

  test("database rejects early timeout and prevents result insertion after timeout", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await createTask(db);
      expect(() => sqlite.query(
        "UPDATE ai_task_runs SET state='timed_out',version=1,updated_at='2026-11-13T10:04:59.000Z' WHERE task_id=?",
      ).run(task.taskId)).toThrow("transition is not permitted");

      expect(await timeoutUnfinishedAiTask(db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1", now: expiredAt,
      })).toMatchObject({ timedOut: true });
      expect(await persistAiTaskResult(db, { task, result })).toEqual({
        persisted: false, reason: "task_missing_or_scope_mismatch",
      });
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_results")
        .get()).toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("database blocks early dispatched timeout and timeout after a result commit", async () => {
    const early = makeDatabase();
    const raced = makeDatabase();
    try {
      await createTask(early.db, task, true);
      await transitionAiTaskRun(early.db, {
        taskId: task.taskId,
        from: "policy_checked",
        to: "dispatched",
        expectedVersion: 1,
        actor: { kind: "system", id: "adapter" },
        reasonCode: "adapter_started",
        now: "2026-11-13T10:03:00.000Z",
      });
      expect(() => early.sqlite.query(
        "UPDATE ai_task_runs SET state='timed_out',version=3,updated_at='2026-11-13T10:04:59.000Z' WHERE task_id=?",
      ).run(task.taskId)).toThrow("requires expiry and no persisted result");

      await createTask(raced.db, task, true);
      expect((await persistAiTaskResult(raced.db, { task, result })).persisted).toBe(true);
      expect(() => raced.sqlite.query(
        "UPDATE ai_task_runs SET state='timed_out',version=2,updated_at='2026-11-13T10:06:00.000Z' WHERE task_id=?",
      ).run(task.taskId)).toThrow("requires expiry and no persisted result");
    } finally {
      early.sqlite.close();
      raced.sqlite.close();
    }
  });

  test("repeated timeout calls are idempotent", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await createTask(db);
      await timeoutUnfinishedAiTask(db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1", now: expiredAt,
      });
      expect(await timeoutUnfinishedAiTask(db, {
        taskId: task.taskId, principalId: "merchant-1", tenantId: "merchant-1", now: expiredAt,
      })).toEqual({ timedOut: true, taskId: task.taskId, repeated: true });
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 2 });
    } finally {
      sqlite.close();
    }
  });
});
