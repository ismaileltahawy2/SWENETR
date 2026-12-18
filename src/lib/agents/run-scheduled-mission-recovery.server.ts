/**
 * Internal scheduled recovery coordinator.
 *
 * Candidate work is selected globally across tenants by oldest expiry, so one
 * high-volume tenant cannot monopolize the bounded batch. Tenant IDs and task
 * identifiers come only from persisted D1 rows, never from a request.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { recoverExpiredAgentDispatch } from "./recover-expired-agent-dispatch.server";
import { recoverExpiredAgentTask } from "./recover-expired-agent-task.server";
import { reconcilePendingAgentMissionAggregates } from "./reconcile-pending-agent-mission-aggregates.server";

export interface ScheduledMissionRecoverySummary {
  examined: number;
  dispatchesExpired: number;
  leasesExpired: number;
  tasksQuarantinedForReview: number;
  conflicts: number;
  /** Tasks whose terminal transition succeeded but parent aggregate reconciliation remains pending. */
  aggregateSyncPending: number;
  aggregateQueueExamined: number;
  aggregateQueueReconciled: number;
  aggregateQueueConflicts: number;
  aggregateQueuePending: number;
  tenantsExamined: number;
}

interface ExpiredWorkCandidate {
  readonly kind: "dispatch" | "lease";
  readonly task_id: string;
  readonly target_id: string;
  readonly tenant_id: string;
  readonly task_tenant_id: string;
}

export async function runScheduledMissionRecovery(
  db: D1Database,
  maxRecoveries = 25,
): Promise<ScheduledMissionRecoverySummary> {
  if (!Number.isSafeInteger(maxRecoveries) || maxRecoveries < 1 || maxRecoveries > 25) {
    throw new TypeError("maxRecoveries must be between 1 and 25");
  }

  const now=Math.floor(Date.now()/1000);
  const candidates=await db.prepare(
    `SELECT kind,task_id,target_id,tenant_id,task_tenant_id FROM (
       SELECT 'dispatch' AS kind,task.task_id AS task_id,
         dispatch.dispatch_id AS target_id,mission.tenant_id AS tenant_id,
         task.tenant_id AS task_tenant_id,
         dispatch.expires_at_epoch_seconds AS expires_at
       FROM agent_task_dispatches dispatch
       JOIN agent_tasks task ON task.task_id=dispatch.task_id
       JOIN agent_missions mission ON mission.mission_id=task.mission_id
       WHERE task.status='dispatched'
         AND task.current_dispatch_id=dispatch.dispatch_id
         AND dispatch.status='issued'
         AND dispatch.expires_at_epoch_seconds<=?
       UNION ALL
       SELECT 'lease' AS kind,task.task_id AS task_id,
         lease.lease_id AS target_id,mission.tenant_id AS tenant_id,
         task.tenant_id AS task_tenant_id,
         lease.expires_at_epoch_seconds AS expires_at
       FROM agent_task_leases lease
       JOIN agent_tasks task ON task.task_id=lease.task_id
       JOIN agent_missions mission ON mission.mission_id=task.mission_id
       WHERE task.status IN ('claimed','running')
         AND task.current_lease_id=lease.lease_id
         AND lease.released_at_epoch_seconds IS NULL
         AND lease.expires_at_epoch_seconds<=?
     )
     ORDER BY expires_at,task_id,kind
     LIMIT ?`,
  ).bind(now,now,maxRecoveries).all<ExpiredWorkCandidate>();
  if (candidates.success !== true || !Array.isArray(candidates.results)) {
    throw new Error("Scheduled mission recovery candidate selection was not confirmed by D1.");
  }

  if (candidates.results.some(candidate=>candidate.task_tenant_id!==candidate.tenant_id)) {
    throw new Error("Scheduled mission recovery found inconsistent task ownership.");
  }

  const summary: ScheduledMissionRecoverySummary = {
    examined:(candidates.results??[]).length,
    dispatchesExpired:0,leasesExpired:0,tasksQuarantinedForReview:0,conflicts:0,aggregateSyncPending:0,
    aggregateQueueExamined:0,aggregateQueueReconciled:0,aggregateQueueConflicts:0,aggregateQueuePending:0,
    tenantsExamined:new Set((candidates.results??[]).map(candidate=>candidate.tenant_id)).size,
  };

  for(const candidate of candidates.results??[]) {
    if(candidate.kind==="dispatch") {
      const result=await recoverExpiredAgentDispatch(db,{
        taskId:candidate.task_id,
        dispatchId:candidate.target_id,
        idempotencyKey:"scheduled-recovery:dispatch:"+candidate.target_id,
      });
      if(result.status==="expired") {
        summary.dispatchesExpired+=1;
        if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;
      } else summary.conflicts+=1;
      continue;
    }

    const result=await recoverExpiredAgentTask(db,{
      taskId:candidate.task_id,
      leaseId:candidate.target_id,
      idempotencyKey:"scheduled-recovery:lease:"+candidate.target_id,
    });
    if(result.status==="expired") {
      summary.leasesExpired+=1;
      if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;
    } else if(result.status==="needs_human_review") {
      summary.tasksQuarantinedForReview+=1;
      if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;
    } else summary.conflicts+=1;
  }
  const aggregateQueue = await reconcilePendingAgentMissionAggregates(db,{
    maxItems:maxRecoveries,
  });
  summary.aggregateQueueExamined=aggregateQueue.examined;
  summary.aggregateQueueReconciled=aggregateQueue.reconciled;
  summary.aggregateQueueConflicts=aggregateQueue.conflicts;
  summary.aggregateQueuePending=aggregateQueue.pending;
  return summary;
}
