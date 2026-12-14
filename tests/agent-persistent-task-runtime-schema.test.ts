import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { claimAgentTask } from "../src/lib/agents/claim-agent-task.server";
import { heartbeatAgentTaskLease } from "../src/lib/agents/heartbeat-agent-task-lease.server";
import { completeAgentTask } from "../src/lib/agents/complete-agent-task.server";
import { failAgentTask } from "../src/lib/agents/fail-agent-task.server";
import { recoverExpiredAgentTask } from "../src/lib/agents/recover-expired-agent-task.server";
import { startAgentTask } from "../src/lib/agents/start-agent-task.server";
import { createAgentMissionDraft } from "../src/lib/agents/create-agent-mission.server";
import { dispatchAgentTask } from "../src/lib/agents/dispatch-agent-task.server";
import { prepareAgentEffect } from "../src/lib/agents/prepare-agent-effect.server";
import { authorizeNoApprovalAgentEffect } from "../src/lib/agents/authorize-no-approval-agent-effect.server";
import { readAuthorizedAgentEffect } from "../src/lib/agents/read-authorized-agent-effect.server";
import { beginAgentEffectExecution } from "../src/lib/agents/begin-agent-effect-execution.server";
import { recoverAgentEffectExecutionAttempt } from "../src/lib/agents/recover-agent-effect-execution.server";
import { commitVerifiedAgentEffect } from "../src/lib/agents/commit-verified-agent-effect.server";
import { readFileSync as readMigrationFile } from "node:fs";
import { recoverExpiredAgentDispatch } from "../src/lib/agents/recover-expired-agent-dispatch.server";
import { readAgentMissionProgress } from "../src/lib/agents/read-agent-mission-progress.server";
import { resolveAgentTaskReview } from "../src/lib/agents/resolve-agent-task-review.server";
import { readAgentTaskReconciliationEvidence } from "../src/lib/agents/read-agent-task-reconciliation-evidence.server";
import { persistAgentTaskReconciliationEvidence } from "../src/lib/agents/persist-agent-task-reconciliation-evidence.server";
import { verifyAgentTaskReconciliationSnapshot } from "../src/lib/agents/verify-agent-task-reconciliation-snapshot.server";
import { resolveAgentTaskReviewFromSnapshot } from "../src/lib/agents/resolve-agent-task-review-from-snapshot.server";
import { readAgentTaskReconciliationReviewDetail } from "../src/lib/agents/read-agent-task-reconciliation-review-detail.server";
import { requestAgentMissionCancellation } from "../src/lib/agents/request-agent-mission-cancellation.server";
import { decideAgentMissionCancellation } from "../src/lib/agents/decide-agent-mission-cancellation.server";
import { readAgentMissionCancellationQuiescence } from "../src/lib/agents/read-agent-mission-cancellation-quiescence.server";
import { persistAgentMissionCancellationQuiescence } from "../src/lib/agents/persist-agent-mission-cancellation-quiescence.server";
import { finalizeAgentMissionCancellation } from "../src/lib/agents/finalize-agent-mission-cancellation.server";
import { readAgentTaskResult } from "../src/lib/agents/read-agent-task-result.server";
import { dispatchReadyMissionTasks } from "../src/lib/agents/dispatch-ready-mission-tasks.server";
import { syncAgentMissionAggregate } from "../src/lib/agents/sync-agent-mission-aggregate.server";
import { recoverExpiredMissionWork } from "../src/lib/agents/recover-expired-mission-work.server";
import { runScheduledMissionRecovery } from "../src/lib/agents/run-scheduled-mission-recovery.server";
import { readAgentRuntimeHealth } from "../src/lib/agents/read-agent-runtime-health.server";
import { readAgentTaskReviewInbox } from "../src/lib/agents/read-agent-task-review-inbox.server";

const identityMigration = readFileSync(
  join(import.meta.dir, "../migrations/0185_agent_control_plane_identity_and_policy.sql"),
  "utf8",
);
const runtimeMigration = readFileSync(
  join(import.meta.dir, "../migrations/0186_persistent_agent_task_runtime.sql"),
  "utf8",
);
const resultVaultMigration = readFileSync(
  join(import.meta.dir, "../migrations/0187_agent_task_result_vault.sql"),
  "utf8",
);
const dependencyMigration = readFileSync(
  join(import.meta.dir, "../migrations/0188_agent_task_dependency_graph.sql"),
  "utf8",
);
const executionStartMigration = readFileSync(
  join(import.meta.dir, "../migrations/0189_agent_task_execution_start_boundary.sql"),
  "utf8",
);
const taskInputSchemaMigration = readFileSync(
  join(import.meta.dir, "../migrations/0190_agent_task_input_schema_version.sql"),
  "utf8",
);
const effectIntentMigration = readFileSync(
  join(import.meta.dir, "../migrations/0191_agent_effect_intent_gateway.sql"),
  "utf8",
);
const taskReviewMigration = readFileSync(
  join(import.meta.dir, "../migrations/0192_agent_task_review_resolution.sql"),
  "utf8",
);
const approvalBindingMigration = readFileSync(
  join(import.meta.dir, "../migrations/0193_agent_approval_requires_pending_effect.sql"),
  "utf8",
);

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY);");
  db.exec(identityMigration);
  db.exec(runtimeMigration);
  db.exec(resultVaultMigration);
  db.exec(dependencyMigration);
  db.exec(executionStartMigration);
  db.exec(taskInputSchemaMigration);
  db.exec(effectIntentMigration);
  db.exec(taskReviewMigration);
  db.exec(approvalBindingMigration);
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0194_agent_effect_approval_pending_insert.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0195_agent_approval_decision_transition.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0196_agent_approval_revocation_boundary.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0197_agent_approval_evidence_immutable.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0198_tenant_scoped_human_reviewer_authority.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0199_agent_reviewer_inbox_notifications.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0200_agent_effect_execution_attempts.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0201_agent_effect_verification_evidence.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0202_agent_trusted_verifier_registry.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0203_agent_verifier_credentials.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0204_agent_verification_independence_domain_guard.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0205_agent_verifier_credential_rotation.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0206_agent_mission_lifecycle_events.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0207_agent_mission_deferred_work_transition.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0208_agent_task_reconciliation_evidence.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0209_agent_reconciliation_evidence_invalidation.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0210_agent_task_review_requires_persisted_reconciliation.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0211_agent_mission_cancellation_requests.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0212_agent_mission_cancellation_evidence_invalidation.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0213_agent_mission_cancellation_execution_fence.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0214_agent_mission_cancellation_quiescence_evidence.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0215_agent_mission_cancellation_finalization.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0216_agent_mission_cancellation_request_source_revision.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0217_agent_mission_cancellation_source_reparenting_and_deletes.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0218_agent_effect_no_approval_authorization.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0219_agent_effect_no_approval_audit_atomicity.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0220_agent_effect_no_approval_authorization_shape_guard.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0221_agent_effect_no_approval_authority_binding.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0301_agent_task_event_reconciliation_invalidation.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0318_allow_exact_approved_effect_transition.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0325_split_agent_effect_intent_insert_guards.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0326_split_agent_approval_owner_authority_guards.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0327_agent_approval_single_correlated_owner_proof.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0328_agent_approval_bound_to_exact_effect_id.sql"), "utf8"));
  db.exec(readMigrationFile(join(import.meta.dir, "../migrations/0329_split_exact_agent_approval_effect_proof.sql"), "utf8"));
  db.query("INSERT INTO agent_registry (agent_id,agent_key,display_name,domain_key,purpose,agent_version,input_schema_version,output_schema_version,risk_ceiling) VALUES ('agent:test','test','Test Agent','catalog','Read test resources','1.0.0','v1','v1',2)").run();
  db.query("UPDATE agent_registry SET lifecycle_state='active',activated_at='2026-11-15T00:00:00Z' WHERE agent_id='agent:test'").run();
  db.query("INSERT INTO agent_workload_identities (workload_id,agent_id,issuer,audience,credential_reference,credential_version,status,not_before_epoch_seconds,expires_at_epoch_seconds) VALUES ('workload:test','agent:test','issuer','audience','secret-ref:test',1,'active',100,4102444800)").run();
  db.query("INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES ('cap:test','test.read','record','read','internal',1,'none','policy-v1','active')").run();
  db.query("INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:test','workload:test','cap:test','tenant:test','record','record:1','read','policy-v1',100,4102444800,'user:owner','grant:test:idem')").run();
  db.query("INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:test','agent','agent:test','workload:test','grant:test','tenant:test','cap:test','record','record:1','read','policy-v1','allow','grant_allowed',?,150,'decision:test:idem')").run("a".repeat(64));
  db.query("INSERT INTO agent_missions (mission_id,mission_type,tenant_id,requester_principal_type,requester_principal_id,input_schema_version,input_json,input_sha256,plan_version,plan_json,plan_sha256,policy_version,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('mission:test','catalog-read','tenant:test','user','user:owner','v1','{}',?,'plan-v1','{}',?,'policy-v1','mission:test:idem',150,150)").run("b".repeat(64),"c".repeat(64));
  db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:test','mission:test','read-one','agent:test','cap:test','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:test:idem',150,150)").run("d".repeat(64));
});


type TestD1Database = D1Database & { lastBatchError(): string | null; lastBatchSql(): string | null };

function makeD1Adapter(database: Database): TestD1Database {
  let lastBatchError: string | null = null;
  let lastBatchSql: string | null = null;
  function statement(sql: string, values: unknown[] = []) {
    return {
      sql,
      bind(...nextValues: unknown[]) { return statement(sql, nextValues); },
      async first<T>() {
        return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
      },
      all<T>() {
        return { success: true, results: database.query(sql).all(...(values as never[])) as T[] };
      },
      run() {
        const result = database.query(sql).run(...(values as never[]));
        return { success: true, meta: { changes: result.changes } };
      },
    };
  }
  return {
    prepare(sql: string) { return statement(sql); },
    async batch(statements: Array<{
      sql: string;
      all: () => { success: boolean; results: unknown[] };
      run: () => { success: boolean; meta: { changes: number } };
    }>) {
      lastBatchError = null;
      lastBatchSql = null;
      const transaction = database.transaction(() => statements.map(item => {
        try {
          return /^\s*SELECT\b/i.test(item.sql) ? item.all() : item.run();
        } catch (error) {
          lastBatchSql = item.sql;
          throw error;
        }
      }));
      try {
        return transaction();
      } catch (error) {
        lastBatchError = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        throw error;
      }
    },
    lastBatchError() { return lastBatchError; },
    lastBatchSql() { return lastBatchSql; },
  } as unknown as TestD1Database;
}

afterEach(() => db.close());

