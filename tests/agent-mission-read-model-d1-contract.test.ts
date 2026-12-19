import type { D1Database } from "@cloudflare/workers-types";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { readAgentMissionProgress } from "../src/lib/agents/read-agent-mission-progress.server";
import { syncAgentMissionAggregate } from "../src/lib/agents/sync-agent-mission-aggregate.server";

type ReadResult = { success: boolean; results: unknown[] };

function makeDatabase(reads: ReadResult[], throwBatch = false) {
  let index = 0;
  let batchCalls = 0;
  const statement = {
    bind() { return statement; },
    async first<T>() { return { mission_id: "mission:test", status: "running" } as T; },
    async all<T>() {
      const result = reads[index++] ?? { success: false, results: [] };
      return result as { success: boolean; results: T[] };
    },
  };
  const db = {
    prepare() { return statement; },
    async batch(statements: unknown[]) {
      batchCalls += 1;
      if (throwBatch) throw new Error("simulated D1 batch transport failure");
      if (statements.length === 3) {
        return statements.map(() => reads[index++] ?? { success: false, results: [] });
      }
      return [];
    },
  } as unknown as D1Database;
  return { db, batchCalls: () => batchCalls };
}

describe("mission read models require confirmed D1 source rows", () => {

  test("mission creation replay requires confirmed task-id reads in both replay branches", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/create-agent-mission.server.ts"),
      "utf8",
    );
    expect(source.split("rows.success !== true || !Array.isArray(rows.results)").length - 1).toBe(2);
    expect(source).toContain("function mapPersistedTaskIds(");
    expect(source.split("mapPersistedTaskIds(rows.results, proposal.tasks.map(task => task.taskKey))").length - 1).toBe(2);
    expect(source).toContain("if (rows.length !== expectedTaskKeys.length) return null;");
    expect(source).not.toContain("Object.fromEntries(rows.results.map");
  });
  test("aggregate synchronization refuses an incomplete write batch without an audit result", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
      { success: true, results: [{
        task_id: "task:test", mission_id: "mission:test", tenant_id: "tenant:test", task_key: "task:test", status: "running",
        not_before_epoch_seconds: 0, deadline_epoch_seconds: null,
      }] },
      { success: true, results: [] },
    ]);
    expect(await syncAgentMissionAggregate(fixture.db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(fixture.batchCalls()).toBe(2);
  });

  test("aggregate synchronization refuses an unconfirmed task read before any write", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", status: "running" }] },
      { success: false, results: [] },
      { success: true, results: [] },
    ]);
    expect(await syncAgentMissionAggregate(fixture.db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("aggregate synchronization refuses an unconfirmed dependency read before any write", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", status: "running" }] },
      { success: true, results: [] },
      { success: false, results: [] },
    ]);
    expect(await syncAgentMissionAggregate(fixture.db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("mission progress scopes task and dependency reads to the verified tenant", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/read-agent-mission-progress.server.ts"),
      "utf8",
    );
    expect(source).toContain("WHERE task.mission_id=? AND mission.tenant_id=?");
    expect(source).toContain("WHERE edge.mission_id=? AND mission.tenant_id=?");
    expect(source).toContain("task.tenant_id !== reader.tenantId");
    expect(source).toContain("prerequisite_tenant_id !== reader.tenantId");
    expect(source).toContain(").bind(missionId,reader.tenantId)");
  });

  test("mission progress rejects an unknown persisted mission status", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{
        mission_id: "mission:test", tenant_id: "tenant:test",
        requester_principal_type: "user", requester_principal_id: "user:test",
        status: "corrupt_status",
      }] },
      { success: true, results: [] },
      { success: true, results: [] },
    ]);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("mission progress reads mission, tasks and dependencies in one confirmed D1 batch", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", tenant_id: "tenant:test", requester_principal_type: "user", requester_principal_id: "user:test", status: "running" }] },
      { success: true, results: [] },
      { success: true, results: [] },
    ]);
    const result = await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    );
    expect(result.status).toBe("ok");
    expect(fixture.batchCalls()).toBe(1);
  });

  test("mission progress converts a thrown D1 snapshot read into conflict", async () => {
    const fixture = makeDatabase([], true);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("mission progress refuses an unconfirmed task read", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", tenant_id: "tenant:test", requester_principal_type: "user", requester_principal_id: "user:test", status: "running" }] },
      { success: false, results: [] },
      { success: true, results: [] },
    ]);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("mission progress refuses an unconfirmed dependency read", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", tenant_id: "tenant:test", requester_principal_type: "user", requester_principal_id: "user:test", status: "running" }] },
      { success: true, results: [] },
      { success: false, results: [] },
    ]);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("mission progress fails closed when persisted task state is invalid", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", tenant_id: "tenant:test", requester_principal_type: "user", requester_principal_id: "user:test", status: "running" }] },
      { success: true, results: [{
        task_id: "task:test", mission_id: "mission:test", tenant_id: "tenant:test", task_key: "task:test", status: "corrupt_status",
        not_before_epoch_seconds: 0, deadline_epoch_seconds: null,
      }] },
      { success: true, results: [] },
    ]);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("mission progress rejects persisted tasks owned by a different tenant", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", tenant_id: "tenant:test", requester_principal_type: "user", requester_principal_id: "user:test", status: "running" }] },
      { success: true, results: [{
        task_id: "task:test", mission_id: "mission:test", tenant_id: "tenant:other",
        task_key: "task:test", status: "running", not_before_epoch_seconds: 0,
        deadline_epoch_seconds: null,
      }] },
      { success: true, results: [] },
    ]);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("aggregate synchronization rejects persisted tasks owned by a different tenant", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", status: "running" }] },
      { success: true, results: [{
        task_id: "task:test", mission_id: "mission:test", tenant_id: "tenant:other",
        task_key: "task:test", status: "running", not_before_epoch_seconds: 0,
        deadline_epoch_seconds: null,
      }] },
      { success: true, results: [] },
    ]);
    expect(await syncAgentMissionAggregate(fixture.db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("mission progress rejects orphaned dependency endpoints", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", tenant_id: "tenant:test", requester_principal_type: "user", requester_principal_id: "user:test", status: "running" }] },
      { success: true, results: [] },
      { success: true, results: [{
        task_key: null, depends_on_task_key: null,
        task_mission_id: null, task_tenant_id: null,
        prerequisite_mission_id: null, prerequisite_tenant_id: null,
      }] },
    ]);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("mission progress preserves missing dependency endpoints for validation", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/read-agent-mission-progress.server.ts"),
      "utf8",
    );
    expect(source).toContain("LEFT JOIN agent_tasks task ON task.task_id=edge.task_id");
    expect(source).toContain("LEFT JOIN agent_tasks prerequisite ON prerequisite.task_id=edge.depends_on_task_id");
  });

  test("mission progress rejects cross-tenant dependency endpoints", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", tenant_id: "tenant:test", requester_principal_type: "user", requester_principal_id: "user:test", status: "running" }] },
      { success: true, results: [] },
      { success: true, results: [{
        task_key: "task:test", depends_on_task_key: "dependency:other",
        task_mission_id: "mission:test", task_tenant_id: "tenant:test",
        prerequisite_mission_id: "mission:other", prerequisite_tenant_id: "tenant:other",
      }] },
    ]);
    expect(await readAgentMissionProgress(
      fixture.db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

  test("aggregate synchronization rejects orphaned dependency endpoints", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", status: "running" }] },
      { success: true, results: [] },
      { success: true, results: [{
        task_id: null, task_key: null, depends_on_task_id: null,
        depends_on_task_key: null, dependency_order: 0,
        task_mission_id: null, task_tenant_id: null,
        prerequisite_mission_id: null, prerequisite_tenant_id: null,
      }] },
    ]);
    expect(await syncAgentMissionAggregate(fixture.db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("aggregate synchronization rejects cross-tenant dependency endpoints", async () => {
    const fixture = makeDatabase([
      { success: true, results: [{ mission_id: "mission:test", status: "running" }] },
      { success: true, results: [] },
      { success: true, results: [{
        task_id: "task:test", task_key: "task:test", depends_on_task_id: "dependency:other",
        depends_on_task_key: "dependency:other", dependency_order: 0,
        task_mission_id: "mission:test", task_tenant_id: "tenant:test",
        prerequisite_mission_id: "mission:other", prerequisite_tenant_id: "tenant:other",
      }] },
    ]);
    expect(await syncAgentMissionAggregate(fixture.db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("aggregate synchronization catches failures from both the write and acknowledgement-recovery read", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/sync-agent-mission-aggregate.server.ts"),
      "utf8",
    );
    expect(source).toContain("async function syncAgentMissionAggregateInternal(");
    expect(source).toContain("return await syncAgentMissionAggregateInternal(db,tenantId,missionId);");
    expect(source).toContain('catch {\n    return {status:"conflict"};\n  }');
  });


  test("aggregate synchronization returns conflict when its write and recovery read both throw", async () => {
    let batchCalls = 0;
    const statement = {
      bind() { return statement; },
      async first<T>() {
        throw new Error("simulated acknowledgement recovery read failure");
      },
    };
    const db = {
      prepare() { return statement; },
      async batch(statements: unknown[]) {
        batchCalls += 1;
        if (statements.length === 3) {
          return [
            { success: true, results: [{ mission_id: "mission:test", status: "ready" }] },
            { success: true, results: [{
              task_id: "task:test", mission_id: "mission:test", tenant_id: "tenant:test", task_key: "task:test", status: "running",
              not_before_epoch_seconds: 0, deadline_epoch_seconds: null,
            }] },
            { success: true, results: [] },
          ];
        }
        throw new Error("simulated D1 write acknowledgement failure");
      },
    } as unknown as D1Database;

    expect(await syncAgentMissionAggregate(db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(batchCalls).toBe(2);
  });

  test("aggregate synchronization converts a thrown snapshot batch into conflict", async () => {
    const fixture = makeDatabase([], true);
    expect(await syncAgentMissionAggregate(fixture.db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
    expect(fixture.batchCalls()).toBe(1);
  });

  test("aggregate synchronization reads mission, tasks and dependencies from one D1 snapshot", () => {
    const source = readFileSync(
      join(import.meta.dir, "../src/lib/agents/sync-agent-mission-aggregate.server.ts"),
      "utf8",
    );
    expect(source).toContain("readonly mission_id: string;");
    expect(source).toContain("readonly tenant_id: string;");
    expect(source).toContain("actual.tenant_id IS NOT json_extract(expected.value,'$.tenantId')");
    expect(source).toContain("actual_task.tenant_id IS NOT json_extract(expected.value,'$.taskTenantId')");
    expect(source).toContain("actual_prerequisite.tenant_id IS NOT json_extract(expected.value,'$.prerequisiteTenantId')");
    expect(source).toContain("tenantId:task.tenant_id");
    expect(source).toContain("taskTenantId:edge.task_tenant_id");
    expect(source).toContain("readResults=await db.batch([");
    expect(source).toContain("WHERE task.mission_id=? AND mission.tenant_id=?");
    expect(source).toContain("WHERE edge.mission_id=? AND mission.tenant_id=?");
    expect(source).toContain("task.tenant_id!==tenantId");
    expect(source).toContain("prerequisite_tenant_id!==tenantId");
    expect(source).toContain("readResults.length!==3");
    expect(source).toContain("const mission=missionResult.results[0] as MissionRow | undefined;");
    expect(source).toContain("const tasks=taskResult.results as TaskRow[];");
    expect(source).toContain("const dependencyRows=dependencyResult.results");
  });


  test("aggregate synchronization rejects a truncated D1 snapshot result array", async () => {
    const statement = { bind() { return statement; } };
    const db = {
      prepare() { return statement; },
      async batch() { return [{ success: true, results: [] }]; },
    } as unknown as D1Database;
    expect(await syncAgentMissionAggregate(db, "tenant:test", "mission:test"))
      .toEqual({ status: "conflict" });
  });

  test("mission progress rejects a truncated D1 snapshot result array", async () => {
    const statement = { bind() { return statement; } };
    const db = {
      prepare() { return statement; },
      async batch() {
        return [{ success: true, results: [{
          mission_id: "mission:test", tenant_id: "tenant:test",
          requester_principal_type: "user", requester_principal_id: "user:test",
          status: "running",
        }] }];
      },
    } as unknown as D1Database;
    expect(await readAgentMissionProgress(
      db,
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTenantMissions: true,
      },
      "mission:test",
    )).toEqual({ status: "conflict" });
  });

});
