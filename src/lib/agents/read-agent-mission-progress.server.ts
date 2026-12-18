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

  let readResults: Array<{success:boolean; results?:unknown[]}>;
  try {
    readResults = await db.batch([
      db.prepare(
        `SELECT mission_id,tenant_id,requester_principal_type,requester_principal_id,status
         FROM agent_missions WHERE mission_id=? AND tenant_id=? LIMIT 1`,
      ).bind(missionId,reader.tenantId),
      db.prepare(
        `SELECT task.task_id,task.mission_id,task.tenant_id,task.task_key,task.status,task.not_before_epoch_seconds,task.deadline_epoch_seconds
         FROM agent_tasks task
         JOIN agent_missions mission ON mission.mission_id=task.mission_id
         WHERE task.mission_id=? AND mission.tenant_id=? ORDER BY task.task_key`,
      ).bind(missionId,reader.tenantId),
      db.prepare(
        `SELECT task.task_key,prerequisite.task_key AS depends_on_task_key,
          task.mission_id AS task_mission_id,task.tenant_id AS task_tenant_id,
          prerequisite.mission_id AS prerequisite_mission_id,prerequisite.tenant_id AS prerequisite_tenant_id
         FROM agent_task_dependencies edge
         LEFT JOIN agent_tasks task ON task.task_id=edge.task_id
         LEFT JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id
         JOIN agent_missions mission ON mission.mission_id=edge.mission_id
         WHERE edge.mission_id=? AND mission.tenant_id=? ORDER BY task.task_key,edge.dependency_order`,
      ).bind(missionId,reader.tenantId),
    ]);
  } catch {
    return { status: "conflict" };
  }
  if (!Array.isArray(readResults) || readResults.length !== 3) {
    return { status: "conflict" };
  }
  const [missionResult,tasks,dependencies] = readResults;
  if (missionResult.success !== true || !Array.isArray(missionResult.results) ||
      tasks.success !== true || !Array.isArray(tasks.results) ||
      dependencies.success !== true || !Array.isArray(dependencies.results)) {
    return { status: "conflict" };
  }
  const mission = missionResult.results[0] as {
    mission_id:string; tenant_id:string; requester_principal_type:string;
    requester_principal_id:string; status:string;
  } | undefined;
  if (!mission) return { status: "not_found" };
  if (!["queued","planning","ready","running","needs_human_review","succeeded","failed","cancelled","abstained"].includes(mission.status)) {
    return { status: "conflict" };
  }
  if (reader.canReadTenantMissions !== true &&
      (mission.requester_principal_type !== reader.principalType ||
       mission.requester_principal_id !== reader.principalId)) {
    return { status: "not_authorized" };
  }
  const taskRows = tasks.results as {
    task_id:string; mission_id:string; tenant_id:string; task_key:string; status:MissionTaskStatus;
    not_before_epoch_seconds:number; deadline_epoch_seconds:number|null;
  }[];
  const dependencyRows = dependencies.results as {
    task_key:string|null;depends_on_task_key:string|null;task_mission_id:string|null;task_tenant_id:string|null;
    prerequisite_mission_id:string|null;prerequisite_tenant_id:string|null;
  }[];
  if (taskRows.some(task => task.mission_id !== missionId || task.tenant_id !== reader.tenantId) ||
      dependencyRows.some(edge =>
        edge.task_mission_id !== missionId || edge.task_tenant_id !== reader.tenantId ||
        edge.prerequisite_mission_id !== missionId || edge.prerequisite_tenant_id !== reader.tenantId
      )) return { status: "conflict" };
  const dependencyMap = new Map<string,string[]>();
  for (const edge of dependencyRows) {
    if (typeof edge.task_key !== "string" || typeof edge.depends_on_task_key !== "string") {
      return { status: "conflict" };
    }
    const list = dependencyMap.get(edge.task_key) ?? [];
    list.push(edge.depends_on_task_key);
    dependencyMap.set(edge.task_key,list);
  }
  let progress: MissionProgress;
  try {
    const now = Math.floor(Date.now()/1000);
    progress = deriveMissionProgress(taskRows.map(task => ({
      taskKey:task.task_key,
      status:task.status,
      dependsOn:dependencyMap.get(task.task_key) ?? [],
      notBeforeEpochSeconds:task.not_before_epoch_seconds,
      ...(task.deadline_epoch_seconds !== null ? { deadlineEpochSeconds:task.deadline_epoch_seconds } : {}),
    })),now);
  } catch {
    return { status: "conflict" };
  }
  return { status: "ok", missionId, storedStatus: mission.status, progress };
}
