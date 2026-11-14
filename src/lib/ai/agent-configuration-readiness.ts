import type { AgentDefinition } from "./agent-registry";
import type { AgentCapability } from "./capability-registry";

export type AgentReadinessIssue =
  | "agent_not_active"
  | "no_capabilities_assigned"
  | "capability_missing"
  | "capability_not_read_only"
  | "capability_execution_enabled"
  | "role_policy_mismatch"
  | "capability_assignment_ambiguous";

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
  for (const agent of agents) {
    if (agent.lifecycle !== "active") continue;
    for (const capabilityId of agent.capabilityIds) {
      assignmentCounts.set(capabilityId, (assignmentCounts.get(capabilityId) ?? 0) + 1);
    }
  }

  return agents.map((agent) => {
    const issues = new Set<AgentReadinessIssue>();
    if (agent.lifecycle !== "active") issues.add("agent_not_active");
    if (agent.capabilityIds.length === 0) issues.add("no_capabilities_assigned");
    for (const capabilityId of agent.capabilityIds) {
      const capability = capabilityById.get(capabilityId);
      if (!capability) {
        issues.add("capability_missing");
        continue;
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
