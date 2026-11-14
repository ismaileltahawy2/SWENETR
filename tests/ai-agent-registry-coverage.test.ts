import { describe, expect, test } from "bun:test";
import { listAgentCapabilities } from "../src/lib/ai/capability-registry";
import { findAgentsForCapability, listRegisteredAgents } from "../src/lib/ai/agent-registry";

describe("agent registry capability coverage", () => {
  test("every read capability maps to exactly one active specialist", () => {
    const readCapabilities = listAgentCapabilities().filter((capability) => capability.mode === "read");
    expect(readCapabilities.length).toBeGreaterThan(0);
    for (const capability of readCapabilities) {
      const agents = findAgentsForCapability(capability.id);
      expect(agents).toHaveLength(1);
      expect(agents[0]?.capabilityIds).toContain(capability.id);
    }
  });

  test("no specialist is assigned a prepare or execute capability", () => {
    const capabilityById = new Map(listAgentCapabilities().map((capability) => [capability.id, capability]));
    for (const agent of listRegisteredAgents()) {
      expect(agent.lifecycle).toBe("active");
      expect(agent.sideEffectsAllowed).toBe(false);
      expect(agent.maxResourcesPerTask).toBe(1);
      for (const capabilityId of agent.capabilityIds) {
        expect(capabilityById.get(capabilityId)?.mode).toBe("read");
      }
    }
  });

  test("agent role assignments are a subset of each capability's allowed roles", () => {
    const capabilityById = new Map(listAgentCapabilities().map((capability) => [capability.id, capability]));
    for (const agent of listRegisteredAgents()) {
      for (const capabilityId of agent.capabilityIds) {
        const capability = capabilityById.get(capabilityId);
        expect(capability).toBeDefined();
        for (const role of agent.allowedRoles) {
          expect(capability?.allowedRoles).toContain(role);
        }
      }
    }
  });
});
