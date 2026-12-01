import { z } from "zod";
import { isValidAiTaskTimestamp } from "./task-timestamp";

const boundedId = z.string().trim().min(1).max(128);
const isoTimestamp = z.string().refine(isValidAiTaskTimestamp, "Expected a valid timezone-qualified ISO timestamp.");

export const taskPrincipalSchema = z.object({
  kind: z.enum(["human", "system", "agent"]),
  id: boundedId,
}).strict();

export const taskResourceSchema = z.object({
  type: boundedId,
  id: boundedId,
  tenantId: boundedId,
  expectedVersion: z.string().trim().min(1).max(128).optional(),
}).strict();

export const aiTaskEnvelopeSchema = z.object({
  schemaVersion: z.literal(1),
  taskId: z.string().uuid(),
  parentTaskId: z.string().uuid().nullable(),
  principal: taskPrincipalSchema,
  tenantId: boundedId,
  intent: z.string().trim().min(1).max(160),
  mode: z.enum(["read", "prepare", "execute"]),
  resourceScope: z.array(taskResourceSchema).min(1).max(50),
  capabilityIds: z.array(boundedId).min(1).max(30),
  policyVersion: boundedId,
  correlationId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(8).max(160).optional(),
  approvalRef: boundedId.optional(),
  createdAt: isoTimestamp,
  expiresAt: isoTimestamp,
}).strict().superRefine((task, context) => {
  if (Date.parse(task.expiresAt) <= Date.parse(task.createdAt)) {
    context.addIssue({
      code: "custom",
      path: ["expiresAt"],
      message: "Task expiry must be later than creation",
    });
  }
  if (task.mode === "execute" && !task.idempotencyKey) {
    context.addIssue({
      code: "custom",
      path: ["idempotencyKey"],
      message: "Execution tasks require a stable idempotency key",
    });
  }
  if (task.mode === "execute" && !task.approvalRef) {
    context.addIssue({
      code: "custom",
      path: ["approvalRef"],
      message: "Execution tasks require an approval reference",
    });
  }
  if (new Set(task.capabilityIds).size !== task.capabilityIds.length) {
    context.addIssue({
      code: "custom",
      path: ["capabilityIds"],
      message: "A task cannot declare the same capability more than once",
    });
  }
  const resourceKeys = task.resourceScope.map((resource) => JSON.stringify([resource.type, resource.id]));
  if (new Set(resourceKeys).size !== resourceKeys.length) {
    context.addIssue({
      code: "custom",
      path: ["resourceScope"],
      message: "A task cannot declare the same resource more than once",
    });
  }
  if (task.resourceScope.some((resource) => resource.tenantId !== task.tenantId)) {
    context.addIssue({
      code: "custom",
      path: ["resourceScope"],
      message: "Every resource must belong to the task tenant",
    });
  }
});

export type AiTaskEnvelope = z.infer<typeof aiTaskEnvelopeSchema>;

export const agentDelegationEnvelopeSchema = z.object({
  schemaVersion: z.literal(1),
  parentTaskId: z.string().uuid(),
  delegatedByAgentId: boundedId,
  delegateAgentId: boundedId,
  tenantId: boundedId,
  resourceIds: z.array(boundedId).min(1).max(50),
  capabilityIds: z.array(boundedId).min(1).max(30),
  expiresAt: isoTimestamp,
  revocationRef: boundedId,
}).strict().superRefine((delegation, context) => {
  if (delegation.delegatedByAgentId === delegation.delegateAgentId) {
    context.addIssue({
      code: "custom",
      path: ["delegateAgentId"],
      message: "An agent cannot delegate a task to itself",
    });
  }
  if (new Set(delegation.resourceIds).size !== delegation.resourceIds.length) {
    context.addIssue({
      code: "custom",
      path: ["resourceIds"],
      message: "A delegation cannot repeat a resource identity",
    });
  }
  if (new Set(delegation.capabilityIds).size !== delegation.capabilityIds.length) {
    context.addIssue({
      code: "custom",
      path: ["capabilityIds"],
      message: "A delegation cannot repeat a capability identity",
    });
  }
});

export const AI_TASK_STATES = [
  "queued",
  "policy_checked",
  "dispatched",
  "awaiting_approval",
  "executing",
  "succeeded",
  "rejected",
  "failed",
  "timed_out",
  "cancelled",
] as const;

export type AiTaskState = (typeof AI_TASK_STATES)[number];

const ALLOWED_TASK_TRANSITIONS: Readonly<Record<AiTaskState, readonly AiTaskState[]>> = {
  queued: ["policy_checked", "rejected", "cancelled"],
  policy_checked: ["dispatched", "awaiting_approval", "rejected", "failed", "cancelled"],
  dispatched: ["awaiting_approval", "executing", "succeeded", "rejected", "failed", "timed_out", "cancelled"],
  awaiting_approval: ["executing", "rejected", "cancelled", "timed_out"],
  executing: ["succeeded", "failed", "timed_out"],
  succeeded: [],
  rejected: [],
  failed: [],
  timed_out: [],
  cancelled: [],
};

const AI_TASK_STATE_SET: ReadonlySet<string> = new Set(AI_TASK_STATES);

export function isAiTaskState(value: unknown): value is AiTaskState {
  return typeof value === "string" && AI_TASK_STATE_SET.has(value);
}

/** Runtime-safe transition guard for values loaded from persistence or external input. */
export function canTransitionAiTask(from: unknown, to: unknown): boolean {
  return isAiTaskState(from) && isAiTaskState(to) &&
    ALLOWED_TASK_TRANSITIONS[from].includes(to);
}

/** Unknown persisted states are never treated as terminal. */
export function isTerminalAiTaskState(state: unknown): boolean {
  return isAiTaskState(state) && ALLOWED_TASK_TRANSITIONS[state].length === 0;
}
