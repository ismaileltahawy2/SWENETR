import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { persistAiTaskResult } from "../src/lib/ai/task-result-ledger";

const task = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "owner-1" },
  tenantId: "tenant-1",
  intent: "orders.customer.read-own",
  mode: "read" as const,
  resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1" }],
  capabilityIds: ["orders.customer.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};
const result = {
  schemaVersion: 1 as const,
  taskId: task.taskId,
  tenantId: task.tenantId,
  status: "completed" as const,
  summary: "One order matched.",
  evidence: [{ resourceType: "customer_order", resourceId: "order-1" }],
  warnings: [],
  producedAt: "2026-11-13T10:02:00.000Z",
  sideEffectsPerformed: false as const,
  output: { orders: [{
    id: "order-1",
    productId: "product-1",
    productTitle: "Product",
    merchantName: "Merchant",
    quantity: 1,
    unitPriceMinor: 2500,
    totalMinor: 2500,
    currency: "EGP",
    currencyMinorDigits: 2,
    status: "pending",
    createdAt: "2026-11-13T10:01:00.000Z",
  }] },
};

function insertActiveTask(db: Database, taskInput: typeof task) {
  db.prepare(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
     approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,'queued',0,?,?)`).run(
      taskInput.taskId, taskInput.tenantId, "human", taskInput.principal.id,
      taskInput.mode, null, null, JSON.stringify(taskInput),
      taskInput.createdAt, taskInput.createdAt,
    );
  db.prepare(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,0,NULL,'queued','human',?,'task_created',?)`).run(
      `ai-task-event:${taskInput.taskId}:0`, taskInput.taskId,
      taskInput.principal.id, taskInput.createdAt,
    );
  db.prepare("UPDATE ai_task_runs SET state='policy_checked',version=1,updated_at=? WHERE task_id=?")
    .run("2026-11-13T10:01:00.000Z", taskInput.taskId);
  db.prepare(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,1,'queued','policy_checked','system','policy','policy_checked',?)`).run(
      `ai-task-event:${taskInput.taskId}:1`, taskInput.taskId,
      "2026-11-13T10:01:00.000Z",
    );
}

function setup() {
  const db = new Database(":memory:");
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
  ]) {
    db.exec(readFileSync(path, "utf8"));
  }
  insertActiveTask(db, task);
  return db;
}

describe("AI task result ledger", () => {
  test("persists one validated result for its stored task", async () => {
    const db = setup();
    const outcome = await persistAiTaskResult(db as never, { task, result });
    expect(outcome).toEqual({ persisted: true, taskId: task.taskId, repeated: false });
    expect(db.prepare("SELECT count(*) AS count FROM ai_task_results").get()).toEqual({ count: 1 });
    db.close();
  });

  test("rejects accessor-backed task input without invoking its getter", async () => {
    const db = setup();
    let getterCalls = 0;
    const hostileTask = Object.defineProperty({ ...task }, "taskId", {
      enumerable: true,
      get() { getterCalls += 1; return task.taskId; },
    });
    expect(await persistAiTaskResult(db as never, { task: hostileTask, result }))
      .toEqual({ persisted: false, reason: "invalid_task" });
    expect(getterCalls).toBe(0);
    expect(db.prepare("SELECT count(*) AS count FROM ai_task_results").get()).toEqual({ count: 0 });
    db.close();
  });


  test("rejects accessor-backed result data without invoking getters", async () => {
    const db = setup();
    let getterCalls = 0;
    const hostileResult = Object.defineProperty({ ...result }, "summary", {
      enumerable: true,
      get() { getterCalls += 1; return result.summary; },
    });
    expect(await persistAiTaskResult(db as never, { task, result: hostileResult }))
      .toEqual({ persisted: false, reason: "invalid_task" });
    expect(getterCalls).toBe(0);
    expect(db.prepare("SELECT count(*) AS count FROM ai_task_results").get())
      .toEqual({ count: 0 });
    db.close();
  });

  test("rejects accessor-backed persistence envelope without invoking getters", async () => {
    const db = setup();
    let getterCalls = 0;
    const hostileInput = Object.defineProperty({ result }, "task", {
      enumerable: true,
      get() { getterCalls += 1; return task; },
    });
    expect(await persistAiTaskResult(db as never, hostileInput as never))
      .toEqual({ persisted: false, reason: "invalid_task" });
    expect(getterCalls).toBe(0);
    expect(db.prepare("SELECT count(*) AS count FROM ai_task_results").get())
      .toEqual({ count: 0 });
    db.close();
  });
  test("does not trust a caller-supplied task envelope with a matching task ID", async () => {
    const db = setup();
    const forgedTask = {
      ...task,
      intent: "orders.customer.timeline.read-own",
      capabilityIds: ["orders.customer.timeline.read-own"],
    };
    const forgedResult = {
      ...result,
      output: { events: [{ id: "event-1", eventType: "created", createdAt: "2026-11-13T10:01:00.000Z" }] },
    };
    expect(await persistAiTaskResult(db as never, { task: forgedTask, result: forgedResult }))
      .toEqual({ persisted: false, reason: "task_missing_or_scope_mismatch" });
    expect(db.prepare("SELECT count(*) AS count FROM ai_task_results").get())
      .toEqual({ count: 0 });
    db.close();
  });
  test("rejects duplicate result persistence", async () => {
    const db = setup();
    await persistAiTaskResult(db as never, { task, result });
    expect(await persistAiTaskResult(db as never, { task, result }))
      .toEqual({ persisted: false, reason: "result_already_persisted" });
    db.close();
  });

  test("database stores the bounded read output for later authenticated retrieval", async () => {
    const db = setup();
    await persistAiTaskResult(db as never, { task, result });
    const stored = db.prepare("SELECT json_extract(result_json,'$.output.orders[0].id') AS order_id FROM ai_task_results").get();
    expect(stored).toEqual({ order_id: "order-1" });
    db.close();
  });

  test("database guard rejects completed read results without exactly one evidence record", () => {
    const db = setup();
    const noEvidence = { ...result, evidence: [] };
    const duplicateEvidence = {
      ...result,
      evidence: [
        { resourceType: "customer_order", resourceId: "order-1" },
        { resourceType: "customer_order", resourceId: "order-1" },
      ],
    };
    for (const invalid of [noEvidence, duplicateEvidence]) {
      expect(() => db.prepare("INSERT INTO ai_task_results (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)").run(
        task.taskId, task.tenantId, "completed", JSON.stringify(invalid), invalid.producedAt,
      )).toThrow();
    }
    db.close();
  });
  test("database guard rejects output on non-completed read results", () => {
    const db = setup();
    const blocked = { ...result, status: "blocked" };
    expect(() => db.prepare("INSERT INTO ai_task_results (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)").run(
      task.taskId, task.tenantId, "blocked", JSON.stringify(blocked), blocked.producedAt,
    )).toThrow();
    db.close();
  });
  test("database guard rejects completed read results without output", () => {
    const db = setup();
    const { output: _output, ...summaryOnly } = result;
    expect(() => db.prepare("INSERT INTO ai_task_results (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)").run(
      task.taskId, task.tenantId, "completed", JSON.stringify(summaryOnly), result.producedAt,
    )).toThrow();
    db.close();
  });
  test("database guard rejects output on prepare tasks and oversized output", () => {
    const db = setup();
    const prepareTask = { ...task, taskId: "33333333-3333-4333-8333-333333333333", mode: "prepare" };
    insertActiveTask(db, prepareTask as typeof task);
    const prepareOutput = { ...result, taskId: prepareTask.taskId, output: { profile: "private" } };
    expect(() => db.prepare(`INSERT INTO ai_task_results
      (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)`).run(
        prepareTask.taskId, prepareTask.tenantId, "completed", JSON.stringify(prepareOutput), prepareOutput.producedAt,
      )).toThrow();
    const oversized = { ...result, output: { text: "x".repeat(48_001) } };
    expect(() => db.prepare(`INSERT INTO ai_task_results
      (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)`).run(
        task.taskId, task.tenantId, "completed", JSON.stringify(oversized), oversized.producedAt,
      )).toThrow();
    db.close();
  });

  test("database guard rejects evidence outside persisted resource scope", () => {
    const db = setup();
    expect(() => db.prepare(`INSERT INTO ai_task_results
      (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)`).run(
        task.taskId, task.tenantId, "completed",
        JSON.stringify({ ...result, evidence: [{ resourceType: "customer_order", resourceId: "secret" }] }),
        result.producedAt,
      )).toThrow();
    db.close();
  });

  test("database guard uses the immutable task window, not a caller-supplied envelope", () => {
    const db = setup();
    const forgedResult = { ...result, producedAt: "2026-11-13T10:06:00.000Z" };
    expect(() => db.prepare(`INSERT INTO ai_task_results
      (task_id,tenant_id,status,result_json,produced_at) VALUES (?,?,?,?,?)`).run(
        task.taskId, task.tenantId, "completed",
        JSON.stringify(forgedResult), forgedResult.producedAt,
      )).toThrow();
    db.close();
  });

  test("rejects a late result after the task has reached timed_out", async () => {
    const db = setup();
    db.prepare("UPDATE ai_task_runs SET state='timed_out',version=2,updated_at=? WHERE task_id=?")
      .run("2026-11-13T10:06:00.000Z", task.taskId);
    expect(await persistAiTaskResult(db as never, { task, result }))
      .toEqual({ persisted: false, reason: "task_missing_or_scope_mismatch" });
    expect(db.prepare("SELECT count(*) AS count FROM ai_task_results").get())
      .toEqual({ count: 0 });
    db.close();
  });

  test("result rows cannot be rewritten or deleted", async () => {
    const db = setup();
    await persistAiTaskResult(db as never, { task, result });
    expect(() => db.prepare("UPDATE ai_task_results SET status='failed'").run()).toThrow();
    expect(() => db.prepare("DELETE FROM ai_task_results").run()).toThrow();
    db.close();
  });
});
