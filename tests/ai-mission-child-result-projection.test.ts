import { describe, expect, test } from "bun:test";
import { projectMissionChildResults } from "../src/lib/ai/mission-child-result-projection";

const parent = {
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human", id: "user-1" },
  tenantId: "tenant-1",
  intent: "mission.read",
  mode: "read",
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
  goal: "Read catalog",
  orderedSteps: [{
    stepId: "catalog",
    capabilityId: "catalog.public.read",
    dependsOn: [],
    assignedAgentId: "catalog-guide",
  }],
};
const child = {
  schemaVersion: 1,
  taskId: "33333333-3333-4333-8333-333333333333",
  parentTaskId: parent.taskId,
  principal: { kind: "human", id: "user-1" },
  tenantId: "tenant-1",
  intent: "catalog.public.read",
  mode: "read",
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId: "tenant-1" }],
  capabilityIds: ["catalog.public.read"],
  policyVersion: "policy-v1",
  correlationId: parent.correlationId,
  createdAt: "2026-11-14T10:00:30.000Z",
  expiresAt: "2026-11-14T10:09:00.000Z",
};
const completedResult = {
  schemaVersion: 1,
  taskId: child.taskId,
  tenantId: child.tenantId,
  status: "completed",
  summary: "One catalog item was returned.",
  evidence: [{ resourceType: "public_catalog_product", resourceId: "catalog-root" }],
  warnings: [],
  producedAt: "2026-11-14T10:01:00.000Z",
  sideEffectsPerformed: false,
  output: { products: [{
    id: "p1", title: "Item", description: "Description", category: "General",
    priceMinor: 100, currency: "EGP", currencyMinorDigits: 2,
    availableStock: 3, status: "active", createdAt: "2026-11-14T10:00:00.000Z",
  }] },
};
const resultFor = (status: "completed" | "failed" | "blocked" | "needs_input") => {
  const { output: _output, ...base } = completedResult;
  return status === "completed"
    ? { ...completedResult, status }
    : { ...base, status, evidence: [] };
};