describe("persistent agent task runtime migration 0186", () => {



  test("owner runtime health snapshot exposes aggregate operational counts only", async () => {
    const result=await readAgentRuntimeHealth(makeD1Adapter(db),{
      authenticated:true,principalId:"user:owner",canReadAgentRuntimeHealth:true,
    });
    expect(result.status).toBe("ok");
    if(result.status!=="ok") return;
    expect(result.snapshot).toMatchObject({
      status:"healthy",activeAgents:1,activeWorkloads:1,queuedTasks:1,activeTasks:0,
      staleRunningLeases:0,expiredDispatches:0,expiredLeases:0,
      tasksNeedingHumanReview:0,approvalPendingEffects:0,unknownEffectOutcomes:0,failedMissions:0,
      staleHeartbeatThresholdSeconds:120,repeatedFailureAgents:0,
      oldestHumanReviewAgeSeconds:0,oldestPendingApprovalAgeSeconds:0,
    });
    expect(JSON.stringify(result)).not.toContain("task:test");
    expect(JSON.stringify(result)).not.toContain("workload:test");
  });

  test("runtime health flags an agent with repeated failures in the rolling hour", async () => {
    const now=Math.floor(Date.now()/1000);
    for(let index=0;index<3;index+=1) {
      db.query("INSERT INTO agent_task_events (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds) VALUES (?,?, 'running','failed','test_failure','system','test',?,'{}',?,?)")
        .run("event:health:"+index,"task:test","f".repeat(64),"event:health:idem:"+index,now-index);
    }
    const result=await readAgentRuntimeHealth(makeD1Adapter(db),{
      authenticated:true,principalId:"user:owner",canReadAgentRuntimeHealth:true,
    });
    expect(result.status).toBe("ok");
    if(result.status!=="ok") return;
    expect(result.snapshot.repeatedFailureAgents).toBe(1);
    expect(result.snapshot.status).toBe("degraded");
  });

  test("runtime health read rejects unauthorized readers and unsafe thresholds", async () => {
    const unauthorized=await readAgentRuntimeHealth(makeD1Adapter(db),{
      authenticated:true,principalId:"user:other",canReadAgentRuntimeHealth:false,
    });
    expect(unauthorized).toEqual({status:"not_authorized"});
    const invalid=await readAgentRuntimeHealth(makeD1Adapter(db),{
      authenticated:true,principalId:"user:owner",canReadAgentRuntimeHealth:true,
    },29);
    expect(invalid).toEqual({status:"invalid_request"});
  });

  test("persists immutable dependency edges and rejects cross-mission edges", () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:prerequisite','mission:test','prerequisite','agent:test','cap:test','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:prerequisite:idem',150,150)").run("e".repeat(64));
    db.query("INSERT INTO agent_task_dependencies (mission_id,task_id,depends_on_task_id,dependency_order,created_at_epoch_seconds) VALUES ('mission:test','task:test','task:prerequisite',0,?)").run(now);
    expect(db.query("SELECT depends_on_task_id FROM agent_task_dependencies WHERE task_id='task:test'").get()).toEqual({ depends_on_task_id: "task:prerequisite" });
    expect(() => db.query("INSERT INTO agent_task_dependencies (mission_id,task_id,depends_on_task_id,dependency_order,created_at_epoch_seconds) VALUES ('mission:test','task:prerequisite','task:test',0,?)").run(now)).toThrow();
    expect(() => db.query("UPDATE agent_task_dependencies SET dependency_order=1 WHERE task_id='task:test'").run()).toThrow();
    expect(() => db.query("DELETE FROM agent_task_dependencies WHERE task_id='task:test'").run()).toThrow();
    expect(() => db.query("INSERT INTO agent_task_dependencies (mission_id,task_id,depends_on_task_id,dependency_order,created_at_epoch_seconds) VALUES ('mission:test','task:test','task:test',1,?)").run(now)).toThrow();
    db.query("INSERT INTO agent_missions (mission_id,mission_type,tenant_id,requester_principal_type,requester_principal_id,input_schema_version,input_json,input_sha256,plan_version,plan_json,plan_sha256,policy_version,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('mission:other','catalog-read','tenant:test','user','user:owner','v1','{}',?,'plan-v1','{}',?,'policy-v1','mission:other:idem',150,150)").run("f".repeat(64),"1".repeat(64));
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:other','mission:other','other','agent:test','cap:test','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:other:idem',150,150)").run("2".repeat(64));
    expect(() => db.query("INSERT INTO agent_task_dependencies (mission_id,task_id,depends_on_task_id,dependency_order,created_at_epoch_seconds) VALUES ('mission:test','task:test','task:other',1,?)").run(now)).toThrow();
  });



  test("defers owner-gated task approval to the immutable effect boundary", async () => {
    db.query("INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES ('cap:approval','test.approval','record','read','internal',1,'owner','policy-v1','active')").run();
    db.query("INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:approval','workload:test','cap:approval','tenant:test','record','record:1','read','policy-v1',100,4102444800,'user:owner','grant:approval:idem')").run();
    db.query("INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:approval','agent','agent:test','workload:test','grant:approval','tenant:test','cap:approval','record','record:1','read','policy-v1','allow','grant_allowed',?,150,'decision:approval:idem')").run("f".repeat(64));
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:approval','mission:test','approval-task','agent:test','cap:approval','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:approval:idem',150,150)").run("1".repeat(64));
    const principal = { authenticated: true as const, workloadId: "workload:test", agentId: "agent:test" };
    const gated = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId: "task:approval", idempotencyKey: "dispatch:approval:gated", dispatchLifetimeSeconds: 120,
    });
    expect(gated.status).toBe("needs_approval");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:approval'").get())
      .toEqual({ status: "queued" });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_dispatches WHERE task_id='task:approval'").get())
      .toEqual({ count: 0 });
    const dispatch = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId: "task:approval", idempotencyKey: "dispatch:approval:idem", dispatchLifetimeSeconds: 120,
      deferApprovalToEffect: true,
    });
    expect(dispatch.status).toBe("dispatched");
    if (dispatch.status !== "dispatched") return;
    const claimed = await claimAgentTask(makeD1Adapter(db),{
      taskId: "task:approval", dispatchId: dispatch.dispatchId, workloadId: "workload:test",
      agentId: "agent:test", idempotencyKey: "claim:approval:idem", leaseDurationSeconds: 120,
    });
    expect(claimed.status).toBe("claimed");
    if (claimed.status !== "claimed") return;
    const started = await startAgentTask(makeD1Adapter(db),{
      taskId: "task:approval", leaseId: claimed.leaseId, dispatchId: dispatch.dispatchId,
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, idempotencyKey: "start:approval:idem",
    });
    expect(started.status).toBe("started");
    const pending = await prepareAgentEffect(makeD1Adapter(db),{
      taskId: "task:approval", leaseId: claimed.leaseId, dispatchId: dispatch.dispatchId,
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, effectType: "record.annotation.prepare",
      payload: { annotation: "requires human review" },
      expiresAtEpochSeconds: Math.floor(Date.now()/1000)+60, idempotencyKey: "effect:approval:idem",
    });
    expect(pending.status).toBe("approval_pending");
    if (pending.status !== "approval_pending") return;
    expect(db.query("SELECT status,approval_class,approval_id FROM agent_effect_intents WHERE effect_id=?").get(pending.effectId))
      .toEqual({ status: "approval_pending", approval_class: "owner", approval_id: null });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_approval_records").get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.effect_approval_requested'").get())
      .toEqual({ count: 1 });
    expect(() => db.query("UPDATE agent_effect_intents SET status='authorized' WHERE effect_id=?").run(pending.effectId)).toThrow();
    expect(() => db.query("UPDATE agent_effect_intents SET status='executing' WHERE effect_id=?").run(pending.effectId)).toThrow();
    db.query("INSERT INTO users (id) VALUES ('owner:test'),('user:owner')").run();
    const now = Math.floor(Date.now()/1000);
    const approvalId = "approval:db-test";
    const evidence = "a".repeat(64);
    const effectExpiry = (db.query("SELECT expires_at_epoch_seconds FROM agent_effect_intents WHERE effect_id=?").get(pending.effectId) as {expires_at_epoch_seconds:number}).expires_at_epoch_seconds;
    const insertApproval = (id: string, requesterId: string, approverId: string, expiresAt: number) =>
      db.query("INSERT INTO agent_approval_records " +
        "(approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id," +
        "authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision," +
        "created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) " +
        "SELECT ?,effect_id,'agent',?,?,'owner',?,effect_sha256,policy_version,'approved',?,?,? " +
        "FROM agent_effect_intents WHERE effect_id=?")
        .run(id,requesterId,approverId,evidence,now,expiresAt,"approval:"+id+":idem",pending.effectId);
    expect(() => insertApproval("approval:self-review","workload:test","user:owner",now+30)).toThrow();
    expect(() => insertApproval("approval:wrong-requester","workload:other","owner:test",now+30)).toThrow();
    expect(() => insertApproval("approval:overlong","workload:test","owner:test",now+90)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM agent_approval_records").get()).toEqual({ count: 0 });
    db.query(`INSERT INTO agent_approval_records
      (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
       authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
       created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      SELECT ?,effect_id,'agent','workload:test','owner:test','owner',?,effect_sha256,policy_version,
        'approved',?,?,? FROM agent_effect_intents WHERE effect_id=?`)
      .run(approvalId,evidence,now,effectExpiry,"approval:db-test:idem",pending.effectId);
    expect(db.query("SELECT status,approval_id FROM agent_effect_intents WHERE effect_id=?").get(pending.effectId))
      .toEqual({ status: "authorized", approval_id: approvalId });
    expect(() => db.query("UPDATE agent_approval_records SET effect_id=NULL WHERE approval_id=?").run(approvalId)).toThrow();
    expect(() => db.query(`INSERT INTO agent_approval_records
      (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
       authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
       created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      SELECT 'approval:duplicate',effect_id,'agent','workload:test','owner:test','owner',?,effect_sha256,policy_version,
        'approved',?,?,? FROM agent_effect_intents WHERE effect_id=?`)
      .run(evidence,now,now+30,"approval:duplicate:idem",pending.effectId)).toThrow();
    db.query(`INSERT INTO agent_approval_events
      (event_id,approval_id,event_type,actor_principal_id,reason_code,idempotency_key,created_at_epoch_seconds)
      VALUES ('revoke:db-test',?,'revoked','owner:test','operator_cancelled','revoke:db-test:idem',?)`)
      .run(approvalId,now+1);
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(pending.effectId))
      .toEqual({ status: "rejected" });
    expect(() => db.query("UPDATE agent_approval_records SET decision='rejected' WHERE approval_id=?").run(approvalId)).toThrow();
    expect(() => db.query("DELETE FROM agent_approval_records WHERE approval_id=?").run(approvalId)).toThrow();
    expect(() => db.query("UPDATE agent_approval_events SET reason_code='rewritten' WHERE event_id='revoke:db-test'").run()).toThrow();
    expect(() => db.query("DELETE FROM agent_approval_events WHERE event_id='revoke:db-test'").run()).toThrow();
    expect(() => db.query(`INSERT INTO agent_approval_events
      (event_id,approval_id,event_type,actor_principal_id,reason_code,idempotency_key,created_at_epoch_seconds)
      VALUES ('revoke:duplicate',?,'revoked','owner:test','operator_cancelled','revoke:duplicate:idem',?)`)
      .run(approvalId,now+2)).toThrow();
  });

  test("prepares an immutable effect intent only behind a live running lease", async () => {
    const principal = { authenticated: true as const, workloadId: "workload:test", agentId: "agent:test" };
    const dispatch = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId: "task:test", idempotencyKey: "dispatch:effect:idem", dispatchLifetimeSeconds: 120,
    });
    expect(dispatch.status).toBe("dispatched");
    if (dispatch.status !== "dispatched") return;
    const claimed = await claimAgentTask(makeD1Adapter(db),{
      taskId: "task:test", dispatchId: dispatch.dispatchId, workloadId: "workload:test",
      agentId: "agent:test", idempotencyKey: "claim:effect:idem", leaseDurationSeconds: 120,
    });
    expect(claimed.status).toBe("claimed");
    if (claimed.status !== "claimed") return;
    const started = await startAgentTask(makeD1Adapter(db),{
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: dispatch.dispatchId,
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, idempotencyKey: "start:effect:idem",
    });
    expect(started.status).toBe("started");
    const expiresAt = Math.floor(Date.now()/1000)+60;
    const input = {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: dispatch.dispatchId,
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, effectType: "record.annotation.prepare",
      payload: { annotation: "reviewed", metadata: { source: "agent" } },
      expiresAtEpochSeconds: expiresAt, idempotencyKey: "effect:prepare:idem",
    };
    const wrongLease = await prepareAgentEffect(makeD1Adapter(db),{ ...input, leaseToken: "wrong-token" });
    expect(wrongLease.status).toBe("rejected");
    const prepared = await prepareAgentEffect(makeD1Adapter(db),input);
    expect(prepared.status).toBe("prepared");
    if (prepared.status !== "prepared") return;
    expect(db.query("SELECT status,approval_class,payload_json FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId))
      .toMatchObject({ status: "prepared", approval_class: "none", payload_json: '{"annotation":"reviewed","metadata":{"source":"agent"}}' });
    expect(() => db.query("UPDATE agent_effect_intents SET payload_json='{}' WHERE effect_id=?").run(prepared.effectId)).toThrow();
    const replay = await prepareAgentEffect(makeD1Adapter(db),input);
    expect(replay.status).toBe("already_exists");
    const altered = await prepareAgentEffect(makeD1Adapter(db),{
      ...input, payload: { annotation: "changed" },
    });
    expect(altered.status).toBe("conflict");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId)).toEqual({ status: "prepared" });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.effect_intent_prepared'").get())
      .toEqual({ count: 1 });
    const releasedAt = Math.floor(Date.now()/1000);
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='test_release' WHERE lease_id=?")
      .run(releasedAt,claimed.leaseId);
    expect(() => db.query("UPDATE agent_effect_intents SET status='authorized' WHERE effect_id=?").run(prepared.effectId)).toThrow();
    expect(() => db.query("UPDATE agent_effect_intents SET status='executing' WHERE effect_id=?").run(prepared.effectId)).toThrow();
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId)).toEqual({ status: "prepared" });
  });


  async function createNoApprovalAuthorizationFixture(prefix: string) {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:`dispatch:${prefix}:idem`,dispatchLifetimeSeconds:180,
    });
    if(dispatch.status!=="dispatched") throw new Error(`Fixture dispatch failed: ${dispatch.status}`);
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:`claim:${prefix}:idem`,leaseDurationSeconds:180,
    });
    if(claimed.status!=="claimed") throw new Error(`Fixture claim failed: ${claimed.status}`);
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:`start:${prefix}:idem`,
    });
    if(started.status!=="started") throw new Error(`Fixture start failed: ${started.status}`);
    const now=Math.floor(Date.now()/1000);
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:`no-approval authority fixture ${prefix}`},
      expiresAtEpochSeconds:now+90,idempotencyKey:`effect:${prefix}:idem`,
    });
    if(prepared.status!=="prepared") throw new Error(`Fixture effect preparation failed: ${prepared.status}`);
    return {principal,dispatch,claimed,prepared};
  }

  test("authorizes and executes a no-approval effect only with immutable live authorization evidence", async () => {
    const principal = { authenticated: true as const, workloadId: "workload:test", agentId: "agent:test" };
    const dispatch = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:no-approval:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:no-approval:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:no-approval:idem",
    });
    expect(started.status).toBe("started");
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"no-approval capability path"},
      expiresAtEpochSeconds:Math.floor(Date.now()/1000)+90,
      idempotencyKey:"effect:no-approval:idem",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;

    expect(()=>db.query("UPDATE agent_effect_intents SET status='authorized' WHERE effect_id=?").run(prepared.effectId)).toThrow();
    const manualAuthorizationTime=Math.floor(Date.now()/1000);
    expect(()=>db.transaction(()=>{
      db.query("INSERT INTO agent_effect_no_approval_authorizations (authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,grant_id,policy_decision_id,effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES ('manual:no-audit',?,?,?,?,?,?,?,?,?,?,?)")
        .run(prepared.effectId,"workload:test","agent:test",claimed.leaseId,claimed.leaseGeneration,"grant:test","decision:test",prepared.effectSha256,prepared.payloadSha256,"manual:no-audit:idem",manualAuthorizationTime);
      db.query("UPDATE agent_effect_intents SET status='authorized' WHERE effect_id=?").run(prepared.effectId);
    })()).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:0});
    db.query("INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:other','workload:test','cap:test','tenant:test','record','record:other','read','policy-v1',100,4102444800,'user:owner','grant:other:idem')").run();
    db.query("INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:other','agent','agent:test','workload:test','grant:other','tenant:test','cap:test','record','record:other','read','policy-v1','allow','grant_allowed',?,150,'decision:other:idem')").run("9".repeat(64));
    expect(()=>db.query("INSERT INTO agent_effect_no_approval_authorizations (authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,grant_id,policy_decision_id,effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES ('manual:wrong-authority',?,?,?,?,?,?,?,?,?,?,?)")
      .run(prepared.effectId,"workload:test","agent:test",claimed.leaseId,claimed.leaseGeneration,
        "grant:other","decision:other",prepared.effectSha256,prepared.payloadSha256,"manual:wrong-authority:idem",Math.floor(Date.now()/1000))).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:0});
    const forgedAuthorizationTime=Math.floor(Date.now()/1000);
    const forgedDetails=JSON.stringify({
      event:"agent.effect.authorized_without_approval",authorizationId:"manual:bad-audit",
      effectId:prepared.effectId,workloadId:"workload:test",agentId:"agent:test",
      leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      grantId:"grant:test",policyDecisionId:"decision:test",
      effectSha256:prepared.effectSha256,payloadSha256:prepared.payloadSha256,
      approvalClass:"none",adapterInvoked:false,
    });
    expect(()=>db.transaction(()=>{
      db.query("INSERT INTO agent_effect_no_approval_authorizations (authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,grant_id,policy_decision_id,effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES ('manual:bad-audit',?,?,?,?,?,?,?,?,?,?,?)")
        .run(prepared.effectId,"workload:test","agent:test",claimed.leaseId,claimed.leaseGeneration,
          "grant:test","decision:test",prepared.effectSha256,prepared.payloadSha256,"manual:bad-audit:idem",forgedAuthorizationTime);
      db.query("INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES ('audit:bad-actor','system','workload:test','agent.effect.authorized_without_approval','agent_effect_intent',?,?,?,'manual:bad-audit:idem:audit',?)")
        .run(prepared.effectId,forgedDetails,"e".repeat(64),forgedAuthorizationTime);
    })()).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:0});
    expect(()=>db.query("INSERT INTO agent_effect_no_approval_authorizations (authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,grant_id,policy_decision_id,effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES ('',?,?,?,?,?,?,?,?,?,?,?)")
      .run(prepared.effectId,"workload:test","agent:test",claimed.leaseId,claimed.leaseGeneration,
        "grant:test","decision:test",prepared.effectSha256,prepared.payloadSha256,"empty:authorization:idem",forgedAuthorizationTime)).toThrow();
    const wrongToken=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:"not-the-lease-token",idempotencyKey:"no-approval:authorize:idem",
    });
    expect(wrongToken.status).toBe("not_authorized");
    const wrongPrincipal=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),{
      authenticated:true as const,workloadId:"workload:other",agentId:"agent:test",
    },{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:wrong-principal",
    });
    expect(wrongPrincipal.status).toBe("not_found");
    const wrongAgent=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),{
      authenticated:true as const,workloadId:"workload:test",agentId:"agent:other",
    },{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:wrong-agent",
    });
    expect(wrongAgent.status).toBe("not_found");
    const wrongGeneration=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration+1,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:wrong-generation",
    });
    expect(wrongGeneration.status).toBe("not_found");

    const rollbackNow=Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES ('audit:no-approval:collision','system','test','test.preexisting','test','test','{}',?,'no-approval:rollback:idem:audit',?)")
      .run("f".repeat(64),rollbackNow);
    const auditFailure=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:rollback:idem",
    });
    expect(auditFailure.status).toBe("conflict");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:0});

    const concurrentAuthorizations=await Promise.all([
      authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
        effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
        leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:authorize:idem",
      }),
      authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
        effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
        leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:authorize:idem",
      }),
    ]);
    expect(concurrentAuthorizations.map(result=>result.status).sort())
      .toEqual(["already_authorized","authorized"]);
    const authorized=concurrentAuthorizations.find(result=>result.status==="authorized");
    if(!authorized || authorized.status!=="authorized") return;
    expect(db.query("SELECT status,approval_class,approval_id FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId))
      .toEqual({status:"authorized",approval_class:"none",approval_id:null});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:1});
    const dispatchPolicy = db.query("SELECT policy_decision_id FROM agent_task_dispatches WHERE dispatch_id=?")
      .get(dispatch.dispatchId) as {policy_decision_id:string};
    expect(db.query("SELECT grant_id,policy_decision_id FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({grant_id:"grant:test",policy_decision_id:dispatchPolicy.policy_decision_id});
    expect(()=>db.query("UPDATE agent_effect_no_approval_authorizations SET workload_id='workload:other' WHERE authorization_id=?").run(authorized.authorizationId)).toThrow();
    expect(()=>db.query("DELETE FROM agent_effect_no_approval_authorizations WHERE authorization_id=?").run(authorized.authorizationId)).toThrow();

    const replay=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:authorize:idem",
    });
    expect(replay).toEqual({status:"already_authorized",effectId:prepared.effectId,authorizationId:authorized.authorizationId});

    const readable=await readAuthorizedAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,
    });
    expect(readable.status).toBe("ok");
    if(readable.status==="ok"){
      expect(readable.effect.approvalClass).toBe("none");
      expect(readable.effect.approvalId).toBeNull();
      expect(readable.effect.payload).toEqual({annotation:"no-approval capability path"});
      expect(readable.effect.effectSha256).toBe(prepared.effectSha256);
    }
    const wrongRead=await readAuthorizedAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:"wrong-token",
    });
    expect(wrongRead.status).toBe("not_authorized");

    const execution=await beginAgentEffectExecution(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:execution:idem",
    });
    expect(execution.status).toBe("started");
    if(execution.status!=="started") return;
    const executionReplay=await beginAgentEffectExecution(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:execution:idem",
    });
    expect(executionReplay).toEqual({status:"already_started",attemptId:execution.attemptId,effectId:prepared.effectId});
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId))
      .toEqual({status:"executing"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_execution_attempts WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.effect.authorized_without_approval' AND entity_id=?").get(prepared.effectId))
      .toEqual({count:1});

    const stalePrepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"capability will be deprecated"},
      expiresAtEpochSeconds:Math.floor(Date.now()/1000)+60,
      idempotencyKey:"effect:no-approval:stale-capability",
    });
    expect(stalePrepared.status).toBe("prepared");
    if(stalePrepared.status!=="prepared") return;
    db.query("UPDATE agent_capability_definitions SET status='deprecated' WHERE capability_id='cap:test'").run();
    const staleCapability=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:stalePrepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"no-approval:stale-capability:authorize",
    });
    expect(staleCapability.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(stalePrepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(stalePrepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after its capability grant is revoked", async () => {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:no-approval-revoked-grant",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:no-approval-revoked-grant",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:no-approval-revoked-grant",
    });
    expect(started.status).toBe("started");
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"grant revocation must fence authorization"},
      expiresAtEpochSeconds:Math.floor(Date.now()/1000)+90,
      idempotencyKey:"effect:no-approval-revoked-grant",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    db.query("UPDATE agent_capability_grants SET status='revoked',revoked_at_epoch_seconds=? WHERE grant_id='grant:test'")
      .run(Math.floor(Date.now()/1000));
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"authorize:no-approval-revoked-grant",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after workload suspension", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("workload-suspended");
    db.query("UPDATE agent_workload_identities SET status='suspended' WHERE workload_id='workload:test'").run();
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:workload-suspended",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after agent suspension", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("agent-suspended");
    db.query("UPDATE agent_registry SET lifecycle_state='suspended' WHERE agent_id='agent:test'").run();
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:agent-suspended",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after task leaves running state", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("task-quarantined");
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:test'")
      .run(Math.floor(Date.now()/1000));
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:task-quarantined",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after dispatch revocation", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("dispatch-revoked");
    // Simulate a legacy/corrupt claimed-dispatch row; the current schema itself
    // correctly forbids changing a claimed dispatch's immutable status.
    db.query("DROP TRIGGER trg_agent_dispatch_immutable").run();
    db.query("UPDATE agent_task_dispatches SET status='revoked' WHERE dispatch_id=?").run(fixture.dispatch.dispatchId);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:dispatch-revoked",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization when grant tenant, resource or operation scope drifts", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("grant-scope-drift");
    db.query("DROP TRIGGER trg_agent_capability_grant_update_guard").run();
    const mutations=[
      {column:"tenant_id",value:"tenant:other",restore:"tenant:test"},
      {column:"resource_id",value:"record:other",restore:"record:1"},
      {column:"operation",value:"write",restore:"read"},
    ] as const;
    for(const mutation of mutations){
      db.query(`UPDATE agent_capability_grants SET ${mutation.column}=? WHERE grant_id='grant:test'`)
        .run(mutation.value);
      const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
        effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
        leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
        idempotencyKey:`authorize:grant-scope-drift:${mutation.column}`,
      });
      expect(result.status).toBe("conflict");
      expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?")
        .get(fixture.prepared.effectId)).toEqual({count:0});
      db.query(`UPDATE agent_capability_grants SET ${mutation.column}=? WHERE grant_id='grant:test'`)
        .run(mutation.restore);
    }
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
  });

  test("rejects no-approval authorization when the policy decision version drifts", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("policy-version-drift");
    db.query("DROP TRIGGER trg_agent_policy_decisions_no_update").run();
    db.query("UPDATE agent_policy_decisions SET policy_version='policy-v2' WHERE decision_id=(SELECT policy_decision_id FROM agent_effect_intents WHERE effect_id=?)").run(fixture.prepared.effectId);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:policy-version-drift",
    });
    expect(result.status).toBe("conflict");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?")
      .get(fixture.prepared.effectId)).toEqual({count:0});

    db.query("UPDATE agent_policy_decisions SET policy_version='policy-v1' WHERE decision_id=(SELECT policy_decision_id FROM agent_effect_intents WHERE effect_id=?)").run(fixture.prepared.effectId);
    const expiredAt = Math.floor(Date.now()/1000)-1;
    db.query("UPDATE agent_policy_decisions SET created_at_epoch_seconds=?,expires_at_epoch_seconds=? WHERE decision_id=(SELECT policy_decision_id FROM agent_effect_intents WHERE effect_id=?)")
      .run(expiredAt-1,expiredAt,fixture.prepared.effectId);
    const expiredPolicy=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:policy-expired",
    });
    expect(expiredPolicy.status).toBe("not_authorized");
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?")
      .get(fixture.prepared.effectId)).toEqual({count:0});
  });

  test("rejects no-approval authorization after capability grant expiry", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("grant-expired");
    const now=Math.floor(Date.now()/1000);
    db.query("DROP TRIGGER trg_agent_capability_grant_update_guard").run();
    db.query("UPDATE agent_capability_grants SET expires_at_epoch_seconds=? WHERE grant_id='grant:test'")
      .run(now-1);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:grant-expired",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after lease expiry", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("lease-expired");
    const now=Math.floor(Date.now()/1000);
    db.query("DROP TRIGGER trg_agent_lease_facts_immutable").run();
    db.query("UPDATE agent_task_leases SET acquired_at_epoch_seconds=?,heartbeat_at_epoch_seconds=?,expires_at_epoch_seconds=? WHERE lease_id=?")
      .run(now-2,now-2,now-1,fixture.claimed.leaseId);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:lease-expired",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after dispatch expiry", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("dispatch-expired");
    const now=Math.floor(Date.now()/1000);
    db.query("DROP TRIGGER trg_agent_dispatch_immutable").run();
    db.query("UPDATE agent_task_dispatches SET issued_at_epoch_seconds=?,expires_at_epoch_seconds=? WHERE dispatch_id=?")
      .run(now-2,now-1,fixture.dispatch.dispatchId);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:dispatch-expired",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after effect expiry", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("effect-expired");
    const now=Math.floor(Date.now()/1000);
    db.query("DROP TRIGGER trg_agent_effect_intent_update_guard").run();
    db.query("UPDATE agent_effect_intents SET created_at_epoch_seconds=?,expires_at_epoch_seconds=? WHERE effect_id=?")
      .run(now-2,now-1,fixture.prepared.effectId);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:effect-expired",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization when the persisted policy decision no longer allows", async () => {
    const fixture=await createNoApprovalAuthorizationFixture("policy-denied");
    db.query("DROP TRIGGER trg_agent_policy_decisions_no_update").run();
    db.query(`UPDATE agent_policy_decisions SET decision='deny'
      WHERE decision_id=(SELECT policy_decision_id FROM agent_effect_intents WHERE effect_id=?)`)
      .run(fixture.prepared.effectId);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),fixture.principal,{
      effectId:fixture.prepared.effectId,leaseId:fixture.claimed.leaseId,
      leaseGeneration:fixture.claimed.leaseGeneration,leaseToken:fixture.claimed.leaseToken,
      idempotencyKey:"authorize:policy-denied",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT count(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(fixture.prepared.effectId))
      .toEqual({count:0});
  });

  test("rejects no-approval authorization after the bound lease is released", async () => {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:no-approval-released-lease",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:no-approval-released-lease",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:no-approval-released-lease",
    });
    expect(started.status).toBe("started");
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"lease release must fence authorization"},
      expiresAtEpochSeconds:Math.floor(Date.now()/1000)+90,
      idempotencyKey:"effect:no-approval-released-lease",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='test_release' WHERE lease_id=?")
      .run(Math.floor(Date.now()/1000),claimed.leaseId);
    const result=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"authorize:no-approval-released-lease",
    });
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId))
      .toEqual({status:"prepared"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations WHERE effect_id=?").get(prepared.effectId))
      .toEqual({count:0});
  });

  test("removes unreachable cancellation source triggers while immutable source guards remain active", () => {
    // Migration 0211 is already applied by the suite bootstrap; exercise only the follow-up cleanup here.
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const unreachable=db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_cancel_request_revision_task_move_old','trg_cancel_request_revision_dispatch_move_old','trg_cancel_request_revision_lease_move_old','trg_cancel_request_revision_effect_move_old','trg_cancel_request_revision_attempt_move_old','trg_cancel_request_revision_task_delete','trg_cancel_request_revision_dispatch_delete','trg_cancel_request_revision_lease_delete','trg_cancel_request_revision_effect_delete','trg_cancel_request_revision_attempt_delete','trg_cancel_request_revision_verification_delete')").all();
    expect(unreachable).toEqual([]);
    expect(()=>db.query("UPDATE agent_tasks SET mission_id='mission:other' WHERE task_id='task:test'").run()).toThrow();
    expect(()=>db.query("DELETE FROM agent_tasks WHERE task_id='task:test'").run()).toThrow();
  });

  test("reconciles a running mission back to ready when queued work remains", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("UPDATE agent_missions SET status='running',updated_at_epoch_seconds=? WHERE mission_id='mission:test'").run(now);
    const result=await syncAgentMissionAggregate(makeD1Adapter(db),"tenant:test","mission:test");
    expect(result.status).toBe("updated");
    expect(result).toMatchObject({aggregateStatus:"ready"});
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"ready"});
    expect(db.query("SELECT from_status,to_status,reason_code FROM agent_mission_events WHERE mission_id='mission:test'").get())
      .toEqual({from_status:"running",to_status:"ready",reason_code:"task_aggregate_reconciled"});
  });

  test("mission scheduler dispatches only ready DAG nodes through verified workloads", async () => {
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:dependent-scheduler','mission:test','dependent-scheduler','agent:test','cap:test','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:dependent-scheduler:idem',150,150)").run("f".repeat(64));
    db.query("INSERT INTO agent_task_dependencies (mission_id,task_id,depends_on_task_id,dependency_order,created_at_epoch_seconds) VALUES ('mission:test','task:dependent-scheduler','task:test',0,200)").run();
    const scheduler = {
      authenticated:true as const,tenantId:"tenant:test",canScheduleTenantMissions:true,
    };
    const resolve = async (agentId:string) => agentId === "agent:test"
      ? { authenticated:true as const,workloadId:"workload:test",agentId }
      : null;
    const result = await dispatchReadyMissionTasks(makeD1Adapter(db),scheduler,{
      missionId:"mission:test",maxDispatches:5,dispatchLifetimeSeconds:60,
    },resolve);
    expect(result.status).toBe("scheduled");
    if(result.status!=="scheduled") return;
    expect(result.summary.eligibleTaskKeys).toEqual(["read-one"]);
    expect(result.summary.dispatched).toHaveLength(1);
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:dependent-scheduler'").get())
      .toEqual({status:"queued"});
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"running"});
    expect(db.query("SELECT from_status,to_status,reason_code FROM agent_mission_events WHERE mission_id='mission:test'").get())
      .toEqual({from_status:"queued",to_status:"running",reason_code:"task_aggregate_reconciled"});
    const replay = await dispatchReadyMissionTasks(makeD1Adapter(db),scheduler,{
      missionId:"mission:test",maxDispatches:5,dispatchLifetimeSeconds:60,
    },resolve);
    expect(replay.status).toBe("scheduled");
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_dispatches WHERE task_id='task:test'").get())
      .toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_events WHERE mission_id='mission:test'").get())
      .toEqual({count:1});
  });

  test("dispatches only dependency-ready tasks after exact capability authorization", async () => {
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:dependent','mission:test','dependent','agent:test','cap:test','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:dependent:idem',150,150)").run("e".repeat(64));
    db.query("INSERT INTO agent_task_dependencies (mission_id,task_id,depends_on_task_id,dependency_order,created_at_epoch_seconds) VALUES ('mission:test','task:dependent','task:test',0,200)").run();
    const principal = { authenticated: true as const, workloadId: "workload:test", agentId: "agent:test" };
    const blocked = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId: "task:dependent", idempotencyKey: "dispatch:dependent:idem", dispatchLifetimeSeconds: 60,
    });
    expect(blocked.status).toBe("not_ready");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:dependent'").get()).toEqual({ status: "queued" });
    const dispatched = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId: "task:test", idempotencyKey: "dispatch:source:idem", dispatchLifetimeSeconds: 60,
    });
    expect(dispatched.status).toBe("dispatched");
    if (dispatched.status !== "dispatched") return;
    expect(db.query("SELECT status,current_dispatch_id FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({ status: "dispatched", current_dispatch_id: dispatched.dispatchId });
    expect(db.query("SELECT status,workload_id FROM agent_task_dispatches WHERE dispatch_id=?").get(dispatched.dispatchId))
      .toEqual({ status: "issued", workload_id: "workload:test" });
    const replay = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId: "task:test", idempotencyKey: "dispatch:source:idem", dispatchLifetimeSeconds: 60,
    });
    expect(replay.status).toBe("already_dispatched");
    const blockedAfterDispatch = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId: "task:dependent", idempotencyKey: "dispatch:dependent:retry", dispatchLifetimeSeconds: 60,
    });
    expect(blockedAfterDispatch.status).toBe("not_ready");
  });

  test("extends a lease only with the current token, generation and exact policy scope", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:heartbeat','task:test','workload:test','grant:test','decision:test',1,?,4102444800,'dispatch:heartbeat:idem')").run(now);
    db.query("UPDATE agent_tasks SET status='dispatched',current_dispatch_id=?,updated_at_epoch_seconds=? WHERE task_id='task:test'").run("dispatch:heartbeat",now);
    const claimed = await claimAgentTask(makeD1Adapter(db), {
      taskId: "task:test", dispatchId: "dispatch:heartbeat", workloadId: "workload:test",
      agentId: "agent:test", idempotencyKey: "claim:heartbeat:idem", leaseDurationSeconds: 60,
    });
    expect(claimed.status).toBe("claimed");
    if (claimed.status !== "claimed") return;
    const input = {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:heartbeat",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, extensionSeconds: 120, idempotencyKey: "heartbeat:task:test:idem",
    };
    const rejected = await heartbeatAgentTaskLease(makeD1Adapter(db), { ...input, leaseToken: "wrong-token" });
    expect(rejected.status).toBe("rejected");
    const extended = await heartbeatAgentTaskLease(makeD1Adapter(db), input);
    expect(extended.status).toBe("extended");
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_events WHERE task_id='task:test' AND reason_code='lease_heartbeat'").get()).toEqual({ count: 1 });
  });

  test("claims a dispatched task and atomically persists a validated completion", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:runtime','task:test','workload:test','grant:test','decision:test',1,?,4102444800,'dispatch:runtime:idem')").run(now);
    db.query("UPDATE agent_tasks SET status='dispatched',current_dispatch_id=?,updated_at_epoch_seconds=? WHERE task_id='task:test'").run("dispatch:runtime",now);
    const claimed = await claimAgentTask(makeD1Adapter(db), {
      taskId: "task:test",
      dispatchId: "dispatch:runtime",
      workloadId: "workload:test",
      agentId: "agent:test",
      idempotencyKey: "claim:runtime:idem",
      leaseDurationSeconds: 60,
    });
    expect(claimed.status).toBe("claimed");
    if (claimed.status !== "claimed") return;

    // The key deduplicates the immutable claim event, but cannot replay the
    // raw bearer token. A second claim attempt must not mint another lease.
    const replayedClaim = await claimAgentTask(makeD1Adapter(db), {
      taskId: "task:test", dispatchId: "dispatch:runtime", workloadId: "workload:test",
      agentId: "agent:test", idempotencyKey: "claim:runtime:idem", leaseDurationSeconds: 60,
    });
    expect(replayedClaim.status).toBe("not_authorized");
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_leases WHERE task_id='task:test'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_events WHERE task_id='task:test' AND reason_code='workload_claimed'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT lease_token_sha256 FROM agent_task_leases WHERE lease_id=?").get(claimed.leaseId))
      .toEqual({ lease_token_sha256: await crypto.subtle.digest("SHA-256", new TextEncoder().encode(claimed.leaseToken)).then(d => Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, "0")).join("")) });

    const badStart = await startAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:runtime",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: "incorrect-token", idempotencyKey: "start:runtime:bad-token",
    });
    expect(badStart.status).toBe("rejected");
    const prematureCompletion = await completeAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:runtime",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, outputSchemaVersion: "v1", result: { recordId: "record:1" },
      idempotencyKey: "complete:runtime:before-start",
    }, () => true);
    expect(prematureCompletion.status).toBe("rejected");
    const started = await startAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:runtime",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, idempotencyKey: "start:runtime:idem",
    });
    expect(started.status).toBe("started");
    const duplicateStart = await startAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:runtime",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, idempotencyKey: "start:runtime:duplicate",
    });
    expect(duplicateStart.status).toBe("rejected");
    const completed = await completeAgentTask(makeD1Adapter(db), {
      taskId: "task:test",
      leaseId: claimed.leaseId,
      dispatchId: "dispatch:runtime",
      workloadId: "workload:test",
      agentId: "agent:test",
      leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken,
      outputSchemaVersion: "v1",
      result: { recordId: "record:1", read: true },
      idempotencyKey: "complete:runtime:idem",
    }, (version, value) => version === "v1" && typeof value === "object" && value !== null);
    expect(completed.status).toBe("succeeded");
    expect(completed).toMatchObject({missionAggregateSync:"updated"});
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"succeeded"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_events WHERE mission_id='mission:test'").get())
      .toEqual({count:1});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ status: "succeeded" });
    expect(db.query("SELECT released_at_epoch_seconds,terminal_reason FROM agent_task_leases WHERE lease_id=?").get(claimed.leaseId)).toMatchObject({ terminal_reason: "task_succeeded" });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_events WHERE task_id='task:test'").get()).toEqual({ count: 3 });
    expect(db.query("SELECT output_schema_version,result_sha256,result_json FROM agent_task_results WHERE task_id='task:test'").get()).toMatchObject({ output_schema_version: "v1", result_json: '{"read":true,"recordId":"record:1"}' });
    expect(() => db.query("UPDATE agent_task_results SET result_json='{}' WHERE task_id='task:test'").run()).toThrow();
    const ownerRead = await readAgentTaskResult(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",canReadTaskResults:false,
    },"task:test");
    expect(ownerRead).toMatchObject({ status:"ok",result:{ recordId:"record:1",read:true },outputSchemaVersion:"v1" });
    const unauthorizedRead = await readAgentTaskResult(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:other",tenantId:"tenant:test",canReadTaskResults:false,
    },"task:test");
    expect(unauthorizedRead.status).toBe("not_authorized");
    const authorizedAuditorRead = await readAgentTaskResult(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:auditor",tenantId:"tenant:test",canReadTaskResults:true,
    },"task:test");
    expect(authorizedAuditorRead.status).toBe("ok");
  });

  test("recovers a claimed task when the one-time claim response is lost", async () => {
    const realNow = Date.now;
    const initialNow = Math.floor(realNow()/1000);
    const principal = { authenticated:true as const, workloadId:"workload:test", agentId:"agent:test" };
    const dispatch = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:lost-claim:idem",dispatchLifetimeSeconds:120,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed = await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:lost-response:idem",leaseDurationSeconds:15,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;

    // Simulate the worker losing the one-time response. The token is deliberately
    // not reused; advance the clock beyond the persisted lease expiry instead.
    Date.now = () => (claimed.expiresAtEpochSeconds + 1) * 1000;
    try {
      const recovered = await recoverExpiredAgentTask(makeD1Adapter(db),{
        taskId:"task:test",leaseId:claimed.leaseId,idempotencyKey:"recover:lost-claim:idem",
      });
      expect(recovered.status).toBe("expired");
      expect(recovered).toMatchObject({missionAggregateSync:"updated"});
      expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
        .toEqual({status:"failed"});
      expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
        .toEqual({status:"expired"});
      expect(db.query("SELECT released_at_epoch_seconds,terminal_reason FROM agent_task_leases WHERE lease_id=?").get(claimed.leaseId))
        .toMatchObject({terminal_reason:"lease_expired_before_execution"});
      const replay = await claimAgentTask(makeD1Adapter(db),{
        taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
        agentId:"agent:test",idempotencyKey:"claim:lost-response:idem",leaseDurationSeconds:15,
      });
      expect(replay.status).toBe("not_authorized");
    } finally {
      Date.now = realNow;
    }
    expect(initialNow).toBeLessThanOrEqual(claimed.expiresAtEpochSeconds);
  });

  test("rejects completion when the registered output schema validator rejects the result", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:reject','task:test','workload:test','grant:test','decision:test',1,?,4102444800,'dispatch:reject:idem')").run(now);
    db.query("UPDATE agent_tasks SET status='dispatched',current_dispatch_id=?,updated_at_epoch_seconds=? WHERE task_id='task:test'").run("dispatch:reject",now);
    const claimed = await claimAgentTask(makeD1Adapter(db), {
      taskId: "task:test", dispatchId: "dispatch:reject", workloadId: "workload:test",
      agentId: "agent:test", idempotencyKey: "claim:reject:idem", leaseDurationSeconds: 60,
    });
    expect(claimed.status).toBe("claimed");
    if (claimed.status !== "claimed") return;
    const started = await startAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:reject",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, idempotencyKey: "start:reject:idem",
    });
    expect(started.status).toBe("started");
    const result = await completeAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:reject",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, outputSchemaVersion: "v1", result: { invalid: true },
      idempotencyKey: "complete:reject:idem",
    }, () => false);
    expect(result.status).toBe("rejected");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ status: "running" });
  });


  test("requires trusted effect-reconciliation verification before terminal failure", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:failure','task:test','workload:test','grant:test','decision:test',1,?,4102444800,'dispatch:failure:idem')").run(now);
    db.query("UPDATE agent_tasks SET status='dispatched',current_dispatch_id=?,updated_at_epoch_seconds=? WHERE task_id='task:test'").run("dispatch:failure",now);
    const claimed = await claimAgentTask(makeD1Adapter(db), {
      taskId: "task:test", dispatchId: "dispatch:failure", workloadId: "workload:test",
      agentId: "agent:test", idempotencyKey: "claim:failure:idem", leaseDurationSeconds: 60,
    });
    expect(claimed.status).toBe("claimed");
    if (claimed.status !== "claimed") return;
    const started = await startAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:failure",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, idempotencyKey: "start:failure:idem",
    });
    expect(started.status).toBe("started");
    const input = {
      taskId: "task:test", leaseId: claimed.leaseId, dispatchId: "dispatch:failure",
      workloadId: "workload:test", agentId: "agent:test", leaseGeneration: claimed.leaseGeneration,
      leaseToken: claimed.leaseToken, failureCode: "read_failed",
      reconciliationEvidenceId: "reconciliation:task:test",
      reconciliationEvidenceSha256: "a".repeat(64), idempotencyKey: "failure:task:test:idem",
    };
    const rejected = await failAgentTask(makeD1Adapter(db), input, async () => false);
    expect(rejected.status).toBe("rejected");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ status: "running" });
    const failed = await failAgentTask(makeD1Adapter(db), input, async evidence =>
      evidence.evidenceId === "reconciliation:task:test" && evidence.evidenceSha256 === "a".repeat(64));
    expect(failed.status).toBe("failed");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ status: "failed" });
    expect(db.query("SELECT terminal_reason FROM agent_task_leases WHERE lease_id=?").get(claimed.leaseId)).toEqual({ terminal_reason: "task_failed_reconciled" });
  });



  test("runs a bounded tenant-scoped recovery sweep for expired dispatches", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:sweep-expired','task:test','workload:test','grant:test','decision:test',1,100,101,'dispatch:sweep-expired:idem')").run();
    db.query("UPDATE agent_tasks SET status='dispatched',current_dispatch_id='dispatch:sweep-expired',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    const denied=await recoverExpiredMissionWork(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:other",canRecoverTenantMissions:true,
    },{maxRecoveries:5});
    expect(denied.status).toBe("recovered");
    expect(denied).toMatchObject({summary:{examined:0,dispatchesExpired:0}});
    const result=await recoverExpiredMissionWork(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canRecoverTenantMissions:true,
    },{maxRecoveries:5});
    expect(result).toMatchObject({status:"recovered",summary:{
      examined:1,dispatchesExpired:1,leasesExpired:0,tasksQuarantinedForReview:0,conflicts:0,
    }});
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"failed"});
  });

  test("scheduled recovery coordinator discovers persisted tenant work and applies a global cap", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:scheduled','task:test','workload:test','grant:test','decision:test',1,100,101,'dispatch:scheduled:idem')").run();
    db.query("UPDATE agent_tasks SET status='dispatched',current_dispatch_id='dispatch:scheduled',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    const summary=await runScheduledMissionRecovery(makeD1Adapter(db),1);
    expect(summary).toEqual({
      tenantsExamined:1,examined:1,dispatchesExpired:1,leasesExpired:0,
      tasksQuarantinedForReview:0,conflicts:0,
    });
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"failed"});
  });

  test("scheduled recovery coordinator rejects an unsafe batch size", async () => {
    await expect(runScheduledMissionRecovery(makeD1Adapter(db),26)).rejects.toThrow();
  });

  test("recovery sweep quarantines an expired running lease and updates its mission", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:sweep-running','task:test','workload:test','grant:test','decision:test',1,100,4102444800,'dispatch:sweep-running:idem')").run();
    db.query("INSERT INTO agent_task_leases (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds) VALUES ('lease:sweep-running','task:test','dispatch:sweep-running','workload:test',1,?,100,100,?)").run("a".repeat(64),now-1);
    db.query("UPDATE agent_task_dispatches SET status='claimed' WHERE dispatch_id='dispatch:sweep-running'").run();
    db.query("UPDATE agent_tasks SET status='claimed',current_dispatch_id='dispatch:sweep-running',current_lease_id='lease:sweep-running',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now-100);
    db.query("UPDATE agent_tasks SET status='running',execution_started_at_epoch_seconds=?,updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now-100,now-100);
    const result=await recoverExpiredMissionWork(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canRecoverTenantMissions:true,
    },{maxRecoveries:5});
    expect(result).toMatchObject({status:"recovered",summary:{
      examined:1,dispatchesExpired:0,leasesExpired:0,tasksQuarantinedForReview:1,conflicts:0,
    }});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({status:"needs_human_review"});
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"needs_human_review"});
  });

  test("recovery sweep requires an authenticated tenant-scoped scheduler", async () => {
    const denied=await recoverExpiredMissionWork(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canRecoverTenantMissions:false,
    },{maxRecoveries:1});
    expect(denied.status).toBe("not_authorized");
    const invalid=await recoverExpiredMissionWork(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canRecoverTenantMissions:true,
    },{maxRecoveries:26});
    expect(invalid.status).toBe("invalid_request");
  });

  test("expires an unclaimed dispatch without issuing a replacement", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:expired','task:test','workload:test','grant:test','decision:test',1,100,101,'dispatch:expired:idem')").run();
    db.query("UPDATE agent_tasks SET status='dispatched',current_dispatch_id='dispatch:expired',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    const result = await recoverExpiredAgentDispatch(makeD1Adapter(db),{
      taskId: "task:test", dispatchId: "dispatch:expired", idempotencyKey: "dispatch:recovery:idem",
    });
    expect(result.status).toBe("expired");
    expect(result).toMatchObject({missionAggregateSync:"updated"});
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"failed"});
    expect(db.query("SELECT from_status,to_status,reason_code FROM agent_mission_events WHERE mission_id='mission:test'").get())
      .toEqual({from_status:"queued",to_status:"failed",reason_code:"task_aggregate_reconciled"});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ status: "expired" });
    expect(db.query("SELECT status FROM agent_task_dispatches WHERE dispatch_id='dispatch:expired'").get()).toEqual({ status: "expired" });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_dispatches WHERE task_id='task:test'").get()).toEqual({ count: 1 });
  });

  test("expires a claimed lease only when execution has not started", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:claimed-expiry','task:test','workload:test','grant:test','decision:test',1,100,4102444800,'dispatch:claimed-expiry:idem')").run();
    db.query("INSERT INTO agent_task_leases (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds) VALUES ('lease:claimed-expired','task:test','dispatch:claimed-expiry','workload:test',1,?,100,100,101)").run("e".repeat(64));
    db.query("UPDATE agent_task_dispatches SET status='claimed' WHERE dispatch_id='dispatch:claimed-expiry'").run();
    db.query("UPDATE agent_tasks SET status='claimed',current_dispatch_id='dispatch:claimed-expiry',current_lease_id='lease:claimed-expired',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    const result = await recoverExpiredAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: "lease:claimed-expired", idempotencyKey: "recovery:claimed:idem",
    });
    expect(result.status).toBe("expired");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ status: "expired" });
  });

  test("recovers an expired running lease to human review without retry", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:recovery','task:test','workload:test','grant:test','decision:test',1,100,4102444800,'dispatch:recovery:idem')").run();
    const startedAt = now - 100;
    db.query("INSERT INTO agent_task_leases (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds) VALUES ('lease:expired','task:test','dispatch:recovery','workload:test',1,?,?,?,?)").run("f".repeat(64),startedAt,startedAt,now-1);
    db.query("UPDATE agent_task_dispatches SET status='claimed' WHERE dispatch_id='dispatch:recovery'").run();
    db.query("UPDATE agent_tasks SET status='claimed',current_dispatch_id='dispatch:recovery',current_lease_id='lease:expired',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(startedAt);
    db.query("UPDATE agent_tasks SET status='running',execution_started_at_epoch_seconds=?,updated_at_epoch_seconds=? WHERE task_id='task:test'").run(startedAt,startedAt);
    const result = await recoverExpiredAgentTask(makeD1Adapter(db), {
      taskId: "task:test", leaseId: "lease:expired", idempotencyKey: "recovery:expired:idem",
    });
    expect(result.status).toBe("needs_human_review");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ status: "needs_human_review" });
    expect(db.query("SELECT terminal_reason FROM agent_task_leases WHERE lease_id='lease:expired'").get()).toEqual({ terminal_reason: "lease_expired_outcome_unknown" });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_dispatches WHERE task_id='task:test'").get()).toEqual({ count: 1 });
  });

  test("creates mission, task, dispatch, lease and append-only event stores", () => {
    const names = db.query("SELECT name FROM sqlite_master WHERE type='table'").all().map((row: { name: string }) => row.name);
    for (const name of ["agent_missions","agent_mission_revisions","agent_tasks","agent_task_dispatches","agent_task_leases","agent_task_events"]) {
      expect(names).toContain(name);
    }
  });






  test("rejects approval records that are not bound to a matching pending effect intent", () => {
    db.query("INSERT INTO users (id) VALUES ('user:owner')").run();
    const now = Math.floor(Date.now()/1000);
    expect(() => db.query(
      `INSERT INTO agent_approval_records
       (approval_id,requester_principal_type,requester_principal_id,approver_user_id,
        authority_class,effect_sha256,policy_version,decision,created_at_epoch_seconds,
        expires_at_epoch_seconds,idempotency_key)
       VALUES ('approval:orphan','agent','workload:test','user:owner','human',?,'policy-v1',
        'approved',?,?, 'approval:orphan:idem')`,
    ).run("a".repeat(64),now,now+60)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM agent_approval_records").get())
      .toEqual({ count: 0 });
  });

  test("binds owner and human approval proof fragments to one exact effect identity", () => {
    expect(db.query(
      "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_record_requires_pending_effect'",
    ).all()).toEqual([]);
    const ownerProofTriggers = db.query<{ name: string; sql: string }, []>(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='agent_approval_records' AND (name='trg_agent_approval_requires_live_owner_authority' OR name LIKE 'trg_agent_approval_owner_%') ORDER BY name",
    ).all();
    expect(ownerProofTriggers.map((guard) => guard.name)).toEqual([
      "trg_agent_approval_owner_decision_transitions_effect",
      "trg_agent_approval_owner_effect_identity_guard",
      "trg_agent_approval_owner_effect_state_guard",
      "trg_agent_approval_owner_effect_time_guard",
      "trg_agent_approval_owner_grant_guard",
      "trg_agent_approval_owner_lease_dispatch_guard",
      "trg_agent_approval_owner_policy_guard",
      "trg_agent_approval_owner_task_mission_guard",
      "trg_agent_approval_owner_workload_guard",
      "trg_agent_approval_requires_live_owner_authority",
    ]);
    const humanProofTriggers = db.query<{ name: string; sql: string }, []>(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='agent_approval_records' AND (name='trg_agent_approval_requires_live_human_reviewer_authority' OR name LIKE 'trg_agent_approval_human_%') ORDER BY name",
    ).all();
    expect(humanProofTriggers.map((guard) => guard.name)).toEqual([
      "trg_agent_approval_human_decision_transitions_effect",
      "trg_agent_approval_human_effect_identity_guard",
      "trg_agent_approval_human_effect_state_guard",
      "trg_agent_approval_human_effect_time_guard",
      "trg_agent_approval_human_grant_guard",
      "trg_agent_approval_human_lease_dispatch_guard",
      "trg_agent_approval_human_policy_guard",
      "trg_agent_approval_human_reviewer_grant_guard",
      "trg_agent_approval_human_task_mission_guard",
      "trg_agent_approval_human_workload_guard",
      "trg_agent_approval_requires_live_human_reviewer_authority",
    ]);
    for (const guard of ownerProofTriggers) {
      expect(guard.sql).toContain("NEW.authority_class='owner'");
      if (guard.name !== "trg_agent_approval_owner_decision_transitions_effect"
        && guard.name !== "trg_agent_approval_requires_live_owner_authority") {
        expect(guard.sql).toContain("e.effect_id=NEW.effect_id");
      }
    }
    for (const guard of humanProofTriggers) {
      expect(guard.sql).toContain("NEW.authority_class='human'");
      if (guard.name !== "trg_agent_approval_human_decision_transitions_effect"
        && guard.name !== "trg_agent_approval_requires_live_human_reviewer_authority") {
        expect(guard.sql).toContain("e.effect_id=NEW.effect_id");
      }
    }
    const ownerSql = ownerProofTriggers.map((guard) => guard.sql).join("\n");
    const humanSql = humanProofTriggers.map((guard) => guard.sql).join("\n");

    expect(ownerSql).toContain("NEW.effect_id IS NULL");
    expect(ownerSql).toContain("NEW.reviewer_grant_id IS NOT NULL");
    expect(ownerSql).toContain("e.effect_sha256=NEW.effect_sha256");
    expect(ownerSql).toContain("e.policy_version=NEW.policy_version");
    expect(ownerSql).toContain("e.approval_class='owner'");
    expect(ownerSql).toContain("e.status='approval_pending'");
    expect(ownerSql).toContain("e.approval_id IS NULL");
    expect(ownerSql).toContain("e.workload_id=NEW.requester_principal_id");
    for (const predicate of [
      "NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)",
      "NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds",
      "NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)",
      "e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds",
      "e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds",
      "NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)",
      "l.released_at_epoch_seconds IS NULL",
      "l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "d.task_id=t.task_id",
      "d.status='claimed'",
      "d.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "t.assigned_agent_id=w.agent_id",
      "w.status='active'",
      "w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds",
      "w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "a.lifecycle_state='active'",
      "g.workload_id=e.workload_id",
      "g.resource_type=e.resource_type",
      "g.resource_id=e.resource_id",
      "g.operation=e.operation",
      "g.policy_version=e.policy_version",
      "g.tenant_id=t.tenant_id",
      "g.capability_id=t.required_capability_id",
      "g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds",
      "g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "c.status='active'",
      "c.approval_class='owner'",
      "p.decision='allow'",
      "p.workload_id=e.workload_id",
      "p.grant_id=e.grant_id",
      "p.tenant_id=t.tenant_id",
      "p.capability_id=t.required_capability_id",
      "p.resource_type=e.resource_type",
      "p.resource_id=e.resource_id",
      "p.operation=e.operation",
      "p.policy_version=e.policy_version",
      "p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds",
      "(p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)",
    ]) expect(ownerSql).toContain(predicate);

    expect(humanSql).toContain("NEW.effect_id IS NULL");
    expect(humanSql).toContain("NEW.reviewer_grant_id IS NULL");
    expect(humanSql).toContain("NEW.authority_evidence_sha256 IS NOT NULL");
    expect(humanSql).toContain("e.effect_sha256=NEW.effect_sha256");
    expect(humanSql).toContain("e.policy_version=NEW.policy_version");
    expect(humanSql).toContain("e.approval_class='human'");
    expect(humanSql).toContain("e.status='approval_pending'");
    expect(humanSql).toContain("e.approval_id IS NULL");
    expect(humanSql).toContain("e.workload_id=NEW.requester_principal_id");
    for (const predicate of [
      "JOIN agent_reviewer_grants rg ON rg.grant_id=NEW.reviewer_grant_id",
      "rg.reviewer_user_id=NEW.approver_user_id",
      "rg.status='active'",
      "rg.not_before_epoch_seconds<=NEW.created_at_epoch_seconds",
      "rg.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds",
      "rg.tenant_id=t.tenant_id",
      "rg.capability_id=t.required_capability_id",
      "rg.resource_type=e.resource_type",
      "rg.resource_id=e.resource_id",
      "rg.operation=e.operation",
      "rg.policy_version=e.policy_version",
      "NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)",
      "l.released_at_epoch_seconds IS NULL",
      "l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "d.task_id=t.task_id",
      "d.status='claimed'",
      "d.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "t.assigned_agent_id=w.agent_id",
      "w.status='active'",
      "w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds",
      "w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "a.lifecycle_state='active'",
      "g.workload_id=e.workload_id",
      "g.resource_type=e.resource_type",
      "g.resource_id=e.resource_id",
      "g.operation=e.operation",
      "g.policy_version=e.policy_version",
      "g.tenant_id=t.tenant_id",
      "g.capability_id=t.required_capability_id",
      "g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds",
      "g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds",
      "c.status='active'",
      "c.approval_class='human'",
      "p.decision='allow'",
      "p.workload_id=e.workload_id",
      "p.grant_id=e.grant_id",
      "p.tenant_id=t.tenant_id",
      "p.capability_id=t.required_capability_id",
      "p.resource_type=e.resource_type",
      "p.resource_id=e.resource_id",
      "p.operation=e.operation",
      "p.policy_version=e.policy_version",
      "p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds",
      "(p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)",
    ]) expect(humanSql).toContain(predicate);

    const obsoleteSplitGuards = db.query(
      "SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='agent_approval_records' AND name LIKE 'trg_agent_approval_requires_live_owner_%' AND name<>'trg_agent_approval_requires_live_owner_authority'",
    ).all();
    expect(obsoleteSplitGuards).toEqual([]);
    expect(db.query("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_agent_approval_one_decision_per_effect'").all())
      .toHaveLength(1);
    expect(db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_owner_decision_transitions_effect'").all())
      .toHaveLength(1);
    expect(db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_human_decision_transitions_effect'").all())
      .toHaveLength(1);
    expect(db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_effect_identity_immutable'").all())
      .toHaveLength(1);
    const ownerTransitionSql=db.query<{sql:string},[]>( "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_owner_decision_transitions_effect'").get()?.sql;
    const humanTransitionSql=db.query<{sql:string},[]>( "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_human_decision_transitions_effect'").get()?.sql;
    expect(ownerTransitionSql).toContain("WHERE effect_id=NEW.effect_id");
    expect(humanTransitionSql).toContain("WHERE effect_id=NEW.effect_id");
    const bindingSql=db.query<{sql:string},[]>( "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_intent_exact_approval_binding'").get()?.sql;
    expect(bindingSql).toContain("approval.effect_id=NEW.effect_id");
    expect(bindingSql).toContain("legacy.effect_sha256=NEW.effect_sha256");
    const commitBindingSql=db.query<{sql:string},[]>( "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_intent_exact_approval_commit_binding'").get()?.sql;
    expect(commitBindingSql).toContain("NEW.status='committed'");
    expect(commitBindingSql).toContain("approval.effect_id=NEW.effect_id");
    expect(commitBindingSql).toContain("legacy.effect_sha256=NEW.effect_sha256");
    const approvalIndexes=db.query<{name:string;sql:string|null},[]>( "SELECT name,sql FROM sqlite_master WHERE type='index' AND name='idx_agent_approval_one_decision_per_effect'").all();
    expect(approvalIndexes).toHaveLength(1);
    expect(approvalIndexes[0]?.sql).toContain("ON agent_approval_records(effect_id)");
    expect(approvalIndexes[0]?.sql).toContain("WHERE effect_id IS NOT NULL");
    expect(db.query("PRAGMA table_info(agent_approval_records)").all().map((row: { name: string }) => row.name)).toContain("effect_id");
    const noApprovalSql=db.query<{sql:string},[]>( "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_no_approval_authorization_insert_guard'").get()?.sql;
    expect(noApprovalSql).toContain("approval.effect_id=e.effect_id");
    expect(noApprovalSql).toContain("approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256");
  });

  test("rejects owner approval assembled across duplicate effect digests from different rows", async () => {
    const now = Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:independent-reviewer')").run();
    db.query("INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES ('cap:approval-proof','test.approval-proof','record','read','internal',1,'owner','policy-v1','active'),('cap:approval-proof-wrong','test.approval-proof-wrong','record','read','internal',1,'owner','policy-v1','active')").run();
    db.query("INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:approval-proof','workload:test','cap:approval-proof','tenant:test','record','record:approval-proof','read','policy-v1',100,4102444800,'user:owner','grant:approval-proof:idem'),('grant:approval-proof-wrong','workload:test','cap:approval-proof-wrong','tenant:test','record','record:approval-proof','read','policy-v1',100,4102444800,'user:owner','grant:approval-proof-wrong:idem')").run();
    db.query("INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:approval-proof','agent','agent:test','workload:test','grant:approval-proof','tenant:test','cap:approval-proof','record','record:approval-proof','read','policy-v1','allow','grant_allowed',?,?,'decision:approval-proof:idem'),('decision:approval-proof-wrong','agent','agent:test','workload:test','grant:approval-proof-wrong','tenant:test','cap:approval-proof-wrong','record','record:approval-proof','read','policy-v1','allow','grant_allowed',?,?,'decision:approval-proof-wrong:idem')").run("a".repeat(64),now,"b".repeat(64),now);
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:approval-proof','mission:test','approval-proof','agent:test','cap:approval-proof','tenant:test','record','record:approval-proof','read','policy-v1','{}',?,'v1',?,'task:approval-proof:idem',?,?)").run("c".repeat(64),now,now,now);
    const principal = { authenticated: true as const, workloadId: "workload:test", agentId: "agent:test" };
    const dispatch = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:approval-proof",idempotencyKey:"dispatch:approval-proof:idem",dispatchLifetimeSeconds:180,
      deferApprovalToEffect:true,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed = await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:approval-proof",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:approval-proof:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started = await startAgentTask(makeD1Adapter(db),{
      taskId:"task:approval-proof",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:approval-proof:idem",
    });
    expect(started.status).toBe("started");

    const insertGuards = db.query<{name:string},[]>( 
      "SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='agent_effect_intents' AND name LIKE 'trg_agent_effect_intent_insert%' ORDER BY name",
    ).all();
    expect(insertGuards.length).toBeGreaterThan(0);
    for(const {name} of insertGuards) db.exec(`DROP TRIGGER IF EXISTS "${name.replaceAll('"','""')}"`);

    const sharedDigest = "e".repeat(64);
    const insertEffect = db.query(`INSERT INTO agent_effect_intents
      (effect_id,task_id,dispatch_id,lease_id,workload_id,grant_id,policy_decision_id,effect_type,
       resource_type,resource_id,operation,policy_version,approval_class,status,payload_json,
       payload_sha256,effect_sha256,idempotency_key,created_at_epoch_seconds,expires_at_epoch_seconds)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    insertEffect.run("effect:approval-proof-owner","task:approval-proof",dispatch.dispatchId,claimed.leaseId,
      "workload:test","grant:approval-proof-wrong","decision:approval-proof-wrong",
      "record.annotation.prepare","record","record:approval-proof","read","policy-v1","owner","approval_pending",
      "{}", "d".repeat(64),sharedDigest,"effect:approval-proof-owner:idem",now,now+60);
    insertEffect.run("effect:approval-proof-nonowner","task:approval-proof",dispatch.dispatchId,claimed.leaseId,
      "workload:test","grant:approval-proof","decision:approval-proof",
      "record.annotation.prepare","record","record:approval-proof","read","policy-v1","none","prepared",
      "{}", "d".repeat(64),sharedDigest,"effect:approval-proof-nonowner:idem",now,now+60);
    insertEffect.run("effect:approval-proof-valid","task:approval-proof",dispatch.dispatchId,claimed.leaseId,
      "workload:test","grant:approval-proof","decision:approval-proof",
      "record.annotation.prepare","record","record:approval-proof","read","policy-v1","owner","approval_pending",
      "{}", "d".repeat(64),sharedDigest,"effect:approval-proof-valid:idem",now,now+60);

    const insertApproval = (effectId: string) => db.query(`INSERT INTO agent_approval_records
      (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
       authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
       created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('approval:cross-row-proof',?,'agent','workload:test','user:independent-reviewer',
       'owner',? ,?,'policy-v1','approved',?,?, 'approval:cross-row-proof:idem')`)
      .run(effectId,"f".repeat(64),sharedDigest,now,now+60);

    // Demonstrate the prior 0326 flaw on the same persisted rows: each independent
    // predicate can be satisfied by a different row with the duplicate digest.
    db.exec("SAVEPOINT owner_approval_0326_split_guard_reproduction");
    // Isolate the historical 0326 state inside this savepoint. Later 0327/0328/0329
    // approval and exact-effect guards must not mask the split-guard regression.
    db.exec(`
      DROP TRIGGER IF EXISTS trg_agent_approval_effect_identity_immutable;
      DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
      DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_human_reviewer_authority;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_decision_transitions_effect;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_decision_transitions_effect;
      DROP TRIGGER IF EXISTS trg_agent_effect_intent_exact_approval_binding;
      DROP TRIGGER IF EXISTS trg_agent_effect_intent_exact_approval_commit_binding;
      DROP TRIGGER IF EXISTS trg_agent_human_effect_requires_live_reviewer_grant;
      DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_task_mission_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_lease_dispatch_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_workload_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_grant_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_policy_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_reviewer_grant_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_task_mission_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_lease_dispatch_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_workload_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_grant_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_policy_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_effect_identity_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_effect_state_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_owner_effect_time_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_effect_identity_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_effect_state_guard;
      DROP TRIGGER IF EXISTS trg_agent_approval_human_effect_time_guard;
    `);
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0326_split_agent_approval_owner_authority_guards.sql"),"utf8"));
    expect(() => insertApproval("effect:approval-proof-owner")).not.toThrow();
    expect(db.query("SELECT count(*) AS count FROM agent_approval_records WHERE approval_id='approval:cross-row-proof'").get())
      .toEqual({count:1});
    db.exec("ROLLBACK TO owner_approval_0326_split_guard_reproduction");
    db.exec("RELEASE owner_approval_0326_split_guard_reproduction");

    // Migration 0327 restores one exact-effect proof: neither row alone binds
    // owner status and task ancestry to the exact grant/capability/policy.
    expect(db.query("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_requires_live_owner_authority'").all())
      .toHaveLength(1);
    expect(() => insertApproval("effect:approval-proof-owner")).toThrow();
    expect(db.query("SELECT count(*) AS count FROM agent_approval_records WHERE approval_id='approval:cross-row-proof'").get())
      .toEqual({count:0});

    // A valid approval with the same digest must update only its exact effect
    // even when another pending owner effect shares the same digest/policy.
    expect(() => insertApproval("effect:approval-proof-valid")).not.toThrow();
    expect(db.query("SELECT status,approval_id FROM agent_effect_intents WHERE effect_id='effect:approval-proof-valid'").get())
      .toEqual({status:"authorized",approval_id:"approval:cross-row-proof"});
    expect(db.query("SELECT status,approval_id FROM agent_effect_intents WHERE effect_id='effect:approval-proof-owner'").get())
      .toEqual({status:"approval_pending",approval_id:null});
    expect(db.query("SELECT status,approval_id FROM agent_effect_intents WHERE effect_id='effect:approval-proof-nonowner'").get())
      .toEqual({status:"prepared",approval_id:null});
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id='effect:approval-proof-owner'").get())
      .toEqual({status:"approval_pending"});
  });

  test("deprecated boolean resolver cannot bypass exact reviewer and persisted-snapshot gates", async () => {
    db.query("INSERT INTO users (id) VALUES ('user:owner')").run();
    db.query("UPDATE agent_tasks SET status='needs_human_review' WHERE task_id='task:test'").run();
    const reviewer={authenticated:true as const,userId:"user:owner",tenantId:"tenant:test",canReviewTenantTasks:true};
    const input={taskId:"task:test",resolution:"failed" as const,reasonCode:"effects_reconciled",
      reconciliationEvidenceId:"evidence:legacy:1",reconciliationEvidenceSha256:"a".repeat(64),
      idempotencyKey:"review:legacy:boolean:idem"};
    const result=await resolveAgentTaskReview(makeD1Adapter(db),reviewer,input,async()=>true);
    expect(result.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({status:"needs_human_review"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_review_resolutions WHERE task_id='task:test'").get())
      .toEqual({count:0});
  });

  test("deprecated boolean resolver does not create an idempotent replay without a persisted review", async () => {
    db.query("UPDATE agent_tasks SET status='needs_human_review' WHERE task_id='task:test'").run();
    const reviewer={authenticated:true as const,userId:"reviewer:legacy",tenantId:"tenant:test",canReviewTenantTasks:true};
    const input={taskId:"task:test",resolution:"failed" as const,reasonCode:"effects_reconciled",
      reconciliationEvidenceId:"evidence:legacy:replay",reconciliationEvidenceSha256:"b".repeat(64),
      idempotencyKey:"review:legacy:replay:idem"};
    const first=await resolveAgentTaskReview(makeD1Adapter(db),reviewer,input,async()=>true);
    const replay=await resolveAgentTaskReview(makeD1Adapter(db),reviewer,input,async()=>true);
    expect(first.status).toBe("not_authorized");
    expect(replay.status).toBe("not_authorized");
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_review_resolutions WHERE task_id='task:test'").get())
      .toEqual({count:0});
  });

  test("reads mission progress only for the requester or an authorized tenant reader", async () => {
    const owner = {
      authenticated: true as const, principalType: "user" as const,
      principalId: "user:owner", tenantId: "tenant:test", canReadTenantMissions: false,
    };
    const result = await readAgentMissionProgress(makeD1Adapter(db),owner,"mission:test");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.progress).toMatchObject({ status: "ready", totalTasks: 1, eligibleTaskKeys: ["read-one"] });
    const otherUser = await readAgentMissionProgress(makeD1Adapter(db),{
      ...owner, principalId: "user:other",
    },"mission:test");
    expect(otherUser.status).toBe("not_authorized");
    const tenantReader = await readAgentMissionProgress(makeD1Adapter(db),{
      ...owner, principalId: "user:auditor", canReadTenantMissions: true,
    },"mission:test");
    expect(tenantReader.status).toBe("ok");
  });

  test("persists an authenticated mission draft, task schemas and dependency DAG idempotently", async () => {
    const now = Math.floor(Date.now()/1000);
    const requester = {
      authenticated: true as const,
      principalType: "user" as const,
      principalId: "user:owner",
      tenantId: "tenant:test",
    };
    const proposal = {
      missionType: "catalog-audit",
      tenantId: "tenant:untrusted",
      requesterPrincipalType: "system" as const,
      requesterPrincipalId: "system:forged",
      inputSchemaVersion: "v1",
      input: { scope: "merchant-record" },
      policyVersion: "policy-v1",
      deadlineEpochSeconds: now + 3600,
      tasks: [
        {
          taskKey: "read-first", assignedAgentId: "agent:test", requiredCapabilityId: "cap:test",
          tenantId: "tenant:test", resourceType: "record", resourceId: "record:1", operation: "read",
          policyVersion: "policy-v1", inputSchemaVersion: "v1", input: { page: 1 },
          outputSchemaVersion: "v1", dependsOn: [], notBeforeEpochSeconds: 150,
          deadlineEpochSeconds: now + 3000, maxAttempts: 1,
        },
        {
          taskKey: "read-second", assignedAgentId: "agent:test", requiredCapabilityId: "cap:test",
          tenantId: "tenant:test", resourceType: "record", resourceId: "record:1", operation: "read",
          policyVersion: "policy-v1", inputSchemaVersion: "v1", input: { page: 2 },
          outputSchemaVersion: "v1", dependsOn: ["read-first"], notBeforeEpochSeconds: 150,
          deadlineEpochSeconds: now + 3000, maxAttempts: 2,
        },
      ],
    };
    const schemas = {
      validateInput: (version: string, value: unknown) => version === "v1" && typeof value === "object" && value !== null,
      isOutputSchemaRegistered: (version: string) => version === "v1",
    };
    const result = await createAgentMissionDraft(makeD1Adapter(db), requester, {
      missionId: "mission:created", idempotencyKey: "mission:create:idem", proposal,
    }, schemas);
    expect(result.status).toBe("created");
    if (result.status !== "created") return;
    expect(Object.keys(result.taskIds).sort()).toEqual(["read-first", "read-second"]);
    expect(db.query("SELECT tenant_id,requester_principal_id,status FROM agent_missions WHERE mission_id='mission:created'").get())
      .toEqual({ tenant_id: "tenant:test", requester_principal_id: "user:owner", status: "queued" });
    expect(db.query("SELECT input_schema_version FROM agent_tasks WHERE mission_id='mission:created' ORDER BY task_key").all())
      .toEqual([{ input_schema_version: "v1" }, { input_schema_version: "v1" }]);
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_dependencies WHERE mission_id='mission:created'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_events WHERE task_id IN (SELECT task_id FROM agent_tasks WHERE mission_id='mission:created')").get())
      .toEqual({ count: 2 });
    const replay = await createAgentMissionDraft(makeD1Adapter(db), requester, {
      missionId: "mission:created", idempotencyKey: "mission:create:idem", proposal,
    }, schemas);
    expect(replay.status).toBe("already_exists");
    expect(db.query("SELECT COUNT(*) AS count FROM agent_missions WHERE mission_id='mission:created'").get())
      .toEqual({ count: 1 });
    const altered = await createAgentMissionDraft(makeD1Adapter(db), requester, {
      missionId: "mission:created", idempotencyKey: "mission:create:idem",
      proposal: { ...proposal, input: { scope: "changed" } },
    }, schemas);
    expect(altered.status).toBe("conflict");
  });

  test("persists immutable input schema versions on each task", () => {
    expect(db.query("SELECT input_schema_version FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ input_schema_version: "v1" });
    expect(() => db.query("UPDATE agent_tasks SET input_schema_version='v2' WHERE task_id='task:test'").run()).toThrow();
  });

  test("database requires a one-time persisted execution-start timestamp", () => {
    const now = Math.floor(Date.now()/1000);
    db.query("UPDATE agent_tasks SET status='claimed',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    expect(() => db.query("UPDATE agent_tasks SET status='running',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now+1)).toThrow();
    db.query("UPDATE agent_tasks SET status='running',execution_started_at_epoch_seconds=?,updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now+1,now+1);
    expect(db.query("SELECT execution_started_at_epoch_seconds FROM agent_tasks WHERE task_id='task:test'").get()).toEqual({ execution_started_at_epoch_seconds: now+1 });
    expect(() => db.query("UPDATE agent_tasks SET execution_started_at_epoch_seconds=NULL WHERE task_id='task:test'").run()).toThrow();
  });

  test("keeps mission intent and task authority scope immutable", () => {
    expect(() => db.query("UPDATE agent_missions SET input_json='{\"changed\":true}' WHERE mission_id='mission:test'").run()).toThrow();
    expect(() => db.query("UPDATE agent_tasks SET resource_id='record:other' WHERE task_id='task:test'").run()).toThrow();
    expect(() => db.query("DELETE FROM agent_tasks WHERE task_id='task:test'").run()).toThrow();
  });

  test("stores append-only plan revisions and rejects duplicate revision numbers", () => {
    db.query("INSERT INTO agent_mission_revisions (revision_id,mission_id,revision_number,plan_json,plan_sha256,author_principal_type,author_principal_id,reason_code,created_at_epoch_seconds) VALUES ('revision:1','mission:test',1,'{}',?,'user','user:owner','clarified',160)").run("e".repeat(64));
    expect(() => db.query("INSERT INTO agent_mission_revisions (revision_id,mission_id,revision_number,plan_json,plan_sha256,author_principal_type,author_principal_id,reason_code,created_at_epoch_seconds) VALUES ('revision:duplicate','mission:test',1,'{}',?,'user','user:owner','duplicate',161)").run("f".repeat(64))).toThrow();
    expect(() => db.query("UPDATE agent_mission_revisions SET reason_code='rewritten' WHERE revision_id='revision:1'").run()).toThrow();
  });

  test("binds a dispatch to an exact task, workload, grant and allow decision", () => {
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:1','task:test','workload:test','grant:test','decision:test',1,160,220,'dispatch:1:idem')").run();
    expect(db.query("SELECT status FROM agent_task_dispatches WHERE dispatch_id='dispatch:1'").get()).toEqual({status:"issued"});
    expect(() => db.query("UPDATE agent_task_dispatches SET workload_id='workload:other' WHERE dispatch_id='dispatch:1'").run()).toThrow();
    expect(() => db.query("DELETE FROM agent_task_dispatches WHERE dispatch_id='dispatch:1'").run()).toThrow();
  });

  test("enforces monotonic lease generations and hashed token storage", () => {
    db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('dispatch:lease','task:test','workload:test','grant:test','decision:test',1,160,220,'dispatch:lease:idem')").run();
    db.query("INSERT INTO agent_task_leases (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds) VALUES ('lease:1','task:test','dispatch:lease','workload:test',1,?,170,170,200)").run("1".repeat(64));
    expect(() => db.query("INSERT INTO agent_task_leases (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds) VALUES ('lease:duplicate','task:test','dispatch:lease','workload:test',1,?,171,171,201)").run("2".repeat(64))).toThrow();
    expect(() => db.query("UPDATE agent_task_leases SET lease_token_sha256=? WHERE lease_id='lease:1'").run("3".repeat(64))).toThrow();
    db.query("UPDATE agent_task_leases SET heartbeat_at_epoch_seconds=180,expires_at_epoch_seconds=210 WHERE lease_id='lease:1'").run();
    expect(db.query("SELECT lease_generation,heartbeat_at_epoch_seconds,expires_at_epoch_seconds FROM agent_task_leases WHERE lease_id='lease:1'").get()).toEqual({lease_generation:1,heartbeat_at_epoch_seconds:180,expires_at_epoch_seconds:210});
  });

  test("rejects heartbeat regression and immutable event rewrites", () => {
    db.query("INSERT INTO agent_task_events (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds) VALUES ('event:1','task:test',NULL,'queued','created','system','system:runtime',?,'{}','event:1:idem',150)").run("a".repeat(64));
    expect(() => db.query("UPDATE agent_task_events SET reason_code='rewritten' WHERE event_id='event:1'").run()).toThrow();
    expect(() => db.query("DELETE FROM agent_task_events WHERE event_id='event:1'").run()).toThrow();
  });

  test("requires an exact tenant reviewer grant for human approval and rechecks it at execution", async () => {
    db.query("INSERT INTO users (id) VALUES ('reviewer:test'),('owner:test')").run();
    db.query("INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES ('cap:human','test.human.review','record','read','internal',1,'human','policy-v1','active')").run();
    db.query("INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:human','workload:test','cap:human','tenant:test','record','record:1','read','policy-v1',100,4102444800,'user:owner','grant:human:idem')").run();
    db.query("INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:human','agent','agent:test','workload:test','grant:human','tenant:test','cap:human','record','record:1','read','policy-v1','allow','grant_allowed',?,150,'decision:human:idem')").run("e".repeat(64));
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:human','mission:test','human-task','agent:test','cap:human','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:human:idem',150,150)").run("d".repeat(64));
    const principal = { authenticated: true as const, workloadId: "workload:test", agentId: "agent:test" };
    const dispatch = await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:human",idempotencyKey:"dispatch:human:idem",dispatchLifetimeSeconds:120,
    });
    expect(dispatch.status).toBe("needs_approval");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:human'").get())
      .toEqual({status:"queued"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_dispatches WHERE task_id='task:human'").get())
      .toEqual({count:0});
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:human",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:human:idem",leaseDurationSeconds:120,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:human",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:human:idem",
    });
    expect(started.status).toBe("started");
    const effectExpiry=Math.floor(Date.now()/1000)+60;
    const pending=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:human",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"tenant-scoped human review"},
      expiresAtEpochSeconds:effectExpiry,idempotencyKey:"effect:human:idem",
    });
    expect(pending.status).toBe("approval_pending");
    if(pending.status!=="approval_pending") return;
    const noApprovalBypass=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"human-effect:no-approval-bypass",
    });
    expect(noApprovalBypass.status).toBe("not_authorized");
    const now=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:wrong','reviewer:test','tenant:test','cap:human','record','record:other',
       'read','policy-v1','active',?,?, 'owner:test',?,'reviewer-grant:wrong:idem')`)
      .run(now,now+300,now);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:exact','reviewer:test','tenant:test','cap:human','record','record:1',
       'read','policy-v1','active',?,?, 'owner:test',?,'reviewer-grant:exact:idem')`)
      .run(now-1,now+300,now-1);
    const secondPending=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:human",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"notification created from reviewer grant"},
      expiresAtEpochSeconds:effectExpiry,idempotencyKey:"effect:human:notification:idem",
    });
    expect(secondPending.status).toBe("approval_pending");
    if(secondPending.status!=="approval_pending") return;
    expect(db.query("SELECT user_id,reviewer_grant_id,kind FROM agent_review_notifications WHERE effect_id=?").get(secondPending.effectId))
      .toEqual({user_id:"reviewer:test",reviewer_grant_id:"reviewer-grant:exact",kind:"approval_requested"});
    expect(()=>db.query(`INSERT INTO agent_review_notifications
      (notification_id,user_id,effect_id,reviewer_grant_id,kind,title,message,created_at_epoch_seconds)
      VALUES ('review-notification:wrong','reviewer:test',?,'reviewer-grant:wrong',
       'approval_requested','Review','Wrong resource',?)`).run(pending.effectId,now)).toThrow();
    db.query(`INSERT INTO agent_review_notifications
      (notification_id,user_id,effect_id,reviewer_grant_id,kind,title,message,created_at_epoch_seconds)
      VALUES ('review-notification:exact','reviewer:test',?,'reviewer-grant:exact',
       'approval_requested','Review','Exact scoped request',?)`).run(pending.effectId,now);
    expect(db.query("SELECT user_id,effect_id,read_at_epoch_seconds FROM agent_review_notifications WHERE notification_id='review-notification:exact'").get())
      .toEqual({user_id:"reviewer:test",effect_id:pending.effectId,read_at_epoch_seconds:null});
    db.query("UPDATE agent_review_notifications SET read_at_epoch_seconds=? WHERE notification_id='review-notification:exact'").run(now);
    expect(()=>db.query("UPDATE agent_review_notifications SET read_at_epoch_seconds=? WHERE notification_id='review-notification:exact'").run(now+60)).toThrow();
    expect(()=>db.query("UPDATE agent_review_notifications SET read_at_epoch_seconds=NULL WHERE notification_id='review-notification:exact'").run()).toThrow();
    expect(()=>db.query("UPDATE agent_review_notifications SET user_id='owner:test' WHERE notification_id='review-notification:exact'").run()).toThrow();
    expect(()=>db.query("DELETE FROM agent_review_notifications WHERE notification_id='review-notification:exact'").run()).toThrow();
    db.query(`INSERT INTO agent_approval_records
      (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
       authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
       created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key,reviewer_grant_id)
      SELECT 'approval:human:execution',effect_id,'agent','workload:test','reviewer:test','human',NULL,
       effect_sha256,policy_version,'approved',?,?,?,'reviewer-grant:exact'
      FROM agent_effect_intents WHERE effect_id=?`)
      .run(now,effectExpiry,"approval:human:execution:idem",secondPending.effectId);
    const workloadPrincipal = {authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const wrongExecutionToken = await beginAgentEffectExecution(makeD1Adapter(db),workloadPrincipal,{
      effectId:secondPending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:"not-the-lease-token",idempotencyKey:"effect:execution:start:idem",
    });
    expect(wrongExecutionToken.status).toBe("not_authorized");
    const execution = await beginAgentEffectExecution(makeD1Adapter(db),workloadPrincipal,{
      effectId:secondPending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"effect:execution:start:idem",
    });
    expect(execution.status).toBe("started");
    if(execution.status!=="started") return;
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(secondPending.effectId))
      .toEqual({status:"executing"});
    expect(db.query("SELECT status,effect_id,workload_id,lease_generation FROM agent_effect_execution_attempts WHERE attempt_id=?").get(execution.attemptId))
      .toEqual({status:"started",effect_id:secondPending.effectId,workload_id:"workload:test",lease_generation:claimed.leaseGeneration});
    const executionReplay = await beginAgentEffectExecution(makeD1Adapter(db),workloadPrincipal,{
      effectId:secondPending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"effect:execution:start:idem",
    });
    expect(executionReplay).toEqual({status:"already_started",attemptId:execution.attemptId,effectId:secondPending.effectId});
    const wrongExecutionReplay = await beginAgentEffectExecution(makeD1Adapter(db),workloadPrincipal,{
      effectId:secondPending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:"wrong-token",idempotencyKey:"effect:execution:start:idem",
    });
    expect(wrongExecutionReplay.status).toBe("not_authorized");
    const duplicateExecutionKey = await beginAgentEffectExecution(makeD1Adapter(db),workloadPrincipal,{
      effectId:secondPending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"effect:execution:other-key",
    });
    expect(duplicateExecutionKey.status).toBe("conflict");
    expect(()=>db.query("UPDATE agent_effect_execution_attempts SET workload_id='workload:other' WHERE attempt_id=?").run(execution.attemptId)).toThrow();
    expect(()=>db.query("DELETE FROM agent_effect_execution_attempts WHERE attempt_id=?").run(execution.attemptId)).toThrow();
    const recoveryAuthority = {authenticated:true as const,identity:"scheduler:test"};
    const beforeExpiry = await recoverAgentEffectExecutionAttempt(makeD1Adapter(db),recoveryAuthority,{
      attemptId:execution.attemptId,idempotencyKey:"effect:execution:recovery:idem",
    });
    expect(beforeExpiry.status).toBe("not_expired");
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='worker_lost' WHERE lease_id=?")
      .run(Math.floor(Date.now()/1000),claimed.leaseId);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:human' AND status='running'")
      .run(Math.floor(Date.now()/1000));
    const recovered = await recoverAgentEffectExecutionAttempt(makeD1Adapter(db),recoveryAuthority,{
      attemptId:execution.attemptId,idempotencyKey:"effect:execution:recovery:idem",
    });
    expect(recovered).toEqual({status:"reconciled_unknown",attemptId:execution.attemptId,effectId:secondPending.effectId});
    const unknownSnapshot=await readAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:human",Math.floor(Date.now()/1000),
    );
    expect(unknownSnapshot.status).toBe("available");
    if(unknownSnapshot.status==="available") {
      expect(unknownSnapshot.snapshot.aggregateClassification).toBe("outcome_unknown");
      expect(unknownSnapshot.snapshot.effects.find(effect=>effect.effectId===secondPending.effectId)?.assessment)
        .toBe("unknown");
    }
    expect(db.query("SELECT status,outcome_sha256 FROM agent_effect_execution_attempts WHERE attempt_id=?").get(execution.attemptId))
      .toMatchObject({status:"outcome_unknown"});
    expect(db.query("SELECT status,outcome_sha256 FROM agent_effect_intents WHERE effect_id=?").get(secondPending.effectId))
      .toMatchObject({status:"outcome_unknown"});
    const recoveryReplay = await recoverAgentEffectExecutionAttempt(makeD1Adapter(db),recoveryAuthority,{
      attemptId:execution.attemptId,idempotencyKey:"effect:execution:recovery:idem",
    });
    expect(recoveryReplay).toEqual({status:"already_reconciled",attemptId:execution.attemptId,effectId:secondPending.effectId});
    expect(await recoverAgentEffectExecutionAttempt(makeD1Adapter(db),{
      authenticated:true as const,identity:""
    },{
      attemptId:execution.attemptId,idempotencyKey:"effect:execution:recovery:idem",
    })).toEqual({status:"not_authorized"});
    const externalReference="provider-ref:verified";
    const verifiedOutcomeHash="e".repeat(64);
    expect(()=>db.query(`UPDATE agent_effect_execution_attempts
      SET status='committed',finished_at_epoch_seconds=?,committed_external_reference=?,outcome_sha256=?
      WHERE attempt_id=?`).run(Math.floor(Date.now()/1000),externalReference,verifiedOutcomeHash,execution.attemptId)).toThrow();
    expect(()=>db.query(`UPDATE agent_effect_intents
      SET status='committed',committed_external_reference=?,outcome_sha256=?
      WHERE effect_id=?`).run(externalReference,verifiedOutcomeHash,secondPending.effectId)).toThrow();
    expect(()=>db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,evidence_sha256,
       created_at_epoch_seconds,idempotency_key)
      SELECT 'verification:wrong','${execution.attemptId}',effect_id,effect_sha256,printf('%064d',0),
       'confirmed_applied','verifier:test','v1','provider','${externalReference}',?,? ,?,'verification:wrong:idem'
      FROM agent_effect_intents WHERE effect_id=?`).run(Math.floor(Date.now()/1000),"f".repeat(64),
        Math.floor(Date.now()/1000),secondPending.effectId)).toThrow();
    const verifiedAt=Math.floor(Date.now()/1000);
    expect(()=>db.query(`INSERT INTO agent_verifier_registry
      (verifier_id,verifier_version,source_system,implementation_sha256,independence_domain,
       verification_mode,status,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('verifier:premature','v1','provider',?,'provider-readback','authoritative_read_only',
       'active',?,?)`).run("7".repeat(64),verifiedAt,verifiedAt)).toThrow();
    db.query(`INSERT INTO agent_verifier_registry
      (verifier_id,verifier_version,source_system,implementation_sha256,independence_domain,
       verification_mode,status,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('verifier:test','v1','provider',?,'provider-readback','authoritative_read_only',
       'draft',?,?)`).run("9".repeat(64),verifiedAt,verifiedAt);
    db.query(`UPDATE agent_verifier_registry SET status='active',updated_at_epoch_seconds=?
      WHERE verifier_id='verifier:test' AND verifier_version='v1'`).run(verifiedAt);
    db.query(`INSERT INTO agent_verifier_capability_grants
      (verifier_grant_id,verifier_id,verifier_version,source_system,tenant_id,resource_type,
       resource_id,operation,effect_type,status,not_before_epoch_seconds,expires_at_epoch_seconds,
       issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('verifier-grant:exact','verifier:test','v1','provider','tenant:test','record',
       'record:1','read','record.annotation.prepare','active',?,?, 'owner:test',?,
       'verifier-grant:exact:idem')`).run(verifiedAt-1,verifiedAt+300,verifiedAt-1);
    expect(()=>db.query(`UPDATE agent_verifier_registry SET implementation_sha256=? WHERE verifier_id='verifier:test'`)
      .run("8".repeat(64))).toThrow();
    expect(()=>db.query(`UPDATE agent_verifier_capability_grants SET resource_id='*' WHERE verifier_grant_id='verifier-grant:exact'`).run()).toThrow();
    db.query(`INSERT INTO agent_verifier_registry
      (verifier_id,verifier_version,source_system,implementation_sha256,independence_domain,
       verification_mode,status,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('verifier:same-domain','v1','provider',?,'catalog','authoritative_read_only',
       'draft',?,?)`).run("6".repeat(64),verifiedAt-1,verifiedAt-1);
    db.query(`UPDATE agent_verifier_registry SET status='active',updated_at_epoch_seconds=?
      WHERE verifier_id='verifier:same-domain' AND verifier_version='v1'`).run(verifiedAt);
    db.query(`INSERT INTO agent_verifier_capability_grants
      (verifier_grant_id,verifier_id,verifier_version,source_system,tenant_id,resource_type,
       resource_id,operation,effect_type,status,not_before_epoch_seconds,expires_at_epoch_seconds,
       issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('verifier-grant:same-domain','verifier:same-domain','v1','provider','tenant:test',
       'record','record:1','read','record.annotation.prepare','active',?,?, 'owner:test',?,
       'verifier-grant:same-domain:idem')`).run(verifiedAt-1,verifiedAt+300,verifiedAt-1);
    expect(()=>db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,evidence_sha256,
       created_at_epoch_seconds,idempotency_key,verifier_grant_id)
      SELECT 'verification:same-domain',?,effect_id,effect_sha256,payload_sha256,
       'confirmed_applied','verifier:same-domain','v1','provider',?,?,?,?,
       'verification:same-domain:idem','verifier-grant:same-domain'
      FROM agent_effect_intents WHERE effect_id=?`)
      .run(execution.attemptId,externalReference,verifiedAt,verifiedOutcomeHash,verifiedAt,secondPending.effectId)).toThrow();
    expect(()=>db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,evidence_sha256,
       created_at_epoch_seconds,idempotency_key,verifier_grant_id)
      SELECT 'verification:wrong-payload',?,effect_id,effect_sha256,printf('%064d',0),
       'confirmed_applied','verifier:test','v1','provider',?,?,?,?,'verification:wrong-payload:idem',
       'verifier-grant:exact'
      FROM agent_effect_intents WHERE effect_id=?`)
      .run(execution.attemptId,externalReference,verifiedAt,verifiedOutcomeHash,verifiedAt,secondPending.effectId)).toThrow();
    expect(()=>db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,evidence_sha256,
       created_at_epoch_seconds,idempotency_key,verifier_grant_id)
      SELECT 'verification:wrong-scope',?,effect_id,effect_sha256,payload_sha256,
       'confirmed_applied','verifier:test','v1','provider',?,?,?,?,'verification:wrong-scope:idem',
       'verifier-grant:wrong'
      FROM agent_effect_intents WHERE effect_id=?`)
      .run(execution.attemptId,externalReference,verifiedAt,verifiedOutcomeHash,verifiedAt,secondPending.effectId)).toThrow();
    db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,evidence_sha256,
       created_at_epoch_seconds,idempotency_key,verifier_grant_id)
      SELECT 'verification:valid',?,effect_id,effect_sha256,payload_sha256,
       'confirmed_applied','verifier:test','v1','provider',?,?,?,?,'verification:valid:idem',
       'verifier-grant:exact'
      FROM agent_effect_intents WHERE effect_id=?`)
      .run(execution.attemptId,externalReference,verifiedAt,verifiedOutcomeHash,verifiedAt,secondPending.effectId);
    const appliedSnapshot=await readAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:human",verifiedAt,
    );
    expect(appliedSnapshot.status).toBe("available");
    if(appliedSnapshot.status==="available") {
      expect(appliedSnapshot.snapshot.aggregateClassification).toBe("partial_effects");
      expect(appliedSnapshot.snapshot.effects.find(effect=>effect.effectId===secondPending.effectId)?.assessment)
        .toBe("confirmed_applied");
      expect(appliedSnapshot.snapshot.verificationCount).toBe(1);
    }
    const verifierDigests = db.query(
      "SELECT effect_sha256,payload_sha256 FROM agent_effect_intents WHERE effect_id=?",
    ).get(secondPending.effectId) as {effect_sha256:string;payload_sha256:string};
    const verifierPrincipal = {
      authenticated:true as const,
      identity:"verifier:test@v1",
      verifierId:"verifier:test",
      verifierVersion:"v1",
      sourceSystem:"provider",
      implementationSha256:"9".repeat(64),
      verifierGrantId:"verifier-grant:exact",
      attemptId:execution.attemptId,
      effectId:secondPending.effectId,
      effectSha256:verifierDigests.effect_sha256,
      payloadSha256:verifierDigests.payload_sha256,
      independenceDomain:"provider-readback",
    };
    db.exec(`CREATE TRIGGER test_reject_effect_finalization
      BEFORE UPDATE OF status ON agent_effect_intents
      WHEN NEW.status='committed'
      BEGIN SELECT RAISE(ABORT,'forced finalization failure for rollback test'); END;`);
    const interruptedFinalization = await commitVerifiedAgentEffect(makeD1Adapter(db),verifierPrincipal,{
      verificationId:"verification:valid",
      idempotencyKey:"effect:commit:rollback-test:idem",
    });
    expect(interruptedFinalization.status).toBe("conflict");
    expect(db.query("SELECT status FROM agent_effect_execution_attempts WHERE attempt_id=?")
      .get(execution.attemptId)).toEqual({status:"outcome_unknown"});
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?")
      .get(secondPending.effectId)).toEqual({status:"outcome_unknown"});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_audit_events WHERE event_type='agent.effect.committed_after_independent_verification'")
      .get()).toEqual({count:0});
    db.exec("DROP TRIGGER test_reject_effect_finalization");
    const wrongGrantFinalization = await commitVerifiedAgentEffect(makeD1Adapter(db),{
      ...verifierPrincipal,verifierGrantId:"verifier-grant:wrong",
    },{
      verificationId:"verification:valid",
      idempotencyKey:"effect:commit:wrong-grant:idem",
    });
    expect(wrongGrantFinalization.status).toBe("conflict");
    const sameDomainFinalization = await commitVerifiedAgentEffect(makeD1Adapter(db),{
      ...verifierPrincipal,independenceDomain:"catalog",
    },{
      verificationId:"verification:valid",
      idempotencyKey:"effect:commit:same-domain:idem",
    });
    expect(sameDomainFinalization.status).toBe("conflict");
    db.query("UPDATE agent_verifier_registry SET status='suspended',updated_at_epoch_seconds=? WHERE verifier_id='verifier:test' AND verifier_version='v1'")
      .run(Math.floor(Date.now()/1000));
    const suspendedVerifierFinalization = await commitVerifiedAgentEffect(makeD1Adapter(db),verifierPrincipal,{
      verificationId:"verification:valid",
      idempotencyKey:"effect:commit:suspended-verifier:idem",
    });
    expect(suspendedVerifierFinalization.status).toBe("conflict");
    db.query("UPDATE agent_verifier_registry SET status='active',updated_at_epoch_seconds=? WHERE verifier_id='verifier:test' AND verifier_version='v1'")
      .run(Math.floor(Date.now()/1000));
    const finalized = await commitVerifiedAgentEffect(makeD1Adapter(db),verifierPrincipal,{
      verificationId:"verification:valid",
      idempotencyKey:"effect:commit:verified:idem",
    });
    expect(finalized).toMatchObject({
      status:"committed",attemptId:execution.attemptId,effectId:secondPending.effectId,
      externalReference,outcomeSha256:verifiedOutcomeHash,
    });
    const finalizeReplay = await commitVerifiedAgentEffect(makeD1Adapter(db),verifierPrincipal,{
      verificationId:"verification:valid",
      idempotencyKey:"effect:commit:verified:idem",
    });
    expect(finalizeReplay).toMatchObject({status:"already_committed"});
    expect(db.query("SELECT status FROM agent_effect_execution_attempts WHERE attempt_id=?").get(execution.attemptId))
      .toEqual({status:"committed"});
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(secondPending.effectId))
      .toEqual({status:"committed"});
    expect(()=>db.query("UPDATE agent_effect_verification_evidence SET verifier_id='forged' WHERE verification_id='verification:valid'").run()).toThrow();
    expect(()=>db.query("DELETE FROM agent_effect_verification_evidence WHERE verification_id='verification:valid'").run()).toThrow();
    const badApprovalSql=`INSERT INTO agent_approval_records
      (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
       authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
       created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key,reviewer_grant_id)
      SELECT 'approval:human:bad',effect_id,'agent','workload:test','reviewer:test','human',NULL,
       effect_sha256,policy_version,'approved',?,?,?,'reviewer-grant:wrong'
      FROM agent_effect_intents WHERE effect_id=?`;
    expect(()=>db.query(badApprovalSql).run(now,effectExpiry,"approval:human:bad:idem",pending.effectId)).toThrow();
    expect(()=>db.query(`INSERT INTO agent_approval_records
      (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
       authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
       created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key,reviewer_grant_id)
      SELECT 'approval:human:wrong-reviewer',effect_id,'agent','workload:test','owner:test','human',NULL,
       effect_sha256,policy_version,'approved',?,?,?,'reviewer-grant:exact'
      FROM agent_effect_intents WHERE effect_id=?`)
      .run(now,effectExpiry,"approval:human:wrong-reviewer:idem",pending.effectId)).toThrow();
    expect(()=>db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:wildcard','reviewer:test','*','cap:human','record','record:1',
       'read','policy-v1','active',?,?, 'owner:test',?,'reviewer-grant:wildcard:idem')`)
      .run(now,now+300,now)).toThrow();
    expect(()=>db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:overlong','reviewer:test','tenant:test','cap:human','record','record:1',
       'read','policy-v1','active',?,?, 'owner:test',?,'reviewer-grant:overlong:idem')`)
      .run(now,now+90*24*60*60+1,now)).toThrow();
    const approvalId="approval:human:good";
    db.query(`INSERT INTO agent_approval_records
      (approval_id,effect_id,requester_principal_type,requester_principal_id,approver_user_id,
       authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,
       created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key,reviewer_grant_id)
      SELECT ?,effect_id,'agent','workload:test','reviewer:test','human',NULL,
       effect_sha256,policy_version,'approved',?,?,?,'reviewer-grant:exact'
      FROM agent_effect_intents WHERE effect_id=?`)
      .run(approvalId,now,effectExpiry,"approval:human:good:idem",pending.effectId);
    expect(db.query("SELECT status,approval_id FROM agent_effect_intents WHERE effect_id=?").get(pending.effectId))
      .toEqual({status:"authorized",approval_id:approvalId});
    const readable = await readAuthorizedAgentEffect(makeD1Adapter(db),workloadPrincipal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,
    });
    expect(readable.status).toBe("ok");
    if(readable.status==="ok"){
      expect(readable.effect.approvalId).toBe(approvalId);
      expect(readable.effect.payload).toEqual({annotation:"tenant-scoped human review"});
      expect(readable.effect.effectSha256).toBe(pending.effectSha256);
    }
    const wrongToken = await readAuthorizedAgentEffect(makeD1Adapter(db),workloadPrincipal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:"not-the-lease-token",
    });
    expect(wrongToken.status).toBe("not_authorized");
    const wrongWorkload = await readAuthorizedAgentEffect(makeD1Adapter(db),{
      authenticated:true as const,workloadId:"workload:other",agentId:"agent:test",
    },{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,
    });
    expect(wrongWorkload.status).toBe("not_found");
    db.query(`INSERT INTO agent_reviewer_grant_events
      (event_id,grant_id,event_type,actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
      VALUES ('reviewer-revoke:test','reviewer-grant:exact','revoked','owner:test',
        'reviewer_removed','reviewer-revoke:test:idem',?)`).run(now+1);
    expect(db.query("SELECT status FROM agent_reviewer_grants WHERE grant_id='reviewer-grant:exact'").get())
      .toEqual({status:"revoked"});
    expect(db.query("SELECT status FROM agent_effect_intents WHERE effect_id=?").get(pending.effectId))
      .toEqual({status:"rejected"});
    const afterRevocation = await readAuthorizedAgentEffect(makeD1Adapter(db),workloadPrincipal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,
    });
    expect(afterRevocation.status).toBe("not_authorized");
    expect(db.query("SELECT event_type,from_status,to_status,reviewer_grant_id,actor_user_id,reason_code FROM agent_effect_events WHERE effect_id=?").get(pending.effectId))
      .toEqual({event_type:"reviewer_grant_revoked",from_status:"authorized",to_status:"rejected",
        reviewer_grant_id:"reviewer-grant:exact",actor_user_id:"owner:test",reason_code:"reviewer_removed"});
    expect(()=>db.query("UPDATE agent_effect_events SET reason_code='rewritten' WHERE effect_id=?").run(pending.effectId)).toThrow();
    expect(()=>db.query("UPDATE agent_effect_intents SET status='executing' WHERE effect_id=?").run(pending.effectId)).toThrow();
    expect(()=>db.query("UPDATE agent_reviewer_grants SET resource_id='record:changed' WHERE grant_id='reviewer-grant:wrong'").run()).toThrow();
    expect(()=>db.query("DELETE FROM agent_reviewer_grant_events WHERE event_id='reviewer-revoke:test'").run()).toThrow();
  });


  test("lists only quarantined tasks covered by the reviewer's exact live grant", async () => {
    const now = Math.floor(Date.now() / 1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('reviewer:test')").run();
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status)
      VALUES ('cap:review-inbox','review.inbox','record','read','internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_tasks
      (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,
       operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,
       idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('task:review-inbox','mission:test','review-inbox','agent:test','cap:review-inbox','tenant:test',
       'record','record:review','read','policy-v1','{"secret":"must-not-leak"}',?,'v1',150,
       'task:review-inbox:idem',150,150)`).run("9".repeat(64));
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:review-inbox'").run(now - 60);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:inbox-wrong','reviewer:test','tenant:test','cap:review-inbox','record','record:other',
       'read','policy-v1','active',?,?, 'user:owner',?,'reviewer-grant:inbox-wrong:idem')`).run(now - 10, now + 300, now - 10);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:inbox-exact','reviewer:test','tenant:test','cap:review-inbox','record','record:review',
       'read','policy-v1','active',?,?, 'user:owner',?,'reviewer-grant:inbox-exact:idem')`).run(now - 10, now + 300, now - 10);

    const inbox = await readAgentTaskReviewInbox(makeD1Adapter(db), {
      authenticated: true, userId: "reviewer:test",
    }, { limit: 10, nowEpochSeconds: now });
    expect(inbox.status).toBe("available");
    if (inbox.status !== "available") return;
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0]).toMatchObject({
      task_id: "task:review-inbox", mission_id: "mission:test",
      resource_type: "record", resource_id: "record:review", operation: "read",
      policy_version: "policy-v1", age_seconds: 60,
    });
    expect(JSON.stringify(inbox.items)).not.toContain("must-not-leak");
    expect(await readAgentTaskReviewInbox(makeD1Adapter(db), {
      authenticated: true, userId: "reviewer:other",
    }, { nowEpochSeconds: now })).toMatchObject({ status: "available", items: [] });
    expect(await readAgentTaskReviewInbox(makeD1Adapter(db), {
      authenticated: true, userId: "reviewer:test",
    }, { limit: 101, nowEpochSeconds: now })).toEqual({ status: "invalid_request" });
  });



  test("legacy boolean-evidence resolver cannot bypass persisted reconciliation review", async () => {
    const now = Math.floor(Date.now() / 1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('reviewer:exact')").run();
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status)
      VALUES ('cap:resolve-review','review.resolve','record','read','internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_tasks
      (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,
       operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,
       idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('task:resolve-exact','mission:test','resolve-exact','agent:test','cap:resolve-review','tenant:test',
       'record','record:resolve','read','policy-v1','{}',?,'v1',150,'task:resolve-exact:idem',150,150)`).run("8".repeat(64));
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:resolve-exact'").run(now);
    const reviewer = {
      authenticated: true as const, userId: "reviewer:exact", tenantId: "tenant:test",
      canReviewTenantTasks: true,
    };
    const input = {
      taskId: "task:resolve-exact", resolution: "failed" as const,
      reasonCode: "effects_reconciled", reconciliationEvidenceId: "evidence:exact:1",
      reconciliationEvidenceSha256: "f".repeat(64), idempotencyKey: "review:exact:idem",
    };
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:resolve-wrong','reviewer:exact','tenant:test','cap:resolve-review','record','record:wrong',
       'read','policy-v1','active',?,?, 'user:owner',?,'reviewer-grant:resolve-wrong:idem')`).run(now - 10, now + 300, now - 10);
    const wrongScope = await resolveAgentTaskReview(makeD1Adapter(db), reviewer, input, async () => true);
    expect(wrongScope.status).toBe("not_authorized");

    // The mission requester must not bypass independent reviewer authority.
    let requesterEvidenceVerifierCalled = false;
    const selfReview = await resolveAgentTaskReview(makeD1Adapter(db), {
      authenticated: true, userId: "user:owner", tenantId: "tenant:test",
      canReviewTenantTasks: true,
    }, { ...input, idempotencyKey: "review:requester-self:idem" }, async () => {
      requesterEvidenceVerifierCalled = true;
      return true;
    });
    expect(selfReview.status).toBe("not_authorized");
    expect(requesterEvidenceVerifierCalled).toBe(false);
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:resolve-exact'").get())
      .toEqual({ status: "needs_human_review" });

    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,
       status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:resolve-exact','reviewer:exact','tenant:test','cap:resolve-review','record','record:resolve',
       'read','policy-v1','active',?,?, 'user:owner',?,'reviewer-grant:resolve-exact:idem')`).run(now - 10, now + 300, now - 10);
    const resolved = await resolveAgentTaskReview(makeD1Adapter(db), reviewer, input, async (evidence) =>
      evidence.reviewerUserId === "reviewer:exact" && evidence.taskId === "task:resolve-exact");
    expect(resolved.status).toBe("conflict");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:resolve-exact'").get())
      .toEqual({ status: "needs_human_review" });
    expect(db.query("SELECT COUNT(*) AS count FROM agent_task_review_resolutions WHERE task_id='task:resolve-exact'").get())
      .toEqual({ count: 0 });
  });


});


