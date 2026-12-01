export type MissionChildIdempotencyIdentity = {
  taskId: string;
  agentId: string;
  attempt: number;
};

export type MissionChildIdempotencyContract = {
  readonly key: string;
  readonly taskId: string;
  readonly agentId: string;
  readonly attempt: number;
  readonly guarantee: "stable_per_task_agent_attempt";
  readonly retryPolicy: "forbidden_without_idempotent_handler_or_transactional_effect_receipt";
};

/**
 * Stable key for an individual agent attempt. Reconstructing the same tuple
 * yields the same key across worker restarts; a new attempt gets a new key.
 * This is metadata only and does not imply that a handler is safe to retry.
 */
export function createMissionChildIdempotencyContract(
  input: MissionChildIdempotencyIdentity,
): MissionChildIdempotencyContract | null {
  if (!input || typeof input !== "object" ||
      typeof input.taskId !== "string" || !input.taskId.trim() || input.taskId.length > 128 ||
      typeof input.agentId !== "string" || !input.agentId.trim() || input.agentId.length > 128 ||
      !Number.isSafeInteger(input.attempt) || input.attempt < 1) {
    return null;
  }
  const key = [
    "swenetr",
    "mission-child",
    "v1",
    encodeURIComponent(input.taskId),
    encodeURIComponent(input.agentId),
    String(input.attempt),
  ].join(":");
  return Object.freeze({
    key,
    taskId: input.taskId,
    agentId: input.agentId,
    attempt: input.attempt,
    guarantee: "stable_per_task_agent_attempt",
    retryPolicy: "forbidden_without_idempotent_handler_or_transactional_effect_receipt",
  });
}
