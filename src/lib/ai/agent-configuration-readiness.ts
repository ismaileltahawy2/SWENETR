import type { AgentDefinition } from "./agent-registry";
import type { AgentCapability } from "./capability-registry";

export type AgentReadinessIssue =
  | "agent_not_active"
  | "no_capabilities_assigned"
  | "capability_missing"
  | "capability_not_read_only"
  | "capability_execution_enabled"
  | "role_policy_mismatch"
  | "capability_assignment_ambiguous"
  | "agent_identity_ambiguous"
  | "capability_identity_ambiguous"
  | "agent_role_policy_empty"
  | "capability_policy_invalid";

export interface AgentReadiness {
  agentId: string;
  configurationReady: boolean;
  issues: AgentReadinessIssue[];
  checkedCapabilityCount: number;
}

/**
 * Evaluates registry/policy consistency only. It deliberately does not claim
 * that a worker, database, provider, or external dependency is healthy.
 */
export function evaluateAgentConfigurationReadiness(
  agents: readonly AgentDefinition[],
  capabilities: readonly AgentCapability[],
): AgentReadiness[] {
  const capabilityById = new Map(capabilities.map((capability) => [capability.id, capability]));
  const assignmentCounts = new Map<string, number>();
  const agentIdCounts = new Map<string, number>();
  const capabilityIdCounts = new Map<string, number>();
  for (const capability of capabilities) {
    capabilityIdCounts.set(capability.id, (capabilityIdCounts.get(capability.id) ?? 0) + 1);
  }
  for (const agent of agents) {
    agentIdCounts.set(agent.id, (agentIdCounts.get(agent.id) ?? 0) + 1);
  }
  for (const agent of agents) {
    if (agent.lifecycle !== "active") continue;
    for (const capabilityId of agent.capabilityIds) {
      assignmentCounts.set(capabilityId, (assignmentCounts.get(capabilityId) ?? 0) + 1);
    }
  }

  return agents.map((agent) => {
    const issues = new Set<AgentReadinessIssue>();
    if (agent.lifecycle !== "active") issues.add("agent_not_active");
    if ((agentIdCounts.get(agent.id) ?? 0) > 1) issues.add("agent_identity_ambiguous");
    if (agent.capabilityIds.length === 0) issues.add("no_capabilities_assigned");
    if (agent.allowedRoles.length === 0) issues.add("agent_role_policy_empty");
    for (const capabilityId of agent.capabilityIds) {
      if ((capabilityIdCounts.get(capabilityId) ?? 0) > 1) {
        issues.add("capability_identity_ambiguous");
      }
      const capability = capabilityById.get(capabilityId);
      if (!capability) {
        issues.add("capability_missing");
        continue;
      }
      if (capability.allowedRoles.length === 0 || capability.resourceTypes.length === 0 || !capability.id.trim()) {
        issues.add("capability_policy_invalid");
      }
      if (capability.mode !== "read") issues.add("capability_not_read_only");
      if (capability.executionEnabled || agent.sideEffectsAllowed) {
        issues.add("capability_execution_enabled");
      }
      if (agent.allowedRoles.some((role) => !capability.allowedRoles.includes(role))) {
        issues.add("role_policy_mismatch");
      }
      if ((assignmentCounts.get(capabilityId) ?? 0) !== 1) {
        issues.add("capability_assignment_ambiguous");
      }
    }
    return {
      agentId: agent.id,
      configurationReady: issues.size === 0,
      issues: [...issues],
      checkedCapabilityCount: agent.capabilityIds.length,
    };
  });
}

export interface CapabilityCoverageSummary {
  configurationReady: boolean;
  readCapabilityCount: number;
  unassignedReadCapabilityIds: string[];
  ambiguousReadCapabilityIds: string[];
  ambiguousCapabilityDefinitionIds: string[];
  nonReadCapabilityAssignedIds: string[];
  executionEnabledCapabilityIds: string[];
  agentsWithConfigurationIssues: string[];
}

/** Audits capability-to-active-agent coverage independently from per-agent checks. */
export function summarizeAgentCapabilityCoverage(
  agents: readonly AgentDefinition[],
  capabilities: readonly AgentCapability[],
): CapabilityCoverageSummary {
  const activeAssignments = new Map<string, number>();
  for (const agent of agents) {
    if (agent.lifecycle !== "active") continue;
    for (const capabilityId of agent.capabilityIds) {
      activeAssignments.set(capabilityId, (activeAssignments.get(capabilityId) ?? 0) + 1);
    }
  }

  const readCapabilities = capabilities.filter((capability) => capability.mode === "read");
  const unassignedReadCapabilityIds: string[] = [];
  const ambiguousReadCapabilityIds: string[] = [];
  const ambiguousCapabilityDefinitionIds = [...new Set(capabilities
    .filter((capability, index) => capabilities.findIndex((entry) => entry.id === capability.id) !== index)
    .map((capability) => capability.id))];
  const nonReadCapabilityAssignedIds: string[] = [];
  const executionEnabledCapabilityIds: string[] = [];

  for (const capability of capabilities) {
    const assignmentCount = activeAssignments.get(capability.id) ?? 0;
    if (capability.mode === "read" && assignmentCount === 0) {
      unassignedReadCapabilityIds.push(capability.id);
    }
    if (capability.mode === "read" && assignmentCount > 1) {
      ambiguousReadCapabilityIds.push(capability.id);
    }
    if (capability.mode !== "read" && assignmentCount > 0) {
      nonReadCapabilityAssignedIds.push(capability.id);
    }
    if (capability.executionEnabled && assignmentCount > 0) {
      executionEnabledCapabilityIds.push(capability.id);
    }
  }

  const agentsWithConfigurationIssues = evaluateAgentConfigurationReadiness(agents, capabilities)
    .filter((agent) => !agent.configurationReady)
    .map((agent) => agent.agentId);

  return {
    configurationReady:
      unassignedReadCapabilityIds.length === 0 &&
      ambiguousReadCapabilityIds.length === 0 &&
      ambiguousCapabilityDefinitionIds.length === 0 &&
      nonReadCapabilityAssignedIds.length === 0 &&
      executionEnabledCapabilityIds.length === 0 &&
      agentsWithConfigurationIssues.length === 0,
    readCapabilityCount: readCapabilities.length,
    unassignedReadCapabilityIds,
    ambiguousReadCapabilityIds,
    ambiguousCapabilityDefinitionIds,
    nonReadCapabilityAssignedIds,
    executionEnabledCapabilityIds,
    agentsWithConfigurationIssues,
  };
}
