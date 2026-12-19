import type { D1Database } from "@cloudflare/workers-types";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { runScheduledMissionRecovery } from "../src/lib/agents/run-scheduled-mission-recovery.server";
import { recoverExpiredMissionWork } from "../src/lib/agents/recover-expired-mission-work.server";
import { dispatchReadyMissionTasks } from "../src/lib/agents/dispatch-ready-mission-tasks.server";
import { recoverExpiredAgentTask } from "../src/lib/agents/recover-expired-agent-task.server";
import { recoverExpiredAgentDispatch } from "../src/lib/agents/recover-expired-agent-dispatch.server";

function selectionDatabase(result: { success: boolean; results: unknown[] }): D1Database {
  const statement = {
    bind() { return statement; },
    async all<T>() { return result as { success: boolean; results: T[] }; },
    async first<T>() { return { pending: 0 } as unknown as T; },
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

function recoveryPrimitiveDatabase(
  row: Record<string, unknown> | Error,
  batchResults?: Array<{ success: boolean; meta?: { changes?: number } }>,
) {
  let batchCalls = 0;
  const statement = {
    bind() { return statement; },
    async first<T>() {
      if (row instanceof Error) throw row;
      return row as unknown as T;
    },
  };
  return {
    db: {
      prepare() { return statement; },
      async batch() {
        batchCalls += 1;
        if (batchResults) return batchResults;
        throw new Error("unexpected recovery write");
      },
    } as unknown as D1Database,
    batchCalls: () => batchCalls,
  };
}

function mismatchedRecoveryDatabase(row: Record<string, unknown>) {
  let batchCalls = 0;
  const statement = {
    bind() { return statement; },
    async first<T>() { return row as unknown as T; },
  };
  return {
    db: {
      prepare() { return statement; },
      async batch() { batchCalls += 1; throw new Error("recovery must not write"); },
    } as unknown as D1Database,
    batchCalls: () => batchCalls,
  };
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

  test("mission scheduling returns conflict for an unknown persisted task status", async () => {
    const result = await dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
        { success: true, results: [{
          task_id: "task:test", mission_id: "mission:test", tenant_id: "tenant:test",
          task_key: "task:test", assigned_agent_id: "agent:test", status: "corrupt_status",
          not_before_epoch_seconds: 0, deadline_epoch_seconds: null,
        }] },
        { success: true, results: [] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    );
    expect(result.status).toBe("conflict");
    if (result.status === "conflict") expect(result.summary.eligibleTaskKeys).toEqual([]);
  });

  test("mission scheduling returns conflict for an unknown persisted mission status", async () => {
    const result = await dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "corrupt_status" }] },
        { success: true, results: [] },
        { success: true, results: [] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    );
    expect(result.status).toBe("conflict");
  });

  test("mission scheduling rejects persisted tasks owned by a different tenant", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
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
        { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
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
        { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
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
        { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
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
        { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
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

  test("expired dispatch recovery fails closed on D1 read errors without writing", async () => {
    const fixture = recoveryPrimitiveDatabase(new Error("D1 read unavailable"));
    expect(await recoverExpiredAgentDispatch(fixture.db, {
      taskId: "task:test", dispatchId: "dispatch:test", idempotencyKey: "dispatch:read-error:idem",
    })).toEqual({ status: "not_recoverable" });
    expect(fixture.batchCalls()).toBe(0);
  });

  test("expired lease recovery fails closed on D1 read errors without writing", async () => {
    const fixture = recoveryPrimitiveDatabase(new Error("D1 read unavailable"));
    expect(await recoverExpiredAgentTask(fixture.db, {
      taskId: "task:test", leaseId: "lease:test", idempotencyKey: "lease:read-error:idem",
    })).toEqual({ status: "not_recoverable" });
    expect(fixture.batchCalls()).toBe(0);
  });

  test("expired dispatch recovery rejects a non-applied atomic batch", async () => {
    const fixture = recoveryPrimitiveDatabase({
      mission_id: "mission:test", task_tenant_id: "tenant:test", mission_tenant_id: "tenant:test",
      task_status: "dispatched", current_dispatch_id: "dispatch:test", dispatch_status: "issued",
      expires_at_epoch_seconds: 1,
    }, [{ success: true, meta: { changes: 0 } }, { success: true, meta: { changes: 0 } }, { success: true, meta: { changes: 0 } }, { success: true, meta: { changes: 0 } }]);
    expect(await recoverExpiredAgentDispatch(fixture.db, {
      taskId: "task:test", dispatchId: "dispatch:test", idempotencyKey: "dispatch:no-write:idem",
    })).toEqual({ status: "not_recoverable" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("expired lease recovery rejects a non-applied atomic batch", async () => {
    const fixture = recoveryPrimitiveDatabase({
      mission_id: "mission:test", task_tenant_id: "tenant:test", mission_tenant_id: "tenant:test",
      task_status: "claimed", current_lease_id: "lease:test", lease_expires_at: 1,
      released_at: null, dispatch_id: "dispatch:test", workload_id: "workload:test",
    }, [{ success: true, meta: { changes: 0 } }, { success: true, meta: { changes: 0 } }, { success: true, meta: { changes: 0 } }, { success: true, meta: { changes: 0 } }]);
    expect(await recoverExpiredAgentTask(fixture.db, {
      taskId: "task:test", leaseId: "lease:test", idempotencyKey: "lease:no-write:idem",
    })).toEqual({ status: "not_recoverable" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("expired dispatch recovery refuses task and mission tenant mismatch before writing", async () => {
    const fixture = mismatchedRecoveryDatabase({
      mission_id: "mission:test",
      task_tenant_id: "tenant:other",
      mission_tenant_id: "tenant:test",
      task_status: "dispatched",
      current_dispatch_id: "dispatch:test",
      dispatch_status: "issued",
      expires_at_epoch_seconds: 1,
    });
    expect(await recoverExpiredAgentDispatch(fixture.db, {
      taskId: "task:test", dispatchId: "dispatch:test", idempotencyKey: "dispatch:tenant-mismatch:idem",
    })).toEqual({ status: "not_recoverable" });
    expect(fixture.batchCalls()).toBe(0);
  });

  test("expired lease recovery refuses task and mission tenant mismatch before writing", async () => {
    const fixture = mismatchedRecoveryDatabase({
      mission_id: "mission:test",
      task_tenant_id: "tenant:other",
      mission_tenant_id: "tenant:test",
      task_status: "claimed",
      current_lease_id: "lease:test",
      lease_expires_at: 1,
      released_at: null,
      dispatch_id: "dispatch:test",
      workload_id: "workload:test",
    });
    expect(await recoverExpiredAgentTask(fixture.db, {
      taskId: "task:test", leaseId: "lease:test", idempotencyKey: "lease:tenant-mismatch:idem",
    })).toEqual({ status: "not_recoverable" });
    expect(fixture.batchCalls()).toBe(0);
  });

  test("expired recovery mutations and follow-up writes remain bound to mission tenant ownership", () => {
    const dispatchSource = readFileSync(
      join(import.meta.dir, "../src/lib/agents/recover-expired-agent-dispatch.server.ts"),
      "utf8",
    );
    const leaseSource = readFileSync(
      join(import.meta.dir, "../src/lib/agents/recover-expired-agent-task.server.ts"),
      "utf8",
    );
    expect(dispatchSource).toContain("row.task_tenant_id !== row.mission_tenant_id");
    expect(dispatchSource).toContain("WHERE task_id=? AND mission_id=? AND tenant_id=?");
    expect(leaseSource).toContain("row.task_tenant_id !== row.mission_tenant_id");
    expect(leaseSource).toContain("WHERE task_id=? AND mission_id=? AND tenant_id=?");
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

  test("tenant recovery rejects lease candidates with inconsistent task ownership", async () => {
    await expect(recoverExpiredMissionWork(
      sequenceDatabase([
        { success: true, results: [] },
        { success: true, results: [{
          task_id: "task:test", lease_id: "lease:test", status: "claimed",
          task_tenant_id: "tenant:other", mission_tenant_id: "tenant:test",
        }] },
      ]),
      { authenticated: true, tenantId: "tenant:test", canRecoverTenantMissions: true },
      { maxRecoveries: 10 },
    )).rejects.toThrow("inconsistent lease ownership");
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

  test("scheduled recovery rejects expired leases with inconsistent task ownership", async () => {
    await expect(runScheduledMissionRecovery(
      selectionDatabase({
        success: true,
        results: [{
          kind: "lease", task_id: "task:test", target_id: "lease:test",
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
      aggregateQueueExamined: 0,
      aggregateQueueReconciled: 0,
      aggregateQueueConflicts: 0,
      aggregateQueuePending: 0,
      tenantsExamined: 0,
    });
  });

  test("mission scheduling rejects a truncated atomic D1 snapshot", async () => {
    await expect(dispatchReadyMissionTasks(
      missionSchedulerDatabase([
        { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
        { success: true, results: [] },
      ]),
      scheduler,
      dispatchInput,
      async () => null,
    )).rejects.toThrow("snapshot selection was not confirmed by D1");
  });

});
