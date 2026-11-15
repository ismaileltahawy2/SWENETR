import type { D1Database } from "@cloudflare/workers-types";
import { snapshotPlainData } from "./plain-data-snapshot";
import { isValidAiTaskTimestamp } from "./task-timestamp";

type Database = Pick<D1Database, "prepare" | "batch">;

export type MissionChildDispatchCommitResult =
  | {
      accepted: true;
      executable: false;
      taskId: string;
      parentTaskId: string;
      dispatchId: string;
      agentId: string;
      attempt: number;
      taskVersion: number;
      parentVersion: number;
      state: "dispatched";
      repeated: false;
    }
  | {
      accepted: false;
      executable: false;
      reason: "invalid_input" | "authorization_evidence_invalid" | "claim_not_owned" | "dispatch_conflict" | "persistence_failed";
    };

/**
 * Atomically commits the one-time dispatch receipt, task state transition and
 * append-only state event. This records dispatch authorization; it does not
 * invoke an agent handler. Handler execution remains a separate gated phase.
 */
export async function commitAuthorizedMissionChildDispatch(
  db: Database,
  input: {
    taskId: string;
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    workerId: string;
    leaseToken: string;
    expectedTaskVersion: number;
    expectedParentVersion: number;
    attempt: number;
    agentId: string;
    authorizationCheckedAt: string;
    dispatchedAt: string;
  },
): Promise<MissionChildDispatchCommitResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const value = safe as typeof input;
  const validText = (v: unknown, max: number) =>
    typeof v === "string" && v.trim().length > 0 && v.length <= max;
  if (!validText(value.taskId,128) || !validText(value.parentTaskId,128) ||
      !validText(value.tenantId,128) || !validText(value.principalId,128) ||
      !validText(value.workerId,128) || !validText(value.leaseToken,256) ||
      value.leaseToken.length < 16 || !validText(value.agentId,128) ||
      !Number.isSafeInteger(value.expectedTaskVersion) || value.expectedTaskVersion < 1 ||
      !Number.isSafeInteger(value.expectedParentVersion) || value.expectedParentVersion < 0 ||
      !Number.isSafeInteger(value.attempt) || value.attempt < 1 ||
      !isValidAiTaskTimestamp(value.authorizationCheckedAt) ||
      !isValidAiTaskTimestamp(value.dispatchedAt) ||
      Date.parse(value.authorizationCheckedAt) > Date.parse(value.dispatchedAt)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const nextVersion = value.expectedTaskVersion + 1;
  if (!Number.isSafeInteger(nextVersion)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const dispatchId = `ai-mission-child-dispatch:${value.taskId}:${value.attempt}`;
  try {
    const results = await db.batch([
      db.prepare(
        `UPDATE ai_task_runs
         SET state='dispatched',version=?,updated_at=?
         WHERE task_id=? AND tenant_id=? AND principal_kind='human'
           AND principal_id=? AND mode='read' AND state='policy_checked'
           AND version=? AND julianday(updated_at)<=julianday(?)
           AND json_extract(envelope_json,'$.taskId')=task_id
           AND json_extract(envelope_json,'$.parentTaskId')=?
           AND json_extract(envelope_json,'$.tenantId')=?
           AND json_extract(envelope_json,'$.principal.kind')='human'
           AND json_extract(envelope_json,'$.principal.id')=?
           AND json_extract(envelope_json,'$.mode')='read'
           AND julianday(?)<=julianday(json_extract(envelope_json,'$.expiresAt'))
           AND EXISTS (
             SELECT 1 FROM ai_task_state_events prior
             WHERE prior.task_id=ai_task_runs.task_id
               AND prior.version=? AND prior.to_state='policy_checked'
               AND julianday(prior.occurred_at)<=julianday(?)
           )
           AND EXISTS (
             SELECT 1 FROM ai_mission_child_claims claim
             JOIN ai_mission_child_links link
               ON link.child_task_id=claim.task_id
              AND link.parent_task_id=claim.parent_task_id
              AND link.tenant_id=claim.tenant_id
              AND link.principal_id=claim.principal_id
             JOIN ai_task_runs parent
               ON parent.task_id=claim.parent_task_id
              AND parent.tenant_id=claim.tenant_id
              AND parent.principal_kind='human'
              AND parent.principal_id=claim.principal_id
              AND parent.mode='read' AND parent.state='policy_checked'
              AND parent.version=claim.parent_version
              AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
              AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
              AND json_extract(parent.envelope_json,'$.tenantId')=claim.tenant_id
              AND json_extract(parent.envelope_json,'$.principal.kind')='human'
              AND json_extract(parent.envelope_json,'$.principal.id')=claim.principal_id
              AND json_extract(parent.envelope_json,'$.mode')='read'
              AND julianday(parent.updated_at)<=julianday(?)
              AND julianday(?)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
             WHERE claim.task_id=ai_task_runs.task_id
               AND claim.parent_task_id=? AND claim.tenant_id=?
               AND claim.principal_id=? AND claim.worker_id=?
               AND claim.lease_token=? AND claim.attempt=?
               AND claim.task_version=? AND claim.parent_version=?
               AND julianday(claim.lease_expires_at)>julianday(?)
               AND julianday(claim.lease_expires_at)<=julianday(json_extract(ai_task_runs.envelope_json,'$.expiresAt'))
           )`,
      ).bind(
        nextVersion,value.dispatchedAt,value.taskId,value.tenantId,value.principalId,
        value.expectedTaskVersion,value.dispatchedAt,value.parentTaskId,value.tenantId,
        value.principalId,value.dispatchedAt,value.expectedTaskVersion,value.dispatchedAt,
        value.dispatchedAt,value.dispatchedAt,
        value.parentTaskId,value.tenantId,value.principalId,value.workerId,value.leaseToken,
        value.attempt,value.expectedTaskVersion,value.expectedParentVersion,value.dispatchedAt,
      ),
      db.prepare(
        `INSERT INTO ai_mission_child_dispatches
          (dispatch_id,task_id,parent_task_id,tenant_id,principal_id,worker_id,
           claim_attempt,task_version,parent_version,agent_id,authorization_checked_at,dispatched_at)
         SELECT ?,task_id,?,?,?,?,?,?,?,?,?,?
         FROM ai_task_runs
         WHERE task_id=? AND state='dispatched' AND version=? AND updated_at=?`,
      ).bind(
        dispatchId,value.parentTaskId,value.tenantId,value.principalId,value.workerId,
        value.attempt,nextVersion,value.expectedParentVersion,value.agentId,
        value.authorizationCheckedAt,value.dispatchedAt,value.taskId,nextVersion,value.dispatchedAt,
      ),
      db.prepare(
        `INSERT INTO ai_task_state_events
          (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
         SELECT ?,task_id,?,'policy_checked','dispatched','system',
                'mission-child-dispatch-ledger','final_authorization_dispatched',?
         FROM ai_task_runs
         WHERE task_id=? AND state='dispatched' AND version=? AND updated_at=?
           AND EXISTS (
             SELECT 1 FROM ai_mission_child_dispatches receipt
             WHERE receipt.dispatch_id=? AND receipt.task_id=ai_task_runs.task_id
               AND receipt.task_version=ai_task_runs.version
           )`,
      ).bind(
        `ai-task-event:${value.taskId}:${nextVersion}`,nextVersion,value.dispatchedAt,
        value.taskId,nextVersion,value.dispatchedAt,dispatchId,
      ),
    ]);
    if (results[0]?.meta.changes !== 1 ||
        results[1]?.meta.changes !== 1 ||
        results[2]?.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "claim_not_owned" };
    }
    return {
      accepted: true, executable: false, taskId: value.taskId,
      parentTaskId: value.parentTaskId, dispatchId, agentId: value.agentId,
      attempt: value.attempt, taskVersion: nextVersion,
      parentVersion: value.expectedParentVersion, state: "dispatched", repeated: false,
    };
  } catch {
    return { accepted: false, executable: false, reason: "dispatch_conflict" };
  }
}
