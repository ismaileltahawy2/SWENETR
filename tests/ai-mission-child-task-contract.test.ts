import { describe, expect, test } from "bun:test";
import { validateMissionChildTask } from "../src/lib/ai/mission-child-task-contract";

const parent = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "user-1" },
  tenantId: "tenant-1",
  intent: "mission.read",
  mode: "read" as const,
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId: "tenant-1" }],
  capabilityIds: ["catalog.public.read"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T10:00:00.000Z",
  expiresAt: "2026-11-14T10:10:00.000Z",
};
const plan = {
  accepted: true as const,
  executable: false as const,
  goal: "read catalog",
  orderedSteps: [{
    stepId: "catalog",
    capabilityId: "catalog.public.read",
    dependsOn: [],
    assignedAgentId: "catalog-guide",
  }],
};
const child = {
  ...parent,
  taskId: "33333333-3333-4333-8333-333333333333",
  parentTaskId: parent.taskId,
  intent: "catalog.public.read",
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId: "tenant-1" }],
  createdAt: "2026-11-14T10:01:00.000Z",
  expiresAt: "2026-11-14T10:05:00.000Z",
};

describe("mission child task contract", () => {
  test("accepts a child bounded by the parent identity, tenant, policy, time and resource scope", () => {
    expect(validateMissionChildTask({ parentTask: parent, plan, stepId: "catalog", childTask: child }))
      .toMatchObject({ accepted: true, executable: false, assignedAgentId: "catalog-guide" });
  });
  test("rejects a child with a forged parent link or different user", () => {
    expect(validateMissionChildTask({
      parentTask: parent, plan, stepId: "catalog", childTask: { ...child, parentTaskId: "44444444-4444-4444-8444-444444444444" },
    })).toMatchObject({ accepted: false, reason: "parent_link_mismatch" });
    expect(validateMissionChildTask({
      parentTask: parent, plan, stepId: "catalog", childTask: { ...child, principal: { kind: "human", id: "user-2" } },
    })).toMatchObject({ accepted: false, reason: "identity_scope_mismatch" });
  });
  test("rejects tenant, correlation, policy and capability widening", () => {
    for (const changed of [
      { ...child, tenantId: "tenant-2" },
      { ...child, correlationId: "55555555-5555-4555-8555-555555555555" },
      { ...child, policyVersion: "policy-v2" },
      { ...child, capabilityIds: ["platform.public.stats.read"], intent: "platform.public.stats.read" },
    ]) {
      expect(validateMissionChildTask({ parentTask: parent, plan, stepId: "catalog", childTask: changed }))
        .toMatchObject({ accepted: false });
    }
  });
  test("rejects child identity reuse and capabilities absent from the parent envelope", () => {
    expect(validateMissionChildTask({
      parentTask: parent, plan, stepId: "catalog", childTask: { ...child, taskId: parent.taskId },
    })).toMatchObject({ accepted: false, reason: "parent_link_mismatch" });
    expect(validateMissionChildTask({
      parentTask: { ...parent, capabilityIds: ["platform.public.stats.read"] },
      plan, stepId: "catalog", childTask: child,
    })).toMatchObject({ accepted: false, reason: "capability_mismatch" });
  });
  test("rejects resources and time windows outside the parent mission", () => {
    expect(validateMissionChildTask({
      parentTask: parent, plan, stepId: "catalog",
      childTask: { ...child, resourceScope: [{ type: "public_catalog_product", id: "other", tenantId: "tenant-1" }] },
    })).toMatchObject({ accepted: false, reason: "resource_out_of_parent_scope" });
    expect(validateMissionChildTask({
      parentTask: parent, plan, stepId: "catalog",
      childTask: { ...child, expiresAt: "2026-11-14T10:11:00.000Z" },
    })).toMatchObject({ accepted: false, reason: "time_window_mismatch" });
  });
  test("rejects unknown steps and mismatched server agent assignments", () => {
    expect(validateMissionChildTask({ parentTask: parent, plan, stepId: "missing", childTask: child }))
      .toMatchObject({ accepted: false, reason: "unknown_step" });
    expect(validateMissionChildTask({
      parentTask: parent, plan: { ...plan, orderedSteps: [{ ...plan.orderedSteps[0]!, assignedAgentId: "buyer-support" }] },
      stepId: "catalog", childTask: child,
    })).toMatchObject({ accepted: false, reason: "agent_assignment_mismatch" });
  });
});


test("rejects accessor-backed child contract requests without invoking getters", () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "childTask", {
    enumerable: true, get() { calls += 1; return child; },
  });
  expect(validateMissionChildTask(hostile as never)).toMatchObject({
    accepted: false, executable: false, reason: "invalid_parent",
  });
  expect(calls).toBe(0);
});
