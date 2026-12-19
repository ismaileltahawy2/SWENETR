/**
 * Server-only dependency-aware task dispatch.
 *
 * It accepts only a workload principal already verified by server middleware,
 * re-runs exact capability authorization, then persists policy_checked and
 * dispatched transitions with the dispatch record. It never executes work.
 */
import type { D1Database } from "@cloudflare/workers-types";
import {
  authorizeAgentCapability,
  type AgentAuthorizationResult,
  type VerifiedAgentWorkload,
} from "./authorize-capability.server";

export interface DispatchAgentTaskInput {
  readonly taskId: string;
  readonly idempotencyKey: string;
  readonly dispatchLifetimeSeconds: number;
  /** Trusted orchestrators may defer approval to the effect boundary; default keeps pre-dispatch approval. */
  readonly deferApprovalToEffect?: boolean;
}

export type DispatchAgentTaskResult =
  | { readonly status: "dispatched" | "already_dispatched"; readonly dispatchId: string; readonly expiresAtEpochSeconds: number }
  | { readonly status: "needs_approval" | "denied" | "not_ready" | "not_authorized" | "conflict" | "invalid_request" };

interface DispatchTaskRow {
  readonly task_id: string;
  readonly mission_id: string;
  readonly task_status: string;
  readonly assigned_agent_id: string;
  readonly tenant_id: string;
  readonly resource_type: string;
  readonly resource_id: string;
  readonly operation: string;
  readonly policy_version: string;
  readonly not_before_epoch_seconds: number;
  readonly task_deadline_epoch_seconds: number | null;
  readonly mission_deadline_epoch_seconds: number | null;
  readonly capability_id: string;
  readonly capability_key: string;
  readonly workload_expires_at: number;
}

