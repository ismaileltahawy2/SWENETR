/**
 * Mission orchestration scheduler: select dependency-ready tasks and issue
 * bounded dispatches through the policy-gated dispatcher. It does not execute
 * tasks, retry terminal tasks, or bypass workload credential verification.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { dispatchAgentTask, type DispatchAgentTaskResult } from "./dispatch-agent-task.server";
import type { VerifiedAgentWorkload } from "./authorize-capability.server";
import { deriveMissionProgress, type MissionTaskStatus } from "./derive-mission-progress";
import { syncAgentMissionAggregate } from "./sync-agent-mission-aggregate.server";

export interface VerifiedMissionScheduler {
  readonly authenticated: true;
  readonly tenantId: string;
  /** Must be established by server-side scheduler authorization. */
  readonly canScheduleTenantMissions: boolean;
}

export interface MissionSchedulerTask {
  readonly task_id: string;
  readonly mission_id: string;
  readonly tenant_id: string;
  readonly task_key: string;
  readonly assigned_agent_id: string;
  readonly status: MissionTaskStatus;
  readonly not_before_epoch_seconds: number;
  readonly deadline_epoch_seconds: number | null;
}

export type WorkloadResolver = (
  assignedAgentId: string,
) => Promise<VerifiedAgentWorkload | null>;

export interface DispatchReadyMissionInput {
  readonly missionId: string;
  readonly maxDispatches: number;
  readonly dispatchLifetimeSeconds: number;
}

export interface MissionDispatchSummary {
  readonly missionId: string;
  readonly eligibleTaskKeys: readonly string[];
  readonly deferredTaskKeys: readonly string[];
  readonly dispatched: readonly { taskKey: string; dispatchId: string }[];
  readonly alreadyDispatchedTaskKeys: readonly string[];
  readonly approvalRequiredTaskKeys: readonly string[];
  readonly deniedTaskKeys: readonly string[];
  readonly unavailableWorkloadTaskKeys: readonly string[];
  readonly notReadyTaskKeys: readonly string[];
  /** A dispatch operation threw after selection; persisted state must be reconciled before retry. */
  readonly uncertainTaskKeys: readonly string[];
}

export type DispatchReadyMissionResult =
  | { readonly status: "scheduled"; readonly summary: MissionDispatchSummary }
  | { readonly status: "conflict"; readonly summary: MissionDispatchSummary }
  | { readonly status: "blocked" | "not_found" | "not_authorized" | "invalid_request" };

function emptyMissionDispatchSummary(missionId: string): MissionDispatchSummary {
  return {
    missionId,
    eligibleTaskKeys: [],
    deferredTaskKeys: [],
    dispatched: [],
    alreadyDispatchedTaskKeys: [],
    approvalRequiredTaskKeys: [],
    deniedTaskKeys: [],
    unavailableWorkloadTaskKeys: [],
    notReadyTaskKeys: [],
    uncertainTaskKeys: [],
  };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}

