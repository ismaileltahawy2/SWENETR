import type { D1Database } from "@cloudflare/workers-types";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { runScheduledMissionRecovery } from "../src/lib/agents/run-scheduled-mission-recovery.server";
import { recoverExpiredMissionWork } from "../src/lib/agents/recover-expired-mission-work.server";
import { dispatchReadyMissionTasks } from "../src/lib/agents/dispatch-ready-mission-tasks.server";

function selectionDatabase(result: { success: boolean; results: unknown[] }): D1Database {
  const statement = {
    bind() { return statement; },
    async all<T>() { return result as { success: boolean; results: T[] }; },
  };
  return { prepare() { return statement; } } as unknown as D1Database;
}


function sequenceDatabase(results: Array<{ success: boolean; results: unknown[] }>): D1Database {
  let index = 0;
  const statement = {
    bind() { return statement; },
    async all<T>() {
      const result = results[index++] ?? { success: false, results: [] };
      return result as { success: boolean; results: T[] };
    },
  };
  return { prepare() { return statement; } } as unknown as D1Database;
}


function missionSchedulerDatabase(allResults: Array<{ success: boolean; results: unknown[] }>, throwBatch = false): D1Database {
  const statement = {
    bind() { return statement; },
  };
  return {
    prepare() { return statement; },
    async batch() {
      if (throwBatch) throw new Error("simulated scheduler snapshot failure");
      return allResults;
    },
  } as unknown as D1Database;
}

const scheduler = {
  authenticated: true as const,
  tenantId: "tenant:test",
  canScheduleTenantMissions: true,
};
const dispatchInput = {
  missionId: "mission:test",
  maxDispatches: 5,
  dispatchLifetimeSeconds: 60,
};

