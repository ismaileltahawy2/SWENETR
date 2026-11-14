import { describe, expect, test } from "bun:test";
import { AI_AGENTS } from "../src/lib/ai/agent-registry";
import { listAgentCapabilities } from "../src/lib/ai/capability-registry";
import { evaluateAgentConfigurationReadiness } from "../src/lib/ai/agent-configuration-readiness";

describe("AI agent configuration readiness", () => {
  test("all registered specialists have consistent read-only capability assignments", () => {
    const readiness = evaluateAgentConfigurationReadiness(
      Object.values(AI_AGENTS),
      listAgentCapabilities(),
    );
    expect(readiness).toHaveLength(Object.keys(AI_AGENTS).length);
    expect(readiness.every((entry) => entry.configurationReady)).toBe(true);
    expect(readiness.every((entry) => entry.checkedCapabilityCount > 0)).toBe(true);
  });

  test("does not treat inactive agents as configuration-ready", () => {
    const [agent] = Object.values(AI_AGENTS);
    const readiness = evaluateAgentConfigurationReadiness(
      [{ ...agent, lifecycle: "suspended" }],
      listAgentCapabilities(),
    );
    expect(readiness[0]).toMatchObject({
      configurationReady: false,
      issues: ["agent_not_active"],
    });
  });

  test("detects role-policy drift and duplicate assignments", () => {
    const [agent] = Object.values(AI_AGENTS);
    const capability = listAgentCapabilities().find((entry) => entry.id === agent.capabilityIds[0]);
    expect(capability).toBeDefined();
    const alteredAgent = { ...agent, allowedRoles: ["supplier", "customer"] as const };
    const readiness = evaluateAgentConfigurationReadiness(
      [alteredAgent, { ...agent, id: "duplicate-agent", capabilityIds: agent.capabilityIds }],
      listAgentCapabilities(),
    );
    expect(readiness[0]?.issues).toContain("role_policy_mismatch");
    expect(readiness[0]?.issues).toContain("capability_assignment_ambiguous");
  });


  test("blocks prepare-mode or execution-enabled capability assignments", () => {
    const [agent] = Object.values(AI_AGENTS);
    const [capability] = listAgentCapabilities();
    const unsafeCapability = { ...capability, mode: "prepare", executionEnabled: true } as typeof capability;
    const readiness = evaluateAgentConfigurationReadiness([agent], [unsafeCapability]);
    expect(readiness[0]?.configurationReady).toBe(false);
    expect(readiness[0]?.issues).toContain("capability_not_read_only");
    expect(readiness[0]?.issues).toContain("capability_execution_enabled");
  });


  test("does not count suspended assignments as active ambiguity and rejects empty agents", () => {
    const [agent] = Object.values(AI_AGENTS);
    const active = evaluateAgentConfigurationReadiness(
      [agent, { ...agent, id: "suspended-copy", lifecycle: "suspended" }],
      listAgentCapabilities(),
    );
    expect(active[0]?.configurationReady).toBe(true);
    expect(active[0]?.issues).not.toContain("capability_assignment_ambiguous");

    const empty = evaluateAgentConfigurationReadiness(
      [{ ...agent, capabilityIds: [] }],
      listAgentCapabilities(),
    );
    expect(empty[0]?.configurationReady).toBe(false);
    expect(empty[0]?.issues).toContain("no_capabilities_assigned");
  });

  test("detects missing capability references without throwing", () => {
    const [agent] = Object.values(AI_AGENTS);
    const readiness = evaluateAgentConfigurationReadiness(
      [{ ...agent, capabilityIds: ["missing.capability"] as unknown as typeof agent.capabilityIds }],
      listAgentCapabilities(),
    );
    expect(readiness[0]?.configurationReady).toBe(false);
    expect(readiness[0]?.issues).toContain("capability_missing");
  });
});