export async function dispatchReadyMissionTasks(
  db: D1Database,
  scheduler: VerifiedMissionScheduler,
  input: DispatchReadyMissionInput,
  resolveWorkload: WorkloadResolver,
): Promise<DispatchReadyMissionResult> {
  if (!scheduler || scheduler.authenticated !== true ||
      typeof scheduler.tenantId !== "string" || scheduler.tenantId.trim() === "" ||
      scheduler.canScheduleTenantMissions !== true) {
    return { status: "not_authorized" };
  }
  if (!input || typeof input.missionId !== "string" || input.missionId.trim() === "" ||
      !Number.isSafeInteger(input.maxDispatches) || input.maxDispatches < 1 || input.maxDispatches > 10 ||
      !Number.isSafeInteger(input.dispatchLifetimeSeconds) ||
      input.dispatchLifetimeSeconds < 15 || input.dispatchLifetimeSeconds > 300 ||
      typeof resolveWorkload !== "function") {
    return { status: "invalid_request" };
  }

  let readResults: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    readResults = await db.batch([
      db.prepare(
        "SELECT mission_id,status FROM agent_missions WHERE mission_id=? AND tenant_id=? LIMIT 1",
      ).bind(input.missionId,scheduler.tenantId),
      db.prepare(
        `SELECT task.task_id,task.mission_id,task.tenant_id,task.task_key,task.assigned_agent_id,task.status,
          task.not_before_epoch_seconds,task.deadline_epoch_seconds
         FROM agent_tasks task
         JOIN agent_missions mission ON mission.mission_id=task.mission_id
         WHERE task.mission_id=? AND mission.tenant_id=? ORDER BY task.task_key`,
      ).bind(input.missionId,scheduler.tenantId),
      db.prepare(
        `SELECT task.task_key,prerequisite.task_key AS depends_on_task_key,
           task.mission_id AS task_mission_id,task.tenant_id AS task_tenant_id,
           prerequisite.mission_id AS prerequisite_mission_id,prerequisite.tenant_id AS prerequisite_tenant_id
         FROM agent_task_dependencies edge
         LEFT JOIN agent_tasks task ON task.task_id=edge.task_id
         LEFT JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id
         JOIN agent_missions mission ON mission.mission_id=edge.mission_id
         WHERE edge.mission_id=? AND mission.tenant_id=?
         ORDER BY task.task_key,edge.dependency_order`,
      ).bind(input.missionId,scheduler.tenantId),
    ]);
  } catch {
    throw new Error("Mission scheduler snapshot selection failed in D1.");
  }
  if (!Array.isArray(readResults) || readResults.length !== 3) {
    throw new Error("Mission scheduler snapshot selection was not confirmed by D1.");
  }
  const [missionResult,taskResult,edgeResult] = readResults;
  if (missionResult.success !== true || !Array.isArray(missionResult.results) ||
      taskResult.success !== true || !Array.isArray(taskResult.results) ||
      edgeResult.success !== true || !Array.isArray(edgeResult.results)) {
    throw new Error("Mission scheduler snapshot selection was not confirmed by D1.");
  }
  const mission = missionResult.results[0] as {mission_id:string;status:string} | undefined;
  if (!mission) return { status: "not_found" };
  if (!["queued","planning","ready","running","needs_human_review","succeeded","failed","cancelled","abstained"].includes(mission.status)) {
    return { status: "conflict", summary: emptyMissionDispatchSummary(input.missionId) };
  }
  const tasks = taskResult.results as MissionSchedulerTask[];
  const edges = { results: edgeResult.results as {
    task_key:string|null;depends_on_task_key:string|null;task_mission_id:string|null;task_tenant_id:string|null;
    prerequisite_mission_id:string|null;prerequisite_tenant_id:string|null;
  }[] };
  if (tasks.some(task=>task.mission_id!==input.missionId || task.tenant_id!==scheduler.tenantId) ||
      edges.results.some(edge=>
        edge.task_mission_id!==input.missionId || edge.task_tenant_id!==scheduler.tenantId ||
        edge.prerequisite_mission_id!==input.missionId || edge.prerequisite_tenant_id!==scheduler.tenantId
      )) {
    throw new Error("Mission scheduler snapshot contains inconsistent tenant ownership.");
  }
  const dependencies = new Map<string,string[]>();
  for (const edge of edges.results ?? []) {
    if (typeof edge.task_key !== "string" || typeof edge.depends_on_task_key !== "string") {
      throw new Error("Mission scheduler dependency snapshot contains an orphaned endpoint.");
    }
    const values = dependencies.get(edge.task_key) ?? [];
    values.push(edge.depends_on_task_key);
    dependencies.set(edge.task_key,values);
  }
  const now = Math.floor(Date.now()/1000);
  let progress;
  try {
    progress = deriveMissionProgress(tasks.map(task => ({
      taskKey:task.task_key,
      status:task.status,
      dependsOn:dependencies.get(task.task_key) ?? [],
      notBeforeEpochSeconds:task.not_before_epoch_seconds,
      ...(task.deadline_epoch_seconds !== null ? { deadlineEpochSeconds:task.deadline_epoch_seconds } : {}),
    })),now);
  } catch {
    return { status: "conflict", summary: emptyMissionDispatchSummary(input.missionId) };
  }
  if (["succeeded","failed","cancelled","abstained","needs_human_review"].includes(mission.status) ||
      ["needs_human_review","failed","cancelled","abstained","succeeded","planning"].includes(progress.status)) {
    return { status: "blocked" };
  }

  const eligible = progress.eligibleTaskKeys;
  const selected = eligible.slice(0,input.maxDispatches);
  const byKey = new Map(tasks.map(task => [task.task_key,task]));
  const summary: MissionDispatchSummary = {
    missionId:input.missionId,
    eligibleTaskKeys:eligible,
    deferredTaskKeys:eligible.slice(input.maxDispatches),
    dispatched:[],
    alreadyDispatchedTaskKeys:[],
    approvalRequiredTaskKeys:[],
    deniedTaskKeys:[],
    unavailableWorkloadTaskKeys:[],
    notReadyTaskKeys:[],
    uncertainTaskKeys:[],
  };
  const results = await Promise.all(selected.map(async taskKey => {
    const task = byKey.get(taskKey)!;
    let workload: VerifiedAgentWorkload | null = null;
    try { workload = await resolveWorkload(task.assigned_agent_id); }
    catch { /* Keep the fail-closed null workload. */ }
    if (!workload || workload.agentId !== task.assigned_agent_id) {
      return { taskKey,status:"unavailable" as const };
    }
    try {
      const idempotencyKey = "mission-dispatch:"+await sha256Hex(input.missionId+":"+task.task_id)+":v1";
      const result: DispatchAgentTaskResult = await dispatchAgentTask(db,workload,{
        taskId:task.task_id,idempotencyKey,dispatchLifetimeSeconds:input.dispatchLifetimeSeconds,
      });
      switch(result.status) {
        case "dispatched": return { taskKey,status:"dispatched" as const,dispatchId:result.dispatchId };
        case "already_dispatched": return { taskKey,status:"already" as const };
        case "needs_approval": return { taskKey,status:"approval" as const };
        case "denied": case "not_authorized": return { taskKey,status:"denied" as const };
        case "conflict": return { taskKey,status:"uncertain" as const };
        default: return { taskKey,status:"not_ready" as const };
      }
    } catch {
      // The operation may have committed before its acknowledgement failed.
      // Preserve this task as uncertain; never relabel it not_ready or retry it here.
      return { taskKey,status:"uncertain" as const };
    }
  }));
  const dispatched: {taskKey:string;dispatchId:string}[] = [];
  const already: string[] = [];
  const approval: string[] = [];
  const denied: string[] = [];
  const unavailable: string[] = [];
  const notReady: string[] = [];
  const uncertain: string[] = [];
  for(const result of results) {
    if(result.status==="dispatched") dispatched.push({taskKey:result.taskKey,dispatchId:result.dispatchId});
    else if(result.status==="already") already.push(result.taskKey);
    else if(result.status==="approval") approval.push(result.taskKey);
    else if(result.status==="denied") denied.push(result.taskKey);
    else if(result.status==="unavailable") unavailable.push(result.taskKey);
    else if(result.status==="uncertain") uncertain.push(result.taskKey);
    else notReady.push(result.taskKey);
  }
  const finalSummary: MissionDispatchSummary = {
    ...summary,dispatched,alreadyDispatchedTaskKeys:already,
    approvalRequiredTaskKeys:approval,deniedTaskKeys:denied,
    unavailableWorkloadTaskKeys:unavailable,notReadyTaskKeys:notReady,
    uncertainTaskKeys:uncertain,
  };
  let aggregateStatus: "updated" | "unchanged" | "conflict" = "conflict";
  try {
    const aggregate = await syncAgentMissionAggregate(db,scheduler.tenantId,input.missionId);
    if(aggregate.status==="updated" || aggregate.status==="unchanged") aggregateStatus=aggregate.status;
  } catch {
    // Keep the dispatch outcomes visible. The next reconciliation pass owns aggregate repair.
  }
  if(aggregateStatus==="conflict") return {status:"conflict",summary:finalSummary};
  return {status:"scheduled",summary:finalSummary};
}
