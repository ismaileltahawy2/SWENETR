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
       SELECT ?,dispatch_id,task_id,?,?,?,?,'claimed'
       FROM ai_mission_child_dispatches
       WHERE dispatch_id=? AND task_id=?`,
    ).bind(
      v.executionId,v.workerId,v.leaseToken,v.leaseExpiresAt,v.startedAt,
      v.dispatchId,v.taskId,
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
       SET execution_phase='running'
       WHERE execution_id=? AND worker_id=? AND lease_token=?
         AND status='claimed' AND execution_phase='reserved'
         AND julianday(started_at)<=julianday(?)
         AND julianday(lease_expires_at)>julianday(?)`,
    ).bind(v.executionId,v.workerId,v.leaseToken,v.startedAt,v.startedAt).run();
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
 * completed/failed are allowed only from running before lease expiry.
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
         AND julianday(started_at)<=julianday(?)`,
    ).bind(
      status,phase,v.finishedAt,v.outcomeCode,v.executionId,v.workerId,v.leaseToken,
      priorPhase,v.status,v.finishedAt,v.status,v.finishedAt,v.finishedAt,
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
