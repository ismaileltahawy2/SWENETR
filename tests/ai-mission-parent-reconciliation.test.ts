import { describe, expect, test } from "bun:test";
import { decideMissionParentReconciliation } from "../src/lib/ai/mission-parent-reconciliation";

const parentTask = {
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
const projection = (terminalParentState: "succeeded" | "failed" | "cancelled" | null = null) => ({
  accepted: true as const,
  executable: false as const,
  parentTaskId: parentTask.taskId,
  terminalParentState,
  unresolvedStepIds: terminalParentState ? [] : ["catalog"],
  progress: {} as never,
});

describe("pure mission parent reconciliation decision", () => {
  test("proposes a terminal compare-and-swap transition without execution authority", () => {
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 4,
      projection: projection("succeeded"),
    })).toEqual({
      accepted: true, executable: false, action: "suggest_transition",
      parentTaskId: parentTask.taskId, from: "executing", to: "succeeded",
      expectedVersion: 4, reason: "terminal_projection",
    });
  });

  test("returns no-change for a nonterminal mission projection", () => {
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "dispatched", expectedVersion: 2, projection: projection(),
    })).toMatchObject({
      accepted: true, executable: false, action: "no_change",
      from: "dispatched", to: null, expectedVersion: 2, reason: "mission_nonterminal",
    });
  });

  test("allows only transitions supported by the task state machine", () => {
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "queued", expectedVersion: 0, projection: projection("succeeded"),
    })).toMatchObject({ accepted: false, reason: "transition_not_allowed" });
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "queued", expectedVersion: 0, projection: projection("cancelled"),
    })).toMatchObject({ accepted: true, action: "suggest_transition", to: "cancelled" });
  });

  test("rejects mismatched parent, nested parent, and non-read task", () => {
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 1,
      projection: { ...projection("failed"), parentTaskId: "33333333-3333-4333-8333-333333333333" },
    })).toMatchObject({ accepted: false, reason: "parent_mismatch" });
    expect(decideMissionParentReconciliation({
      parentTask: { ...parentTask, parentTaskId: "33333333-3333-4333-8333-333333333333" },
      parentState: "executing", expectedVersion: 1, projection: projection("failed"),
    })).toMatchObject({ accepted: false, reason: "parent_not_root" });
    expect(decideMissionParentReconciliation({
      parentTask: { ...parentTask, mode: "prepare" },
      parentState: "executing", expectedVersion: 1, projection: projection("failed"),
    })).toMatchObject({ accepted: false, reason: "parent_not_read_only" });
  });

  test("makes matching terminal replays idempotent and rejects conflicting terminal projections", () => {
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "succeeded", expectedVersion: 5, projection: projection("succeeded"),
    })).toMatchObject({ accepted: true, executable: false, action: "no_change", to: null, reason: "already_in_target_state" });
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "succeeded", expectedVersion: 5, projection: projection("failed"),
    })).toMatchObject({ accepted: false, reason: "parent_already_terminal" });
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: -1, projection: projection("failed"),
    })).toMatchObject({ accepted: false, reason: "invalid_version" });
    expect(decideMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 1, projection: { accepted: false } as never,
    })).toMatchObject({ accepted: false, reason: "invalid_projection" });
  });
});


test("rejects accessor-backed parent reconciliation proposals without invoking getters", () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "parentTask", {
    enumerable: true, get() { calls += 1; return parentTask; },
  });
  expect(decideMissionParentReconciliation(hostile as never)).toMatchObject({
    accepted: false, executable: false,
  });
  expect(calls).toBe(0);
});
