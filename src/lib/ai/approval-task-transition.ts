import type { D1Database } from "@cloudflare/workers-types";
import { humanApprovalEvidenceSchema } from "./approval-contract";
import { aiTaskEnvelopeSchema } from "./task-contract";
import {
  evaluateTaskBoundHumanApproval,
  type TaskBoundApprovalDecision,
} from "./task-bound-approval";

type Database = Pick<D1Database, "prepare">;

export type ApprovalTaskAdvanceResult =
  | { advanced: true; approvalId: string; taskId: string; state: "executing"; consumedAt: string }
  | { advanced: false; reason: "approval_preflight_rejected"; decision: TaskBoundApprovalDecision }
  | { advanced: false; reason: "task_not_awaiting_approval" | "approval_already_consumed" };

/**
 * Consumes human approval and advances its exact persisted task from
 * awaiting_approval to executing in one SQLite INSERT.
 *
 * Migration 0188 validates the persisted task in a BEFORE trigger, then its
 * AFTER trigger advances the task and appends the transition event. The SQL
 * statement is the atomic boundary: no separate application-level update can
 * leave a consumed approval detached from its task transition.
 *
 * This is an authorization/state transition only. It does not dispatch or run
 * the approved business action.
 */
export async function consumeApprovalAndAdvanceAiTask(
  db: Database,
  input: { task: unknown; approval: unknown; actionDigest: string; now: string },
): Promise<ApprovalTaskAdvanceResult> {
  const decision = evaluateTaskBoundHumanApproval(input);
  if (!decision.allowed) {
    return { advanced: false, reason: "approval_preflight_rejected", decision };
  }

  const task = aiTaskEnvelopeSchema.parse(input.task);
  const approval = humanApprovalEvidenceSchema.parse(input.approval);
  try {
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
      return { advanced: false, reason: "approval_already_consumed" };
    }

    return {
      advanced: true,
      approvalId: approval.approvalId,
      taskId: task.taskId,
      state: "executing",
      consumedAt: input.now,
    };
  } catch {
    return { advanced: false, reason: "task_not_awaiting_approval" };
  }
}
