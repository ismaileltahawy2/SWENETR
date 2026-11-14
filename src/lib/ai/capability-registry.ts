export type SwenetrRole = "customer" | "merchant" | "supplier";
export type CapabilityRisk = "low" | "material" | "critical";
export type CapabilityMode = "read" | "prepare" | "execute";

export interface AgentCapability {
  id: string;
  version: 1;
  domain: "catalog" | "merchants" | "orders" | "inventory" | "supplier" | "platform";
  mode: CapabilityMode;
  risk: CapabilityRisk;
  scope: "public" | "same_tenant";
  resourceTypes: readonly [string, ...string[]];
  allowedRoles: readonly [SwenetrRole, ...SwenetrRole[]];
  executionEnabled: false;
  description: string;
}

const capability = <T extends AgentCapability>(value: T): T => value;

/**
 * Initial registry is deliberately read/prepare-only. It is a policy model,
 * not an execution adapter or a grant of authority to any model/agent.
 */
export const AGENT_CAPABILITIES = {
  catalogPublicRead: capability({
    id: "catalog.public.read",
    version: 1,
    domain: "catalog",
    mode: "read",
    risk: "low",
    scope: "public",
    resourceTypes: ["public_catalog_product"],
    allowedRoles: ["customer", "merchant", "supplier"],
    executionEnabled: false,
    description: "Read public catalog projections only.",
  }),
  publicMerchantDirectoryRead: capability({
    id: "merchants.public.directory.read",
    version: 1,
    domain: "merchants",
    mode: "read",
    risk: "low",
    scope: "public",
    resourceTypes: ["public_merchant_summary"],
    allowedRoles: ["customer", "merchant", "supplier"],
    executionEnabled: false,
    description: "Read public merchant display names and active listing counts only.",
  }),
  publicPlatformStatsRead: capability({
    id: "platform.public.stats.read",
    version: 1,
    domain: "platform",
    mode: "read",
    risk: "low",
    scope: "public",
    resourceTypes: ["public_platform_stats"],
    allowedRoles: ["customer", "merchant", "supplier"],
    executionEnabled: false,
    description: "Read aggregate public platform counters without account or transaction records.",
  }),
  customerOrderTimelineReadOwn: capability({
    id: "orders.customer.timeline.read-own",
    version: 1,
    domain: "orders",
    mode: "read",
    risk: "low",
    scope: "same_tenant",
    resourceTypes: ["customer_order"],
    allowedRoles: ["customer"],
    executionEnabled: false,
    description: "Read customer-visible lifecycle events for an order owned by the authenticated customer.",
  }),
  customerOrdersReadOwn: capability({
    id: "orders.customer.read-own",
    version: 1,
    domain: "orders",
    mode: "read",
    risk: "low",
    scope: "same_tenant",
    resourceTypes: ["customer_order"],
    allowedRoles: ["customer"],
    executionEnabled: false,
    description: "Read orders belonging to the authenticated customer.",
  }),
  merchantOrderTimelineReadOwn: capability({
    id: "orders.merchant.timeline.read-own",
    version: 1,
    domain: "orders",
    mode: "read",
    risk: "low",
    scope: "same_tenant",
    resourceTypes: ["merchant_order"],
    allowedRoles: ["merchant"],
    executionEnabled: false,
    description: "Read customer-visible lifecycle events for an order owned by the authenticated merchant.",
  }),
  merchantOrdersReadOwn: capability({
    id: "orders.merchant.read-own",
    version: 1,
    domain: "orders",
    mode: "read",
    risk: "low",
    scope: "same_tenant",
    resourceTypes: ["merchant_order"],
    allowedRoles: ["merchant"],
    executionEnabled: false,
    description: "Read orders belonging to the authenticated merchant.",
  }),
  merchantInventoryReadOwn: capability({
    id: "inventory.merchant.read-own",
    version: 1,
    domain: "inventory",
    mode: "read",
    risk: "low",
    scope: "same_tenant",
    resourceTypes: ["merchant_inventory"],
    allowedRoles: ["merchant"],
    executionEnabled: false,
    description: "Read inventory belonging to the authenticated merchant.",
  }),
  supplierWorkspacePrepare: capability({
    id: "supplier.workspace.prepare",
    version: 1,
    domain: "supplier",
    mode: "prepare",
    risk: "material",
    scope: "same_tenant",
    resourceTypes: ["supplier_workspace"],
    allowedRoles: ["supplier"],
    executionEnabled: false,
    description: "Prepare a supplier-workspace proposal; no supplier offer or stock mutation is available.",
  }),
} as const satisfies Record<string, AgentCapability>;

