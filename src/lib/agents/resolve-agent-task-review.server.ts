/**
 * Server-only terminal resolution of a quarantined task.
 *
 * This path supports only fail/cancel after a trusted verifier confirms that
 * possible effects have been reconciled. It never resumes or redispatches.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { syncAgentMissionAggregateForTask } from "./sync-agent-mission-aggregate.server";

export interface VerifiedTaskReviewer {
  readonly authenticated: true;
  readonly userId: string;
  readonly tenantId: string;
  /** Derived by server authorization; never accepted from request JSON. */
  readonly canReviewTenantTasks: boolean;
}

export interface TaskReconciliationEvidence {
  readonly taskId: string;
  readonly missionId: string;
  readonly resolution: "failed" | "cancelled";
  readonly evidenceId: string;
  readonly evidenceSha256: string;
  readonly reviewerUserId: string;
}

export type TaskReconciliationEvidenceVerifier = (
  evidence: TaskReconciliationEvidence,
) => Promise<boolean>;

export interface ResolveAgentTaskReviewInput {
  readonly taskId: string;
  readonly resolution: "failed" | "cancelled";
  readonly reasonCode: string;
  readonly reconciliationEvidenceId: string;
  readonly reconciliationEvidenceSha256: string;
  readonly idempotencyKey: string;
}

export type ResolveAgentTaskReviewResult =
  | { readonly status: "resolved" | "already_resolved"; readonly reviewId: string; readonly resolution: "failed" | "cancelled"; readonly missionAggregateSync?: "updated" | "unchanged" | "pending" }
  | { readonly status: "rejected" | "not_authorized" | "invalid_request" | "conflict" };

interface ReviewTaskRow {
  readonly mission_id: string;
  readonly tenant_id: string;
  readonly required_capability_id: string;
  readonly resource_type: string;
  readonly resource_id: string;
  readonly operation: string;
  readonly policy_version: string;
  readonly requester_principal_type: string;
  readonly requester_principal_id: string;
  readonly task_status: string;
  readonly has_active_lease: number;
}

const isSha256 = (value: string): boolean => /^[a-f0-9]{64}$/.test(value);

