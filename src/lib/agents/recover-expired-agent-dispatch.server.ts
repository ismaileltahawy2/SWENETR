/**
 * Server-only recovery for dispatches that expired before any worker claimed
 * them. It never re-dispatches; the task is closed as expired for an explicit
 * later mission revision or human decision.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { syncAgentMissionAggregateForTask } from "./sync-agent-mission-aggregate.server";

export interface RecoverExpiredDispatchInput {
  readonly taskId: string;
  readonly dispatchId: string;
  readonly idempotencyKey: string;
}

export type RecoverExpiredDispatchResult =
  | { readonly status: "expired"; readonly missionAggregateSync: "updated" | "unchanged" | "pending" }
  | { readonly status: "not_recoverable" | "invalid_request" };

export async function recoverExpiredAgentDispatch(
  db: D1Database,
  input: RecoverExpiredDispatchInput,
): Promise<RecoverExpiredDispatchResult> {
  if (!input ||
      ![input.taskId,input.dispatchId,input.idempotencyKey]
        .every(value => typeof value === "string" && value.trim().length > 0)) {
    return { status: "invalid_request" };
  }
  try {
    const now = Math.floor(Date.now()/1000);
    const row = await db.prepare(
      `SELECT t.mission_id,t.tenant_id AS task_tenant_id,m.tenant_id AS mission_tenant_id,
        t.status AS task_status,t.current_dispatch_id,d.status AS dispatch_status,
        d.expires_at_epoch_seconds
       FROM agent_tasks t
       JOIN agent_missions m ON m.mission_id=t.mission_id
       JOIN agent_task_dispatches d ON d.task_id=t.task_id
       WHERE t.task_id=? AND d.dispatch_id=? LIMIT 1`,
    ).bind(input.taskId,input.dispatchId).first<{
      mission_id:string; task_tenant_id:string; mission_tenant_id:string;
      task_status:string; current_dispatch_id:string|null; dispatch_status:string;
      expires_at_epoch_seconds:number;
    }>();
    if (!row || row.task_tenant_id !== row.mission_tenant_id ||
        row.task_status !== "dispatched" || row.current_dispatch_id !== input.dispatchId ||
        row.dispatch_status !== "issued" || row.expires_at_epoch_seconds > now) {
      return { status: "not_recoverable" };
    }

    const eventId = crypto.randomUUID();
    const details = JSON.stringify({
      dispatchId: input.dispatchId,
      dispatchExpiredAtEpochSeconds: row.expires_at_epoch_seconds,
      recoveredAtEpochSeconds: now,
      retryPermitted: false,
    });
    const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(details));
    const evidenceSha256 = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
    const batch = await db.batch([
      db.prepare(
        `UPDATE agent_tasks SET status='expired',updated_at_epoch_seconds=?
         WHERE task_id=? AND mission_id=? AND tenant_id=?
           AND status='dispatched' AND current_dispatch_id=?
           AND EXISTS (SELECT 1 FROM agent_missions m
             WHERE m.mission_id=agent_tasks.mission_id AND m.tenant_id=agent_tasks.tenant_id)
           AND EXISTS (SELECT 1 FROM agent_task_dispatches WHERE dispatch_id=? AND task_id=?
             AND status='issued' AND expires_at_epoch_seconds<=?)`,
      ).bind(now,input.taskId,row.mission_id,row.task_tenant_id,input.dispatchId,input.dispatchId,input.taskId,now),
      db.prepare(
        `UPDATE agent_task_dispatches SET status='expired'
         WHERE dispatch_id=? AND task_id=? AND status='issued' AND expires_at_epoch_seconds<=?
           AND EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND mission_id=? AND tenant_id=?
             AND status='expired' AND current_dispatch_id=?) AND changes()=1`,
      ).bind(input.dispatchId,input.taskId,now,input.taskId,row.mission_id,row.task_tenant_id,input.dispatchId),
      db.prepare(
        `INSERT INTO agent_task_events
         (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,
          evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,'dispatched','expired','dispatch_expired_before_claim','system','dispatch-recovery',?,?,?,?
         WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE task_id=? AND mission_id=? AND tenant_id=? AND status='expired')
           AND EXISTS (SELECT 1 FROM agent_task_dispatches WHERE dispatch_id=? AND task_id=? AND status='expired')
           AND changes()=1`,
      ).bind(eventId,input.taskId,evidenceSha256,details,input.idempotencyKey,now,
        input.taskId,row.mission_id,row.task_tenant_id,input.dispatchId,input.taskId),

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
      ).bind(row.mission_id,row.task_tenant_id,"expired_dispatch_recovery",now),
    ]);
    if (!Array.isArray(batch) || batch.length!==4 ||
        batch.some(result=>result.success!==true) ||
        batch.some((result,index)=>index < 3 && (result.meta?.changes??0)!==1) ||
        (batch[3].meta?.changes??0)!==1) return { status: "not_recoverable" };
    const aggregate = await syncAgentMissionAggregateForTask(db,input.taskId);
    return { status: "expired", missionAggregateSync: aggregate.status==="updated" || aggregate.status==="unchanged" ? aggregate.status : "pending" };
  } catch {
    return { status: "not_recoverable" };
  }
}