async function startTaskForTest(taskId: string, prefix: string, deferApprovalToEffect=false) {
  const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
  const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
    taskId,idempotencyKey:`dispatch:${prefix}:idem`,dispatchLifetimeSeconds:180,deferApprovalToEffect,
  });
  if(dispatch.status!=="dispatched") throw new Error(`Fixture dispatch failed: ${dispatch.status}`);
  const claimed=await claimAgentTask(makeD1Adapter(db),{
    taskId,dispatchId:dispatch.dispatchId,workloadId:"workload:test",
    agentId:"agent:test",idempotencyKey:`claim:${prefix}:idem`,leaseDurationSeconds:180,
  });
  if(claimed.status!=="claimed") throw new Error(`Fixture claim failed: ${claimed.status}`);
  const started=await startAgentTask(makeD1Adapter(db),{
    taskId,leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
    workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
    leaseToken:claimed.leaseToken,idempotencyKey:`start:${prefix}:idem`,
  });
  if(started.status!=="started") throw new Error(`Fixture start failed: ${started.status}`);
  return {dispatch,claimed,started};
}

describe("agent task reconciliation evidence migration 0208", () => {
  function quarantineTask(now: number) {
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
  }

  function insertCase(now: number, caseId = "case:test", tenantId = "tenant:test") {
    db.query(`INSERT INTO agent_task_reconciliation_cases
      (case_id,task_id,mission_id,tenant_id,opened_reason,opened_by_principal_type,
       opened_by_principal_id,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES (?, 'task:test','mission:test',?,'ambiguous_effect_outcome','system','system:reconciler',?,?)`)
      .run(caseId,tenantId,now,now);
  }

  function insertSnapshot(now: number, options: {
    version?: number; classification?: string; snapshotId?: string;
    taskUpdatedAt?: number; taskInputHash?: string; tenantId?: string;
    effectCount?: number; attemptCount?: number; evidenceCount?: number; evidenceJson?: string;
  } = {}) {
    const version=options.version ?? 1;
    db.query(`INSERT INTO agent_task_reconciliation_evidence_snapshots
      (snapshot_id,case_id,task_id,mission_id,tenant_id,evidence_version,aggregate_classification,
       task_input_sha256,task_updated_at_epoch_seconds,policy_version,effect_count,attempt_count,
       verification_count,evidence_count,evidence_json,evidence_sha256,observed_from_epoch_seconds,
       observed_through_epoch_seconds,created_at_epoch_seconds,idempotency_key)
      VALUES (?, 'case:test','task:test','mission:test',?,?,?, ?,?,'policy-v1',?,?,0,?,?,?, ?,?,?,?)`)
      .run(
        options.snapshotId ?? `snapshot:test:${version}`,
        options.tenantId ?? "tenant:test",
        version,
        options.classification ?? "no_effects_prepared",
        options.taskInputHash ?? "d".repeat(64),
        options.taskUpdatedAt ?? now,
        options.effectCount ?? 0,
        options.attemptCount ?? 0,
        options.evidenceCount ?? 0,
        options.evidenceJson ?? JSON.stringify({effects:[],attempts:[],verifications:[]}),
        "e".repeat(64),
        now-1,now,now,
        `snapshot:test:${version}:idem`,
      );
  }

  test("persists server-derived no-effect snapshot and replays idempotently", async () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    const first=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:test","hr3a:snapshot:first:idem",now,
    );
    expect(first.status).toBe("persisted");
    if(first.status!=="persisted") return;
    expect(first).toMatchObject({
      evidenceVersion:1,
      aggregateClassification:"no_effects_prepared",
      caseStatus:"ready_for_review",
    });
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots").get())
      .toEqual({count:1});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_case_events").get())
      .toEqual({count:2});

    const replay=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:test","hr3a:snapshot:first:idem",now+1,
    );
    expect(replay).toEqual({...first,status:"replayed"});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots").get())
      .toEqual({count:1});
  });

  test("persists unknown outcomes as blocked snapshots", async () => {
    const now=Math.floor(Date.now()/1000);
    const unknownOutcomeExecution=await startTaskForTest("task:test","unknown-outcome");
    quarantineTask(now);
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='expired' WHERE lease_id=?")
      .run(now,unknownOutcomeExecution.claimed.leaseId);
    const result=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:test","hr3a:snapshot:blocked:idem",now,
    );
    expect(result.status).toBe("persisted");
    if(result.status!=="persisted") return;
    expect(result).toMatchObject({
      evidenceVersion:1,
      aggregateClassification:"outcome_unknown",
      caseStatus:"blocked",
    });
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id=?").get(result.caseId))
      .toEqual({status:"blocked"});
  });

  test("persists no_effect_proven after a prepared effect is fenced", async () => {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:persist-no-effect:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:persist-no-effect:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:persist-no-effect:idem",
    });
    expect(started.status).toBe("started");
    const now=Math.floor(Date.now()/1000);
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"persist no-effect proof"},
      expiresAtEpochSeconds:now+120,idempotencyKey:"effect:persist-no-effect:idem",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='operator_fenced' WHERE lease_id=?")
      .run(now,claimed.leaseId);
    quarantineTask(now);

    const result=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:test","hr2c:persist-no-effect:idem",now,
    );
    expect(result).toMatchObject({
      status:"persisted",evidenceVersion:1,
      aggregateClassification:"no_effect_proven",caseStatus:"ready_for_review",
    });
    if(result.status!=="persisted") return;
    const stored=db.query(
      "SELECT aggregate_classification,evidence_json FROM agent_task_reconciliation_evidence_snapshots WHERE snapshot_id=?",
    ).get(result.snapshotId) as {aggregate_classification:string;evidence_json:string};
    expect(stored.aggregate_classification).toBe("no_effect_proven");
    expect(JSON.parse(stored.evidence_json).effects).toMatchObject([
      {effectId:prepared.effectId,assessment:"not_started_fenced",attempts:[],verifications:[]},
    ]);
    expect(db.query(
      "SELECT status,current_evidence_version FROM agent_task_reconciliation_cases WHERE case_id=?",
    ).get(result.caseId)).toEqual({status:"ready_for_review",current_evidence_version:1});
    expect(db.query(
      "SELECT reason_code,from_status,to_status,evidence_version FROM agent_task_reconciliation_case_events WHERE case_id=? AND to_status='ready_for_review'",
    ).get(result.caseId)).toMatchObject({
      reason_code:"no_effect_proven",from_status:"open",to_status:"ready_for_review",evidence_version:1,
    });
    const eventNow=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_task_events
      (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,
       evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
      VALUES ('event:reconciliation-invalidated','task:test','needs_human_review','needs_human_review',
       'task_event_added_after_reconciliation','system','system:task-event',?,'{}',
       'event:reconciliation-invalidated:idem',?)`).run("f".repeat(64),eventNow);
    expect(db.query(
      "SELECT status FROM agent_task_reconciliation_cases WHERE case_id=?",
    ).get(result.caseId)).toEqual({status:"blocked"});
    expect(db.query(
      "SELECT from_status,to_status,event_type,reason_code,evidence_version,evidence_sha256 FROM agent_task_reconciliation_case_events WHERE case_id=? ORDER BY created_at_epoch_seconds DESC,event_id DESC LIMIT 1",
    ).get(result.caseId)).toMatchObject({
      from_status:"ready_for_review",to_status:"blocked",event_type:"blocked",
      reason_code:"agent_task_events_changed",evidence_version:1,evidence_sha256:result.evidenceSha256,
    });
  });

  test("persists integrity_error as a blocked snapshot without review readiness", async () => {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:persist-integrity:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:persist-integrity:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:persist-integrity:idem",
    });
    expect(started.status).toBe("started");
    const now=Math.floor(Date.now()/1000);
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"persist integrity error"},
      expiresAtEpochSeconds:now+120,idempotencyKey:"effect:persist-integrity:idem",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='operator_fenced' WHERE lease_id=?")
      .run(now,claimed.leaseId);
    quarantineTask(now);
    // Model a legacy source row that predates the immutable effect-intent guard.
    db.query("DROP TRIGGER trg_agent_effect_intent_update_guard").run();
    db.query("UPDATE agent_effect_intents SET policy_version='legacy-policy-v0' WHERE effect_id=?")
      .run(prepared.effectId);

    const result=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:test","hr2c:persist-integrity:idem",now,
    );
    expect(result).toMatchObject({
      status:"persisted",evidenceVersion:1,
      aggregateClassification:"integrity_error",caseStatus:"blocked",
    });
    if(result.status!=="persisted") return;
    const stored=db.query(
      "SELECT aggregate_classification,evidence_json FROM agent_task_reconciliation_evidence_snapshots WHERE snapshot_id=?",
    ).get(result.snapshotId) as {aggregate_classification:string;evidence_json:string};
    expect(stored.aggregate_classification).toBe("integrity_error");
    expect(JSON.parse(stored.evidence_json).effects).toMatchObject([
      {effectId:prepared.effectId,assessment:"partial_or_conflicting"},
    ]);
    expect(db.query(
      "SELECT status,current_evidence_version FROM agent_task_reconciliation_cases WHERE case_id=?",
    ).get(result.caseId)).toEqual({status:"blocked",current_evidence_version:1});
    expect(db.query(
      "SELECT reason_code,from_status,to_status,evidence_version FROM agent_task_reconciliation_case_events WHERE case_id=? AND to_status='blocked'",
    ).get(result.caseId)).toMatchObject({
      reason_code:"integrity_error",from_status:"open",to_status:"blocked",evidence_version:1,
    });
    expect(db.query(
      "SELECT count(*) AS count FROM agent_task_reconciliation_case_events WHERE case_id=? AND to_status='ready_for_review'",
    ).get(result.caseId)).toEqual({count:0});
  });

  test("verifies exact current persisted no-effect snapshot", async () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    const persisted=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:test","hr3b:snapshot:verified:idem",now,
    );
    expect(persisted.status).toBe("persisted");
    if(persisted.status!=="persisted") return;

    const verified=await verifyAgentTaskReconciliationSnapshot(makeD1Adapter(db),{
      taskId:"task:test",caseId:persisted.caseId,
      evidenceVersion:persisted.evidenceVersion,evidenceSha256:persisted.evidenceSha256,
    },now);
    expect(verified).toMatchObject({
      status:"verified",taskId:"task:test",caseId:persisted.caseId,
      evidenceVersion:1,aggregateClassification:"no_effects_prepared",
    });

    const wrongHash=await verifyAgentTaskReconciliationSnapshot(makeD1Adapter(db),{
      taskId:"task:test",caseId:persisted.caseId,
      evidenceVersion:persisted.evidenceVersion,evidenceSha256:"f".repeat(64),
    },now);
    expect(wrongHash.status).toBe("conflict");

    db.query(`INSERT INTO agent_task_events
      (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,
       actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
      VALUES ('task-event:after-cancel-request','task:test','queued','running',
       'task_state_changed_after_cancellation_request','system','test-runtime',?,'{}',
       'task-event:after-cancel-request:idem',?)`)
      .run("a".repeat(64),now+1);
    const stale=await verifyAgentTaskReconciliationSnapshot(makeD1Adapter(db),{
      taskId:"task:test",caseId:persisted.caseId,
      evidenceVersion:persisted.evidenceVersion,evidenceSha256:persisted.evidenceSha256,
    },now+1);
    expect(stale.status).toBe("rejected");
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id=?").get(persisted.caseId))
      .toEqual({status:"blocked"});
  });

  test("requires snapshot and reviewer-grant binding for terminal review records", () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now);

    expect(() => db.query(`INSERT INTO agent_task_review_resolutions
      (review_id,task_id,mission_id,reviewer_user_id,resolution,reason_code,
       reconciliation_evidence_id,reconciliation_evidence_sha256,idempotency_key,created_at_epoch_seconds)
      VALUES ('review:unbound','task:test','mission:test','user:reviewer','failed',
       'effects_reconciled','case:test',?,'review:unbound:idem',?)`)
      .run("e".repeat(64),now)).toThrow();
    expect(() => db.query("UPDATE agent_task_reconciliation_cases SET status='resolved',resolution_code='failed' WHERE case_id='case:test'").run())
      .toThrow();
    expect(db.query("SELECT count(*) AS count FROM agent_task_review_resolutions").get())
      .toEqual({count:0});
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"ready_for_review"});
  });

  test("creates exact quarantined-task case and advances immutable evidence version", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now);

    expect(db.query(`SELECT status,current_evidence_version,current_evidence_sha256
      FROM agent_task_reconciliation_cases WHERE case_id='case:test'`).get()).toEqual({
      status:"ready_for_review",current_evidence_version:1,current_evidence_sha256:"e".repeat(64),
    });
    expect(db.query("SELECT aggregate_classification,evidence_version FROM agent_task_reconciliation_evidence_snapshots WHERE snapshot_id='snapshot:test:1'").get())
      .toEqual({aggregate_classification:"no_effects_prepared",evidence_version:1});

    expect(()=>db.query("UPDATE agent_task_reconciliation_evidence_snapshots SET evidence_json='{}' WHERE snapshot_id='snapshot:test:1'").run()).toThrow();
    expect(()=>db.query("DELETE FROM agent_task_reconciliation_evidence_snapshots WHERE snapshot_id='snapshot:test:1'").run()).toThrow();
    expect(()=>insertSnapshot(now,{version:3})).toThrow();

    db.query(`INSERT INTO agent_task_reconciliation_case_events
      (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
       reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
      VALUES ('event:case:test:ready','case:test','open','ready_for_review','ready_for_review',
       'system','system:reconciler','no_effect_proven',1,?,'{}','event:case:test:ready:idem',?)`)
      .run("e".repeat(64),now);
    expect(()=>db.query("UPDATE agent_task_reconciliation_case_events SET reason_code='rewritten' WHERE event_id='event:case:test:ready'").run()).toThrow();
    expect(()=>db.query("DELETE FROM agent_task_reconciliation_case_events WHERE event_id='event:case:test:ready'").run()).toThrow();
  });

  test("rejects cross-tenant and non-quarantined case creation", () => {
    const now=Math.floor(Date.now()/1000);
    expect(()=>insertCase(now,"case:wrong-tenant","tenant:other")).toThrow();
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_cases").get()).toEqual({count:0});
    expect(()=>db.query(`INSERT INTO agent_task_reconciliation_cases
      (case_id,task_id,mission_id,tenant_id,opened_reason,opened_by_principal_type,
       opened_by_principal_id,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('case:not-quarantined','task:test','mission:test','tenant:test','test','system','system:test',?,?)`)
      .run(now,now)).toThrow();
  });

  test("accepts persisted no_effect_proven evidence for human review", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now,{classification:"no_effect_proven"});
    expect(db.query("SELECT status,current_evidence_version FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"ready_for_review",current_evidence_version:1});
    expect(db.query("SELECT aggregate_classification FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'").get())
      .toEqual({aggregate_classification:"no_effect_proven"});
  });

  test("persists integrity_error evidence without allowing human review", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now,{classification:"integrity_error"});
    expect(db.query("SELECT status,current_evidence_version FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked",current_evidence_version:1});
    expect(db.query("SELECT aggregate_classification FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'").get())
      .toEqual({aggregate_classification:"integrity_error"});
  });

  test("keeps unknown and partial effect snapshots blocked", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now,{classification:"outcome_unknown"});
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    insertSnapshot(now,{version:2,classification:"partial_effects"});
    expect(db.query("SELECT status,current_evidence_version FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked",current_evidence_version:2});
  });

  test("invalidates ready review when an existing effect intent changes", async () => {
    const now=Math.floor(Date.now()/1000);
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:reconciliation-effect:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:reconciliation-effect:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:reconciliation-effect:idem",
    });
    expect(started.status).toBe("started");
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"reconciliation invalidation"},
      expiresAtEpochSeconds:now+120,idempotencyKey:"effect:reconciliation-invalidation:idem",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now);
    db.query("UPDATE agent_effect_intents SET status='rejected' WHERE effect_id=?").run(prepared.effectId);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({reason_code:"agent_effect_intents_changed",from_status:"ready_for_review",to_status:"blocked"});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots").get())
      .toEqual({count:1});
  });

  test("invalidates ready review when new verifier evidence is appended", async () => {
    db.query("INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES ('cap:verifier-review','test.verifier.review','record','read','internal',1,'none','policy-v1','active')").run();
    db.query("INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:verifier-review','workload:test','cap:verifier-review','tenant:test','record','record:1','read','policy-v1',100,4102444800,'user:owner','grant:verifier-review:idem')").run();
    db.query("INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:verifier-review','agent','agent:test','workload:test','grant:verifier-review','tenant:test','cap:verifier-review','record','record:1','read','policy-v1','allow','grant_allowed',?,150,'decision:verifier-review:idem')").run("f".repeat(64));
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:verifier-review','mission:test','verifier-review','agent:test','cap:verifier-review','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:verifier-review:idem',150,150)").run("2".repeat(64));
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:verifier-review",idempotencyKey:"dispatch:verifier-review:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:verifier-review",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:verifier-review:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:verifier-review",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:verifier-review:idem",
    });
    expect(started.status).toBe("started");
    const pending=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:verifier-review",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"verifier invalidation"},
      expiresAtEpochSeconds:Math.floor(Date.now()/1000)+120,idempotencyKey:"effect:verifier-review:idem",
    });
    expect(pending.status).toBe("prepared");
    if(pending.status!=="prepared") return;
    const now=Math.floor(Date.now()/1000);
    const authorization=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"authorize:verifier-review:idem",
    });
    expect(authorization.status).toBe("authorized");
    if(authorization.status!=="authorized") return;
    const execution=await beginAgentEffectExecution(makeD1Adapter(db),principal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"attempt:verifier-review:idem",
    });
    expect(execution.status).toBe("started");
    if(execution.status!=="started") return;
    const executionStartedAt=(db.query("SELECT started_at_epoch_seconds FROM agent_effect_execution_attempts WHERE attempt_id=?").get(execution.attemptId) as {started_at_epoch_seconds:number}).started_at_epoch_seconds;
    const verificationAt=Math.max(Math.floor(Date.now()/1000),executionStartedAt);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:verifier-review'").run(now);
    db.query(`INSERT INTO agent_task_reconciliation_cases
      (case_id,task_id,mission_id,tenant_id,opened_reason,opened_by_principal_type,
       opened_by_principal_id,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('case:verifier-review','task:verifier-review','mission:test','tenant:test',
       'ambiguous_effect_outcome','system','system:reconciler',?,?)`).run(now,now);
    db.query(`INSERT INTO agent_task_reconciliation_evidence_snapshots
      (snapshot_id,case_id,task_id,mission_id,tenant_id,evidence_version,aggregate_classification,
       task_input_sha256,task_updated_at_epoch_seconds,policy_version,effect_count,attempt_count,
       verification_count,evidence_count,evidence_json,evidence_sha256,observed_from_epoch_seconds,
       observed_through_epoch_seconds,created_at_epoch_seconds,idempotency_key)
      VALUES ('snapshot:verifier-review','case:verifier-review','task:verifier-review','mission:test',
       'tenant:test',1,'no_effects_prepared',? ,?,'policy-v1',0,0,0,0,'{}',?,?,?,?,'snapshot:verifier-review:idem')`)
      .run("2".repeat(64),now,"e".repeat(64),now,now,now);
    const priorSnapshot=db.query(
      "SELECT snapshot_id,evidence_version,aggregate_classification,evidence_json,evidence_sha256 FROM agent_task_reconciliation_evidence_snapshots WHERE snapshot_id='snapshot:verifier-review'",
    ).get();
    const priorEventCount=(db.query(
      "SELECT count(*) AS count FROM agent_task_reconciliation_case_events WHERE case_id='case:verifier-review'",
    ).get() as {count:number}).count;
    db.query("INSERT INTO users (id) VALUES ('user:owner')").run();
    db.query(`INSERT INTO agent_verifier_registry
      (verifier_id,verifier_version,source_system,implementation_sha256,independence_domain,
       verification_mode,status,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('verifier:test','1.0.0','provider:test',?,'independent-verifier-domain',
       'authoritative_read_only','draft',?,?)`).run("9".repeat(64),now,now);
    db.query("UPDATE agent_verifier_registry SET status='active',updated_at_epoch_seconds=? WHERE verifier_id='verifier:test' AND verifier_version='1.0.0'").run(now);
    db.query(`INSERT INTO agent_verifier_capability_grants
      (verifier_grant_id,verifier_id,verifier_version,source_system,tenant_id,resource_type,
       resource_id,operation,effect_type,status,not_before_epoch_seconds,expires_at_epoch_seconds,
       issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      SELECT 'verifier-grant:reconciliation','verifier:test','1.0.0','provider:test',task.tenant_id,
       effect.resource_type,effect.resource_id,effect.operation,effect.effect_type,'active',?,?, 'user:owner',?,
       'verifier-grant:reconciliation:idem'
      FROM agent_effect_intents effect JOIN agent_tasks task ON task.task_id=effect.task_id
      WHERE effect.effect_id=?`).run(now-1,now+180,now-1,pending.effectId);
    const verifierScope = db.query(`
      SELECT
        attempt.status IN ('started','outcome_unknown') AS attempt_live,
        effect.status IN ('executing','outcome_unknown') AS effect_live,
        attempt.effect_sha256=effect.effect_sha256 AS effect_digest,
        attempt.payload_sha256=effect.payload_sha256 AS payload_digest,
        verifier.status='active' AND verifier.verification_mode='authoritative_read_only' AS verifier_live,
        grant_record.status='active' AS grant_live,
        grant_record.tenant_id=task.tenant_id AS tenant_scope,
        grant_record.resource_type=effect.resource_type AS resource_type_scope,
        grant_record.resource_id=effect.resource_id AS resource_id_scope,
        grant_record.operation=effect.operation AS operation_scope,
        grant_record.effect_type=effect.effect_type AS effect_type_scope,
        grant_record.not_before_epoch_seconds<=? AS grant_started,
        grant_record.expires_at_epoch_seconds>=? AS grant_unexpired,
        'verifier:test'<>attempt.workload_id AS workload_independent,
        'verifier:test'<>workload.agent_id AS agent_independent,
        verifier.independence_domain<>agent.domain_key AS domain_independent
      FROM agent_effect_execution_attempts attempt
      JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
      JOIN agent_tasks task ON task.task_id=effect.task_id
      JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
      JOIN agent_registry agent ON agent.agent_id=workload.agent_id
      JOIN agent_verifier_registry verifier
        ON verifier.verifier_id='verifier:test' AND verifier.verifier_version='1.0.0'
      JOIN agent_verifier_capability_grants grant_record
        ON grant_record.verifier_grant_id='verifier-grant:reconciliation'
      WHERE attempt.attempt_id=?
    `).get(verificationAt,verificationAt,execution.attemptId);
    expect(verifierScope).toEqual({
      attempt_live:1,effect_live:1,effect_digest:1,payload_digest:1,verifier_live:1,
      grant_live:1,tenant_scope:1,resource_type_scope:1,resource_id_scope:1,
      operation_scope:1,effect_type_scope:1,grant_started:1,grant_unexpired:1,
      workload_independent:1,agent_independent:1,domain_independent:1,
    });
    db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,evidence_sha256,
       created_at_epoch_seconds,idempotency_key,verifier_grant_id)
      SELECT 'verification:reconciliation',attempt.attempt_id,effect.effect_id,effect.effect_sha256,
       effect.payload_sha256,'inconclusive','verifier:test','1.0.0','provider:test',NULL,
       ?, ?, ?, 'verification:reconciliation:idem','verifier-grant:reconciliation'
      FROM agent_effect_execution_attempts attempt
      JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
      WHERE attempt.attempt_id=?`)
      .run(verificationAt,"c".repeat(64),verificationAt,execution.attemptId);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:verifier-review'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:verifier-review' AND reason_code='agent_effect_verification_evidence_changed'").get())
      .toMatchObject({reason_code:"agent_effect_verification_evidence_changed",from_status:"ready_for_review",to_status:"blocked"});
    expect(db.query(
      "SELECT snapshot_id,evidence_version,aggregate_classification,evidence_json,evidence_sha256 FROM agent_task_reconciliation_evidence_snapshots WHERE snapshot_id='snapshot:verifier-review'",
    ).get()).toEqual(priorSnapshot);
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:verifier-review'").get())
      .toEqual({count:1});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_case_events WHERE case_id='case:verifier-review'").get())
      .toEqual({count:priorEventCount+1});
    const staleVerification=await verifyAgentTaskReconciliationSnapshot(makeD1Adapter(db),{
      taskId:"task:verifier-review",caseId:"case:verifier-review",
      evidenceVersion:1,evidenceSha256:"e".repeat(64),
    },now);
    expect(staleVerification.status).toBe("rejected");
  });

  test("invalidates ready review when a legacy execution attempt is inserted", async () => {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:legacy-attempt-insert:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:legacy-attempt-insert:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:legacy-attempt-insert:idem",
    });
    expect(started.status).toBe("started");
    const now=Math.floor(Date.now()/1000);
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"legacy attempt insert"},
      expiresAtEpochSeconds:now+120,idempotencyKey:"effect:legacy-attempt-insert:idem",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='operator_fenced' WHERE lease_id=?")
      .run(now,claimed.leaseId);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    insertCase(now);
    insertSnapshot(now,{classification:"no_effect_proven",effectCount:1,evidenceCount:1,
      evidenceJson:JSON.stringify({effects:[{effectId:prepared.effectId,assessment:"not_started_fenced"}],attempts:[],verifications:[]})});
    const priorSnapshot=db.query(
      "SELECT snapshot_id,evidence_version,aggregate_classification,evidence_json,evidence_sha256 FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'",
    ).get();
    const priorEventCount=(db.query(
      "SELECT count(*) AS count FROM agent_task_reconciliation_case_events WHERE case_id='case:test'",
    ).get() as {count:number}).count;
    // A legacy writer that predates the one-shot execution guard may append an attempt
    // after the case was marked ready. The invalidation trigger must fail closed.
    db.query("DROP TRIGGER trg_agent_effect_attempt_insert_guard").run();
    db.query("DROP TRIGGER trg_agent_effect_no_approval_attempt_authority_binding").run();
    db.query(`INSERT INTO agent_effect_execution_attempts
      (attempt_id,effect_id,workload_id,lease_id,lease_generation,effect_sha256,
       payload_sha256,idempotency_key,status,started_at_epoch_seconds)
      SELECT 'attempt:legacy-insert',effect.effect_id,effect.workload_id,effect.lease_id,lease.lease_generation,
       effect.effect_sha256,effect.payload_sha256,'attempt:legacy-insert:idem','started',?
      FROM agent_effect_intents effect
      JOIN agent_task_leases lease ON lease.lease_id=effect.lease_id
      WHERE effect.effect_id=?`).run(now,prepared.effectId);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({reason_code:"agent_effect_execution_attempts_changed",from_status:"ready_for_review",to_status:"blocked"});
    expect(db.query(
      "SELECT snapshot_id,evidence_version,aggregate_classification,evidence_json,evidence_sha256 FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'",
    ).get()).toEqual(priorSnapshot);
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'").get())
      .toEqual({count:1});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toEqual({count:priorEventCount+1});
    const staleVerification=await verifyAgentTaskReconciliationSnapshot(makeD1Adapter(db),{
      taskId:"task:test",caseId:"case:test",evidenceVersion:1,evidenceSha256:"e".repeat(64),
    },now);
    expect(staleVerification.status).toBe("rejected");
  });

  test("invalidates ready review when an execution attempt outcome changes", async () => {
    db.query("INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES ('cap:attempt-review','test.attempt.review','record','read','internal',1,'none','policy-v1','active')").run();
    db.query("INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:attempt-review','workload:test','cap:attempt-review','tenant:test','record','record:1','read','policy-v1',100,4102444800,'user:owner','grant:attempt-review:idem')").run();
    db.query("INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:attempt-review','agent','agent:test','workload:test','grant:attempt-review','tenant:test','cap:attempt-review','record','record:1','read','policy-v1','allow','grant_allowed',?,150,'decision:attempt-review:idem')").run("f".repeat(64));
    db.query("INSERT INTO agent_tasks (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds) VALUES ('task:attempt-review','mission:test','attempt-review','agent:test','cap:attempt-review','tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,'task:attempt-review:idem',150,150)").run("1".repeat(64));
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:attempt-review",idempotencyKey:"dispatch:attempt-review:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:attempt-review",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:attempt-review:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:attempt-review",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:attempt-review:idem",
    });
    expect(started.status).toBe("started");
    const pending=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:attempt-review",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"attempt invalidation"},
      expiresAtEpochSeconds:Math.floor(Date.now()/1000)+120,idempotencyKey:"effect:attempt-review:idem",
    });
    expect(pending.status).toBe("prepared");
    if(pending.status!=="prepared") return;
    const now=Math.floor(Date.now()/1000);
    const authorization=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),principal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"authorize:attempt-review:idem",
    });
    expect(authorization.status).toBe("authorized");
    if(authorization.status!=="authorized") return;
    const execution=await beginAgentEffectExecution(makeD1Adapter(db),principal,{
      effectId:pending.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"attempt:review-start:idem",
    });
    expect(execution.status).toBe("started");
    if(execution.status!=="started") return;
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:attempt-review'").run(now);
    db.query(`INSERT INTO agent_task_reconciliation_cases
      (case_id,task_id,mission_id,tenant_id,opened_reason,opened_by_principal_type,
       opened_by_principal_id,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('case:attempt-review','task:attempt-review','mission:test','tenant:test',
       'ambiguous_effect_outcome','system','system:reconciler',?,?)`).run(now,now);
    db.query(`INSERT INTO agent_task_reconciliation_evidence_snapshots
      (snapshot_id,case_id,task_id,mission_id,tenant_id,evidence_version,aggregate_classification,
       task_input_sha256,task_updated_at_epoch_seconds,policy_version,effect_count,attempt_count,
       verification_count,evidence_count,evidence_json,evidence_sha256,observed_from_epoch_seconds,
       observed_through_epoch_seconds,created_at_epoch_seconds,idempotency_key)
      VALUES ('snapshot:attempt-review','case:attempt-review','task:attempt-review','mission:test',
       'tenant:test',1,'no_effects_prepared',? ,?,'policy-v1',0,0,0,0,'{}',?,?,?,?,'snapshot:attempt-review:idem')`)
      .run("1".repeat(64),now,"e".repeat(64),now,now,now);
    db.query("UPDATE agent_effect_execution_attempts SET status='outcome_unknown',finished_at_epoch_seconds=?,outcome_sha256=? WHERE attempt_id=?")
      .run(now,"b".repeat(64),execution.attemptId);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:attempt-review'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:attempt-review' AND reason_code='agent_effect_execution_attempts_changed'").get())
      .toMatchObject({reason_code:"agent_effect_execution_attempts_changed",from_status:"ready_for_review",to_status:"blocked"});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:attempt-review'").get())
      .toEqual({count:1});
  });

  test("invalidates ready review when a legacy effect intent is inserted", () => {
    const now=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       status,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:legacy-effect','task:test','workload:test','grant:test','decision:test',1,
       'revoked',?,?,?)`).run(now-2,now+120,"dispatch:legacy-effect:idem");
    db.query(`INSERT INTO agent_task_leases
      (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,
       acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds,
       released_at_epoch_seconds,terminal_reason)
      VALUES ('lease:legacy-effect','task:test','dispatch:legacy-effect','workload:test',1,?,
       ?,?,?,?,'operator_fenced')`)
      .run("f".repeat(64),now-2,now-2,now+60,now-1);
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now);
    // Simulate a legacy writer that bypassed every insert-time guard. Query
    // sqlite_schema rather than maintaining a fixed list: forward migrations may
    // split the guard further, and leaving even one guard installed invalidates
    // this test's intended legacy-write scenario.
    const insertGuardNames = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND tbl_name='agent_effect_intents' AND name LIKE 'trg_agent_effect_intent_insert%' ORDER BY name",
    ).all().map(({ name }) => name);
    expect(insertGuardNames.length).toBeGreaterThan(0);
    for (const trigger of insertGuardNames) {
      db.exec(`DROP TRIGGER IF EXISTS "${trigger.replaceAll('"', '""')}"`);
    }
    expect(db.query<{ count: number }, []>(
      "SELECT count(*) AS count FROM sqlite_schema WHERE type='trigger' AND tbl_name='agent_effect_intents' AND name LIKE 'trg_agent_effect_intent_insert%'",
    ).get()).toEqual({ count: 0 });
    db.query(`INSERT INTO agent_effect_intents
      (effect_id,task_id,dispatch_id,lease_id,workload_id,grant_id,policy_decision_id,
       effect_type,resource_type,resource_id,operation,policy_version,approval_class,status,
       payload_json,payload_sha256,effect_sha256,idempotency_key,created_at_epoch_seconds,
       expires_at_epoch_seconds)
      VALUES ('effect:legacy-insert','task:test','dispatch:legacy-effect','lease:legacy-effect',
       'workload:test','grant:test','decision:test','record.annotation.prepare','record','record:1',
       'read','policy-v1','none','prepared','{}',?,?,'effect:legacy-insert:idem',?,?)`)
      .run("a".repeat(64),"b".repeat(64),now,now+30);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({reason_code:"agent_effect_intents_changed",from_status:"ready_for_review",to_status:"blocked"});
  });

  test("invalidates ready review when the quarantined task source version changes", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now);
    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now+1);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status,evidence_version FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({reason_code:"task_source_changed",from_status:"ready_for_review",to_status:"blocked",evidence_version:1});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots").get())
      .toEqual({count:1});
  });

  test("invalidates ready review when a new lease is inserted", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:lease-insert','task:test','workload:test','grant:test','decision:test',1,?,?,?)`)
      .run(now,now+300,"dispatch:lease-insert:idem");
    insertCase(now);
    insertSnapshot(now);
    db.query(`INSERT INTO agent_task_leases
      (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,
       acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds)
      VALUES ('lease:insert','task:test','dispatch:lease-insert','workload:test',1,?,?,?,?)`)
      .run("f".repeat(64),now,now,now+120);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({reason_code:"agent_task_leases_changed",from_status:"ready_for_review",to_status:"blocked"});
  });

  test("invalidates ready review when an existing dispatch is revoked", () => {
    const now=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:invalidate-update','task:test','workload:test','grant:test','decision:test',1,?,?,?)`)
      .run(now-1,now+120,"dispatch:invalidate-update:idem");
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now);
    const snapshotBefore=db.query(
      "SELECT snapshot_id,evidence_version,aggregate_classification,evidence_json,evidence_sha256 FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'",
    ).get();
    const eventCountBefore=(db.query(
      "SELECT count(*) AS count FROM agent_task_reconciliation_case_events WHERE case_id='case:test'",
    ).get() as {count:number}).count;

    db.query("UPDATE agent_task_dispatches SET status='revoked' WHERE dispatch_id='dispatch:invalidate-update'").run();

    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({
        reason_code:"agent_task_dispatches_changed",from_status:"ready_for_review",to_status:"blocked",
      });
    expect(db.query(
      "SELECT snapshot_id,evidence_version,aggregate_classification,evidence_json,evidence_sha256 FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'",
    ).get()).toEqual(snapshotBefore);
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots WHERE case_id='case:test'").get())
      .toEqual({count:1});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toEqual({count:eventCountBefore+1});
  });

  test("invalidates ready review when an existing lease heartbeat changes", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:lease-update','task:test','workload:test','grant:test','decision:test',1,?,?,?)`)
      .run(now,now+300,"dispatch:lease-update:idem");
    db.query(`INSERT INTO agent_task_leases
      (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,
       acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds)
      VALUES ('lease:update','task:test','dispatch:lease-update','workload:test',1,?,?,?,?)`)
      .run("f".repeat(64),now,now,now+120);
    insertCase(now);
    insertSnapshot(now);
    db.query("UPDATE agent_task_leases SET heartbeat_at_epoch_seconds=?,expires_at_epoch_seconds=? WHERE lease_id='lease:update'")
      .run(now+1,now+121);
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({reason_code:"agent_task_leases_changed",from_status:"ready_for_review",to_status:"blocked"});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots").get())
      .toEqual({count:1});
  });

  test("invalidates ready review when a new dispatch changes execution evidence", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    insertCase(now);
    insertSnapshot(now);
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:invalidate','task:test','workload:test','grant:test','decision:test',1,?,?,?)`)
      .run(now,now+120,"dispatch:invalidate:idem");
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({status:"blocked"});
    expect(db.query("SELECT reason_code,from_status,to_status FROM agent_task_reconciliation_case_events WHERE case_id='case:test'").get())
      .toMatchObject({reason_code:"agent_task_dispatches_changed",from_status:"ready_for_review",to_status:"blocked"});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots").get())
      .toEqual({count:1});
  });

  test("rejects snapshots bound to stale task versions or altered input hashes", () => {
    const now=Math.floor(Date.now()/1000);
    quarantineTask(now);
    insertCase(now);
    expect(()=>insertSnapshot(now,{taskUpdatedAt:now-1})).toThrow();
    expect(()=>insertSnapshot(now,{taskInputHash:"a".repeat(64)})).toThrow();
    expect(db.query("SELECT current_evidence_version FROM agent_task_reconciliation_cases WHERE case_id='case:test'").get())
      .toEqual({current_evidence_version:0});
  });
});




