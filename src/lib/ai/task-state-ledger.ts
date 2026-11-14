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

export function isValidAiTaskTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , , offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const hour = Number(hourText), minute = Number(minuteText), second = Number(secondText);
  const offsetHour = offsetHourText === undefined ? 0 : Number(offsetHourText);
  const offsetMinute = offsetMinuteText === undefined ? 0 : Number(offsetMinuteText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12
    && day >= 1 && day <= daysInMonth[month - 1]
    && hour <= 23 && minute <= 59 && second <= 59
    && offsetHour <= 23 && offsetMinute <= 59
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
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { ok: false, reason: "invalid_task" };
  }
  const candidate = safeInput as typeof input;
  const parsed = aiTaskEnvelopeSchema.safeParse(candidate.task);
  const actor = candidate.actor;
  if (!parsed.success || !isValidActor(actor) || !isValidAiTaskTimestamp(candidate.now)) {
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
      JSON.stringify(task), candidate.now, candidate.now,
    ),
    db.prepare(
      `INSERT INTO ai_task_state_events
        (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
       VALUES (?,?,0,NULL,'queued',?,?, 'task_created',?)`,
    ).bind(stableEventId(task.taskId, 0), task.taskId, actor.kind, actor.id, candidate.now),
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
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { ok: false, reason: "invalid_transition" };
  }
  const candidate = safeInput as typeof input;
  if (typeof candidate.taskId !== "string" || !candidate.taskId.trim()
    || !Number.isSafeInteger(candidate.expectedVersion) || candidate.expectedVersion < 0
    || !Number.isSafeInteger(candidate.expectedVersion + 1)
    || typeof candidate.reasonCode !== "string" || !candidate.reasonCode.trim()
    || candidate.reasonCode.length > 128
    || !isValidActor(candidate.actor) || !isValidAiTaskTimestamp(candidate.now)
    || (candidate.allowDeadlineTimeout !== undefined && typeof candidate.allowDeadlineTimeout !== "boolean")) {
    return { ok: false, reason: "invalid_transition" };
  }
  const deadlineTimeout = candidate.allowDeadlineTimeout === true
    && candidate.to === "timed_out"
    && (candidate.from === "queued" || candidate.from === "policy_checked");
  if (!canTransitionAiTask(candidate.from, candidate.to) && !deadlineTimeout) {
    return { ok: false, reason: "invalid_transition" };
  }

  const actor = candidate.actor;
  const nextVersion = candidate.expectedVersion + 1;
  try {
    const results = await db.batch([
      db.prepare(
        `UPDATE ai_task_runs
         SET state=?,version=?,updated_at=?
         WHERE task_id=? AND state=? AND version=?
           AND julianday(updated_at) <= julianday(?)`,
      ).bind(candidate.to, nextVersion, candidate.now, candidate.taskId, candidate.from, candidate.expectedVersion, candidate.now),
      db.prepare(
        `INSERT INTO ai_task_state_events
          (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
         SELECT ?,task_id,?, ?, ?, ?, ?, ?, ?
         FROM ai_task_runs
         WHERE task_id=? AND state=? AND version=?
         `
      ).bind(
        stableEventId(candidate.taskId, nextVersion), nextVersion,
        candidate.from, candidate.to, actor.kind, actor.id,
        candidate.reasonCode, candidate.now, candidate.taskId, candidate.to, nextVersion,
      ),
    ]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
      return { ok: false, reason: "state_conflict" };
    }
    return {
      ok: true, taskId: candidate.taskId, state: candidate.to,
      version: nextVersion, repeated: false,
    };
  } catch {
    return { ok: false, reason: "state_conflict" };
  }
}
