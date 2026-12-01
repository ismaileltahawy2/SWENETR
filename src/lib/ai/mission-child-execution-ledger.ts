import type { D1Database } from "@cloudflare/workers-types";
import { snapshotPlainData } from "./plain-data-snapshot";
import { isValidAiTaskTimestamp } from "./task-timestamp";

type Database = Pick<D1Database, "prepare">;

export type MissionChildExecutionClaimResult =
  | {
      accepted: true;
      executable: false;
      executionId: string;
      dispatchId: string;
      taskId: string;
      workerId: string;
      leaseExpiresAt: string;
      phase: "reserved";
    }
  | {
      accepted: false;
      executable: false;
      reason: "invalid_input" | "dispatch_unavailable" | "execution_already_claimed" | "persistence_failed";
    };

export type MissionChildExecutionStartResult =
  | { accepted: true; executable: false; executionId: string; phase: "running" }
  | { accepted: false; executable: false; reason: "invalid_input" | "lease_not_owned" | "persistence_failed" };

export type MissionChildExecutionSettlementResult =
  | {
      accepted: true;
      executable: false;
      executionId: string;
      status: "completed" | "failed" | "expired";
      phase: "completed" | "failed" | "expired_before_start" | "outcome_unknown";
    }
  | { accepted: false; executable: false; reason: "invalid_input" | "lease_not_owned" | "invalid_transition" | "persistence_failed" };

/**
 * Reserves the sole execution lease for a durable dispatch receipt.
 * This is a reservation only: it does not start or invoke a handler.
 */
export async function claimMissionChildExecutionLease(
  db: Database,
  input: {
    executionId: string;
    dispatchId: string;
    taskId: string;
    workerId: string;
    leaseToken: string;
    startedAt: string;
    leaseExpiresAt: string;
  },
): Promise<MissionChildExecutionClaimResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const v = safe as typeof input;
  const valid = (s: unknown, max: number) => typeof s === "string" && s.trim().length > 0 && s.length <= max;
  if (!valid(v.executionId,200) || !valid(v.dispatchId,200) || !valid(v.taskId,128) ||
      !valid(v.workerId,128) || !valid(v.leaseToken,256) || v.leaseToken.length < 16 ||
      !isValidAiTaskTimestamp(v.startedAt) || !isValidAiTaskTimestamp(v.leaseExpiresAt) ||
      Date.parse(v.startedAt) >= Date.parse(v.leaseExpiresAt)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  try {
    const result = await db.prepare(
      `INSERT INTO ai_mission_child_execution_leases
        (execution_id,dispatch_id,task_id,worker_id,lease_token,lease_expires_at,started_at,status)
       SELECT ?,dispatch.dispatch_id,dispatch.task_id,?,?,?,?,'claimed'
       FROM ai_mission_child_dispatches dispatch
       JOIN ai_mission_child_claims claim
         ON claim.task_id=dispatch.task_id
        AND claim.parent_task_id=dispatch.parent_task_id
        AND claim.tenant_id=dispatch.tenant_id
        AND claim.principal_id=dispatch.principal_id
        AND claim.worker_id=dispatch.worker_id
        AND claim.attempt=dispatch.claim_attempt
        AND claim.task_version=dispatch.task_version-1
        AND claim.parent_version=dispatch.parent_version
       WHERE dispatch.dispatch_id=? AND dispatch.task_id=?
         AND julianday(claim.lease_expires_at)>julianday(?)
         AND julianday(?)<=julianday(claim.lease_expires_at)`,
    ).bind(
      v.executionId,v.workerId,v.leaseToken,v.leaseExpiresAt,v.startedAt,
      v.dispatchId,v.taskId,v.startedAt,v.leaseExpiresAt,
    ).run();
    if (result.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "dispatch_unavailable" };
    }
    return {
      accepted: true, executable: false, executionId: v.executionId,
      dispatchId: v.dispatchId, taskId: v.taskId, workerId: v.workerId,
      leaseExpiresAt: v.leaseExpiresAt, phase: "reserved",
    };
  } catch {
    return { accepted: false, executable: false, reason: "execution_already_claimed" };
  }
}

/**
 * Records the irreversible boundary immediately before a handler may be called.
 * A running lease that expires without a durable result is outcome_unknown and
 * must never be retried automatically.
 */
