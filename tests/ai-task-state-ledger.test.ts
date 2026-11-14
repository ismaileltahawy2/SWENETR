import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import { createAiTaskRun, isValidAiTaskTimestamp, transitionAiTaskRun } from "../src/lib/ai/task-state-ledger";

const task = {
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "user-1" },
  tenantId: "tenant-1",
  intent: "read_merchant_order",
  mode: "read" as const,
  resourceScope: [{ type: "merchant_order", id: "order-1", tenantId: "tenant-1" }],
  capabilityIds: ["orders.merchant.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

function createDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const migration of [
    "0186_ai_task_state_ledger.sql",
    "0187_ai_task_state_transition_guards.sql",
    "0189_ai_task_result_ledger.sql",
    "0190_ai_task_result_persisted_window_guard.sql",
    "0193_ai_read_prepare_terminal_success.sql",
    "0198_ai_read_prepare_expiry_transitions.sql",
    "0199_ai_result_requires_active_task.sql",
    "0200_ai_timeout_requires_expiry_and_no_result.sql",
    "0201_ai_completed_read_requires_output.sql",
    "0202_ai_completed_read_requires_exact_evidence.sql",
    "0203_ai_task_output_requires_completed_status.sql",
    "0204_ai_success_requires_persisted_result.sql",
    "0205_ai_task_runs_start_queued.sql",
    "0206_ai_persisted_result_completion_only.sql",
    "0207_ai_policy_checked_failure_transition.sql",
  ]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration, import.meta.url), "utf8"));
  }
  const db = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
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

const actor = { kind: "human" as const, id: "user-1" };
const now = "2026-11-13T10:01:00.000Z";

