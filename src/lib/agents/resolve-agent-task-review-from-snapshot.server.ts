/**
 * Secure terminal resolution for a quarantined task.
 *
 * Unlike the legacy callback-based resolver, this entry point accepts an exact
 * persisted case/version/hash and verifies it server-side. The database trigger
 * independently requires the same current snapshot and live reviewer grant.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { syncAgentMissionAggregateForTask } from "./sync-agent-mission-aggregate.server";
import { verifyAgentTaskReconciliationSnapshot } from "./verify-agent-task-reconciliation-snapshot.server";

export interface SnapshotTaskReviewer {
  readonly authenticated: true;
  readonly userId: string;
  readonly tenantId: string;
  readonly canReviewTenantTasks: boolean;
}

export interface ResolveAgentTaskReviewFromSnapshotInput {
  readonly taskId: string;
  readonly resolution: "failed";
  readonly reasonCode: string;
  readonly reconciliationCaseId: string;
  readonly reconciliationEvidenceVersion: number;
  readonly reconciliationEvidenceSha256: string;
  readonly idempotencyKey: string;
}

export type ResolveAgentTaskReviewFromSnapshotResult =
  | {
      readonly status: "resolved" | "already_resolved";
      readonly reviewId: string;
      readonly resolution: "failed";
      readonly missionAggregateSync?: "updated" | "unchanged" | "pending";
    }
  | { readonly status: "rejected" | "not_authorized" | "invalid_request" | "conflict" };

interface ReviewTaskRow {
  mission_id: string;
  tenant_id: string;
  mission_tenant_id: string;
  required_capability_id: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  policy_version: string;
  requester_principal_type: string;
  requester_principal_id: string;
  task_status: string;
  has_active_lease: number;
}

interface ExistingResolution {
  review_id: string;
  task_id: string;
  resolution: string;
  reviewer_user_id: string;
  reconciliation_case_id: string;
  reconciliation_evidence_version: number;
  reconciliation_evidence_sha256: string;
  reason_code: string;
}

const isSha256 = (value: string): boolean => /^[a-f0-9]{64}$/.test(value);

export async function resolveAgentTaskReviewFromSnapshot(
  db: D1Database,
  reviewer: SnapshotTaskReviewer,
  input: ResolveAgentTaskReviewFromSnapshotInput,
): Promise<ResolveAgentTaskReviewFromSnapshotResult> {
  if (!reviewer || reviewer.authenticated !== true ||
      typeof reviewer.userId !== "string" || reviewer.userId.trim() === "" ||
      typeof reviewer.tenantId !== "string" || reviewer.tenantId.trim() === "") {
    return { status: "not_authorized" };
  }
  if (!input || typeof input.taskId !== "string" || input.taskId.trim() === "" ||
      input.resolution !== "failed" ||
      !/^[a-z][a-z0-9_:-]{1,99}$/.test(input.reasonCode) ||
      typeof input.reconciliationCaseId !== "string" || input.reconciliationCaseId.trim() === "" ||
      !Number.isSafeInteger(input.reconciliationEvidenceVersion) ||
      input.reconciliationEvidenceVersion < 1 ||
      !isSha256(input.reconciliationEvidenceSha256) ||
      typeof input.idempotencyKey !== "string" ||
      input.idempotencyKey.trim().length < 8 || input.idempotencyKey.length > 200) {
    return { status: "invalid_request" };
  }

  const task = await db.prepare(
    `SELECT t.mission_id,t.tenant_id,m.tenant_id AS mission_tenant_id,
      t.required_capability_id,t.resource_type,t.resource_id,
      t.operation,t.policy_version,m.requester_principal_type,m.requester_principal_id,
      t.status AS task_status,
      EXISTS (SELECT 1 FROM agent_task_leases l
        WHERE l.task_id=t.task_id AND l.released_at_epoch_seconds IS NULL) AS has_active_lease
     FROM agent_tasks t JOIN agent_missions m ON m.mission_id=t.mission_id
     WHERE t.task_id=? LIMIT 1`,
  ).bind(input.taskId).first<ReviewTaskRow>();
  if (!task) return { status: "rejected" };
  if (task.tenant_id !== task.mission_tenant_id) return { status: "rejected" };
  if (task.tenant_id !== reviewer.tenantId) return { status: "not_authorized" };
  const isMissionRequester = task.requester_principal_type === "user" &&
    task.requester_principal_id === reviewer.userId;
  if (isMissionRequester || reviewer.canReviewTenantTasks !== true) {
    return { status: "not_authorized" };
  }

  const now = Math.floor(Date.now()/1000);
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
    `SELECT review_id,task_id,resolution,reviewer_user_id,reconciliation_case_id,
        reconciliation_evidence_version,reconciliation_evidence_sha256,reason_code
     FROM agent_task_review_resolutions WHERE idempotency_key=? LIMIT 1`,
  ).bind(input.idempotencyKey).first<ExistingResolution>();
  if (existing) {
    if (existing.task_id !== input.taskId || existing.resolution !== input.resolution ||
        existing.reviewer_user_id !== reviewer.userId ||
        existing.reconciliation_case_id !== input.reconciliationCaseId ||
        existing.reconciliation_evidence_version !== input.reconciliationEvidenceVersion ||
        existing.reconciliation_evidence_sha256 !== input.reconciliationEvidenceSha256 ||
        existing.reason_code !== input.reasonCode) return { status: "conflict" };
    return { status: "already_resolved",reviewId:existing.review_id,
      resolution:existing.resolution as "failed" };
  }
  if (task.task_status !== "needs_human_review" || task.has_active_lease !== 0) {
    return { status: "rejected" };
  }

  const verified = await verifyAgentTaskReconciliationSnapshot(db,{
    taskId:input.taskId,
    caseId:input.reconciliationCaseId,
    evidenceVersion:input.reconciliationEvidenceVersion,
    evidenceSha256:input.reconciliationEvidenceSha256,
  },now);
  if (verified.status !== "verified" || verified.missionId !== task.mission_id ||
      verified.tenantId !== task.tenant_id) return { status: "rejected" };

  const reviewId = crypto.randomUUID();
  const taskEventId = crypto.randomUUID();
  const caseEventId = crypto.randomUUID();
  const details = JSON.stringify({
    reviewId,missionId:task.mission_id,resolution:input.resolution,
    reasonCode:input.reasonCode,caseId:input.reconciliationCaseId,
    evidenceVersion:input.reconciliationEvidenceVersion,
    evidenceSha256:input.reconciliationEvidenceSha256,
  });
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(details));
  const taskEventSha256 = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");

  let batch: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    batch = await db.batch([
      db.prepare(
        `INSERT INTO agent_task_review_resolutions
         (review_id,task_id,mission_id,reviewer_user_id,resolution,reason_code,
          reconciliation_evidence_id,reconciliation_evidence_sha256,idempotency_key,
          created_at_epoch_seconds,reconciliation_case_id,reconciliation_evidence_version,
          reviewer_grant_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(reviewId,input.taskId,task.mission_id,reviewer.userId,input.resolution,input.reasonCode,
        input.reconciliationCaseId,input.reconciliationEvidenceSha256,input.idempotencyKey,now,
        input.reconciliationCaseId,input.reconciliationEvidenceVersion,grant.grant_id),
      db.prepare(
        `UPDATE agent_tasks SET status=?,updated_at_epoch_seconds=?
         WHERE task_id=? AND status='needs_human_review'
           AND NOT EXISTS (SELECT 1 FROM agent_task_leases
             WHERE task_id=? AND released_at_epoch_seconds IS NULL)
           AND EXISTS (SELECT 1 FROM agent_task_review_resolutions
             WHERE review_id=? AND task_id=?)
           AND changes()=1`,
      ).bind(input.resolution,now,input.taskId,input.taskId,reviewId,input.taskId),
      db.prepare(
        `INSERT INTO agent_task_events
         (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,
          actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,'needs_human_review',?,?,'user',?,?,?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status=?)
           AND EXISTS (SELECT 1 FROM agent_task_review_resolutions WHERE review_id=?)
           AND changes()=1`,
      ).bind(taskEventId,input.taskId,input.resolution,input.reasonCode,reviewer.userId,
        taskEventSha256,details,input.idempotencyKey+":event",now,input.taskId,input.resolution,reviewId),
      db.prepare(
        `UPDATE agent_task_reconciliation_cases
         SET status='resolved',resolution_code=?,resolution_event_id=?,updated_at_epoch_seconds=?
         WHERE case_id=? AND task_id=? AND mission_id=? AND status='blocked'
           AND current_evidence_version=? AND current_evidence_sha256=?
           AND EXISTS (SELECT 1 FROM agent_task_review_resolutions
             WHERE review_id=? AND reconciliation_case_id=?)
           AND changes()=1`,
      ).bind(input.resolution,caseEventId,now,input.reconciliationCaseId,input.taskId,
        task.mission_id,input.reconciliationEvidenceVersion,input.reconciliationEvidenceSha256,
        reviewId,input.reconciliationCaseId),
      db.prepare(
        `INSERT INTO agent_task_reconciliation_case_events
         (event_id,case_id,from_status,to_status,event_type,actor_principal_type,
          actor_principal_id,reason_code,evidence_version,evidence_sha256,details_json,
          idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,'blocked','resolved','resolved','user',?,?,?,?,?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_task_reconciliation_cases
           WHERE case_id=? AND status='resolved'
             AND current_evidence_version=? AND current_evidence_sha256=?)
           AND changes()=1`,
      ).bind(caseEventId,input.reconciliationCaseId,reviewer.userId,input.reasonCode,
        input.reconciliationEvidenceVersion,input.reconciliationEvidenceSha256,
        JSON.stringify({reviewId,taskEventId}),"review-case:"+input.idempotencyKey,now,
        input.reconciliationCaseId,input.reconciliationEvidenceVersion,input.reconciliationEvidenceSha256),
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
    return { status: "conflict" };
  }
  if (!Array.isArray(batch) || batch.length !== 6 ||
      batch.some(result=>result.success!==true) ||
      batch.some(result=>(result.meta?.changes??0)!==1)) return { status: "conflict" };

  const aggregate = await syncAgentMissionAggregateForTask(db,input.taskId);
  return {
    status:"resolved",reviewId,resolution:input.resolution,
    missionAggregateSync:aggregate.status==="updated" || aggregate.status==="unchanged"
      ? aggregate.status : "pending",
  };
}
