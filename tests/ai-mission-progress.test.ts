import { describe, expect, test } from "bun:test";
import { deriveAiMissionProgress } from "../src/lib/ai/mission-progress";

const plan = {
  accepted: true as const,
  executable: false as const,
  goal: "bounded test mission",
  orderedSteps: [
    { stepId: "a", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
    { stepId: "b", capabilityId: "platform.public.stats.read", dependsOn: [], assignedAgentId: "platform-intelligence" },
    { stepId: "c", capabilityId: "catalog.public.read", dependsOn: ["a"], assignedAgentId: "catalog-guide" },
    { stepId: "d", capabilityId: "catalog.public.read", dependsOn: ["c", "b"], assignedAgentId: "catalog-guide" },
  ],
};

describe("bounded AI mission progress scheduler", () => {
  test("offers only dependency-ready steps and caps concurrent authorization candidates", () => {
    const result = deriveAiMissionProgress(plan, { a: "pending", b: "pending", c: "pending", d: "pending" }, 1);
    expect(result).toMatchObject({ accepted: true, executable: false, outcome: "ready", readyForAuthorization: ["a"] });
  });

  test("does not offer dependent steps until every prerequisite succeeds", () => {
    const result = deriveAiMissionProgress(plan, { a: "succeeded", b: "running", c: "pending", d: "pending" }, 2);
    expect(result).toMatchObject({ accepted: true, readyForAuthorization: ["c"], activeStepIds: ["b"] });
  });

  test("propagates failure to downstream steps and retains independent successes", () => {
    const result = deriveAiMissionProgress(plan, { a: "failed", b: "succeeded", c: "pending", d: "pending" });
    expect(result).toMatchObject({
      accepted: true, outcome: "partial", blockedStepIds: ["c", "d"], completedStepIds: ["b"],
    });
  });

  test("reports all-success and all-cancelled terminal outcomes", () => {
    expect(deriveAiMissionProgress(plan, { a: "succeeded", b: "succeeded", c: "succeeded", d: "succeeded" }))
      .toMatchObject({ accepted: true, outcome: "succeeded" });
    expect(deriveAiMissionProgress(plan, { a: "cancelled", b: "cancelled", c: "blocked", d: "blocked" }))
      .toMatchObject({ accepted: true, outcome: "cancelled" });
  });

  test("rejects forged mission graphs that bypass the plan validator", () => {
    const cyclic = {
      ...plan,
      orderedSteps: [
        { ...plan.orderedSteps[0]!, dependsOn: ["c"] },
        ...plan.orderedSteps.slice(1),
      ],
    };
    expect(deriveAiMissionProgress(cyclic, { a: "pending", b: "pending", c: "pending", d: "pending" }))
      .toMatchObject({ accepted: false, reason: "invalid_plan" });
    const duplicate = {
      ...plan,
      orderedSteps: [...plan.orderedSteps, { ...plan.orderedSteps[0]! }],
    };
    expect(deriveAiMissionProgress(duplicate, {}))
      .toMatchObject({ accepted: false, reason: "invalid_plan" });
  });

  test("rejects running or succeeded steps whose prerequisites have not succeeded", () => {
    expect(deriveAiMissionProgress(plan, {
      a: "pending", b: "pending", c: "running", d: "pending",
    })).toMatchObject({ accepted: false, reason: "invalid_snapshot" });
    expect(deriveAiMissionProgress(plan, {
      a: "failed", b: "succeeded", c: "succeeded", d: "pending",
    })).toMatchObject({ accepted: false, reason: "invalid_snapshot" });
  });

  test("rejects malformed snapshots, excess active steps, and invalid concurrency", () => {
    expect(deriveAiMissionProgress(plan, { a: "pending" })).toMatchObject({ accepted: false, reason: "invalid_snapshot" });
    expect(deriveAiMissionProgress(plan, { a: "pending", b: "pending", c: "pending", d: "pending", extra: "pending" }))
      .toMatchObject({ accepted: false, reason: "invalid_snapshot" });
    expect(deriveAiMissionProgress(plan, { a: "running", b: "running", c: "running", d: "pending" }, 2))
      .toMatchObject({ accepted: false, reason: "invalid_snapshot" });
    expect(deriveAiMissionProgress(plan, { a: "pending", b: "pending", c: "pending", d: "pending" }, 4))
      .toMatchObject({ accepted: false, reason: "invalid_concurrency" });
  });

  test("never converts planning readiness into dispatch authority", () => {
    const result = deriveAiMissionProgress(plan, { a: "pending", b: "pending", c: "pending", d: "pending" });
    expect(result).toMatchObject({ accepted: true, executable: false });
  });
});


test("rejects accessor-backed plan and progress snapshots without invoking getters", () => {
  let calls = 0;
  const hostilePlan = Object.defineProperty({}, "accepted", {
    enumerable: true, get() { calls += 1; return true; },
  });
  const hostileSnapshot = Object.defineProperty({}, "a", {
    enumerable: true, get() { calls += 1; return "pending"; },
  });
  expect(deriveAiMissionProgress(hostilePlan as never, {})).toMatchObject({ accepted: false, reason: "invalid_plan" });
  expect(deriveAiMissionProgress(plan, hostileSnapshot)).toMatchObject({ accepted: false, reason: "invalid_snapshot" });
  expect(calls).toBe(0);
});