describe("mission child result projection", () => {
  test("projects a completed child result without enabling execution", () => {
    expect(projectMissionChildResults({
      parentTask: parent,
      plan,
      children: [{
        stepId: "catalog", taskId: child.taskId, state: "succeeded",
        task: child, result: completedResult,
      }],
    })).toMatchObject({
      accepted: true,
      executable: false,
      parentTaskId: parent.taskId,
      summary: { total: 1, succeeded: 1, failed: 0, blocked: 0, needsInput: 0 },
    });
  });

  test("maps failed, blocked, and input-needed results to their matching lifecycle states", () => {
    for (const item of [
      { status: "failed" as const, state: "failed", outcome: "failed" },
      { status: "blocked" as const, state: "rejected", outcome: "blocked" },
      { status: "needs_input" as const, state: "awaiting_approval", outcome: "needs_input" },
    ]) {
      const result = projectMissionChildResults({
        parentTask: parent,
        plan,
        children: [{
          stepId: "catalog", taskId: child.taskId, state: item.state,
          task: child, result: resultFor(item.status),
        }],
      });
      expect(result).toMatchObject({
        accepted: true, executable: false,
        results: [{ outcome: item.outcome }],
      });
    }
  });

  test("projects partial failure and blocks dependent steps without inventing child results", () => {
    const dependentPlan = {
      ...plan,
      orderedSteps: [
        ...plan.orderedSteps,
        {
          stepId: "followup",
          capabilityId: "catalog.public.read",
          dependsOn: ["catalog"],
          assignedAgentId: "catalog-guide",
        },
      ],
    };
    const result = projectMissionChildResults({
      parentTask: parent,
      plan: dependentPlan,
      children: [{
        stepId: "catalog",
        taskId: child.taskId,
        state: "failed",
        task: child,
        result: resultFor("failed"),
      }],
    });
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      terminalParentState: "failed",
      progress: {
        outcome: "failed",
        states: { catalog: "failed", followup: "blocked" },
        blockedStepIds: ["followup"],
      },
      summary: { total: 1, failed: 1, blocked: 0 },
    });
  });

  test("keeps parent nonterminal while a child is awaiting approval", () => {
    const result = projectMissionChildResults({
      parentTask: parent,
      plan,
      children: [{
        stepId: "catalog",
        taskId: child.taskId,
        state: "awaiting_approval",
        task: child,
        result: resultFor("needs_input"),
      }],
    });
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      terminalParentState: null,
      progress: { outcome: "running", activeStepIds: ["catalog"] },
      summary: { needsInput: 1 },
    });
  });

  test("rejects cross-parent, cross-tenant, and cross-principal child envelopes", () => {
    for (const invalidTask of [
      { ...child, parentTaskId: "44444444-4444-4444-8444-444444444444" },
      { ...child, tenantId: "tenant-2" },
      { ...child, principal: { kind: "human", id: "user-2" } },
    ]) {
      expect(projectMissionChildResults({
        parentTask: parent,
        plan,
        children: [{
          stepId: "catalog", taskId: child.taskId, state: "succeeded",
          task: invalidTask, result: completedResult,
        }],
      })).toMatchObject({ accepted: false, executable: false, reason: "child_identity_mismatch" });
    }
  });

  test("validates every plan step even when no child result exists for that step", () => {
    const forgedUnmaterializedStep = {
      ...plan,
      orderedSteps: [
        ...plan.orderedSteps,
        {
          stepId: "unmaterialized",
          capabilityId: "catalog.public.read",
          dependsOn: ["missing-step"],
          assignedAgentId: "catalog-guide",
        },
      ],
    };
    expect(projectMissionChildResults({
      parentTask: parent,
      plan: forgedUnmaterializedStep,
      children: [],
    })).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_children",
      detail: "invalid_plan",
    });

    const cyclicPlan = {
      ...plan,
      orderedSteps: [
        { ...plan.orderedSteps[0]!, dependsOn: ["catalog"] },
      ],
    };
    expect(projectMissionChildResults({
      parentTask: parent,
      plan: cyclicPlan,
      children: [],
    })).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_children",
      detail: "invalid_plan",
    });
  });

  test("rejects accessor-backed plan fields without invoking getters", () => {
    let getterCalls = 0;
    const hostileStep = Object.defineProperty({
      stepId: "catalog",
      capabilityId: "catalog.public.read",
      dependsOn: [],
      assignedAgentId: "catalog-guide",
    }, "assignedAgentId", {
      enumerable: true,
      get() { getterCalls += 1; return "catalog-guide"; },
    });
    const hostilePlan = { ...plan, orderedSteps: [hostileStep] };
    expect(projectMissionChildResults({
      parentTask: parent,
      plan: hostilePlan,
      children: [],
    })).toMatchObject({ accepted: false, executable: false, reason: "invalid_children" });
    expect(getterCalls).toBe(0);
  });

  test("rejects a forged plan agent assignment or child capability before accepting its result", () => {
    const entry = {
      stepId: "catalog", taskId: child.taskId, state: "succeeded",
      task: child, result: completedResult,
    };
    const forgedAgentPlan = {
      ...plan,
      orderedSteps: [{ ...plan.orderedSteps[0]!, assignedAgentId: "buyer-support" }],
    };
    expect(projectMissionChildResults({
      parentTask: parent,
      plan: forgedAgentPlan,
      children: [entry],
    })).toMatchObject({
      accepted: false,
      executable: false,
      reason: "child_identity_mismatch",
      detail: "agent_assignment_mismatch",
    });

    const forgedCapabilityTask = {
      ...child,
      intent: "merchants.public.directory.read",
      capabilityIds: ["merchants.public.directory.read"],
    };
    expect(projectMissionChildResults({
      parentTask: parent,
      plan,
      children: [{ ...entry, task: forgedCapabilityTask }],
    })).toMatchObject({
      accepted: false,
      executable: false,
      reason: "child_identity_mismatch",
      detail: "capability_mismatch",
    });
  });

  test("rejects result task or tenant mismatch and result/state disagreement", () => {
    expect(projectMissionChildResults({
      parentTask: parent,
      plan,
      children: [{
        stepId: "catalog", taskId: child.taskId, state: "succeeded", task: child,
        result: { ...completedResult, taskId: "55555555-5555-4555-8555-555555555555" },
      }],
    })).toMatchObject({ accepted: false, reason: "result_rejected", detail: "task_identity_mismatch" });

    expect(projectMissionChildResults({
      parentTask: parent,
      plan,
      children: [{
        stepId: "catalog", taskId: child.taskId, state: "failed", task: child,
        result: completedResult,
      }],
    })).toMatchObject({ accepted: false, reason: "result_state_mismatch" });
  });

  test("rejects duplicate step/task identities and malformed result collections", () => {
    const entry = {
      stepId: "catalog", taskId: child.taskId, state: "succeeded",
      task: child, result: completedResult,
    };
    expect(projectMissionChildResults({ parentTask: parent, plan, children: [entry, entry] }))
      .toMatchObject({ accepted: false, reason: "duplicate_step" });
    expect(projectMissionChildResults({ parentTask: parent, plan: { ...plan, orderedSteps: [...plan.orderedSteps, { stepId: "other", capabilityId: "catalog.public.read", dependsOn: ["catalog"], assignedAgentId: "catalog-guide" }] }, children: [entry, { ...entry, stepId: "other" }] }))
      .toMatchObject({ accepted: false, reason: "duplicate_task" });
    expect(projectMissionChildResults({ parentTask: parent, plan, children: {} }))
      .toMatchObject({ accepted: false, reason: "invalid_children" });
  });

  test("rejects malformed/accessor-backed result records without executing getters", () => {
    let getterCalls = 0;
    const hostile = Object.defineProperty({ ...completedResult }, "summary", {
      enumerable: true,
      get() { getterCalls += 1; return "forged"; },
    });
    expect(projectMissionChildResults({
      parentTask: parent,
      plan,
      children: [{
        stepId: "catalog", taskId: child.taskId, state: "succeeded",
        task: child, result: hostile,
      }],
    })).toMatchObject({ accepted: false, reason: "result_rejected" });
    expect(getterCalls).toBe(0);
  });
});


test("rejects accessor-backed child collections without invoking getters", () => {
  let calls = 0;
  const hostileChildren = Object.defineProperty([], "0", {
    enumerable: true,
    get() { calls += 1; return { stepId: "catalog" }; },
  });
  expect(projectMissionChildResults({
    parentTask: parent, plan, children: hostileChildren,
  })).toMatchObject({ accepted: false, executable: false });
  expect(calls).toBe(0);
});
