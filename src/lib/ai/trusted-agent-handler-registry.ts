import type { AgentHandler } from "./agent-orchestrator";

/**
 * Deployment-owned handler registry for durable mission-child execution.
 * Deliberately empty until a handler receives an explicit security review,
 * bounded adapter contract, and deployment-controlled registration.
 * There is no public registration or mutation API: request data and callers
 * cannot add executable code to this registry.
 */
const TRUSTED_AGENT_HANDLERS: ReadonlyMap<string, AgentHandler> = new Map();

export function resolveTrustedAgentHandler(agentId: string): AgentHandler | undefined {
  if (typeof agentId !== "string" || agentId.length === 0) return undefined;
  return TRUSTED_AGENT_HANDLERS.get(agentId);
}

export function listTrustedAgentHandlerIds(): readonly string[] {
  return Object.freeze([...TRUSTED_AGENT_HANDLERS.keys()]);
}
