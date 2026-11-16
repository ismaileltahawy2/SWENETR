/**
 * Internal scheduled recovery coordinator.
 *
 * Tenant IDs are enumerated from persisted expired work, never from a request.
 * The global cap applies across all tenants in one scheduled invocation.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { recoverExpiredMissionWork } from "./recover-expired-mission-work.server";

export interface ScheduledMissionRecoverySummary {
  readonly tenantsExamined: number;
  readonly examined: number;
  readonly dispatchesExpired: number;
  readonly leasesExpired: number;
  readonly tasksQuarantinedForReview: number;
  readonly conflicts: number;
}

export async function runScheduledMissionRecovery(
  db: D1Database,
  maxRecoveries = 25,
): Promise<ScheduledMissionRecoverySummary> {
  if (!Number.isSafeInteger(maxRecoveries) || maxRecoveries < 1 || maxRecoveries > 25) {
    throw new TypeError("maxRecoveries must be between 1 and 25");
  }

  const tenants = await db.prepare(
    `SELECT DISTINCT mission.tenant_id
     FROM agent_missions mission
     JOIN agent_tasks task ON task.mission_id=mission.mission_id
     LEFT JOIN agent_task_dispatches dispatch
       ON dispatch.dispatch_id=task.current_dispatch_id AND dispatch.task_id=task.task_id
     LEFT JOIN agent_task_leases lease
       ON lease.lease_id=task.current_lease_id AND lease.task_id=task.task_id
     WHERE (task.status='dispatched' AND dispatch.status='issued'
              AND dispatch.expires_at_epoch_seconds<=?)
        OR (task.status IN ('claimed','running') AND lease.released_at_epoch_seconds IS NULL
              AND lease.expires_at_epoch_seconds<=?)
     ORDER BY mission.tenant_id
     LIMIT 25`,
  ).bind(Math.floor(Date.now()/1000),Math.floor(Date.now()/1000))
    .all<{tenant_id:string}>();

  const summary: ScheduledMissionRecoverySummary = {
    tenantsExamined:0,examined:0,dispatchesExpired:0,leasesExpired:0,
    tasksQuarantinedForReview:0,conflicts:0,
  };

  for (const tenant of tenants.results ?? []) {
    const remaining=maxRecoveries-summary.examined;
    if (remaining<=0) break;
    const result=await recoverExpiredMissionWork(db,{
      authenticated:true,
      tenantId:tenant.tenant_id,
      canRecoverTenantMissions:true,
    },{maxRecoveries:remaining});
    summary.tenantsExamined+=1;
    if(result.status!=="recovered") {
      summary.conflicts+=1;
      continue;
    }
    summary.examined+=result.summary.examined;
    summary.dispatchesExpired+=result.summary.dispatchesExpired;
    summary.leasesExpired+=result.summary.leasesExpired;
    summary.tasksQuarantinedForReview+=result.summary.tasksQuarantinedForReview;
    summary.conflicts+=result.summary.conflicts;
  }
  return summary;
}
