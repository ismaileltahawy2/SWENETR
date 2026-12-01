import { AGENT_CAPABILITIES, type CapabilityId, type SwenetrRole } from "./capability-registry";

export type AgentLifecycle = "active" | "suspended" | "retired";
export type AgentTrustLevel = "platform_read_only" | "tenant_read_only" | "proposal_only";

export interface AgentDefinition {
  id: string;
  version: 1;
  name: string;
  domain: "catalog" | "merchant_operations" | "buyer_support" | "platform_intelligence";
  lifecycle: AgentLifecycle;
  trustLevel: AgentTrustLevel;
  capabilityIds: readonly CapabilityId[];
  allowedRoles: readonly SwenetrRole[];
  maxResourcesPerTask: 1;
  sideEffectsAllowed: false;
}

/**
 * Agent identity and capability assignment live separately from capability
 * policy. A capability grants no authority unless an active agent is assigned
 * to it and the task independently passes the authorization layer.
 */
export const AI_AGENTS = {
  publicCatalogGuide: {
    id: "catalog-guide",
    version: 1,
    name: "Public Catalog Guide",
    domain: "catalog",
    lifecycle: "active",
    trustLevel: "platform_read_only",
    capabilityIds: [AGENT_CAPABILITIES.catalogPublicRead.id],
    allowedRoles: ["customer", "merchant", "supplier"],
    maxResourcesPerTask: 1,
    sideEffectsAllowed: false,
  },
  platformIntelligence: {
    id: "platform-intelligence",
    version: 1,
    name: "Public Platform Intelligence",
    domain: "platform_intelligence",
    lifecycle: "active",
    trustLevel: "platform_read_only",
    capabilityIds: [
      AGENT_CAPABILITIES.publicMerchantDirectoryRead.id,
      AGENT_CAPABILITIES.publicPlatformStatsRead.id,
    ],
    allowedRoles: ["customer", "merchant", "supplier"],
    maxResourcesPerTask: 1,
    sideEffectsAllowed: false,
  },
  merchantOperations: {
    id: "merchant-operations",
    version: 1,
    name: "Merchant Operations Assistant",
    domain: "merchant_operations",
    lifecycle: "active",
    trustLevel: "tenant_read_only",
    capabilityIds: [
      AGENT_CAPABILITIES.merchantOrdersReadOwn.id,
      AGENT_CAPABILITIES.merchantInventoryReadOwn.id,
      AGENT_CAPABILITIES.merchantOrderTimelineReadOwn.id,
    ],
    allowedRoles: ["merchant"],
    maxResourcesPerTask: 1,
    sideEffectsAllowed: false,
  },
  buyerSupport: {
    id: "buyer-support",
    version: 1,
    name: "Buyer Order Support",
    domain: "buyer_support",
    lifecycle: "active",
    trustLevel: "tenant_read_only",
    capabilityIds: [
      AGENT_CAPABILITIES.customerOrdersReadOwn.id,
      AGENT_CAPABILITIES.customerOrderTimelineReadOwn.id,
    ],
    allowedRoles: ["customer"],
    maxResourcesPerTask: 1,
    sideEffectsAllowed: false,
  },
} as const satisfies Record<string, AgentDefinition>;

/** Freeze registry definitions at runtime; TypeScript readonly alone is erased. */
for (const agent of Object.values(AI_AGENTS)) {
  Object.freeze(agent.capabilityIds);
  Object.freeze(agent.allowedRoles);
  Object.freeze(agent);
}
Object.freeze(AI_AGENTS);

const agentsById = new Map<string, AgentDefinition>(
  Object.values(AI_AGENTS).map((agent) => [agent.id, agent]),
);

const agentsByCapability = new Map<string, AgentDefinition[]>();
for (const agent of Object.values(AI_AGENTS)) {
  for (const capabilityId of agent.capabilityIds) {
    const assigned = agentsByCapability.get(capabilityId) ?? [];
    assigned.push(agent);
    agentsByCapability.set(capabilityId, assigned);
  }
}

export function getAgentById(agentId: string): AgentDefinition | undefined {
  return agentsById.get(agentId);
}

/** Returns only active agents; ambiguity is handled by the orchestrator as a deny. */
export function findAgentsForCapability(capabilityId: string): readonly AgentDefinition[] {
  return (agentsByCapability.get(capabilityId) ?? []).filter(
    (agent) => agent.lifecycle === "active",
  );
}

export function listRegisteredAgents(): readonly AgentDefinition[] {
  return Object.freeze(Object.values(AI_AGENTS));
}