describe("scheduled mission recovery D1 read boundary", () => {
  test("projects tenant_id from the candidate union used by tenantsExamined", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/run-scheduled-mission-recovery.server.ts"),
      "utf8",
    );
    expect(source).toContain("SELECT kind,task_id,target_id,tenant_id,task_tenant_id FROM (");
    expect(source).toContain("JOIN agent_missions mission ON mission.mission_id=task.mission_id");
    expect(source).toContain("task.tenant_id AS task_tenant_id");
    expect(source).toContain("candidate.task_tenant_id!==candidate.tenant_id");
    expect(source).toContain("new Set((candidates.results??[]).map(candidate=>candidate.tenant_id)).size");
  });

  test("recovery summaries expose aggregate reconciliation still pending after task recovery", () => {
    const tenantRecovery = readFileSync(
      join(import.meta.dir, "../src/lib/agents/recover-expired-mission-work.server.ts"),
      "utf8",
    );
    const scheduledRecovery = readFileSync(
      join(import.meta.dir, "../src/lib/agents/run-scheduled-mission-recovery.server.ts"),
      "utf8",
    );
    expect(tenantRecovery).toContain("aggregateSyncPending: number");
    expect(tenantRecovery).toContain("row.task_tenant_id!==row.mission_tenant_id");
    expect(scheduledRecovery).toContain("aggregateSyncPending: number");
    expect(tenantRecovery).toContain('if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;');
    expect(scheduledRecovery).toContain('if(result.missionAggregateSync==="pending") summary.aggregateSyncPending+=1;');
  });

  test("fails closed when D1 does not confirm candidate selection", async () => {
    await expect(runScheduledMissionRecovery(
      selectionDatabase({ success: false, results: [] }),
    )).rejects.toThrow("candidate selection was not confirmed by D1");
  });



  test("mission scheduling preserves uncertain dispatches and confirmed partial outcomes", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/dispatch-ready-mission-tasks.server.ts"),
      "utf8",
    );
    expect(source).toContain("readonly uncertainTaskKeys: readonly string[]");
    expect(source).toContain('case "conflict": return { taskKey,status:"uncertain" as const };');
    expect(source).toContain("// The operation may have committed before its acknowledgement failed.");
    expect(source).toContain('return {status:"conflict",summary:finalSummary};');
    expect(source).toContain("const finalSummary: MissionDispatchSummary");
    expect(source).toContain("readResults = await db.batch([");
    expect(source).toContain("task.mission_id=? AND mission.tenant_id=?");
    expect(source).toContain("edge.mission_id=? AND mission.tenant_id=?");
    expect(source).toContain("task.tenant_id!==scheduler.tenantId");
    expect(source).toContain("prerequisite_tenant_id!==scheduler.tenantId");
  });

  test("mission scheduling rejects persisted tasks owned by a different tenant", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "queued" }] },
        { success: true, results: [{
          task_id: "task:test", mission_id: "mission:test", tenant_id: "tenant:other",
          task_key: "task:test", assigned_agent_id: "agent:test", status: "queued",
          not_before_epoch_seconds: 0, deadline_epoch_seconds: null,
        }] },
        { success: true, results: [] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("inconsistent tenant ownership");
  });

  test("mission scheduling rejects orphaned dependency endpoints", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "queued" }] },
        { success: true, results: [] },
        { success: true, results: [{
          task_key: null, depends_on_task_key: null,
          task_mission_id: null, task_tenant_id: null,
          prerequisite_mission_id: null, prerequisite_tenant_id: null,
        }] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("inconsistent tenant ownership");
  });

  test("mission scheduler preserves orphaned dependency endpoints for validation", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/dispatch-ready-mission-tasks.server.ts"),
      "utf8",
    );
    expect(source).toContain("LEFT JOIN agent_tasks task ON task.task_id=edge.task_id");
    expect(source).toContain("LEFT JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id");
  });

  test("mission scheduling rejects dependency endpoints owned by another tenant", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "queued" }] },
        { success: true, results: [] },
        { success: true, results: [{
          task_key: "task:test", depends_on_task_key: "dependency:other",
          task_mission_id: "mission:test", task_tenant_id: "tenant:test",
          prerequisite_mission_id: "mission:other", prerequisite_tenant_id: "tenant:other",
        }] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("inconsistent tenant ownership");
  });

  test("mission scheduling fails closed when task selection is unconfirmed", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "queued" }] },
        { success: false, results: [] },
        { success: true, results: [] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("snapshot selection was not confirmed by D1");
  });

  test("mission scheduling fails closed when dependency selection is unconfirmed", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "queued" }] },
        { success: true, results: [] },
        { success: false, results: [] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("snapshot selection was not confirmed by D1");
  });


  test("mission scheduling fails closed when the atomic snapshot batch throws", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([], true),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("snapshot selection failed in D1");
  });

  test("tenant-scoped recovery fails closed when dispatch selection is unconfirmed", async () => {
    await expect(recoverExpiredMissionWork(
      selectionDatabase({ success: false, results: [] }),
      { authenticated: true, tenantId: "tenant:test", canRecoverTenantMissions: true },
      { maxRecoveries: 10 },
    )).rejects.toThrow("dispatch selection was not confirmed by D1");
  });

  test("tenant-scoped recovery fails closed when lease selection is unconfirmed", async () => {
    await expect(recoverExpiredMissionWork(
      sequenceDatabase([
        { success: true, results: [] },
        { success: false, results: [] },
      ]),
      { authenticated: true, tenantId: "tenant:test", canRecoverTenantMissions: true },
      { maxRecoveries: 10 },
    )).rejects.toThrow("lease selection was not confirmed by D1");
  });

  test("scheduled recovery rejects candidates with inconsistent task ownership", async () => {
    await expect(runScheduledMissionRecovery(
      selectionDatabase({
        success: true,
        results: [{
          kind: "dispatch", task_id: "task:test", target_id: "dispatch:test",
          tenant_id: "tenant:test", task_tenant_id: "tenant:other",
        }],
      }),
    )).rejects.toThrow("inconsistent task ownership");
  });

  test("tenant recovery rejects dispatch candidates with inconsistent task ownership", async () => {
    await expect(recoverExpiredMissionWork(
      selectionDatabase({
        success: true,
        results: [{
          task_id: "task:test", dispatch_id: "dispatch:test",
          task_tenant_id: "tenant:other", mission_tenant_id: "tenant:test",
        }],
      }),
      { authenticated: true, tenantId: "tenant:test", canRecoverTenantMissions: true },
      { maxRecoveries: 10 },
    )).rejects.toThrow("inconsistent task ownership");
  });

  test("reports an empty pass only after D1 confirms an empty candidate set", async () => {
    await expect(runScheduledMissionRecovery(
      selectionDatabase({ success: true, results: [] }),
    )).resolves.toEqual({
      examined: 0,
      dispatchesExpired: 0,
      leasesExpired: 0,
      tasksQuarantinedForReview: 0,
      conflicts: 0,
      aggregateSyncPending: 0,
      tenantsExamined: 0,
    });
  });

  test("mission scheduling rejects a truncated atomic D1 snapshot", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "queued" }] },
        { success: true, results: [] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("snapshot selection was not confirmed by D1");
  });

});
