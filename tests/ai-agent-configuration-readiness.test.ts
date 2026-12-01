import { describe, expect, test } from "bun:test";
import { AI_AGENTS } from "../src/lib/ai/agent-registry";
import { listAgentCapabilities } from "../src/lib/ai/capability-registry";
import { evaluateAgentConfigurationReadiness, summarizeAgentCapabilityCoverage } from "../src/lib/ai/agent-configuration-readiness";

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


  test("reports complete active coverage for the current read capability registry", () => {
    const coverage = summarizeAgentCapabilityCoverage(Object.values(AI_AGENTS), listAgentCapabilities());
    expect(coverage.configurationReady).toBe(true);
    expect(coverage.readCapabilityCount).toBeGreaterThan(0);
    expect(coverage.unassignedReadCapabilityIds).toEqual([]);
    expect(coverage.ambiguousReadCapabilityIds).toEqual([]);
    expect(coverage.nonReadCapabilityAssignedIds).toEqual([]);
  });

  test("detects unassigned, duplicate, and prepare capability assignments", () => {
    const [agent] = Object.values(AI_AGENTS);
    const readCapability = listAgentCapabilities().find((entry) => entry.mode === "read")!;
    const remaining = listAgentCapabilities().filter((entry) => entry.id !== readCapability.id);
    const prepareCapability = {
      ...readCapability,
      id: "test.prepare.capability",
      mode: "prepare",
      executionEnabled: false,
    } as typeof readCapability;
    const coverage = summarizeAgentCapabilityCoverage(
      [
        { ...agent, capabilityIds: [] },
        { ...agent, id: "duplicate-one", capabilityIds: [readCapability.id] },
        { ...agent, id: "duplicate-two", capabilityIds: [readCapability.id] },
        { ...agent, id: "prepare-assignment", capabilityIds: [prepareCapability.id] as unknown as typeof agent.capabilityIds },
      ],
      [readCapability, ...remaining, prepareCapability],
    );
    expect(coverage.configurationReady).toBe(false);
    expect(coverage.unassignedReadCapabilityIds.length).toBeGreaterThan(0);
    expect(coverage.ambiguousReadCapabilityIds).toContain(readCapability.id);
    expect(coverage.nonReadCapabilityAssignedIds).toContain("test.prepare.capability");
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

  test("global readiness is false when a registered agent references a missing capability", () => {
    const [agent] = Object.values(AI_AGENTS);
    const coverage = summarizeAgentCapabilityCoverage(
      [{ ...agent, capabilityIds: ["missing.capability"] as unknown as typeof agent.capabilityIds }],
      listAgentCapabilities(),
    );
    expect(coverage.configurationReady).toBe(false);
    expect(coverage.agentsWithConfigurationIssues).toContain(agent.id);
  });

  test("rejects duplicate specialist identities even when capability assignments differ", () => {
    const [agent] = Object.values(AI_AGENTS);
    const duplicateIdentity = {
      ...agent,
      capabilityIds: [listAgentCapabilities().find((entry) => entry.id !== agent.capabilityIds[0])!.id],
    };
    const readiness = evaluateAgentConfigurationReadiness(
      [agent, duplicateIdentity],
      listAgentCapabilities(),
    );
    expect(readiness.every((entry) => !entry.configurationReady)).toBe(true);
    expect(readiness.map((entry) => entry.issues)).toEqual([
      expect.arrayContaining(["agent_identity_ambiguous"]),
      expect.arrayContaining(["agent_identity_ambiguous"]),
    ]);
  });

  test("global coverage is not ready when specialist IDs are duplicated", () => {
    const [agent] = Object.values(AI_AGENTS);
    const duplicate = { ...agent, capabilityIds: [listAgentCapabilities().find((entry) => entry.id !== agent.capabilityIds[0])!.id] as unknown as typeof agent.capabilityIds };
    const coverage = summarizeAgentCapabilityCoverage([agent, duplicate], listAgentCapabilities());
    expect(coverage.configurationReady).toBe(false);
    expect(coverage.agentsWithConfigurationIssues).toContain(agent.id);
  });

  test("fails closed when the capability registry contains duplicate identities", () => {
    const [agent] = Object.values(AI_AGENTS);
    const capability = listAgentCapabilities().find((entry) => entry.id === agent.capabilityIds[0])!;
    const duplicateDefinition = { ...capability, description: "conflicting duplicate definition" };
    const readiness = evaluateAgentConfigurationReadiness(
      [agent],
      [capability, duplicateDefinition],
    );
    expect(readiness[0]?.configurationReady).toBe(false);
    expect(readiness[0]?.issues).toContain("capability_identity_ambiguous");

    const coverage = summarizeAgentCapabilityCoverage(
      [agent],
      [capability, duplicateDefinition, ...listAgentCapabilities().filter((entry) => entry.id !== capability.id)],
    );
    expect(coverage.configurationReady).toBe(false);
    expect(coverage.ambiguousCapabilityDefinitionIds).toContain(capability.id);
  });

  test("rejects empty role and resource policies instead of reporting false readiness", () => {
    const [agent] = Object.values(AI_AGENTS);
    const capability = listAgentCapabilities().find((entry) => entry.id === agent.capabilityIds[0])!;
    const emptyAgentRoles = { ...agent, allowedRoles: [] as unknown as typeof agent.allowedRoles };
    const emptyCapabilityPolicy = {
      ...capability,
      allowedRoles: [] as unknown as typeof capability.allowedRoles,
      resourceTypes: [] as unknown as typeof capability.resourceTypes,
    };
    const agentReadiness = evaluateAgentConfigurationReadiness(
      [emptyAgentRoles],
      listAgentCapabilities(),
    );
    expect(agentReadiness[0]?.configurationReady).toBe(false);
    expect(agentReadiness[0]?.issues).toContain("agent_role_policy_empty");

    const capabilityReadiness = evaluateAgentConfigurationReadiness(
      [agent],
      [emptyCapabilityPolicy],
    );
    expect(capabilityReadiness[0]?.configurationReady).toBe(false);
    expect(capabilityReadiness[0]?.issues).toContain("capability_policy_invalid");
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
