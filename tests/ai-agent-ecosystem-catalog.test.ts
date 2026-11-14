import { describe, expect, test } from "bun:test";
import { AI_AGENT_ECOSYSTEM, validateAgentEcosystemCatalog } from "../src/lib/ai/agent-ecosystem-catalog";
import { listRegisteredAgents } from "../src/lib/ai/agent-registry";

describe("SWENETR AI agent ecosystem catalog", () => {
  test("maps every active product-level specialist to a real runtime agent", () => {
    const active = AI_AGENT_ECOSYSTEM.filter((entry) => entry.stage === "active");
    const runtimeIds = new Set(listRegisteredAgents().map((agent) => agent.id));
    expect(active.length).toBeGreaterThanOrEqual(4);
    expect(active.every((entry) => entry.runtimeAgentId !== null && runtimeIds.has(entry.runtimeAgentId))).toBe(true);
    expect(validateAgentEcosystemCatalog()).toEqual({
      valid: true,
      duplicateIds: [],
      activeEntriesWithoutRuntime: [],
      runtimeReferencesMissing: [],
    });
  });

  test("keeps planned agents non-dispatchable and without runtime identities", () => {
    const planned = AI_AGENT_ECOSYSTEM.filter((entry) => entry.stage !== "active");
    expect(planned.length).toBeGreaterThanOrEqual(10);
    expect(planned.every((entry) => entry.runtimeAgentId === null)).toBe(true);
    expect(planned.every((entry) => entry.dependencies.length > 0)).toBe(true);
    expect(planned.every((entry) => entry.autonomy !== "read_only" || entry.stage === "active")).toBe(true);
  });

  test("catalog identities are unique and runtime references cannot drift silently", () => {
    const duplicate = [...AI_AGENT_ECOSYSTEM, AI_AGENT_ECOSYSTEM[0]!];
    expect(validateAgentEcosystemCatalog(duplicate).duplicateIds).toContain(AI_AGENT_ECOSYSTEM[0]!.id);
    const missingRuntime = AI_AGENT_ECOSYSTEM.map((entry) => entry.id === "product-catalog"
      ? { ...entry, runtimeAgentId: "missing-runtime-agent" }
      : entry);
    expect(validateAgentEcosystemCatalog(missingRuntime).runtimeReferencesMissing).toContain("product-catalog");
  });

  test("catalog and dependency lists are immutable at runtime", () => {
    expect(Object.isFrozen(AI_AGENT_ECOSYSTEM)).toBe(true);
    expect(Object.isFrozen(AI_AGENT_ECOSYSTEM[0])).toBe(true);
    expect(Object.isFrozen(AI_AGENT_ECOSYSTEM[0]!.dependencies)).toBe(true);
  });

  test("financial and engineering agents remain approval-gated", () => {
    expect(AI_AGENT_ECOSYSTEM.find((entry) => entry.id === "finance")).toMatchObject({
      stage: "planned",
      autonomy: "approval_gated",
      runtimeAgentId: null,
    });
    expect(AI_AGENT_ECOSYSTEM.find((entry) => entry.id === "engineering")).toMatchObject({
      stage: "planned",
      autonomy: "approval_gated",
      runtimeAgentId: null,
    });
    expect(AI_AGENT_ECOSYSTEM.find((entry) => entry.id === "ai-evolution")).toMatchObject({
      stage: "planned",
      autonomy: "approval_gated",
      runtimeAgentId: null,
    });
  });
});