export async function startMissionChildExecution(
  db: Database,
  input: {
    executionId: string;
    workerId: string;
    leaseToken: string;
    startedAt: string;
  },
): Promise<MissionChildExecutionStartResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const v = safe as typeof input;
  if (typeof v.executionId !== "string" || !v.executionId.trim() || v.executionId.length > 200 ||
      typeof v.workerId !== "string" || !v.workerId.trim() || v.workerId.length > 128 ||
      typeof v.leaseToken !== "string" || v.leaseToken.length < 16 || v.leaseToken.length > 256 ||
      !isValidAiTaskTimestamp(v.startedAt)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  try {
    const result = await db.prepare(
      `UPDATE ai_mission_child_execution_leases
       SET execution_phase='running',execution_started_at=?
       WHERE execution_id=? AND worker_id=? AND lease_token=?
         AND status='claimed' AND execution_phase='reserved'
         AND julianday(started_at)<=julianday(?)
         AND julianday(lease_expires_at)>julianday(?)
         AND EXISTS (
           SELECT 1
           FROM ai_mission_child_dispatches dispatch
           JOIN ai_task_runs child
             ON child.task_id=dispatch.task_id
            AND child.tenant_id=dispatch.tenant_id
            AND child.principal_kind='human'
            AND child.principal_id=dispatch.principal_id
            AND child.mode='read'
            AND child.state='dispatched'
            AND child.version=dispatch.task_version
            AND child.updated_at=dispatch.dispatched_at
            AND json_extract(child.envelope_json,'$.taskId')=child.task_id
            AND json_extract(child.envelope_json,'$.parentTaskId')=dispatch.parent_task_id
            AND json_extract(child.envelope_json,'$.tenantId')=dispatch.tenant_id
            AND json_extract(child.envelope_json,'$.principal.kind')='human'
            AND json_extract(child.envelope_json,'$.principal.id')=dispatch.principal_id
            AND json_extract(child.envelope_json,'$.mode')='read'
           JOIN ai_task_runs parent
             ON parent.task_id=dispatch.parent_task_id
            AND parent.tenant_id=dispatch.tenant_id
            AND parent.principal_kind='human'
            AND parent.principal_id=dispatch.principal_id
            AND parent.mode='read'
            AND parent.state='policy_checked'
            AND parent.version=dispatch.parent_version
            AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
            AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
            AND json_extract(parent.envelope_json,'$.tenantId')=dispatch.tenant_id
            AND json_extract(parent.envelope_json,'$.principal.kind')='human'
            AND json_extract(parent.envelope_json,'$.principal.id')=dispatch.principal_id
            AND json_extract(parent.envelope_json,'$.mode')='read'
           JOIN ai_mission_child_claims claim
             ON claim.task_id=dispatch.task_id
            AND claim.parent_task_id=dispatch.parent_task_id
            AND claim.tenant_id=dispatch.tenant_id
            AND claim.principal_id=dispatch.principal_id
            AND claim.worker_id=dispatch.worker_id
            AND claim.attempt=dispatch.claim_attempt
            AND claim.task_version=dispatch.task_version-1
            AND claim.parent_version=dispatch.parent_version
           WHERE dispatch.dispatch_id=ai_mission_child_execution_leases.dispatch_id
             AND dispatch.task_id=ai_mission_child_execution_leases.task_id
             AND julianday(dispatch.dispatched_at)<=julianday(?)
             AND julianday(claim.lease_expires_at)>julianday(?)
             AND julianday(ai_mission_child_execution_leases.lease_expires_at)<=
                 julianday(json_extract(child.envelope_json,'$.expiresAt'))
             AND julianday(ai_mission_child_execution_leases.lease_expires_at)<=
                 julianday(json_extract(parent.envelope_json,'$.expiresAt'))
         )`,
    ).bind(
      v.startedAt,v.executionId,v.workerId,v.leaseToken,v.startedAt,v.startedAt,
      v.startedAt,v.startedAt,
    ).run();
    if (result.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "lease_not_owned" };
    }
    return { accepted: true, executable: false, executionId: v.executionId, phase: "running" };
  } catch {
    return { accepted: false, executable: false, reason: "persistence_failed" };
  }
}

/**
 * Records a terminal result or an explicit recovery classification.
 * completed/failed are allowed only from running before lease expiry and only
 * after every prepared external effect has a terminal receipt or reconciliation.
 * Expiry before start is safe to classify separately; expiry after start is
 * outcome_unknown because an external side effect may already have occurred.
 */