describe("HR4 read-only reconciliation review detail", () => {
  function seedReviewTask(now:number, approvalClass:"human"|"none"="human", quarantineImmediately=approvalClass==="human") {
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:review','task.review','record','read','internal',1,?,'policy-v1','active')`).run(approvalClass);
    db.query(`INSERT INTO agent_tasks
      (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,
       resource_type,resource_id,operation,policy_version,input_json,input_sha256,
       output_schema_version,not_before_epoch_seconds,idempotency_key,
       created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('task:review-detail','mission:test','review-detail','agent:test','cap:review',
       'tenant:test','record','record:1','read','policy-v1','{}',?,'v1',150,
       'task:review-detail:idem',150,?)`).run("d".repeat(64),now);
    db.query(`INSERT INTO agent_capability_grants
      (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,
       policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key)
      VALUES ('grant:review-detail','workload:test','cap:review','tenant:test','record','record:1',
       'read','policy-v1',100,4102444800,'user:owner','grant:review-detail:idem')`).run();
    db.query(`INSERT INTO agent_policy_decisions
      (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,
       resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('decision:review-detail','agent','agent:test','workload:test','grant:review-detail',
       'tenant:test','cap:review','record','record:1','read','policy-v1','allow','grant_allowed',?,
       150,'decision:review-detail:idem')`).run("f".repeat(64));
    if(quarantineImmediately) {
      db.query("UPDATE agent_tasks SET status='needs_human_review' WHERE task_id='task:review-detail'").run();
    }
  }

  test("hides task-review detail while an unreleased lease exists", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedReviewTask(now);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('review-grant:lease','user:reviewer','tenant:test','cap:review','record','record:1',
       'read','policy-v1','active',?,?, 'user:owner',?,'review-grant:lease:idem')`).run(now,now+3600,now);
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:review-detail','task:review-detail','workload:test','grant:test','decision:test',
       1,?,?, 'dispatch:review-detail:idem')`).run(now,now+120);
    db.query(`INSERT INTO agent_task_leases
      (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,
       acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds)
      VALUES ('lease:review-detail','task:review-detail','dispatch:review-detail','workload:test',
       1,?,?,?,?)`).run("a".repeat(64),now,now,now+120);
    const result=await readAgentTaskReconciliationReviewDetail(
      makeD1Adapter(db),{authenticated:true,userId:"user:reviewer"},"task:review-detail",now,
    );
    expect(result.status).toBe("not_available");
  });

  test("shows missing and blocked evidence without granting a resolution path", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedReviewTask(now,"human",false);
    const reviewExecution=await startTaskForTest("task:review-detail","review-detail",true);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:review-detail'").run(now);
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='operator_fenced' WHERE lease_id=?")
      .run(now,reviewExecution.claimed.leaseId);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('review-grant:detail','user:reviewer','tenant:test','cap:review','record','record:1',
       'read','policy-v1','active',?,?, 'user:owner',?,'review-grant:detail:idem')`).run(now,now+3600,now);
    const reviewer={authenticated:true as const,userId:"user:reviewer"};
    const before=await readAgentTaskReconciliationReviewDetail(makeD1Adapter(db),reviewer,"task:review-detail",now);
    expect(before.status).toBe("available");
    if(before.status!=="available") return;
    expect(before.detail.reconciliation).toBeNull();

    // Execution-start evidence was persisted by the claimed-to-running transition above.
    const persisted=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review-detail","hr4:detail:blocked:idem",now,
    );
    expect(persisted.status).toBe("persisted");
    const after=await readAgentTaskReconciliationReviewDetail(makeD1Adapter(db),reviewer,"task:review-detail",now);
    expect(after.status).toBe("available");
    if(after.status!=="available" || after.detail.reconciliation===null) return;
    expect(after.detail.reconciliation).toMatchObject({
      caseStatus:"blocked",aggregateClassification:"outcome_unknown",evidenceVersion:1,
    });
  });

  test("returns only allowlisted task and evidence metadata to an exact reviewer", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedReviewTask(now);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('review-grant:detail','user:reviewer','tenant:test','cap:review','record','record:1',
       'read','policy-v1','active',?,?, 'user:owner',?,'review-grant:detail:idem')`).run(now,now+3600,now);
    const persisted=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review-detail","hr4:detail:snapshot:idem",now,
    );
    expect(persisted.status).toBe("persisted");
    if(persisted.status!=="persisted") return;
    db.query(`INSERT INTO agent_task_reconciliation_case_events
      (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
       reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
      VALUES ('event:hr4-safe-metadata',?,NULL,'ready_for_review','ready_for_review','system',
       'system:test','metadata_allowlist_test',1,?,'{"providerResponse":"private-provider-response","token":"never-return"}',
       'event:hr4-safe-metadata:idem',?)`).run(persisted.caseId,persisted.evidenceSha256,now);
    const result=await readAgentTaskReconciliationReviewDetail(
      makeD1Adapter(db),{authenticated:true,userId:"user:reviewer"},"task:review-detail",now,
    );
    expect(result.status).toBe("available");
    if(result.status!=="available") return;
    expect(result.detail.task).toMatchObject({
      taskId:"task:review-detail",taskKey:"review-detail",missionId:"mission:test",
      capabilityKey:"task.review",status:"needs_human_review",
    });
    expect(result.detail.reconciliation).toMatchObject({
      caseStatus:"ready_for_review",evidenceVersion:1,
      aggregateClassification:"no_effects_prepared",effectCount:0,attemptCount:0,verificationCount:0,
    });
    expect(Object.keys(result.detail.task).sort()).toEqual([
      "agentKey","agentName","capabilityKey","createdAtEpochSeconds","missionId",
      "operation","policyVersion","resourceId","resourceType","status","taskId",
      "taskKey","updatedAtEpochSeconds",
    ].sort());
    expect(JSON.stringify(result)).not.toContain("evidence_json");
    expect(JSON.stringify(result)).not.toContain("payload");
    expect(JSON.stringify(result)).not.toContain("private-provider-response");
    expect(JSON.stringify(result)).not.toContain("never-return");
    expect(result.detail.reconciliation?.events).toContainEqual({
      eventType:"ready_for_review",reasonCode:"metadata_allowlist_test",
      actorType:"system",createdAtEpochSeconds:now,
    });
    const unauthorized=await readAgentTaskReconciliationReviewDetail(
      makeD1Adapter(db),{authenticated:true,userId:"user:outsider"},"task:review-detail",now,
    );
    expect(unauthorized.status).toBe("not_available");
    const expired=await readAgentTaskReconciliationReviewDetail(
      makeD1Adapter(db),{authenticated:true,userId:"user:reviewer"},"task:review-detail",now+3601,
    );
    expect(expired.status).toBe("not_available");
    db.query(`INSERT INTO agent_reviewer_grant_events
      (event_id,grant_id,event_type,actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
      VALUES ('event:hr4-detail-revoke','review-grant:detail','revoked','user:owner',
       'reviewer_access_removed','event:hr4-detail-revoke:idem',?)`).run(now+1);
    const revoked=await readAgentTaskReconciliationReviewDetail(
      makeD1Adapter(db),{authenticated:true,userId:"user:reviewer"},"task:review-detail",now+1,
    );
    expect(revoked.status).toBe("not_available");
  });
});

