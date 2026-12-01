import {
  evaluateHumanApproval,
  snapshotHumanApprovalEvidence,
  type ApprovalDecision,
} from "./approval-contract";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

export type TaskBoundApprovalDecision =
  | { allowed: true; taskId: string; resourceType: string; resourceId: string; approvalId: string; approverId: string }
  | { allowed: false; reason:
      | "invalid_task"
      | "non_executable_task"
      | "non_human_requester"
      | "ambiguous_resource_scope"
      | "approval_reference_mismatch"
      | "task_expired"
      | "invalid_clock"
      | "approval_rejected"; approvalDecision?: ApprovalDecision };

/**
 * Binds approval evidence to one short-lived execution task and exactly one
 * resource. This is a pure preflight: it does not consume or persist approval
 * evidence and must never be treated as replay protection.
 */
export function evaluateTaskBoundHumanApproval(input: {
  task: unknown;
  approval: unknown;
  actionDigest: string;
  now: string;
}): TaskBoundApprovalDecision {
  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input.task));
  if (!parsedTask.success) return { allowed: false, reason: "invalid_task" };

  const task = parsedTask.data;
  if (task.mode !== "execute") return { allowed: false, reason: "non_executable_task" };
  if (task.principal.kind !== "human") return { allowed: false, reason: "non_human_requester" };
  if (task.resourceScope.length !== 1) {
    return { allowed: false, reason: "ambiguous_resource_scope" };
  }

  const now = Date.parse(input.now);
  if (!Number.isFinite(now)) return { allowed: false, reason: "invalid_clock" };
  if (Date.parse(task.expiresAt) <= now) return { allowed: false, reason: "task_expired" };

  // Snapshot once, before reading even the approval reference. The shared
  // helper rejects accessors, inherited state, symbols and hostile prototypes.
  const approvalSnapshot = snapshotHumanApprovalEvidence(input.approval);
  if (approvalSnapshot === null || typeof approvalSnapshot !== "object" ||
      !("approvalId" in approvalSnapshot)) {
    return { allowed: false, reason: "approval_reference_mismatch" };
  }
  const approvalId = (approvalSnapshot as { approvalId?: unknown }).approvalId;
  if (typeof approvalId !== "string" || approvalId !== task.approvalRef) {
    return { allowed: false, reason: "approval_reference_mismatch" };
  }

  const resource = task.resourceScope[0];
  const decision = evaluateHumanApproval({
    approval: approvalSnapshot,
    actionDigest: input.actionDigest,
    resourceType: resource.type,
    resourceId: resource.id,
    requesterId: task.principal.id,
    policyVersion: task.policyVersion,
    now: input.now,
  });
  if (!decision.allowed) {
    return { allowed: false, reason: "approval_rejected", approvalDecision: decision };
  }

  return {
    allowed: true,
    taskId: task.taskId,
    resourceType: resource.type,
    resourceId: resource.id,
    approvalId: decision.approvalId,
    approverId: decision.approverId,
  };
}
