/**
 * Server-only mission progress read model.
 * It returns operational counts and task keys only, never mission inputs,
 * task payloads, credentials or result contents.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { deriveMissionProgress, type MissionProgress, type MissionTaskStatus } from "./derive-mission-progress";
import type { MissionRequesterType } from "./validate-mission-plan";

export interface VerifiedMissionReader {
  readonly authenticated: true;
  readonly principalType: MissionRequesterType;
  readonly principalId: string;
  readonly tenantId: string;
  /** Must be derived from server-side authorization, never from request JSON. */
  readonly canReadTenantMissions: boolean;
}

export type ReadAgentMissionProgressResult =
  | { readonly status: "ok"; readonly missionId: string; readonly storedStatus: string; readonly progress: MissionProgress }
  | { readonly status: "not_found" | "not_authorized" | "invalid_request" | "conflict" };

export async function readAgentMissionProgress(
  db: D1Database,
  reader: VerifiedMissionReader,
  missionId: string,
): Promise<ReadAgentMissionProgressResult> {
  if (!reader || reader.authenticated !== true ||
      !["agent","service","user","system"].includes(reader.principalType) ||
      typeof reader.principalId !== "string" || reader.principalId.trim() === "" ||
      typeof reader.tenantId !== "string" || reader.tenantId.trim() === "") {
    return { status: "not_authorized" };
  }
  if (typeof missionId !== "string" || missionId.trim() === "") return { status: "invalid_request" };

  const mission = await db.prepare(
    `SELECT mission_id,tenant_id,requester_principal_type,requester_principal_id,status
     FROM agent_missions WHERE mission_id=? AND tenant_id=? LIMIT 1`,
  ).bind(missionId,reader.tenantId).first<{
    mission_id:string; tenant_id:string; requester_principal_type:string; requester_principal_id:string; status:string;
  }>();
  if (!mission) return { status: "not_found" };
  if (reader.canReadTenantMissions !== true &&
      (mission.requester_principal_type !== reader.principalType ||
       mission.requester_principal_id !== reader.principalId)) {
    return { status: "not_authorized" };
  }

  const tasks = await db.prepare(
    `SELECT task_id,task_key,status,not_before_epoch_seconds,deadline_epoch_seconds
     FROM agent_tasks WHERE mission_id=? ORDER BY task_key`,
  ).bind(missionId).all<{
    task_id:string; task_key:string; status:MissionTaskStatus;
    not_before_epoch_seconds:number; deadline_epoch_seconds:number|null;
  }>();
  if (tasks.success !== true || !Array.isArray(tasks.results)) return { status: "conflict" };
  const taskRows = tasks.results;
  const dependencies = await db.prepare(
    `SELECT task.task_key,prerequisite.task_key AS depends_on_task_key
     FROM agent_task_dependencies edge
     JOIN agent_tasks task ON task.task_id=edge.task_id
     JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id
     WHERE edge.mission_id=? ORDER BY task.task_key,edge.dependency_order`,
  ).bind(missionId).all<{task_key:string;depends_on_task_key:string}>();
  if (dependencies.success !== true || !Array.isArray(dependencies.results)) return { status: "conflict" };
  const dependencyMap = new Map<string,string[]>();
  for (const edge of dependencies.results) {
    const list = dependencyMap.get(edge.task_key) ?? [];
    list.push(edge.depends_on_task_key);
    dependencyMap.set(edge.task_key,list);
  }
  const now = Math.floor(Date.now()/1000);
  const progress = deriveMissionProgress(taskRows.map(task => ({
    taskKey:task.task_key,
    status:task.status,
    dependsOn:dependencyMap.get(task.task_key) ?? [],
    notBeforeEpochSeconds:task.not_before_epoch_seconds,
    ...(task.deadline_epoch_seconds !== null ? { deadlineEpochSeconds:task.deadline_epoch_seconds } : {}),
  })),now);
  return { status: "ok", missionId, storedStatus: mission.status, progress };
}
