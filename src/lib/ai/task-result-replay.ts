import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";

export type AiTaskReplayDecision =
  | { replayed: true; result: AiTaskResult }
  | { replayed: false; reason: "invalid_task" | "task_scope_mismatch" | "task_mismatch" | "task_in_progress" | "result_not_replayable" };

function snapshotInput<T>(input: unknown): T | null {
  const value = snapshotPlainData(input);
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as T
    : null;
}

/**
 * Allows a retry to return only the exact completed task's persisted read output.
 * This helper never creates, dispatches, or reruns a task.
 */
export function evaluateAiTaskResultReplay(input: {
  requestedTask: unknown;
  storedTask: unknown;
  storedResult: unknown;
  state: string;
  principalId: string;
  tenantId: string;
}): AiTaskReplayDecision {
  const safe = snapshotInput<typeof input>(input);
  if (!safe || typeof safe.state !== "string"
    || typeof safe.principalId !== "string" || typeof safe.tenantId !== "string") {
    return { replayed: false, reason: "invalid_task" };
  }
  const requested = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(safe.requestedTask));
  const stored = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(safe.storedTask));
  if (!requested.success || !stored.success) {
    return { replayed: false, reason: "invalid_task" };
  }

  const requestedTask = requested.data;
  const storedTask = stored.data;
  if (requestedTask.principal.kind !== "human"
    || storedTask.principal.kind !== "human"
    || requestedTask.principal.id !== safe.principalId
    || storedTask.principal.id !== safe.principalId
    || requestedTask.tenantId !== safe.tenantId
    || storedTask.tenantId !== safe.tenantId) {
    return { replayed: false, reason: "task_scope_mismatch" };
  }

  if (JSON.stringify(requestedTask) !== JSON.stringify(storedTask)) {
    return { replayed: false, reason: "task_mismatch" };
  }
  if (safe.state !== "succeeded") {
    return { replayed: false, reason: "task_in_progress" };
  }

  const result = validateAiTaskResult(storedTask, safe.storedResult);
  if (!result.accepted || result.result.output === undefined) {
    return { replayed: false, reason: "result_not_replayable" };
  }
  return { replayed: true, result: result.result };
}

export type AiTaskIdempotencyReplayDecision =
  | { replayed: true; result: AiTaskResult; taskId: string }
  | { replayed: false; reason: "invalid_request" | "idempotency_scope_mismatch" | "capability_mismatch" | "result_not_replayable" };

/**
 * Resolves a retry by its stable request key. The capability and authenticated
 * principal/tenant identify collection reads; resource-scoped reads also bind
 * the exact requested resource ID so a key cannot replay another order.
 */
export function evaluateAiTaskIdempotencyReplay(input: {
  request: {
    idempotencyKey: string;
    capabilityId: string;
    principalId: string;
    tenantId: string;
    resourceId?: string;
  };
  storedTask: unknown;
  storedResult: unknown;
  state: string;
}): AiTaskIdempotencyReplayDecision {
  const safe = snapshotInput<typeof input>(input);
  if (!safe || !safe.request || typeof safe.request !== "object"
    || Array.isArray(safe.request)
    || typeof safe.request.idempotencyKey !== "string"
    || typeof safe.request.capabilityId !== "string"
    || typeof safe.request.principalId !== "string"
    || typeof safe.request.tenantId !== "string"
    || (safe.request.resourceId !== undefined && typeof safe.request.resourceId !== "string")
    || typeof safe.state !== "string"
    || !safe.request.idempotencyKey.trim() || !safe.request.capabilityId.trim()) {
    return { replayed: false, reason: "invalid_request" };
  }
  const stored = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(safe.storedTask));
  if (!stored.success) return { replayed: false, reason: "invalid_request" };
  const task = stored.data;
  if (task.idempotencyKey !== safe.request.idempotencyKey
    || task.principal.kind !== "human"
    || task.principal.id !== safe.request.principalId
    || task.tenantId !== safe.request.tenantId) {
    return { replayed: false, reason: "idempotency_scope_mismatch" };
  }
  const requiresResourceId = safe.request.capabilityId === "orders.customer.timeline.read-own"
    || safe.request.capabilityId === "orders.merchant.timeline.read-own";
  if (task.resourceScope.length !== 1
    || (requiresResourceId && !safe.request.resourceId?.trim())
    || (!requiresResourceId && safe.request.resourceId !== undefined)
    || (safe.request.resourceId !== undefined && task.resourceScope[0].id !== safe.request.resourceId)
    || task.mode !== "read" || task.capabilityIds.length !== 1
    || task.capabilityIds[0] !== safe.request.capabilityId
    || task.intent !== safe.request.capabilityId) {
    return { replayed: false, reason: "capability_mismatch" };
  }
  const replay = evaluateAiTaskResultReplay({
    requestedTask: task,
    storedTask: task,
    storedResult: safe.storedResult,
    state: safe.state,
    principalId: safe.request.principalId,
    tenantId: safe.request.tenantId,
  });
  if (!replay.replayed) {
    return { replayed: false, reason: "result_not_replayable" };
  }
  return { replayed: true, result: replay.result, taskId: task.taskId };
}

export type AiTaskPrepareReplayDecision =
  | { replayed: true; taskId: string; result: AiTaskResult }
  | { replayed: false; reason: "invalid_request" | "idempotency_scope_mismatch" | "capability_mismatch" | "result_not_replayable" };

/** Replay a completed metadata-only prepare task without rerunning preparation. */
export function evaluateAiTaskPrepareReplay(input: {
  request: {
    idempotencyKey: string;
    capabilityId: string;
    principalId: string;
    tenantId: string;
  };
  storedTask: unknown;
  storedResult: unknown;
  state: string;
}): AiTaskPrepareReplayDecision {
  const safe = snapshotInput<typeof input>(input);
  if (!safe || !safe.request || typeof safe.request !== "object"
    || Array.isArray(safe.request)
    || typeof safe.request.idempotencyKey !== "string"
    || typeof safe.request.capabilityId !== "string"
    || typeof safe.request.principalId !== "string"
    || typeof safe.request.tenantId !== "string"
    || typeof safe.state !== "string"
    || !safe.request.idempotencyKey.trim() || !safe.request.capabilityId.trim()) {
    return { replayed: false, reason: "invalid_request" };
  }
  const stored = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(safe.storedTask));
  if (!stored.success) return { replayed: false, reason: "invalid_request" };
  const task = stored.data;
  if (task.idempotencyKey !== safe.request.idempotencyKey
    || task.principal.kind !== "human"
    || task.principal.id !== safe.request.principalId
    || task.tenantId !== safe.request.tenantId) {
    return { replayed: false, reason: "idempotency_scope_mismatch" };
  }
  if (task.mode !== "prepare" || task.capabilityIds.length !== 1
    || task.capabilityIds[0] !== safe.request.capabilityId
    || task.intent !== safe.request.capabilityId) {
    return { replayed: false, reason: "capability_mismatch" };
  }
  if (safe.state !== "succeeded") {
    return { replayed: false, reason: "result_not_replayable" };
  }
  const result = validateAiTaskResult(task, safe.storedResult);
  if (!result.accepted || result.result.output !== undefined
    || result.result.status !== "needs_input"
    || result.result.sideEffectsPerformed !== false) {
    return { replayed: false, reason: "result_not_replayable" };
  }
  return { replayed: true, taskId: task.taskId, result: result.result };
}
