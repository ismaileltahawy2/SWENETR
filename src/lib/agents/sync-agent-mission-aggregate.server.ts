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

export async function syncAgentMissionAggregate(
  db: D1Database,
  tenantId: string,
  missionId: string,
): Promise<SyncAgentMissionAggregateResult> {
  if (typeof tenantId!=="string" || tenantId.trim()==="" ||
      typeof missionId!=="string" || missionId.trim()==="") {
    return {status:"invalid_request"};
  }
  const mission=await db.prepare(
    "SELECT mission_id,status FROM agent_missions WHERE mission_id=? AND tenant_id=? LIMIT 1",
  ).bind(missionId,tenantId).first<MissionRow>();
  if(!mission) return {status:"not_found"};

  const taskResult=await db.prepare(
    `SELECT task_id,task_key,status,not_before_epoch_seconds,deadline_epoch_seconds
     FROM agent_tasks WHERE mission_id=? ORDER BY task_key`,
  ).bind(missionId).all<TaskRow>();
  const tasks=taskResult.results??[];
  const edgeResult=await db.prepare(
    `SELECT task.task_id,task.task_key,prerequisite.task_id AS depends_on_task_id,
      prerequisite.task_key AS depends_on_task_key,edge.dependency_order
     FROM agent_task_dependencies edge
     JOIN agent_tasks task ON task.task_id=edge.task_id
     JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id
     WHERE edge.mission_id=? ORDER BY task.task_key,edge.dependency_order`,
  ).bind(missionId).all<{task_id:string;task_key:string;depends_on_task_id:string;depends_on_task_key:string;dependency_order:number}>();
  const dependencies=new Map<string,string[]>();
  const dependencyRows=edgeResult.results??[];
  for(const edge of dependencyRows) {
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
    tasks:tasks.map(task=>({taskId:task.task_id,taskKey:task.task_key,status:task.status,
      notBefore:task.not_before_epoch_seconds,deadline:task.deadline_epoch_seconds,
      dependsOn:dependencies.get(task.task_key)??[]})),
    dependencies:dependencyRows.map(edge=>({taskId:edge.task_id,dependsOnTaskId:edge.depends_on_task_id,order:edge.dependency_order})),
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
           AND (SELECT COUNT(*) FROM agent_tasks WHERE mission_id=?)=?
           ${tasks.map(() => "AND EXISTS (SELECT 1 FROM agent_tasks WHERE mission_id=? AND task_id=? AND task_key=? AND status=? AND not_before_epoch_seconds=? AND deadline_epoch_seconds IS ?)").join("\n           ")}
           AND (SELECT COUNT(*) FROM agent_task_dependencies WHERE mission_id=?)=? 
           ${dependencyRows.map(() => "AND EXISTS (SELECT 1 FROM agent_task_dependencies WHERE mission_id=? AND task_id=? AND depends_on_task_id=? AND dependency_order=?)").join("\n           ")}`,
      ).bind(nextStatus,now,missionId,tenantId,mission.status,missionId,tasks.length,
        ...tasks.flatMap(task=>[missionId,task.task_id,task.task_key,task.status,task.not_before_epoch_seconds,task.deadline_epoch_seconds]),
        missionId,dependencyRows.length,
        ...dependencyRows.flatMap(edge=>[missionId,edge.task_id,edge.depends_on_task_id,edge.dependency_order])),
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
    if(results.some(result=>result.success!==true) ||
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
