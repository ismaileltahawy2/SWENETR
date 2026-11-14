import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";
import { transitionAiTaskRun } from "./task-state-ledger";

type Database = Pick<D1Database, "prepare" | "batch">;

function isValidRecoveryTimestamp(value: unknown): value is string {
  return typeof value === "string"
    && /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value));
}

type PersistedTaskResultRow = {
  envelope_json: string;
  result_json: string | null;
  tenant_id: string;
  principal_kind: string;
  principal_id: string;
  state: string;
  version: number;
};

export type RecoverPersistedAiTaskCompletionOutcome =
  | { recovered: true; task: AiTaskEnvelope; result: AiTaskResult; state: "succeeded" }
  | { recovered: false; reason:
      | "task_missing"
      | "invalid_persisted_task"
      | "request_mismatch"
      | "result_missing_or_invalid"
      | "state_not_recoverable"
      | "state_conflict" };

async function loadTaskResult(
  db: Database,
  taskId: string,
  tenantId: string,
  principalId: string,
): Promise<PersistedTaskResultRow | null> {
  return db.prepare(
    `SELECT r.envelope_json,r.tenant_id,r.principal_kind,r.principal_id,
            r.state,r.version,x.result_json
     FROM ai_task_runs r
     LEFT JOIN ai_task_results x
       ON x.task_id=r.task_id AND x.tenant_id=r.tenant_id
     WHERE r.task_id=? AND r.tenant_id=?
       AND r.principal_kind='human' AND r.principal_id=?
     LIMIT 1`,
  ).bind(taskId, tenantId, principalId).first<PersistedTaskResultRow>();
}

/**
 * Repairs only the final state transition for an already-persisted read or
 * prepare result. It never calls the commerce adapter or repeats the work.
 */
export async function recoverPersistedAiTaskCompletion(
  db: Database,
  input: {
    taskId: string;
    request: {
      idempotencyKey: string;
      capabilityId: string;
      principalId: string;
      tenantId: string;
      resourceId?: string;
      mode: "read" | "prepare";
    };
    now: string;
  },
): Promise<RecoverPersistedAiTaskCompletionOutcome> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { recovered: false, reason: "request_mismatch" };
  }
  const requestInput = safeInput as typeof input;
  if (typeof requestInput.taskId !== "string" || !requestInput.taskId.trim()
    || !isValidRecoveryTimestamp(requestInput.now)
    || !requestInput.request || typeof requestInput.request !== "object"
    || Array.isArray(requestInput.request)
    || typeof requestInput.request.idempotencyKey !== "string"
    || typeof requestInput.request.capabilityId !== "string"
    || typeof requestInput.request.principalId !== "string"
    || typeof requestInput.request.tenantId !== "string"
    || (requestInput.request.mode !== "read" && requestInput.request.mode !== "prepare")
    || (requestInput.request.resourceId !== undefined
      && typeof requestInput.request.resourceId !== "string")) {
    return { recovered: false, reason: "request_mismatch" };
  }
  let row: PersistedTaskResultRow | null;
  try {
    row = await loadTaskResult(
      db, requestInput.taskId, requestInput.request.tenantId, requestInput.request.principalId,
    );
  } catch {
    return { recovered: false, reason: "task_missing" };
  }
  if (!row) return { recovered: false, reason: "task_missing" };

  let rawTask: unknown;
  let rawResult: unknown;
  try {
    rawTask = JSON.parse(row.envelope_json);
    if (!row.result_json) return { recovered: false, reason: "result_missing_or_invalid" };
    rawResult = JSON.parse(row.result_json);
  } catch {
    return { recovered: false, reason: "invalid_persisted_task" };
  }

  const parsedTask = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(rawTask));
  if (!parsedTask.success || parsedTask.data.taskId !== requestInput.taskId) {
    return { recovered: false, reason: "invalid_persisted_task" };
  }
  const task = parsedTask.data;
  const requiresResourceId = requestInput.request.capabilityId === "orders.customer.timeline.read-own"
    || requestInput.request.capabilityId === "orders.merchant.timeline.read-own";
  if (row.tenant_id !== requestInput.request.tenantId
    || row.principal_kind !== "human"
    || row.principal_id !== requestInput.request.principalId
    || task.principal.kind !== "human"
    || task.principal.id !== requestInput.request.principalId
    || task.tenantId !== requestInput.request.tenantId
    || task.resourceScope.length !== 1
    || (requiresResourceId && !requestInput.request.resourceId?.trim())
    || (!requiresResourceId && requestInput.request.resourceId !== undefined)
    || (requestInput.request.resourceId !== undefined && task.resourceScope[0].id !== requestInput.request.resourceId)
    || task.mode !== requestInput.request.mode
    || task.idempotencyKey !== requestInput.request.idempotencyKey
    || task.capabilityIds.length !== 1
    || task.capabilityIds[0] !== requestInput.request.capabilityId
    || task.intent !== requestInput.request.capabilityId) {
    return { recovered: false, reason: "request_mismatch" };
  }

  const validated = validateAiTaskResult(task, rawResult);
  if (!validated.accepted
    || (task.mode === "read" && (
      validated.result.status !== "completed" || validated.result.output === undefined
    ))
    || (task.mode === "prepare" && (
      validated.result.status !== "needs_input" || validated.result.output !== undefined
    ))) {
    return { recovered: false, reason: "result_missing_or_invalid" };
  }

  let state = row.state;
  let version = row.version;
  if (state === "succeeded") {
    return { recovered: true, task, result: validated.result, state: "succeeded" };
  }
  if (state !== "policy_checked" && state !== "dispatched") {
    return { recovered: false, reason: "state_not_recoverable" };
  }

  if (state === "policy_checked") {
    const dispatched = await transitionAiTaskRun(db, {
      taskId: task.taskId,
      from: "policy_checked",
      to: "dispatched",
      expectedVersion: version,
      actor: { kind: "system", id: "swenetr-ai-result-recovery" },
      reasonCode: "persisted_result_recovery_dispatched",
      now: requestInput.now,
    });
    if (dispatched.ok) {
      state = "dispatched";
      version = dispatched.version;
    } else {
      try {
        row = await loadTaskResult(
          db, requestInput.taskId, requestInput.request.tenantId, requestInput.request.principalId,
        );
      } catch {
        return { recovered: false, reason: "state_conflict" };
      }
      if (!row) return { recovered: false, reason: "task_missing" };
      state = row.state;
      version = row.version;
      if (state === "succeeded") {
        return { recovered: true, task, result: validated.result, state: "succeeded" };
      }
      if (state !== "dispatched") return { recovered: false, reason: "state_conflict" };
    }
  }

  const succeeded = await transitionAiTaskRun(db, {
    taskId: task.taskId,
    from: "dispatched",
    to: "succeeded",
    expectedVersion: version,
    actor: { kind: "system", id: "swenetr-ai-result-recovery" },
    reasonCode: "persisted_result_recovery_succeeded",
    now: requestInput.now,
  });
  if (succeeded.ok) {
    return { recovered: true, task, result: validated.result, state: "succeeded" };
  }

  try {
    row = await loadTaskResult(
      db, requestInput.taskId, requestInput.request.tenantId, requestInput.request.principalId,
    );
  } catch {
    return { recovered: false, reason: "state_conflict" };
  }
  if (row?.state === "succeeded") {
    return { recovered: true, task, result: validated.result, state: "succeeded" };
  }
  return { recovered: false, reason: "state_conflict" };
}
