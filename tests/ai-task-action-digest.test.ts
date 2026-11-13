import { describe, expect, test } from "bun:test";
import { deriveAiTaskActionDigest } from "../src/lib/ai/task-action-digest";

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

describe("AI task action digest", () => {
  test("derives a stable digest for plain task data", async () => {
    const first = await deriveAiTaskActionDigest(task);
    const second = await deriveAiTaskActionDigest(task);
    expect(first).toBe(second);
    expect(first).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  test("rejects accessor-backed task input without invoking getters", async () => {
    let getterCalls = 0;
    const hostileTask = Object.defineProperty({ ...task }, "taskId", {
      enumerable: true,
      get() { getterCalls += 1; return task.taskId; },
    });
    await expect(deriveAiTaskActionDigest(hostileTask as typeof task)).rejects.toThrow();
    expect(getterCalls).toBe(0);
  });
});
