import { z } from "zod";

const boundedId = z.string().trim().min(1).max(128);
const isoTimestamp = z.string().datetime({ offset: true });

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

const canonicalPolicyReleaseId = z.string().regex(
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?![\s\S])/,
).max(128);
const policyManifestDigest = z.string().regex(/^sha256:[a-f0-9]{64}(?![\s\S])/);

export const aiTaskEnvelopeV2Schema = z.object({
  schemaVersion: z.literal(2),
  taskId: z.string().uuid(),
  parentTaskId: z.string().uuid().nullable(),
  principal: taskPrincipalSchema,
  tenantId: boundedId,
  intent: z.string().trim().min(1).max(160),
  mode: z.enum(["read", "prepare", "execute"]),
  resourceScope: z.array(taskResourceSchema).min(1).max(50),
  capabilityIds: z.array(boundedId).min(1).max(30),
  policyReleaseId: canonicalPolicyReleaseId,
  policyManifestDigest,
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

export type AiTaskEnvelopeV2 = z.infer<typeof aiTaskEnvelopeV2Schema>;

/**
 * Version-discriminated envelope parser for consumers that explicitly support
 * both historical V1 and release-bound V2. Existing V1-only consumers should
 * continue using aiTaskEnvelopeSchema until separately upgraded.
 */
export const aiTaskEnvelopeVersionedSchema = z.union([
  aiTaskEnvelopeSchema,
  aiTaskEnvelopeV2Schema,
]);

export type AnyAiTaskEnvelope = z.infer<typeof aiTaskEnvelopeVersionedSchema>;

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
  policy_checked: ["dispatched", "awaiting_approval", "rejected", "cancelled"],
  dispatched: ["awaiting_approval", "executing", "succeeded", "rejected", "failed", "timed_out", "cancelled"],
  awaiting_approval: ["executing", "rejected", "cancelled", "timed_out"],
  executing: ["succeeded", "failed", "timed_out"],
  succeeded: [],
  rejected: [],
  failed: [],
  timed_out: [],
  cancelled: [],
};

export function canTransitionAiTask(from: AiTaskState, to: AiTaskState): boolean {
  return ALLOWED_TASK_TRANSITIONS[from].includes(to);
}

export function isTerminalAiTaskState(state: AiTaskState): boolean {
  return ALLOWED_TASK_TRANSITIONS[state].length === 0;
}
