import { describe, expect, test } from "bun:test";
import { deriveAiTaskActionDigest, deriveAiTaskActionDigestV2 } from "../src/lib/ai/task-action-digest";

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

const taskV2 = {
  schemaVersion: 2 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "owner-1" },
  tenantId: "tenant-1",
  intent: "read_customer_orders",
  mode: "read" as const,
  resourceScope: [
    { type: "customer_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v3" },
    { type: "customer_order", id: "order-2", tenantId: "tenant-1" },
  ],
  capabilityIds: ["orders.customer.read-summary", "orders.customer.read-own"],
  policyReleaseId: "commerce-ai-v1",
  policyManifestDigest: "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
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

  test("pins the historical V1 digest value", async () => {
    expect(await deriveAiTaskActionDigest(task)).toBe(
      "sha256:338fdf804b075f10fc0aed1f7915d5d8668a5369312189b1e6747c80d47932b8",
    );
  });

  test("matches the independently calculated V2 golden vector", async () => {
    expect(await deriveAiTaskActionDigestV2(taskV2)).toBe(
      "sha256:7de2d0e360e8b281265b287ef6cb5179f8ebfcdfa75b0b2642b9f5e4da0ece96",
    );
  });

  test("sorts capability IDs but preserves resource order in V2", async () => {
    const baseline = await deriveAiTaskActionDigestV2(taskV2);
    expect(await deriveAiTaskActionDigestV2({
      ...taskV2,
      capabilityIds: [...taskV2.capabilityIds].reverse(),
    })).toBe(baseline);
    expect(await deriveAiTaskActionDigestV2({
      ...taskV2,
      resourceScope: [...taskV2.resourceScope].reverse(),
    })).not.toBe(baseline);
  });

  test("binds the V2 digest to both immutable policy release fields", async () => {
    const baseline = await deriveAiTaskActionDigestV2(taskV2);
    expect(await deriveAiTaskActionDigestV2({
      ...taskV2,
      policyReleaseId: "commerce-ai-v2",
    })).not.toBe(baseline);
    expect(await deriveAiTaskActionDigestV2({
      ...taskV2,
      policyManifestDigest: "sha256:" + "b".repeat(64),
    })).not.toBe(baseline);
  });

  test("omits correlation ID from the V2 action digest", async () => {
    const baseline = await deriveAiTaskActionDigestV2(taskV2);
    expect(await deriveAiTaskActionDigestV2({
      ...taskV2,
      correlationId: "33333333-3333-4333-8333-333333333333",
    })).toBe(baseline);
  });

  test("rejects accessor-backed V2 task input without invoking getters", async () => {
    let getterCalls = 0;
    const hostileTask = Object.defineProperty({ ...taskV2 }, "taskId", {
      enumerable: true,
      get() { getterCalls += 1; return taskV2.taskId; },
    });
    await expect(deriveAiTaskActionDigestV2(hostileTask as typeof taskV2)).rejects.toThrow();
    expect(getterCalls).toBe(0);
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