export async function settleMissionChildExecutionLease(
  db: Database,
  input: {
    executionId: string;
    workerId: string;
    leaseToken: string;
    finishedAt: string;
    status: "completed" | "failed" | "expired_before_start" | "outcome_unknown";
    outcomeCode: string;
  },
): Promise<MissionChildExecutionSettlementResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const v = safe as typeof input;
  const valid = (s: unknown, max: number) => typeof s === "string" && s.trim().length > 0 && s.length <= max;
  if (!valid(v.executionId,200) || !valid(v.workerId,128) ||
      !valid(v.leaseToken,256) || v.leaseToken.length < 16 ||
      !valid(v.outcomeCode,128) || !isValidAiTaskTimestamp(v.finishedAt) ||
      !["completed","failed","expired_before_start","outcome_unknown"].includes(v.status)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const phase = v.status;
  const status = v.status === "completed" ? "completed" :
    v.status === "failed" ? "failed" : "expired";
  const priorPhase = v.status === "expired_before_start" ? "reserved" : "running";
  try {
    const result = await db.prepare(
      `UPDATE ai_mission_child_execution_leases
       SET status=?,execution_phase=?,finished_at=?,outcome_code=?
       WHERE execution_id=? AND worker_id=? AND lease_token=? AND status='claimed'
         AND execution_phase=?
         AND (
           (? IN ('completed','failed') AND julianday(lease_expires_at)>julianday(?))
           OR
           (? IN ('expired_before_start','outcome_unknown') AND julianday(lease_expires_at)<=julianday(?))
         )
         AND julianday(started_at)<=julianday(?)
         AND (
           (?='expired_before_start' AND execution_started_at IS NULL)
           OR (
             ?<>'expired_before_start'
             AND execution_started_at IS NOT NULL
             AND julianday(execution_started_at)<=julianday(?)
           )
         )
         AND (
           ? NOT IN ('completed','failed')
           OR NOT EXISTS (
             SELECT 1
             FROM ai_mission_child_effect_intents intent
             LEFT JOIN ai_mission_child_effect_outcomes outcome
               ON outcome.effect_id=intent.effect_id
             LEFT JOIN ai_mission_child_effect_reconciliations reconciliation
               ON reconciliation.effect_id=intent.effect_id
             WHERE intent.execution_id=ai_mission_child_execution_leases.execution_id
               AND (
                 outcome.effect_id IS NULL
                 OR (
                   outcome.outcome='outcome_unknown'
                   AND reconciliation.effect_id IS NULL
                 )
               )
           )
         )`,
    ).bind(
      status,phase,v.finishedAt,v.outcomeCode,v.executionId,v.workerId,v.leaseToken,
      priorPhase,v.status,v.finishedAt,v.status,v.finishedAt,v.finishedAt,
      v.status,v.status,v.finishedAt,v.status,
    ).run();
    if (result.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "lease_not_owned" };
    }
    return {
      accepted: true, executable: false, executionId: v.executionId,
      status: status as "completed" | "failed" | "expired", phase,
    };
  } catch {
    return { accepted: false, executable: false, reason: "invalid_transition" };
  }
}


export type MissionChildExecutionReadiness =
  | {
      accepted: true;
      executable: false;
      state: "reserved";
      executionId: string;
      dispatchId: string;
      taskId: string;
      parentTaskId: string;
      tenantId: string;
      principalId: string;
      agentId: string;
      attempt: number;
      leaseExpiresAt: string;
      nextGate: "trusted_handler_binding";
    }
  | {
      accepted: false;
      executable: false;
      reason: "invalid_input" | "execution_not_ready" | "unavailable";
    };

/**
 * Read-only bridge between the durable dispatch receipt and the execution
 * lease. Revalidates the child, parent, tenant/principal, claim attempt and
 * live reservation in one query. It deliberately returns no handler and
 * cannot advance the lease to running or invoke any agent code.
 */
