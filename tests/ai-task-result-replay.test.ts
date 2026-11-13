import { describe, expect, test } from "bun:test";
import { evaluateAiTaskIdempotencyReplay, evaluateAiTaskResultReplay } from "../src/lib/ai/task-result-replay";

const task = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "owner-1" },
  tenantId: "tenant-1",
  intent: "orders.customer.read-own",
  mode: "read" as const,
  resourceScope: [{ type: "customer_order", id: "owner-1", tenantId: "tenant-1" }],
  capabilityIds: ["orders.customer.read-own"],
  idempotencyKey: "request-12345678",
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
  summary: "Read result is stored.",
  evidence: [{ resourceType: "customer_order", resourceId: "owner-1" }],
  warnings: [],
  producedAt: "2026-11-13T10:02:00.000Z",
  sideEffectsPerformed: false as const,
  output: { orders: [{ id: "order-1" }] },
};
const input = {
  requestedTask: task,
  storedTask: task,
  storedResult: result,
  state: "succeeded",
  principalId: "owner-1",
  tenantId: "tenant-1",
};

describe("AI task result replay", () => {
  test("replays the exact completed task output", () => {
    const decision = evaluateAiTaskResultReplay(input);
    expect(decision.replayed).toBe(true);
    if (decision.replayed) expect(decision.result.output).toEqual(result.output);
  });

  test("rejects a changed envelope even when task ID is reused", () => {
    expect(evaluateAiTaskResultReplay({
      ...input,
      requestedTask: { ...task, intent: "different_intent" },
    })).toEqual({ replayed: false, reason: "task_mismatch" });
  });

  test("rejects a different principal or tenant", () => {
    expect(evaluateAiTaskResultReplay({ ...input, principalId: "other-user" }))
      .toEqual({ replayed: false, reason: "task_scope_mismatch" });
    expect(evaluateAiTaskResultReplay({ ...input, tenantId: "other-tenant" }))
      .toEqual({ replayed: false, reason: "task_scope_mismatch" });
  });

  test("does not replay an unfinished task or a result without stored output", () => {
    expect(evaluateAiTaskResultReplay({ ...input, state: "dispatched" }))
      .toEqual({ replayed: false, reason: "task_in_progress" });
    const metadataOnly = Object.fromEntries(Object.entries(result).filter(([key]) => key !== "output"));
    expect(evaluateAiTaskResultReplay({ ...input, storedResult: metadataOnly }))
      .toEqual({ replayed: false, reason: "result_not_replayable" });
  });
});

describe("AI task idempotency replay", () => {
  const replayInput = {
    request: {
      idempotencyKey: "request-12345678",
      capabilityId: "orders.customer.read-own",
      principalId: "owner-1",
      tenantId: "tenant-1",
    },
    storedTask: task,
    storedResult: result,
    state: "succeeded",
  };

  test("replays by exact request key, capability, principal and tenant", () => {
    const decision = evaluateAiTaskIdempotencyReplay(replayInput);
    expect(decision.replayed).toBe(true);
    if (decision.replayed) {
      expect(decision.taskId).toBe(task.taskId);
      expect(decision.result.output).toEqual(result.output);
    }
  });

  test("rejects a different capability under the same request key", () => {
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      request: { ...replayInput.request, capabilityId: "catalog.public.read" },
    })).toEqual({ replayed: false, reason: "capability_mismatch" });
  });

  test("rejects a different request key, principal or tenant", () => {
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      request: { ...replayInput.request, idempotencyKey: "different-request-key" },
    })).toEqual({ replayed: false, reason: "idempotency_scope_mismatch" });
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      request: { ...replayInput.request, principalId: "other-user" },
    })).toEqual({ replayed: false, reason: "idempotency_scope_mismatch" });
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      request: { ...replayInput.request, tenantId: "other-tenant" },
    })).toEqual({ replayed: false, reason: "idempotency_scope_mismatch" });
  });

  test("does not replay an in-progress task", () => {
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      state: "dispatched",
    })).toEqual({ replayed: false, reason: "result_not_replayable" });
  });
});
