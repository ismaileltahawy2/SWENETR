import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { buildImpactPlan } from "../scripts/pdse-impact-analyzer.mjs";

const readFixture = (name: string) => JSON.parse(
  readFileSync(new URL(`./fixtures/pdse-s0/${name}.json`, import.meta.url), "utf8"),
);

const signature = (plan: ReturnType<typeof buildImpactPlan>) => ({
  status: plan.contract_gate.status,
  unresolved: plan.contract_gate.unresolved_contracts,
  blocked: plan.contract_gate.blocked_implementation_workstreams,
  implementationAuthorized: plan.contract_gate.implementation_authorized,
  executionAuthorized: plan.execution_authorized,
  writeOperations: plan.write_operations,
});

describe("PDSE S0 legacy contract-gate characterization", () => {
  test("records the current missing-contract gate for DB and BE", () => {
    const plan = buildImpactPlan(readFixture("legacy-no-contracts"));
    expect(plan.contract_gate.status).toBe("missing");
    expect(plan.contract_gate.blocked_implementation_workstreams).toEqual(["BE", "DB"]);
    expect(plan.contract_gate.implementation_authorized).toBe(false);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("characterizes broad blocking from an unrelated draft contract as legacy behavior", () => {
    const plan = buildImpactPlan(readFixture("legacy-unrelated-draft-contract"));
    expect(plan.contract_gate.status).toBe("not_frozen");
    expect(plan.contract_gate.unresolved_contracts).toContainEqual({
      contract_id: "UNRELATED-DOC-CONTRACT",
      version: "1.0.0",
      state: "draft",
    });
    // Deliberately captures the known over-broad legacy gate; this is not V2 policy.
    expect(plan.contract_gate.blocked_implementation_workstreams).toEqual(["BE", "DB"]);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("characterizes broad unblocking from an unrelated frozen contract as legacy behavior", () => {
    const plan = buildImpactPlan(readFixture("legacy-unrelated-frozen-contract"));
    expect(plan.contract_gate.status).toBe("frozen");
    expect(plan.contract_gate.unresolved_contracts).toEqual([]);
    // Deliberately captures the known false-readiness risk; this is not V2 policy.
    expect(plan.contract_gate.blocked_implementation_workstreams).toEqual([]);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("keeps the UI surface contract as an independent prerequisite", () => {
    const plan = buildImpactPlan(readFixture("legacy-ui-surface-unresolved"));
    expect(plan.contract_gate.status).toBe("not_frozen");
    expect(plan.contract_gate.unresolved_contracts).toContainEqual({
      contract_id: "UNRELATED-DOC-CONTRACT",
      version: "1.0.0",
      state: "frozen",
    });
    expect(plan.contract_gate.unresolved_contracts).toContainEqual({
      contract_id: "PDSE-UI-SURFACE-CONTRACT",
      version: "1.1.0",
      state: "draft",
    });
    expect(plan.contract_gate.blocked_implementation_workstreams).toEqual(["UI"]);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("produces the same selected legacy signature on repeated invocations", () => {
    const manifest = readFixture("legacy-unrelated-draft-contract");
    expect(signature(buildImpactPlan(manifest))).toEqual(signature(buildImpactPlan(manifest)));
  });
});
