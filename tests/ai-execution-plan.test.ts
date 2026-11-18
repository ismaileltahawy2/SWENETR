import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  deriveAiExecutionPlanDigest,
  deriveAiExecutionPlanReadiness,
  validateAiExecutionPlan,
} from "../src/lib/ai/execution-plan-contract";
import { persistAiExecutionPlan } from "../src/lib/ai/execution-plan-ledger";
import { listAgentCapabilities } from "../src/lib/ai/capability-registry";

const task = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "merchant-1" },
  tenantId: "tenant-1",
  intent: "read_merchant_order",
  mode: "read" as const,
  resourceScope: [{ type: "merchant_order", id: "order-1", tenantId: "tenant-1", expectedVersion: "v4" }],
  capabilityIds: ["orders.merchant.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

const planBase = {
  schemaVersion: 1 as const,
  planId: "33333333-3333-4333-8333-333333333333",
  taskId: task.taskId,
  tenantId: task.tenantId,
  policyVersion: task.policyVersion,
  steps: [{
    stepId: "read-order",
    capabilityId: "orders.merchant.read-own",
    operation: "read" as const,
    resourceType: "merchant_order",
    resourceId: "order-1",
    expectedVersion: "v4",
    dependsOn: [],
    rationale: "Read the requested order within the merchant's own tenant.",
  }],
  createdAt: "2026-11-13T10:01:00.000Z",
};

async function makePlan(overrides: Record<string, unknown> = {}) {
  const base = { ...planBase, ...overrides };
  const planDigest = await deriveAiExecutionPlanDigest(base as typeof planBase);
  return { ...base, planDigest };
}

function setup(taskInput = task) {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const path of [
    "migrations/0186_ai_task_state_ledger.sql",
    "migrations/0187_ai_task_state_transition_guards.sql",
    "migrations/0192_ai_task_execution_plan_ledger.sql",
    "migrations/0195_ai_execution_plan_integrity_guards.sql",
    "migrations/0196_ai_execution_plan_capability_resource_guards.sql",
    "migrations/0197_ai_execution_plan_sql_shape_guards.sql",
    "migrations/0207_ai_execution_plan_capability_registry_parity.sql",
    "migrations/0208_ai_execution_plan_dependency_cycle_guard.sql",
  ]) sqlite.exec(readFileSync(path, "utf8"));

  sqlite.prepare(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
     approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,'queued',0,?,?)`).run(
      taskInput.taskId, taskInput.tenantId, "human", "merchant-1", taskInput.mode, null, null,
      JSON.stringify(taskInput), taskInput.createdAt, taskInput.createdAt,
    );

  const db = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async first<T>() { return (sqlite.query(sql).get(...values as never[]) as T | null) ?? null; },
        async run() {
          const result = sqlite.query(sql).run(...values as never[]);
          return { meta: { changes: result.changes } };
        },
      };
    },
  };
  return { sqlite, db: db as never };
}

describe("AI declarative execution plan", () => {
  test("accepts an in-scope plan and explicitly marks it non-dispatchable", async () => {
    const plan = await makePlan();
    expect(await validateAiExecutionPlan(task, plan)).toMatchObject({
      accepted: true, dispatchable: false, reason: "planning_only",
    });
  });

  test("digest derivation rejects accessor-backed plans without invoking getters", async () => {
    let getterCalls = 0;
    const hostilePlan = Object.defineProperty({ ...planBase }, "planId", {
      enumerable: true,
      get() { getterCalls += 1; return planBase.planId; },
    });
    await expect(deriveAiExecutionPlanDigest(hostilePlan as typeof planBase)).rejects.toThrow();
    expect(getterCalls).toBe(0);
  });

  test("rejects accessor-backed task and plan inputs without invoking getters", async () => {
    let taskGetterCalls = 0;
    let planGetterCalls = 0;
    const hostileTask = Object.defineProperty({ ...task }, "taskId", {
      enumerable: true,
      get() { taskGetterCalls += 1; return task.taskId; },
    });
    const plan = await makePlan();
    const hostilePlan = Object.defineProperty({ ...plan }, "planId", {
      enumerable: true,
      get() { planGetterCalls += 1; return plan.planId; },
    });
    expect(await validateAiExecutionPlan(hostileTask, plan))
      .toEqual({ accepted: false, reason: "invalid_task" });
    expect(await validateAiExecutionPlan(task, hostilePlan))
      .toEqual({ accepted: false, reason: "invalid_plan" });
    expect(taskGetterCalls).toBe(0);
    expect(planGetterCalls).toBe(0);
  });

  test("rejects mismatched task, tenant, policy and out-of-scope resources", async () => {
    const plan = await makePlan();
    expect(await validateAiExecutionPlan({ ...task, taskId: "44444444-4444-4444-8444-444444444444" }, plan))
      .toEqual({ accepted: false, reason: "task_identity_mismatch" });
    expect(await validateAiExecutionPlan(task, { ...plan, tenantId: "tenant-2" }))
      .toEqual({ accepted: false, reason: "tenant_or_policy_mismatch" });
    expect(await validateAiExecutionPlan(task, { ...plan, policyVersion: "policy-v2" }))
      .toEqual({ accepted: false, reason: "tenant_or_policy_mismatch" });
    const outside = await makePlan({ steps: [{ ...planBase.steps[0], resourceId: "order-secret" }] });
    expect(await validateAiExecutionPlan(task, outside))
      .toEqual({ accepted: false, reason: "resource_out_of_scope" });
  });

  test("uses collision-safe resource identity when validating expected versions", async () => {
    const collidingTask = {
      ...task,
      resourceScope: [
        { type: "merchant_order", id: "x:y", tenantId: "tenant-1", expectedVersion: "v4" },
        { type: "merchant_order:x", id: "y", tenantId: "tenant-1", expectedVersion: "v5" },
      ],
    };
    const forgedPlan = await makePlan({
      steps: [{
        ...planBase.steps[0],
        resourceType: "merchant_order",
        resourceId: "x:y",
        expectedVersion: "v5",
      }],
    });
    expect(await validateAiExecutionPlan(collidingTask, forgedPlan))
      .toEqual({ accepted: false, reason: "resource_version_mismatch" });
  });

  test("rejects execute tasks, capabilities outside the task grant, and stale resource versions", async () => {
    const executeTask = { ...task, mode: "execute" as const, idempotencyKey: "execute-request-1", approvalRef: "approval-1" };
    expect(await validateAiExecutionPlan(executeTask, await makePlan()))
      .toEqual({ accepted: false, reason: "task_mode_not_supported" });

    const narrowerTask = { ...task, capabilityIds: ["catalog.public.read"] };
    expect(await validateAiExecutionPlan(narrowerTask, await makePlan()))
      .toEqual({ accepted: false, reason: "capability_out_of_task_scope" });

    const newerResourceVersion = {
      ...task,
      resourceScope: [{ ...task.resourceScope[0], expectedVersion: "v5" }],
    };
    expect(await validateAiExecutionPlan(newerResourceVersion, await makePlan()))
      .toEqual({ accepted: false, reason: "resource_version_mismatch" });
  });

  test("rejects plans created before or after the task validity window", async () => {
    const before = await makePlan({ createdAt: "2026-11-13T09:59:59.000Z" });
    expect(await validateAiExecutionPlan(task, before))
      .toEqual({ accepted: false, reason: "plan_outside_task_window" });
    const after = await makePlan({ createdAt: "2026-11-13T10:05:01.000Z" });
    expect(await validateAiExecutionPlan(task, after))
      .toEqual({ accepted: false, reason: "plan_outside_task_window" });
  });

  test("rejects unknown capabilities, operation escalation and missing dependencies", async () => {
    const unknown = await makePlan({ steps: [{ ...planBase.steps[0], capabilityId: "unknown.capability" }] });
    expect(await validateAiExecutionPlan(task, unknown))
      .toEqual({ accepted: false, reason: "unknown_capability" });
    const escalation = await makePlan({ steps: [{ ...planBase.steps[0], operation: "prepare" }] });
    expect(await validateAiExecutionPlan(task, escalation))
      .toEqual({ accepted: false, reason: "capability_operation_mismatch" });
    const missing = await makePlan({ steps: [{ ...planBase.steps[0], dependsOn: ["missing-step"] }] });
    expect(await validateAiExecutionPlan(task, missing))
      .toEqual({ accepted: false, reason: "dependency_missing" });
  });

  test("rejects cyclic dependencies and modified plan contents", async () => {
    const cyclic = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "a", dependsOn: ["b"] },
      { ...planBase.steps[0], stepId: "b", dependsOn: ["a"] },
    ] });
    expect(await validateAiExecutionPlan(task, cyclic))
      .toEqual({ accepted: false, reason: "dependency_cycle" });
    const plan = await makePlan();
    expect(await validateAiExecutionPlan(task, {
      ...plan, steps: [{ ...plan.steps[0], rationale: "tampered after approval" }],
    })).toEqual({ accepted: false, reason: "plan_digest_mismatch" });
  });

  test("persists one plan against the immutable task loaded from the database", async () => {
    const { sqlite, db } = setup();
    try {
      const plan = await makePlan();
      expect(await persistAiExecutionPlan(db, { taskId: task.taskId, plan })).toEqual({
        persisted: true, planId: plan.planId, taskId: task.taskId, dispatchable: false,
      });
      expect(await persistAiExecutionPlan(db, { taskId: task.taskId, plan }))
        .toEqual({ persisted: false, reason: "plan_already_persisted" });
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_execution_plans").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("database rejects plans missing required top-level JSON fields", async () => {
    const { sqlite } = setup();
    try {
      const plan = await makePlan();
      const sqlInsert = sqlite.prepare(`INSERT INTO ai_task_execution_plans
        (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
        VALUES (?,?,?,?,?,?,?)`);
      // Keep createdAt so the independent timestamp-consistency trigger passes;
      // the content guard must reject the missing schema and identity fields itself.
      expect(() => sqlInsert.run(
        plan.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify({ createdAt: plan.createdAt }), plan.createdAt,
      )).toThrow("plan content mismatch");

      const missingSteps = { ...plan, steps: undefined };
      expect(() => sqlInsert.run(
        plan.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify(missingSteps), plan.createdAt,
      )).toThrow("plan content mismatch");

      expect(() => sqlInsert.run(
        plan.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify({ ...plan, unexpected: true }), plan.createdAt,
      )).toThrow("plan content mismatch");
    } finally {
      sqlite.close();
    }
  });

  test("database accepts an acyclic multi-step dependency graph", async () => {
    const { sqlite } = setup();
    try {
      const plan = await makePlan({ steps: [
        { ...planBase.steps[0], stepId: "root", dependsOn: [] },
        { ...planBase.steps[0], stepId: "child", dependsOn: ["root"] },
      ] });
      const sqlInsert = sqlite.prepare(`INSERT INTO ai_task_execution_plans
        (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
        VALUES (?,?,?,?,?,?,?)`);
      expect(() => sqlInsert.run(
        plan.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify(plan), plan.createdAt,
      )).not.toThrow();
      expect(sqlite.query("SELECT count(*) AS count FROM ai_task_execution_plans").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("database rejects malformed step shapes and unparsable plan timestamps", async () => {
    const { sqlite } = setup();
    try {
      const sqlInsert = sqlite.prepare(`INSERT INTO ai_task_execution_plans
        (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
        VALUES (?,?,?,?,?,?,?)`);
      const malformedStep = await makePlan({
        steps: [{ ...planBase.steps[0], rationale: "" }],
      });
      expect(() => sqlInsert.run(
        malformedStep.planId, task.taskId, task.tenantId, task.policyVersion,
        malformedStep.planDigest, JSON.stringify(malformedStep), malformedStep.createdAt,
      )).toThrow("step schema violation");

      const invalidTimestamp = await makePlan({ createdAt: "not-a-date" });
      expect(() => sqlInsert.run(
        invalidTimestamp.planId, task.taskId, task.tenantId, task.policyVersion,
        invalidTimestamp.planDigest, JSON.stringify(invalidTimestamp), invalidTimestamp.createdAt,
      )).toThrow("timestamp is invalid");
    } finally {
      sqlite.close();
    }
  });

  test("0207 upgrades the already-installed 0192 and 0196 trigger definitions", () => {
    const sqlite = new Database(":memory:");
    try {
      sqlite.exec("PRAGMA foreign_keys=ON");
      for (const migrationPath of [
        "migrations/0186_ai_task_state_ledger.sql",
        "migrations/0187_ai_task_state_transition_guards.sql",
        "migrations/0192_ai_task_execution_plan_ledger.sql",
        "migrations/0195_ai_execution_plan_integrity_guards.sql",
        "migrations/0196_ai_execution_plan_capability_resource_guards.sql",
        "migrations/0197_ai_execution_plan_sql_shape_guards.sql",
      ]) sqlite.exec(readFileSync(migrationPath, "utf8"));

      const legacyContent = sqlite.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get("trg_ai_execution_plan_content_guard") as { sql: string };
      const legacyResource = sqlite.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get("trg_ai_execution_plan_capability_resource_guard") as { sql: string };
      expect(legacyContent.sql).not.toContain("merchants.public.directory.read");
      expect(legacyResource.sql).not.toContain("merchants.public.directory.read");

      sqlite.exec(readFileSync(
        "migrations/0207_ai_execution_plan_capability_registry_parity.sql",
        "utf8",
      ));

      const upgradedContent = sqlite.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get("trg_ai_execution_plan_content_guard") as { sql: string };
      const upgradedResource = sqlite.query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",
      ).get("trg_ai_execution_plan_capability_resource_guard") as { sql: string };
      expect(upgradedContent.sql).toContain("merchants.public.directory.read");
      expect(upgradedContent.sql).toContain("orders.customer.timeline.read-own");
      expect(upgradedResource.sql).toContain("merchants.public.directory.read");
      expect(upgradedResource.sql).toContain("orders.merchant.timeline.read-own");
    } finally {
      sqlite.close();
    }
  });

  test("forward SQL operation and resource maps stay aligned with the TypeScript registry", () => {
    const migration = readFileSync(
      "migrations/0207_ai_execution_plan_capability_registry_parity.sql",
      "utf8",
    );
    for (const capability of listAgentCapabilities()) {
      expect(migration).toContain(
        `WHEN '${capability.id}' THEN '${capability.mode}'`,
      );
      for (const resourceType of capability.resourceTypes) {
        expect(migration).toContain(
          `WHEN '${capability.id}' THEN '${resourceType}'`,
        );
      }
    }
  });

  test("database accepts every registered capability with its exact operation and resource type", async () => {
    for (const [index, capability] of listAgentCapabilities().entries()) {
      const suffix = String(index + 1).padStart(12, "0");
      const taskInput = {
        ...task,
        taskId: `60000000-0000-4000-8000-${suffix}`,
        mode: capability.mode,
        resourceScope: [{
          type: capability.resourceTypes[0],
          id: `resource-${index + 1}`,
          tenantId: task.tenantId,
          expectedVersion: "v1",
        }],
        capabilityIds: [capability.id],
      } as typeof task;
      const { sqlite } = setup(taskInput);
      try {
        const plan = await makePlan({
          planId: `50000000-0000-4000-8000-${suffix}`,
          taskId: taskInput.taskId,
          tenantId: taskInput.tenantId,
          policyVersion: taskInput.policyVersion,
          steps: [{
            stepId: `step-${index + 1}`,
            capabilityId: capability.id,
            operation: capability.mode,
            resourceType: capability.resourceTypes[0],
            resourceId: `resource-${index + 1}`,
            expectedVersion: "v1",
            dependsOn: [],
            rationale: "Validate the registered capability at the independent SQL boundary.",
          }],
        });
        expect(() => sqlite.prepare(`INSERT INTO ai_task_execution_plans
          (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
          VALUES (?,?,?,?,?,?,?)`).run(
            plan.planId, taskInput.taskId, taskInput.tenantId, taskInput.policyVersion,
            plan.planDigest, JSON.stringify(plan), plan.createdAt,
          )).not.toThrow();
      } finally {
        sqlite.close();
      }
    }
  });

  test("database rejects unknown capabilities, wrong operations and out-of-scope resources", async () => {
    const cases = [
      {
        taskInput: { ...task, capabilityIds: ["unknown.capability"] },
        step: { ...planBase.steps[0], capabilityId: "unknown.capability" },
      },
      {
        taskInput: task,
        step: { ...planBase.steps[0], operation: "prepare" as const },
      },
      {
        taskInput: task,
        step: { ...planBase.steps[0], resourceId: "order-outside-task-scope" },
      },
    ];

    for (const [index, item] of cases.entries()) {
      const { sqlite } = setup(item.taskInput);
      try {
        const plan = await makePlan({
          planId: `70000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
          steps: [item.step],
        });
        expect(() => sqlite.prepare(`INSERT INTO ai_task_execution_plans
          (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
          VALUES (?,?,?,?,?,?,?)`).run(
            plan.planId, item.taskInput.taskId, item.taskInput.tenantId,
            item.taskInput.policyVersion, plan.planDigest, JSON.stringify(plan), plan.createdAt,
          )).toThrow();
      } finally {
        sqlite.close();
      }
    }
  });

  test("database rejects a capability paired with another in-scope resource type", async () => {
    const alternateTask = {
      ...task,
      resourceScope: [{
        type: "customer_order",
        id: "order-1",
        tenantId: "tenant-1",
        expectedVersion: "v4",
      }],
    };
    const { sqlite } = setup(alternateTask);
    try {
      const mismatchedPlan = await makePlan({
        steps: [{
          ...planBase.steps[0],
          resourceType: "customer_order",
        }],
      });
      expect(() => sqlite.prepare(`INSERT INTO ai_task_execution_plans
        (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
        VALUES (?,?,?,?,?,?,?)`).run(
          mismatchedPlan.planId, alternateTask.taskId, alternateTask.tenantId,
          alternateTask.policyVersion, mismatchedPlan.planDigest,
          JSON.stringify(mismatchedPlan), mismatchedPlan.createdAt,
        )).toThrow("capability resource type mismatch");
    } finally {
      sqlite.close();
    }
  });

  test("database independently rejects an executable plan and immutable rows cannot change", async () => {
    const { sqlite, db } = setup();
    try {
      const plan = await makePlan();
      await persistAiExecutionPlan(db, { taskId: task.taskId, plan });
      expect(() => sqlite.prepare(`INSERT INTO ai_task_execution_plans
        (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
        VALUES (?,?,?,?,?,?,?)`).run(
          "55555555-5555-4555-8555-555555555555", task.taskId, task.tenantId,
          task.policyVersion, plan.planDigest,
          JSON.stringify({ ...plan, planId: "55555555-5555-4555-8555-555555555555",
            steps: [{ ...plan.steps[0], operation: "execute" }] }),
          plan.createdAt,
        )).toThrow();
      const sqlInsert = sqlite.prepare(`INSERT INTO ai_task_execution_plans
        (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
        VALUES (?,?,?,?,?,?,?)`);
      const forgedScope = {
        ...plan,
        planId: "66666666-6666-4666-8666-666666666666",
        steps: [{ ...plan.steps[0], resourceId: "order-secret" }],
      };
      expect(() => sqlInsert.run(
        forgedScope.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify(forgedScope), plan.createdAt,
      )).toThrow("scope violation");
      const forgedCapability = {
        ...plan,
        planId: "77777777-7777-4777-8777-777777777777",
        steps: [{ ...plan.steps[0], capabilityId: "finance.money.move" }],
      };
      expect(() => sqlInsert.run(
        forgedCapability.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify(forgedCapability), plan.createdAt,
      )).toThrow("scope violation");
      const staleVersion = {
        ...plan,
        planId: "99999999-9999-4999-8999-999999999999",
        steps: [{ ...plan.steps[0], expectedVersion: "v3" }],
      };
      expect(() => sqlInsert.run(
        staleVersion.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify(staleVersion), plan.createdAt,
      )).toThrow("version mismatch");
      const duplicateSteps = {
        ...plan,
        planId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        steps: [plan.steps[0], { ...plan.steps[0], rationale: "duplicate step identifier" }],
      };
      expect(() => sqlInsert.run(
        duplicateSteps.planId, task.taskId, task.tenantId, task.policyVersion,
        plan.planDigest, JSON.stringify(duplicateSteps), plan.createdAt,
      )).toThrow("duplicate step identifier");
      const cyclicPlan = await makePlan({
        planId: "88888888-8888-4888-8888-888888888888",
        steps: [
          { ...plan.steps[0], stepId: "a", dependsOn: ["b"] },
          { ...plan.steps[0], stepId: "b", dependsOn: ["a"] },
        ],
      });
      expect(() => sqlInsert.run(
        cyclicPlan.planId, task.taskId, task.tenantId, task.policyVersion,
        cyclicPlan.planDigest, JSON.stringify(cyclicPlan), cyclicPlan.createdAt,
      )).toThrow("plan content mismatch");
      expect(() => sqlite.query("UPDATE ai_task_execution_plans SET policy_version='forged'").run())
        .toThrow("immutable");
      expect(() => sqlite.query("DELETE FROM ai_task_execution_plans").run())
        .toThrow("append-only");
    } finally {
      sqlite.close();
    }
  });

  test("derives only root steps as ready and holds downstream steps", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "middle", dependsOn: ["root"] },
      { ...planBase.steps[0], stepId: "leaf", dependsOn: ["middle"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, {})).toEqual({
      accepted: true,
      readyStepIds: ["root"],
      waitingStepIds: ["middle", "leaf"],
      blockedStepIds: [],
    });
    expect(deriveAiExecutionPlanReadiness(plan, {
      root: "succeeded_with_valid_result",
    })).toEqual({
      accepted: true,
      readyStepIds: ["middle"],
      waitingStepIds: ["leaf"],
      blockedStepIds: [],
    });
  });

  test("propagates a failed predecessor to every dependent descendant", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "middle", dependsOn: ["root"] },
      { ...planBase.steps[0], stepId: "leaf", dependsOn: ["middle"] },
      { ...planBase.steps[0], stepId: "independent", dependsOn: [] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, { root: "failed" })).toEqual({
      accepted: true,
      readyStepIds: ["independent"],
      waitingStepIds: [],
      blockedStepIds: ["middle", "leaf"],
    });
  });

  test("accepts warning and approval evidence only as declared predecessor outcomes", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "warning-root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "approval-root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "warning-child", dependsOn: ["warning-root"] },
      { ...planBase.steps[0], stepId: "approval-child", dependsOn: ["approval-root"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, {
      "warning-root": "succeeded_with_warning",
      "approval-root": "human_approval_recorded",
    })).toMatchObject({
      accepted: true,
      readyStepIds: ["warning-child", "approval-child"],
      waitingStepIds: [],
      blockedStepIds: [],
    });
  });

  test("rejects unknown outcome keys, invalid outcomes and duplicate dependencies", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "child", dependsOn: ["root"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, { unknown: "failed" }))
      .toEqual({ accepted: false, reason: "invalid_plan" });
    expect(deriveAiExecutionPlanReadiness(plan, { root: "maybe" }))
      .toEqual({ accepted: false, reason: "invalid_plan" });
    const duplicate = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "child", dependsOn: ["root", "root"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(duplicate, {}))
      .toEqual({ accepted: false, reason: "invalid_plan" });
  });

  test("rejects cyclic graphs before deriving readiness", async () => {
    const cyclic = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "a", dependsOn: ["b"] },
      { ...planBase.steps[0], stepId: "b", dependsOn: ["a"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(cyclic, {}))
      .toEqual({ accepted: false, reason: "dependency_cycle" });
  });

  test("does not mark descendants ready when a predecessor is merely pending", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "child", dependsOn: ["root"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, { root: "stale" })).toEqual({
      accepted: true,
      readyStepIds: [],
      waitingStepIds: [],
      blockedStepIds: ["child"],
    });
  });

  test("blocks timeout, cancellation and policy-skipped prerequisite outcomes", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "timeout-root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "cancel-root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "skip-root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "timeout-child", dependsOn: ["timeout-root"] },
      { ...planBase.steps[0], stepId: "cancel-child", dependsOn: ["cancel-root"] },
      { ...planBase.steps[0], stepId: "skip-child", dependsOn: ["skip-root"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, {
      "timeout-root": "timed_out",
      "cancel-root": "cancelled",
      "skip-root": "explicitly_skipped_by_policy",
    })).toEqual({
      accepted: true,
      readyStepIds: [],
      waitingStepIds: [],
      blockedStepIds: ["timeout-child", "cancel-child", "skip-child"],
    });
  });

  test("does not schedule a node whose own outcome is already terminal", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "done", dependsOn: [] },
      { ...planBase.steps[0], stepId: "pending", dependsOn: [] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, { done: "succeeded_with_valid_result" })).toEqual({
      accepted: true,
      readyStepIds: ["pending"],
      waitingStepIds: [],
      blockedStepIds: [],
    });
  });

  test("rejects persisted task outcomes that appear before their prerequisites", async () => {
    const plan = await makePlan({ steps: [
      { ...planBase.steps[0], stepId: "root", dependsOn: [] },
      { ...planBase.steps[0], stepId: "middle", dependsOn: ["root"] },
      { ...planBase.steps[0], stepId: "leaf", dependsOn: ["middle"] },
    ] });
    expect(deriveAiExecutionPlanReadiness(plan, {
      middle: "succeeded_with_valid_result",
    })).toEqual({ accepted: false, reason: "dependency_outcome_conflict" });
    expect(deriveAiExecutionPlanReadiness(plan, {
      root: "failed",
      middle: "succeeded_with_valid_result",
      leaf: "succeeded_with_valid_result",
    })).toEqual({ accepted: false, reason: "dependency_outcome_conflict" });
  });
});
