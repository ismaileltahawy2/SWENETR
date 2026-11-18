import { describe, expect, test } from "bun:test";
import { evaluateAiTaskIdempotencyReplay, evaluateAiTaskPrepareReplay, evaluateAiTaskResultReplay } from "../src/lib/ai/task-result-replay";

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
  output: { orders: [{ id: "order-1", productId: "product-1", productTitle: "Item", merchantName: "Merchant", quantity: 1, unitPriceMinor: 100, totalMinor: 100, currency: "EGP", currencyMinorDigits: 2, status: "pending", createdAt: "2026-11-13T10:01:00.000Z" }] },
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

  test("rejects release-bound V2 envelopes until replay consumers support them", () => {
    const v2Task = {
      ...task,
      schemaVersion: 2,
      policyReleaseId: "commerce-ai-v1",
      policyManifestDigest: "sha256:" + "a".repeat(64),
    };
    delete (v2Task as Record<string, unknown>).policyVersion;
    expect(evaluateAiTaskResultReplay({
      ...input,
      requestedTask: v2Task,
      storedTask: v2Task,
    })).toEqual({ replayed: false, reason: "invalid_task" });
    expect(evaluateAiTaskIdempotencyReplay({
      request: {
        idempotencyKey: task.idempotencyKey,
        capabilityId: task.capabilityIds[0],
        principalId: task.principal.id,
        tenantId: task.tenantId,
      },
      storedTask: v2Task,
      storedResult: result,
      state: "succeeded",
    })).toEqual({ replayed: false, reason: "invalid_request" });
  });

  test("rejects accessor-backed task input without invoking its getter", () => {
    let getterCalls = 0;
    const hostileTask = Object.defineProperty({ ...task }, "taskId", {
      enumerable: true,
      get() { getterCalls += 1; return task.taskId; },
    });
    expect(evaluateAiTaskResultReplay({ ...input, requestedTask: hostileTask }))
      .toEqual({ replayed: false, reason: "invalid_task" });
    expect(getterCalls).toBe(0);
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

  test("rejects an unexpected resource ID for collection reads", () => {
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      request: { ...replayInput.request, resourceId: "arbitrary-resource" },
    })).toEqual({ replayed: false, reason: "capability_mismatch" });
  });


  test("rejects accessor-backed replay identity without invoking getters", () => {
    let getterCalls = 0;
    const hostile = Object.defineProperty({
      idempotencyKey: replayInput.request.idempotencyKey,
      capabilityId: replayInput.request.capabilityId,
      principalId: replayInput.request.principalId,
      tenantId: replayInput.request.tenantId,
    }, "principalId", {
      enumerable: true,
      get() { getterCalls += 1; return replayInput.request.principalId; },
    });
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      request: hostile,
    })).toEqual({ replayed: false, reason: "invalid_request" });
    expect(getterCalls).toBe(0);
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

  test("binds timeline idempotency replay to the exact order resource", () => {
    const timelineTask = {
      ...task,
      intent: "orders.customer.timeline.read-own",
      capabilityIds: ["orders.customer.timeline.read-own"],
      resourceScope: [{ type: "customer_order", id: "order-123", tenantId: "tenant-1" }],
    };
    const timelineResult = {
      ...result,
      evidence: [{ resourceType: "customer_order", resourceId: "order-123" }],
      output: { events: [{ id: "event-1", eventType: "created", createdAt: "2026-11-13T10:01:00.000Z" }] },
    };
    const timelineInput = {
      ...replayInput,
      request: {
        ...replayInput.request,
        capabilityId: "orders.customer.timeline.read-own",
        resourceId: "order-123",
      },
      storedTask: timelineTask,
      storedResult: timelineResult,
    };
    expect(evaluateAiTaskIdempotencyReplay(timelineInput).replayed).toBe(true);
    expect(evaluateAiTaskIdempotencyReplay({
      ...timelineInput,
      request: { ...timelineInput.request, resourceId: "order-456" },
    })).toEqual({ replayed: false, reason: "capability_mismatch" });
    const { resourceId: _omitted, ...withoutResourceId } = timelineInput.request;
    expect(evaluateAiTaskIdempotencyReplay({
      ...timelineInput,
      request: withoutResourceId,
    })).toEqual({ replayed: false, reason: "capability_mismatch" });
  });

  test("does not replay an in-progress task", () => {
    expect(evaluateAiTaskIdempotencyReplay({
      ...replayInput,
      state: "dispatched",
    })).toEqual({ replayed: false, reason: "result_not_replayable" });
  });
});

