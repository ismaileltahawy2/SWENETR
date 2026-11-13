import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema, canTransitionAiTask, type AiTaskState } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

type Database = Pick<D1Database, "prepare" | "batch">;
type Actor = { kind: "human" | "system" | "agent"; id: string };

export type TaskLedgerResult =
  | { ok: true; taskId: string; state: AiTaskState; version: number; repeated: boolean }
  | { ok: false; reason: "invalid_task" | "task_conflict" | "invalid_transition" | "state_conflict" };

function stableEventId(taskId: string, version: number): string {
  return `ai-task-event:${taskId}:${version}`;
}

function isValidActor(actor: unknown): actor is Actor {
  if (!actor || typeof actor !== "object") return false;
  const candidate = actor as Record<string, unknown>;
  return (candidate.kind === "human" || candidate.kind === "system" || candidate.kind === "agent")
    && typeof candidate.id === "string"
    && candidate.id.trim().length > 0
    && candidate.id.length <= 128;
}

function isValidTimestamp(value: unknown): value is string {
  return typeof value === "string"
    && /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value));
}

/**
 * Persists an immutable task envelope and its initial queued event.
 * This records workflow state only; it does not authorize or dispatch work.
 */
export async function createAiTaskRun(
  db: Database,
  input: { task: unknown; now: string; actor: Actor },
): Promise<TaskLedgerResult> {
  const parsed = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input.task));
  const actor = snapshotPlainData(input.actor);
  if (!parsed.success || !isValidActor(actor) || !isValidTimestamp(input.now)) {
    return { ok: false, reason: "invalid_task" };
  }
  const task = parsed.data;

  const statements = [
    db.prepare(
      `INSERT INTO ai_task_runs
        (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
         approval_ref,envelope_json,state,version,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?, 'queued',0,?,?)`,
    ).bind(
      task.taskId, task.tenantId, task.principal.kind, task.principal.id,
      task.mode, task.idempotencyKey ?? null, task.approvalRef ?? null,
      JSON.stringify(task), input.now, input.now,
    ),
    db.prepare(
      `INSERT INTO ai_task_state_events
        (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
       VALUES (?,?,0,NULL,'queued',?,?, 'task_created',?)`,
    ).bind(stableEventId(task.taskId, 0), task.taskId, actor.kind, actor.id, input.now),
  ];
  try {
    const results = await db.batch(statements);
    if (results[0]?.meta.changes !== 1) return { ok: false, reason: "task_conflict" };
    return { ok: true, taskId: task.taskId, state: "queued", version: 0, repeated: false };
  } catch {
    return { ok: false, reason: "task_conflict" };
  }
}

/**
 * Performs an optimistic, database-atomic state transition and appends its event.
 * The expected version is mandatory so stale workers cannot overwrite newer state.
 */
export async function transitionAiTaskRun(
  db: Database,
  input: {
    taskId: string;
    from: AiTaskState;
    to: AiTaskState;
    expectedVersion: number;
    actor: Actor;
    reasonCode: string;
    now: string;
    allowDeadlineTimeout?: boolean;
  },
): Promise<TaskLedgerResult> {
  if (typeof input.taskId !== "string" || !input.taskId.trim()
    || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0
    || !Number.isSafeInteger(input.expectedVersion + 1)
    || typeof input.reasonCode !== "string" || !input.reasonCode.trim()
    || input.reasonCode.length > 128
    || !isValidActor(snapshotPlainData(input.actor)) || !isValidTimestamp(input.now)
    || (input.allowDeadlineTimeout !== undefined && typeof input.allowDeadlineTimeout !== "boolean")) {
    return { ok: false, reason: "invalid_transition" };
  }
  const deadlineTimeout = input.allowDeadlineTimeout === true
    && input.to === "timed_out"
    && (input.from === "queued" || input.from === "policy_checked");
  if (!canTransitionAiTask(input.from, input.to) && !deadlineTimeout) {
    return { ok: false, reason: "invalid_transition" };
  }

  const actor = snapshotPlainData(input.actor) as Actor;
  const nextVersion = input.expectedVersion + 1;
  try {
    const results = await db.batch([
      db.prepare(
        `UPDATE ai_task_runs
         SET state=?,version=?,updated_at=?
         WHERE task_id=? AND state=? AND version=?`,
      ).bind(input.to, nextVersion, input.now, input.taskId, input.from, input.expectedVersion),
      db.prepare(
        `INSERT INTO ai_task_state_events
          (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
         SELECT ?,task_id,?, ?, ?, ?, ?, ?, ?
         FROM ai_task_runs
         WHERE task_id=? AND state=? AND version=?
         ON CONFLICT(task_id,version) DO NOTHING`,
      ).bind(
        stableEventId(input.taskId, nextVersion), nextVersion,
        input.from, input.to, actor.kind, actor.id,
        input.reasonCode, input.now, input.taskId, input.to, nextVersion,
      ),
    ]);
    if (results[0]?.meta.changes !== 1) {
      return { ok: false, reason: "state_conflict" };
    }
    if (results[1]?.meta.changes !== 1) {
      return { ok: false, reason: "state_conflict" };
    }
    return {
      ok: true, taskId: input.taskId, state: input.to,
      version: nextVersion, repeated: false,
    };
  } catch {
    return { ok: false, reason: "state_conflict" };
  }
}
