import { describe, expect, test } from "bun:test";
import { planMissionChildCancellation } from "../src/lib/ai/mission-cancellation-plan";

const parentTaskId = "11111111-1111-4111-8111-111111111111";
const child = (stepId: string, taskId: string, state: string, version = 2) => ({
  stepId, taskId, parentTaskId, state, version,
});

describe("read-only mission child cancellation planner", () => {
  test("separates cancellable queued work from terminal and executing work", () => {
    const result = planMissionChildCancellation({
      parentTaskId,
      children: [
        child("catalog", "child-1", "queued", 0),
        child("stats", "child-2", "policy_checked", 1),
        child("orders", "child-3", "succeeded", 3),
        child("inventory", "child-4", "executing", 4),
      ],
    });
    expect(result).toEqual({
      accepted: true,
      executable: false,
      cancellable: [
        { stepId: "catalog", taskId: "child-1", state: "queued", version: 0, to: "cancelled", reasonCode: "mission_cancel_requested" },
        { stepId: "stats", taskId: "child-2", state: "policy_checked", version: 1, to: "cancelled", reasonCode: "mission_cancel_requested" },
      ],
      alreadyTerminal: ["child-3"],
      requiresInFlightResolution: ["child-4"],
    });
  });

  test("never proposes cancellation for executing work", () => {
    const result = planMissionChildCancellation({
      parentTaskId, children: [child("work", "child-1", "executing")],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false, cancellable: [],
      requiresInFlightResolution: ["child-1"],
    });
  });

  test("rejects cross-parent, duplicate, malformed and versionless snapshots", () => {
    expect(planMissionChildCancellation({
      parentTaskId, children: [{ ...child("a", "child-1", "queued"), parentTaskId: "other" }],
    })).toMatchObject({ accepted: false, reason: "invalid_child" });
    expect(planMissionChildCancellation({
      parentTaskId, children: [child("a", "child-1", "queued"), child("a", "child-2", "queued")],
    })).toMatchObject({ accepted: false, reason: "duplicate_step" });
    expect(planMissionChildCancellation({
      parentTaskId, children: [child("a", "child-1", "queued"), child("b", "child-1", "queued")],
    })).toMatchObject({ accepted: false, reason: "duplicate_task" });
    expect(planMissionChildCancellation({
      parentTaskId, children: [child("a", "child-1", "unknown")],
    })).toMatchObject({ accepted: false, reason: "invalid_state" });
    expect(planMissionChildCancellation({
      parentTaskId, children: [child("a", "child-1", "queued", -1)],
    })).toMatchObject({ accepted: false, reason: "invalid_version" });
  });
});


test("rejects accessor-backed cancellation snapshots without invoking getters", () => {
  let calls = 0;
  const hostileChild = Object.defineProperty({}, "taskId", {
    enumerable: true, get() { calls += 1; return "child-1"; },
  });
  expect(planMissionChildCancellation({
    parentTaskId, children: [hostileChild],
  })).toMatchObject({ accepted: false, executable: false });
  expect(calls).toBe(0);
});
