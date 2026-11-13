import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";

export type AiTaskReplayDecision =
  | { replayed: true; result: AiTaskResult }
  | { replayed: false; reason: "invalid_task" | "task_scope_mismatch" | "task_mismatch" | "task_in_progress" | "result_not_replayable" };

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
  const requested = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input.requestedTask));
  const stored = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input.storedTask));
  if (!requested.success || !stored.success) {
    return { replayed: false, reason: "invalid_task" };
  }

  const requestedTask = requested.data;
  const storedTask = stored.data;
  if (requestedTask.principal.kind !== "human"
    || storedTask.principal.kind !== "human"
    || requestedTask.principal.id !== input.principalId
    || storedTask.principal.id !== input.principalId
    || requestedTask.tenantId !== input.tenantId
    || storedTask.tenantId !== input.tenantId) {
    return { replayed: false, reason: "task_scope_mismatch" };
  }

  if (JSON.stringify(requestedTask) !== JSON.stringify(storedTask)) {
    return { replayed: false, reason: "task_mismatch" };
  }
  if (input.state !== "succeeded") {
    return { replayed: false, reason: "task_in_progress" };
  }

  const result = validateAiTaskResult(storedTask, input.storedResult);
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
  const stored = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input.storedTask));
  if (!stored.success || !input.request.idempotencyKey.trim()
    || !input.request.capabilityId.trim()) {
    return { replayed: false, reason: "invalid_request" };
  }
  const task = stored.data;
  if (task.idempotencyKey !== input.request.idempotencyKey
    || task.principal.kind !== "human"
    || task.principal.id !== input.request.principalId
    || task.tenantId !== input.request.tenantId) {
    return { replayed: false, reason: "idempotency_scope_mismatch" };
  }
  const requiresResourceId = input.request.capabilityId === "orders.customer.timeline.read-own"
    || input.request.capabilityId === "orders.merchant.timeline.read-own";
  if (task.resourceScope.length !== 1
    || (requiresResourceId && !input.request.resourceId?.trim())
    || (!requiresResourceId && input.request.resourceId !== undefined)
    || (input.request.resourceId !== undefined && task.resourceScope[0].id !== input.request.resourceId)
    || task.mode !== "read" || task.capabilityIds.length !== 1
    || task.capabilityIds[0] !== input.request.capabilityId
    || task.intent !== input.request.capabilityId) {
    return { replayed: false, reason: "capability_mismatch" };
  }
  const replay = evaluateAiTaskResultReplay({
    requestedTask: task,
    storedTask: task,
    storedResult: input.storedResult,
    state: input.state,
    principalId: input.request.principalId,
    tenantId: input.request.tenantId,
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
  const stored = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input.storedTask));
  if (!stored.success || !input.request.idempotencyKey.trim()
    || !input.request.capabilityId.trim()) {
    return { replayed: false, reason: "invalid_request" };
  }
  const task = stored.data;
  if (task.idempotencyKey !== input.request.idempotencyKey
    || task.principal.kind !== "human"
    || task.principal.id !== input.request.principalId
    || task.tenantId !== input.request.tenantId) {
    return { replayed: false, reason: "idempotency_scope_mismatch" };
  }
  if (task.mode !== "prepare" || task.capabilityIds.length !== 1
    || task.capabilityIds[0] !== input.request.capabilityId
    || task.intent !== input.request.capabilityId) {
    return { replayed: false, reason: "capability_mismatch" };
  }
  if (input.state !== "succeeded") {
    return { replayed: false, reason: "result_not_replayable" };
  }
  const result = validateAiTaskResult(task, input.storedResult);
  if (!result.accepted || result.result.output !== undefined
    || result.result.status !== "needs_input"
    || result.result.sideEffectsPerformed !== false) {
    return { replayed: false, reason: "result_not_replayable" };
  }
  return { replayed: true, taskId: task.taskId, result: result.result };
}
