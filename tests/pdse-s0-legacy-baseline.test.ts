import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { buildImpactPlan } from "../scripts/pdse-impact-analyzer.mjs";

const readFixture = (name: string) => JSON.parse(
  readFileSync(new URL(`./fixtures/pdse-s0/${name}.json`, import.meta.url), "utf8"),
);

const reverseObjectKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(reverseObjectKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).reverse().map(([key, item]) => [key, reverseObjectKeys(item)]),
    );
  }
  return value;
};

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

  test("keeps the impact fingerprint stable when only object key order changes", () => {
    const manifest = readFixture("legacy-unrelated-draft-contract");
    const reorderedManifest = reverseObjectKeys(manifest);
    expect(buildImpactPlan(reorderedManifest).evidence_hashes.impact_fingerprint)
      .toBe(buildImpactPlan(manifest).evidence_hashes.impact_fingerprint);
  });

  test("includes selected UI source files in sorted evidence hashes", () => {
    const manifest = readFixture("legacy-ui-surface-unresolved");
    manifest.scope.in_scope.push("src/routes/index.tsx");
    const plan = buildImpactPlan(manifest);
    expect(plan.surface_impacts.screens.map((screen: { id: string }) => screen.id))
      .toContain("storefront");
    const paths = plan.evidence_hashes.source_files.map((source: { path: string }) => source.path);
    expect(paths).toContain("src/routes/index.tsx");
    expect(paths).toEqual([...paths].sort());
    expect(new Set(paths).size).toBe(paths.length);
  });

  test("includes UX journey source files in sorted evidence hashes", () => {
    const manifest = readFixture("legacy-ui-surface-unresolved");
    manifest.domains = ["ux_journeys"];
    const plan = buildImpactPlan(manifest);
    expect(plan.surface_impacts.journeys.map((journey: { id: string }) => journey.id))
      .toContain("public_information_and_feedback");
    const sources = plan.evidence_hashes.source_files;
    const paths = sources.map((source: { path: string }) => source.path);
    expect(paths).toContain("src/components/public-page.tsx");
    expect(paths).toContain("src/routes/contact.tsx");
    expect(paths).toContain("src/routes/index.tsx");
    expect(paths).toEqual([...paths].sort());
    expect(new Set(paths).size).toBe(paths.length);
    expect(sources.every((source: { sha256: string }) => /^[a-f0-9]{64}$/.test(source.sha256)))
      .toBe(true);
  });

  test("reports missing API-to-journey mapping without inventing a journey", () => {
    const manifest = readFixture("legacy-unrelated-frozen-contract");
    manifest.domains = ["api_contracts"];
    const plan = buildImpactPlan(manifest);
    expect(plan.surface_impacts.unmapped_surface_domains).toEqual([]);
    expect(plan.surface_impacts.unmapped_journey_domains).toEqual(["api_contracts"]);
    expect(plan.surface_impacts.journeys).toEqual([]);
    expect(plan.surface_impacts.review_tasks).toContainEqual(expect.objectContaining({
      task_id: "MAP-JOURNEY-API_CONTRACTS",
      workstream: "UX",
      task_type: "mapping_gap_review",
      target: "api_contracts",
      state: "proposed",
    }));
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("flags UI scope paths with no registered surface mapping", () => {
    const manifest = readFixture("legacy-unrelated-frozen-contract");
    manifest.domains = ["ui"];
    manifest.scope.in_scope = ["src/routes/unregistered-feature.tsx"];
    const plan = buildImpactPlan(manifest);
    expect(plan.surface_impacts.screens).toEqual([]);
    expect(plan.surface_impacts.unmapped_surface_domains).toEqual(["ui"]);
    expect(plan.surface_impacts.unmapped_journey_domains).toEqual([]);
    expect(plan.surface_impacts.review_tasks).toContainEqual(expect.objectContaining({
      task_id: "MAP-SURFACE-UI",
      workstream: "UI",
      task_type: "mapping_gap_review",
      target: "ui",
      state: "proposed",
    }));
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("maps security changes to authentication and privileged-control surfaces and journeys", () => {
    const manifest = readFixture("legacy-unrelated-frozen-contract");
    manifest.domains = ["security"];
    const plan = buildImpactPlan(manifest);
    expect(plan.surface_impacts.screens.map((screen: { id: string }) => screen.id))
      .toEqual(["login", "merchant_dashboard", "owner_developer_dashboard"]);
    expect(plan.surface_impacts.journeys.map((journey: { id: string }) => journey.id))
      .toEqual([
        "authentication_and_session",
        "owner_only_accounting_access",
        "role_gated_merchant_controls",
      ]);
    expect(plan.surface_impacts.unmapped_surface_domains).toEqual([]);
    expect(plan.surface_impacts.unmapped_journey_domains).toEqual([]);
    const paths = plan.evidence_hashes.source_files.map((source: { path: string }) => source.path);
    expect(paths).toEqual([
      "src/routes/dashboard.tsx",
      "src/routes/developer.tsx",
      "src/routes/login.tsx",
    ]);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("changes the impact fingerprint when an in-scope statement changes", () => {
    const manifest = readFixture("legacy-unrelated-draft-contract");
    const changedManifest = structuredClone(manifest);
    changedManifest.scope.in_scope.push("additional synthetic requirement");
    expect(buildImpactPlan(changedManifest).evidence_hashes.impact_fingerprint)
      .not.toBe(buildImpactPlan(manifest).evidence_hashes.impact_fingerprint);
  });
});
