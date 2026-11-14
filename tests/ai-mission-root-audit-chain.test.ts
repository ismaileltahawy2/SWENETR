import { describe, expect, test } from "bun:test";
import { validateMissionRootAuditChain } from "../src/lib/ai/mission-root-audit-chain";

const task = {
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human", id: "user-1" },
  tenantId: "tenant-1",
  intent: "mission.read",
  mode: "read",
  resourceScope: [{
    type: "public_catalog_product",
    id: "catalog-root",
    tenantId: "tenant-1",
  }],
  capabilityIds: ["catalog.public.read"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T10:00:00.000Z",
  expiresAt: "2026-11-14T10:10:00.000Z",
};
const now = "2026-11-14T10:01:00.000Z";

function fixture(overrides: Record<string, unknown> = {}) {
  const row = {
    task_id: task.taskId,
    tenant_id: task.tenantId,
    principal_kind: "human",
    principal_id: "user-1",
    mode: "read",
    envelope_json: JSON.stringify(task),
    state: "queued",
    version: 0,
    created_at: task.createdAt,
    updated_at: task.createdAt,
    ...overrides,
  };
  const events = [{
    id: `ai-task-event:${task.taskId}:0`,
    task_id: task.taskId,
    version: 0,
    from_state: null,
    to_state: "queued",
    actor_kind: "human",
    actor_id: "user-1",
    reason_code: "task_created",
    occurred_at: task.createdAt,
  }];
  return { row, events };
}

describe("mission root audit-chain validation", () => {
  test("accepts a complete root creation audit chain", () => {
    const { row, events } = fixture();
    expect(validateMissionRootAuditChain({ row, events, now })).toEqual({
      accepted: true,
      executable: false,
      state: "queued",
      version: 0,
    });
  });

  test("rejects a persisted mode that disagrees with the immutable read envelope", () => {
    const { row, events } = fixture({ mode: "execute" });
    expect(validateMissionRootAuditChain({ row, events, now })).toMatchObject({
      accepted: false,
      executable: false,
      reason: "task_identity_mismatch",
    });
  });

  test("rejects missing root events even when the task row claims version zero", () => {
    const { row } = fixture();
    expect(validateMissionRootAuditChain({ row, events: [], now })).toMatchObject({
      accepted: false,
      executable: false,
      reason: "invalid_event_count",
    });
  });

  test("rejects a final row timestamp that differs from its last audit event", () => {
    const { row, events } = fixture({ updated_at: "2026-11-14T10:00:30.000Z" });
    expect(validateMissionRootAuditChain({ row, events, now })).toMatchObject({
      accepted: false,
      executable: false,
      reason: "event_timestamp_mismatch",
    });
  });

  test("rejects a non-contiguous event version", () => {
    const { row, events } = fixture();
    events[0].version = 1;
    expect(validateMissionRootAuditChain({ row, events, now })).toMatchObject({
      accepted: false, executable: false, reason: "event_version_gap",
    });
  });

  test("rejects an initial event attributed to a different actor", () => {
    const { row, events } = fixture();
    events[0].actor_id = "different-user";
    expect(validateMissionRootAuditChain({ row, events, now })).toMatchObject({
      accepted: false, executable: false, reason: "event_transition_mismatch",
    });
  });

  test("rejects a future-dated root event", () => {
    const { row, events } = fixture();
    events[0].occurred_at = "2026-11-14T10:02:00.000Z";
    row.created_at = events[0].occurred_at;
    row.updated_at = events[0].occurred_at;
    const changedTask = { ...task, createdAt: events[0].occurred_at };
    row.envelope_json = JSON.stringify(changedTask);
    expect(validateMissionRootAuditChain({ row, events, now })).toMatchObject({
      accepted: false, executable: false, reason: "invalid_task_row",
    });
  });

  test("rejects an illegal transition in a multi-event root history", () => {
    const { row, events } = fixture();
    events.push({
      id: `ai-task-event:${task.taskId}:1`,
      task_id: task.taskId,
      version: 1,
      from_state: "queued",
      to_state: "succeeded",
      actor_kind: "system",
      actor_id: "swenetr-system",
      reason_code: "unexpected_direct_completion",
      occurred_at: "2026-11-14T10:00:30.000Z",
    });
    row.version = 1;
    row.state = "succeeded";
    row.updated_at = events[1].occurred_at;
    expect(validateMissionRootAuditChain({ row, events, now })).toMatchObject({
      accepted: false, executable: false, reason: "event_transition_mismatch",
    });
  });
});


test("accepts a root creation event recorded after the immutable envelope creation time", () => {
  const insertedAt = "2026-11-14T10:00:30.000Z";
  const { row, events } = fixture({
    updated_at: insertedAt,
  });
  events[0]!.occurred_at = insertedAt;
  expect(validateMissionRootAuditChain({ row, events, now })).toMatchObject({
    accepted: true, executable: false, state: "queued", version: 0,
  });
});


test("rejects accessor-backed root audit records without invoking getters", () => {
  let calls = 0;
  const hostileRow = Object.defineProperty({}, "task_id", {
    enumerable: true, get() { calls += 1; return task.taskId; },
  });
  expect(validateMissionRootAuditChain({ row: hostileRow, events: [], now }))
    .toMatchObject({ accepted: false, executable: false, reason: "invalid_input" });
  expect(calls).toBe(0);
});