interface DispatchPolicyRow {
  readonly decision_id: string;
  readonly grant_id: string;
  readonly expires_at_epoch_seconds: number | null;
  readonly created_at_epoch_seconds: number;
  readonly decision: string;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function dispatchAgentTask(
  db: D1Database,
  principal: VerifiedAgentWorkload,
  input: DispatchAgentTaskInput,
  nowEpochSecondsProvider: () => number = () => Math.floor(Date.now() / 1000),
): Promise<DispatchAgentTaskResult> {
  if (!principal || principal.authenticated !== true ||
      typeof principal.workloadId !== "string" || principal.workloadId.trim() === "" ||
      typeof principal.agentId !== "string" || principal.agentId.trim() === "") {
    return { status: "not_authorized" };
  }
  if (!input || typeof input.taskId !== "string" || input.taskId.trim() === "" ||
      typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 8 ||
      input.idempotencyKey.length > 200 ||
      !Number.isSafeInteger(input.dispatchLifetimeSeconds) ||
      input.dispatchLifetimeSeconds < 15 || input.dispatchLifetimeSeconds > 300 ||
      (input.deferApprovalToEffect !== undefined && typeof input.deferApprovalToEffect !== "boolean")) {
    return { status: "invalid_request" };
  }

  try {
  const existingDispatch = await db.prepare(
    `SELECT dispatch_id,task_id,workload_id,expires_at_epoch_seconds,status
     FROM agent_task_dispatches WHERE idempotency_key=? LIMIT 1`,
  ).bind(input.idempotencyKey).first<{
    dispatch_id:string; task_id:string; workload_id:string; expires_at_epoch_seconds:number; status:string;
  }>();
  if (existingDispatch) {
    if (existingDispatch.task_id !== input.taskId || existingDispatch.workload_id !== principal.workloadId ||
        existingDispatch.status === "expired" || existingDispatch.status === "revoked" ||
        (existingDispatch.status === "issued" && existingDispatch.expires_at_epoch_seconds <= nowEpochSecondsProvider())) {
      return { status: "conflict" };
    }
    return { status: "already_dispatched", dispatchId: existingDispatch.dispatch_id,
      expiresAtEpochSeconds: existingDispatch.expires_at_epoch_seconds };
  }

  const now = nowEpochSecondsProvider();
  const row = await db.prepare(
    `SELECT t.task_id,t.mission_id,t.status AS task_status,t.assigned_agent_id,t.tenant_id,
      t.resource_type,t.resource_id,t.operation,t.policy_version,t.not_before_epoch_seconds,
      t.deadline_epoch_seconds AS task_deadline_epoch_seconds,m.deadline_epoch_seconds AS mission_deadline_epoch_seconds,
      c.capability_id,c.capability_key,w.expires_at_epoch_seconds AS workload_expires_at
     FROM agent_tasks t
     JOIN agent_missions m ON m.mission_id=t.mission_id
     JOIN agent_capability_definitions c ON c.capability_id=t.required_capability_id
     JOIN agent_workload_identities w ON w.workload_id=?
     JOIN agent_registry a ON a.agent_id=w.agent_id
     WHERE t.task_id=? AND w.agent_id=t.assigned_agent_id AND w.agent_id=?
       AND w.status='active' AND a.lifecycle_state='active'
     LIMIT 1`,
  ).bind(principal.workloadId,input.taskId,principal.agentId).first<DispatchTaskRow>();

  if (!row) return { status: "not_authorized" };
  if (row.task_status !== "queued" || row.not_before_epoch_seconds > now ||
      (row.task_deadline_epoch_seconds !== null && row.task_deadline_epoch_seconds <= now) ||
      (row.mission_deadline_epoch_seconds !== null && row.mission_deadline_epoch_seconds <= now)) {
    return { status: "not_ready" };
  }
  const dependencies = await db.prepare(
    `SELECT COUNT(*) AS pending_count
     FROM agent_task_dependencies edge
     JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id
     WHERE edge.mission_id=? AND edge.task_id=? AND prerequisite.status<>'succeeded'`,
  ).bind(row.mission_id,row.task_id).first<{pending_count:number}>();
  if (!dependencies || dependencies.pending_count !== 0) return { status: "not_ready" };

  const policyIdempotencyKey = input.idempotencyKey+":policy:"+crypto.randomUUID();
  let authorization: AgentAuthorizationResult;
  try {
    authorization = await authorizeAgentCapability(db,principal,{
      tenantId:row.tenant_id,
      capability:row.capability_key,
      resourceType:row.resource_type,
      resourceId:row.resource_id,
      operation:row.operation,
      policyVersion:row.policy_version,
      idempotencyKey:policyIdempotencyKey,
      deferApprovalToEffect:input.deferApprovalToEffect === true,
    },nowEpochSecondsProvider);
  } catch {
    return { status: "conflict" };
  }
  if (authorization.status === "needs_approval") return { status: "needs_approval" };
  if (authorization.status !== "allow" || !authorization.grantId) return { status: "denied" };

  // Observe the clock after authorization and reject a future-dated policy decision.
  const policyObservedAt = nowEpochSecondsProvider();

  const policy = await db.prepare(
    `SELECT decision_id,grant_id,expires_at_epoch_seconds,created_at_epoch_seconds,decision
     FROM agent_policy_decisions WHERE idempotency_key=? AND workload_id=?
       AND tenant_id=? AND capability_id=? AND resource_type=? AND resource_id=?
       AND operation=? AND policy_version=? LIMIT 1`,
  ).bind(policyIdempotencyKey,principal.workloadId,row.tenant_id,row.capability_id,
    row.resource_type,row.resource_id,row.operation,row.policy_version).first<DispatchPolicyRow>();
  if (!policy || policy.decision !== "allow" || policy.grant_id !== authorization.grantId ||
      policy.created_at_epoch_seconds > policyObservedAt) {
    return { status: "denied" };
  }

  const grant = await db.prepare(
    `SELECT expires_at_epoch_seconds FROM agent_capability_grants
     WHERE grant_id=? AND workload_id=? AND status='active' LIMIT 1`,
  ).bind(policy.grant_id,principal.workloadId).first<{expires_at_epoch_seconds:number}>();
  if (!grant) return { status: "denied" };
  const dispatchNow = nowEpochSecondsProvider();
  const expiresAt = Math.min(
    dispatchNow+input.dispatchLifetimeSeconds,
    row.workload_expires_at,
    grant.expires_at_epoch_seconds,
    policy.expires_at_epoch_seconds ?? Number.MAX_SAFE_INTEGER,
    row.task_deadline_epoch_seconds ?? Number.MAX_SAFE_INTEGER,
    row.mission_deadline_epoch_seconds ?? Number.MAX_SAFE_INTEGER,
  );
  if (expiresAt <= dispatchNow) return { status: "not_ready" };

  const dispatchId = crypto.randomUUID();
  const policyEventId = crypto.randomUUID();
  const dispatchEventId = crypto.randomUUID();
  const sequence = await db.prepare(
    "SELECT COALESCE(MAX(dispatch_sequence),0)+1 AS next_sequence FROM agent_task_dispatches WHERE task_id=?",
  ).bind(row.task_id).first<{next_sequence:number}>();
  if (!sequence || !Number.isSafeInteger(sequence.next_sequence) || sequence.next_sequence < 1) {
    return { status: "conflict" };
  }
  const policyDetails = JSON.stringify({ decisionId:policy.decision_id,grantId:policy.grant_id,workloadId:principal.workloadId });
  const policyHash = await sha256Hex(policyDetails);
  const dispatchDetails = JSON.stringify({ dispatchId,policyDecisionId:policy.decision_id,
    workloadId:principal.workloadId,dispatchSequence:sequence.next_sequence,expiresAtEpochSeconds:expiresAt });
  const dispatchHash = await sha256Hex(dispatchDetails);

  try {
    const batch = await db.batch([
      db.prepare(
        `UPDATE agent_tasks SET status='policy_checked',updated_at_epoch_seconds=?
         WHERE task_id=? AND status='queued' AND assigned_agent_id=? AND tenant_id=?
           AND not_before_epoch_seconds<=? AND (deadline_epoch_seconds IS NULL OR deadline_epoch_seconds>?)
           AND EXISTS (SELECT 1 FROM agent_missions WHERE mission_id=? AND tenant_id=? AND status IN ('queued','planning','ready','running')
             AND (deadline_epoch_seconds IS NULL OR deadline_epoch_seconds>?))
           AND NOT EXISTS (SELECT 1 FROM agent_task_dependencies edge
             JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id
             WHERE edge.task_id=? AND prerequisite.status<>'succeeded')
           AND EXISTS (SELECT 1 FROM agent_workload_identities w JOIN agent_registry a ON a.agent_id=w.agent_id
             WHERE w.workload_id=? AND w.agent_id=? AND w.status='active'
               AND w.not_before_epoch_seconds<=? AND w.expires_at_epoch_seconds>? AND a.lifecycle_state='active')`,
      ).bind(dispatchNow,row.task_id,principal.agentId,row.tenant_id,dispatchNow,dispatchNow,row.mission_id,row.tenant_id,dispatchNow,
        row.task_id,principal.workloadId,principal.agentId,dispatchNow,dispatchNow),
      db.prepare(
        `INSERT INTO agent_task_events
         (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,
          evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,'queued','policy_checked','capability_authorized','agent',?,?,?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status='policy_checked')
           AND changes()=1`,
      ).bind(policyEventId,row.task_id,principal.workloadId,policyHash,policyDetails,
        input.idempotencyKey+":policy-event",dispatchNow,row.task_id),
      db.prepare(
        `INSERT INTO agent_task_dispatches
         (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,status,
          issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
         SELECT ?,?,?,?,?,?,'issued',?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status='policy_checked')
           AND EXISTS (SELECT 1 FROM agent_policy_decisions p
             JOIN agent_capability_grants g ON g.grant_id=p.grant_id
             JOIN agent_tasks t ON t.task_id=?
             WHERE p.decision_id=? AND p.decision='allow' AND p.workload_id=?
               AND p.grant_id=? AND p.tenant_id=t.tenant_id AND p.capability_id=t.required_capability_id
               AND p.resource_type=t.resource_type AND p.resource_id=t.resource_id
               AND p.operation=t.operation AND p.policy_version=t.policy_version
               AND p.created_at_epoch_seconds<=? AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>?)
               AND g.status='active' AND g.not_before_epoch_seconds<=? AND g.expires_at_epoch_seconds>?
               AND t.assigned_agent_id=?)
           AND changes()=1`,
      ).bind(dispatchId,row.task_id,principal.workloadId,policy.grant_id,policy.decision_id,sequence.next_sequence,
        dispatchNow,expiresAt,input.idempotencyKey,row.task_id,row.task_id,policy.decision_id,principal.workloadId,
        policy.grant_id,dispatchNow,dispatchNow,dispatchNow,dispatchNow,principal.agentId),
      db.prepare(
        `UPDATE agent_tasks SET status='dispatched',current_dispatch_id=?,updated_at_epoch_seconds=?
         WHERE task_id=? AND status='policy_checked'
           AND EXISTS (SELECT 1 FROM agent_task_dispatches WHERE dispatch_id=? AND task_id=? AND status='issued')
           AND changes()=1`,
      ).bind(dispatchId,dispatchNow,row.task_id,dispatchId,row.task_id),
      db.prepare(
        `INSERT INTO agent_task_events
         (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,
          evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,'policy_checked','dispatched','workload_dispatch_issued','agent',?,?,?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND status='dispatched' AND current_dispatch_id=?)
           AND changes()=1`,
      ).bind(dispatchEventId,row.task_id,principal.workloadId,dispatchHash,dispatchDetails,
        input.idempotencyKey+":dispatch-event",dispatchNow,row.task_id,dispatchId),
      db.prepare(
        `INSERT INTO agent_mission_aggregate_reconciliation_queue
         (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
         SELECT mission_id,tenant_id,'task_dispatch',? FROM agent_tasks
         WHERE task_id=? AND status='dispatched' AND changes()=1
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
      ).bind(dispatchNow,row.task_id),
    ]);
    if (!Array.isArray(batch) || batch.length !== 6 ||
        batch.some(result => result.success !== true) ||
        batch.some(result => (result.meta?.changes ?? 0) !== 1)) {
      return { status: "conflict" };
    }
  } catch {
    return { status: "conflict" };
  }

  return { status: "dispatched", dispatchId, expiresAtEpochSeconds: expiresAt };
  } catch {
    return { status: "conflict" };
  }
}
