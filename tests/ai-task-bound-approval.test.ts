import { describe, expect, test } from "bun:test";
import { evaluateTaskBoundHumanApproval } from "../src/lib/ai/task-bound-approval";

const digest = `sha256:${"a".repeat(64)}`;
const approval = {
  schemaVersion: 1,
  approvalId: "approval-exec-001",
  actionDigest: digest,
  resourceType: "merchant_policy",
  resourceId: "policy-01",
  requesterId: "owner-1",
  approverId: "reviewer-2",
  policyVersion: "policy-v1",
  status: "approved",
  approvedAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:10:00.000Z",
};
const task = {
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human", id: "owner-1" },
  tenantId: "owner-1",
  intent: "merchant.policy.update",
  mode: "execute",
  resourceScope: [{
    type: "merchant_policy",
    id: "policy-01",
    tenantId: "owner-1",
  }],
  capabilityIds: ["merchant.policy.update"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  idempotencyKey: "merchant-policy-update-001",
  approvalRef: approval.approvalId,
  createdAt: "2026-11-13T10:01:00.000Z",
  expiresAt: "2026-11-13T10:06:00.000Z",
};
const input = {
  task,
  approval,
  actionDigest: digest,
  now: "2026-11-13T10:05:00.000Z",
};

describe("task-bound human approval preflight", () => {
  test("accepts evidence only for the exact task resource and approval reference", () => {
    expect(evaluateTaskBoundHumanApproval(input)).toEqual({
      allowed: true,
      taskId: task.taskId,
      resourceType: "merchant_policy",
      resourceId: "policy-01",
      approvalId: approval.approvalId,
      approverId: "reviewer-2",
    });
  });

  test("rejects accessor-backed approval evidence without invoking getters", () => {
    let getterCalls = 0;
    const accessorApproval = Object.defineProperty({ ...approval }, "approvalId", {
      enumerable: true,
      get() { getterCalls += 1; return approval.approvalId; },
    });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      approval: accessorApproval,
    })).toEqual({ allowed: false, reason: "approval_reference_mismatch" });
    expect(getterCalls).toBe(0);
  });

  test("rejects a different approval reference", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, approvalRef: "another-approval" },
    })).toEqual({ allowed: false, reason: "approval_reference_mismatch" });
  });

  test("rejects a different resource, policy, requester, or action digest", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, resourceScope: [{ ...task.resourceScope[0], id: "policy-02" }] },
    })).toMatchObject({
      allowed: false,
      reason: "approval_rejected",
      approvalDecision: { allowed: false, reason: "resource_mismatch" },
    });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, policyVersion: "policy-v2" },
    })).toMatchObject({
      allowed: false,
      reason: "approval_rejected",
      approvalDecision: { allowed: false, reason: "policy_mismatch" },
    });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, principal: { kind: "human", id: "different-owner" } },
    })).toMatchObject({
      allowed: false,
      reason: "approval_rejected",
      approvalDecision: { allowed: false, reason: "requester_mismatch" },
    });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      actionDigest: `sha256:${"b".repeat(64)}`,
    })).toMatchObject({
      allowed: false,
      reason: "approval_rejected",
      approvalDecision: { allowed: false, reason: "digest_mismatch" },
    });
  });

  test("rejects non-execution tasks, non-human principals, and ambiguous resources", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, mode: "prepare", idempotencyKey: undefined, approvalRef: undefined },
    })).toEqual({ allowed: false, reason: "non_executable_task" });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, principal: { kind: "agent", id: "agent-1" } },
    })).toEqual({ allowed: false, reason: "non_human_requester" });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      task: { ...task, resourceScope: [task.resourceScope[0], { ...task.resourceScope[0], id: "policy-02" }] },
    })).toEqual({ allowed: false, reason: "ambiguous_resource_scope" });
  });

  test("rejects expired tasks and invalid clocks", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      now: "2026-11-13T10:06:00.000Z",
    })).toEqual({ allowed: false, reason: "task_expired" });
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      now: "invalid-clock",
    })).toEqual({ allowed: false, reason: "invalid_clock" });
  });

  test("rejects consumed approval evidence", () => {
    expect(evaluateTaskBoundHumanApproval({
      ...input,
      approval: { ...approval, status: "consumed" },
    })).toMatchObject({
      allowed: false,
      reason: "approval_rejected",
      approvalDecision: { allowed: false, reason: "not_approved" },
    });
  });
});
