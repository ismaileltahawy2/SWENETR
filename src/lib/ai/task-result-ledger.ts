import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiTaskResult, type AiTaskResultDecision } from "./task-result-contract";

type Database = Pick<D1Database, "prepare">;

export type PersistAiTaskResultOutcome =
  | { persisted: true; taskId: string; repeated: false }
  | { persisted: false; reason: "invalid_task" | "result_rejected"; decision?: AiTaskResultDecision }
  | { persisted: false; reason: "task_missing_or_scope_mismatch" | "result_already_persisted" };

/**
 * Stores one validated result for an existing read/prepare task.
 * The database trigger independently rechecks task identity, tenant and every
 * evidence resource against the immutable persisted task envelope.
 */
export async function persistAiTaskResult(
  db: Database,
  input: { task: unknown; result: unknown },
): Promise<PersistAiTaskResultOutcome> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { persisted: false, reason: "invalid_task" };
  }
  const candidate = safeInput as { task?: unknown; result?: unknown };
  const parsedTask = aiTaskEnvelopeSchema.safeParse(candidate.task);
  if (!parsedTask.success || candidate.result === undefined) {
    return { persisted: false, reason: "invalid_task" };
  }

  const decision = validateAiTaskResult(parsedTask.data, candidate.result);
  if (!decision.accepted) {
    return { persisted: false, reason: "result_rejected", decision };
  }

  try {
    const result = await db.prepare(
      `INSERT INTO ai_task_results (task_id,tenant_id,status,result_json,produced_at)
       VALUES (?,?,?,?,?)
       ON CONFLICT(task_id) DO NOTHING`,
    ).bind(
      decision.result.taskId,
      decision.result.tenantId,
      decision.result.status,
      JSON.stringify(decision.result),
      decision.result.producedAt,
    ).run();

    if (result.meta.changes !== 1) {
      return { persisted: false, reason: "result_already_persisted" };
    }
    return { persisted: true, taskId: decision.result.taskId, repeated: false };
  } catch {
    return { persisted: false, reason: "task_missing_or_scope_mismatch" };
  }
}
