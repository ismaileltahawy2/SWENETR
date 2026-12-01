import { describe, expect, test } from "bun:test";
import { planMissionParentReconciliation } from "../src/lib/ai/mission-reconciliation-gate";

const parentTaskId = "11111111-1111-4111-8111-111111111111";
const parentTask = {
  schemaVersion: 1 as const, taskId: parentTaskId, parentTaskId: null,
  principal: { kind: "human" as const, id: "user-1" }, tenantId: "tenant-1",
  intent: "mission.read", mode: "read" as const,
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId: "tenant-1" }],
  capabilityIds: ["catalog.public.read"], policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T10:00:00.000Z", expiresAt: "2026-11-14T10:10:00.000Z",
};
const projection = {
  accepted: true as const, executable: false as const, parentTaskId,
  progress: {
    accepted: true as const, executable: false as const, outcome: "succeeded" as const,
    states: { a: "succeeded", b: "succeeded" },
    readyForAuthorization: [], activeStepIds: [],
    completedStepIds: ["a", "b"], blockedStepIds: [],
  }, unresolvedStepIds: [],
  terminalParentState: "succeeded" as const,
};
const recovery = {
  accepted: true as const, executable: false as const, parentTaskId,
  timeoutCandidates: [], staleRequiresReconciliation: [],
  requiresInFlightResolution: [], terminal: ["task-a", "task-b"],
  leased: [],
  terminalSteps: [
    { stepId: "a", taskId: "task-a", state: "succeeded" as const },
    { stepId: "b", taskId: "task-b", state: "succeeded" as const },
  ], healthy: [],
};

describe("mission parent reconciliation readiness gate", () => {
  test("allows a CAS proposal only when every child is terminal and recovery is clear", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection, recovery,
    })).toMatchObject({
      accepted: true, executable: false, ready: true,
      decision: {
        accepted: true, executable: false, action: "suggest_transition",
        from: "executing", to: "succeeded", expectedVersion: 7,
      },
    });
  });

  test("blocks parent reconciliation while child timeout proposals remain unapplied", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection,
      recovery: { ...recovery, terminal: ["task-b"], timeoutCandidates: [{
        taskId: "task-a", stepId: "a", state: "dispatched", version: 2,
        to: "timed_out", reasonCode: "mission_child_deadline_expired",
        requiresDeadlineTimeoutFlag: false,
      }] },
    })).toMatchObject({
      accepted: true, executable: false, ready: false,
      reason: "child_recovery_pending", unresolvedTaskIds: ["task-a"],
    });
  });

  test("blocks parent reconciliation for stale or in-flight children", () => {
    for (const changed of [
      { ...recovery, terminal: ["task-b"], staleRequiresReconciliation: ["task-a"] },
      { ...recovery, terminal: ["task-b"], requiresInFlightResolution: ["task-a"] },
      { ...recovery, terminal: ["task-b"], healthy: ["task-a"] },
      { ...recovery, terminal: ["task-b"], leased: [{ taskId: "task-a", leaseExpiresAt: "2026-11-14T12:01:00.000Z" }] },
    ]) {
      expect(planMissionParentReconciliation({
        parentTask, parentState: "executing", expectedVersion: 7,
        projection, recovery: changed,
      })).toMatchObject({ accepted: true, ready: false, reason: "child_recovery_pending" });
    }
  });

  test("rejects parent snapshots whose projection and recovery identify different missions", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection: { ...projection, parentTaskId: "33333333-3333-4333-8333-333333333333" },
      recovery,
    })).toMatchObject({ accepted: true, ready: false, reason: "parent_snapshot_mismatch" });
  });

  test("rejects malformed recovery collections instead of throwing", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection,
      recovery: { ...recovery, terminalSteps: undefined } as never,
    })).toMatchObject({ accepted: true, ready: false, reason: "recovery_not_accepted" });
  });

  test("rejects a terminal child set that does not map one-to-one to projected steps", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection,
      recovery: {
        ...recovery,
        terminalSteps: [
          { stepId: "a", taskId: "task-a", state: "succeeded" },
          { stepId: "other", taskId: "task-b", state: "succeeded" },
        ],
      },
    })).toMatchObject({ accepted: true, ready: false, reason: "child_recovery_pending" });
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection,
      recovery: {
        ...recovery,
        terminalSteps: [
          { stepId: "a", taskId: "task-a", state: "failed" },
          { stepId: "b", taskId: "task-b", state: "succeeded" },
        ],
      },
    })).toMatchObject({ accepted: true, ready: false, reason: "child_recovery_pending" });
  });

  test("rejects progress summary arrays that disagree with terminal step states", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection: { ...projection, progress: {
        ...projection.progress, completedStepIds: ["a"],
      } },
      recovery,
    })).toMatchObject({ accepted: true, ready: false, reason: "projection_not_accepted" });
  });

  test("rejects empty or forged progress summaries", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection: { ...projection, progress: {
        ...projection.progress, states: {},
      } },
      recovery,
    })).toMatchObject({ accepted: true, ready: false, reason: "projection_not_accepted" });
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection: { ...projection, progress: {
        ...projection.progress, outcome: "partial",
      } },
      recovery,
    })).toMatchObject({ accepted: true, ready: false, reason: "projection_not_accepted" });
  });

  test("rejects a terminal parent outcome that disagrees with child progress", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection: { ...projection, terminalParentState: "failed" },
      recovery,
    })).toMatchObject({ accepted: true, ready: false, reason: "projection_not_accepted" });
  });

  test("rejects forged or incomplete terminal progress snapshots", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection: { ...projection, progress: { states: { a: "running", b: "succeeded" } } as never },
      recovery,
    })).toMatchObject({ accepted: true, ready: false, reason: "projection_not_accepted" });
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection: { ...projection, unresolvedStepIds: ["a"] },
      recovery,
    })).toMatchObject({ accepted: true, ready: false, reason: "projection_not_accepted" });
  });

  test("does not turn rejected child assessments into reconciliation decisions", () => {
    expect(planMissionParentReconciliation({
      parentTask, parentState: "executing", expectedVersion: 7,
      projection, recovery: { accepted: false, executable: false, reason: "invalid_children" },
    })).toMatchObject({ accepted: true, executable: false, ready: false, reason: "recovery_not_accepted" });
  });
});


test("rejects accessor-backed reconciliation gate inputs without invoking getters", () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "projection", {
    enumerable: true, get() { calls += 1; return projection; },
  });
  expect(planMissionParentReconciliation(hostile as never)).toMatchObject({
    accepted: false, executable: false, reason: "invalid_input",
  });
  expect(calls).toBe(0);
});
