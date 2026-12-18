/**
 * Server-only expired-lease recovery.
 *
 * A worker that expired before execution began is marked expired. If execution
 * had started, its outcome is unknown and the task is quarantined for human
 * review. This primitive never redispatches or repeats a task.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { syncAgentMissionAggregateForTask } from "./sync-agent-mission-aggregate.server";

export interface RecoverExpiredAgentTaskInput {
  readonly taskId: string;
  readonly leaseId: string;
  readonly idempotencyKey: string;
}

export type RecoverExpiredAgentTaskResult =
  | { readonly status: "expired" | "needs_human_review"; readonly missionAggregateSync: "updated" | "unchanged" | "pending" }
  | { readonly status: "not_recoverable" | "invalid_request" };

interface RecoveryRow {
  readonly mission_id: string;
  readonly task_tenant_id: string;
  readonly mission_tenant_id: string;
  readonly task_status: string;
  readonly current_lease_id: string | null;
  readonly lease_expires_at: number;
  readonly released_at: number | null;
  readonly dispatch_id: string;
  readonly workload_id: string;
}

export async function recoverExpiredAgentTask(
  db: D1Database,
  input: RecoverExpiredAgentTaskInput,
): Promise<RecoverExpiredAgentTaskResult> {
  if (!input ||
    ![input.taskId,input.leaseId,input.idempotencyKey].every(v => typeof v === "string" && v.trim().length > 0)
  ) return { status: "invalid_request" };

  try {
    const now = Math.floor(Date.now()/1000);
    const row = await db.prepare(
      `SELECT t.mission_id,t.tenant_id AS task_tenant_id,m.tenant_id AS mission_tenant_id,
        t.status AS task_status,t.current_lease_id,l.expires_at_epoch_seconds AS lease_expires_at,
        l.released_at_epoch_seconds AS released_at,l.dispatch_id,l.workload_id
       FROM agent_tasks t
       JOIN agent_missions m ON m.mission_id=t.mission_id
       JOIN agent_task_leases l ON l.task_id=t.task_id
       WHERE t.task_id=? AND l.lease_id=? LIMIT 1`,
    ).bind(input.taskId,input.leaseId).first<RecoveryRow>();

    if (!row || row.task_tenant_id !== row.mission_tenant_id ||
      !["claimed","running"].includes(row.task_status) ||
      row.current_lease_id !== input.leaseId || row.released_at !== null ||
      row.lease_expires_at > now
    ) return { status: "not_recoverable" };

    const nextStatus = row.task_status === "claimed" ? "expired" : "needs_human_review";
    const reason = row.task_status === "claimed"
      ? "lease_expired_before_execution"
      : "lease_expired_outcome_unknown";
    const eventId = crypto.randomUUID();
    const details = JSON.stringify({
      leaseId: input.leaseId,
      dispatchId: row.dispatch_id,
      workloadId: row.workload_id,
      leaseExpiredAtEpochSeconds: row.lease_expires_at,
      recoveredAtEpochSeconds: now,
      retryPermitted: false,
    });
    const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(details));
    const evidenceSha256 = Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");

    const batch = await db.batch([
      db.prepare(
        `UPDATE agent_tasks SET status=?,updated_at_epoch_seconds=?
         WHERE task_id=? AND mission_id=? AND tenant_id=?
           AND status=? AND current_lease_id=?
           AND EXISTS (SELECT 1 FROM agent_missions m
             WHERE m.mission_id=agent_tasks.mission_id AND m.tenant_id=agent_tasks.tenant_id)
           AND EXISTS (SELECT 1 FROM agent_task_leases WHERE lease_id=? AND task_id=?
             AND released_at_epoch_seconds IS NULL AND expires_at_epoch_seconds<=?)`,
      ).bind(nextStatus,now,input.taskId,row.mission_id,row.task_tenant_id,row.task_status,
        input.leaseId,input.leaseId,input.taskId,now),
      db.prepare(
        `UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason=?
         WHERE lease_id=? AND task_id=? AND released_at_epoch_seconds IS NULL AND expires_at_epoch_seconds<=?
           AND EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND mission_id=? AND tenant_id=?
             AND current_lease_id=? AND status=?) AND changes()=1`,
      ).bind(now,reason,input.leaseId,input.taskId,now,input.taskId,row.mission_id,row.task_tenant_id,
        input.leaseId,nextStatus),
      db.prepare(
        `INSERT INTO agent_task_events
         (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,
          evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,?,?,?, 'system','lease-recovery',?,?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND mission_id=? AND tenant_id=?
           AND status=? AND current_lease_id=?)
           AND EXISTS (SELECT 1 FROM agent_task_leases WHERE lease_id=? AND released_at_epoch_seconds=?) AND changes()=1`,
      ).bind(eventId,input.taskId,row.task_status,nextStatus,reason,evidenceSha256,details,
        input.idempotencyKey,now,input.taskId,row.mission_id,row.task_tenant_id,nextStatus,
        input.leaseId,input.leaseId,now),

      db.prepare(
        `INSERT INTO agent_mission_aggregate_reconciliation_queue
         (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
         SELECT ?,?,?,? WHERE changes()=1
         ON CONFLICT(mission_id) DO UPDATE SET
           tenant_id=excluded.tenant_id,
           request_revision=agent_mission_aggregate_reconciliation_queue.request_revision+1,
           reason_code=excluded.reason_code,
           last_attempt_at_epoch_seconds=NULL,
           last_error_code=NULL,
           requested_at_epoch_seconds=MIN(
             agent_mission_aggregate_reconciliation_queue.requested_at_epoch_seconds,
             excluded.requested_at_epoch_seconds
           )`,
      ).bind(row.mission_id,row.task_tenant_id,"expired_lease_recovery",now),
    ]);

    if (!Array.isArray(batch) || batch.length!==4 ||
      batch.some(r => r.success !== true) || batch.some((r,index) => index < 3 && (r.meta?.changes ?? 0) !== 1) ||
      (batch[3].meta?.changes ?? 0) !== 1) {
      return { status: "not_recoverable" };
    }
    const aggregate = await syncAgentMissionAggregateForTask(db,input.taskId);
    return {
      status: nextStatus,
      missionAggregateSync: aggregate.status==="updated" || aggregate.status==="unchanged"
        ? aggregate.status
        : "pending",
    };
  } catch {
    return { status: "not_recoverable" };
  }
}
