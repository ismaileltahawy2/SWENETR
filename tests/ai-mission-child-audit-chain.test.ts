import { describe, expect, test } from "bun:test";
import { validateMissionChildAuditChain } from "../src/lib/ai/mission-child-audit-chain";

const parentId = "11111111-1111-4111-8111-111111111111";
const childId = "33333333-3333-4333-8333-333333333333";
const tenantId = "tenant-1";
const principalId = "user-1";
const createdAt = "2026-11-14T10:00:30.000Z";
const linkedAt = createdAt;
const transitionedAt = "2026-11-14T11:00:00.000Z";
const now = "2026-11-14T12:00:00.000Z";

const link = {
  parent_task_id: parentId, step_id: "catalog", child_task_id: childId,
  tenant_id: tenantId, principal_id: principalId, assigned_agent_id: "catalog-guide",
  created_at: linkedAt,
};
const envelope = {
  schemaVersion: 1, taskId: childId, parentTaskId: parentId,
  principal: { kind: "human", id: principalId }, tenantId,
  intent: "catalog.public.read", mode: "read",
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId }],
  capabilityIds: ["catalog.public.read"], policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt, expiresAt: "2026-11-14T13:00:00.000Z",
};
const row = {
  task_id: childId, tenant_id: tenantId, principal_kind: "human",
  principal_id: principalId, mode: "read", envelope_json: JSON.stringify(envelope),
  state: "policy_checked", version: 1, created_at: createdAt, updated_at: transitionedAt,
};
const events = [
  {
    id: `ai-task-event:${childId}:0`, task_id: childId, version: 0,
    from_state: null, to_state: "queued", actor_kind: "human", actor_id: principalId,
    reason_code: "mission_child_created", occurred_at: createdAt,
  },
  {
    id: `ai-task-event:${childId}:1`, task_id: childId, version: 1,
    from_state: "queued", to_state: "policy_checked", actor_kind: "system", actor_id: "policy",
    reason_code: "task_policy_authorized", occurred_at: transitionedAt,
  },
];

describe("mission child append-only audit chain validation", () => {
  test("accepts a complete identity-bound, contiguous event chain", () => {
    expect(validateMissionChildAuditChain({ link, taskRow: row, events, now })).toMatchObject({
      accepted: true, executable: false, state: "policy_checked", version: 1,
      latestEventAt: transitionedAt,
    });
  });

  test("rejects missing, reordered, or duplicated event versions", () => {
    expect(validateMissionChildAuditChain({
      link, taskRow: row, events: [events[0]], now,
    })).toMatchObject({ accepted: false, reason: "invalid_event_count" });
    expect(validateMissionChildAuditChain({
      link, taskRow: row, events: [events[1], events[0]], now,
    })).toMatchObject({ accepted: false, reason: "event_version_gap" });
    expect(validateMissionChildAuditChain({
      link, taskRow: row, events: [events[0], { ...events[1], version: 0 }], now,
    })).toMatchObject({ accepted: false, reason: "event_version_gap" });
  });

  test("rejects broken state transitions and disagreement with the task row", () => {
    expect(validateMissionChildAuditChain({
      link, taskRow: row,
      events: [events[0], { ...events[1], from_state: "dispatched" }], now,
    })).toMatchObject({ accepted: false, reason: "event_transition_mismatch" });
    expect(validateMissionChildAuditChain({
      link, taskRow: { ...row, state: "succeeded" }, events, now,
    })).toMatchObject({ accepted: false, reason: "event_timestamp_mismatch" });
    expect(validateMissionChildAuditChain({
      link, taskRow: { ...row, updated_at: createdAt }, events, now,
    })).toMatchObject({ accepted: false, reason: "event_timestamp_mismatch" });
  });

  test("rejects task/link identity tampering and malformed envelopes", () => {
    expect(validateMissionChildAuditChain({
      link: { ...link, tenant_id: "tenant-2" }, taskRow: row, events, now,
    })).toMatchObject({ accepted: false, reason: "task_identity_mismatch" });
    expect(validateMissionChildAuditChain({
      link: { ...link, child_task_id: parentId }, taskRow: row, events, now,
    })).toMatchObject({ accepted: false, reason: "task_identity_mismatch" });
    expect(validateMissionChildAuditChain({
      link, taskRow: { ...row, envelope_json: "{" }, events, now,
    })).toMatchObject({ accepted: false, reason: "invalid_envelope" });
  });

  test("requires the immutable child link and initial event to share creation time", () => {
    expect(validateMissionChildAuditChain({
      link: { ...link, created_at: "2026-11-14T10:01:00.000Z" },
      taskRow: row, events, now,
    })).toMatchObject({ accepted: false, reason: "event_timestamp_mismatch" });
  });

  test("rejects non-monotonic and future event timestamps", () => {
    expect(validateMissionChildAuditChain({
      link, taskRow: row,
      events: [events[0], { ...events[1], occurred_at: "2026-11-14T09:59:00.000Z" }], now,
    })).toMatchObject({ accepted: false, reason: "event_timestamp_mismatch" });
    expect(validateMissionChildAuditChain({
      link, taskRow: { ...row, updated_at: "2026-11-14T12:01:00.000Z" },
      events: [events[0], { ...events[1], occurred_at: "2026-11-14T12:01:00.000Z" }],
      now,
    })).toMatchObject({ accepted: false, reason: "invalid_task_row" });
  });
});


test("rejects accessor-backed child audit records without invoking getters", () => {
  let calls = 0;
  const hostileLink = Object.defineProperty({}, "child_task_id", {
    enumerable: true, get() { calls += 1; return childId; },
  });
  expect(validateMissionChildAuditChain({
    link: hostileLink, taskRow: row, events, now,
  })).toMatchObject({ accepted: false, executable: false, reason: "invalid_input" });
  expect(calls).toBe(0);
});
