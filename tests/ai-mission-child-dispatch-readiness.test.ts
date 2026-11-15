import { describe, expect, test } from "bun:test";
import type { AiTaskAuthorizationContext } from "../src/lib/ai/task-authorization";
import type { AgentHandler } from "../src/lib/ai/agent-orchestrator";
import { planReadyMissionChildDispatches } from "../src/lib/ai/mission-child-dispatch-readiness";

const parentTask = {
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human", id: "user-1" },
  tenantId: "user-1",
  intent: "mission.read",
  mode: "read",
  resourceScope: [{
    type: "public_catalog_product",
    id: "catalog-root",
    tenantId: "user-1",
  }],
  capabilityIds: ["catalog.public.read"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T10:00:00.000Z",
  expiresAt: "2026-11-14T10:10:00.000Z",
};
const childTask = {
  schemaVersion: 1,
  taskId: "33333333-3333-4333-8333-333333333333",
  parentTaskId: parentTask.taskId,
  principal: { kind: "human", id: "user-1" },
  tenantId: "user-1",
  intent: "catalog.public.read",
  mode: "read",
  resourceScope: [{
    type: "public_catalog_product",
    id: "catalog-root",
    tenantId: "user-1",
  }],
  capabilityIds: ["catalog.public.read"],
  policyVersion: "policy-v1",
  correlationId: parentTask.correlationId,
  createdAt: "2026-11-14T10:00:30.000Z",
  expiresAt: "2026-11-14T10:09:00.000Z",
};
const plan = {
  accepted: true,
  executable: false,
  goal: "Read catalog",
  orderedSteps: [{
    stepId: "catalog",
    capabilityId: "catalog.public.read",
    dependsOn: [],
    assignedAgentId: "catalog-guide",
  }],
} as const;
const authorizationContext: AiTaskAuthorizationContext = {
  authenticated: true,
  actorId: "user-1",
  role: "customer",
  tenantId: "user-1",
  now: "2026-11-14T10:01:00.000Z",
  resourceOwners: {},
};

describe("mission child dispatch readiness", () => {
  test("returns a versioned readiness proposal without invoking the handler", () => {
    let calls = 0;
    const handler: AgentHandler = async () => {
      calls += 1;
      return {};
    };
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext,
      }],
      handlers: { "catalog-guide": handler },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      ready: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        expectedVersion: 0,
        agentId: "catalog-guide",
      }],
      deferred: [],
    });
    expect(calls).toBe(0);
  });

  test("defers a queued child until its prerequisite has succeeded", () => {
    const dependentPlan = {
      ...plan,
      orderedSteps: [
        ...plan.orderedSteps,
        {
          stepId: "second",
          capabilityId: "catalog.public.read",
          dependsOn: ["catalog"],
          assignedAgentId: "catalog-guide",
        },
      ],
    };
    const dependentTask = {
      ...childTask,
      taskId: "44444444-4444-4444-8444-444444444444",
    };
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: dependentPlan as never,
      children: [{
        stepId: "second",
        taskId: dependentTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: dependentTask,
        authorizationContext,
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      ready: [],
      deferred: [{
        stepId: "second",
        taskId: dependentTask.taskId,
        reason: "dependency_or_concurrency",
      }],
    });
  });

  test("rejects a forged plan assignment that differs from the active server registry", () => {
    const forgedPlan = {
      ...plan,
      orderedSteps: [{
        ...plan.orderedSteps[0],
        assignedAgentId: "buyer-support",
      }],
    };
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: forgedPlan as never,
      children: [],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_plan",
    });
  });

  test("rejects malformed plan steps without dereferencing them", () => {
    const malformedPlan = {
      ...plan,
      orderedSteps: [null],
    };
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: malformedPlan as never,
      children: [],
      handlers: {},
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_plan",
    });
  });

  test("rejects authorization context whose actor or clock differs from the verified snapshot", () => {
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext: {
          ...authorizationContext,
          now: "2026-11-14T10:00:59.000Z",
        },
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_authorization_context",
    });
  });

  test("does not invoke a handler registry getter", () => {
    let getterCalls = 0;
    const handlers = Object.defineProperty({}, "catalog-guide", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return async () => ({});
      },
    });
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext,
      }],
      handlers,
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_handler_registry",
    });
    expect(getterCalls).toBe(0);
  });

  test("rejects inherited handler registries", () => {
    const handlers = Object.create({
      "catalog-guide": async () => ({}),
    });
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [],
      handlers,
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_handler_registry",
    });
  });

  test("snapshots child inputs without invoking task-envelope getters", () => {
    let getterCalls = 0;
    const untrustedTask = Object.defineProperty({}, "taskId", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return childTask.taskId;
      },
    });
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: untrustedTask,
        authorizationContext,
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_children",
    });
    expect(getterCalls).toBe(0);
  });

  test("rejects a malformed terminal child before treating it as merely non-queued", () => {
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "succeeded",
        version: 4,
        task: { ...childTask, taskId: "66666666-6666-4666-8666-666666666666" },
        authorizationContext,
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "child_contract_rejected",
      detail: "child_task_id_mismatch",
    });
  });

  test("rejects a child task whose persisted identity differs from its linked task ID", () => {
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: "55555555-5555-4555-8555-555555555555",
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext,
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "child_contract_rejected",
      detail: "child_task_id_mismatch",
    });
  });

  test("rejects authorization contexts bound to another tenant, principal, or role", () => {
    const cases = [
      { ...authorizationContext, tenantId: "tenant-other" },
      { ...authorizationContext, actorId: "user-other" },
      { ...authorizationContext, role: "merchant" as const },
    ];
    for (const context of cases) {
      const result = planReadyMissionChildDispatches({
        parentTask,
        plan: plan as never,
        children: [{
          stepId: "catalog",
          taskId: childTask.taskId,
          parentTaskId: parentTask.taskId,
          state: "queued",
          version: 0,
          task: childTask,
          authorizationContext: context,
        }],
        handlers: { "catalog-guide": async () => ({}) },
        role: "customer",
        now: authorizationContext.now,
      });
      expect(result).toMatchObject({
        accepted: false,
        executable: false,
        reason: "invalid_authorization_context",
      });
    }
  });

  test("rejects accessor-backed authorization fields without invoking them", () => {
    let getterCalls = 0;
    const context = Object.defineProperties({}, {
      authenticated: { enumerable: true, value: true },
      actorId: { enumerable: true, get() { getterCalls += 1; return "user-1"; } },
      role: { enumerable: true, value: "customer" },
      tenantId: { enumerable: true, value: "user-1" },
      now: { enumerable: true, value: authorizationContext.now },
      resourceOwners: { enumerable: true, value: {} },
    });
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext: context as AiTaskAuthorizationContext,
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_authorization_context",
    });
    expect(getterCalls).toBe(0);
  });

  test("rejects accessor-backed resource ownership facts without invoking them", () => {
    let getterCalls = 0;
    const resourceOwners = Object.defineProperty({}, '["public_catalog_product","catalog-root"]', {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "user-1";
      },
    });
    const context = { ...authorizationContext, resourceOwners };
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext: context as unknown as AiTaskAuthorizationContext,
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_authorization_context",
    });
    expect(getterCalls).toBe(0);
  });

  test("rejects unknown authorization authority fields", () => {
    const context = {
      ...authorizationContext,
      canExecute: true,
    };
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext: context as unknown as AiTaskAuthorizationContext,
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now: authorizationContext.now,
    });
    expect(result).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_authorization_context",
    });
  });


  test("rejects dispatch readiness after the root mission deadline", () => {
    const now = "2026-11-14T10:11:00.000Z";
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [],
      handlers: {},
      role: "customer",
      now,
    });
    expect(result).toEqual({
      accepted: false, executable: false, reason: "parent_expired",
    });
  });

  test("defers an expired queued child to recovery instead of presenting it as ready", () => {
    const now = "2026-11-14T10:09:30.000Z";
    const result = planReadyMissionChildDispatches({
      parentTask,
      plan: plan as never,
      children: [{
        stepId: "catalog",
        taskId: childTask.taskId,
        parentTaskId: parentTask.taskId,
        state: "queued",
        version: 0,
        task: childTask,
        authorizationContext: { ...authorizationContext, now },
      }],
      handlers: { "catalog-guide": async () => ({}) },
      role: "customer",
      now,
    });
    expect(result).toMatchObject({
      accepted: true, executable: false, ready: [],
      deferred: [{ taskId: childTask.taskId, reason: "expired" }],
    });
  });

});
