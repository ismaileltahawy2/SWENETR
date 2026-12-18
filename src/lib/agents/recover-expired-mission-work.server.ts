/**
 * Bounded, tenant-scoped recovery sweep for expired mission dispatches and
 * worker leases. This service only closes stale execution authority; it never
 * redispatches, retries, resumes or executes work.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { recoverExpiredAgentDispatch } from "./recover-expired-agent-dispatch.server";
import { recoverExpiredAgentTask } from "./recover-expired-agent-task.server";

export interface VerifiedMissionRecoveryPrincipal {
  readonly authenticated: true;
  readonly tenantId: string;
  /** Set only by server-side scheduler authorization. */
  readonly canRecoverTenantMissions: boolean;
}

export interface RecoverExpiredMissionWorkInput {
  readonly maxRecoveries: number;
}

export interface MissionRecoverySummary {
examined: number;
  dispatchesExpired: number;
  leasesExpired: number;
  tasksQuarantinedForReview: number;
  conflicts: number;
  /** Tasks whose terminal transition succeeded but parent aggregate reconciliation remains pending. */
  aggregateSyncPending: number;
}

export type RecoverExpiredMissionWorkResult =
  | { readonly status: "recovered"; readonly summary: MissionRecoverySummary }
  | { readonly status: "not_authorized" | "invalid_request" };

export async function recoverExpiredMissionWork(
  db: D1Database,
  principal: VerifiedMissionRecoveryPrincipal,
  input: RecoverExpiredMissionWorkInput,
): Promise<RecoverExpiredMissionWorkResult> {
  if (!principal || principal.authenticated !== true ||
      typeof principal.tenantId !== "string" || principal.tenantId.trim() === "" ||
      principal.canRecoverTenantMissions !== true) {
    return {status:"not_authorized"};
  }
  if (!input || !Number.isSafeInteger(input.maxRecoveries) ||
      input.maxRecoveries < 1 || input.maxRecoveries > 25) {
    return {status:"invalid_request"};
  }

  const now=Math.floor(Date.now()/1000);
  const dispatchRows=await db.prepare(
    `SELECT task.task_id,task.tenant_id AS task_tenant_id,mission.tenant_id AS mission_tenant_id,dispatch.dispatch_id
     FROM agent_task_dispatches dispatch
     JOIN agent_tasks task ON task.task_id=dispatch.task_id
     JOIN agent_missions mission ON mission.mission_id=task.mission_id
     WHERE mission.tenant_id=? AND task.status='dispatched'
       AND task.current_dispatch_id=dispatch.dispatch_id
       AND dispatch.status='issued' AND dispatch.expires_at_epoch_seconds<=?
     ORDER BY dispatch.expires_at_epoch_seconds,dispatch.dispatch_id
     LIMIT ?`,
  ).bind(principal.tenantId,now,input.maxRecoveries).all<{task_id:string;dispatch_id:string;task_tenant_id:string;mission_tenant_id:string}>();
  if (dispatchRows.success !== true || !Array.isArray(dispatchRows.results)) {
    throw new Error("Tenant mission recovery dispatch selection was not confirmed by D1.");
  }

  if (dispatchRows.results.some(row=>row.task_tenant_id!==row.mission_tenant_id)) {
    throw new Error("Tenant mission recovery found inconsistent task ownership.");
  }
  const remaining=input.maxRecoveries-dispatchRows.results.length;
  const leaseRows=remaining>0?await db.prepare(
    `SELECT task.task_id,lease.lease_id,task.status,task.tenant_id AS task_tenant_id,mission.tenant_id AS mission_tenant_id
     FROM agent_task_leases lease
     JOIN agent_tasks task ON task.task_id=lease.task_id
     JOIN agent_missions mission ON mission.mission_id=task.mission_id
     WHERE mission.tenant_id=? AND task.status IN ('claimed','running')
       AND task.current_lease_id=lease.lease_id
       AND lease.released_at_epoch_seconds IS NULL
       AND lease.expires_at_epoch_seconds<=?
     ORDER BY lease.expires_at_epoch_seconds,lease.lease_id
     LIMIT ?`,
  ).bind(principal.tenantId,now,remaining).all<{task_id:string;lease_id:string;status:string;task_tenant_id:string;mission_tenant_id:string}>():null;
  if (leaseRows && (leaseRows.success !== true || !Array.isArray(leaseRows.results))) {
    throw new Error("Tenant mission recovery lease selection was not confirmed by D1.");
  }

  if (leaseRows?.results?.some(row=>row.task_tenant_id!==row.mission_tenant_id)) {
    throw new Error("Tenant mission recovery found inconsistent lease ownership.");
  }

  const summary:MissionRecoverySummary={
    examined:(dispatchRows.results??[]).length+(leaseRows?.results??[]).length,
    dispatchesExpired:0,leasesExpired:0,tasksQuarantinedForReview:0,conflicts:0,aggregateSyncPending:0,
  };

  for(const row of dispatchRows.results??[]) {
    const result=await recoverExpiredAgentDispatch(db,{
      taskId:row.task_id,dispatchId:row.dispatch_id,
      idempotencyKey:"mission-recovery:dispatch:"+row.dispatch_id,
    });
    if(result.status==="expired") {
      summary.dispatchesExpired+=1;
      if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;
    } else summary.conflicts+=1;
  }

  for(const row of leaseRows?.results??[]) {
    const result=await recoverExpiredAgentTask(db,{
      taskId:row.task_id,leaseId:row.lease_id,
      idempotencyKey:"mission-recovery:lease:"+row.lease_id,
    });
    if(result.status==="expired") {
      summary.leasesExpired+=1;
      if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;
    } else if(result.status==="needs_human_review") {
      summary.tasksQuarantinedForReview+=1;
      if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;
    } else summary.conflicts+=1;
  }
  return {status:"recovered",summary};
}