describe("durable AI task state ledger", () => {
  test("validates real calendar dates and clock components, not only parseable strings", () => {
    expect(isValidAiTaskTimestamp("2028-02-29T23:59:59.999Z")).toBe(true);
    expect(isValidAiTaskTimestamp("2027-02-29T10:00:00Z")).toBe(false);
    expect(isValidAiTaskTimestamp("2026-02-30T10:00:00Z")).toBe(false);
    expect(isValidAiTaskTimestamp("2026-11-14T24:00:00Z")).toBe(false);
    expect(isValidAiTaskTimestamp("2026-11-14T10:60:00Z")).toBe(false);
    expect(isValidAiTaskTimestamp("2026-11-14T10:00:00+25:00")).toBe(false);
  });

  test("creates one queued task and an initial immutable event", async () => {
    const { sqlite, db } = createDatabase();
    try {
      expect(await createAiTaskRun(db, { task, now, actor })).toEqual({
        ok: true, taskId: task.taskId, state: "queued", version: 0, repeated: false,
      });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0 });
      expect(sqlite.query("SELECT created_at,updated_at FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ created_at: task.createdAt, updated_at: now });
      expect(sqlite.query("SELECT from_state,to_state,version FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ from_state: null, to_state: "queued", version: 0 });
      expect(await createAiTaskRun(db, { task, now, actor })).toEqual({
        ok: false, reason: "task_conflict",
      });
    } finally {
      sqlite.close();
    }
  });

  test("rejects direct insertion of non-queued or non-zero-version task runs", () => {
    const { sqlite } = createDatabase();
    try {
      const insert = sqlite.query(`INSERT INTO ai_task_runs
        (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
         approval_ref,envelope_json,state,version,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      const envelope = JSON.stringify(task);
      expect(() => insert.run(
        task.taskId, task.tenantId, "human", "user-1", "read", null, null,
        envelope, "succeeded", 0, now, now,
      )).toThrow("AI task runs must start queued at version zero");
      expect(() => insert.run(
        task.taskId, task.tenantId, "human", "user-1", "read", null, null,
        envelope, "queued", 1, now, now,
      )).toThrow("AI task runs must start queued at version zero");
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_runs").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("records a handler failure directly from policy_checked as a terminal failure", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "queued",
        to: "policy_checked",
        expectedVersion: 0,
        actor: { kind: "system", id: "policy" },
        reasonCode: "task_policy_authorized",
        now,
      })).toMatchObject({ ok: true, state: "policy_checked", version: 1 });

      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "policy_checked",
        to: "failed",
        expectedVersion: 1,
        actor: { kind: "system", id: "agent-orchestrator" },
        reasonCode: "agent_handler_failed",
        now,
      })).toEqual({
        ok: true,
        taskId: task.taskId,
        state: "failed",
        version: 2,
        repeated: false,
      });
      expect(sqlite.query("SELECT to_state,version FROM ai_task_state_events WHERE task_id=? ORDER BY version")
        .all(task.taskId)).toEqual([
          { to_state: "queued", version: 0 },
          { to_state: "policy_checked", version: 1 },
          { to_state: "failed", version: 2 },
        ]);
    } finally {
      sqlite.close();
    }
  });

  test("allows read success only after a valid completed result is persisted", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked", expectedVersion: 0,
        actor: { kind: "system", id: "policy" }, reasonCode: "policy_checked", now,
      });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "policy_checked", to: "dispatched", expectedVersion: 1,
        actor: { kind: "system", id: "adapter" }, reasonCode: "adapter_dispatched", now,
      });
      const result = JSON.stringify({
        schemaVersion: 1, taskId: task.taskId, tenantId: task.tenantId,
        status: "completed", summary: "Read completed", evidence: [
          { resourceType: "merchant_order", resourceId: "order-1" },
        ], warnings: [], producedAt: now, sideEffectsPerformed: false,
        output: { orders: [] },
      });
      sqlite.query("INSERT INTO ai_task_results (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)")
        .run(task.taskId, task.tenantId, "completed", result, now);
      expect(() => sqlite.query("UPDATE ai_task_runs SET state=?,version=version+1 WHERE task_id=?")
        .run("cancelled", task.taskId))
        .toThrow("persisted AI task result permits completion transitions only");
      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "dispatched", to: "succeeded", expectedVersion: 2,
        actor: { kind: "system", id: "adapter" }, reasonCode: "read_result_persisted", now,
      })).toEqual({ ok: true, taskId: task.taskId, state: "succeeded", version: 3, repeated: false });
    } finally {
      sqlite.close();
    }
  });

  test("allows prepare success only with its needs-input result", async () => {
    const { sqlite, db } = createDatabase();
    const prepareTask = {
      ...task,
      mode: "prepare" as const,
      intent: "supplier.workspace.prepare",
      resourceScope: [{ type: "supplier_workspace", id: "supplier-1", tenantId: "tenant-1" }],
      capabilityIds: ["supplier.workspace.prepare"],
    };
    try {
      await createAiTaskRun(db, { task: prepareTask, now, actor });
      await transitionAiTaskRun(db, {
        taskId: prepareTask.taskId, from: "queued", to: "policy_checked", expectedVersion: 0,
        actor: { kind: "system", id: "policy" }, reasonCode: "policy_checked", now,
      });
      await transitionAiTaskRun(db, {
        taskId: prepareTask.taskId, from: "policy_checked", to: "dispatched", expectedVersion: 1,
        actor: { kind: "system", id: "adapter" }, reasonCode: "prepare_proposal_ready", now,
      });
      const result = JSON.stringify({
        schemaVersion: 1, taskId: prepareTask.taskId, tenantId: prepareTask.tenantId,
        status: "needs_input", summary: "Human review is required.",
        evidence: [{ resourceType: "supplier_workspace", resourceId: "supplier-1" }],
        warnings: [], producedAt: now, sideEffectsPerformed: false,
      });
      sqlite.query("INSERT INTO ai_task_results (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)")
        .run(prepareTask.taskId, prepareTask.tenantId, "needs_input", result, now);
      expect(await transitionAiTaskRun(db, {
        taskId: prepareTask.taskId, from: "dispatched", to: "succeeded", expectedVersion: 2,
        actor: { kind: "system", id: "adapter" }, reasonCode: "prepare_result_persisted", now,
      })).toEqual({ ok: true, taskId: prepareTask.taskId, state: "succeeded", version: 3, repeated: false });
    } finally {
      sqlite.close();
    }
  });

  test("does not mark read or prepare tasks successful before result persistence", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked", expectedVersion: 0,
        actor: { kind: "system", id: "policy" }, reasonCode: "policy_checked", now,
      });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "policy_checked", to: "dispatched", expectedVersion: 1,
        actor: { kind: "system", id: "adapter" }, reasonCode: "adapter_dispatched", now,
      });
      expect(() => sqlite.query("UPDATE ai_task_runs SET state=?,version=version+1 WHERE task_id=?")
        .run("succeeded", task.taskId)).toThrow("successful AI read/prepare task requires a persisted result");
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(task.taskId))
        .toEqual({ state: "dispatched", version: 2 });
    } finally {
      sqlite.close();
    }
  });

  test("does not treat blocked read output as a successful task result", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked", expectedVersion: 0,
        actor: { kind: "system", id: "policy" }, reasonCode: "policy_checked", now,
      });
      await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "policy_checked", to: "dispatched", expectedVersion: 1,
        actor: { kind: "system", id: "adapter" }, reasonCode: "adapter_dispatched", now,
      });
      const blockedResult = JSON.stringify({
        taskId: task.taskId, tenantId: task.tenantId,
        sideEffectsPerformed: false, evidence: [],
      });
      sqlite.query("INSERT INTO ai_task_results (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)")
        .run(task.taskId, task.tenantId, "blocked", blockedResult, now);
      expect(() => sqlite.query("UPDATE ai_task_runs SET state=?,version=version+1 WHERE task_id=?")
        .run("succeeded", task.taskId)).toThrow("successful AI read/prepare task requires a persisted result");
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?").get(task.taskId))
        .toEqual({ state: "dispatched", version: 2 });
      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "dispatched", to: "failed", expectedVersion: 2,
        actor: { kind: "system", id: "adapter" }, reasonCode: "read_result_blocked", now,
      })).toEqual({ ok: true, taskId: task.taskId, state: "failed", version: 3, repeated: false });
    } finally {
      sqlite.close();
    }
  });

  test("rejects accessor-backed task envelopes without invoking getters or writing rows", async () => {
    const { sqlite, db } = createDatabase();
    try {
      let getterCalls = 0;
      const hostileTask = Object.defineProperty({ ...task }, "taskId", {
        enumerable: true,
        get() {
          getterCalls += 1;
          return task.taskId;
        },
      });
      expect(await createAiTaskRun(db, { task: hostileTask, now, actor })).toEqual({
        ok: false,
        reason: "invalid_task",
      });
      expect(getterCalls).toBe(0);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_runs").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });


  test("rejects accessor-backed ledger envelopes without invoking getters", async () => {
    const { sqlite, db } = createDatabase();
    try {
      let getterCalls = 0;
      const hostileCreate = Object.defineProperty({ now, actor }, "task", {
        enumerable: true,
        get() { getterCalls += 1; return task; },
      });
      expect(await createAiTaskRun(db, hostileCreate as never))
        .toEqual({ ok: false, reason: "invalid_task" });

      const hostileTransition = Object.defineProperty({
        taskId: task.taskId,
        from: "queued" as const,
        to: "policy_checked" as const,
        expectedVersion: 0,
        actor,
        reasonCode: "policy_preflight_passed",
        now,
      }, "actor", {
        enumerable: true,
        get() { getterCalls += 1; return actor; },
      });
      expect(await transitionAiTaskRun(db, hostileTransition as never))
        .toEqual({ ok: false, reason: "invalid_transition" });
      expect(getterCalls).toBe(0);
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_runs").get())
        .toEqual({ count: 0 });
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_state_events").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });
  test("rejects a transition timestamp earlier than the last committed task timestamp", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      const result = await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "queued",
        to: "policy_checked",
        expectedVersion: 0,
        actor,
        reasonCode: "out_of_order_transition",
        now: "2026-11-13T09:59:59.000Z",
      });
      expect(result).toEqual({ ok: false, reason: "state_conflict" });
      expect(sqlite.query("SELECT state,version,updated_at FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0, updated_at: now });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("does not advance state when the prior audit event has a different state", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      sqlite.exec("DROP TRIGGER trg_ai_task_state_events_no_update");
      sqlite.query("UPDATE ai_task_state_events SET to_state='rejected' WHERE task_id=? AND version=0")
        .run(task.taskId);
      sqlite.exec(`CREATE TRIGGER trg_ai_task_state_events_no_update
        BEFORE UPDATE ON ai_task_state_events
        BEGIN SELECT RAISE(ABORT, 'AI task state events are append-only'); END;`);

      const result = await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "queued",
        to: "policy_checked",
        expectedVersion: 0,
        actor: { kind: "system", id: "policy" },
        reasonCode: "prior_state_mismatch",
        now: "2026-11-13T10:01:30.000Z",
      });
      expect(result).toEqual({ ok: false, reason: "state_conflict" });
      expect(sqlite.query("SELECT state,version,updated_at FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0, updated_at: now });
    } finally {
      sqlite.close();
    }
  });

  test("does not mutate task state when its preceding audit event is missing", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      sqlite.exec("DROP TRIGGER trg_ai_task_state_events_no_delete");
      sqlite.query("DELETE FROM ai_task_state_events WHERE task_id=? AND version=0").run(task.taskId);

      const result = await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "queued",
        to: "policy_checked",
        expectedVersion: 0,
        actor: { kind: "system", id: "policy" },
        reasonCode: "missing_prior_event",
        now: "2026-11-13T10:01:30.000Z",
      });
      expect(result).toEqual({ ok: false, reason: "state_conflict" });
      expect(sqlite.query("SELECT state,version,updated_at FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0, updated_at: now });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects a transition earlier than its preceding audit event and rolls back state", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      // Simulate a legacy/corrupt audit timestamp that is ahead of the task row.
      sqlite.exec("DROP TRIGGER trg_ai_task_state_events_no_update");
      sqlite.query("UPDATE ai_task_state_events SET occurred_at=? WHERE task_id=? AND version=0")
        .run("2026-11-13T10:02:00.000Z", task.taskId);
      sqlite.exec(`CREATE TRIGGER trg_ai_task_state_events_no_update
        BEFORE UPDATE ON ai_task_state_events
        BEGIN SELECT RAISE(ABORT, 'AI task state events are append-only'); END;`);

      const result = await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "queued",
        to: "policy_checked",
        expectedVersion: 0,
        actor: { kind: "system", id: "policy" },
        reasonCode: "out_of_order_audit_event",
        now: "2026-11-13T10:01:30.000Z",
      });
      expect(result).toEqual({ ok: false, reason: "state_conflict" });
      expect(sqlite.query("SELECT state,version,updated_at FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0, updated_at: now });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("advances state with optimistic version and appends a matching event", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId, from: "queued", to: "policy_checked",
        expectedVersion: 0, actor, reasonCode: "policy_preflight_passed",
        now: "2026-11-13T10:01:10.000Z",
      })).toEqual({
        ok: true, taskId: task.taskId, state: "policy_checked", version: 1, repeated: false,
      });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "policy_checked", version: 1 });
      expect(sqlite.query("SELECT from_state,to_state,version FROM ai_task_state_events WHERE task_id=? ORDER BY version")
        .all(task.taskId)).toEqual([
          { from_state: null, to_state: "queued", version: 0 },
          { from_state: "queued", to_state: "policy_checked", version: 1 },
        ]);
    } finally {
      sqlite.close();
    }
  });

  test("rejects stale, illegal, and terminal-state transitions", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      const transition = {
        taskId: task.taskId, from: "queued" as const, to: "policy_checked" as const,
        expectedVersion: 0, actor, reasonCode: "policy_preflight_passed",
        now: "2026-11-13T10:01:10.000Z",
      };
      const competing = await Promise.all([
        transitionAiTaskRun(db, transition),
        transitionAiTaskRun(db, transition),
      ]);
      expect(competing.filter((result) => result.ok)).toHaveLength(1);
      expect(competing.filter((result) => !result.ok && result.reason === "state_conflict"))
        .toHaveLength(1);
      expect(await transitionAiTaskRun(db, {
        ...transition, from: "queued", to: "executing",
      })).toEqual({ ok: false, reason: "invalid_transition" });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 2 });
    } finally {
      sqlite.close();
    }
  });

  test("pre-dispatch timeout is not a general task transition", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "queued",
        to: "timed_out",
        expectedVersion: 0,
        actor: { kind: "system", id: "timeout" },
        reasonCode: "task_deadline_expired_without_result",
        now: "2026-11-13T10:06:00.000Z",
      })).toEqual({ ok: false, reason: "invalid_transition" });
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("task envelope and transition history cannot be rewritten", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      expect(() => sqlite.query(
        "UPDATE ai_task_runs SET envelope_json='{}' WHERE task_id=?",
      ).run(task.taskId)).toThrow("identity and envelope are immutable");
      expect(() => sqlite.query(
        "DELETE FROM ai_task_state_events WHERE task_id=?",
      ).run(task.taskId)).toThrow("append-only");
    } finally {
      sqlite.close();
    }
  });

  test("SQL guards reject lifecycle bypasses and fabricated transition events", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      expect(() => sqlite.query(
        "UPDATE ai_task_runs SET state='succeeded',version=1 WHERE task_id=?",
      ).run(task.taskId)).toThrow("transition is not permitted");
      expect(() => sqlite.query(
        `INSERT INTO ai_task_state_events
          (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
         VALUES ('forged-event',?,1,'queued','succeeded','system','system','forged','2026-11-13T10:02:00Z')`,
      ).run(task.taskId)).toThrow("must match the committed state transition");
      expect(() => sqlite.query("DELETE FROM ai_task_runs WHERE task_id=?").run(task.taskId))
        .toThrow("retained for audit");
    } finally {
      sqlite.close();
    }
  });

  test("rejects malformed runtime transition metadata before touching the database", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      const base = {
        taskId: task.taskId,
        from: "queued" as const,
        to: "policy_checked" as const,
        expectedVersion: 0,
        actor,
        reasonCode: "policy_preflight_passed",
        now,
      };
      const malformed = [
        { ...base, taskId: "   " },
        { ...base, reasonCode: null },
        { ...base, actor: { kind: "robot", id: "worker" } },
        { ...base, actor: { kind: "system", id: "   " } },
        { ...base, now: "not-a-timestamp" },
        { ...base, expectedVersion: Number.MAX_SAFE_INTEGER },
        { ...base, allowDeadlineTimeout: "yes" },
      ];
      for (const candidate of malformed) {
        expect(await transitionAiTaskRun(db, candidate as never))
          .toEqual({ ok: false, reason: "invalid_transition" });
      }
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0 });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects non-ISO timestamps and accessor-backed actor metadata without invoking getters", async () => {
    const { sqlite, db } = createDatabase();
    try {
      let getterCalls = 0;
      const hostileActor = Object.defineProperty({}, "kind", {
        enumerable: true,
        get() { getterCalls += 1; return "system"; },
      });
      const base = {
        taskId: task.taskId,
        from: "queued" as const,
        to: "policy_checked" as const,
        expectedVersion: 0,
        actor,
        reasonCode: "policy_preflight_passed",
        now,
      };
      expect(await createAiTaskRun(db, {
        task: { ...task, taskId: "77777777-7777-4777-8777-777777777777" },
        now: "November 13, 2026",
        actor,
      })).toEqual({ ok: false, reason: "invalid_task" });
      expect(await transitionAiTaskRun(db, {
        ...base, now: "November 13, 2026",
      })).toEqual({ ok: false, reason: "invalid_transition" });
      expect(await transitionAiTaskRun(db, {
        ...base, actor: hostileActor as never,
      })).toEqual({ ok: false, reason: "invalid_transition" });
      expect(getterCalls).toBe(0);
      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects invalid task creation actor and timestamp before inserting rows", async () => {
    const { sqlite, db } = createDatabase();
    try {
      expect(await createAiTaskRun(db, {
        task, now: "invalid-date", actor,
      })).toEqual({ ok: false, reason: "invalid_task" });
      expect(await createAiTaskRun(db, {
        task, now, actor: { kind: "unknown", id: "worker" } as never,
      })).toEqual({ ok: false, reason: "invalid_task" });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_runs").get())
        .toEqual({ count: 0 });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });
  test("rolls back a state update when its audit event version is already occupied", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await createAiTaskRun(db, { task, now, actor });
      // Simulate a corrupted/pre-existing future event. The normal insert guard
      // prevents this state; removing it lets this test exercise the unique-key
      // conflict path and prove the state update is rolled back with the event.
      sqlite.exec("DROP TRIGGER trg_ai_task_state_event_matches_current_state");
      sqlite.query(`INSERT INTO ai_task_state_events
        (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(
          "ai-task-event:" + task.taskId + ":1", task.taskId, 1,
          "queued", "policy_checked", "system", "corrupt-fixture",
          "preexisting_conflict", now,
        );

      expect(await transitionAiTaskRun(db, {
        taskId: task.taskId,
        from: "queued",
        to: "policy_checked",
        expectedVersion: 0,
        actor: { kind: "system", id: "policy" },
        reasonCode: "policy_preflight_passed",
        now,
      })).toEqual({ ok: false, reason: "state_conflict" });

      expect(sqlite.query("SELECT state,version FROM ai_task_runs WHERE task_id=?")
        .get(task.taskId)).toEqual({ state: "queued", version: 0 });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_task_state_events WHERE task_id=?")
        .get(task.taskId)).toEqual({ count: 2 });
    } finally {
      sqlite.close();
    }
  });

});
