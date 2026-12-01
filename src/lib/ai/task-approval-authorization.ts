import { evaluateHumanApproval, snapshotHumanApprovalEvidence, type ApprovalDecision } from "./approval-contract";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

export type TaskApprovalDecision =
  | ApprovalDecision
  | { allowed: false; reason:
      | "invalid_task"
      | "task_not_executable"
      | "task_resource_scope_invalid"
      | "approval_reference_mismatch"
      | "non_human_requester"
      | "invalid_clock"
      | "task_expired" };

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
  const taskResult = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input.task));
  if (!taskResult.success) return { allowed: false, reason: "invalid_task" };

  const task = taskResult.data;
  if (task.mode !== "execute") {
    return { allowed: false, reason: "task_not_executable" };
  }
  // Agent principals require a separately verified delegation identity.
  // Until that trust path exists, only a human requester is valid.
  if (task.principal.kind !== "human") {
    return { allowed: false, reason: "non_human_requester" };
  }
  if (task.resourceScope.length !== 1) {
    return { allowed: false, reason: "task_resource_scope_invalid" };
  }
  const now = Date.parse(input.now);
  if (!Number.isFinite(now)) return { allowed: false, reason: "invalid_clock" };
  if (Date.parse(task.expiresAt) <= now) return { allowed: false, reason: "task_expired" };

  const approvalSnapshot = snapshotHumanApprovalEvidence(input.approval);
  if (approvalSnapshot === null || typeof approvalSnapshot !== "object" ||
      !("approvalId" in approvalSnapshot)) {
    return { allowed: false, reason: "invalid_evidence" };
  }
  const approvalId = (approvalSnapshot as { approvalId?: unknown }).approvalId;
  if (typeof approvalId !== "string" || task.approvalRef !== approvalId) {
    return { allowed: false, reason: "approval_reference_mismatch" };
  }

  const [resource] = task.resourceScope;
  return evaluateHumanApproval({
    approval: approvalSnapshot,
    actionDigest: input.actionDigest,
    resourceType: resource.type,
    resourceId: resource.id,
    requesterId: task.principal.id,
    policyVersion: task.policyVersion,
    now: input.now,
  });
}
