import { describe, expect, test } from "bun:test";
import { assessMissionChildRecovery } from "../src/lib/ai/mission-child-recovery";

const parentTaskId = "11111111-1111-4111-8111-111111111111";
const now = "2026-11-14T12:00:00.000Z";
const child = (
  stepId: string,
  taskId: string,
  state: string,
  overrides: Record<string, unknown> = {},
) => ({
  stepId, taskId, parentTaskId, state, version: 3,
  updatedAt: "2026-11-14T11:59:00.000Z",
  expiresAt: "2026-11-14T13:00:00.000Z",
  ...overrides,
});

describe("read-only mission child recovery assessment", () => {
  test("proposes versioned timeout only for expired states supported by the state machine", () => {
    const result = assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: 60_000,
      children: [
        child("queued", "task-queued", "queued", { expiresAt: "2026-11-14T11:59:00.000Z" }),
        child("checked", "task-checked", "policy_checked", { expiresAt: "2026-11-14T11:59:00.000Z" }),
        child("sent", "task-sent", "dispatched", { expiresAt: "2026-11-14T11:59:00.000Z" }),
        child("approval", "task-approval", "awaiting_approval", { expiresAt: "2026-11-14T11:59:00.000Z" }),
      ],
    });
    expect(result).toMatchObject({
      accepted: true,
      executable: false,
      timeoutCandidates: [
        { taskId: "task-queued", state: "queued", version: 3, to: "timed_out", requiresDeadlineTimeoutFlag: true },
        { taskId: "task-checked", state: "policy_checked", version: 3, to: "timed_out", requiresDeadlineTimeoutFlag: true },
        { taskId: "task-sent", state: "dispatched", to: "timed_out", requiresDeadlineTimeoutFlag: false },
        { taskId: "task-approval", state: "awaiting_approval", to: "timed_out", requiresDeadlineTimeoutFlag: false },
      ],
    });
  });

  test("an active durable lease suppresses stale and deadline recovery proposals", () => {
    const result = assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: 1_000,
      children: [
        child("leased-expired", "task-leased-expired", "queued", {
          updatedAt: "2026-11-14T10:00:00.000Z",
          expiresAt: "2026-11-14T12:30:00.000Z",
          leaseExpiresAt: "2026-11-14T12:01:00.000Z",
        }),
        child("leased-stale", "task-leased-stale", "queued", {
          updatedAt: "2026-11-14T10:00:00.000Z",
          leaseExpiresAt: "2026-11-14T12:01:00.000Z",
        }),
      ],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false, timeoutCandidates: [],
      staleRequiresReconciliation: [], healthy: [],
      leased: [
        { taskId: "task-leased-expired", leaseExpiresAt: "2026-11-14T12:01:00.000Z" },
        { taskId: "task-leased-stale", leaseExpiresAt: "2026-11-14T12:01:00.000Z" },
      ],
    });
  });

  test("expired leases no longer suppress deadline timeout proposals", () => {
    const result = assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: 1_000,
      children: [child("expired-lease", "task-expired-lease", "queued", {
        expiresAt: "2026-11-14T11:00:00.000Z",
        leaseExpiresAt: "2026-11-14T11:59:00.000Z",
      })],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false,
      timeoutCandidates: [{ taskId: "task-expired-lease", to: "timed_out" }],
      leased: [],
    });
  });

  test("routes expired executing work to explicit in-flight resolution, never timeout", () => {
    const result = assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: 10_000,
      children: [child("work", "task-work", "executing", {
        updatedAt: "2026-11-14T11:00:00.000Z",
        expiresAt: "2026-11-14T11:59:00.000Z",
      })],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false, timeoutCandidates: [],
      requiresInFlightResolution: ["task-work"],
    });
  });

  test("separates stale non-expired, healthy and terminal children", () => {
    const result = assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: 30_000,
      children: [
        child("stale", "task-stale", "dispatched", { updatedAt: "2026-11-14T11:00:00.000Z" }),
        child("healthy", "task-healthy", "policy_checked", { updatedAt: "2026-11-14T11:59:45.000Z" }),
        child("done", "task-done", "succeeded", { updatedAt: "2026-11-14T10:00:00.000Z" }),
      ],
    });
    expect(result).toMatchObject({
      accepted: true, executable: false,
      staleRequiresReconciliation: ["task-stale"],
      healthy: ["task-healthy"],
      terminal: ["task-done"],
    });
  });

  test("rejects malformed, cross-parent, duplicate and future-dated snapshots", () => {
    const assess = (children: unknown[]) => assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: 60_000, children,
    });
    expect(assess([{ ...child("a", "task-a", "queued"), parentTaskId: "other" }]))
      .toMatchObject({ accepted: false, reason: "parent_link_mismatch" });
    expect(assess([child("a", "task-a", "queued"), child("a", "task-b", "queued")]))
      .toMatchObject({ accepted: false, reason: "duplicate_step" });
    expect(assess([child("a", "task-a", "queued"), child("b", "task-a", "queued")]))
      .toMatchObject({ accepted: false, reason: "duplicate_task" });
    expect(assess([child("a", "task-a", "queued", { updatedAt: "2026-11-14T12:01:00.000Z" })]))
      .toMatchObject({ accepted: false, reason: "invalid_timestamp" });
    expect(assess([child("a", "task-a", "queued", { expiresAt: "not-a-date" })]))
      .toMatchObject({ accepted: false, reason: "invalid_timestamp" });
  });

  test("rejects invalid thresholds and versions", () => {
    expect(assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: -1, children: [],
    })).toMatchObject({ accepted: false, reason: "invalid_stale_threshold" });
    expect(assessMissionChildRecovery({
      parentTaskId, now, staleAfterMs: 0,
      children: [child("a", "task-a", "queued", { version: -1 })],
    })).toMatchObject({ accepted: false, reason: "invalid_version" });
  });
});


test("rejects accessor-backed recovery snapshots without invoking getters", () => {
  let calls = 0;
  const hostileChild = Object.defineProperty({}, "stepId", {
    enumerable: true, get() { calls += 1; return "step"; },
  });
  expect(assessMissionChildRecovery({
    parentTaskId, now, staleAfterMs: 1000, children: [hostileChild],
  })).toMatchObject({ accepted: false, executable: false });
  expect(calls).toBe(0);
});

test("rejects an active lease attached to a child outside the queued state", () => {
  expect(assessMissionChildRecovery({
    parentTaskId, now, staleAfterMs: 1_000,
    children: [child("invalid-lease", "task-invalid-lease", "policy_checked", {
      leaseExpiresAt: "2026-11-14T12:01:00.000Z",
    })],
  })).toMatchObject({ accepted: false, executable: false, reason: "invalid_child" });
});

test("rejects a live claim whose lease extends beyond the child task deadline", () => {
  expect(assessMissionChildRecovery({
    parentTaskId, now, staleAfterMs: 1_000,
    children: [child("overdue-lease", "task-overdue-lease", "queued", {
      expiresAt: "2026-11-14T11:59:00.000Z",
      leaseExpiresAt: "2026-11-14T12:01:00.000Z",
    })],
  })).toMatchObject({
    accepted: false, executable: false, reason: "invalid_child",
  });
});
