import type { D1Database } from "@cloudflare/workers-types";
import { humanApprovalEvidenceSchema } from "./approval-contract";
import { aiTaskEnvelopeSchema } from "./task-contract";
import {
  evaluateTaskBoundHumanApproval,
  type TaskBoundApprovalDecision,
} from "./task-bound-approval";

type Database = Pick<D1Database, "prepare">;

export type ApprovalConsumptionResult =
  | { consumed: true; approvalId: string; taskId: string; consumedAt: string }
  | { consumed: false; reason: "approval_preflight_rejected"; decision: TaskBoundApprovalDecision }
  | { consumed: false; reason: "already_consumed" };

/**
 * Atomically claims a validated approval exactly once.
 *
 * The single INSERT is guarded by database uniqueness on approval_id and task_id.
 * Concurrent callers may both pass the pure preflight, but at most one INSERT
 * can commit. This records authorization consumption only; it does not execute
 * the approved action. Callers must still use an independent idempotent executor.
 */
export async function consumeTaskBoundHumanApproval(
  db: Database,
  input: { task: unknown; approval: unknown; actionDigest: string; now: string },
): Promise<ApprovalConsumptionResult> {
  const decision = evaluateTaskBoundHumanApproval(input);
  if (!decision.allowed) {
    return { consumed: false, reason: "approval_preflight_rejected", decision };
  }

  const task = aiTaskEnvelopeSchema.parse(input.task);
  const approval = humanApprovalEvidenceSchema.parse(input.approval);
  const result = await db.prepare(
    `INSERT INTO ai_human_approval_consumptions
      (approval_id,task_id,requester_id,approver_id,resource_type,resource_id,
       action_digest,policy_version,consumed_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT DO NOTHING`,
  ).bind(
    decision.approvalId,
    decision.taskId,
    task.principal.id,
    decision.approverId,
    decision.resourceType,
    decision.resourceId,
    input.actionDigest,
    task.policyVersion,
    input.now,
  ).run();

  if (result.meta.changes !== 1) {
    return { consumed: false, reason: "already_consumed" };
  }

  return {
    consumed: true,
    approvalId: approval.approvalId,
    taskId: task.taskId,
    consumedAt: input.now,
  };
}
