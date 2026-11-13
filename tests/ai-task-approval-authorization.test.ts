import { describe, expect, test } from "bun:test";
import { evaluateTaskBoundHumanApproval } from "../src/lib/ai/task-approval-authorization";

const actionDigest = `sha256:${"a".repeat(64)}`;
const task = {
  schemaVersion: 1,
  taskId: "00000000-0000-4000-8000-000000000001",
  parentTaskId: null,
  principal: { kind: "human", id: "requester-1" },
  tenantId: "tenant-1",
  intent: "merchant.policy.update",
  mode: "execute",
  resourceScope: [{ type: "merchant_policy", id: "policy-1", tenantId: "tenant-1" }],
  capabilityIds: ["merchant.policy.update"],
  policyVersion: "policy-v3",
  correlationId: "00000000-0000-4000-8000-000000000002",
  idempotencyKey: "policy-update-key-001",
  approvalRef: "approval-001",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:10:00.000Z",
};
const approval = {
  schemaVersion: 1,
  approvalId: "approval-001",
  actionDigest,
  resourceType: "merchant_policy",
  resourceId: "policy-1",
  requesterId: "requester-1",
  approverId: "reviewer-1",
  policyVersion: "policy-v3",
  status: "approved",
  approvedAt: "2026-11-13T10:01:00.000Z",
  expiresAt: "2026-11-13T10:09:00.000Z",
};
const input = { task, approval, actionDigest, now: "2026-11-13T10:05:00.000Z" };

describe("task-bound human approval preflight", () => {
  test("accepts evidence bound to the exact task, resource, requester and policy", () => {
    expect(evaluateTaskBoundHumanApproval(input)).toEqual({
      allowed: true,
      approvalId: "approval-001",
      approverId: "reviewer-1",
    });
  });

  test("rejects accessor-backed approval evidence without invoking getters", () => {
    let getterCalls = 0;
    const accessorApproval = Object.defineProperty({ ...approval }, "approvalId", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return approval.approvalId;
      },
    });
    expect(evaluateTaskBoundHumanApproval({ ...input, approval: accessorApproval })).toEqual({
      allowed: false,
      reason: "invalid_evidence",
    });
    expect(getterCalls).toBe(0);
  });

  test("rejects a task that references a different approval", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, approvalRef: "approval-other" },
    })).toEqual({ allowed: false, reason: "approval_reference_mismatch" });
  });

  test("rejects expired task envelopes before evaluating approval evidence", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, expiresAt: "2026-11-13T10:04:59.000Z" },
    })).toEqual({ allowed: false, reason: "task_expired" });
  });

  test("rejects an invalid preflight clock", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      now: "not-a-timestamp",
    })).toEqual({ allowed: false, reason: "invalid_clock" });
  });

  test("rejects agent principals without verified delegation identity", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, principal: { kind: "agent", id: "requester-1" } },
    })).toEqual({ allowed: false, reason: "non_human_requester" });
  });

  test("rejects policy-version drift between task and approval", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      approval: { ...approval, policyVersion: "policy-v2" },
    })).toEqual({ allowed: false, reason: "policy_mismatch" });
  });

  test("rejects non-execution tasks and multi-resource task scopes", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, mode: "prepare" },
    })).toEqual({ allowed: false, reason: "task_not_executable" });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: {
        ...task,
        resourceScope: [
          ...task.resourceScope,
          { type: "merchant_policy", id: "policy-2", tenantId: "tenant-1" },
        ],
      },
    })).toEqual({ allowed: false, reason: "task_resource_scope_invalid" });
  });

  test("rejects a task whose resource differs from the approved resource", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: {
        ...task,
        resourceScope: [{ type: "merchant_policy", id: "policy-2", tenantId: "tenant-1" }],
      },
    })).toEqual({ allowed: false, reason: "resource_mismatch" });
  });
});
