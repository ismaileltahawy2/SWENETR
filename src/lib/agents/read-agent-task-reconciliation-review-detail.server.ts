/**
 * Read-only, allowlisted detail view for one quarantined task.
 *
 * No task input, result-vault data, raw evidence JSON, effect payloads,
 * credentials, lease tokens or provider response bodies are returned.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface AgentTaskReconciliationReviewDetailReviewer {
  readonly authenticated: true;
  readonly userId: string;
}

export interface AgentTaskReconciliationReviewDetail {
  readonly task: {
    readonly taskId: string;
    readonly taskKey: string;
    readonly missionId: string;
    readonly agentKey: string;
    readonly agentName: string;
    readonly capabilityKey: string;
    readonly resourceType: string;
    readonly resourceId: string;
    readonly operation: string;
    readonly policyVersion: string;
    readonly status: "needs_human_review";
    readonly createdAtEpochSeconds: number;
    readonly updatedAtEpochSeconds: number;
  };
  readonly reconciliation: null | {
    readonly caseId: string;
    readonly caseStatus: "open" | "evidence_pending" | "ready_for_review" | "blocked" | "resolved";
    readonly evidenceVersion: number;
    readonly evidenceSha256: string | null;
    readonly aggregateClassification: string | null;
    readonly effectCount: number | null;
    readonly attemptCount: number | null;
    readonly verificationCount: number | null;
    readonly observedFromEpochSeconds: number | null;
    readonly observedThroughEpochSeconds: number | null;
    readonly snapshotCreatedAtEpochSeconds: number | null;
    readonly events: readonly { readonly eventType: string; readonly reasonCode: string; readonly actorType: string; readonly createdAtEpochSeconds: number }[];
  };
}

export type AgentTaskReconciliationReviewDetailResult =
  | { readonly status: "available"; readonly detail: AgentTaskReconciliationReviewDetail }
  | { readonly status: "not_available" | "invalid_request" | "conflict" };

interface DetailRow {
  task_id: string;
  task_key: string;
  mission_id: string;
  agent_key: string;
  agent_name: string;
  capability_key: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  policy_version: string;
  task_status: string;
  task_created_at: number;
  task_updated_at: number;
  case_id: string | null;
  case_status: string | null;
  snapshot_id: string | null;
  evidence_version: number | null;
  evidence_sha256: string | null;
  aggregate_classification: string | null;
  effect_count: number | null;
  attempt_count: number | null;
  verification_count: number | null;
  observed_from_epoch_seconds: number | null;
  observed_through_epoch_seconds: number | null;
  snapshot_created_at_epoch_seconds: number | null;
  case_events_json: string;
}

async function readAgentTaskReconciliationReviewDetailInternal(
  db: D1Database,
  reviewer: AgentTaskReconciliationReviewDetailReviewer,
  taskId: string,
  nowEpochSeconds = Math.floor(Date.now()/1000),
): Promise<AgentTaskReconciliationReviewDetailResult> {
  if (!reviewer || reviewer.authenticated !== true ||
      typeof reviewer.userId !== "string" || reviewer.userId.trim() === "") {
    return { status: "not_available" };
  }
  if (typeof taskId !== "string" || taskId.trim() === "" || taskId.length > 200 ||
      !Number.isSafeInteger(nowEpochSeconds) || nowEpochSeconds < 0) {
    return { status: "invalid_request" };
  }

  const row = await db.prepare(
    `SELECT t.task_id,t.task_key,t.mission_id,a.agent_key,a.display_name AS agent_name,
        capability.capability_key,t.resource_type,t.resource_id,t.operation,t.policy_version,
        t.status AS task_status,t.created_at_epoch_seconds AS task_created_at,
        t.updated_at_epoch_seconds AS task_updated_at,
        c.case_id,c.status AS case_status,c.current_evidence_version AS evidence_version,
        c.current_evidence_sha256 AS evidence_sha256,snapshot.snapshot_id,
        snapshot.aggregate_classification,snapshot.effect_count,snapshot.attempt_count,
        snapshot.verification_count,snapshot.observed_from_epoch_seconds,
        snapshot.observed_through_epoch_seconds,
        snapshot.created_at_epoch_seconds AS snapshot_created_at_epoch_seconds,
        COALESCE((SELECT json_group_array(json_object(
          'eventType',event_type,'reasonCode',reason_code,'actorType',actor_principal_type,
          'createdAtEpochSeconds',created_at_epoch_seconds
        )) FROM (
          SELECT event_type,reason_code,actor_principal_type,created_at_epoch_seconds
          FROM agent_task_reconciliation_case_events
          WHERE case_id=c.case_id
          ORDER BY created_at_epoch_seconds DESC,event_id DESC LIMIT 20
        )), '[]') AS case_events_json
     FROM agent_tasks t
     JOIN agent_missions m ON m.mission_id=t.mission_id
     JOIN agent_registry a ON a.agent_id=t.assigned_agent_id
     JOIN agent_capability_definitions capability
       ON capability.capability_id=t.required_capability_id
     LEFT JOIN agent_task_reconciliation_cases c ON c.task_id=t.task_id
     LEFT JOIN agent_task_reconciliation_evidence_snapshots snapshot
       ON snapshot.case_id=c.case_id AND snapshot.evidence_version=c.current_evidence_version
        AND snapshot.evidence_sha256=c.current_evidence_sha256
     WHERE t.task_id=? AND t.status='needs_human_review'
       AND t.tenant_id=m.tenant_id
       AND capability.status='active' AND capability.approval_class='human'
       AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=?)
       AND NOT EXISTS (SELECT 1 FROM agent_task_leases lease
         WHERE lease.task_id=t.task_id AND lease.released_at_epoch_seconds IS NULL)
       AND EXISTS (SELECT 1 FROM agent_reviewer_grants grant_row
         WHERE grant_row.reviewer_user_id=? AND grant_row.tenant_id=m.tenant_id
           AND grant_row.capability_id=t.required_capability_id
           AND grant_row.resource_type=t.resource_type
           AND grant_row.resource_id=t.resource_id
           AND grant_row.operation=t.operation
           AND grant_row.policy_version=t.policy_version
           AND grant_row.status='active'
           AND grant_row.not_before_epoch_seconds<=?
           AND grant_row.expires_at_epoch_seconds>?)
     LIMIT 1`,
  ).bind(taskId,reviewer.userId,reviewer.userId,nowEpochSeconds,nowEpochSeconds)
    .first<DetailRow>();

  if (!row) return { status: "not_available" };
  if (row.task_status !== "needs_human_review" ||
      (row.case_status !== null &&
        !["open","evidence_pending","ready_for_review","blocked","resolved"].includes(row.case_status)) ||
      (row.evidence_version !== null && row.evidence_version > 0 && row.snapshot_id === null)) {
    return { status: "not_available" };
  }
  let events: {eventType:string;reasonCode:string;actorType:string;createdAtEpochSeconds:number}[];
  try {
    const parsed = JSON.parse(row.case_events_json) as unknown;
    if (!Array.isArray(parsed) || parsed.some(event =>
      !event || typeof event.eventType!=="string" || typeof event.reasonCode!=="string" ||
      typeof event.actorType!=="string" || !Number.isSafeInteger(event.createdAtEpochSeconds)
    )) return {status:"not_available"};
    events = parsed as typeof events;
  } catch {
    return {status:"not_available"};
  }

  return {
    status: "available",
    detail: {
      task: {
        taskId: row.task_id,
        taskKey: row.task_key,
        missionId: row.mission_id,
        agentKey: row.agent_key,
        agentName: row.agent_name,
        capabilityKey: row.capability_key,
        resourceType: row.resource_type,
        resourceId: row.resource_id,
        operation: row.operation,
        policyVersion: row.policy_version,
        status: "needs_human_review",
        createdAtEpochSeconds: row.task_created_at,
        updatedAtEpochSeconds: row.task_updated_at,
      },
      reconciliation: row.case_id === null ? null : {
        caseId: row.case_id,
        caseStatus: row.case_status as "open" | "evidence_pending" | "ready_for_review" | "blocked" | "resolved",
        evidenceVersion: row.evidence_version ?? 0,
        evidenceSha256: row.evidence_sha256,
        aggregateClassification: row.aggregate_classification,
        effectCount: row.effect_count,
        attemptCount: row.attempt_count,
        verificationCount: row.verification_count,
        observedFromEpochSeconds: row.observed_from_epoch_seconds,
        observedThroughEpochSeconds: row.observed_through_epoch_seconds,
        snapshotCreatedAtEpochSeconds: row.snapshot_created_at_epoch_seconds,
        events,
      },
    },
  };
}


/** Converts unexpected D1 failures into an explicit, non-disclosing conflict. */
export async function readAgentTaskReconciliationReviewDetail(
  db: D1Database,
  reviewer: AgentTaskReconciliationReviewDetailReviewer,
  taskId: string,
  nowEpochSeconds = Math.floor(Date.now()/1000),
): Promise<AgentTaskReconciliationReviewDetailResult> {
  try {
    return await readAgentTaskReconciliationReviewDetailInternal(db, reviewer, taskId, nowEpochSeconds);
  } catch {
    return { status: "conflict" };
  }
}
