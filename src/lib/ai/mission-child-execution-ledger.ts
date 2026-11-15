import type { D1Database } from "@cloudflare/workers-types";
import { snapshotPlainData } from "./plain-data-snapshot";
import { isValidAiTaskTimestamp } from "./task-timestamp";

type Database = Pick<D1Database, "prepare" | "batch">;

export type MissionChildExecutionClaimResult =
  | {
      accepted: true;
      executable: false;
      executionId: string;
      dispatchId: string;
      taskId: string;
      workerId: string;
      leaseExpiresAt: string;
      status: "claimed";
    }
  | {
      accepted: false;
      executable: false;
      reason: "invalid_input" | "dispatch_unavailable" | "execution_already_claimed" | "persistence_failed";
    };

export type MissionChildExecutionSettlementResult =
  | { accepted: true; executable: false; executionId: string; status: "completed" | "failed" | "expired" }
  | { accepted: false; executable: false; reason: "invalid_input" | "lease_not_owned" | "invalid_transition" | "persistence_failed" };

/**
 * Acquires the one permitted execution lease for a durable dispatch receipt.
 * Unique dispatch_id/task_id constraints enforce at-most-one claimant.
 * This records ownership only and never calls an agent handler.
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
      leaseExpiresAt: v.leaseExpiresAt, status: "claimed",
    };
  } catch {
    return { accepted: false, executable: false, reason: "execution_already_claimed" };
  }
}

/**
 * Closes the one execution lease exactly once. No automatic retry is issued:
 * an expired/failed attempt requires an explicit future policy decision.
 */
export async function settleMissionChildExecutionLease(
  db: Database,
  input: {
    executionId: string;
    workerId: string;
    leaseToken: string;
    finishedAt: string;
    status: "completed" | "failed" | "expired";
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
      !["completed","failed","expired"].includes(v.status)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  try {
    const result = await db.prepare(
      `UPDATE ai_mission_child_execution_leases
       SET status=?,finished_at=?,outcome_code=?
       WHERE execution_id=? AND worker_id=? AND lease_token=? AND status='claimed'
         AND julianday(finished_at) IS NULL
         AND (
           (?='expired' AND julianday(lease_expires_at)<=julianday(?))
           OR
           (? IN ('completed','failed') AND julianday(lease_expires_at)>julianday(?))
         )
         AND julianday(started_at)<=julianday(?)`,
    ).bind(
      v.status,v.finishedAt,v.outcomeCode,v.executionId,v.workerId,v.leaseToken,
      v.status,v.finishedAt,v.status,v.finishedAt,v.finishedAt,
    ).run();
    if (result.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "lease_not_owned" };
    }
    return {
      accepted: true, executable: false, executionId: v.executionId,
      status: v.status,
    };
  } catch {
    return { accepted: false, executable: false, reason: "persistence_failed" };
  }
}