export async function inspectMissionChildExecutionReadiness(
  db: Database,
  input: {
    executionId: string;
    workerId: string;
    leaseToken: string;
    inspectedAt: string;
  },
): Promise<MissionChildExecutionReadiness> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const v = safe as typeof input;
  const validText = (value: unknown, max: number) =>
    typeof value === "string" && value.trim().length > 0 && value.length <= max;
  if (!validText(v.executionId, 200) || !validText(v.workerId, 128) ||
      !validText(v.leaseToken, 256) || v.leaseToken.length < 16 ||
      !isValidAiTaskTimestamp(v.inspectedAt)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  try {
    const row = await db.prepare(
      `SELECT execution.execution_id,execution.dispatch_id,execution.task_id,
              execution.lease_expires_at,dispatch.parent_task_id,
              dispatch.tenant_id,dispatch.principal_id,dispatch.agent_id,
              dispatch.claim_attempt
       FROM ai_mission_child_execution_leases execution
       JOIN ai_mission_child_dispatches dispatch
         ON dispatch.dispatch_id=execution.dispatch_id
        AND dispatch.task_id=execution.task_id
       JOIN ai_task_runs child
         ON child.task_id=dispatch.task_id
        AND child.tenant_id=dispatch.tenant_id
        AND child.principal_kind='human'
        AND child.principal_id=dispatch.principal_id
        AND child.mode='read'
        AND child.state='dispatched'
        AND child.version=dispatch.task_version
        AND child.updated_at=dispatch.dispatched_at
        AND json_extract(child.envelope_json,'$.taskId')=child.task_id
        AND json_extract(child.envelope_json,'$.parentTaskId')=dispatch.parent_task_id
        AND json_extract(child.envelope_json,'$.tenantId')=dispatch.tenant_id
        AND json_extract(child.envelope_json,'$.principal.kind')='human'
        AND json_extract(child.envelope_json,'$.principal.id')=dispatch.principal_id
        AND json_extract(child.envelope_json,'$.mode')='read'
       JOIN ai_task_runs parent
         ON parent.task_id=dispatch.parent_task_id
        AND parent.tenant_id=dispatch.tenant_id
        AND parent.principal_kind='human'
        AND parent.principal_id=dispatch.principal_id
        AND parent.mode='read'
        AND parent.state='policy_checked'
        AND parent.version=dispatch.parent_version
        AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
        AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
        AND json_extract(parent.envelope_json,'$.tenantId')=dispatch.tenant_id
        AND json_extract(parent.envelope_json,'$.principal.kind')='human'
        AND json_extract(parent.envelope_json,'$.principal.id')=dispatch.principal_id
        AND json_extract(parent.envelope_json,'$.mode')='read'
       JOIN ai_mission_child_claims claim
         ON claim.task_id=dispatch.task_id
        AND claim.parent_task_id=dispatch.parent_task_id
        AND claim.tenant_id=dispatch.tenant_id
        AND claim.principal_id=dispatch.principal_id
        AND claim.worker_id=dispatch.worker_id
        AND claim.attempt=dispatch.claim_attempt
        AND claim.task_version=dispatch.task_version-1
        AND claim.parent_version=dispatch.parent_version
       WHERE execution.execution_id=? AND execution.worker_id=?
         AND execution.lease_token=? AND execution.status='claimed'
         AND execution.execution_phase='reserved'
         AND julianday(execution.started_at)<=julianday(?)
         AND julianday(execution.lease_expires_at)>julianday(?)
         AND julianday(execution.lease_expires_at)<=julianday(json_extract(child.envelope_json,'$.expiresAt'))
         AND julianday(execution.lease_expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
         AND julianday(claim.lease_expires_at)>julianday(?)
         AND julianday(dispatch.dispatched_at)<=julianday(?)`,
    ).bind(
      v.executionId,v.workerId,v.leaseToken,
      v.inspectedAt,v.inspectedAt,v.inspectedAt,v.inspectedAt,
    ).first<{
      execution_id: string;
      dispatch_id: string;
      task_id: string;
      lease_expires_at: string;
      parent_task_id: string;
      tenant_id: string;
      principal_id: string;
      agent_id: string;
      claim_attempt: number;
    }>();
    if (!row) {
      return { accepted: false, executable: false, reason: "execution_not_ready" };
    }
    return {
      accepted: true,
      executable: false,
      state: "reserved",
      executionId: row.execution_id,
      dispatchId: row.dispatch_id,
      taskId: row.task_id,
      parentTaskId: row.parent_task_id,
      tenantId: row.tenant_id,
      principalId: row.principal_id,
      agentId: row.agent_id,
      attempt: row.claim_attempt,
      leaseExpiresAt: row.lease_expires_at,
      nextGate: "trusted_handler_binding",
    };
  } catch {
    return { accepted: false, executable: false, reason: "unavailable" };
  }
}
