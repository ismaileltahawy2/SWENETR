import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { transitionAiTaskRun } from "./task-state-ledger";

type Database = Pick<D1Database, "prepare" | "batch">;

type PersistedTaskRow = {
  envelope_json: string;
  tenant_id: string;
  principal_kind: string;
  principal_id: string;
  state: string;
  version: number;
  result_json: string | null;
};

export type TimeoutUnfinishedAiTaskOutcome =
  | { timedOut: true; taskId: string; repeated: boolean }
  | { timedOut: false; reason:
      | "task_missing"
      | "invalid_task"
      | "scope_mismatch"
      | "result_already_persisted"
      | "not_expired"
      | "state_not_timeoutable"
      | "state_conflict" };

/**
 * Terminally expires only abandoned read/prepare tasks with no stored result.
 * Execute tasks are excluded because an in-flight side effect may be unknown.
 */
export async function timeoutUnfinishedAiTask(
  db: Database,
  input: { taskId: string; principalId: string; tenantId: string; now: string },
): Promise<TimeoutUnfinishedAiTaskOutcome> {
  let row: PersistedTaskRow | null;
  try {
    row = await db.prepare(
      `SELECT r.envelope_json,r.tenant_id,r.principal_kind,r.principal_id,
              r.state,r.version,x.result_json
       FROM ai_task_runs r
       LEFT JOIN ai_task_results x
         ON x.task_id=r.task_id AND x.tenant_id=r.tenant_id
       WHERE r.task_id=? AND r.tenant_id=?
         AND r.principal_kind='human' AND r.principal_id=?
       LIMIT 1`,
    ).bind(input.taskId, input.tenantId, input.principalId).first<PersistedTaskRow>();
  } catch {
    return { timedOut: false, reason: "task_missing" };
  }
  if (!row) return { timedOut: false, reason: "task_missing" };

  let rawTask: unknown;
  try { rawTask = JSON.parse(row.envelope_json); } catch {
    return { timedOut: false, reason: "invalid_task" };
  }
  const parsed = aiTaskEnvelopeSchema.safeParse(rawTask);
  if (!parsed.success || parsed.data.taskId !== input.taskId) {
    return { timedOut: false, reason: "invalid_task" };
  }
  const task = parsed.data;
  if (row.tenant_id !== input.tenantId || row.principal_kind !== "human"
    || row.principal_id !== input.principalId || task.principal.kind !== "human"
    || task.principal.id !== input.principalId || task.tenantId !== input.tenantId
    || (task.mode !== "read" && task.mode !== "prepare")) {
    return { timedOut: false, reason: "scope_mismatch" };
  }
  if (row.result_json) return { timedOut: false, reason: "result_already_persisted" };

  const isTimestamp = (value: unknown): value is string => typeof value === "string"
    && /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value));
  const now = isTimestamp(input.now) ? Date.parse(input.now) : Number.NaN;
  const expiresAt = isTimestamp(task.expiresAt) ? Date.parse(task.expiresAt) : Number.NaN;
  if (!Number.isFinite(now) || !Number.isFinite(expiresAt) || now < expiresAt) {
    return { timedOut: false, reason: "not_expired" };
  }
  if (row.state === "timed_out") {
    return { timedOut: true, taskId: task.taskId, repeated: true };
  }
  if (row.state !== "queued" && row.state !== "policy_checked" && row.state !== "dispatched") {
    return { timedOut: false, reason: "state_not_timeoutable" };
  }

  const transition = await transitionAiTaskRun(db, {
    taskId: task.taskId,
    from: row.state,
    to: "timed_out",
    expectedVersion: row.version,
    actor: { kind: "system", id: "swenetr-ai-task-timeout" },
    reasonCode: "task_deadline_expired_without_result",
    now: input.now,
    allowDeadlineTimeout: true,
  });
  if (transition.ok) {
    return { timedOut: true, taskId: task.taskId, repeated: false };
  }

  try {
    const latest = await db.prepare(
      "SELECT state FROM ai_task_runs WHERE task_id=? AND tenant_id=? LIMIT 1",
    ).bind(input.taskId, input.tenantId).first<{ state: string }>();
    if (latest?.state === "timed_out") {
      return { timedOut: true, taskId: task.taskId, repeated: true };
    }
  } catch {
    // Preserve the conflict result.
  }
  return { timedOut: false, reason: "state_conflict" };
}