/** @deprecated Legacy Boolean-callback resolver retained for historical tests only. Production code must use resolveAgentTaskReviewFromSnapshot. */
export async function resolveAgentTaskReview(
  db: D1Database,
  reviewer: VerifiedTaskReviewer,
  input: ResolveAgentTaskReviewInput,
  verifyEvidence: TaskReconciliationEvidenceVerifier,
): Promise<ResolveAgentTaskReviewResult> {
  if (!reviewer || reviewer.authenticated !== true ||
      typeof reviewer.userId !== "string" || reviewer.userId.trim() === "" ||
      typeof reviewer.tenantId !== "string" || reviewer.tenantId.trim() === "") {
    return { status: "not_authorized" };
  }
  if (!input || typeof input.taskId !== "string" || input.taskId.trim() === "" ||
      !["failed","cancelled"].includes(input.resolution) ||
      !/^[a-z][a-z0-9_:-]{1,99}$/.test(input.reasonCode) ||
      typeof input.reconciliationEvidenceId !== "string" || input.reconciliationEvidenceId.trim() === "" ||
      !isSha256(input.reconciliationEvidenceSha256) ||
      typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 8 ||
      input.idempotencyKey.length > 200 || typeof verifyEvidence !== "function") {
    return { status: "invalid_request" };
  }

  // Resolve the task and current tenant authorization before idempotent replay.
  // A matching key must never disclose a prior review outside the reviewer's
  // currently authorized tenant/requester scope.
  const task = await db.prepare(
    `SELECT t.mission_id,m.tenant_id,t.required_capability_id,t.resource_type,t.resource_id,
      t.operation,t.policy_version,m.requester_principal_type,m.requester_principal_id,
      t.status AS task_status,
      EXISTS (SELECT 1 FROM agent_task_leases l
        WHERE l.task_id=t.task_id AND l.released_at_epoch_seconds IS NULL) AS has_active_lease
     FROM agent_tasks t JOIN agent_missions m ON m.mission_id=t.mission_id
     WHERE t.task_id=? LIMIT 1`,
  ).bind(input.taskId).first<ReviewTaskRow>();
  if (!task) return { status: "rejected" };
  if (task.tenant_id !== reviewer.tenantId) return { status: "not_authorized" };
  const isMissionRequester = task.requester_principal_type === "user" &&
    task.requester_principal_id === reviewer.userId;
  // A requester cannot review their own mission, even if a reviewer grant is
  // accidentally or separately present. Resolution always requires an
  // independent reviewer and an exact, currently active tenant-scoped grant.
  if (isMissionRequester || reviewer.canReviewTenantTasks !== true) {
    return { status: "not_authorized" };
  }
  const now = Math.floor(Date.now() / 1000);
  const grant = await db.prepare(
    `SELECT g.grant_id
     FROM agent_reviewer_grants g
     JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
     WHERE g.reviewer_user_id=? AND g.tenant_id=?
       AND g.capability_id=? AND g.resource_type=? AND g.resource_id=?
       AND g.operation=? AND g.policy_version=? AND g.status='active'
       AND g.not_before_epoch_seconds<=? AND g.expires_at_epoch_seconds>?
       AND c.status='active' AND c.approval_class='human'
       AND c.resource_type=g.resource_type AND c.operation=g.operation
       AND c.policy_version=g.policy_version
     LIMIT 1`,
  ).bind(reviewer.userId,task.tenant_id,task.required_capability_id,task.resource_type,
    task.resource_id,task.operation,task.policy_version,now,now)
    .first<{grant_id:string}>();
  if (!grant) return { status: "not_authorized" };

  const existing = await db.prepare(
    `SELECT review_id,task_id,resolution,reviewer_user_id,reconciliation_evidence_id,reconciliation_evidence_sha256,reason_code
     FROM agent_task_review_resolutions WHERE idempotency_key=? LIMIT 1`,
  ).bind(input.idempotencyKey).first<{
    review_id:string; task_id:string; resolution:string; reviewer_user_id:string; reconciliation_evidence_id:string; reconciliation_evidence_sha256:string; reason_code:string;
  }>();
  if (existing) {
    if (existing.task_id !== input.taskId || existing.resolution !== input.resolution ||
        existing.reviewer_user_id !== reviewer.userId ||
        existing.reconciliation_evidence_id !== input.reconciliationEvidenceId ||
        existing.reconciliation_evidence_sha256 !== input.reconciliationEvidenceSha256 ||
        existing.reason_code !== input.reasonCode) {
      return { status: "conflict" };
    }
    return { status: "already_resolved", reviewId: existing.review_id,
      resolution: existing.resolution as "failed"|"cancelled" };
  }
  if (task.task_status !== "needs_human_review" || task.has_active_lease !== 0) {
    return { status: "rejected" };
  }

  let verified: boolean;
  try {
    verified = await verifyEvidence({
      taskId:input.taskId, missionId:task.mission_id, resolution:input.resolution,
      evidenceId:input.reconciliationEvidenceId,
      evidenceSha256:input.reconciliationEvidenceSha256, reviewerUserId:reviewer.userId,
    }) === true;
  } catch {
    return { status: "rejected" };
  }
  if (!verified) return { status: "rejected" };

  const reviewId = crypto.randomUUID();
  const details = JSON.stringify({
    reviewId, missionId:task.mission_id, resolution:input.resolution,
    reasonCode:input.reasonCode, evidenceId:input.reconciliationEvidenceId,
    evidenceSha256:input.reconciliationEvidenceSha256,
  });
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(details));
  const evidenceSha256 = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
  let batch: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    batch = await db.batch([
    db.prepare(
      `INSERT INTO agent_task_review_resolutions
       (review_id,task_id,mission_id,reviewer_user_id,resolution,reason_code,
        reconciliation_evidence_id,reconciliation_evidence_sha256,idempotency_key,created_at_epoch_seconds)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).bind(reviewId,input.taskId,task.mission_id,reviewer.userId,input.resolution,input.reasonCode,
      input.reconciliationEvidenceId,input.reconciliationEvidenceSha256,input.idempotencyKey,now),
    db.prepare(
      `UPDATE agent_tasks SET status=?,updated_at_epoch_seconds=?
       WHERE task_id=? AND status='needs_human_review'
         AND NOT EXISTS (SELECT 1 FROM agent_task_leases WHERE task_id=? AND released_at_epoch_seconds IS NULL)
         AND EXISTS (SELECT 1 FROM agent_task_review_resolutions WHERE review_id=? AND task_id=?)
         AND changes()=1`,
    ).bind(input.resolution,now,input.taskId,input.taskId,reviewId,input.taskId),
    db.prepare(
      `INSERT INTO agent_task_events
       (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,
        evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
       SELECT ?,?,'needs_human_review',?,?,'user',?,?,?,?,?
       WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status=?)
         AND EXISTS (SELECT 1 FROM agent_task_review_resolutions WHERE review_id=?)
         AND changes()=1`,
    ).bind(crypto.randomUUID(),input.taskId,input.resolution,input.reasonCode,reviewer.userId,
      evidenceSha256,details,input.idempotencyKey+":event",now,input.taskId,input.resolution,reviewId),
      db.prepare(
        `INSERT INTO agent_mission_aggregate_reconciliation_queue
         (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
         SELECT mission_id,tenant_id,'task_review_resolution',? FROM agent_tasks
         WHERE task_id=? AND status=? AND changes()=1
         ON CONFLICT(mission_id) DO UPDATE SET
           request_revision=agent_mission_aggregate_reconciliation_queue.request_revision+1,
           tenant_id=excluded.tenant_id,
           reason_code=excluded.reason_code,
           last_attempt_at_epoch_seconds=NULL,
           last_error_code=NULL,
           requested_at_epoch_seconds=MIN(
             agent_mission_aggregate_reconciliation_queue.requested_at_epoch_seconds,
             excluded.requested_at_epoch_seconds
           )`,
      ).bind(now,input.taskId,input.resolution),
    ]);
  } catch {
    // A concurrent reviewer may win the unique task/idempotency constraint
    // after both callers pass the read checks. Treat that race as a conflict,
    // not an uncaught server exception; the winning transaction remains intact.
    return { status: "conflict" };
  }
  if (!Array.isArray(batch) || batch.length!==4 ||
      batch.some(result=>result.success!==true) ||
      batch.some(result=>(result.meta?.changes??0)!==1)) return { status: "conflict" };
  const aggregate = await syncAgentMissionAggregateForTask(db,input.taskId);
  return { status: "resolved", reviewId, resolution: input.resolution, missionAggregateSync: aggregate.status==="updated" || aggregate.status==="unchanged" ? aggregate.status : "pending" };
}
