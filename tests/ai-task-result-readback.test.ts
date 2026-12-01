import { describe, expect, test } from "bun:test";
import type { AiTaskEnvelope } from "../src/lib/ai/task-contract";
import type { AiTaskResult } from "../src/lib/ai/task-result-contract";
import { projectOwnedAiTaskResultReadback } from "../src/lib/ai/task-result-readback";

const baseTask = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "user-1" },
  tenantId: "tenant-1",
  intent: "test.capability",
  mode: "read" as const,
  resourceScope: [{ type: "merchant_order", id: "order-1", tenantId: "tenant-1" }],
  capabilityIds: ["orders.merchant.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T07:00:00.000Z",
  expiresAt: "2026-11-14T07:05:00.000Z",
} satisfies AiTaskEnvelope;

const baseResult = {
  schemaVersion: 1 as const,
  taskId: baseTask.taskId,
  tenantId: baseTask.tenantId,
  status: "completed" as const,
  summary: "Read completed.",
  evidence: [{ resourceType: "merchant_order", resourceId: "order-1" }],
  warnings: [],
  producedAt: "2026-11-14T07:01:00.000Z",
  sideEffectsPerformed: false as const,
  output: { orders: [] },
} satisfies AiTaskResult;

describe("owner-safe AI task result readback", () => {
  test("returns the projection only for a successful read task", () => {
    const result = projectOwnedAiTaskResultReadback(baseTask, "succeeded", baseResult);
    expect(result).toMatchObject({ status: "completed", output: { orders: [] } });
  });

  test("returns a prepare explanation without a data projection", () => {
    const task = { ...baseTask, mode: "prepare" as const };
    const result = { ...baseResult, status: "needs_input" as const, output: undefined };
    expect(projectOwnedAiTaskResultReadback(task, "succeeded", result))
      .toMatchObject({ status: "needs_input", output: null });
  });

  test("shows blocked or failed explanations only after a failure terminal state", () => {
    for (const status of ["blocked", "failed"] as const) {
      const result = { ...baseResult, status, output: undefined };
      expect(projectOwnedAiTaskResultReadback(baseTask, "failed", result))
        .toMatchObject({ status, output: null });
      expect(projectOwnedAiTaskResultReadback(baseTask, "succeeded", result)).toBeNull();
    }
  });

  test("never exposes a success result from a failed task or an active task", () => {
    expect(projectOwnedAiTaskResultReadback(baseTask, "failed", baseResult)).toBeNull();
    expect(projectOwnedAiTaskResultReadback(baseTask, "dispatched", baseResult)).toBeNull();
  });
});
