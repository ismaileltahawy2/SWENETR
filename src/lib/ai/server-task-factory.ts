import { aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";

export type AiSessionRole = "customer" | "merchant" | "supplier";
export type AiUserCapability =
  | "catalog.public.read"
  | "orders.customer.read-own"
  | "orders.customer.timeline.read-own"
  | "orders.merchant.read-own"
  | "orders.merchant.timeline.read-own"
  | "inventory.merchant.read-own"
  | "supplier.workspace.prepare";

const CAPABILITY_POLICY: Record<AiUserCapability, {
  role: AiSessionRole[];
  mode: "read" | "prepare";
  resourceType: string;
}> = {
  "catalog.public.read": {
    role: ["customer", "merchant", "supplier"],
    mode: "read",
    resourceType: "public_catalog_product",
  },
  "orders.customer.timeline.read-own": {
    role: ["customer"],
    mode: "read",
    resourceType: "customer_order",
  },
  "orders.customer.read-own": {
    role: ["customer"],
    mode: "read",
    resourceType: "customer_order",
  },
  "orders.merchant.timeline.read-own": {
    role: ["merchant"],
    mode: "read",
    resourceType: "merchant_order",
  },
  "orders.merchant.read-own": {
    role: ["merchant"],
    mode: "read",
    resourceType: "merchant_order",
  },
  "inventory.merchant.read-own": {
    role: ["merchant"],
    mode: "read",
    resourceType: "merchant_inventory",
  },
  "supplier.workspace.prepare": {
    role: ["supplier"],
    mode: "prepare",
    resourceType: "supplier_workspace",
  },
};

/**
 * Builds the complete task envelope from trusted server session data.
 * Browser input supplies a registered capability identifier and, only for a
 * customer or merchant timeline read, the target order ID. Principal, tenant, policy,
 * validity and all other resource scope remain server-derived.
 */
export function createSessionBoundAiTask(input: {
  actor: { id: string; role: AiSessionRole };
  capabilityId: AiUserCapability;
  now: string;
  idempotencyKey: string;
  createId?: () => string;
  resourceId?: string;
}): { task: AiTaskEnvelope; resource: AiTaskEnvelope["resourceScope"][number] } | null {
  const policy = CAPABILITY_POLICY[input.capabilityId];
  if (!policy.role.includes(input.actor.role) || !Number.isFinite(Date.parse(input.now))) {
    return null;
  }
  if ((input.capabilityId === "orders.customer.timeline.read-own" || input.capabilityId === "orders.merchant.timeline.read-own") && !input.resourceId?.trim()) {
    return null;
  }
  const createId = input.createId ?? (() => crypto.randomUUID());
  const resource = {
    type: policy.resourceType,
    id: input.capabilityId === "catalog.public.read" ? "catalog"
      : (input.capabilityId === "orders.customer.timeline.read-own" || input.capabilityId === "orders.merchant.timeline.read-own") ? input.resourceId!.trim()
        : input.actor.id,
    tenantId: input.actor.id,
  };
  const parsed = aiTaskEnvelopeSchema.safeParse({
    schemaVersion: 1,
    taskId: createId(),
    parentTaskId: null,
    principal: { kind: "human", id: input.actor.id },
    tenantId: input.actor.id,
    intent: input.capabilityId,
    mode: policy.mode,
    resourceScope: [resource],
    capabilityIds: [input.capabilityId],
    idempotencyKey: input.idempotencyKey,
    policyVersion: "commerce-ai-v1",
    correlationId: createId(),
    createdAt: input.now,
    expiresAt: new Date(Date.parse(input.now) + 5 * 60_000).toISOString(),
  });
  if (!parsed.success) return null;
  return { task: parsed.data, resource: parsed.data.resourceScope[0] };
}
