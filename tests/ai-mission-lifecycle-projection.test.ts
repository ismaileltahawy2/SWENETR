import { describe, expect, test } from "bun:test";
import { projectMissionLifecycle } from "../src/lib/ai/mission-lifecycle-projection";

const parentTaskId = "7c6b7a7e-8f11-4e31-9c2f-5a9c83e2c101";
const plan = {
  accepted: true as const,
  executable: false as const,
  goal: "bounded mission",
  orderedSteps: [
    { stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: [], assignedAgentId: "catalog-guide" },
    { stepId: "stats", capabilityId: "platform.public.stats.read", dependsOn: [], assignedAgentId: "platform-intelligence" },
    { stepId: "summary", capabilityId: "catalog.public.read", dependsOn: ["catalog", "stats"], assignedAgentId: "catalog-guide" },
  ],
};
const child = (stepId: string, taskId: string, state: string, parent = parentTaskId) => ({
  stepId, taskId, parentTaskId: parent, state,
});

describe("read-only mission lifecycle projection", () => {
  test("maps persisted child states and reports unresolved steps without dispatch authority", () => {
    const result = projectMissionLifecycle({
      parentTaskId, plan,
      children: [
        child("catalog", "child-catalog", "succeeded"),
        child("stats", "child-stats", "executing"),
      ],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false, terminalParentState: null,
      unresolvedStepIds: ["stats", "summary"],
      progress: { outcome: "running", states: { catalog: "succeeded", stats: "running", summary: "pending" } },
    });
  });

  test("marks parent succeeded only when every planned step succeeded", () => {
    const result = projectMissionLifecycle({
      parentTaskId, plan,
      children: [
        child("catalog", "child-catalog", "succeeded"),
        child("stats", "child-stats", "succeeded"),
        child("summary", "child-summary", "succeeded"),
      ],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false, terminalParentState: "succeeded", unresolvedStepIds: [],
    });
  });

  test("preserves partial success and maps rejected, failed, and timed-out children to failure", () => {
    const result = projectMissionLifecycle({
      parentTaskId, plan,
      children: [
        child("catalog", "child-catalog", "succeeded"),
        child("stats", "child-stats", "timed_out"),
      ],
    });
    expect(result).toMatchObject({
      accepted: true, terminalParentState: "failed",
      progress: { outcome: "partial", blockedStepIds: ["summary"] },
    });
  });

  test("maps cancellation only when no successful work remains", () => {
    const result = projectMissionLifecycle({
      parentTaskId, plan,
      children: [child("catalog", "child-catalog", "cancelled"), child("stats", "child-stats", "cancelled")],
    });
    expect(result).toMatchObject({ accepted: true, terminalParentState: "cancelled" });
  });

  test("fails closed on cross-parent, duplicate, unknown, and malformed child records", () => {
    expect(projectMissionLifecycle({ parentTaskId, plan, children: [child("catalog", "x", "succeeded", "other")] }))
      .toMatchObject({ accepted: false, reason: "parent_link_mismatch" });
    expect(projectMissionLifecycle({ parentTaskId, plan, children: [child("catalog", "x", "succeeded"), child("catalog", "y", "succeeded")] }))
      .toMatchObject({ accepted: false, reason: "duplicate_step" });
    expect(projectMissionLifecycle({ parentTaskId, plan, children: [child("catalog", "x", "succeeded"), child("stats", "x", "succeeded")] }))
      .toMatchObject({ accepted: false, reason: "duplicate_task" });
    expect(projectMissionLifecycle({ parentTaskId, plan, children: [child("unknown", "x", "succeeded")] }))
      .toMatchObject({ accepted: false, reason: "unknown_step" });
    expect(projectMissionLifecycle({ parentTaskId, plan, children: [{ stepId: "catalog" }] }))
      .toMatchObject({ accepted: false, reason: "invalid_children" });
  });

  test("rejects a child marked running or succeeded before its prerequisites", () => {
    expect(projectMissionLifecycle({
      parentTaskId, plan,
      children: [
        child("catalog", "child-catalog", "queued"),
        child("stats", "child-stats", "succeeded"),
        child("summary", "child-summary", "executing"),
      ],
    })).toMatchObject({ accepted: false, reason: "invalid_progress" });
  });

  test("rejects invalid parent IDs and non-array child collections", () => {
    expect(projectMissionLifecycle({ parentTaskId: "not-a-uuid", plan, children: [] }))
      .toMatchObject({ accepted: false, reason: "invalid_parent_id" });
    expect(projectMissionLifecycle({ parentTaskId, plan, children: {} }))
      .toMatchObject({ accepted: false, reason: "invalid_children" });
  });
});


test("rejects accessor-backed lifecycle input without invoking getters", () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "parentTaskId", {
    enumerable: true, get() { calls += 1; return parentTaskId; },
  });
  expect(projectMissionLifecycle(hostile as never)).toMatchObject({ accepted: false });
  expect(calls).toBe(0);
});
