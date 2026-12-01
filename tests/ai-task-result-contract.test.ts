import { describe, expect, test } from "bun:test";
import { validateAiTaskResult } from "../src/lib/ai/task-result-contract";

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
  summary: "One order matched the requested scope.",
  evidence: [{ resourceType: "customer_order", resourceId: "order-1", observedVersion: "v3" }],
  warnings: [],
  producedAt: "2026-11-13T10:02:00.000Z",
  sideEffectsPerformed: false as const,
  output: { orders: [{
    id: "order-1",
    productId: "product-1",
    productTitle: "Product",
    merchantName: "Merchant",
    quantity: 1,
    unitPriceMinor: 250,
    totalMinor: 250,
    currency: "EGP",
    currencyMinorDigits: 2,
    status: "pending",
    createdAt: "2026-11-13T10:01:00.000Z",
  }] },
};

describe("AI task result contract", () => {
  test("accepts a completed read only when its scoped projection is present", () => {
    expect(validateAiTaskResult(task, result).accepted).toBe(true);
    expect(validateAiTaskResult(task, { ...result, status: "blocked" }))
      .toEqual({ accepted: false, reason: "invalid_result" });
    const { output: _output, ...summaryOnly } = result;
    expect(validateAiTaskResult(task, summaryOnly))
      .toEqual({ accepted: false, reason: "invalid_result" });
    expect(validateAiTaskResult(task, { ...result, evidence: [] }))
      .toEqual({ accepted: false, reason: "invalid_result" });
    expect(validateAiTaskResult(task, {
      ...result,
      evidence: [
        { resourceType: "customer_order", resourceId: "order-1" },
        { resourceType: "customer_order", resourceId: "order-1-copy" },
      ],
    })).toEqual({ accepted: false, reason: "invalid_result" });
  });

  test("rejects accessor-backed task and result input without invoking getters", () => {
    let taskGetterCalls = 0;
    let resultGetterCalls = 0;
    const hostileTask = Object.defineProperty({ ...task }, "taskId", {
      enumerable: true,
      get() { taskGetterCalls += 1; return task.taskId; },
    });
    const hostileResult = Object.defineProperty({ ...result }, "summary", {
      enumerable: true,
      get() { resultGetterCalls += 1; return result.summary; },
    });
    expect(validateAiTaskResult(hostileTask, result))
      .toEqual({ accepted: false, reason: "invalid_task" });
    expect(validateAiTaskResult(task, hostileResult))
      .toEqual({ accepted: false, reason: "invalid_result" });
    expect(taskGetterCalls).toBe(0);
    expect(resultGetterCalls).toBe(0);
  });

  test("rejects non-finite numbers in untrusted result output", () => {
    expect(validateAiTaskResult(task, { ...result, output: { total: Number.NaN } }))
      .toEqual({ accepted: false, reason: "invalid_result" });
  });

  test("rejects a result from another task or tenant", () => {
    expect(validateAiTaskResult(task, { ...result, taskId: "33333333-3333-4333-8333-333333333333" }))
      .toEqual({ accepted: false, reason: "task_identity_mismatch" });
    expect(validateAiTaskResult(task, { ...result, tenantId: "tenant-2" }))
      .toEqual({ accepted: false, reason: "tenant_mismatch" });
  });

  test("rejects evidence whose observed version differs from the task snapshot", () => {
    const versionedTask = {
      ...task,
      resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v4" }],
    };
    expect(validateAiTaskResult(versionedTask, result))
      .toEqual({ accepted: false, reason: "resource_version_mismatch" });
    expect(validateAiTaskResult(versionedTask, { ...result, evidence: [] }))
      .toEqual({ accepted: false, reason: "resource_version_mismatch" });
    expect(validateAiTaskResult(versionedTask, {
      ...result,
      evidence: [{ resourceType: "customer_order", resourceId: "order-1", observedVersion: "v4" }],
    }).accepted).toBe(true);
  });

  test("rejects evidence outside the task resource scope", () => {
    expect(validateAiTaskResult(task, {
      ...result,
      evidence: [{ resourceType: "customer_order", resourceId: "order-secret" }],
    })).toEqual({ accepted: false, reason: "resource_out_of_scope" });
  });

  test("rejects impossible result calendar timestamps before window comparison", () => {
    expect(validateAiTaskResult(task, {
      ...result,
      producedAt: "2026-02-30T10:02:00.000Z",
    })).toEqual({ accepted: false, reason: "invalid_result" });
  });

  test("rejects timestamps outside the task validity window", () => {
    expect(validateAiTaskResult(task, {
      ...result,
      producedAt: "2026-11-13T10:06:00.000Z",
    })).toEqual({ accepted: false, reason: "result_timestamp_outside_task_window" });
  });

  test("rejects any claimed side effect and any unrecognized result fields", () => {
    expect(validateAiTaskResult(task, { ...result, sideEffectsPerformed: true }))
      .toEqual({ accepted: false, reason: "invalid_result" });
    expect(validateAiTaskResult(task, { ...result, executedPayment: true }))
      .toEqual({ accepted: false, reason: "invalid_result" });
  });

  test("accepts only capability-shaped bounded read output", () => {
    const validOrder = { id: "order-1", productId: "product-1", productTitle: "Product", merchantName: "Merchant", quantity: 1, unitPriceMinor: 100, totalMinor: 100, currency: "EGP", currencyMinorDigits: 2, status: "pending", createdAt: "2026-11-13T10:01:00.000Z" };
    expect(validateAiTaskResult(task, { ...result, output: { orders: [validOrder] } }).accepted).toBe(true);
    expect(validateAiTaskResult(task, { ...result, output: [{ ...validOrder }] }).accepted).toBe(false);
    expect(validateAiTaskResult(task, { ...result, output: { products: [] } }).accepted).toBe(false);
    expect(validateAiTaskResult(task, { ...result, output: { orders: [{ ...validOrder, customerPhone: "01000000000" }] } }).accepted).toBe(false);
    const oversizedOrders = Array.from({ length: 13 }, (_, index) => ({
      ...validOrder,
      id: "order-" + index,
      productTitle: "x".repeat(4_000),
    }));
    expect(validateAiTaskResult(task, { ...result, output: { orders: oversizedOrders } }))
      .toEqual({ accepted: false, reason: "invalid_result" });
  });

  test("validates each read capability against its own projection fields", () => {
    const cases = [
      {
        capabilityId: "catalog.public.read",
        resourceType: "public_catalog_product",
        output: { products: [{ id: "p1", title: "Item", description: "Description", category: "General", priceMinor: 250, currency: "EGP", currencyMinorDigits: 2, availableStock: 4, status: "active", createdAt: "2026-11-13T10:00:00.000Z" }] },
      },
      {
        capabilityId: "merchants.public.directory.read",
        resourceType: "public_merchant_summary",
        output: { merchants: [{ displayName: "Merchant", activeProductCount: 3 }] },
      },
      {
        capabilityId: "orders.merchant.read-own",
        resourceType: "merchant_order",
        output: [{ id: "o1", productTitle: "Item", quantity: 2, unitPriceMinor: 100, totalMinor: 200, currency: "EGP", currencyMinorDigits: 2, status: "pending", createdAt: "2026-11-13T10:00:00.000Z" }],
      },
      {
        capabilityId: "inventory.merchant.read-own",
        resourceType: "merchant_inventory",
        output: [{ id: "p1", title: "Item", category: "General", priceMinor: 100, currency: "EGP", currencyMinorDigits: 2, stock: 5, status: "active" }],
      },
      {
        capabilityId: "orders.customer.timeline.read-own",
        resourceType: "customer_order",
        output: { events: [{ id: "e1", eventType: "created", createdAt: "2026-11-13T10:00:00.000Z" }] },
      },
      {
        capabilityId: "orders.merchant.timeline.read-own",
        resourceType: "merchant_order",
        output: { events: [{ id: "e2", eventType: "fulfilled", createdAt: "2026-11-13T10:00:00.000Z" }] },
      },
    ];
    for (const item of cases) {
      const scopedTask = {
        ...task,
        intent: item.capabilityId,
        capabilityIds: [item.capabilityId],
        resourceScope: [{ type: item.resourceType, id: "order-1", tenantId: "tenant-1" }],
      };
      const scopedResult = {
        ...result,
        evidence: [{ resourceType: item.resourceType, resourceId: "order-1" }],
        output: item.output,
      };
      expect(validateAiTaskResult(scopedTask, scopedResult).accepted).toBe(true);
    }
  });

  test("rejects unsupported, ambiguous and cross-capability result payloads", () => {
    const multiCapabilityTask = {
      ...task,
      capabilityIds: ["orders.customer.read-own", "catalog.public.read"],
    };
    expect(validateAiTaskResult(multiCapabilityTask, {
      ...result,
      output: { orders: [] },
    })).toEqual({ accepted: false, reason: "invalid_result" });
    expect(validateAiTaskResult({ ...task, capabilityIds: ["supplier.workspace.prepare"] }, {
      ...result,
      output: { workspace: { status: "ready" } },
    })).toEqual({ accepted: false, reason: "invalid_result" });
    expect(validateAiTaskResult(task, {
      ...result,
      output: { orders: [], merchants: [] },
    })).toEqual({ accepted: false, reason: "invalid_result" });
  });

  test("does not persist output for prepare-mode tasks", () => {
    const prepareTask = { ...task, mode: "prepare" as const };
    expect(validateAiTaskResult(prepareTask, { ...result, output: { profile: "private" } }))
      .toEqual({ accepted: false, reason: "invalid_result" });
  });

  test("does not accept execute-mode tasks through the read/prepare result contract", () => {
    const executeTask = {
      ...task,
      mode: "execute" as const,
      idempotencyKey: "stable-key-0001",
      approvalRef: "approval-1",
    };
    expect(validateAiTaskResult(executeTask, result))
      .toEqual({ accepted: false, reason: "execution_mode_unsupported" });
  });
  test("accepts only the four aggregate public platform counters", () => {
    const statsTask = {
      ...task,
      intent: "platform.public.stats.read",
      resourceScope: [{ type: "public_platform_stats", id: "platform", tenantId: "tenant-1" }],
      capabilityIds: ["platform.public.stats.read"],
    };
    const valid = {
      ...result,
      evidence: [{ resourceType: "public_platform_stats", resourceId: "platform" }],
      output: { stats: { registrations: 120, products: 80, orders: 50, completed: 37 } },
    };
    expect(validateAiTaskResult(statsTask, valid).accepted).toBe(true);
    expect(validateAiTaskResult(statsTask, {
      ...valid,
      output: { stats: { registrations: 120, products: 80, orders: 50, completed: 37, emails: 9 } },
    })).toEqual({ accepted: false, reason: "invalid_result" });
    expect(validateAiTaskResult(statsTask, {
      ...valid,
      output: { stats: { registrations: 120, products: 80, orders: 20, completed: 21 } },
    })).toEqual({ accepted: false, reason: "invalid_result" });
    expect(validateAiTaskResult(statsTask, {
      ...valid,
      output: { stats: { registrations: -1, products: 80, orders: 50, completed: 37 } },
    })).toEqual({ accepted: false, reason: "invalid_result" });
  });


  test("rejects malformed order timeline event timestamps", () => {
    const timelineTask = {
      ...task,
      intent: "orders.customer.timeline.read-own",
      resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1" }],
      capabilityIds: ["orders.customer.timeline.read-own"],
    };
    const timelineResult = {
      ...result,
      evidence: [{ resourceType: "customer_order", resourceId: "order-1" }],
      output: { events: [{ id: "event-1", eventType: "accepted", createdAt: "2026-02-30T10:00:00.000Z" }] },
    };
    expect(validateAiTaskResult(timelineTask, timelineResult))
      .toEqual({ accepted: false, reason: "invalid_result" });
  });

});
