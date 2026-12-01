import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiExecutionPlan, type ExecutionPlanDecision } from "./execution-plan-contract";

type Database = Pick<D1Database, "prepare">;
type PersistedTaskRow = { envelope_json: string };

export type PersistAiExecutionPlanOutcome =
  | { persisted: true; planId: string; taskId: string; dispatchable: false }
  | { persisted: false; reason: "task_missing" | "invalid_persisted_task" | "plan_rejected"; decision?: ExecutionPlanDecision }
  | { persisted: false; reason: "plan_already_persisted" };

/**
 * Loads the immutable task envelope from the database and persists one
 * declarative plan. No caller-provided task envelope is trusted.
 */
export async function persistAiExecutionPlan(
  db: Database,
  input: { taskId: string; plan: unknown },
): Promise<PersistAiExecutionPlanOutcome> {
  let row: PersistedTaskRow | null;
  try {
    row = await db.prepare(
      "SELECT envelope_json FROM ai_task_runs WHERE task_id=? LIMIT 1",
    ).bind(input.taskId).first<PersistedTaskRow>();
  } catch {
    return { persisted: false, reason: "task_missing" };
  }
  if (!row) return { persisted: false, reason: "task_missing" };

  let rawTask: unknown;
  try {
    rawTask = JSON.parse(row.envelope_json);
  } catch {
    return { persisted: false, reason: "invalid_persisted_task" };
  }
  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(rawTask));
  if (!parsedTask.success || parsedTask.data.taskId !== input.taskId) {
    return { persisted: false, reason: "invalid_persisted_task" };
  }

  const decision = await validateAiExecutionPlan(parsedTask.data, input.plan);
  if (!decision.accepted) {
    return { persisted: false, reason: "plan_rejected", decision };
  }

  try {
    const result = await db.prepare(
      `INSERT INTO ai_task_execution_plans
        (plan_id,task_id,tenant_id,policy_version,plan_digest,plan_json,created_at)
       VALUES (?,?,?,?,?,?,?)
       ON CONFLICT DO NOTHING`,
    ).bind(
      decision.plan.planId,
      decision.plan.taskId,
      decision.plan.tenantId,
      decision.plan.policyVersion,
      decision.plan.planDigest,
      JSON.stringify(decision.plan),
      decision.plan.createdAt,
    ).run();
    if (result.meta.changes !== 1) {
      return { persisted: false, reason: "plan_already_persisted" };
    }
    return {
      persisted: true,
      planId: decision.plan.planId,
      taskId: decision.plan.taskId,
      dispatchable: false,
    };
  } catch {
    return {
      persisted: false,
      reason: "plan_rejected",
      decision: { accepted: false, reason: "invalid_plan" },
    };
  }
}
