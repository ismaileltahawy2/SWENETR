import type { D1Database } from "@cloudflare/workers-types";
import { humanApprovalEvidenceSchema } from "./approval-contract";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { evaluateTaskBoundHumanApproval } from "./task-bound-approval";

type Database = Pick<D1Database, "prepare">;

export type RecordHumanApprovalOutcome =
  | { recorded: true; approvalId: string; taskId: string }
  | { recorded: false; reason: "invalid_task_or_approval" | "approver_identity_mismatch" | "approval_preflight_rejected" | "task_not_awaiting_approval" | "approval_already_recorded" };

/**
 * Persists immutable approval evidence for an exact task.
 *
 * IMPORTANT: authenticatedApproverId must come from the server-verified human
 * session, never from request JSON, model output, or a client-controlled field.
 * This function is a persistence boundary, not an authentication mechanism.
 * Migration 0191 independently checks the task, tenant, policy and resource.
 */
export async function recordTaskHumanApproval(
  db: Database,
  input: {
    task: unknown;
    approval: unknown;
    authenticatedApproverId: string;
    actionDigest: string;
    now: string;
  },
): Promise<RecordHumanApprovalOutcome> {
  const parsedTask = aiTaskEnvelopeSchema.safeParse(input.task);
  const parsedApproval = humanApprovalEvidenceSchema.safeParse(input.approval);
  if (!parsedTask.success || !parsedApproval.success) {
    return { recorded: false, reason: "invalid_task_or_approval" };
  }
  const task = parsedTask.data;
  const approval = parsedApproval.data;

  if (approval.approverId !== input.authenticatedApproverId) {
    return { recorded: false, reason: "approver_identity_mismatch" };
  }
  const decision = evaluateTaskBoundHumanApproval({
    task,
    approval,
    actionDigest: input.actionDigest,
    now: input.now,
  });
  if (!decision.allowed) {
    return { recorded: false, reason: "approval_preflight_rejected" };
  }

  try {
    const result = await db.prepare(
      `INSERT INTO ai_human_approval_records
        (approval_id,task_id,tenant_id,requester_id,approver_id,resource_type,
         resource_id,action_digest,policy_version,status,approved_at,expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,'approved',?,?)
       ON CONFLICT DO NOTHING`,
    ).bind(
      approval.approvalId,
      task.taskId,
      task.tenantId,
      task.principal.id,
      input.authenticatedApproverId,
      approval.resourceType,
      approval.resourceId,
      approval.actionDigest,
      approval.policyVersion,
      approval.approvedAt,
      approval.expiresAt,
    ).run();

    if (result.meta.changes !== 1) {
      return { recorded: false, reason: "approval_already_recorded" };
    }
    return { recorded: true, approvalId: approval.approvalId, taskId: task.taskId };
  } catch {
    return { recorded: false, reason: "task_not_awaiting_approval" };
  }
}
