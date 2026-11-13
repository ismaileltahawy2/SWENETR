import { aiTaskEnvelopeSchema } from "./task-contract";
import { evaluateHumanApproval, humanApprovalEvidenceSchema, type ApprovalDecision } from "./approval-contract";

export type TaskApprovalDecision =
  | ApprovalDecision
  | { allowed: false; reason:
      | "invalid_task"
      | "task_not_executable"
      | "task_resource_scope_invalid"
      | "approval_reference_mismatch"
      | "non_human_requester" };

/**
 * Pure preflight binding an approved action to one executable task.
 * This does not consume/persist approval evidence and is not replay protection.
 */
export function evaluateTaskBoundHumanApproval(input: {
  task: unknown;
  approval: unknown;
  actionDigest: string;
  now: string;
}): TaskApprovalDecision {
  const taskResult = aiTaskEnvelopeSchema.safeParse(input.task);
  if (!taskResult.success) return { allowed: false, reason: "invalid_task" };

  const task = taskResult.data;
  if (task.mode !== "execute") {
    return { allowed: false, reason: "task_not_executable" };
  }
  // Agent principals need a separately verified delegation identity. This
  // legacy preflight has no such context, so only a human requester is valid.
  if (task.principal.kind !== "human") {
    return { allowed: false, reason: "non_human_requester" };
  }
  if (task.resourceScope.length !== 1) {
    return { allowed: false, reason: "task_resource_scope_invalid" };
  }

  const approvalResult = humanApprovalEvidenceSchema.safeParse(input.approval);
  if (!approvalResult.success) return { allowed: false, reason: "invalid_evidence" };
  if (task.approvalRef !== approvalResult.data.approvalId) {
    return { allowed: false, reason: "approval_reference_mismatch" };
  }

  const [resource] = task.resourceScope;
  return evaluateHumanApproval({
    approval: approvalResult.data,
    actionDigest: input.actionDigest,
    resourceType: resource.type,
    resourceId: resource.id,
    requesterId: task.principal.id,
    policyVersion: task.policyVersion,
    now: input.now,
  });
}
