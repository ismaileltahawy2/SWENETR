import { aiTaskEnvelopeSchema } from "./task-contract";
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
  const requested = aiTaskEnvelopeSchema.safeParse(input.requestedTask);
  const stored = aiTaskEnvelopeSchema.safeParse(input.storedTask);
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