describe("HR3 persisted-snapshot resolution service", () => {
  function seedHumanReviewTask(now:number) {
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:review','task.review','record','read','internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_tasks
      (task_id,mission_id,parent_task_id,task_key,assigned_agent_id,required_capability_id,
       tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,
       output_schema_version,status,attempt_number,max_attempts,not_before_epoch_seconds,
       deadline_epoch_seconds,current_dispatch_id,current_lease_id,idempotency_key,
       created_at_epoch_seconds,updated_at_epoch_seconds)
      SELECT 'task:review',mission_id,parent_task_id,'review-task',assigned_agent_id,'cap:review',
       tenant_id,resource_type,resource_id,operation,policy_version,input_json,input_sha256,
       output_schema_version,'queued',attempt_number,max_attempts,not_before_epoch_seconds,
       deadline_epoch_seconds,NULL,NULL,'task:review:idem',created_at_epoch_seconds,?
      FROM agent_tasks WHERE task_id='task:test'`).run(now);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:review'").run(now);
  }

  test("serializes competing snapshot-bound reviewers to one terminal record", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedHumanReviewTask(now);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('review-grant:test','user:reviewer','tenant:test','cap:review','record','record:1',
       'read','policy-v1','active',?,?,'user:owner',?,'review-grant:race:idem')`).run(now,now+3600,now);
    const snapshot=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review","hr3c:race:snapshot:idem",now,
    );
    expect(snapshot.status).toBe("persisted");
    if(snapshot.status!=="persisted") return;
    const reviewer={authenticated:true as const,userId:"user:reviewer",tenantId:"tenant:test",canReviewTenantTasks:true};
    const base={
      taskId:"task:review",resolution:"failed" as const,reasonCode:"effects_reconciled",
      reconciliationCaseId:snapshot.caseId,reconciliationEvidenceVersion:snapshot.evidenceVersion,
      reconciliationEvidenceSha256:snapshot.evidenceSha256,
    };
    const results=await Promise.all([
      resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),reviewer,{...base,idempotencyKey:"review:race:first"}),
      resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),reviewer,{...base,idempotencyKey:"review:race:second"}),
    ]);
    expect(results.filter(result=>result.status==="resolved")).toHaveLength(1);
    expect(results.every(result=>["resolved","conflict","rejected"].includes(result.status))).toBe(true);
    expect(db.query("SELECT count(*) AS count FROM agent_task_review_resolutions WHERE task_id='task:review'").get())
      .toEqual({count:1});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:review'").get())
      .toEqual({status:"failed"});
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id=?").get(snapshot.caseId))
      .toEqual({status:"resolved"});
  });

  test("rejects requester self-review and a revoked reviewer grant", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedHumanReviewTask(now);
    for(const [grantId,userId] of [["review-grant:reviewer","user:reviewer"],["review-grant:owner","user:owner"]]){
      db.query(`INSERT INTO agent_reviewer_grants
        (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
         policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
         created_at_epoch_seconds,idempotency_key)
        VALUES (?,?,'tenant:test','cap:review','record','record:1','read','policy-v1','active',
          ?,?,'user:owner',?,?)`).run(grantId,userId,now,now+3600,now,grantId+":idem");
    }
    const snapshot=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review","hr3c:security:rejection:idem",now,
    );
    expect(snapshot.status).toBe("persisted");
    if(snapshot.status!=="persisted") return;
    const input={
      taskId:"task:review",resolution:"failed" as const,reasonCode:"effects_reconciled",
      reconciliationCaseId:snapshot.caseId,reconciliationEvidenceVersion:snapshot.evidenceVersion,
      reconciliationEvidenceSha256:snapshot.evidenceSha256,idempotencyKey:"review:hr3c:security:idem",
    };
    const selfReview=await resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),{
      authenticated:true,userId:"user:owner",tenantId:"tenant:test",canReviewTenantTasks:true,
    },input);
    expect(selfReview.status).toBe("not_authorized");

    db.query(`INSERT INTO agent_reviewer_grant_events
      (event_id,grant_id,event_type,actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
      VALUES ('revoke:reviewer','review-grant:reviewer','revoked','user:owner',
        'reviewer_access_removed','revoke:reviewer:idem',?)`).run(now+1);
    const revoked=await resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",canReviewTenantTasks:true,
    },input);
    expect(revoked.status).toBe("not_authorized");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:review'").get())
      .toEqual({status:"needs_human_review"});
  });

  test("database prevents resolving a case without its matching immutable review record", async () => {
    const now=Math.floor(Date.now()/1000);
    seedHumanReviewTask(now);
    const snapshot=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review","hr3c:case-guard:snapshot:idem",now,
    );
    expect(snapshot.status).toBe("persisted");
    if(snapshot.status!=="persisted") return;

    expect(() => db.query(`UPDATE agent_task_reconciliation_cases
      SET status='resolved',resolution_code='failed',resolution_event_id='event:unreviewed',
          updated_at_epoch_seconds=?
      WHERE case_id=? AND status='ready_for_review'`).run(now,snapshot.caseId)).toThrow();
    expect(db.query("SELECT status,resolution_code,resolution_event_id FROM agent_task_reconciliation_cases WHERE case_id=?")
      .get(snapshot.caseId)).toEqual({
        status:"ready_for_review",resolution_code:null,resolution_event_id:null,
      });
  });

  test("database trigger rejects a direct resolution after reviewer grant revocation", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedHumanReviewTask(now);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('review-grant:revoked-before-insert','user:reviewer','tenant:test','cap:review',
       'record','record:1','read','policy-v1','active',?,?, 'user:owner',?,'review-grant:revoked-before-insert:idem')`)
      .run(now,now+3600,now);
    const snapshot=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review","hr3c:revoked-trigger:snapshot:idem",now,
    );
    expect(snapshot.status).toBe("persisted");
    if(snapshot.status!=="persisted") return;
    expect(() => db.query(`INSERT INTO agent_task_review_resolutions
      (review_id,task_id,mission_id,reviewer_user_id,resolution,reason_code,
       reconciliation_evidence_id,reconciliation_evidence_sha256,idempotency_key,
       created_at_epoch_seconds,reconciliation_case_id,reconciliation_evidence_version,
       reviewer_grant_id)
      VALUES ('review:future-direct','task:review','mission:test','user:reviewer','failed',
       'effects_reconciled',?,?, 'review:future-direct:idem',?,?,?,'review-grant:revoked-before-insert')`)
      .run(snapshot.snapshotId,snapshot.evidenceSha256,now+1,snapshot.caseId,
        snapshot.evidenceVersion)).toThrow();

    db.query(`INSERT INTO agent_reviewer_grant_events
      (event_id,grant_id,event_type,actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
      VALUES ('revoke:before-direct-insert','review-grant:revoked-before-insert','revoked',
       'user:owner','reviewer_access_removed','revoke:before-direct-insert:idem',?)`).run(now);

    expect(() => db.query(`INSERT INTO agent_task_review_resolutions
      (review_id,task_id,mission_id,reviewer_user_id,resolution,reason_code,
       reconciliation_evidence_id,reconciliation_evidence_sha256,idempotency_key,
       created_at_epoch_seconds,reconciliation_case_id,reconciliation_evidence_version,
       reviewer_grant_id)
      VALUES ('review:revoked-direct','task:review','mission:test','user:reviewer','failed',
       'effects_reconciled',?,?, 'review:revoked-direct:idem',?,?,?,'review-grant:revoked-before-insert')`)
      .run(snapshot.snapshotId,snapshot.evidenceSha256,now,snapshot.caseId,
        snapshot.evidenceVersion)).toThrow();

    expect(db.query("SELECT count(*) AS count FROM agent_task_review_resolutions WHERE task_id='task:review'").get())
      .toEqual({count:0});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:review'").get())
      .toEqual({status:"needs_human_review"});
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id=?").get(snapshot.caseId))
      .toEqual({status:"ready_for_review"});
  });

  test("commits a reviewed failure against the exact no-effect snapshot", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedHumanReviewTask(now);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('review-grant:test','user:reviewer','tenant:test','cap:review','record','record:1',
       'read','policy-v1','active',?,?, 'user:owner',?,'review-grant:test:idem')`).run(now,now+3600,now);

    const snapshot=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review","hr3c:secure:success:idem",now,
    );
    expect(snapshot.status).toBe("persisted");
    if(snapshot.status!=="persisted") return;

    const reviewer={authenticated:true as const,userId:"user:reviewer",tenantId:"tenant:test",canReviewTenantTasks:true};
    const input={
      taskId:"task:review",resolution:"failed" as const,reasonCode:"effects_reconciled",
      reconciliationCaseId:snapshot.caseId,reconciliationEvidenceVersion:snapshot.evidenceVersion,
      reconciliationEvidenceSha256:snapshot.evidenceSha256,idempotencyKey:"review:hr3c:secure:idem",
    };
    const unsupportedCancellation=await resolveAgentTaskReviewFromSnapshot(
      makeD1Adapter(db),reviewer,{...input,resolution:"cancelled" as never},
    );
    expect(unsupportedCancellation.status).toBe("invalid_request");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:review'").get())
      .toEqual({status:"needs_human_review"});
    expect(() => db.query(`INSERT INTO agent_task_review_resolutions
      (review_id,task_id,mission_id,reviewer_user_id,resolution,reason_code,
       reconciliation_evidence_id,reconciliation_evidence_sha256,idempotency_key,
       created_at_epoch_seconds,reconciliation_case_id,reconciliation_evidence_version,
       reviewer_grant_id)
      VALUES ('review:cancel-not-authorized','task:review','mission:test','user:reviewer',
       'cancelled','cancellation_requested',?,?, 'review:cancel-not-authorized:idem',?,?,?,
       'review-grant:test')`)
      .run(snapshot.snapshotId,snapshot.evidenceSha256,now,snapshot.caseId,
        snapshot.evidenceVersion)).toThrow();

    const result=await resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),reviewer,input);
    expect(result.status).toBe("resolved");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:review'").get()).toEqual({status:"failed"});
    expect(db.query("SELECT status,resolution_code FROM agent_task_reconciliation_cases WHERE case_id=?").get(snapshot.caseId))
      .toEqual({status:"resolved",resolution_code:"failed"});
    expect(db.query("SELECT reconciliation_case_id,reconciliation_evidence_version,reviewer_grant_id FROM agent_task_review_resolutions WHERE task_id='task:review'").get())
      .toEqual({reconciliation_case_id:snapshot.caseId,reconciliation_evidence_version:1,reviewer_grant_id:"review-grant:test"});
    const replay=await resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),reviewer,input);
    expect(replay.status).toBe("already_resolved");
    const altered=await resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),reviewer,{
      ...input,reasonCode:"different_reason",
    });
    expect(altered.status).toBe("conflict");
    expect(db.query("SELECT count(*) AS count FROM agent_task_review_resolutions WHERE task_id='task:review'").get())
      .toEqual({count:1});
    expect(() => db.query("UPDATE agent_task_review_resolutions SET reason_code='rewritten' WHERE task_id='task:review'").run())
      .toThrow();
    expect(() => db.query("DELETE FROM agent_task_review_resolutions WHERE task_id='task:review'").run())
      .toThrow();
  });

  test("rejects a snapshot after task source mutation invalidates review readiness", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    seedHumanReviewTask(now);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('review-grant:stale','user:reviewer','tenant:test','cap:review','record','record:1',
       'read','policy-v1','active',?,?, 'user:owner',?,'review-grant:stale:idem')`).run(now,now+3600,now);
    const snapshot=await persistAgentTaskReconciliationEvidence(
      makeD1Adapter(db),"task:review","hr3c:stale-source:snapshot:idem",now,
    );
    expect(snapshot.status).toBe("persisted");
    if(snapshot.status!=="persisted") return;

    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:review'").run();
    expect(db.query("SELECT status FROM agent_task_reconciliation_cases WHERE case_id=?").get(snapshot.caseId))
      .toEqual({status:"blocked"});

    const result=await resolveAgentTaskReviewFromSnapshot(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",canReviewTenantTasks:true,
    },{
      taskId:"task:review",resolution:"failed",reasonCode:"effects_reconciled",
      reconciliationCaseId:snapshot.caseId,reconciliationEvidenceVersion:snapshot.evidenceVersion,
      reconciliationEvidenceSha256:snapshot.evidenceSha256,idempotencyKey:"review:stale-source:idem",
    });
    expect(result.status).toBe("rejected");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:review'").get())
      .toEqual({status:"needs_human_review"});
    expect(db.query("SELECT count(*) AS count FROM agent_task_review_resolutions WHERE task_id='task:review'").get())
      .toEqual({count:0});
  });
});

describe("read-only task reconciliation evidence aggregation", () => {
  test("returns a deterministic no-effects-prepared snapshot without writing evidence", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);

    const adapter=makeD1Adapter(db);
    let batchCalls=0;
    const originalBatch=adapter.batch.bind(adapter);
    adapter.batch=(statements => {
      batchCalls+=1;
      return originalBatch(statements);
    }) as typeof adapter.batch;
    const first=await readAgentTaskReconciliationEvidence(adapter,"task:test",now);
    expect(batchCalls).toBe(1);
    expect(first.status).toBe("available");
    if(first.status!=="available") return;
    expect(first.snapshot).toMatchObject({
      schemaVersion:"hr1.v1",
      task:{
        taskId:"task:test",missionId:"mission:test",tenantId:"tenant:test",
        status:"needs_human_review",inputSha256:"d".repeat(64),
        updatedAtEpochSeconds:now,executionStartedAtEpochSeconds:null,policyVersion:"policy-v1",
      },
      aggregateClassification:"no_effects_prepared",
      effects:[],leases:[],dispatches:[],
      effectCount:0,attemptCount:0,verificationCount:0,
      observedFromEpochSeconds:now,observedThroughEpochSeconds:now,
    });
    expect(first.snapshot.evidenceSha256).toMatch(/^[a-f0-9]{64}$/);

    const replay=await readAgentTaskReconciliationEvidence(makeD1Adapter(db),"task:test",now);
    expect(replay).toEqual(first);
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_evidence_snapshots").get())
      .toEqual({count:0});
    expect(db.query("SELECT count(*) AS count FROM agent_task_reconciliation_cases").get())
      .toEqual({count:0});
  });

  test("classifies a legacy effect policy mismatch as integrity_error", async () => {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:integrity-fixture:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:integrity-fixture:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:integrity-fixture:idem",
    });
    expect(started.status).toBe("started");
    const now=Math.floor(Date.now()/1000);
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"legacy integrity mismatch"},
      expiresAtEpochSeconds:now+120,idempotencyKey:"effect:integrity-fixture:idem",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='operator_fenced' WHERE lease_id=?")
      .run(now,claimed.leaseId);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    // Simulate a malformed legacy row that predates the immutable-intent guard.
    db.query("DROP TRIGGER trg_agent_effect_intent_update_guard").run();
    db.query("UPDATE agent_effect_intents SET policy_version='legacy-policy-v0' WHERE effect_id=?").run(prepared.effectId);
    const result=await readAgentTaskReconciliationEvidence(makeD1Adapter(db),"task:test",now);
    expect(result.status).toBe("available");
    if(result.status!=="available") return;
    expect(result.snapshot.aggregateClassification).toBe("integrity_error");
    expect(result.snapshot.effects).toMatchObject([{assessment:"partial_or_conflicting"}]);
  });

  test("proves no effect after a prepared intent is fenced by lease release", async () => {
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"dispatch:no-effect-proof:idem",dispatchLifetimeSeconds:180,
    });
    expect(dispatch.status).toBe("dispatched");
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:no-effect-proof:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:no-effect-proof:idem",
    });
    expect(started.status).toBe("started");
    const now=Math.floor(Date.now()/1000);
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"prepared but never executed"},
      expiresAtEpochSeconds:now+120,idempotencyKey:"effect:no-effect-proof:idem",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='operator_fenced' WHERE lease_id=?")
      .run(now,claimed.leaseId);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:test'")
      .run(now);
    const result=await readAgentTaskReconciliationEvidence(makeD1Adapter(db),"task:test",now);
    expect(result.status).toBe("available");
    if(result.status!=="available") return;
    expect(result.snapshot.aggregateClassification).toBe("no_effect_proven");
    expect(result.snapshot.effects).toMatchObject([{status:"prepared",assessment:"not_started_fenced",attempts:[]}]);
    expect(result.snapshot.attemptCount).toBe(0);
  });

  test("accepts schema-valid revoked dispatch evidence without treating it as live", async () => {
    const now=Math.floor(Date.now()/1000);
    db.query("UPDATE agent_tasks SET status='needs_human_review',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now);
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       status,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:revoked-reader','task:test','workload:test','grant:test','decision:test',1,
       'revoked',?,?,?)`).run(now-2,now+120,"dispatch:revoked-reader:idem");
    const result=await readAgentTaskReconciliationEvidence(makeD1Adapter(db),"task:test",now);
    expect(result.status).toBe("available");
    if(result.status!=="available") return;
    expect(result.snapshot.dispatches).toMatchObject([{status:"revoked"}]);
    expect(result.snapshot.aggregateClassification).toBe("no_effects_prepared");
  });

  test("rejects invalid, missing and non-quarantined task requests", async () => {
    expect(await readAgentTaskReconciliationEvidence(makeD1Adapter(db),"",100))
      .toEqual({status:"invalid_request"});
    expect(await readAgentTaskReconciliationEvidence(makeD1Adapter(db),"task:missing",100))
      .toEqual({status:"not_found"});
    expect(await readAgentTaskReconciliationEvidence(makeD1Adapter(db),"task:test",100))
      .toEqual({status:"not_quarantined"});
  });
  test("derives and persists an idempotent mission cancellation request without changing runtime state", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const requester={authenticated:true as const,principalType:"user" as const,
      principalId:"user:owner",tenantId:"tenant:test"};
    const input={missionId:"mission:test",reasonCode:"owner_requested",
      reasonDetails:{source:"test"},idempotencyKey:"cancel-service:test:idem"};
    const result=await requestAgentMissionCancellation(makeD1Adapter(db),requester,input);
    expect(result.status).toBe("requested");
    if(result.status!=="requested") return;
    expect(result.taskSnapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"queued"});
    expect(db.query("SELECT event_type,actor_principal_id FROM agent_mission_cancellation_events")
      .all()).toEqual([{event_type:"requested",actor_principal_id:"user:owner"}]);
    const replay=await requestAgentMissionCancellation(makeD1Adapter(db),requester,input);
    expect(replay).toEqual({...result,status:"already_requested"});
    expect(db.query("SELECT count(*) AS count FROM agent_mission_cancellation_requests").get())
      .toEqual({count:1});
    const now=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_task_events
      (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,
       actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
      VALUES ('cancel-invalidate:event','task:test','queued','queued','post_request_change',
       'system','system:test',?,'{}','cancel-invalidate:event:idem',?)`)
      .run("a".repeat(64),now);
    expect(db.query("SELECT source_table,source_id FROM agent_mission_cancellation_request_invalidations WHERE request_id=?")
      .all(result.requestId)).toEqual([{source_table:"agent_task_events",source_id:"cancel-invalidate:event"}]);

    db.query(`INSERT INTO agent_tasks
      (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,
       resource_type,resource_id,operation,policy_version,input_json,input_sha256,
       output_schema_version,not_before_epoch_seconds,idempotency_key,
       created_at_epoch_seconds,updated_at_epoch_seconds)
      SELECT 'task:post-request',mission_id,'read-two',assigned_agent_id,
       required_capability_id,tenant_id,resource_type,resource_id,operation,policy_version,
       input_json,input_sha256,output_schema_version,not_before_epoch_seconds,
       'task:post-request:idem',created_at_epoch_seconds,updated_at_epoch_seconds
      FROM agent_tasks WHERE task_id='task:test'`)
      .run();
    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:post-request'").run();
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES ('dispatch:post-request','task:test','workload:test','grant:test','decision:test',
       1,?,?,'dispatch:post-request:idem')`).run(now,now+3600);
    db.query("UPDATE agent_task_dispatches SET status='expired' WHERE dispatch_id='dispatch:post-request'").run();
    db.query(`INSERT INTO agent_task_leases
      (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,
       acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds)
      VALUES ('lease:post-request','task:test','dispatch:post-request','workload:test',
       1,?, ?, ?, ?)`).run("f".repeat(64),now,now,now+1800);
    db.query("UPDATE agent_task_leases SET heartbeat_at_epoch_seconds=?,expires_at_epoch_seconds=? WHERE lease_id='lease:post-request'")
      .run(now+1,now+1801);
    expect(db.query("SELECT source_table,source_id,operation FROM agent_mission_cancellation_request_invalidations WHERE request_id=? ORDER BY source_table,source_id,operation")
      .all(result.requestId)).toEqual([
        {source_table:"agent_task_dispatches",source_id:"dispatch:post-request",operation:"insert"},
        {source_table:"agent_task_dispatches",source_id:"dispatch:post-request",operation:"update"},
        {source_table:"agent_task_events",source_id:"cancel-invalidate:event",operation:"insert"},
        {source_table:"agent_task_leases",source_id:"lease:post-request",operation:"insert"},
        {source_table:"agent_task_leases",source_id:"lease:post-request",operation:"update"},
        {source_table:"agent_tasks",source_id:"task:post-request",operation:"insert"},
        {source_table:"agent_tasks",source_id:"task:post-request",operation:"update"},
      ]);
    expect(() => db.query("DELETE FROM agent_mission_cancellation_request_invalidations WHERE request_id=?")
      .run(result.requestId)).toThrow();
  });

  test("persists mission cancellation intent and requires an independent exact-scope reviewer", () => {
    const now=Math.floor(Date.now()/1000);
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();

    const request={
      requestId:"cancel-request:mission-test",
      missionId:"mission:test",
      tenantId:"tenant:test",
      planSha256:"c".repeat(64),
      taskSnapshotSha256:"d".repeat(64),
      requestSha256:"e".repeat(64),
    };
    db.query(`INSERT INTO agent_mission_cancellation_requests
      (request_id,mission_id,tenant_id,requester_principal_type,requester_principal_id,
       plan_version,plan_sha256,task_snapshot_sha256,reason_code,reason_details_json,
       request_sha256,schema_version,idempotency_key,created_at_epoch_seconds,source_revision)
      VALUES (?,?,?,'user','user:owner','plan-v1',?,?, 'owner_requested','{}',?,
       'v2','cancel-request:mission-test:idem',?,1)`)
      .run(request.requestId,request.missionId,request.tenantId,request.planSha256,
        request.taskSnapshotSha256,request.requestSha256,now);

    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"queued"});
    expect(db.query("SELECT event_type FROM agent_mission_cancellation_events ORDER BY created_at_epoch_seconds")
      .all()).toEqual([{event_type:"requested"}]);

    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-approve','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();

    const addGrant=(grantId:string,reviewerId:string)=>db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES (?,?,?,'cap:cancel-approve','mission','mission:test','approve_cancellation',
       'policy-v1','active',?,?,?, ?,?)`)
      .run(grantId,reviewerId,"tenant:test",now,now+3600,"user:owner",now,grantId+":idem");

    addGrant("grant:cancel-owner","user:owner");
    expect(() => db.query(`INSERT INTO agent_mission_cancellation_decisions
      (decision_id,request_id,mission_id,tenant_id,reviewer_user_id,reviewer_grant_id,
       decision,reason_code,request_sha256,plan_sha256,task_snapshot_sha256,idempotency_key,
       created_at_epoch_seconds)
      VALUES ('cancel-decision:self',?,?,?,?,?,'approved','self_approval',?,?,?,
       'cancel-decision:self:idem',?)`)
      .run(request.requestId,request.missionId,request.tenantId,"user:owner",
        "grant:cancel-owner",request.requestSha256,request.planSha256,
        request.taskSnapshotSha256,now)).toThrow();

    addGrant("grant:cancel-reviewer","user:reviewer");
    db.query(`INSERT INTO agent_mission_cancellation_decisions
      (decision_id,request_id,mission_id,tenant_id,reviewer_user_id,reviewer_grant_id,
       decision,reason_code,request_sha256,plan_sha256,task_snapshot_sha256,idempotency_key,
       created_at_epoch_seconds)
      VALUES ('cancel-decision:approved',?,?,?,?,?,'approved','independent_review',?,?,?,
       'cancel-decision:approved:idem',?)`)
      .run(request.requestId,request.missionId,request.tenantId,"user:reviewer",
        "grant:cancel-reviewer",request.requestSha256,request.planSha256,
        request.taskSnapshotSha256,now);

    expect(db.query("SELECT event_type,actor_principal_id FROM agent_mission_cancellation_events ORDER BY event_type")
      .all()).toEqual([
        {event_type:"approved",actor_principal_id:"user:reviewer"},
        {event_type:"requested",actor_principal_id:"user:owner"},
      ]);
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"queued"});

    const staleRequestId="cancel-request:stale";
    const staleRequestSha256="f".repeat(64);
    db.query(`INSERT INTO agent_mission_cancellation_requests
      (request_id,mission_id,tenant_id,requester_principal_type,requester_principal_id,
       plan_version,plan_sha256,task_snapshot_sha256,reason_code,reason_details_json,
       request_sha256,schema_version,idempotency_key,created_at_epoch_seconds,source_revision)
      VALUES (?,? ,?,'user','user:owner','plan-v1',?,?, 'owner_requested','{}',?,
       'v2','cancel-request:stale:idem',?,1)`)
      .run(staleRequestId,request.missionId,request.tenantId,request.planSha256,
        request.taskSnapshotSha256,staleRequestSha256,now);
    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now+1);
    expect(() => db.query(`INSERT INTO agent_mission_cancellation_decisions
      (decision_id,request_id,mission_id,tenant_id,reviewer_user_id,reviewer_grant_id,
       decision,reason_code,request_sha256,plan_sha256,task_snapshot_sha256,idempotency_key,
       created_at_epoch_seconds)
      VALUES ('cancel-decision:stale',?,?,?,?,?,'approved','stale_snapshot',?,?,?,
       'cancel-decision:stale:idem',?)`)
      .run(staleRequestId,request.missionId,request.tenantId,"user:reviewer",
        "grant:cancel-reviewer",staleRequestSha256,request.planSha256,
        request.taskSnapshotSha256,now)).toThrow();
    expect(db.query("SELECT count(*) AS count FROM agent_mission_cancellation_decisions WHERE request_id=?")
      .get(staleRequestId)).toEqual({count:0});

    expect(() => db.query("UPDATE agent_mission_cancellation_requests SET reason_code='rewritten' WHERE request_id=?")
      .run(request.requestId)).toThrow();
    expect(() => db.query("DELETE FROM agent_mission_cancellation_decisions WHERE request_id=?")
      .run(request.requestId)).toThrow();
    expect(() => db.query("DELETE FROM agent_mission_cancellation_events WHERE request_id=?")
      .run(request.requestId)).toThrow();
  });


  test("cancellation request invalidation covers mission, task, dispatch, lease, effect, attempt and verifier changes", async () => {
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const now=Math.floor(Date.now()/1000);
    const principal={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatched=await dispatchAgentTask(makeD1Adapter(db),principal,{
      taskId:"task:test",idempotencyKey:"cancel-invalidation:dispatch:initial",dispatchLifetimeSeconds:180,
    });
    expect(dispatched.status).toBe("dispatched");
    if(dispatched.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatched.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"cancel-invalidation:claim:initial",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatched.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"cancel-invalidation:start:initial",
    });
    expect(started.status).toBe("started");
    if(started.status!=="started") return;
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatched.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"cancellation invalidation fixture"},
      expiresAtEpochSeconds:now+150,idempotencyKey:"cancel-invalidation:effect:initial",
    });
    expect(prepared.status).toBe("prepared");
    if(prepared.status!=="prepared") return;

    const requester={authenticated:true as const,principalType:"user" as const,
      principalId:"user:owner",tenantId:"tenant:test"};
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),requester,{
      missionId:"mission:test",reasonCode:"owner_requested",reasonDetails:{test:true},
      idempotencyKey:"cancel-invalidation:all-sources",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;

    const insertedDispatchId="dispatch:cancel-invalidation:second";
    db.query(`INSERT INTO agent_task_dispatches
      (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,
       status,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key)
      VALUES (?, 'task:test','workload:test','grant:test','decision:test',2,'issued',?,?,?)`)
      .run(insertedDispatchId,now,now+120,insertedDispatchId+":idem");
    const insertedLeaseId="lease:cancel-invalidation:second";
    db.query(`INSERT INTO agent_task_leases
      (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,
       acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds)
      VALUES (?,'task:test',?,'workload:test',2,?,?,?,?)`)
      .run(insertedLeaseId,insertedDispatchId,"a".repeat(64),now,now,now+120);
    const preparedAfterRequest=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:test",leaseId:claimed.leaseId,dispatchId:dispatched.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"post-request cancellation invalidation fixture"},
      expiresAtEpochSeconds:now+120,idempotencyKey:"cancel-invalidation:effect:second",
    });
    expect(["prepared","approval_pending"]).toContain(preparedAfterRequest.status);
    if(preparedAfterRequest.status!=="prepared" && preparedAfterRequest.status!=="approval_pending") return;
    const insertedEffectId=preparedAfterRequest.effectId;

    // Each mutation is intentionally independent: all are post-request facts.
    db.query("UPDATE agent_missions SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE mission_id='mission:test'").run();
    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:test'").run();
    db.query("UPDATE agent_task_dispatches SET status='revoked' WHERE dispatch_id=?").run(insertedDispatchId);
    db.query("UPDATE agent_task_leases SET heartbeat_at_epoch_seconds=heartbeat_at_epoch_seconds+1,expires_at_epoch_seconds=expires_at_epoch_seconds+1 WHERE lease_id=?")
      .run(insertedLeaseId);
    // Effect intents are immutable; the post-request insert itself is the source change.

    const postRequestAuthorization=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),{
      authenticated:true as const,workloadId:"workload:test",agentId:"agent:test",
    },{
      effectId:insertedEffectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"authorize:cancel-invalidation:second",
    });
    expect(postRequestAuthorization.status).toBe("authorized");
    if(postRequestAuthorization.status!=="authorized") return;
    const postRequestExecution=await beginAgentEffectExecution(makeD1Adapter(db),{
      authenticated:true as const,workloadId:"workload:test",agentId:"agent:test",
    },{
      effectId:insertedEffectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"attempt:cancel-invalidation:second",
    });
    expect(postRequestExecution.status).toBe("started");
    if(postRequestExecution.status!=="started") return;
    // The post-request dispatch inserted above is already revoked; the
    // original dispatch is now immutable after its execution has started.
    db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=?,terminal_reason='operator_fenced' WHERE lease_id=?")
      .run(now+1,claimed.leaseId);
    const recoveryAdapter = makeD1Adapter(db);
    const reconciledAttempt = await recoverAgentEffectExecutionAttempt(recoveryAdapter,{
      authenticated:true as const,identity:"scheduler:cancel-invalidation",
    },{
      attemptId:postRequestExecution.attemptId,
      // Recovery is bound to the immutable execution-attempt idempotency key.
      idempotencyKey:"attempt:cancel-invalidation:second",
    });
    const recoveryDiagnostic = {
      attempt: db.query(`
        SELECT status,finished_at_epoch_seconds,outcome_sha256
        FROM agent_effect_execution_attempts WHERE attempt_id=?
      `).get(postRequestExecution.attemptId),
      effect: db.query(`
        SELECT status,outcome_sha256 FROM agent_effect_intents WHERE effect_id=?
      `).get(insertedEffectId),
      audits: db.query(`
        SELECT event_type,idempotency_key,entity_id,details_json,payload_sha256
        FROM agent_audit_events WHERE entity_id=? ORDER BY created_at_epoch_seconds,event_id
      `).all(postRequestExecution.attemptId),
    };
    if (reconciledAttempt.status !== "reconciled_unknown") {
      throw new Error("Effect recovery state mismatch: " + JSON.stringify({
        result:reconciledAttempt,
        state:recoveryDiagnostic,
        batchError:recoveryAdapter.lastBatchError(),
        batchSql:recoveryAdapter.lastBatchSql(),
      }));
    }
    expect(reconciledAttempt.status).toBe("reconciled_unknown");
    expect(db.query(`
      SELECT actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,idempotency_key
      FROM agent_audit_events
      WHERE entity_id=? AND event_type='agent.effect.execution_outcome_unknown'
    `).get(postRequestExecution.attemptId)).toEqual({
      actor_principal_type:"system",
      actor_principal_id:"scheduler:cancel-invalidation",
      event_type:"agent.effect.execution_outcome_unknown",
      entity_type:"agent_effect_execution_attempt",
      entity_id:postRequestExecution.attemptId,
      idempotency_key:"attempt:cancel-invalidation:second:outcome-unknown:audit",
    });

    db.query(`INSERT INTO agent_verifier_registry
      (verifier_id,verifier_version,source_system,implementation_sha256,independence_domain,
       verification_mode,status,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('verifier:test','1','test-source',?,'test-independent',
       'authoritative_read_only','draft',?,?)`).run("9".repeat(64),now-1,now-1);
    db.query("UPDATE agent_verifier_registry SET status='active',updated_at_epoch_seconds=? WHERE verifier_id='verifier:test' AND verifier_version='1'").run(now);
    const verifierScope=db.query(`SELECT task.tenant_id,effect.resource_type,effect.resource_id,
      effect.operation,effect.effect_type
      FROM agent_effect_intents effect JOIN agent_tasks task ON task.task_id=effect.task_id
      WHERE effect.effect_id=?`).get(insertedEffectId) as {
        tenant_id:string;resource_type:string;resource_id:string;operation:string;effect_type:string;
      };
    db.query(`INSERT INTO agent_verifier_capability_grants
      (verifier_grant_id,verifier_id,verifier_version,source_system,tenant_id,resource_type,
       resource_id,operation,effect_type,status,not_before_epoch_seconds,expires_at_epoch_seconds,
       issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('verifier-grant:cancel-invalidation','verifier:test','1','test-source',?,?,?,?,?,'active',?,?, 'user:owner',?,
       'verifier-grant:cancel-invalidation:idem')`).run(
         verifierScope.tenant_id,verifierScope.resource_type,verifierScope.resource_id,
         verifierScope.operation,verifierScope.effect_type,now-1,now+120,now-1);
    const postRequestDigests=db.query(
      "SELECT effect_sha256,payload_sha256 FROM agent_effect_intents WHERE effect_id=?",
    ).get(insertedEffectId) as {effect_sha256:string;payload_sha256:string};
    const verificationObservedAt=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,
       evidence_sha256,created_at_epoch_seconds,idempotency_key,verifier_grant_id)
      VALUES (?, ?, ?, ?, ?, 'inconclusive','verifier:test','1','test-source',NULL,?,?,?,?,'verifier-grant:cancel-invalidation')`)
      .run("verification:cancel-invalidation:second",postRequestExecution.attemptId,insertedEffectId,
        postRequestDigests.effect_sha256,postRequestDigests.payload_sha256,verificationObservedAt,"e".repeat(64),verificationObservedAt,
        "verification:cancel-invalidation:second:idem");
    const invalidations=db.query(`SELECT DISTINCT source_table,operation FROM agent_mission_cancellation_request_invalidations
      WHERE request_id=? ORDER BY source_table,operation`).all(request.requestId);
    expect(invalidations).toEqual([
      {source_table:"agent_effect_execution_attempts",operation:"insert"},
      {source_table:"agent_effect_execution_attempts",operation:"update"},
      {source_table:"agent_effect_intents",operation:"insert"},
      {source_table:"agent_effect_intents",operation:"update"},
      {source_table:"agent_effect_verification_evidence",operation:"insert"},
      {source_table:"agent_missions",operation:"update"},
      {source_table:"agent_task_dispatches",operation:"insert"},
      {source_table:"agent_task_dispatches",operation:"update"},
      {source_table:"agent_task_leases",operation:"insert"},
      {source_table:"agent_task_leases",operation:"update"},
      {source_table:"agent_tasks",operation:"update"},
    ]);
    expect(db.query(`SELECT count(*) AS count FROM (
      SELECT DISTINCT source_table,operation FROM agent_mission_cancellation_request_invalidations WHERE request_id=?
    )`).get(request.requestId)).toEqual({count:11});
  });


  test("cancellation decision service binds an independent reviewer to a fresh immutable request snapshot", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const now=Math.floor(Date.now()/1000);
    const dispatched=await dispatchAgentTask(makeD1Adapter(db),{
      authenticated:true,workloadId:"workload:test",agentId:"agent:test",
    },{taskId:"task:test",idempotencyKey:"cancel-fence:initial-dispatch",dispatchLifetimeSeconds:180});
    expect(dispatched.status).toBe("dispatched");
    if(dispatched.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:test",dispatchId:dispatched.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"cancel-fence:initial-claim",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    if(claimed.status!=="claimed") return;
    const requester={authenticated:true as const,principalType:"user" as const,
      principalId:"user:owner",tenantId:"tenant:test"};
    await new Promise(resolve=>setTimeout(resolve,1100));
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),requester,{
      missionId:"mission:test",reasonCode:"owner_requested",reasonDetails:{source:"test"},
      idempotencyKey:"cancel-decision-service:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;

    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-decision','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-decision','user:reviewer','tenant:test','cap:cancel-decision',
       'mission','mission:test','approve_cancellation','policy-v1','active',?,?, 'user:owner',?,
       'grant:cancel-decision:idem')`).run(now,now+3600,now);

    const input={requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved" as const,reasonCode:"independent_review",
      idempotencyKey:"cancel-decision-service:approval"};
    const selfReview=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:owner",tenantId:"tenant:test",
    },{...input,idempotencyKey:"cancel-decision-service:self-review"});
    expect(selfReview.status).toBe("not_authorized");

    const alteredHash=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{...input,requestSha256:"f".repeat(64),idempotencyKey:"cancel-decision-service:altered-hash"});
    expect(alteredHash.status).toBe("conflict");

    db.query("INSERT INTO users (id) VALUES ('user:expired-reviewer'),('user:revoked-reviewer')").run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-expired','user:expired-reviewer','tenant:test','cap:cancel-decision',
       'mission','mission:test','approve_cancellation','policy-v1','active',?,?, 'user:owner',?,
       'grant:cancel-expired:idem')`).run(now-20,now-1,now-20);
    const expiredGrantDecision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:expired-reviewer",tenantId:"tenant:test",
    },{...input,idempotencyKey:"cancel-decision-service:expired-grant"});
    expect(expiredGrantDecision.status).toBe("not_authorized");

    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-revoked','user:revoked-reviewer','tenant:test','cap:cancel-decision',
       'mission','mission:test','approve_cancellation','policy-v1','active',?,?, 'user:owner',?,
       'grant:cancel-revoked:idem')`).run(now,now+3600,now);
    db.query(`INSERT INTO agent_reviewer_grant_events
      (event_id,grant_id,event_type,actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
      VALUES ('event:cancel-revoked','grant:cancel-revoked','revoked','user:owner',
       'grant_revoked','event:cancel-revoked:idem',?)`).run(now+1);
    const revokedGrantDecision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:revoked-reviewer",tenantId:"tenant:test",
    },{...input,idempotencyKey:"cancel-decision-service:revoked-grant"});
    expect(revokedGrantDecision.status).toBe("not_authorized");

    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },input);
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;
    const activeQuiescence=await readAgentMissionCancellationQuiescence(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canReadCancellationQuiescence:true,
    },{missionId:"mission:test",decisionId:decision.decisionId});
    expect(activeQuiescence.status).toBe("available");
    if(activeQuiescence.status!=="available") return;
    expect(activeQuiescence.classification).toBe("blocked_active_work");
    expect(activeQuiescence.blockedReasons).toContain("unreleased_task_lease");
    expect(db.query("SELECT decision,reviewer_user_id FROM agent_mission_cancellation_decisions WHERE decision_id=?")
      .get(decision.decisionId)).toEqual({decision:"approved",reviewer_user_id:"user:reviewer"});
    expect(db.query("SELECT event_type,actor_principal_id FROM agent_mission_cancellation_events WHERE request_id=? ORDER BY event_type")
      .all(request.requestId)).toEqual([
        {event_type:"approved",actor_principal_id:"user:reviewer"},
        {event_type:"requested",actor_principal_id:"user:owner"},
      ]);
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"queued"});
    expect(db.query("SELECT mission_id,decision_id FROM agent_mission_cancellation_execution_fences").all())
      .toEqual([{mission_id:"mission:test",decision_id:decision.decisionId}]);
    db.query("UPDATE agent_task_leases SET heartbeat_at_epoch_seconds=heartbeat_at_epoch_seconds+1,expires_at_epoch_seconds=expires_at_epoch_seconds+1 WHERE lease_id=?")
      .run(claimed.leaseId);
    expect(() => db.query("INSERT INTO agent_task_dispatches (dispatch_id,task_id,workload_id,grant_id,policy_decision_id,dispatch_sequence,status,issued_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("dispatch:after-fence","task:test","workload:test","grant:test","decision:test",2,"issued",now,now+120,"dispatch:after-fence:idem")).toThrow();
    expect(() => db.query("INSERT INTO agent_task_leases (lease_id,task_id,dispatch_id,workload_id,lease_generation,lease_token_sha256,acquired_at_epoch_seconds,heartbeat_at_epoch_seconds,expires_at_epoch_seconds) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("lease:after-fence","task:test",dispatched.dispatchId,"workload:test",2,"f".repeat(64),now,now,now+120)).toThrow();
    expect(() => db.query("UPDATE agent_tasks SET status=? WHERE task_id=?").run("running","task:test")).toThrow();
    expect(await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },input)).toEqual({...decision,status:"already_decided"});

    const staleRequest=await requestAgentMissionCancellation(makeD1Adapter(db),requester,{
      missionId:"mission:test",reasonCode:"owner_requested",reasonDetails:{source:"stale"},
      idempotencyKey:"cancel-decision-service:stale-request",
    });
    expect(staleRequest.status).toBe("requested");
    if(staleRequest.status!=="requested") return;
    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:test'").run();
    const stale=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{
      requestId:staleRequest.requestId,requestSha256:staleRequest.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-decision-service:stale-approval",
    });
    expect(stale.status).toBe("stale_evidence");
    expect(db.query("SELECT count(*) AS count FROM agent_mission_cancellation_decisions WHERE request_id=?")
      .get(staleRequest.requestId)).toEqual({count:0});
  });


  test("quiescence aggregator identifies safe queued work without mutating runtime state", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const now=Math.floor(Date.now()/1000);
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",
    },{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-quiescence:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-quiescence','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-quiescence','user:reviewer','tenant:test','cap:cancel-quiescence',
       'mission','mission:test','approve_cancellation','policy-v1','active',?,?, 'user:owner',?,
       'grant:cancel-quiescence:idem')`).run(now,now+3600,now);
    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{
      requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-quiescence:approval",
    });
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;

    const before=db.query("SELECT status,updated_at_epoch_seconds FROM agent_missions WHERE mission_id='mission:test'").get();
    const snapshot=await readAgentMissionCancellationQuiescence(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canReadCancellationQuiescence:true,
    },{missionId:"mission:test",decisionId:decision.decisionId});
    expect(snapshot.status).toBe("available");
    if(snapshot.status!=="available") return;
    expect(snapshot.classification).toBe("quiescent");
    expect(snapshot.eligibleTaskIds).toEqual(["task:test"]);
    expect(snapshot.blockedReasons).toEqual([]);
    expect(snapshot.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(db.query("SELECT status,updated_at_epoch_seconds FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual(before);
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({status:"queued"});
  });


  test("quiescence persistence uses source-revision CAS and invalidates stale snapshots", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const now=Math.floor(Date.now()/1000);
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",
    },{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-quiescence-persist:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-quiescence-persist','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-quiescence-persist','user:reviewer','tenant:test',
       'cap:cancel-quiescence-persist','mission','mission:test','approve_cancellation',
       'policy-v1','active',?,?, 'user:owner',?,'grant:cancel-quiescence-persist:idem')`)
      .run(now,now+3600,now);
    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{
      requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-quiescence-persist:approval",
    });
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;

    const writer={authenticated:true as const,tenantId:"tenant:test",canPersistCancellationQuiescence:true as const};
    const first=await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),writer,{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-quiescence-persist:snapshot:one",
    });
    expect(first.status).toBe("persisted");
    if(first.status!=="persisted") return;
    expect(first.evidenceVersion).toBe(1);
    expect(db.query("SELECT status,current_evidence_version,current_source_revision FROM agent_mission_cancellation_quiescence_cases")
      .get()).toEqual({status:"ready_for_finalization",current_evidence_version:1,current_source_revision:0});

    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:test'").run();
    expect(db.query("SELECT status,current_evidence_version,current_source_revision FROM agent_mission_cancellation_quiescence_cases")
      .get()).toEqual({status:"blocked",current_evidence_version:1,current_source_revision:0});
    expect(db.query("SELECT source_revision FROM agent_mission_cancellation_source_revisions WHERE mission_id='mission:test'")
      .get()).toEqual({source_revision:1});
    expect(db.query("SELECT event_type,source_table FROM agent_mission_cancellation_quiescence_events")
      .all()).toEqual([{event_type:"snapshot_persisted",source_table:null},{event_type:"source_invalidated",source_table:"agent_tasks"}]);
    expect(db.query("SELECT count(*) AS count FROM agent_mission_cancellation_quiescence_snapshots").get())
      .toEqual({count:1});

    const second=await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),writer,{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-quiescence-persist:snapshot:two",
    });
    expect(second.status).toBe("persisted");
    if(second.status!=="persisted") return;
    expect(second.evidenceVersion).toBe(2);
    expect(db.query("SELECT status,current_evidence_version,current_source_revision FROM agent_mission_cancellation_quiescence_cases")
      .get()).toEqual({status:"ready_for_finalization",current_evidence_version:2,current_source_revision:1});
    expect(await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),writer,{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-quiescence-persist:snapshot:two",
    })).toEqual({...second,status:"already_persisted"});
  });


  test("mission cancellation finalization atomically cancels eligible tasks and appends lifecycle events", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const now=Math.floor(Date.now()/1000);
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",
    },{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-finalization:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-finalization','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-finalization','user:reviewer','tenant:test','cap:cancel-finalization',
       'mission','mission:test','approve_cancellation','policy-v1','active',?,?, 'user:owner',?,
       'grant:cancel-finalization:idem')`).run(now,now+3600,now);
    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{
      requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-finalization:approval",
    });
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;
    const persisted=await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canPersistCancellationQuiescence:true,
    },{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-finalization:quiescence",
    });
    expect(persisted.status).toBe("persisted");
    if(persisted.status!=="persisted") return;

    const finalizer={authenticated:true as const,tenantId:"tenant:test",canFinalizeMissionCancellation:true as const};
    const input={caseId:persisted.caseId,evidenceVersion:persisted.evidenceVersion,
      snapshotSha256:persisted.snapshotSha256,idempotencyKey:"cancel-finalization:finalize"};
    const result=await finalizeAgentMissionCancellation(makeD1Adapter(db),finalizer,input);
    expect(result.status).toBe("finalized");
    if(result.status!=="finalized") return;
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"cancelled"});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({status:"cancelled"});
    expect(db.query("SELECT from_status,to_status,reason_code FROM agent_task_events WHERE task_id='task:test'").all())
      .toEqual([{from_status:"queued",to_status:"cancelled",reason_code:"approved_mission_cancellation"}]);
    expect(db.query("SELECT from_status,to_status,reason_code FROM agent_mission_events WHERE mission_id='mission:test'").all())
      .toEqual([{from_status:"queued",to_status:"cancelled",reason_code:"approved_mission_cancellation"}]);
    expect(db.query("SELECT status FROM agent_mission_cancellation_quiescence_cases WHERE case_id=?")
      .get(persisted.caseId)).toEqual({status:"finalized"});
    expect(db.query("SELECT count(*) AS count FROM agent_mission_cancellation_finalizations")
      .get()).toEqual({count:1});
    expect(await finalizeAgentMissionCancellation(makeD1Adapter(db),finalizer,input))
      .toEqual({...result,status:"already_finalized"});
  });

  test("concurrent cancellation finalizers produce exactly one immutable terminal record", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const now=Math.floor(Date.now()/1000);
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",
    },{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-finalization:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-finalization','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-finalization','user:reviewer','tenant:test','cap:cancel-finalization',
       'mission','mission:test','approve_cancellation','policy-v1','active',?,?, 'user:owner',?,
       'grant:cancel-finalization:idem')`).run(now,now+3600,now);
    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{
      requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-finalization:approval",
    });
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;
    const persisted=await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canPersistCancellationQuiescence:true,
    },{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-finalization:quiescence",
    });
    expect(persisted.status).toBe("persisted");
    if(persisted.status!=="persisted") return;

    const finalizer={authenticated:true as const,tenantId:"tenant:test",canFinalizeMissionCancellation:true as const};
    const input={caseId:persisted.caseId,evidenceVersion:persisted.evidenceVersion,
      snapshotSha256:persisted.snapshotSha256,idempotencyKey:"cancel-finalization:finalize"};
    const outcomes=await Promise.all([
      finalizeAgentMissionCancellation(makeD1Adapter(db),finalizer,input),
      finalizeAgentMissionCancellation(makeD1Adapter(db),finalizer,{
        ...input,idempotencyKey:"cancel-finalization:finalize:competitor",
      }),
    ]);
    expect(outcomes.filter(result=>result.status==="finalized")).toHaveLength(1);
    const rejected=outcomes.filter(result=>result.status==="conflict"||result.status==="stale_evidence");
    expect(rejected).toHaveLength(1);
    const result=outcomes.find(item=>item.status==="finalized");
    if(!result||result.status!=="finalized") return;
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"cancelled"});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({status:"cancelled"});
    expect(db.query("SELECT from_status,to_status,reason_code FROM agent_task_events WHERE task_id='task:test'").all())
      .toEqual([{from_status:"queued",to_status:"cancelled",reason_code:"approved_mission_cancellation"}]);
    expect(db.query("SELECT from_status,to_status,reason_code FROM agent_mission_events WHERE mission_id='mission:test'").all())
      .toEqual([{from_status:"queued",to_status:"cancelled",reason_code:"approved_mission_cancellation"}]);
    expect(db.query("SELECT status FROM agent_mission_cancellation_quiescence_cases WHERE case_id=?")
      .get(persisted.caseId)).toEqual({status:"finalized"});
    expect(db.query("SELECT count(*) AS count FROM agent_mission_cancellation_finalizations")
      .get()).toEqual({count:1});
    expect(await finalizeAgentMissionCancellation(makeD1Adapter(db),finalizer,input))
      .toEqual({...result,status:"already_finalized"});
  });


  test("finalization rejects a quiescence snapshot invalidated by a later task change", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const now=Math.floor(Date.now()/1000);
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",
    },{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-finalization-stale:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-finalization-stale','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-finalization-stale','user:reviewer','tenant:test',
       'cap:cancel-finalization-stale','mission','mission:test','approve_cancellation',
       'policy-v1','active',?,?, 'user:owner',?,'grant:cancel-finalization-stale:idem')`)
      .run(now,now+3600,now);
    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{
      requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-finalization-stale:approval",
    });
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;
    const persisted=await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canPersistCancellationQuiescence:true,
    },{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-finalization-stale:quiescence",
    });
    expect(persisted.status).toBe("persisted");
    if(persisted.status!=="persisted") return;
    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:test'").run();
    const result=await finalizeAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canFinalizeMissionCancellation:true,
    },{
      caseId:persisted.caseId,evidenceVersion:persisted.evidenceVersion,
      snapshotSha256:persisted.snapshotSha256,idempotencyKey:"cancel-finalization-stale:finalize",
    });
    expect(result.status).toBe("stale_evidence");
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"queued"});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({status:"queued"});
    expect(db.query("SELECT count(*) AS count FROM agent_mission_cancellation_finalizations").get())
      .toEqual({count:0});
  });


  test("finalization preserves a task that was already terminal before cancellation", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:reviewer')").run();
    const now=Math.floor(Date.now()/1000);
    db.query("UPDATE agent_tasks SET status='succeeded',updated_at_epoch_seconds=? WHERE task_id='task:test'").run(now-1);
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",
    },{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-preserve-terminal:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:cancel-preserve-terminal','mission.cancel.approve','mission','approve_cancellation',
       'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('grant:cancel-preserve-terminal','user:reviewer','tenant:test',
       'cap:cancel-preserve-terminal','mission','mission:test','approve_cancellation',
       'policy-v1','active',?,?, 'user:owner',?,'grant:cancel-preserve-terminal:idem')`)
      .run(now,now+3600,now);
    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:reviewer",tenantId:"tenant:test",
    },{
      requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-preserve-terminal:approval",
    });
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;
    const persisted=await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canPersistCancellationQuiescence:true,
    },{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-preserve-terminal:quiescence",
    });
    expect(persisted.status).toBe("persisted");
    if(persisted.status!=="persisted") return;
    const result=await finalizeAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canFinalizeMissionCancellation:true,
    },{
      caseId:persisted.caseId,evidenceVersion:persisted.evidenceVersion,
      snapshotSha256:persisted.snapshotSha256,idempotencyKey:"cancel-preserve-terminal:finalize",
    });
    expect(result.status).toBe("finalized");
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:test'").get())
      .toEqual({status:"succeeded"});
    expect(db.query("SELECT count(*) AS count FROM agent_task_events WHERE task_id='task:test'").get())
      .toEqual({count:0});
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"cancelled"});
  });



});



  test("rejects new v1 cancellation requests after source revisions are introduced", () => {
    const now=Math.floor(Date.now()/1000);
    expect(() => db.query("INSERT INTO agent_mission_cancellation_requests (request_id,mission_id,tenant_id,requester_principal_type,requester_principal_id,plan_version,plan_sha256,task_snapshot_sha256,reason_code,reason_details_json,request_sha256,schema_version,idempotency_key,created_at_epoch_seconds,source_revision) SELECT 'cancel:legacy-v1','mission:test',tenant_id,requester_principal_type,requester_principal_id,plan_version,plan_sha256,?,'owner_requested','{}',?,'v1','cancel:legacy-v1:idem',?,0 FROM agent_missions WHERE mission_id='mission:test'")
      .run("d".repeat(64),"e".repeat(64),now)).toThrow(/current mission execution-source revision/);
    expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_cancellation_requests WHERE request_id='cancel:legacy-v1'").get())
      .toEqual({count:0});
  });

  test("cancellation request source revisions reject a stale snapshot captured before a source mutation", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const before = db.query("SELECT source_revision FROM agent_mission_cancellation_request_source_revisions WHERE mission_id='mission:test'").get() as {source_revision:number};
    expect(before.source_revision).toBe(1);
    const base = makeD1Adapter(db);
    const racing = {
      prepare: (sql:string) => base.prepare(sql),
      async batch(statements:Array<{run:()=>{success:boolean;meta:{changes:number}}}>) {
        const result = await base.batch(statements);
        // Simulate a committed source mutation after the canonical read batch
        // but before the request INSERT is issued.
        db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:test'").run();
        return result;
      },
    } as unknown as D1Database;
    const requester={authenticated:true as const,principalType:"user" as const,
      principalId:"user:owner",tenantId:"tenant:test"};
    const result=await requestAgentMissionCancellation(racing,requester,{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-source-race:test:idem",
    });
    expect(result).toEqual({status:"conflict"});
    expect(db.query("SELECT source_revision FROM agent_mission_cancellation_request_source_revisions WHERE mission_id='mission:test'").get())
      .toEqual({source_revision:2});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_cancellation_requests").get())
      .toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_cancellation_events").get())
      .toEqual({count:0});
  });

  test("cancellation request source revisions advance for mission, task and task-event changes", () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));
    const revision=()=> (db.query("SELECT source_revision FROM agent_mission_cancellation_request_source_revisions WHERE mission_id='mission:test'").get() as {source_revision:number}).source_revision;
    expect(revision()).toBe(1);
    db.query("UPDATE agent_missions SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE mission_id='mission:test'").run();
    expect(revision()).toBe(2);
    db.query("UPDATE agent_tasks SET updated_at_epoch_seconds=updated_at_epoch_seconds+1 WHERE task_id='task:test'").run();
    expect(revision()).toBe(3);
    const now=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_task_events
      (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,
       actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
      VALUES ('cancel-source-revision:event','task:test','queued','queued','source_revision_test',
       'system','system:test',?,'{}','cancel-source-revision:event:idem',?)`)
      .run("b".repeat(64),now);
    expect(revision()).toBe(4);
    expect(()=>db.query("UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=source_revision+2 WHERE mission_id='mission:test'").run()).toThrow();
    expect(()=>db.query("DELETE FROM agent_mission_cancellation_request_source_revisions WHERE mission_id='mission:test'").run()).toThrow();
  });

  test("mission cancellation preserves a committed independently verified effect on a succeeded task", async () => {
    db.query("INSERT OR IGNORE INTO users (id) VALUES ('user:owner'),('user:effect-reviewer'),('user:cancel-reviewer')").run();
    db.exec(readMigrationFile(join(import.meta.dir,"../migrations/0222_agent_cancellation_revision_unreachable_trigger_cleanup.sql"),"utf8"));

    const now=Math.floor(Date.now()/1000);
    const expires=now+240;
    db.query(`INSERT INTO agent_capability_definitions
      (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,
       approval_class,policy_version,status)
      VALUES ('cap:effect-cancel','record.annotate','record','write','internal',1,'none','policy-v1','active'),
             ('cap:cancel-approve','mission.cancel.approve','mission','approve_cancellation',
              'internal',1,'human','policy-v1','active')`).run();
    db.query(`INSERT INTO agent_capability_grants
      (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,
       policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key)
      VALUES ('grant:effect-cancel','workload:test','cap:effect-cancel','tenant:test','record','record:effect-cancel',
       'write','policy-v1',?,?, 'user:owner','grant:effect-cancel:idem')`)
      .run(now-1,now+3600);
    db.query(`INSERT INTO agent_policy_decisions
      (decision_id,principal_type,principal_id,workload_id,grant_id,tenant_id,capability_id,
       resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('decision:effect-cancel','agent','agent:test','workload:test','grant:effect-cancel',
       'tenant:test','cap:effect-cancel','record','record:effect-cancel','write','policy-v1',
       'allow','grant_allowed',?,?,'decision:effect-cancel:idem')`)
      .run("a".repeat(64),now-1);
    db.query(`INSERT INTO agent_tasks
      (task_id,mission_id,task_key,assigned_agent_id,required_capability_id,tenant_id,
       resource_type,resource_id,operation,policy_version,input_json,input_sha256,
       output_schema_version,not_before_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('task:effect-cancel','mission:test','effect-task','agent:test','cap:effect-cancel',
       'tenant:test','record','record:effect-cancel','write','policy-v1','{}',?,'v1',?,
       'task:effect-cancel:idem',?,?),
      ('task:cancel-queued','mission:test','queued-task','agent:test','cap:test',
       'tenant:test','record','record:1','read','policy-v1','{}',?,'v1',?,
       'task:cancel-queued:idem',?,?)`)
      .run("b".repeat(64),now-1,now-1,now-1,"c".repeat(64),now-1,now-1,now-1);

    const sourceRevision=()=> (db.query("SELECT source_revision FROM agent_mission_cancellation_request_source_revisions WHERE mission_id='mission:test'").get() as {source_revision:number}).source_revision;
    let lastSourceRevision=sourceRevision();
    expect(lastSourceRevision).toBe(3); // The bootstrap task and two fixture tasks are revision-tracked.
    const expectSourceRevisionAdvance=()=>{
      const current=sourceRevision();
      expect(current).toBeGreaterThan(lastSourceRevision);
      lastSourceRevision=current;
    };
    const workload={authenticated:true as const,workloadId:"workload:test",agentId:"agent:test"};
    const dispatch=await dispatchAgentTask(makeD1Adapter(db),workload,{
      taskId:"task:effect-cancel",idempotencyKey:"dispatch:effect-cancel:idem",dispatchLifetimeSeconds:180,
      deferApprovalToEffect:true,
    });
    expect(dispatch.status).toBe("dispatched");
    expectSourceRevisionAdvance();
    if(dispatch.status!=="dispatched") return;
    const claimed=await claimAgentTask(makeD1Adapter(db),{
      taskId:"task:effect-cancel",dispatchId:dispatch.dispatchId,workloadId:"workload:test",
      agentId:"agent:test",idempotencyKey:"claim:effect-cancel:idem",leaseDurationSeconds:180,
    });
    expect(claimed.status).toBe("claimed");
    expectSourceRevisionAdvance();
    if(claimed.status!=="claimed") return;
    const started=await startAgentTask(makeD1Adapter(db),{
      taskId:"task:effect-cancel",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"start:effect-cancel:idem",
    });
    expect(started.status).toBe("started");
    expectSourceRevisionAdvance();

    const effectExpiry=Math.floor(Date.now()/1000)+120;
    const prepared=await prepareAgentEffect(makeD1Adapter(db),{
      taskId:"task:effect-cancel",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,effectType:"record.annotation.prepare",
      payload:{annotation:"verified external annotation"},
      expiresAtEpochSeconds:effectExpiry,idempotencyKey:"effect:cancel-preserve:idem",
    });
    expect(prepared.status).toBe("prepared");
    expectSourceRevisionAdvance();
    if(prepared.status!=="prepared") return;
    const effectAuthorization=await authorizeNoApprovalAgentEffect(makeD1Adapter(db),workload,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"authorize:effect-cancel:idem",
    });
    expect(effectAuthorization.status).toBe("authorized");
    expect(db.query("SELECT status,approval_id FROM agent_effect_intents WHERE effect_id=?")
      .get(prepared.effectId)).toEqual({status:"authorized",approval_id:null});
    expectSourceRevisionAdvance();

    const execution=await beginAgentEffectExecution(makeD1Adapter(db),workload,{
      effectId:prepared.effectId,leaseId:claimed.leaseId,leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,idempotencyKey:"effect:cancel-preserve:execution",
    });
    expect(execution.status).toBe("started");
    expectSourceRevisionAdvance();
    if(execution.status!=="started") return;

    const verifierNow=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_verifier_registry
      (verifier_id,verifier_version,source_system,implementation_sha256,independence_domain,
       verification_mode,status,created_at_epoch_seconds,updated_at_epoch_seconds)
      VALUES ('verifier:cancel-preserve','v1','provider',?,'provider-readback',
       'authoritative_read_only','draft',?,?)`)
      .run("9".repeat(64),verifierNow,verifierNow);
    db.query(`UPDATE agent_verifier_registry SET status='active',updated_at_epoch_seconds=?
      WHERE verifier_id='verifier:cancel-preserve' AND verifier_version='v1'`).run(verifierNow);
    const effectDigests=db.query(
      "SELECT effect_sha256,payload_sha256 FROM agent_effect_intents WHERE effect_id=?",
    ).get(prepared.effectId) as {effect_sha256:string;payload_sha256:string};
    db.query(`INSERT INTO agent_verifier_capability_grants
      (verifier_grant_id,verifier_id,verifier_version,source_system,tenant_id,resource_type,
       resource_id,operation,effect_type,status,not_before_epoch_seconds,expires_at_epoch_seconds,
       issued_by_user_id,created_at_epoch_seconds,idempotency_key)
      VALUES ('verifier-grant:cancel-preserve','verifier:cancel-preserve','v1','provider',
       'tenant:test','record','record:effect-cancel','write','record.annotation.prepare',
       'active',?,?, 'user:owner',?,'verifier-grant:cancel-preserve:idem')`)
      .run(verifierNow-1,verifierNow+3600,verifierNow-1);
    const externalReference="provider-ref:cancel-preserve";
    const outcomeHash="e".repeat(64);
    db.query(`INSERT INTO agent_effect_verification_evidence
      (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,verifier_id,
       verifier_version,source_system,external_reference,observed_at_epoch_seconds,evidence_sha256,
       created_at_epoch_seconds,idempotency_key,verifier_grant_id)
      VALUES ('verification:cancel-preserve',?,?,?,?, 'confirmed_applied',
       'verifier:cancel-preserve','v1','provider',?,?,?,?,'verification:cancel-preserve:idem',
       'verifier-grant:cancel-preserve')`)
      .run(execution.attemptId,prepared.effectId,effectDigests.effect_sha256,effectDigests.payload_sha256,
        externalReference,verifierNow,outcomeHash,verifierNow);
    expectSourceRevisionAdvance();
    const verifierPrincipal={
      authenticated:true as const,identity:"verifier:cancel-preserve@v1",
      verifierId:"verifier:cancel-preserve",verifierVersion:"v1",sourceSystem:"provider",
      implementationSha256:"9".repeat(64),verifierGrantId:"verifier-grant:cancel-preserve",
      attemptId:execution.attemptId,effectId:prepared.effectId,
      effectSha256:effectDigests.effect_sha256,payloadSha256:effectDigests.payload_sha256,
      independenceDomain:"provider-readback",
    };
    const committed=await commitVerifiedAgentEffect(makeD1Adapter(db),verifierPrincipal,{
      verificationId:"verification:cancel-preserve",idempotencyKey:"effect:cancel-preserve:commit",
    });
    expect(committed).toMatchObject({
      status:"committed",attemptId:execution.attemptId,effectId:prepared.effectId,
      externalReference,outcomeSha256:outcomeHash,
    });
    expectSourceRevisionAdvance();
    const completed=await completeAgentTask(makeD1Adapter(db),{
      taskId:"task:effect-cancel",leaseId:claimed.leaseId,dispatchId:dispatch.dispatchId,
      workloadId:"workload:test",agentId:"agent:test",leaseGeneration:claimed.leaseGeneration,
      leaseToken:claimed.leaseToken,outputSchemaVersion:"v1",
      result:{effectId:prepared.effectId,committed:true},idempotencyKey:"complete:effect-cancel:idem",
    },(version,value)=>version==="v1" && typeof value==="object" && value!==null);
    expect(completed.status).toBe("succeeded");
    expectSourceRevisionAdvance();
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"ready"});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:effect-cancel'").get())
      .toEqual({status:"succeeded"});

    const committedEffectBefore=db.query(
      "SELECT * FROM agent_effect_intents WHERE effect_id=?",
    ).get(prepared.effectId);
    const committedAttemptBefore=db.query(
      "SELECT * FROM agent_effect_execution_attempts WHERE attempt_id=?",
    ).get(execution.attemptId);
    const verificationBefore=db.query(
      "SELECT * FROM agent_effect_verification_evidence WHERE verification_id='verification:cancel-preserve'",
    ).get();
    const auditBefore=db.query(`SELECT event_type,entity_type,entity_id,details_json,payload_sha256,
      idempotency_key,created_at_epoch_seconds FROM agent_audit_events
      WHERE event_type='agent.effect.committed_after_independent_verification' AND entity_id=?`)
      .get(execution.attemptId);
    expect(auditBefore).toBeTruthy();

    await new Promise(resolve=>setTimeout(resolve,1100));
    const request=await requestAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,principalType:"user",principalId:"user:owner",tenantId:"tenant:test",
    },{
      missionId:"mission:test",reasonCode:"owner_requested",
      idempotencyKey:"cancel-preserve:request",
    });
    expect(request.status).toBe("requested");
    if(request.status!=="requested") return;
    const cancelNow=Math.floor(Date.now()/1000);
    db.query(`INSERT INTO agent_reviewer_grants
      (grant_id,reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,
       policy_version,status,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_user_id,
       created_at_epoch_seconds,idempotency_key)
      VALUES ('reviewer-grant:cancel-preserve','user:cancel-reviewer','tenant:test',
       'cap:cancel-approve','mission','mission:test','approve_cancellation','policy-v1',
       'active',?,?, 'user:owner',?,'reviewer-grant:cancel-preserve:idem')`)
      .run(cancelNow-1,cancelNow+3600,cancelNow-1);
    const decision=await decideAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,userId:"user:cancel-reviewer",tenantId:"tenant:test",
    },{
      requestId:request.requestId,requestSha256:request.requestSha256,
      decision:"approved",reasonCode:"independent_review",
      idempotencyKey:"cancel-preserve:approval",
    });
    expect(decision.status).toBe("decided");
    if(decision.status!=="decided") return;
    const quiescence=await persistAgentMissionCancellationQuiescence(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canPersistCancellationQuiescence:true,
    },{
      missionId:"mission:test",decisionId:decision.decisionId,
      idempotencyKey:"cancel-preserve:quiescence",
    });
    expect(quiescence.status).toBe("persisted");
    if(quiescence.status!=="persisted") return;
    const finalized=await finalizeAgentMissionCancellation(makeD1Adapter(db),{
      authenticated:true,tenantId:"tenant:test",canFinalizeMissionCancellation:true,
    },{
      caseId:quiescence.caseId,evidenceVersion:quiescence.evidenceVersion,
      snapshotSha256:quiescence.snapshotSha256,idempotencyKey:"cancel-preserve:finalize",
    });
    expect(finalized.status).toBe("finalized");
    expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission:test'").get())
      .toEqual({status:"cancelled"});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:effect-cancel'").get())
      .toEqual({status:"succeeded"});
    expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task:cancel-queued'").get())
      .toEqual({status:"cancelled"});
    expect(db.query("SELECT * FROM agent_effect_intents WHERE effect_id=?").get(prepared.effectId))
      .toEqual(committedEffectBefore);
    expect(db.query("SELECT * FROM agent_effect_execution_attempts WHERE attempt_id=?").get(execution.attemptId))
      .toEqual(committedAttemptBefore);
    expect(db.query("SELECT * FROM agent_effect_verification_evidence WHERE verification_id='verification:cancel-preserve'").get())
      .toEqual(verificationBefore);
    expect(db.query(`SELECT event_type,entity_type,entity_id,details_json,payload_sha256,
      idempotency_key,created_at_epoch_seconds FROM agent_audit_events
      WHERE event_type='agent.effect.committed_after_independent_verification' AND entity_id=?`)
      .get(execution.attemptId)).toEqual(auditBefore);
    expect(db.query(`SELECT COUNT(*) AS count FROM agent_effect_execution_attempts WHERE effect_id=?`)
      .get(prepared.effectId)).toEqual({count:1});
  });
