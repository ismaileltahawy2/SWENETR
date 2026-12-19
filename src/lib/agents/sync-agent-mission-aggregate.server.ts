/**
 * Server-only persistence of the mission aggregate read model.
 *
 * The aggregate is derived exclusively from persisted task/dependency rows.
 * A compare-and-set update and append-only event are committed together.
 * This module does not dispatch, retry, execute, or resolve tasks.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { deriveMissionProgress, type MissionTaskStatus } from "./derive-mission-progress";

export type SyncAgentMissionAggregateResult =
  | { readonly status: "updated" | "unchanged"; readonly missionId: string; readonly aggregateStatus: string; readonly taskSnapshotSha256: string }
  | { readonly status: "not_found" | "conflict" | "invalid_request" };

interface MissionRow {
  readonly mission_id: string;
  readonly status: string;
}

interface TaskRow {
  readonly task_id: string;
  readonly mission_id: string;
  readonly tenant_id: string;
  readonly task_key: string;
  readonly status: MissionTaskStatus;
  readonly not_before_epoch_seconds: number;
  readonly deadline_epoch_seconds: number | null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}

function persistedStatus(status: string): string {
  switch(status) {
    case "planning": return "planning";
    case "ready": return "ready";
    case "running": return "running";
    case "needs_human_review": return "needs_human_review";
    case "succeeded": return "succeeded";
    case "failed": return "failed";
    case "cancelled": return "cancelled";
    case "abstained": return "abstained";
    default: throw new TypeError("Unsupported mission aggregate status");
  }
}

async function syncAgentMissionAggregateInternal(
  db: D1Database,
  tenantId: string,
  missionId: string,
): Promise<SyncAgentMissionAggregateResult> {
  if (typeof tenantId!=="string" || tenantId.trim()==="" ||
      typeof missionId!=="string" || missionId.trim()==="") {
    return {status:"invalid_request"};
  }
  let readResults: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    readResults=await db.batch([
      db.prepare(
        "SELECT mission_id,status FROM agent_missions WHERE mission_id=? AND tenant_id=? LIMIT 1",
      ).bind(missionId,tenantId),
      db.prepare(
        `SELECT task.task_id,task.mission_id,task.tenant_id,task.task_key,task.status,task.not_before_epoch_seconds,task.deadline_epoch_seconds
         FROM agent_tasks task
         JOIN agent_missions mission ON mission.mission_id=task.mission_id
         WHERE task.mission_id=? AND mission.tenant_id=? ORDER BY task.task_key`,
      ).bind(missionId,tenantId),
      db.prepare(
        `SELECT task.task_id,task.task_key,prerequisite.task_id AS depends_on_task_id,
          prerequisite.task_key AS depends_on_task_key,edge.dependency_order,
           task.mission_id AS task_mission_id,task.tenant_id AS task_tenant_id,
           prerequisite.mission_id AS prerequisite_mission_id,prerequisite.tenant_id AS prerequisite_tenant_id
         FROM agent_task_dependencies edge
         LEFT JOIN agent_tasks task ON task.task_id=edge.task_id
         LEFT JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id
         JOIN agent_missions mission ON mission.mission_id=edge.mission_id
         WHERE edge.mission_id=? AND mission.tenant_id=?
         ORDER BY task.task_key,edge.dependency_order`,
      ).bind(missionId,tenantId),
    ]);
  } catch {
    return {status:"conflict"};
  }
  if(!Array.isArray(readResults) || readResults.length!==3) return {status:"conflict"};
  const [missionResult,taskResult,dependencyResult]=readResults;
  if(missionResult.success!==true || !Array.isArray(missionResult.results) ||
     taskResult.success!==true || !Array.isArray(taskResult.results) ||
     dependencyResult.success!==true || !Array.isArray(dependencyResult.results)) {
    return {status:"conflict"};
  }
  const mission=missionResult.results[0] as MissionRow | undefined;
  if(!mission) return {status:"not_found"};
  const tasks=taskResult.results as TaskRow[];
  const dependencyRows=dependencyResult.results as {
    task_id:string|null;task_key:string|null;depends_on_task_id:string;
    depends_on_task_key:string|null;dependency_order:number;
    task_mission_id:string|null;task_tenant_id:string|null;
    prerequisite_mission_id:string|null;prerequisite_tenant_id:string|null;
  }[];
  if(tasks.some(task=>task.mission_id!==missionId || task.tenant_id!==tenantId) ||
     dependencyRows.some(edge=>
       edge.task_mission_id!==missionId || edge.task_tenant_id!==tenantId ||
       edge.prerequisite_mission_id!==missionId || edge.prerequisite_tenant_id!==tenantId
     )) return {status:"conflict"};
  const dependencies=new Map<string,string[]>();
  for(const edge of dependencyRows) {
    if(typeof edge.task_key!=="string" || typeof edge.depends_on_task_key!=="string") {
      return {status:"conflict"};
    }
    const list=dependencies.get(edge.task_key)??[];
    list.push(edge.depends_on_task_key);
    dependencies.set(edge.task_key,list);
  }
  let progress;
  try {
    progress=deriveMissionProgress(tasks.map(task=>({
      taskKey:task.task_key,status:task.status,
      dependsOn:dependencies.get(task.task_key)??[],
      notBeforeEpochSeconds:task.not_before_epoch_seconds,
      ...(task.deadline_epoch_seconds!==null?{deadlineEpochSeconds:task.deadline_epoch_seconds}:{})
    })),Math.floor(Date.now()/1000));
  } catch {
    return {status:"conflict"};
  }
  let nextStatus:string;
  try { nextStatus=persistedStatus(progress.status); }
  catch { return {status:"conflict"}; }
  const snapshot=JSON.stringify({
    missionId,tenantId,storedStatus:mission.status,aggregateStatus:nextStatus,
    tasks:tasks.map(task=>({taskId:task.task_id,missionId:task.mission_id,tenantId:task.tenant_id,
      taskKey:task.task_key,status:task.status,
      notBefore:task.not_before_epoch_seconds,deadline:task.deadline_epoch_seconds,
      dependsOn:dependencies.get(task.task_key)??[]})),
    dependencies:dependencyRows.map(edge=>({taskId:edge.task_id,dependsOnTaskId:edge.depends_on_task_id,
      taskMissionId:edge.task_mission_id,taskTenantId:edge.task_tenant_id,
      prerequisiteMissionId:edge.prerequisite_mission_id,prerequisiteTenantId:edge.prerequisite_tenant_id,
      order:edge.dependency_order})),
  });
  const snapshotHash=await sha256Hex(snapshot);
  if(mission.status===nextStatus) {
    return {status:"unchanged",missionId,aggregateStatus:nextStatus,taskSnapshotSha256:snapshotHash};
  }
  const now=Math.floor(Date.now()/1000);
  const eventId=crypto.randomUUID();
  const idempotencyKey="mission-aggregate:"+missionId+":"+mission.status+":"+nextStatus+":"+snapshotHash;
  try {
    const results=await db.batch([
      db.prepare(
        `UPDATE agent_missions SET status=?,updated_at_epoch_seconds=?
         WHERE mission_id=? AND tenant_id=? AND status=?
           AND (SELECT COUNT(*) FROM agent_tasks WHERE mission_id=?)=json_array_length(?)
           AND NOT EXISTS (
             SELECT 1 FROM json_each(?) expected
             LEFT JOIN agent_tasks actual ON actual.task_id=json_extract(expected.value,'$.taskId')
             WHERE actual.task_id IS NULL OR actual.mission_id<>?
               OR actual.mission_id<>json_extract(expected.value,'$.missionId')
               OR actual.tenant_id IS NOT json_extract(expected.value,'$.tenantId')
               OR actual.task_key<>json_extract(expected.value,'$.taskKey')
               OR actual.status<>json_extract(expected.value,'$.status')
               OR actual.not_before_epoch_seconds<>json_extract(expected.value,'$.notBefore')
               OR actual.deadline_epoch_seconds IS NOT json_extract(expected.value,'$.deadline')
           )
           AND (SELECT COUNT(*) FROM agent_task_dependencies WHERE mission_id=?)=json_array_length(?)
           AND NOT EXISTS (
             SELECT 1 FROM json_each(?) expected
             LEFT JOIN agent_task_dependencies actual
               ON actual.mission_id=? AND actual.task_id=json_extract(expected.value,'$.taskId')
               AND actual.depends_on_task_id=json_extract(expected.value,'$.dependsOnTaskId')
             LEFT JOIN agent_tasks actual_task ON actual_task.task_id=actual.task_id
             LEFT JOIN agent_tasks actual_prerequisite ON actual_prerequisite.task_id=actual.depends_on_task_id
             WHERE actual.task_id IS NULL
               OR actual.dependency_order<>json_extract(expected.value,'$.order')
               OR actual_task.mission_id IS NOT json_extract(expected.value,'$.taskMissionId')
               OR actual_task.tenant_id IS NOT json_extract(expected.value,'$.taskTenantId')
               OR actual_prerequisite.mission_id IS NOT json_extract(expected.value,'$.prerequisiteMissionId')
               OR actual_prerequisite.tenant_id IS NOT json_extract(expected.value,'$.prerequisiteTenantId')
           )`,
      ).bind(nextStatus,now,missionId,tenantId,mission.status,
        missionId,JSON.stringify(tasks.map(task=>({taskId:task.task_id,missionId:task.mission_id,tenantId:task.tenant_id,
          taskKey:task.task_key,status:task.status,
          notBefore:task.not_before_epoch_seconds,deadline:task.deadline_epoch_seconds}))),
        JSON.stringify(tasks.map(task=>({taskId:task.task_id,missionId:task.mission_id,tenantId:task.tenant_id,
          taskKey:task.task_key,status:task.status,
          notBefore:task.not_before_epoch_seconds,deadline:task.deadline_epoch_seconds}))),missionId,
        missionId,JSON.stringify(dependencyRows.map(edge=>({taskId:edge.task_id,dependsOnTaskId:edge.depends_on_task_id,
          taskMissionId:edge.task_mission_id,taskTenantId:edge.task_tenant_id,
          prerequisiteMissionId:edge.prerequisite_mission_id,prerequisiteTenantId:edge.prerequisite_tenant_id,
          order:edge.dependency_order}))),
        JSON.stringify(dependencyRows.map(edge=>({taskId:edge.task_id,dependsOnTaskId:edge.depends_on_task_id,
          taskMissionId:edge.task_mission_id,taskTenantId:edge.task_tenant_id,
          prerequisiteMissionId:edge.prerequisite_mission_id,prerequisiteTenantId:edge.prerequisite_tenant_id,
          order:edge.dependency_order}))),missionId),
      db.prepare(
        `INSERT INTO agent_mission_events
         (event_id,mission_id,from_status,to_status,reason_code,actor_principal_type,
          actor_principal_id,task_snapshot_sha256,details_json,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,?,?,'task_aggregate_reconciled','system','mission-aggregate-runtime',?,?,?,?
         WHERE EXISTS(SELECT 1 FROM agent_missions WHERE mission_id=? AND tenant_id=? AND status=?)
           AND changes()=1`,
      ).bind(eventId,missionId,mission.status,nextStatus,snapshotHash,snapshot,idempotencyKey,now,
        missionId,tenantId,nextStatus),
    ]);
    if(!Array.isArray(results) || results.length!==2 ||
       results.some(result=>result.success!==true) ||
       results.some(result=>(result.meta?.changes??0)!==1)) return {status:"conflict"};
  } catch {
    const current=await db.prepare(
      "SELECT status FROM agent_missions WHERE mission_id=? AND tenant_id=?",
    ).bind(missionId,tenantId).first<{status:string}>();
    if(current?.status===nextStatus) {
      return {status:"unchanged",missionId,aggregateStatus:nextStatus,taskSnapshotSha256:snapshotHash};
    }
    return {status:"conflict"};
  }
  return {status:"updated",missionId,aggregateStatus:nextStatus,taskSnapshotSha256:snapshotHash};
}


/**
 * Public fail-closed boundary. This includes the acknowledgement-recovery
 * read in the internal write catch: if that read also fails, callers receive
 * a conflict result rather than an unhandled D1/crypto/runtime exception.
 */
export async function syncAgentMissionAggregate(
  db: D1Database,
  tenantId: string,
  missionId: string,
): Promise<SyncAgentMissionAggregateResult> {
  try {
    return await syncAgentMissionAggregateInternal(db,tenantId,missionId);
  } catch {
    return {status:"conflict"};
  }
}

/** Reconcile the parent mission after a task-level state transition. */
export async function syncAgentMissionAggregateForTask(
  db: D1Database,
  taskId: string,
): Promise<SyncAgentMissionAggregateResult> {
  if(typeof taskId!=="string" || taskId.trim()==="") return {status:"invalid_request"};
  try {
    const parent=await db.prepare(
      `SELECT mission.mission_id,mission.tenant_id
       FROM agent_tasks task JOIN agent_missions mission ON mission.mission_id=task.mission_id
       WHERE task.task_id=? LIMIT 1`,
    ).bind(taskId).first<{mission_id:string;tenant_id:string}>();
    if(!parent) return {status:"not_found"};
    return await syncAgentMissionAggregate(db,parent.tenant_id,parent.mission_id);
  } catch {
    return {status:"conflict"};
  }
}
