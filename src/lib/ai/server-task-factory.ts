import { AGENT_CAPABILITIES, type AgentCapability, type CapabilityId, type SwenetrRole } from "./capability-registry";
import { aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";

export type AiSessionRole = SwenetrRole;
export type AiUserCapability = CapabilityId;

const capabilityById = new Map<string, AgentCapability>(
  Object.values(AGENT_CAPABILITIES).map((entry): [string, AgentCapability] => [entry.id, entry]),
);

/**
 * Builds the complete task envelope from trusted server session data.
 * The capability registry is the single policy source for role, mode and
 * resource type. Browser input supplies a registered capability identifier
 * and, only for an order-timeline read, the target order ID.
 */
export function createSessionBoundAiTask(input: {
  actor: { id: string; role: AiSessionRole };
  capabilityId: AiUserCapability;
  now: string;
  idempotencyKey: string;
  correlationId?: string;
  createId?: () => string;
  resourceId?: string;
}): { task: AiTaskEnvelope; resource: AiTaskEnvelope["resourceScope"][number] } | null {
  const policy = capabilityById.get(input.capabilityId);
  if (!policy || !policy.allowedRoles.includes(input.actor.role) ||
      policy.executionEnabled || policy.mode === "execute" ||
      !Number.isFinite(Date.parse(input.now))) {
    return null;
  }

  const requiresOrderId = input.capabilityId === "orders.customer.timeline.read-own" ||
    input.capabilityId === "orders.merchant.timeline.read-own";
  if (requiresOrderId && !input.resourceId?.trim()) return null;
  if (!requiresOrderId && input.resourceId !== undefined) return null;

  const resourceType = policy.resourceTypes[0];
  if (!resourceType) return null;
  const createId = input.createId ?? (() => crypto.randomUUID());
  const resource = {
    type: resourceType,
    id: input.capabilityId === "catalog.public.read" ? "catalog"
      : input.capabilityId === "merchants.public.directory.read" ? "merchants"
        : input.capabilityId === "platform.public.stats.read" ? "platform"
          : requiresOrderId ? input.resourceId!.trim() : input.actor.id,
    tenantId: input.actor.id,
  };
  const mode = policy.mode;
  if (mode !== "read" && mode !== "prepare") return null;

  const parsed = aiTaskEnvelopeSchema.safeParse({
    schemaVersion: 1,
    taskId: createId(),
    parentTaskId: null,
    principal: { kind: "human", id: input.actor.id },
    tenantId: input.actor.id,
    intent: input.capabilityId,
    mode,
    resourceScope: [resource],
    capabilityIds: [input.capabilityId],
    idempotencyKey: input.idempotencyKey,
    policyVersion: "commerce-ai-v1",
    correlationId: input.correlationId ?? createId(),
    createdAt: input.now,
    expiresAt: new Date(Date.parse(input.now) + 5 * 60_000).toISOString(),
  });
  if (!parsed.success) return null;
  return { task: parsed.data, resource: parsed.data.resourceScope[0] };
}
