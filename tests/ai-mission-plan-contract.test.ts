import { describe, expect, test } from "bun:test";
import { validateAiMissionPlanProposal } from "../src/lib/ai/mission-plan-contract";

const validCustomerPlan = {
  goal: "Read the public catalog and platform overview",
  steps: [
    { stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: ["stats"] },
    { stepId: "stats", capabilityId: "platform.public.stats.read", dependsOn: [] },
  ],
};

describe("bounded read-only AI mission plan contract", () => {
  test("validates a plan and produces stable dependency order with server-owned agent assignments", () => {
    expect(validateAiMissionPlanProposal(validCustomerPlan, "customer")).toEqual({
      accepted: true,
      executable: false,
      goal: validCustomerPlan.goal,
      orderedSteps: [
        {
          stepId: "stats",
          capabilityId: "platform.public.stats.read",
          dependsOn: [],
          assignedAgentId: "platform-intelligence",
        },
        {
          stepId: "catalog",
          capabilityId: "catalog.public.read",
          dependsOn: ["stats"],
          assignedAgentId: "catalog-guide",
        },
      ],
    });
  });

  test("rejects duplicate step IDs, duplicate dependencies, and self-dependencies", () => {
    expect(validateAiMissionPlanProposal({
      goal: "duplicate",
      steps: [
        { stepId: "same", capabilityId: "catalog.public.read", dependsOn: [] },
        { stepId: "same", capabilityId: "platform.public.stats.read", dependsOn: [] },
      ],
    }, "customer")).toMatchObject({ accepted: false, reason: "duplicate_step_id" });

    expect(validateAiMissionPlanProposal({
      goal: "duplicate dependency",
      steps: [{ stepId: "one", capabilityId: "catalog.public.read", dependsOn: ["two", "two"] }],
    }, "customer")).toMatchObject({ accepted: false, reason: "duplicate_dependency" });

    expect(validateAiMissionPlanProposal({
      goal: "self dependency",
      steps: [{ stepId: "one", capabilityId: "catalog.public.read", dependsOn: ["one"] }],
    }, "customer")).toMatchObject({ accepted: false, reason: "self_dependency" });
  });

  test("rejects missing dependencies and dependency cycles", () => {
    expect(validateAiMissionPlanProposal({
      goal: "missing dependency",
      steps: [{ stepId: "one", capabilityId: "catalog.public.read", dependsOn: ["missing"] }],
    }, "customer")).toMatchObject({ accepted: false, reason: "unknown_dependency" });

    expect(validateAiMissionPlanProposal({
      goal: "cycle",
      steps: [
        { stepId: "one", capabilityId: "catalog.public.read", dependsOn: ["two"] },
        { stepId: "two", capabilityId: "platform.public.stats.read", dependsOn: ["one"] },
      ],
    }, "customer")).toMatchObject({ accepted: false, reason: "dependency_cycle" });
  });

  test("rejects unknown, non-read, and role-denied capabilities", () => {
    expect(validateAiMissionPlanProposal({
      goal: "unknown",
      steps: [{ stepId: "one", capabilityId: "not.registered", dependsOn: [] }],
    }, "customer")).toMatchObject({ accepted: false, reason: "unknown_capability" });

    expect(validateAiMissionPlanProposal({
      goal: "prepare",
      steps: [{ stepId: "one", capabilityId: "supplier.workspace.prepare", dependsOn: [] }],
    }, "supplier")).toMatchObject({ accepted: false, reason: "capability_not_read_only" });

    expect(validateAiMissionPlanProposal({
      goal: "merchant inventory",
      steps: [{ stepId: "one", capabilityId: "inventory.merchant.read-own", dependsOn: [] }],
    }, "customer")).toMatchObject({ accepted: false, reason: "capability_role_denied" });
  });

  test("requires an explicit order ID only for timeline steps", () => {
    expect(validateAiMissionPlanProposal({
      goal: "track order",
      steps: [{ stepId: "timeline", capabilityId: "orders.customer.timeline.read-own", dependsOn: [] }],
    }, "customer")).toMatchObject({ accepted: false, reason: "resource_required" });

    expect(validateAiMissionPlanProposal({
      goal: "catalog",
      steps: [{ stepId: "catalog", capabilityId: "catalog.public.read", resourceId: "order-1", dependsOn: [] }],
    }, "customer")).toMatchObject({ accepted: false, reason: "resource_not_allowed" });

    expect(validateAiMissionPlanProposal({
      goal: "track order",
      steps: [{ stepId: "timeline", capabilityId: "orders.customer.timeline.read-own", resourceId: "order-123", dependsOn: [] }],
    }, "customer")).toMatchObject({ accepted: true, executable: false });
  });

  test("rejects oversized and client-injected planner fields", () => {
    const oversized = {
      goal: "too many",
      steps: Array.from({ length: 9 }, (_, index) => ({
        stepId: `step-${index}`,
        capabilityId: "catalog.public.read",
        dependsOn: [],
      })),
    };
    expect(validateAiMissionPlanProposal(oversized, "customer")).toMatchObject({
      accepted: false,
      reason: "invalid_proposal",
    });

    expect(validateAiMissionPlanProposal({
      goal: "injected agent",
      steps: [{
        stepId: "one",
        capabilityId: "catalog.public.read",
        dependsOn: [],
        agentId: "finance-agent",
      }],
    }, "customer")).toMatchObject({ accepted: false, reason: "invalid_proposal" });
  });

  test("does not claim authorization or execution after plan validation", () => {
    const result = validateAiMissionPlanProposal(validCustomerPlan, "customer");
    expect(result).toMatchObject({ accepted: true, executable: false });
    if (result.accepted) {
      expect(result.orderedSteps.every((step) => typeof step.assignedAgentId === "string")).toBe(true);
    }
  });
});


test("rejects accessor-backed mission proposals without invoking getters", () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "goal", {
    enumerable: true,
    get() { calls += 1; return validCustomerPlan.goal; },
  });
  expect(validateAiMissionPlanProposal(hostile, "customer"))
    .toEqual({ accepted: false, executable: false, reason: "invalid_proposal" });
  expect(calls).toBe(0);
});