describe("AI task prepare replay", () => {
  const prepareTask = {
    schemaVersion: 1 as const,
    taskId: "33333333-3333-4333-8333-333333333333",
    parentTaskId: null,
    principal: { kind: "human" as const, id: "supplier-1" },
    tenantId: "supplier-1",
    intent: "supplier.workspace.prepare",
    mode: "prepare" as const,
    resourceScope: [{ type: "supplier_workspace", id: "supplier-1", tenantId: "supplier-1" }],
    capabilityIds: ["supplier.workspace.prepare"],
    idempotencyKey: "supplier-prepare-123",
    policyVersion: "commerce-ai-v1",
    correlationId: "44444444-4444-4444-8444-444444444444",
    createdAt: "2026-11-13T10:00:00.000Z",
    expiresAt: "2026-11-13T10:05:00.000Z",
  };
  const prepareResult = {
    schemaVersion: 1 as const,
    taskId: prepareTask.taskId,
    tenantId: prepareTask.tenantId,
    status: "needs_input" as const,
    summary: "Profile-only supplier preparation.",
    evidence: [{ resourceType: "supplier_workspace", resourceId: "supplier-1" }],
    warnings: ["Supplier commercial capabilities remain blocked."],
    producedAt: "2026-11-13T10:02:00.000Z",
    sideEffectsPerformed: false as const,
  };
  const prepareInput = {
    request: {
      idempotencyKey: "supplier-prepare-123",
      capabilityId: "supplier.workspace.prepare",
      principalId: "supplier-1",
      tenantId: "supplier-1",
    },
    storedTask: prepareTask,
    storedResult: prepareResult,
    state: "succeeded",
  };

  test("replays only the completed metadata-only prepare result", () => {
    const decision = evaluateAiTaskPrepareReplay(prepareInput);
    expect(decision.replayed).toBe(true);
    if (decision.replayed) expect(decision.taskId).toBe(prepareTask.taskId);
  });


  test("rejects malformed prepare replay request without throwing", () => {
    expect(evaluateAiTaskPrepareReplay({
      ...prepareInput,
      request: null,
    } as never)).toEqual({ replayed: false, reason: "invalid_request" });
  });
  test("rejects wrong capability, identity, tenant and non-terminal state", () => {
    expect(evaluateAiTaskPrepareReplay({
      ...prepareInput,
      request: { ...prepareInput.request, capabilityId: "orders.customer.read-own" },
    })).toEqual({ replayed: false, reason: "capability_mismatch" });
    expect(evaluateAiTaskPrepareReplay({
      ...prepareInput,
      request: { ...prepareInput.request, principalId: "other-supplier" },
    })).toEqual({ replayed: false, reason: "idempotency_scope_mismatch" });
    expect(evaluateAiTaskPrepareReplay({
      ...prepareInput,
      state: "policy_checked",
    })).toEqual({ replayed: false, reason: "result_not_replayable" });
  });

  test("rejects a prepare result containing a payload output", () => {
    expect(evaluateAiTaskPrepareReplay({
      ...prepareInput,
      storedResult: { ...prepareResult, output: { unsafe: true } },
    })).toEqual({ replayed: false, reason: "result_not_replayable" });
  });
});
