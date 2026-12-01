import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskEnvelope } from "../src/lib/ai/task-contract";
import { persistAiTaskResult } from "../src/lib/ai/task-result-ledger";
import { recoverPersistedAiTaskCompletion } from "../src/lib/ai/task-result-recovery";
import { createAiTaskRun, transitionAiTaskRun } from "../src/lib/ai/task-state-ledger";

const readTask = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "merchant-1" },
  tenantId: "merchant-1",
  intent: "orders.merchant.read-own",
  mode: "read" as const,
  resourceScope: [{ type: "merchant_order", id: "merchant-1", tenantId: "merchant-1" }],
  capabilityIds: ["orders.merchant.read-own"],
  idempotencyKey: "read-recovery-request-1",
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
    "migrations/0201_ai_completed_read_requires_output.sql",
    "migrations/0202_ai_completed_read_requires_exact_evidence.sql",
    "migrations/0203_ai_task_output_requires_completed_status.sql",
    "migrations/0204_ai_success_requires_persisted_result.sql",
    "migrations/0205_ai_task_runs_start_queued.sql",
    "migrations/0206_ai_persisted_result_completion_only.sql",
  ]) sqlite.exec(readFileSync(path, "utf8"));

  const db = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async first<T>() {
          return (sqlite.query(sql).get(...values as never[]) as T | null) ?? null;
        },
        async all<T>() {
          return sqlite.query(sql).all(...values as never[]) as T[];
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

const now = "2026-11-13T10:01:00.000Z";

async function seedPersistedReadResult(
  db: Pick<D1Database, "prepare" | "batch">,
  task: AiTaskEnvelope = readTask,
) {
  await createAiTaskRun(db, { task, now, actor: { kind: "human", id: task.principal.id } });
  await transitionAiTaskRun(db, {
    taskId: task.taskId,
    from: "queued",
    to: "policy_checked",
    expectedVersion: 0,
    actor: { kind: "system", id: "policy" },
    reasonCode: "policy_checked",
    now: "2026-11-13T10:01:10.000Z",
  });
  const result = {
    schemaVersion: 1 as const,
    taskId: task.taskId,
    tenantId: task.tenantId,
    status: task.mode === "read" ? "completed" as const : "needs_input" as const,
    summary: "Persisted result awaiting final state reconciliation.",
    evidence: [{ resourceType: task.resourceScope[0].type, resourceId: task.resourceScope[0].id }],
    warnings: [],
    producedAt: "2026-11-13T10:02:00.000Z",
    sideEffectsPerformed: false as const,
    ...(task.mode === "read" ? { output: task.capabilityIds[0] === "orders.merchant.timeline.read-own" || task.capabilityIds[0] === "orders.customer.timeline.read-own" ? { events: [] } : [] } : {}),
  };
  const persisted = await persistAiTaskResult(db, { task, result });
  expect(persisted.persisted).toBe(true);
  return result;
}

describe("persisted AI task result recovery", () => {
  test("fails closed on a persisted V2 envelope until recovery supports release resolution", async () => {
    const v2Task = {
      ...readTask,
      schemaVersion: 2,
      policyReleaseId: "commerce-ai-v1",
      policyManifestDigest: "sha256:" + "a".repeat(64),
    };
    delete (v2Task as Record<string, unknown>).policyVersion;
    const fakeDb = {
      prepare() {
        return {
          bind() {
            return {
              async first() {
                return {
                  envelope_json: JSON.stringify(v2Task),
                  result_json: JSON.stringify({ schemaVersion: 1 }),
                  tenant_id: readTask.tenantId,
                  principal_kind: "human",
                  principal_id: readTask.principal.id,
                  state: "policy_checked",
                  version: 1,
                };
              },
            };
          },
        };
      },
    };
    await expect(recoverPersistedAiTaskCompletion(fakeDb as never, {
      taskId: readTask.taskId,
      request: {
        idempotencyKey: readTask.idempotencyKey,
        capabilityId: readTask.capabilityIds[0],
        principalId: readTask.principal.id,
        tenantId: readTask.tenantId,
        mode: "read",
      },
      now,
    })).resolves.toEqual({ recovered: false, reason: "invalid_persisted_task" });
  });

  test("finishes a read task when result persistence succeeded but state transition was interrupted", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      const result = await seedPersistedReadResult(db);
      const recovered = await recoverPersistedAiTaskCompletion(db, {
        taskId: readTask.taskId,
        request: {
          idempotencyKey: readTask.idempotencyKey,
          capabilityId: readTask.capabilityIds[0],
          principalId: readTask.principal.id,
          tenantId: readTask.tenantId,
          mode: "read",
        },
        now: "2026-11-13T10:03:00.000Z",
      });
      expect(recovered).toMatchObject({
        recovered: true,
        state: "succeeded",
        result: { output: result.output },
      });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(readTask.taskId)).toEqual({ state: "succeeded", version: 3 });
      expect(sqlite.query("SELECT reason_code FROM ai_task_state_events WHERE task_id=? ORDER BY version")
        .all(readTask.taskId)).toEqual([
          { reason_code: "task_created" },
          { reason_code: "policy_checked" },
          { reason_code: "persisted_result_recovery_dispatched" },
          { reason_code: "persisted_result_recovery_succeeded" },
        ]);
    } finally {
      sqlite.close();
    }
  });

  test("completes recovery from dispatched without replaying the adapter", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await seedPersistedReadResult(db);
      await transitionAiTaskRun(db, {
        taskId: readTask.taskId,
        from: "policy_checked",
        to: "dispatched",
        expectedVersion: 1,
        actor: { kind: "system", id: "read-adapter" },
        reasonCode: "adapter_completed",
        now: "2026-11-13T10:02:10.000Z",
      });
      const recovered = await recoverPersistedAiTaskCompletion(db, {
        taskId: readTask.taskId,
        request: {
          idempotencyKey: readTask.idempotencyKey,
          capabilityId: readTask.capabilityIds[0],
          principalId: readTask.principal.id,
          tenantId: readTask.tenantId,
          mode: "read",
        },
        now: "2026-11-13T10:03:00.000Z",
      });
      expect(recovered).toMatchObject({ recovered: true, state: "succeeded" });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(readTask.taskId)).toEqual({ state: "succeeded", version: 3 });
    } finally {
      sqlite.close();
    }
  });

  test("concurrent recovery attempts converge on one succeeded state", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await seedPersistedReadResult(db);
      const request = {
        taskId: readTask.taskId,
        request: {
          idempotencyKey: readTask.idempotencyKey,
          capabilityId: readTask.capabilityIds[0],
          principalId: readTask.principal.id,
          tenantId: readTask.tenantId,
          mode: "read" as const,
        },
        now: "2026-11-13T10:03:00.000Z",
      };
      const results = await Promise.all([
        recoverPersistedAiTaskCompletion(db, request),
        recoverPersistedAiTaskCompletion(db, request),
      ]);
      expect(results.every((result) => result.recovered)).toBe(true);
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(readTask.taskId)).toEqual({ state: "succeeded", version: 3 });
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(readTask.taskId)).toEqual({ count: 4 });
    } finally {
      sqlite.close();
    }
  });

  test("recovers metadata-only supplier preparation without producing a workspace write", async () => {
    const { sqlite, db } = makeDatabase();
    const prepareTask = {
      ...readTask,
      taskId: "33333333-3333-4333-8333-333333333333",
      principal: { kind: "human" as const, id: "supplier-1" },
      tenantId: "supplier-1",
      intent: "supplier.workspace.prepare",
      mode: "prepare" as const,
      resourceScope: [{ type: "supplier_workspace", id: "supplier-1", tenantId: "supplier-1" }],
      capabilityIds: ["supplier.workspace.prepare"],
      idempotencyKey: "supplier-prepare-recovery-1",
      correlationId: "44444444-4444-4444-8444-444444444444",
    };
    try {
      await seedPersistedReadResult(db, prepareTask);
      const recovered = await recoverPersistedAiTaskCompletion(db, {
        taskId: prepareTask.taskId,
        request: {
          idempotencyKey: prepareTask.idempotencyKey,
          capabilityId: prepareTask.capabilityIds[0],
          principalId: prepareTask.principal.id,
          tenantId: prepareTask.tenantId,
          mode: "prepare",
        },
        now: "2026-11-13T10:03:00.000Z",
      });
      expect(recovered).toMatchObject({
        recovered: true,
        state: "succeeded",
        result: { status: "needs_input", sideEffectsPerformed: false },
      });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(prepareTask.taskId)).toEqual({ state: "succeeded", version: 3 });
    } finally {
      sqlite.close();
    }
  });

  test("binds recovery to the exact customer order resource", async () => {
    const { sqlite, db } = makeDatabase();
    const timelineTask = {
      ...readTask,
      taskId: "55555555-5555-4555-8555-555555555555",
      principal: { kind: "human" as const, id: "customer-1" },
      tenantId: "customer-1",
      intent: "orders.customer.timeline.read-own",
      resourceScope: [{ type: "customer_order", id: "order-123", tenantId: "customer-1" }],
      capabilityIds: ["orders.customer.timeline.read-own"],
      idempotencyKey: "timeline-recovery-request-1",
      correlationId: "66666666-6666-4666-8666-666666666666",
    };
    try {
      await seedPersistedReadResult(db, timelineTask);
      const request = {
        taskId: timelineTask.taskId,
        request: {
          idempotencyKey: timelineTask.idempotencyKey,
          capabilityId: timelineTask.capabilityIds[0],
          principalId: timelineTask.principal.id,
          tenantId: timelineTask.tenantId,
          mode: "read" as const,
        },
        now: "2026-11-13T10:03:00.000Z",
      };
      expect(await recoverPersistedAiTaskCompletion(db, {
        ...request,
        request: { ...request.request, resourceId: "order-456" },
      })).toEqual({ recovered: false, reason: "request_mismatch" });
      expect(await recoverPersistedAiTaskCompletion(db, request))
        .toEqual({ recovered: false, reason: "request_mismatch" });
      expect(await recoverPersistedAiTaskCompletion(db, {
        ...request,
        request: { ...request.request, resourceId: "order-123" },
      })).toMatchObject({ recovered: true, state: "succeeded" });
    } finally {
      sqlite.close();
    }
  });

  test("does not recover for a different idempotency key or principal", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await seedPersistedReadResult(db);
      const base = {
        taskId: readTask.taskId,
        request: {
          idempotencyKey: readTask.idempotencyKey,
          capabilityId: readTask.capabilityIds[0],
          principalId: readTask.principal.id,
          tenantId: readTask.tenantId,
          mode: "read" as const,
        },
        now: "2026-11-13T10:03:00.000Z",
      };
      expect(await recoverPersistedAiTaskCompletion(db, {
        ...base,
        request: { ...base.request, idempotencyKey: "different-request-key" },
      })).toEqual({ recovered: false, reason: "request_mismatch" });
      expect(await recoverPersistedAiTaskCompletion(db, {
        ...base,
        request: { ...base.request, principalId: "other-merchant" },
      })).toEqual({ recovered: false, reason: "task_missing" });
    } finally {
      sqlite.close();
    }
  });
  test("rejects accessor-backed recovery requests without invoking getters", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      let getterCalls = 0;
      const hostileRequest = Object.defineProperty({
        idempotencyKey: readTask.idempotencyKey,
        capabilityId: readTask.capabilityIds[0],
        principalId: readTask.principal.id,
        tenantId: readTask.tenantId,
        mode: "read" as const,
      }, "tenantId", {
        enumerable: true,
        get() { getterCalls += 1; return readTask.tenantId; },
      });
      const outcome = await recoverPersistedAiTaskCompletion(db, {
        taskId: readTask.taskId,
        request: hostileRequest,
        now,
      });
      expect(outcome).toEqual({ recovered: false, reason: "request_mismatch" });
      expect(getterCalls).toBe(0);
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_runs").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects malformed recovery request containers before database access", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      const outcome = await recoverPersistedAiTaskCompletion(db, {
        taskId: readTask.taskId,
        request: null,
        now,
      } as never);
      expect(outcome).toEqual({ recovered: false, reason: "request_mismatch" });
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_runs").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });


  test("accepts strict ISO timestamps with fractional seconds and explicit offsets", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      await seedPersistedReadResult(db);
      const recovered = await recoverPersistedAiTaskCompletion(db, {
        taskId: readTask.taskId,
        request: {
          idempotencyKey: readTask.idempotencyKey,
          capabilityId: readTask.capabilityIds[0],
          principalId: readTask.principal.id,
          tenantId: readTask.tenantId,
          mode: "read",
        },
        now: "2026-11-13T12:03:00.125+02:00",
      });
      expect(recovered).toMatchObject({ recovered: true, state: "succeeded" });
    } finally {
      sqlite.close();
    }
  });
  test("rejects malformed recovery timestamps before database access", async () => {
    const { sqlite, db } = makeDatabase();
    try {
      const outcome = await recoverPersistedAiTaskCompletion(db, {
        taskId: readTask.taskId,
        request: {
          idempotencyKey: readTask.idempotencyKey,
          capabilityId: readTask.capabilityIds[0],
          principalId: readTask.principal.id,
          tenantId: readTask.tenantId,
          mode: "read",
        },
        now: "November 14, 2026",
      });
      expect(outcome).toEqual({ recovered: false, reason: "request_mismatch" });
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_runs").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

});