/** Runtime immutability: exported policy objects must not be mutable by JS consumers. */
for (const entry of Object.values(AGENT_CAPABILITIES)) {
  Object.freeze(entry.resourceTypes);
  Object.freeze(entry.allowedRoles);
  Object.freeze(entry);
}
Object.freeze(AGENT_CAPABILITIES);

export type CapabilityId = (typeof AGENT_CAPABILITIES)[keyof typeof AGENT_CAPABILITIES]["id"];
type RegisteredCapability = (typeof AGENT_CAPABILITIES)[keyof typeof AGENT_CAPABILITIES];
export type ReadCapabilityId = Extract<RegisteredCapability, { mode: "read" }>["id"];

const readCapabilityIds = new Set<string>(
  Object.values(AGENT_CAPABILITIES)
    .filter((entry) => entry.mode === "read")
    .map((entry) => entry.id),
);

/** Runtime guard used by server validators to keep read adapters in sync with policy. */
export function isReadCapabilityId(value: unknown): value is ReadCapabilityId {
  return typeof value === "string" && readCapabilityIds.has(value);
}


export interface CapabilityRequest {
  capabilityId: string;
  authenticated: boolean;
  actorId: string | null;
  role: SwenetrRole | null;
  tenantId: string | null;
  resourceTenantId?: string | null;
  resourceType: string;
  resourceOwnerId?: string | null;
}

export type CapabilityDecision =
  | { allowed: true; capability: AgentCapability; effect: "read" | "prepare_only" }
  | { allowed: false; reason:
      | "unauthenticated"
      | "missing_actor"
      | "missing_tenant_scope"
      | "unknown_capability"
      | "role_not_allowed"
      | "resource_type_not_allowed"
      | "tenant_scope_mismatch"
      | "resource_owner_mismatch"
      | "execution_disabled"
      | "critical_capability_denied" };

const capabilityById = new Map<string, AgentCapability>(
  Object.values(AGENT_CAPABILITIES).map((entry) => [entry.id, entry]),
);

const NEVER_AGENT_CAPABILITIES = new Set([
  "finance.money.move",
  "finance.reserve.release",
  "finance.commission.change",
  "finance.entitlement.change",
  "identity.role.grant",
  "identity.verification.override",
  "policy.owner.change",
  "publication.public.execute",
  "deployment.production.execute",
  "audit.history.delete",
]);

export function authorizeAgentCapability(request: CapabilityRequest): CapabilityDecision {
  if (!request.authenticated) return { allowed: false, reason: "unauthenticated" };
  if (!request.actorId) return { allowed: false, reason: "missing_actor" };
  if (!request.tenantId) return { allowed: false, reason: "missing_tenant_scope" };
  if (NEVER_AGENT_CAPABILITIES.has(request.capabilityId)) {
    return { allowed: false, reason: "critical_capability_denied" };
  }

  const selected = capabilityById.get(request.capabilityId);
  if (!selected) return { allowed: false, reason: "unknown_capability" };
  if (!request.role || !selected.allowedRoles.includes(request.role)) {
    return { allowed: false, reason: "role_not_allowed" };
  }
  if (!selected.resourceTypes.includes(request.resourceType)) {
    return { allowed: false, reason: "resource_type_not_allowed" };
  }
  if (selected.scope === "same_tenant") {
    if (!request.resourceTenantId) {
      return { allowed: false, reason: "missing_tenant_scope" };
    }
    if (request.tenantId !== request.resourceTenantId) {
      return { allowed: false, reason: "tenant_scope_mismatch" };
    }
  }
  if (selected.scope === "same_tenant" && request.resourceOwnerId !== request.actorId) {
    return { allowed: false, reason: "resource_owner_mismatch" };
  }

  // No capability in this initial registry can dispatch a state-changing command.
  if (selected.executionEnabled || selected.mode === "execute") {
    return { allowed: false, reason: "execution_disabled" };
  }

  return {
    allowed: true,
    capability: selected,
    effect: selected.mode === "read" ? "read" : "prepare_only",
  };
}

export function listAgentCapabilities(): readonly (typeof AGENT_CAPABILITIES)[keyof typeof AGENT_CAPABILITIES][] {
  return Object.freeze(Object.values(AGENT_CAPABILITIES));
}
