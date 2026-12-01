import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, test } from "bun:test";
import { buildImpactPlan, buildReviewOnlyBatches, buildWorkPackageLayers, resolveContainedEvidencePath, topologicalLayers, validateChangeManifest, writeImmutablePlanArtifact } from "../scripts/pdse-impact-analyzer.mjs";
import { resolveConsumerContracts } from "../scripts/pdse-contract-consumer-resolver.mjs";
import { verifyPdsePlanArtifact } from "../scripts/verify-pdse-plan-artifact.mjs";
import { buildPdseDispatchReadiness } from "../scripts/pdse-dispatch-readiness.mjs";
import { buildPdseSynchronizationLedger, verifyPdseSynchronizationLedger } from "../scripts/pdse-synchronization-ledger.mjs";

const changeSchema = JSON.parse(readFileSync(new URL("../schemas/change-manifest.schema.json", import.meta.url), "utf8"));
const surfaceContract = JSON.parse(readFileSync(new URL("../schemas/pdse-ui-surface-contract.json", import.meta.url), "utf8"));
const approvedManifest = JSON.parse(readFileSync(new URL("../changes/SWN-20261110-PDSE-001.json", import.meta.url), "utf8"));

const baseManifest = {
  change_id: "SWN-20261110-UI-LABEL",
  title: "Update non-sensitive storefront label",
  source: { kind: "owner_request", reference: "owner-approved sample" },
  approval: { status: "owner_approved", approved_by: "project-owner", approved_at: "2026-11-10T17:00:00Z" },
  created_at: "2026-11-10T17:00:00Z",
  scope: { in_scope: ["storefront label"], out_of_scope: ["pricing", "commission", "order behavior"] },
  domains: ["ui", "ux_journeys", "documentation"],
  risk_tier: "R1",
  dependencies: [],
  acceptance: ["Existing commercial behavior is unchanged", "RTL and LTR states remain correct"],
  sensitive_actions: [],
};

describe("PDSE read-only impact analyzer", () => {
  test("maps the shared public information surface and feedback journey to existing source", () => {
    const screen = surfaceContract.screens.public_information_pages;
    expect(screen.path).toBe("src/components/public-page.tsx");
    expect(existsSync(new URL(`../${screen.path}`, import.meta.url))).toBe(true);
    expect(screen.roles).toEqual(["visitor", "customer", "merchant"]);
    expect(surfaceContract.domain_to_journeys.ux_journeys)
      .toContain("public_information_and_feedback");
    expect(surfaceContract.journey_review_checks.public_information_and_feedback).toEqual(
      expect.arrayContaining([
        expect.stringContaining("does not imply automatic approval"),
        expect.stringContaining("recoverable error states"),
      ]),
    );

    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["ux_journeys"],
    });
    expect(plan.surface_impacts.journeys.map((journey) => journey.id))
      .toContain("public_information_and_feedback");
    const publicPageUiPlan = buildImpactPlan({
      ...baseManifest,
      domains: ["ui"],
      scope: { in_scope: ["src/components/public-page.tsx"], out_of_scope: [] },
    });
    expect(publicPageUiPlan.surface_impacts.screens).toContainEqual(
      expect.objectContaining({ id: "public_information_pages", path: "src/components/public-page.tsx" }),
    );
    expect(plan.evidence_hashes.source_files.map((source) => source.path)).toEqual([
      "src/components/public-page.tsx",
      "src/routes/about.tsx",
      "src/routes/contact.tsx",
      "src/routes/policies.tsx",
      "src/routes/suggestions.tsx",
    ]);
    const uiWorkstream = publicPageUiPlan.parallel_batches.flatMap((batch) => batch.workstreams)
      .find((workstream) => workstream.id === "UI");
    const designWorkstream = publicPageUiPlan.parallel_batches.flatMap((batch) => batch.workstreams)
      .find((workstream) => workstream.id === "DSN");
    expect(uiWorkstream.dependencies).toContain("SEC");
    expect(designWorkstream.dependencies).toContain("SEC");
    expect(publicPageUiPlan.architecture_dependency_graph.workstream_crosswalk.scheduling_constraints_applied).toBe(true);
    expect(publicPageUiPlan.architecture_dependency_graph.workstream_crosswalk.applied_constraints)
      .toContainEqual(expect.objectContaining({ from_layer: "L1", to_layer: "L10", from_workstream: "SEC" }));
    expect(publicPageUiPlan.execution_authorized).toBe(false);
    expect(publicPageUiPlan.write_operations).toBe(false);
  });

  test("rejects evidence paths whose symlink target escapes the repository root", () => {
    const root = mkdtempSync(join(tmpdir(), "pdse-evidence-root-"));
    const outside = mkdtempSync(join(tmpdir(), "pdse-evidence-outside-"));
    try {
      writeFileSync(join(outside, "secret.ts"), "not repository evidence");
      symlinkSync(outside, join(root, "linked"), "dir");
      expect(() => resolveContainedEvidencePath(root, "linked/secret.ts"))
        .toThrow("Impact source path escapes repository root");
      expect(() => resolveContainedEvidencePath(root, relative(root, join(outside, "secret.ts"))))
        .toThrow("Impact source path escapes repository root");
      expect(() => resolveContainedEvidencePath(root, join(outside, "secret.ts")))
        .toThrow("Impact source path escapes repository root");
      writeFileSync(join(root, "inside.ts"), "valid repository evidence");
      expect(resolveContainedEvidencePath(root, "inside.ts")).toBe(join(root, "inside.ts"));
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  test("pins deterministic manifest, surface-contract and affected-source SHA-256 evidence", () => {
    const manifest = {
      ...baseManifest,
      domains: ["ui"],
      scope: { in_scope: ["src/components/public-page.tsx"], out_of_scope: [] },
    };
    const first = buildImpactPlan(manifest);
    const reordered = Object.fromEntries(Object.entries(manifest).reverse());
    const second = buildImpactPlan(reordered);
    expect(first.evidence_hashes).toEqual(second.evidence_hashes);
    expect(first.evidence_hashes.algorithm).toBe("sha256");
    expect(first.evidence_hashes.manifest_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(first.evidence_hashes.surface_contract_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(first.evidence_hashes.consumer_map_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(first.evidence_hashes.engine_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(first.evidence_hashes.engine_files.map((file) => file.path)).toEqual([
      "scripts/pdse-impact-analyzer.mjs",
      "scripts/pdse-contract-consumer-resolver.mjs",
      "scripts/pdse-semver.mjs",
      "scripts/verify-pdse-domain-dependency-graph.mjs",
      "scripts/verify-pdse-domain-workstream-crosswalk.mjs",
      "schemas/change-manifest.schema.json",
      "schemas/pdse-contract-consumer-map.schema.json",
    ]);
    expect(first.evidence_hashes.engine_files.every((file) =>
      /^[a-f0-9]{64}$/.test(file.sha256)
    )).toBe(true);
    expect(first.evidence_hashes.impact_fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(first.evidence_hashes.source_files).toHaveLength(1);
    expect(first.evidence_hashes.source_files[0].path).toBe("src/components/public-page.tsx");
    expect(first.evidence_hashes.source_files[0].sha256).toMatch(/^[a-f0-9]{64}$/);

    const changedManifest = buildImpactPlan({ ...manifest, title: "A materially different approved change" });
    expect(changedManifest.evidence_hashes.impact_fingerprint)
      .not.toBe(first.evidence_hashes.impact_fingerprint);

    const changedContractVersion = buildImpactPlan({
      ...manifest,
      contracts: [{ contract_id: "ORDER-API", version: "2.0.0", state: "frozen" }],
    });
    const originalContractVersion = buildImpactPlan({
      ...manifest,
      contracts: [{ contract_id: "ORDER-API", version: "1.0.0", state: "frozen" }],
    });
    expect(changedContractVersion.evidence_hashes.manifest_sha256)
      .not.toBe(originalContractVersion.evidence_hashes.manifest_sha256);
    expect(changedContractVersion.evidence_hashes.impact_fingerprint)
      .not.toBe(originalContractVersion.evidence_hashes.impact_fingerprint);
    expect(changedContractVersion.contract_gate.unresolved_contracts).toEqual([]);
    expect(changedContractVersion.execution_authorized).toBe(false);
    expect(changedContractVersion.write_operations).toBe(false);
  });

  test("validates all UI surface and journey references in the versioned contract", () => {
    expect(surfaceContract.contract_id).toBe("PDSE-UI-SURFACE-CONTRACT");
    expect(surfaceContract.version).toBe("1.5.0");
    for (const screen of Object.values(surfaceContract.screens)) {
      expect(existsSync(new URL(`../${screen.path}`, import.meta.url))).toBe(true);
      expect(screen.evidence.length).toBeGreaterThan(0);
      expect(screen.roles.length).toBeGreaterThan(0);
    }
    for (const surfaceIds of Object.values(surfaceContract.domain_to_surfaces)) {
      for (const id of surfaceIds) expect(surfaceContract.screens).toHaveProperty(id);
    }
    for (const journeyIds of Object.values(surfaceContract.domain_to_journeys)) {
      for (const id of journeyIds) expect(surfaceContract.journey_review_checks).toHaveProperty(id);
    }
    for (const [journeyId, sourcePaths] of Object.entries(surfaceContract.journey_sources)) {
      expect(surfaceContract.journey_review_checks).toHaveProperty(journeyId);
      for (const sourcePath of sourcePaths) {
        expect(existsSync(new URL(`../${sourcePath}`, import.meta.url))).toBe(true);
      }
    }
  });

  test("keeps every file-based route classified in the versioned route inventory", () => {
    const routesDirectory = new URL("../src/routes/", import.meta.url);
    const actualRouteFiles = readdirSync(routesDirectory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.(?:tsx|ts)$/.test(entry.name))
      .map((entry) => `src/routes/${entry.name}`)
      .sort();
    const inventory = surfaceContract.route_inventory;
    const inventoriedRouteFiles = inventory.map((route) => route.path).sort();

    expect(surfaceContract.version).toBe("1.5.0");
    expect(new Set(inventory.map((route) => route.route)).size).toBe(inventory.length);
    expect(new Set(inventory.map((route) => route.path)).size).toBe(inventory.length);
    expect(inventoriedRouteFiles).toEqual(actualRouteFiles);

    for (const route of inventory) {
      expect(existsSync(new URL(`../${route.path}`, import.meta.url))).toBe(true);
      if (route.kind !== "root_shell") {
        const routeSource = readFileSync(new URL(`../${route.path}`, import.meta.url), "utf8");
        expect(routeSource).toContain(`createFileRoute("${route.route}")`);
      }
      if (route.kind === "ui") {
        expect(surfaceContract.screens).toHaveProperty(route.surface);
        expect(surfaceContract.screens[route.surface].path).toBe(route.path);
      } else if (route.kind === "redirect") {
        expect(route.target).toBe("/dashboard");
        expect(route.note).toContain("no independent application screen");
      } else {
        expect(["machine_endpoint", "root_shell"]).toContain(route.kind);
      }
    }

    expect(inventory.find((route) => route.route === "/developer")?.kind).toBe("ui");
    expect(inventory.find((route) => route.route === "/app")).toMatchObject({
      kind: "redirect",
      target: "/dashboard",
    });
    expect(inventory.filter((route) => route.kind === "machine_endpoint").map((route) => route.route))
      .toEqual(["/robots.txt", "/sitemap.xml"]);
  });

  test("promotes architecture and API journey mapping gaps into explicit parallel review work", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["architecture", "api_contracts"],
      contracts: [{ contract_id: "PDSE-CHANGE-MANIFEST", version: "1.0.0", state: "frozen" }],
      sensitive_actions: [],
    });

    expect(plan.surface_impacts.unmapped_surface_domains).toEqual(["architecture"]);
    expect(plan.surface_impacts.unmapped_journey_domains).toEqual(["architecture"]);
    expect(plan.surface_impacts.journeys.map((journey) => journey.id)).toEqual([
      "customer_browse_and_order",
      "customer_checkout",
      "merchant_inventory_and_fulfillment",
      "merchant_order_management",
      "owner_accounting_review",
    ]);
    expect(plan.surface_impacts.review_tasks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        task_id: "MAP-SURFACE-ARCHITECTURE",
        workstream: "UI",
        task_type: "mapping_gap_review",
      }),
      expect.objectContaining({
        task_id: "MAP-JOURNEY-ARCHITECTURE",
        workstream: "UX",
        task_type: "mapping_gap_review",
      }),
    ]));

    const scheduledWorkstreams = plan.parallel_batches.flatMap((batch) => batch.workstreams)
      .map((workstream) => workstream.id);
    expect(scheduledWorkstreams).toContain("UI");
    expect(scheduledWorkstreams).toContain("UX");
    expect(plan.surface_impacts.review_batch_integrity.status).toBe("complete");
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("parses the checked-in manifest schema and validates the owner-approved change record", () => {
    expect(changeSchema.type).toBe("object");
    for (const field of changeSchema.required) expect(approvedManifest).toHaveProperty(field);
    expect(validateChangeManifest(approvedManifest)).toEqual([]);
  });

  test("runs the CLI against the checked-in owner-approved manifest", () => {
    const result = spawnSync("node", [
      "scripts/pdse-impact-analyzer.mjs",
      "changes/SWN-20261110-PDSE-001.json",
    ], { encoding: "utf8" });
    expect(result.status).toBe(0);
    const plan = JSON.parse(result.stdout);
    expect(plan.change_id).toBe("SWN-20261110-PDSE-001");
    expect(plan.mode).toBe("read-only-dry-run");
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);

    const matchingFingerprint = spawnSync("node", [
      "scripts/pdse-impact-analyzer.mjs",
      "changes/SWN-20261110-PDSE-001.json",
      "--expect-fingerprint",
      plan.evidence_hashes.impact_fingerprint,
    ], { encoding: "utf8" });
    expect(matchingFingerprint.status).toBe(0);

    const staleFingerprint = spawnSync("node", [
      "scripts/pdse-impact-analyzer.mjs",
      "changes/SWN-20261110-PDSE-001.json",
      "--expect-fingerprint",
      "0".repeat(64),
    ], { encoding: "utf8" });
    expect(staleFingerprint.status).toBe(3);
    expect(staleFingerprint.stderr).toContain("Stale impact plan");
  });

  test("builds a dry-run plan from the actual owner-approved PDSE change record", () => {
    const plan = buildImpactPlan(approvedManifest);
    expect(plan.change_id).toBe(approvedManifest.change_id);
    expect(plan.workstream_count).toBeGreaterThan(0);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
    expect(plan.surface_impacts.implementation_authorized).toBe(false);
    expect(plan.surface_impacts.review_tasks.length).toBeGreaterThan(0);
    expect(plan.surface_impacts.contract_id).toBe("PDSE-UI-SURFACE-CONTRACT");
    expect(plan.surface_impacts.contract_version).toBe("1.5.0");
    expect(plan.contract_gate.status).toBe("not_frozen");
    expect(plan.contract_gate.blocked_implementation_workstreams).toContain("UI");
    expect(plan.contract_gate.implementation_authorized).toBe(false);
    expect(plan.human_gates.some((gate) => gate.includes("Contracts must be frozen"))).toBe(true);
    const uiWorkstream = plan.parallel_batches.flatMap((batch) => batch.workstreams)
      .find((workstream) => workstream.id === "UI");
    expect(uiWorkstream.execution_status).toBe("blocked_until_contract_freeze");
    expect(plan.parallel_batches.at(-1).workstreams.map((workstream) => workstream.id)).toEqual(["INT"]);
  });

  test("blocks implementation when contracts are missing or still draft, and only reports contract readiness when frozen", () => {
    const missing = buildImpactPlan({
      ...baseManifest,
      domains: ["data_schema", "commerce_backend", "ui"],
    });
    expect(missing.contract_gate.status).toBe("missing");
    expect(missing.contract_gate.blocked_implementation_workstreams).toEqual(["DB", "BE", "UI"]);
    expect(missing.execution_authorized).toBe(false);

    const draft = buildImpactPlan({
      ...baseManifest,
      domains: ["data_schema", "commerce_backend", "ui"],
      contracts: [{ contract_id: "ORDER-API", version: "1.0.0", state: "draft" }],
    });
    expect(draft.contract_gate.status).toBe("not_frozen");
    expect(draft.contract_gate.unresolved_contracts).toEqual(expect.arrayContaining([
      { contract_id: "ORDER-API", version: "1.0.0", state: "draft" },
      { contract_id: "PDSE-UI-SURFACE-CONTRACT", version: "1.0.0", state: "draft" },
    ]));
    expect(draft.contract_gate.blocked_implementation_workstreams).toEqual(["BE", "DB", "UI"]);
    const draftUi = draft.parallel_batches.flatMap((batch) => batch.workstreams)
      .find((workstream) => workstream.id === "UI");
    expect(draftUi.execution_status).toBe("blocked_until_contract_freeze");

    const deprecated = buildImpactPlan({
      ...baseManifest,
      domains: ["ui"],
      contracts: [{ contract_id: "UI-API", version: "0.9.0", state: "deprecated" }],
    });
    expect(deprecated.contract_gate.status).toBe("not_frozen");
    expect(deprecated.contract_gate.blocked_implementation_workstreams).toEqual(["UI"]);

    const frozen = buildImpactPlan({
      ...baseManifest,
      domains: ["data_schema", "commerce_backend"],
      contracts: [{ contract_id: "ORDER-API", version: "1.0.0", state: "frozen" }],
    });
    expect(frozen.contract_gate.status).toBe("frozen");
    expect(frozen.contract_gate.blocked_implementation_workstreams).toEqual([]);
    expect(frozen.contract_gate.implementation_authorized).toBe(false);
    expect(frozen.execution_authorized).toBe(false);

    const frozenApiButDraftUiSurface = buildImpactPlan({
      ...baseManifest,
      domains: ["ui"],
      contracts: [{ contract_id: "UI-API", version: "1.0.0", state: "frozen" }],
    });
    expect(frozenApiButDraftUiSurface.contract_gate.status).toBe("not_frozen");
    expect(frozenApiButDraftUiSurface.contract_gate.blocked_implementation_workstreams).toEqual(["UI"]);
    const blockedUi = frozenApiButDraftUiSurface.parallel_batches.flatMap((batch) => batch.workstreams)
      .find((workstream) => workstream.id === "UI");
    expect(blockedUi.execution_status).toBe("blocked_until_contract_freeze");
  });

  test("requires five non-whitespace title characters to match the JSON Schema pattern", () => {
    const tooFewNonWhitespace = validateChangeManifest({
      ...baseManifest,
      title: "a b c",
    });
    expect(tooFewNonWhitespace.some((error) => error.includes("title"))).toBe(true);

    const enoughNonWhitespace = validateChangeManifest({
      ...baseManifest,
      title: "ab cde",
    });
    expect(enoughNonWhitespace.some((error) => error.includes("title"))).toBe(false);
  });

  test("rejects whitespace-only approved_by for every approval status, matching the schema pattern", () => {
    const proposedBlankIdentity = validateChangeManifest({
      ...baseManifest,
      approval: { ...baseManifest.approval, status: "proposed", approved_by: "   " },
    });
    expect(proposedBlankIdentity.some((error) => error.includes("approval.approved_by"))).toBe(true);

    const proposedNullIdentity = validateChangeManifest({
      ...baseManifest,
      approval: { ...baseManifest.approval, status: "proposed", approved_by: null },
    });
    expect(proposedNullIdentity.some((error) => error.includes("approval.approved_by"))).toBe(false);
  });

  test("accepts a well-formed owner-approved manifest", () => {
    expect(validateChangeManifest(baseManifest)).toEqual([]);
  });

  test("validates nested contract and work-package records", () => {
    expect(changeSchema.properties.contracts.uniqueItems).toBe(true);
    expect(changeSchema.properties.contracts.description).toContain("uniqueness by contract_id");
    const enriched = {
      ...baseManifest,
      contracts: [{ contract_id: "UI-ROUTE", version: "1.0.0", state: "frozen" }],
      work_packages: [{
        package_id: "PDSE-UI-01",
        domain: "ui",
        depends_on: [],
        state: "ready",
        branch: null,
        acceptance: ["Uses the frozen UI contract"],
      }],
    };
    expect(validateChangeManifest(enriched)).toEqual([]);

    for (const version of ["1.x.0", "01.0.0", "1.01.0", "1.0.01"]) {
      const invalidVersion = validateChangeManifest({
        ...baseManifest,
        contracts: [{ contract_id: "UI-ROUTE", version, state: "frozen" }],
      });
      expect(invalidVersion.some((error) => error.includes("contracts[0].version"))).toBe(true);
    }
  });

  test("rejects duplicate contract IDs even when the declared versions differ", () => {
    const errors = validateChangeManifest({
      ...baseManifest,
      contracts: [
        { contract_id: "ORDER-API", version: "1.0.0", state: "frozen" },
        { contract_id: "ORDER-API", version: "2.0.0", state: "frozen" },
      ],
    });
    expect(errors).toContain("contracts.contract_id values must be unique");
  });

  test("rejects impossible calendar dates and invalid clock fields while accepting leap days", () => {
    const invalidCalendarDate = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-02-31T17:00:00Z",
    });
    expect(invalidCalendarDate.some((error) => error.includes("created_at"))).toBe(true);

    const invalidApprovalDate = validateChangeManifest({
      ...baseManifest,
      approval: {
        status: "owner_approved",
        approved_by: "project-owner",
        approved_at: "2026-04-31T17:00:00+02:00",
      },
    });
    expect(invalidApprovalDate.some((error) => error.includes("approval.approved_at"))).toBe(true);

    const invalidClock = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-11-10T25:61:00Z",
    });
    expect(invalidClock.some((error) => error.includes("created_at"))).toBe(true);

    const validLeapDay = validateChangeManifest({
      ...baseManifest,
      created_at: "2024-02-29T23:59:59.123+02:30",
    });
    expect(validLeapDay).toEqual([]);

    const validOffsetBeyondFourteenHours = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-11-10T17:00:00+14:01",
    });
    expect(validOffsetBeyondFourteenHours).toEqual([]);

    const validLargeNegativeOffset = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-11-10T17:00:00-15:00",
    });
    expect(validLargeNegativeOffset).toEqual([]);

    const validNegativeOffset = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-11-10T17:00:00-04:00",
    });
    expect(validNegativeOffset).toEqual([]);

    const validMaximumPositiveOffset = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-11-10T17:00:00+23:59",
    });
    expect(validMaximumPositiveOffset).toEqual([]);

    const validMaximumNegativeOffset = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-11-10T17:00:00-23:59",
    });
    expect(validMaximumNegativeOffset).toEqual([]);

    const validLowercaseUtcDesignators = validateChangeManifest({
      ...baseManifest,
      created_at: "2026-11-10t17:00:00z",
      approval: {
        ...baseManifest.approval,
        approved_at: "2026-11-10t17:00:00z",
      },
    });
    expect(validLowercaseUtcDesignators).toEqual([]);

    for (const invalidOffset of ["+24:00", "-24:00", "+23:60", "-23:60"]) {
      const invalid = validateChangeManifest({
        ...baseManifest,
        created_at: `2026-11-10T17:00:00${invalidOffset}`,
      });
      expect(invalid.some((error) => error.includes("created_at"))).toBe(true);
    }
  });

  test("keeps declared blocked and terminal work packages, and their dependents, out of planning eligibility", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["documentation"],
      work_packages: [
        {
          package_id: "DOC-BLOCKED",
          domain: "documentation",
          depends_on: [],
          state: "blocked",
          acceptance: ["Resolve the blocker"],
        },
        {
          package_id: "DOC-DEPENDENT",
          domain: "documentation",
          depends_on: ["DOC-BLOCKED"],
          state: "ready",
          acceptance: ["Wait for the blocked package"],
        },
        {
          package_id: "DOC-TRANSITIVE-DEPENDENT",
          domain: "documentation",
          depends_on: ["DOC-DEPENDENT"],
          state: "ready",
          acceptance: ["Wait for the full prerequisite chain"],
        },
        {
          package_id: "DOC-SUPERSEDED",
          domain: "documentation",
          depends_on: [],
          state: "superseded",
          acceptance: ["Retain historical record only"],
        },
        {
          package_id: "DOC-REJECTED",
          domain: "documentation",
          depends_on: [],
          state: "rejected",
          acceptance: ["Do not schedule"],
        },
        {
          package_id: "DOC-INDEPENDENT",
          domain: "documentation",
          depends_on: [],
          state: "ready",
          acceptance: ["Independent documentation task"],
        },
      ],
    });
    const packages = plan.work_package_batches.flatMap((batch) => batch.work_packages);
    const statuses = Object.fromEntries(packages.map((item) => [item.id, item.execution_status]));
    expect(statuses["DOC-BLOCKED"]).toBe("blocked_declared_package_state");
    expect(statuses["DOC-DEPENDENT"]).toBe("blocked_by_package_dependency");
    expect(statuses["DOC-TRANSITIVE-DEPENDENT"]).toBe("blocked_by_package_dependency");
    expect(statuses["DOC-SUPERSEDED"]).toBe("blocked_terminal_package_state");
    expect(statuses["DOC-REJECTED"]).toBe("blocked_terminal_package_state");
    expect(statuses["DOC-INDEPENDENT"]).toBe("planning_only");
    expect(plan.human_gates.some((gate) => gate.includes("DOC-BLOCKED") && gate.includes("DOC-DEPENDENT") && gate.includes("DOC-TRANSITIVE-DEPENDENT"))).toBe(true);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("rejects malformed dates, duplicate dependencies and unsupported nested fields", () => {
    const invalid = {
      ...baseManifest,
      created_at: "tomorrow",
      dependencies: ["SWN-DEP-001", "SWN-DEP-001"],
      scope: { in_scope: [], out_of_scope: [], unexpected: true },
      contracts: [{ contract_id: "UI", version: "1.0.0", state: "live" }],
      work_packages: [{
        package_id: "PDSE-UI-01",
        domain: "ui",
        depends_on: [],
        state: "waiting",
        branch: 42,
        acceptance: [],
      }],
      unexpected: true,
    };
    const errors = validateChangeManifest(invalid);
    expect(errors.some((error) => error.includes("created_at"))).toBe(true);
    expect(errors.some((error) => error.includes("dependencies must not contain duplicates"))).toBe(true);
    expect(errors.some((error) => error.includes("scope contains unsupported field"))).toBe(true);
    expect(errors.some((error) => error.includes("contracts[0].state"))).toBe(true);
    expect(errors.some((error) => error.includes("work_packages[0].state"))).toBe(true);
    expect(errors.some((error) => error.includes("work_packages[0].branch"))).toBe(true);
    expect(errors.some((error) => error.includes("manifest contains unsupported field"))).toBe(true);
  });

  test("enforces nested required fields declared by the change-manifest schema", () => {
    const cases = [
      {
        name: "source.kind",
        manifest: { ...baseManifest, source: { reference: "owner request" } },
        expected: "source.kind",
      },
      {
        name: "source.reference",
        manifest: { ...baseManifest, source: { kind: "owner_request" } },
        expected: "source.reference",
      },
      {
        name: "approval.status",
        manifest: { ...baseManifest, approval: { approved_by: "project-owner" } },
        expected: "approval.status",
      },
      {
        name: "approval.approved_by",
        manifest: { ...baseManifest, approval: { status: "proposed" } },
        expected: "approval.approved_by",
      },
      {
        name: "scope.in_scope",
        manifest: { ...baseManifest, scope: { out_of_scope: [] } },
        expected: "scope.in_scope",
      },
      {
        name: "scope.out_of_scope",
        manifest: { ...baseManifest, scope: { in_scope: [] } },
        expected: "scope.out_of_scope",
      },
      {
        name: "work_packages.depends_on",
        manifest: {
          ...baseManifest,
          work_packages: [{ package_id: "PKG", domain: "ui", state: "ready", acceptance: [] }],
        },
        expected: "work_packages[0].depends_on",
      },
      {
        name: "work_packages.acceptance",
        manifest: {
          ...baseManifest,
          work_packages: [{ package_id: "PKG", domain: "ui", depends_on: [], state: "ready" }],
        },
        expected: "work_packages[0].acceptance",
      },
      {
        name: "contracts.state",
        manifest: {
          ...baseManifest,
          contracts: [{ contract_id: "UI", version: "1.0.0" }],
        },
        expected: "contracts[0].state",
      },
    ];

    for (const scenario of cases) {
      const errors = validateChangeManifest(scenario.manifest);
      expect(errors.some((error) => error.includes(scenario.expected)), scenario.name).toBe(true);
    }
  });

  test("rejects missing required fields and unsupported domains", () => {
    const invalid = { ...baseManifest, change_id: "bad", domains: ["ui", "unknown"] };
    const errors = validateChangeManifest(invalid);
    expect(errors.some((error) => error.includes("change_id"))).toBe(true);
    expect(errors.some((error) => error.includes("Unsupported domain"))).toBe(true);
  });

  test("builds deterministic batches and allows UI, UX and docs to proceed after their contracts", () => {
    const frozenUiManifest = {
      ...baseManifest,
      contracts: [{ contract_id: "UI-UX-API", version: "1.0.0", state: "frozen" }],
    };
    const first = buildImpactPlan(frozenUiManifest);
    const second = buildImpactPlan(frozenUiManifest);
    expect(first).toEqual(second);
    expect(first.contract_gate.status).toBe("frozen");
    expect(first.mode).toBe("read-only-dry-run");
    expect(first.execution_authorized).toBe(false);
    expect(first.write_operations).toBe(false);
    expect(first.parallel_batches[0].workstreams.map((item) => item.id)).toEqual(["GOV"]);
    expect(first.parallel_batches.some((batch) => batch.parallel)).toBe(true);
    expect(first.parallel_batches.at(-1).workstreams.map((item) => item.id)).toEqual(["INT"]);
  });

  test("maps finance changes to confirmed monetary screens and customer/merchant/owner journeys", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R3",
      sensitive_actions: ["ledger_or_reversal"],
    });
    expect(plan.surface_impacts.screens.map((screen) => screen.id)).toEqual([
      "merchant_dashboard",
      "owner_developer_dashboard",
      "storefront",
    ]);
    expect(plan.surface_impacts.journeys.map((journey) => journey.id)).toEqual([
      "customer_checkout",
      "merchant_order_management",
      "owner_accounting_review",
    ]);
    expect(plan.surface_impacts.implementation_authorized).toBe(false);
    expect(plan.surface_impacts.review_tasks.filter((task) => task.task_type === "screen_review")).toHaveLength(3);
    expect(plan.surface_impacts.review_tasks.filter((task) => task.task_type === "journey_review")).toHaveLength(3);
    expect(plan.surface_impacts.review_tasks.every((task) => task.state === "proposed")).toBe(true);
  });

  test("creates evidence-bounded architecture ownership review tasks without promoting candidate workstreams", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["architecture"],
      risk_tier: "R2",
    });
    const ownershipTasks = plan.surface_impacts.review_tasks
      .filter((task) => task.task_type === "workstream_ownership_review");
    expect(ownershipTasks.map((task) => task.task_id)).toEqual([
      "MAP-WORKSTREAM-L3",
      "MAP-WORKSTREAM-L5",
      "MAP-WORKSTREAM-L6",
      "MAP-WORKSTREAM-L7",
      "MAP-WORKSTREAM-L8",
    ]);
    expect(ownershipTasks.every((task) =>
      task.workstream === "ARC" &&
      task.state === "proposed" &&
      task.layer_id === task.target.split(":")[0] &&
      task.evidence_refs.length > 0 &&
      task.decision_focus.length > 30 &&
      task.candidate_workstreams.length > 0 &&
      task.acceptance.some((item) => item.includes("not approved assignments")) &&
      task.acceptance.some((item) => item.includes("do not create scheduler dependencies"))
    )).toBe(true);
    expect(plan.surface_impacts.review_tasks.every((task) =>
      Array.isArray(task.evidence_refs) && task.evidence_refs.length > 0
    )).toBe(true);
    expect(plan.surface_impacts.review_batch_integrity).toEqual({
      status: "complete",
      missing_task_ids: [],
      duplicate_task_ids: [],
      unassigned_task_ids: [],
      configuration_errors: [],
      implementation_authorized: false,
    });
    const ownershipReviewBatches = plan.surface_impacts.review_batches
      .filter((batch) => batch.tasks.some((task) => task.task_type === "workstream_ownership_review"));
    expect(ownershipReviewBatches).toHaveLength(1);
    expect(ownershipReviewBatches[0].workstreams).toContain("ARC");
    expect(ownershipReviewBatches[0].tasks.filter((task) =>
      task.task_type === "workstream_ownership_review"
    )).toHaveLength(5);
    const designReview = plan.surface_impacts.review_tasks.find((task) =>
      task.task_type === "architecture_design_review"
    );
    expect(designReview).toMatchObject({
      task_id: "ARCH-DESIGN-SYSTEM-IMPACT",
      workstream: "DSN",
      target: "shared_design_system",
      state: "proposed",
    });
    expect(designReview.evidence_refs.length).toBeGreaterThan(0);
    expect(designReview.required_checks.length).toBeGreaterThan(0);
    expect(plan.surface_impacts.review_batches.flatMap((batch) => batch.tasks.map((task) => task.task_id)).sort())
      .toEqual(plan.surface_impacts.review_tasks.map((task) => task.task_id).sort());

    const scheduled = plan.parallel_batches.flatMap((batch) => batch.workstreams);
    expect(scheduled.some((workstream) => workstream.id === "ARC")).toBe(true);
    for (const candidate of ["DB", "FIN", "BE", "EXT"]) {
      expect(scheduled.some((workstream) => workstream.id === candidate)).toBe(false);
    }
    expect(plan.architecture_dependency_graph.workstream_crosswalk.unresolved_layer_ids)
      .toEqual(["L3", "L5", "L6", "L7", "L8"]);
    expect(verifyPdsePlanArtifact(plan)).toEqual([]);
  });

  test("propagates finance impacts while surfacing architecture mapping gaps in the same plan", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["architecture", "finance"],
      risk_tier: "R3",
      sensitive_actions: ["ledger_or_reversal"],
    });
    expect(plan.surface_impacts.screens.map((screen) => screen.id)).toEqual([
      "merchant_dashboard",
      "owner_developer_dashboard",
      "storefront",
    ]);
    expect(plan.surface_impacts.journeys.map((journey) => journey.id)).toEqual([
      "customer_checkout",
      "merchant_order_management",
      "owner_accounting_review",
    ]);
    expect(plan.surface_impacts.unmapped_surface_domains).toEqual(["architecture"]);
    expect(plan.surface_impacts.unmapped_journey_domains).toEqual(["architecture"]);
    expect(plan.surface_impacts.review_tasks.filter((task) => task.task_type === "screen_review"))
      .toHaveLength(3);
    expect(plan.surface_impacts.review_tasks.filter((task) => task.task_type === "journey_review"))
      .toHaveLength(3);
    expect(plan.surface_impacts.review_tasks.filter((task) => task.task_type === "mapping_gap_review")
      .map((task) => task.task_id)).toEqual([
        "MAP-SURFACE-ARCHITECTURE",
        "MAP-JOURNEY-ARCHITECTURE",
      ]);
    expect(plan.surface_impacts.implementation_authorized).toBe(false);
    const scheduledWorkstreams = plan.parallel_batches.flatMap((batch) => batch.workstreams);
    expect(scheduledWorkstreams.map((workstream) => workstream.id))
      .toEqual(expect.arrayContaining(["ARC", "FIN", "DB", "API", "DSN", "UI", "UX"]));
    expect(scheduledWorkstreams.find((workstream) => workstream.id === "UI").execution_status)
      .toBe("blocked_until_contract_freeze");
    expect(scheduledWorkstreams.find((workstream) => workstream.id === "UX").execution_status)
      .toBe("planning_only");

    expect(plan.surface_impacts.review_batch_integrity).toEqual({
      status: "complete",
      missing_task_ids: [],
      duplicate_task_ids: [],
      unassigned_task_ids: [],
      implementation_authorized: false,
    });
    const reviewBatches = plan.surface_impacts.review_batches;
    const batchedTaskIds = reviewBatches.flatMap((batch) => batch.tasks.map((task) => task.task_id));
    expect([...batchedTaskIds].sort()).toEqual(
      plan.surface_impacts.review_tasks.map((task) => task.task_id).sort(),
    );
    expect(reviewBatches.every((batch) =>
      batch.tasks.every((task) => batch.workstreams.includes(task.workstream)) &&
      batch.implementation_authorized === false &&
      batch.mode === "review-only"
    )).toBe(true);
    const uxReviewBatch = reviewBatches.find((batch) =>
      batch.tasks.some((task) => task.task_type === "journey_review")
    );
    const uiReviewBatch = reviewBatches.find((batch) =>
      batch.tasks.some((task) => task.task_type === "screen_review")
    );
    expect(uxReviewBatch.batch).toBeLessThan(uiReviewBatch.batch);

    expect(plan.consumer_contract_diagnostics.consumers.map((item) => item.consumer_id))
      .toEqual(expect.arrayContaining(["ARC", "FIN", "UI", "UX"]));
    expect(plan.consumer_contract_diagnostics.consumers.every((item) =>
      item.status === "blocked_unreviewed"
    )).toBe(true);
    expect(plan.consumer_contract_diagnostics.implementation_authorized).toBe(false);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("reports one-sided UI surface/journey mappings without inventing missing targets", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["data_schema", "api_contracts", "ux_journeys", "documentation"],
    });
    expect(plan.surface_impacts.screens.map((screen) => screen.id)).toEqual([
      "merchant_dashboard",
      "owner_developer_dashboard",
      "storefront",
    ]);
    expect(plan.surface_impacts.journeys.map((journey) => journey.id)).toEqual([
      "customer_browse_and_order",
      "customer_checkout",
      "merchant_order_management",
      "owner_accounting_review",
    ]);
    expect(plan.surface_impacts.unmapped_surface_domains).toEqual([]);
    expect(plan.surface_impacts.unmapped_journey_domains).toEqual(["api_contracts", "data_schema"]);
    expect(plan.surface_impacts.unmapped_domains).toEqual(["api_contracts", "data_schema"]);
    const gaps = plan.surface_impacts.review_tasks.filter((task) => task.task_type === "mapping_gap_review");
    expect(gaps.map((task) => task.task_id)).toEqual([
      "MAP-JOURNEY-API_CONTRACTS",
      "MAP-JOURNEY-DATA_SCHEMA",
    ]);
    expect(gaps.every((task) => task.state === "proposed")).toBe(true);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("does not let architecture changes bypass UI and UX impact review", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["architecture"],
      scope: { in_scope: ["Revise core platform architecture"], out_of_scope: [] },
    });
    expect(plan.surface_impacts.screens).toEqual([]);
    expect(plan.surface_impacts.journeys).toEqual([]);
    expect(plan.surface_impacts.unmapped_surface_domains).toEqual(["architecture"]);
    expect(plan.surface_impacts.unmapped_journey_domains).toEqual(["architecture"]);
    expect(plan.surface_impacts.unmapped_domains).toEqual(["architecture"]);
    expect(plan.surface_impacts.review_tasks.map((task) => task.task_id)).toEqual([
      "MAP-SURFACE-ARCHITECTURE",
      "MAP-JOURNEY-ARCHITECTURE",
    ]);
    expect(plan.surface_impacts.implementation_authorized).toBe(false);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("flags fully unmapped required UI domains but excludes documentation-only domains", () => {
    const uiWithoutRouteEvidence = buildImpactPlan({
      ...baseManifest,
      domains: ["ui", "documentation"],
      scope: { in_scope: ["Improve the interface"], out_of_scope: ["pricing"] },
    });
    expect(uiWithoutRouteEvidence.surface_impacts.screens).toEqual([]);
    expect(uiWithoutRouteEvidence.surface_impacts.journeys).toEqual([]);
    expect(uiWithoutRouteEvidence.surface_impacts.unmapped_surface_domains).toEqual(["ui"]);
    expect(uiWithoutRouteEvidence.surface_impacts.unmapped_journey_domains).toEqual([]);
    expect(uiWithoutRouteEvidence.surface_impacts.unmapped_domains).toEqual(["ui"]);
    expect(uiWithoutRouteEvidence.surface_impacts.review_tasks.map((task) => task.task_id))
      .toContain("MAP-SURFACE-UI");
    expect(uiWithoutRouteEvidence.execution_authorized).toBe(false);
    expect(uiWithoutRouteEvidence.write_operations).toBe(false);
  });

  test("maps security changes to login and role-gated screens without inventing other routes", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["security"],
      risk_tier: "R3",
      sensitive_actions: ["secrets_or_access"],
    });
    expect(plan.surface_impacts.screens.map((screen) => screen.id)).toEqual([
      "login",
      "merchant_dashboard",
      "owner_developer_dashboard",
    ]);
    expect(plan.surface_impacts.journeys).toContainEqual(
      expect.objectContaining({ id: "authentication_and_session" }),
    );
    expect(plan.surface_impacts.review_tasks).toHaveLength(6);
  });

  test("projects exact audited source-file candidates for affected domain layers", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R2",
    });
    const sourceEvidence = plan.domain_source_evidence;
    expect(sourceEvidence.map_id).toBe("SWENETR-PDSE-DOMAIN-SOURCE-EVIDENCE-MAP");
    expect(sourceEvidence.affected_layers.map((layer) => layer.layer_id))
      .toEqual(["L3", "L4", "L6", "L7", "L8"]);
    expect(sourceEvidence.candidate_files.map((file) => file.file_id)).toEqual(expect.arrayContaining([
      "SRC-CURRENCY-CONVERSION",
      "SRC-COMMISSION-TAHAWY",
      "SRC-REFERRAL-WRITER",
      "MIG-ASSOCIATION-PAIRED-GUARD",
    ]));
    expect(sourceEvidence.candidate_files.some((file) => file.file_id === "UI-STOREFRONT"))
      .toBe(false);
    expect(sourceEvidence.implementation_authorized).toBe(false);
    expect(sourceEvidence.writes_authorized).toBe(false);
    expect(verifyPdsePlanArtifact(plan)).toEqual([]);
  });

  test("projects P0-A financial lineage from source APIs through UI and test consumers", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R2",
    });
    expect(plan.p0a_financial_lineage.map_id).toBe("SWENETR-PDSE-P0A-FINANCIAL-LINEAGE-MAP");
    expect(plan.p0a_financial_lineage.affected_flow_ids).toEqual([
      "P0A-COMMISSION-ALLOCATION-DESCENDANT-PRECISION",
      "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT",
      "P0A-FX-REPORTING-CONVERSION",
      "P0A-MERCHANT-INVENTORY-AND-ORDER-LIST",
      "P0A-MERCHANT-SALES-KPI",
      "P0A-OWNER-BUDGET-SURPLUS",
      "P0A-PUBLIC-STOREFRONT-PRICE",
      "P0A-TAHAWY-AGGREGATION-CONTEXT",
    ]);
    const allocationLineage = plan.p0a_financial_lineage.flows.find(
      (flow) => flow.flow_id === "P0A-COMMISSION-ALLOCATION-DESCENDANT-PRECISION",
    );
    expect(allocationLineage.nodes.find((node) => node.node_id === "allocation-release-provenance-gap").kind)
      .toBe("unverified_gap");
    const merchantKpi = plan.p0a_financial_lineage.flows.find(
      (flow) => flow.flow_id === "P0A-MERCHANT-SALES-KPI",
    );
    expect(merchantKpi.nodes.map((node) => node.node_id)).toEqual([
      "merchant-kpi-api",
      "merchant-kpi-ui",
      "merchant-kpi-test",
      "merchant-kpi-tuple-gap",
      "merchant-kpi-format",
    ]);
    expect(merchantKpi.limitations.some((item) => item.includes("without grouping by currency"))).toBe(true);
    const checkout = plan.p0a_financial_lineage.flows.find(
      (flow) => flow.flow_id === "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT",
    );
    expect(checkout.nodes.find((node) => node.node_id === "checkout-precision-migration").kind)
      .toBe("schema_migration");
    expect(checkout.nodes.find((node) => node.node_id === "checkout-migration-test").status)
      .toBe("partial_test_only");
    expect(plan.p0a_financial_lineage.implementation_authorized).toBe(false);
    expect(plan.p0a_financial_lineage.writes_authorized).toBe(false);
    expect(plan.p0a_financial_lineage.migrations_authorized).toBe(false);
    expect(verifyPdsePlanArtifact(plan)).toEqual([]);
  });

  test("rejects P0-A lineage projection drift and stale canonical map hashes", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R2",
    });
    plan.p0a_financial_lineage.flows[0].title = "unverified replacement";
    expect(verifyPdsePlanArtifact(plan)).toContain(
      "P0-A financial lineage projection differs from canonical flows or impacted domains",
    );

    const staleHashPlan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R2",
    });
    staleHashPlan.evidence_hashes.p0a_financial_lineage_map_sha256 =
      "0".repeat(64);
    expect(verifyPdsePlanArtifact(staleHashPlan)).toContain(
      "P0-A financial lineage map hash does not match the canonical repository source",
    );
  });

  test("rejects a source-map digest that differs from the canonical repository file", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R2",
    });
    plan.evidence_hashes.domain_source_evidence_map_sha256 =
      "0000000000000000000000000000000000000000000000000000000000000000";
    expect(verifyPdsePlanArtifact(plan)).toContain(
      "domain source evidence map hash does not match the canonical repository source",
    );
  });

  test("rejects source-file candidates that are changed after impact analysis", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R2",
    });
    plan.domain_source_evidence.candidate_files[0].git_blob_sha =
      "0000000000000000000000000000000000000000";
    expect(verifyPdsePlanArtifact(plan)).toContain(
      "domain source evidence projection differs from canonical source map or impacted domains",
    );
  });

  test("forces finance, data and backend tasks behind the finance contract", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance", "data_schema", "commerce_backend"],
      risk_tier: "R3",
      sensitive_actions: ["ledger_or_reversal"],
    });
    const positions = new Map();
    for (const batch of plan.parallel_batches) {
      for (const workstream of batch.workstreams) positions.set(workstream.id, batch.batch);
    }
    expect(positions.get("ARC")).toBeLessThan(positions.get("FIN"));
    expect(positions.get("FIN")).toBeLessThan(positions.get("DB"));
    expect(positions.get("DB")).toBeLessThan(positions.get("BE"));
    const apiWorkstream = plan.parallel_batches.flatMap((batch) => batch.workstreams)
      .find((workstream) => workstream.id === "API");
    expect(apiWorkstream.dependencies).toContain("BE");
    expect(plan.architecture_dependency_graph.workstream_crosswalk.applied_constraints)
      .toContainEqual(expect.objectContaining({
        from_layer: "L2",
        to_layer: "L9",
        from_workstream: "BE",
        to_workstreams: ["API"],
        edge_kind: "commerce-read-projection",
        confidence: "confirmed",
      }));
    const crosswalk = plan.architecture_dependency_graph.workstream_crosswalk;
    expect(crosswalk.edges).toContainEqual(expect.objectContaining({
      from: "L2",
      to: "L9",
      kind: "commerce-read-projection",
      confidence: "confirmed",
    }));
    const appliedConstraints = crosswalk.applied_constraints;
    expect(appliedConstraints.some((constraint) =>
      constraint.from_layer === "L6" || constraint.to_layer === "L7"
    )).toBe(false);
    expect(appliedConstraints).toEqual(expect.arrayContaining([
      expect.objectContaining({
        from_layer: "L9", to_layer: "L10", from_workstream: "API",
        to_workstreams: ["UI"], edge_kind: "api-to-ui-contract",
      }),
      expect.objectContaining({
        from_layer: "L9", to_layer: "L11", from_workstream: "API",
        to_workstreams: ["QA"], edge_kind: "api-and-read-model-verification",
      }),
      expect.objectContaining({
        from_layer: "L1", to_layer: "L11", from_workstream: "SEC",
        to_workstreams: ["QA"], edge_kind: "security-verification",
      }),
      expect.objectContaining({
        from_layer: "L11", to_layer: "L12", from_workstream: "QA",
        to_workstreams: ["REL"], edge_kind: "release-evidence-gate",
      }),
    ]));
    expect(plan.human_gates.length).toBeGreaterThan(0);
    expect(plan.execution_authorized).toBe(false);
  });

  test("keeps execution and writes disabled across every approval state and elevated authorization combination", () => {
    const cases = [
      {
        name: "proposed",
        approval: { status: "proposed", approved_by: null },
        risk_tier: "R1",
        sensitive_actions: [],
        expectedStatus: "blocked_until_owner_approval",
      },
      {
        name: "owner-approved low-risk planning",
        approval: baseManifest.approval,
        risk_tier: "R1",
        sensitive_actions: [],
        expectedStatus: "planning_only",
        expectedPackageStatus: "planning_only",
      },
      {
        name: "owner-approved but elevated risk",
        approval: baseManifest.approval,
        risk_tier: "R3",
        sensitive_actions: [],
        expectedStatus: "blocked_until_explicit_risk_authorization_and_independent_review",
      },
      {
        name: "owner-approved but sensitive action",
        approval: baseManifest.approval,
        risk_tier: "R2",
        sensitive_actions: ["ledger_or_reversal"],
        expectedStatus: "blocked_until_sensitive_action_authorization",
      },
      {
        name: "superseded",
        approval: { status: "superseded", approved_by: null },
        risk_tier: "R1",
        sensitive_actions: [],
        expectedStatus: "blocked_terminal_approval",
      },
      {
        name: "rejected",
        approval: { status: "rejected", approved_by: null },
        risk_tier: "R1",
        sensitive_actions: [],
        expectedStatus: "blocked_terminal_approval",
      },
    ];

    for (const scenario of cases) {
      const plan = buildImpactPlan({
        ...baseManifest,
        approval: scenario.approval,
        risk_tier: scenario.risk_tier,
        sensitive_actions: scenario.sensitive_actions,
        work_packages: [
          { package_id: "DOC-AUTHORITY", domain: "documentation", depends_on: [], state: "ready", acceptance: ["Review only"] },
        ],
      });

      expect(plan.scheduling_status, scenario.name).toBe(scenario.expectedStatus);
      expect(plan.execution_authorized, scenario.name).toBe(false);
      expect(plan.write_operations, scenario.name).toBe(false);
      expect(plan.surface_impacts.implementation_authorized, scenario.name).toBe(false);
      const packageStatuses = plan.work_package_batches.flatMap((batch) => batch.work_packages)
        .map((item) => item.execution_status);
      if (scenario.expectedPackageStatus) {
        expect(packageStatuses).toEqual([scenario.expectedPackageStatus]);
      } else {
        expect(packageStatuses.every((status) => status !== "planning_only"), scenario.name).toBe(true);
      }
    }
  });

  test("blocks every workstream and package until owner approval is recorded", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      approval: { status: "proposed", approved_by: null },
      work_packages: [
        { package_id: "DOC-PLAN", domain: "documentation", depends_on: [], state: "ready", acceptance: ["Review only"] },
      ],
    });
    expect(plan.scheduling_status).toBe("blocked_until_owner_approval");
    expect(plan.parallel_batches.flatMap((batch) => batch.workstreams)
      .every((item) => item.execution_status === "blocked_until_owner_approval")).toBe(true);
    expect(plan.work_package_batches.flatMap((batch) => batch.work_packages)
      .every((item) => item.execution_status === "blocked_until_owner_approval")).toBe(true);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("requires separate explicit authorization for elevated risk and sensitive actions", () => {
    const elevatedRisk = buildImpactPlan({
      ...baseManifest,
      risk_tier: "R3",
      sensitive_actions: [],
      work_packages: [
        { package_id: "DOC-RISK", domain: "documentation", depends_on: [], state: "ready", acceptance: ["Independent review"] },
      ],
    });
    expect(elevatedRisk.scheduling_status)
      .toBe("blocked_until_explicit_risk_authorization_and_independent_review");
    expect(elevatedRisk.work_package_batches[0].work_packages[0].execution_status)
      .toBe("blocked_until_explicit_risk_authorization_and_independent_review");

    const sensitive = buildImpactPlan({
      ...baseManifest,
      risk_tier: "R2",
      sensitive_actions: ["ledger_or_reversal"],
      work_packages: [
        { package_id: "DOC-SENSITIVE", domain: "documentation", depends_on: [], state: "ready", acceptance: ["Owner authorization"] },
      ],
    });
    expect(sensitive.scheduling_status).toBe("blocked_until_sensitive_action_authorization");
    expect(sensitive.work_package_batches[0].work_packages[0].execution_status)
      .toBe("blocked_until_sensitive_action_authorization");
    expect(sensitive.execution_authorized).toBe(false);
    expect(sensitive.write_operations).toBe(false);
  });

  test("keeps R4 and combined elevated-risk plus sensitive-action plans blocked", () => {
    const r4 = buildImpactPlan({
      ...baseManifest,
      risk_tier: "R4",
      sensitive_actions: [],
      work_packages: [
        { package_id: "DOC-R4", domain: "documentation", depends_on: [], state: "ready", acceptance: ["Independent review"] },
      ],
    });
    expect(r4.scheduling_status)
      .toBe("blocked_until_explicit_risk_authorization_and_independent_review");
    expect(r4.work_package_batches[0].work_packages[0].execution_status)
      .toBe("blocked_until_explicit_risk_authorization_and_independent_review");
    expect(r4.human_gates.join(" ")).toContain("Risk tier R4");

    const combined = buildImpactPlan({
      ...baseManifest,
      risk_tier: "R3",
      sensitive_actions: ["ledger_or_reversal"],
      work_packages: [
        { package_id: "DOC-COMBINED", domain: "documentation", depends_on: [], state: "ready", acceptance: ["Separate approvals"] },
      ],
    });
    expect(combined.scheduling_status)
      .toBe("blocked_until_explicit_risk_authorization_and_independent_review");
    expect(combined.work_package_batches[0].work_packages[0].execution_status)
      .toBe("blocked_until_explicit_risk_authorization_and_independent_review");
    expect(combined.human_gates.join(" ")).toContain("Risk tier R3");
    expect(combined.human_gates.join(" ")).toContain("ledger_or_reversal");
    expect(combined.execution_authorized).toBe(false);
    expect(combined.write_operations).toBe(false);
  });

  test("blocks scheduling until declared change dependencies are resolved", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      dependencies: ["SWN-20261109-ARCH-001"],
    });
    expect(plan.unresolved_change_dependencies).toEqual(["SWN-20261109-ARCH-001"]);
    expect(plan.human_gates.join(" ")).toContain("must be resolved and accepted");
    expect(plan.scheduling_status).toBe("blocked_unresolved_change_dependencies");
    expect(plan.parallel_batches.flatMap((batch) => batch.workstreams)
      .every((workstream) => workstream.execution_status === "blocked_until_change_dependencies_resolved")).toBe(true);
    expect(plan.execution_authorized).toBe(false);
  });

  test("blocks explicit implementation packages until their required contracts are frozen", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["ui"],
      work_packages: [
        { package_id: "UI-IMPLEMENT", domain: "ui", depends_on: [], state: "ready", acceptance: ["UI contract frozen"] },
        { package_id: "DOC-UPDATE", domain: "documentation", depends_on: [], state: "ready", acceptance: ["Docs updated"] },
      ],
    });
    const packages = plan.work_package_batches.flatMap((batch) => batch.work_packages);
    expect(packages.find((item) => item.id === "UI-IMPLEMENT").execution_status)
      .toBe("blocked_until_contract_freeze");
    expect(packages.find((item) => item.id === "DOC-UPDATE").execution_status).toBe("planning_only");
    expect(plan.scheduling_status).toBe("blocked_unfrozen_contracts");
    expect(plan.execution_authorized).toBe(false);
  });

  test("marks explicit work packages blocked while change dependencies remain unresolved", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      dependencies: ["SWN-20261109-ARCH-001"],
      work_packages: [
        { package_id: "PDSE-001", domain: "governance", depends_on: [], state: "ready", acceptance: ["Approved"] },
      ],
    });
    expect(plan.work_package_batches[0].work_packages[0].execution_status)
      .toBe("blocked_until_change_dependencies_resolved");
    expect(plan.scheduling_status).toBe("blocked_unresolved_change_dependencies");
  });

  test("does not generate work packages for rejected or superseded changes", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      approval: { status: "rejected", approved_by: null },
    });
    expect(plan.workstream_count).toBe(0);
    expect(plan.parallel_batches).toEqual([]);
    expect(plan.surface_impacts.review_tasks).toEqual([]);
    expect(plan.surface_impacts.blocked).toBe(true);
    expect(plan.surface_impacts.unmapped_domains).toEqual([]);
    expect(plan.surface_impacts.blocked_domains).toEqual(["documentation", "ui", "ux_journeys"]);
    expect(plan.human_gates.join(" ")).toContain("no work packages are generated");
  });

  test("schedules explicit work packages in deterministic parallel dependency batches", () => {
    const packages = [
      { package_id: "PDSE-001", domain: "governance", depends_on: [], state: "in_progress", acceptance: ["Decision recorded"] },
      { package_id: "PDSE-002", domain: "documentation", depends_on: ["PDSE-001"], state: "in_progress", acceptance: ["Register updated"] },
      { package_id: "PDSE-003", domain: "architecture", depends_on: ["PDSE-001"], state: "proposed", acceptance: ["Map verified"] },
      { package_id: "PDSE-004", domain: "testing", depends_on: ["PDSE-003"], state: "proposed", acceptance: ["Fixtures pass"] },
    ];
    const first = buildWorkPackageLayers(packages);
    expect(first).toEqual(buildWorkPackageLayers(packages));
    expect(first.map((batch) => batch.work_packages.map((item) => item.id))).toEqual([
      ["PDSE-001"],
      ["PDSE-002", "PDSE-003"],
      ["PDSE-004"],
    ]);
    expect(first[1].parallel).toBe(true);
  });

  test("rejects duplicate, unknown, self-referencing and cyclic work-package dependencies", () => {
    const duplicate = validateChangeManifest({
      ...baseManifest,
      work_packages: [
        { package_id: "A", domain: "ui", depends_on: [], state: "ready", acceptance: [] },
        { package_id: "A", domain: "ui", depends_on: [], state: "ready", acceptance: [] },
      ],
    });
    expect(duplicate.join(" ")).toContain("package_id values must be unique");

    const unknown = validateChangeManifest({
      ...baseManifest,
      work_packages: [
        { package_id: "A", domain: "ui", depends_on: ["MISSING"], state: "ready", acceptance: [] },
      ],
    });
    expect(unknown.join(" ")).toContain("unknown dependency: MISSING");

    const cyclic = validateChangeManifest({
      ...baseManifest,
      work_packages: [
        { package_id: "A", domain: "ui", depends_on: ["B"], state: "ready", acceptance: [] },
        { package_id: "B", domain: "ux_journeys", depends_on: ["A"], state: "ready", acceptance: [] },
      ],
    });
    expect(cyclic.join(" ")).toContain("Dependency cycle");

    const malformed = validateChangeManifest({
      ...baseManifest,
      work_packages: [
        { package_id: "A", domain: "ui", depends_on: 42, state: "ready", acceptance: [] },
      ],
    });
    expect(malformed.join(" ")).toContain("work_packages[0].depends_on must be an array");
  });

  test("includes work-package batches in the dry-run impact plan without authorizing execution", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      work_packages: [
        { package_id: "PDSE-001", domain: "governance", depends_on: [], state: "ready", acceptance: ["Approved"] },
        { package_id: "PDSE-002", domain: "documentation", depends_on: ["PDSE-001"], state: "proposed", acceptance: ["Updated"] },
      ],
    });
    expect(plan.work_package_batches.map((batch) => batch.work_packages.map((item) => item.id))).toEqual([
      ["PDSE-001"],
      ["PDSE-002"],
    ]);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("rejects dependency cycles rather than scheduling blocked tasks", () => {
    const cyclic = new Map([
      ["A", { id: "A", dependencies: ["B"] }],
      ["B", { id: "B", dependencies: ["A"] }],
    ]);
    expect(() => topologicalLayers(cyclic)).toThrow(/Dependency cycle/);
  });

  test("sends sensitive actions to explicit human gates", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance"],
      risk_tier: "R3",
      sensitive_actions: ["settlement_or_payout", "reserve_release"],
    });
    expect(plan.human_gates.join(" ")).toContain("separate owner authorization");
  });
});



  test("keeps the checked-in consumer registry aligned with its schema inventory", () => {
    const registry = JSON.parse(readFileSync(
      new URL("../schemas/pdse-contract-consumer-map.json", import.meta.url),
      "utf8",
    ));
    const registrySchema = JSON.parse(readFileSync(
      new URL("../schemas/pdse-contract-consumer-map.schema.json", import.meta.url),
      "utf8",
    ));
    const expectedIds = registrySchema.properties.consumers.items.properties.consumer_id.enum;
    const actualIds = registry.consumers.map((entry) => entry.consumer_id);
    expect(registry.registry_id).toBe("PDSE-CONTRACT-CONSUMER-MAP");
    expect(registry.version).toBe("1.0.0");
    expect(registry.status).toBe("inventory_pending");
    expect(actualIds).toHaveLength(expectedIds.length);
    expect(new Set(actualIds).size).toBe(actualIds.length);
    expect([...actualIds].sort()).toEqual([...expectedIds].sort());
    expect(registry.consumers.every((entry) =>
      entry.review_state === "unreviewed" && entry.required_contracts.length === 0
    )).toBe(true);
    expect(registrySchema.properties.consumers.minItems).toBe(expectedIds.length);
    expect(registrySchema.properties.consumers.maxItems).toBe(expectedIds.length);
  });

describe("PDSE consumer-scoped contract diagnostics integration", () => {
  test("emits diagnostics for all 15 consumers when the full workstream graph is selected", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: [
        "governance", "architecture", "finance", "commerce_backend",
        "data_schema", "api_contracts", "design_system", "ui",
        "ux_journeys", "security", "testing", "integrations",
        "documentation", "release",
      ],
      risk_tier: "R4",
    });
    const registry = JSON.parse(readFileSync(
      new URL("../schemas/pdse-contract-consumer-map.json", import.meta.url),
      "utf8",
    ));
    expect(plan.consumer_contract_diagnostics.consumers.map((item) => item.consumer_id).sort())
      .toEqual(registry.consumers.map((entry) => entry.consumer_id).sort());
    expect(plan.consumer_contract_diagnostics.consumers.every((item) =>
      item.status === "blocked_unreviewed"
    )).toBe(true);
    expect(plan.consumer_contract_diagnostics.implementation_authorized).toBe(false);
    expect(plan.consumer_gate_migration.status).toBe("not_ready");
    expect(plan.consumer_gate_migration.unreviewed_consumers).toHaveLength(15);
    expect(plan.consumer_gate_migration.implementation_authorized).toBe(false);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("reports unreviewed consumers without replacing the legacy gate or authorizing execution", () => {
    const plan = buildImpactPlan(baseManifest);
    expect(plan.consumer_contract_diagnostics.mode).toBe("diagnostic_only");
    expect(plan.consumer_contract_diagnostics.registry_status).toBe("inventory_pending");
    expect(plan.consumer_contract_diagnostics.consumers.length).toBeGreaterThan(0);
    expect(plan.consumer_contract_diagnostics.consumers.every((item) =>
      item.status === "blocked_unreviewed"
    )).toBe(true);
    expect(plan.contract_gate.status).toBe("missing");
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
    expect(plan.consumer_contract_diagnostics.implementation_authorized).toBe(false);
    expect(plan.consumer_gate_migration.status).toBe("not_ready");
    expect(plan.consumer_gate_migration.implementation_authorized).toBe(false);
    expect(plan.consumer_gate_migration.unreviewed_consumers).toEqual(
      expect.arrayContaining(["ARC", "FIN", "UI", "UX"])
    );
  });
});


describe("PDSE legacy contract-gate compatibility parity", () => {
  const consumerIds = [
    "GOV", "ARC", "FIN", "DB", "BE", "API", "DSN",
    "UX", "UI", "SEC", "EXT", "QA", "DOC", "REL", "INT",
  ];
  const legacyBlockedFor = (manifest, plan) => {
    const selected = new Set(plan.parallel_batches.flatMap((batch) =>
      batch.workstreams.map((workstream) => workstream.id)
    ));
    const contracts = manifest.contracts ?? [];
    const globalContractBlock = contracts.length === 0 ||
      contracts.some((contract) => contract.state !== "frozen");
    const blocked = new Set();
    if (globalContractBlock) {
      for (const id of ["DB", "BE", "UI", "EXT"]) {
        if (selected.has(id)) blocked.add(id);
      }
    }
    if (selected.has("UI") && surfaceContract.status !== "frozen") blocked.add("UI");
    return [...blocked].sort();
  };

  const compatibilityRegistry = (blockedIds) => ({
    registry_id: "PDSE-CONTRACT-CONSUMER-MAP",
    version: "1.0.0",
    status: "reviewed",
    consumers: consumerIds.map((consumer_id) => {
      const blocked = blockedIds.includes(consumer_id);
      return {
        consumer_id,
        review_state: blocked ? "reviewed_requirements" : "reviewed_none",
        required_contracts: blocked
          ? [{ contract_id: "LEGACY-GLOBAL-GATE", version: "1.0.0" }]
          : [],
        reviewed_by: "compatibility-test",
        reviewed_at: "2026-11-11T17:00:00Z",
        review_reference: "test-only legacy behavior characterization",
      };
    }),
  });

  test.each([
    ["no declared change contracts", { ...baseManifest, contracts: [] }],
    ["all declared contracts frozen", {
      ...baseManifest,
      contracts: [{ contract_id: "ORDER-API", version: "1.0.0", state: "frozen" }],
    }],
    ["one unrelated draft contract", {
      ...baseManifest,
      contracts: [{ contract_id: "UNRELATED", version: "1.0.0", state: "draft" }],
    }],
    ["mixed frozen and draft contracts", {
      ...baseManifest,
      contracts: [
        { contract_id: "ORDER-API", version: "1.0.0", state: "frozen" },
        { contract_id: "UNRELATED", version: "1.0.0", state: "draft" },
      ],
    }],
    ["architecture-only impact with no UI implementation stream", {
      ...baseManifest,
      domains: ["architecture"],
      contracts: [{ contract_id: "ARCH-DECISION", version: "1.0.0", state: "frozen" }],
    }],
  ])("matches the legacy blocked-workstream set in the compatibility adapter: %s", (_label, manifest) => {
    const plan = buildImpactPlan(manifest);
    const expectedBlocked = legacyBlockedFor(manifest, plan);
    expect(plan.contract_gate.blocked_implementation_workstreams).toEqual(expectedBlocked);

    const registry = compatibilityRegistry(expectedBlocked);
    const resolverBlocked = consumerIds.filter((consumerId) => {
      const result = resolveConsumerContracts({
        consumerId,
        registry,
        observedContracts: [],
      });
      expect(result.implementation_authorized).toBe(false);
      return result.status === "blocked_prerequisites";
    }).sort();

    expect(resolverBlocked).toEqual(expectedBlocked);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });
});


describe("PDSE review-only batch integrity", () => {
  test("publishes batch integrity in the plan and keeps execution unauthorized", () => {
    const plan = buildImpactPlan(baseManifest);
    expect(plan.surface_impacts.review_batch_integrity.status).toBe("complete");
    expect(plan.surface_impacts.review_batch_integrity.implementation_authorized).toBe(false);
    expect(plan.surface_impacts.review_batches.every((batch) =>
      batch.mode === "review-only" && batch.implementation_authorized === false
    )).toBe(true);
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  const batches = [
    { parallel: false, workstreams: [{ id: "UX" }] },
    { parallel: false, workstreams: [{ id: "UI" }] },
  ];

  test("assigns every review task exactly once and preserves dependency layer order", () => {
    const result = buildReviewOnlyBatches(batches, [
      { task_id: "UX-JOURNEY", workstream: "UX" },
      { task_id: "UI-SCREEN", workstream: "UI" },
    ]);
    expect(result.integrity.status).toBe("complete");
    expect(result.batches.map((batch) => batch.tasks.map((task) => task.task_id)))
      .toEqual([["UX-JOURNEY"], ["UI-SCREEN"]]);
    expect(result.batches.every((batch) =>
      batch.mode === "review-only" && batch.implementation_authorized === false
    )).toBe(true);
    expect(result.integrity.implementation_authorized).toBe(false);
  });

  test("reports tasks whose workstream has no dependency-graph node", () => {
    const result = buildReviewOnlyBatches(batches, [
      { task_id: "UNKNOWN-TASK", workstream: "UNKNOWN" },
    ]);
    expect(result.integrity.status).toBe("integrity_error");
    expect(result.integrity.unassigned_task_ids).toEqual(["UNKNOWN-TASK"]);
    expect(result.batches).toEqual([]);
  });

  test("rejects duplicate task identifiers instead of silently double-assigning", () => {
    const result = buildReviewOnlyBatches(batches, [
      { task_id: "DUPLICATE", workstream: "UX" },
      { task_id: "DUPLICATE", workstream: "UI" },
    ]);
    expect(result.integrity.status).toBe("integrity_error");
    expect(result.integrity.duplicate_task_ids).toEqual(["DUPLICATE"]);
    expect(result.integrity.unassigned_task_ids).toEqual(["DUPLICATE", "DUPLICATE"]);
  });

  test("reports missing task identifiers", () => {
    const result = buildReviewOnlyBatches(batches, [
      { workstream: "UX" },
    ]);
    expect(result.integrity.status).toBe("integrity_error");
    expect(result.integrity.missing_task_ids).toEqual(["<task-index-0>"]);
  });
});

describe("PDSE review batch configuration validation", () => {
  test.each([
    ["non-object batch", [null], [{ task_id: "TASK", workstream: "UX" }]],
    ["missing workstreams array", [{ parallel: false }], [{ task_id: "TASK", workstream: "UX" }]],
    ["empty workstreams array", [{ parallel: false, workstreams: [] }], []],
    ["missing parallel flag", [{ workstreams: [{ id: "UX" }] }], []],
    ["parallel flag inconsistent with single workstream", [{ parallel: true, workstreams: [{ id: "UX" }] }], []],
    ["parallel flag inconsistent with multiple workstreams", [{
      parallel: false,
      workstreams: [{ id: "UX" }, { id: "UI" }],
    }], []],
    ["invalid graph workstream", [{ parallel: false, workstreams: [null] }], []],
    ["duplicate graph workstream", [
      { parallel: false, workstreams: [{ id: "UX" }] },
      { parallel: false, workstreams: [{ id: "UX" }] },
    ], []],
    ["non-object review task", [{ parallel: false, workstreams: [{ id: "UX" }] }], [null]],
    ["missing review task workstream", [{ parallel: false, workstreams: [{ id: "UX" }] }], [{ task_id: "TASK" }]],
  ])("rejects %s as configuration_error", (_label, graph, tasks) => {
    const result = buildReviewOnlyBatches(graph, tasks);
    expect(result.integrity.status).toBe("configuration_error");
    expect(result.integrity.configuration_errors.length).toBeGreaterThan(0);
    expect(result.batches).toEqual([]);
    expect(result.integrity.implementation_authorized).toBe(false);
  });
});



describe("PDSE manifest RFC 3339 timestamp parity", () => {
  test("accepts RFC 3339 timezone offsets through 23:59 for created_at and approval.approved_at", () => {
    const manifest = {
      ...baseManifest,
      created_at: "2026-11-10T17:00:00+23:59",
      approval: {
        ...baseManifest.approval,
        approved_at: "2026-11-10T17:00:00-23:59",
      },
    };
    expect(validateChangeManifest(manifest)).toEqual([]);
  });

  test("accepts lowercase RFC 3339 t and z separators", () => {
    const manifest = {
      ...baseManifest,
      created_at: "2026-11-10t17:00:00z",
      approval: {
        ...baseManifest.approval,
        approved_at: "2026-11-10t17:00:00z",
      },
    };
    expect(validateChangeManifest(manifest)).toEqual([]);
  });

  test.each([
    ["created_at offset hour above RFC 3339 range", "created_at", "2026-11-10T17:00:00+24:00"],
    ["created_at offset minute above range", "created_at", "2026-11-10T17:00:00+23:60"],
  ])("rejects %s", (_label, field, value) => {
    const errors = validateChangeManifest({ ...baseManifest, [field]: value });
    expect(errors).toContain(field === "created_at"
      ? "created_at must be an ISO date-time string"
      : "approval.approved_at must be a date-time string or null");
  });
});


describe("PDSE generated work-package execution plan", () => {
  test("materializes every dependency-ordered workstream as a deterministic planning package", () => {
    const plan = buildImpactPlan(baseManifest);
    const packages = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const workstreams = plan.parallel_batches.flatMap((batch) => batch.workstreams);

    expect(plan.generated_work_package_count).toBe(workstreams.length);
    expect(packages.map((item) => item.workstream).sort())
      .toEqual(workstreams.map((item) => item.id).sort());
    expect(new Set(packages.map((item) => item.package_id)).size).toBe(packages.length);
    expect(packages.every((item) =>
      item.state === "proposed" && item.planning_only === true &&
      item.execution_authorized === false && item.required_outputs.length > 0 &&
      item.acceptance.length >= 3
    )).toBe(true);

    const uiPackage = packages.find((item) => item.workstream === "UI");
    expect(uiPackage.domain).toBe("ui");
    expect(uiPackage.depends_on).toEqual(expect.arrayContaining([
      `${baseManifest.change_id}-API`,
      `${baseManifest.change_id}-DSN`,
      `${baseManifest.change_id}-UX`,
    ]));
    expect(uiPackage.execution_status).toBe("blocked_until_contract_freeze");
    expect(uiPackage.execution_authorized).toBe(false);
    expect(packages.find((item) => item.workstream === "INT").depends_on)
      .toEqual(expect.arrayContaining(packages
        .filter((item) => item.workstream !== "INT")
        .map((item) => item.package_id)));
    expect(plan.execution_authorized).toBe(false);
    expect(plan.write_operations).toBe(false);
  });

  test("keeps generated package ordering deterministic for equivalent manifests", () => {
    const first = buildImpactPlan(baseManifest);
    const reordered = buildImpactPlan({
      ...baseManifest,
      domains: [...baseManifest.domains].reverse(),
    });
    expect(first.generated_work_package_batches).toEqual(reordered.generated_work_package_batches);
  });
});


describe("PDSE immutable planning artifacts", () => {
  test("persists the generated plan under its change id and refuses overwrite", () => {
    const root = mkdtempSync(join(tmpdir(), "pdse-plan-artifact-"));
    const plan = { change_id: "SWN-20261112-PLAN-001", execution_authorized: false, batches: [1, 2] };
    try {
      const relativePath = writeImmutablePlanArtifact(root, plan);
      const absolutePath = join(root, relativePath);
      const saved = readFileSync(absolutePath, "utf8");
      expect(JSON.parse(saved)).toEqual(plan);
      expect(relativePath).toBe("artifacts/pdse/plans/SWN-20261112-PLAN-001.plan.json");
      expect(() => writeImmutablePlanArtifact(root, { ...plan, batches: [9] }))
        .toThrow();
      expect(readFileSync(absolutePath, "utf8")).toBe(saved);
      expect(() => writeImmutablePlanArtifact(root, { change_id: "../escape" }))
        .toThrow("plan artifact requires a valid SWENETR change id");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});


describe("PDSE generated plan artifact verifier", () => {
  test("accepts a complete dependency-ordered read-only generated plan", () => {
    const plan = buildImpactPlan(baseManifest);
    expect(verifyPdsePlanArtifact(plan)).toEqual([]);
  });

  test("rejects ownership review tasks without source evidence", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["architecture"],
      risk_tier: "R2",
    });
    const task = plan.surface_impacts.review_tasks.find((item) =>
      item.task_type === "workstream_ownership_review"
    );
    task.evidence_refs = [];
    expect(verifyPdsePlanArtifact(plan)).toContain(
      `surface ownership review task ${task.task_id} lacks evidence or is not non-binding`,
    );

    const missingFocus = buildImpactPlan({
      ...baseManifest,
      domains: ["architecture"],
      risk_tier: "R2",
    });
    const focusTask = missingFocus.surface_impacts.review_tasks.find((item) =>
      item.task_type === "workstream_ownership_review"
    );
    focusTask.decision_focus = "";
    expect(verifyPdsePlanArtifact(missingFocus)).toContain(
      `surface ownership review task ${focusTask.task_id} lacks evidence or is not non-binding`,
    );
  });

  test("rejects surface and journey review tasks without source references", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["architecture"],
      risk_tier: "R2",
    });
    const mappingTask = plan.surface_impacts.review_tasks.find((task) =>
      task.task_id === "MAP-SURFACE-ARCHITECTURE"
    );
    mappingTask.evidence_refs = [];
    expect(verifyPdsePlanArtifact(plan)).toContain(
      "surface review task MAP-SURFACE-ARCHITECTURE lacks source evidence references",
    );
  });

  test("rejects review tasks omitted from or assigned outside their review batches", () => {
    const missing = buildImpactPlan(baseManifest);
    const batch = missing.surface_impacts.review_batches.find((item) => item.tasks.length > 0);
    const removed = batch.tasks.pop();
    expect(verifyPdsePlanArtifact(missing)).toContain(
      `surface review task ${removed.task_id} must be assigned exactly once`,
    );

    const misassigned = buildImpactPlan(baseManifest);
    const targetBatch = misassigned.surface_impacts.review_batches.find((item) => item.tasks.length > 0);
    const task = targetBatch.tasks[0];
    targetBatch.workstreams = targetBatch.workstreams.filter((id) => id !== task.workstream);
    expect(verifyPdsePlanArtifact(misassigned)).toContain(
      `surface review task ${task.task_id} is assigned outside its declared workstream`,
    );
  });

  test("rejects a generated plan that loses its non-execution guard", () => {
    const plan = buildImpactPlan(baseManifest);
    plan.generated_work_package_batches[0].work_packages[0].execution_authorized = true;
    expect(verifyPdsePlanArtifact(plan).some((error) => error.includes("is not planning-only")))
      .toBe(true);
    expect(verifyPdsePlanArtifact({ ...plan, write_operations: true }))
      .toContain("plan must not enable write operations");
  });

  test("rejects architecture constraints that are recorded but absent from scheduled dependencies", () => {
    const plan = buildImpactPlan(baseManifest);
    const ui = plan.parallel_batches.flatMap((batch) => batch.workstreams)
      .find((workstream) => workstream.id === "UI");
    ui.dependencies = ui.dependencies.filter((dependency) => dependency !== "API");
    expect(verifyPdsePlanArtifact(plan)).toContain(
      "applied architecture constraint API -> UI is not enforced by parallel_batches",
    );
  });

  test("rejects graph and ownership projections that differ from canonical repository evidence", () => {
    const graphTamper = buildImpactPlan(baseManifest);
    graphTamper.architecture_dependency_graph.workstream_crosswalk.edges[0].kind = "tampered-edge";
    expect(verifyPdsePlanArtifact(graphTamper)).toContain(
      "projected architecture dependency edges differ from the canonical graph",
    );

    const mappingTamper = buildImpactPlan(baseManifest);
    mappingTamper.architecture_dependency_graph.workstream_crosswalk.mappings
      .find((mapping) => mapping.layer_id === "L2").required_workstreams = ["FIN"];
    expect(verifyPdsePlanArtifact(mappingTamper)).toContain(
      "projected architecture workstream mappings differ from the canonical crosswalk",
    );
  });

  test("rejects applied scheduler constraints that are not backed by a confirmed graph edge", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance", "commerce_backend"],
      risk_tier: "R3",
      sensitive_actions: ["ledger_or_reversal"],
    });
    const constraint = plan.architecture_dependency_graph.workstream_crosswalk.applied_constraints
      .find((item) => item.edge_kind === "commerce-read-projection");
    constraint.edge_kind = "unverified-commerce-edge";
    expect(verifyPdsePlanArtifact(plan)).toContain(
      "applied architecture constraint BE -> API is not backed by its confirmed graph edge",
    );
  });

  test("rejects applied constraints that promote unresolved layer ownership", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["finance", "commerce_backend"],
      risk_tier: "R3",
      sensitive_actions: ["ledger_or_reversal"],
    });
    const crosswalk = plan.architecture_dependency_graph.workstream_crosswalk;
    crosswalk.applied_constraints.push({
      from_layer: "L4",
      to_layer: "L6",
      from_workstream: "FIN",
      to_workstreams: ["FIN"],
      edge_kind: "allocation-to-ledger",
      confidence: "confirmed",
      evidence_refs: crosswalk.edges.find((edge) => edge.from === "L4" && edge.to === "L6").evidence_refs,
    });
    expect(verifyPdsePlanArtifact(plan)).toContain(
      "applied architecture constraint FIN -> FIN uses an unconfirmed workstream mapping",
    );
  });

  test("records the QA-to-release gate for release-scoped plans without inventing UI security work", () => {
    const plan = buildImpactPlan({
      ...baseManifest,
      domains: ["release"],
      risk_tier: "R1",
    });
    const crosswalk = plan.architecture_dependency_graph.workstream_crosswalk;
    expect(crosswalk.applied_constraints).toContainEqual(expect.objectContaining({
      from_layer: "L11",
      to_layer: "L12",
      from_workstream: "QA",
      to_workstreams: ["REL"],
      edge_kind: "release-evidence-gate",
    }));
    expect(crosswalk.scheduling_constraints_applied).toBe(true);
    expect(crosswalk.applied_constraints.some((constraint) => constraint.from_workstream === "SEC"))
      .toBe(false);
    expect(verifyPdsePlanArtifact(plan)).toEqual([]);
  });
});


describe("PDSE plan required-output contract", () => {
  test("rejects malformed batches, package entries, and dependency lists", () => {
    const malformedBatch = buildImpactPlan(baseManifest);
    malformedBatch.generated_work_package_batches[0].work_packages = null;
    expect(verifyPdsePlanArtifact(malformedBatch)).toContain("batch 1 work_packages must be an array");

    const nonIterableBatch = buildImpactPlan(baseManifest);
    nonIterableBatch.generated_work_package_batches[0].work_packages = { invalid: true };
    expect(verifyPdsePlanArtifact(nonIterableBatch)).toContain("batch 1 work_packages must be an array");

    const malformedPackage = buildImpactPlan(baseManifest);
    malformedPackage.generated_work_package_batches[0].work_packages[0] = null;
    expect(verifyPdsePlanArtifact(malformedPackage)).toContain("batch 1 contains a non-object work package");

    const malformedDependencies = buildImpactPlan(baseManifest);
    malformedDependencies.generated_work_package_batches[0].work_packages[0].depends_on = "not-an-array";
    expect(verifyPdsePlanArtifact(malformedDependencies).some((error) =>
      error.includes("dependencies must be an array")
    )).toBe(true);

    const duplicateDependencies = buildImpactPlan(baseManifest);
    const item = duplicateDependencies.generated_work_package_batches.flatMap((batch) => batch.work_packages)
      .find((workPackage) => workPackage.depends_on.length > 0);
    item.depends_on = [item.depends_on[0], item.depends_on[0]];
    expect(verifyPdsePlanArtifact(duplicateDependencies).some((error) =>
      error.includes("dependencies must be unique non-empty identifiers")
    )).toBe(true);
  });

  test("rejects empty, non-string, and duplicate acceptance criteria", () => {
    const empty = buildImpactPlan(baseManifest);
    empty.generated_work_package_batches[0].work_packages[0].acceptance = [" "];
    expect(verifyPdsePlanArtifact(empty).some((error) =>
      error.includes("acceptance criteria must contain only non-empty strings")
    )).toBe(true);

    const nonString = buildImpactPlan(baseManifest);
    nonString.generated_work_package_batches[0].work_packages[0].acceptance = [null];
    expect(verifyPdsePlanArtifact(nonString).some((error) =>
      error.includes("acceptance criteria must contain only non-empty strings")
    )).toBe(true);

    const duplicate = buildImpactPlan(baseManifest);
    const criteria = duplicate.generated_work_package_batches[0].work_packages[0].acceptance;
    duplicate.generated_work_package_batches[0].work_packages[0].acceptance = [criteria[0], criteria[0]];
    expect(verifyPdsePlanArtifact(duplicate).some((error) =>
      error.includes("acceptance criteria must be unique")
    )).toBe(true);
  });

  test("rejects empty, non-string, and duplicate required output declarations", () => {
    const empty = buildImpactPlan(baseManifest);
    empty.generated_work_package_batches[0].work_packages[0].required_outputs = [""];
    expect(verifyPdsePlanArtifact(empty).some((error) =>
      error.includes("required outputs must contain only non-empty strings")
    )).toBe(true);

    const nonString = buildImpactPlan(baseManifest);
    nonString.generated_work_package_batches[0].work_packages[0].required_outputs = [42];
    expect(verifyPdsePlanArtifact(nonString).some((error) =>
      error.includes("required outputs must contain only non-empty strings")
    )).toBe(true);

    const duplicate = buildImpactPlan(baseManifest);
    const outputs = duplicate.generated_work_package_batches[0].work_packages[0].required_outputs;
    duplicate.generated_work_package_batches[0].work_packages[0].required_outputs = [outputs[0], outputs[0]];
    expect(verifyPdsePlanArtifact(duplicate).some((error) =>
      error.includes("required outputs must be unique")
    )).toBe(true);
  });
});


describe("PDSE dependency-aware human review readiness projection", () => {
  test("exposes only root packages for human review and holds downstream packages for acceptance", () => {
    const plan = buildImpactPlan(baseManifest);
    const projection = buildPdseDispatchReadiness(plan);
    const items = projection.batches.flatMap((batch) => batch.work_packages);
    const roots = items.filter((item) => item.depends_on.length === 0);
    const dependents = items.filter((item) => item.depends_on.length > 0);

    expect(projection.package_count).toBe(plan.generated_work_package_count);
    expect(roots.length).toBeGreaterThan(0);
    expect(roots.every((item) => item.readiness === "awaiting_human_review")).toBe(true);
    for (const item of dependents) {
      const upstreamGateBlocked = item.upstream.some((dependency) =>
        dependency.execution_status !== "planning_only" ||
        dependency.readiness === "blocked_by_execution_gate" ||
        dependency.readiness === "blocked_by_upstream_gate"
      );
      if (item.execution_status !== "planning_only") {
        expect(item.readiness).toBe("blocked_by_execution_gate");
      } else if (upstreamGateBlocked) {
        expect(item.readiness).toBe("blocked_by_upstream_gate");
      } else {
        expect(item.readiness).toBe("waiting_for_upstream_acceptance");
        expect(item.next_action).toBe("wait_for_all_upstream_packages_to_be_accepted");
      }
    }
    expect(items.every((item) =>
      item.execution_authorized === false && item.dispatch_allowed === false
    )).toBe(true);
    expect(projection.execution_authorized).toBe(false);
    expect(projection.dispatch_allowed).toBe(false);
    expect(projection.write_operations).toBe(false);
    expect(projection.summary.awaiting_human_review).toBe(roots.length);
    expect(
      projection.summary.waiting_for_upstream_acceptance +
      projection.summary.blocked_by_execution_gate +
      projection.summary.blocked_by_upstream_gate
    ).toBe(dependents.length);
  });

  test("propagates a blocked upstream gate without marking dependent packages dispatchable", () => {
    const plan = buildImpactPlan(baseManifest);
    const firstBatch = plan.generated_work_package_batches[0];
    firstBatch.work_packages[0].execution_status = "blocked_until_owner_approval";
    const projection = buildPdseDispatchReadiness(plan);
    const items = projection.batches.flatMap((batch) => batch.work_packages);
    const dependent = items.find((item) =>
      item.depends_on.includes(firstBatch.work_packages[0].package_id)
    );

    expect(dependent.readiness).toBe("blocked_by_upstream_gate");
    expect(dependent.next_action).toBe("resolve_upstream_execution_gate_before_review");
    expect(dependent.upstream).toEqual(expect.arrayContaining([
      expect.objectContaining({
        package_id: firstBatch.work_packages[0].package_id,
        execution_status: "blocked_until_owner_approval",
      }),
    ]));
    expect(items.every((item) => item.dispatch_allowed === false)).toBe(true);
  });

  test("rejects malformed plans rather than deriving a misleading readiness queue", () => {
    expect(() => buildPdseDispatchReadiness({ engine: "SWENETR-PDSE" }))
      .toThrow("Cannot project dispatch readiness from an invalid plan");
  });
});


describe("PDSE human acceptance synchronization ledger", () => {
  test("records submitted evidence and dependency-ordered human acceptance in a hash chain", () => {
    const plan = buildImpactPlan(baseManifest);
    const packages = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const root = packages.find((item) => item.depends_on.length === 0);
    const dependent = packages.find((item) => item.depends_on.includes(root.package_id));
    const fingerprint = plan.evidence_hashes.impact_fingerprint;
    const events = [
      { sequence: 1, event_id: "evt-root-submit", event_type: "output_submitted", package_id: root.package_id, occurred_at: "2026-11-12T17:00:00Z", source_impact_fingerprint: fingerprint, evidence_ref: Object.fromEntries(root.required_outputs.map((output, index) => [output, `commit:abc123#${index + 1}`])) },
      { sequence: 2, event_id: "evt-root-accept", event_type: "human_accepted", package_id: root.package_id, occurred_at: "2026-11-12T17:01:00Z", source_impact_fingerprint: fingerprint, submission_event_id: "evt-root-submit", reviewer: "project-owner" },
      { sequence: 3, event_id: "evt-dependent-submit", event_type: "output_submitted", package_id: dependent.package_id, occurred_at: "2026-11-12T17:02:00Z", source_impact_fingerprint: fingerprint, evidence_ref: Object.fromEntries(dependent.required_outputs.map((output, index) => [output, `commit:def456#${index + 1}`])) },
      { sequence: 4, event_id: "evt-dependent-accept", event_type: "human_accepted", package_id: dependent.package_id, occurred_at: "2026-11-12T17:03:00Z", source_impact_fingerprint: fingerprint, submission_event_id: "evt-dependent-submit", reviewer: "project-owner" },
    ];
    const ledger = buildPdseSynchronizationLedger(plan, events);
    expect(ledger.event_count).toBe(4);
    expect(ledger.chain_head).toMatch(/^[a-f0-9]{64}$/);
    expect(ledger.events[0].previous_hash).toBe("0".repeat(64));
    expect(ledger.events[1].previous_hash).toBe(ledger.events[0].event_hash);
    expect(verifyPdseSynchronizationLedger(ledger, plan)).toEqual([]);
    const mismatchedPlan = buildImpactPlan({ ...baseManifest, title: "Changed source plan" });
    expect(verifyPdseSynchronizationLedger(ledger, mismatchedPlan))
      .toContain("ledger fingerprint does not match source plan");
    const tampered = structuredClone(ledger);
    tampered.events[0].payload.evidence_ref = "commit:tampered";
    expect(verifyPdseSynchronizationLedger(tampered)).toContain("event 1 hash does not match its payload");
    const malformedSnapshot = structuredClone(ledger);
    malformedSnapshot.packages[0].state = "accepted_without_review";
    expect(verifyPdseSynchronizationLedger(malformedSnapshot))
      .toContain("package snapshot 1 has an unsupported lifecycle state");
    const duplicateSnapshotIdentity = structuredClone(ledger);
    duplicateSnapshotIdentity.packages[1].package_id = duplicateSnapshotIdentity.packages[0].package_id;
    expect(verifyPdseSynchronizationLedger(duplicateSnapshotIdentity))
      .toContain("package snapshot 2 has a missing or duplicate package identity");
    const unknownSnapshotReference = structuredClone(ledger);
    unknownSnapshotReference.events[0].package_id = "missing-package";
    expect(verifyPdseSynchronizationLedger(unknownSnapshotReference))
      .toContain("event 1 references an unknown package snapshot");


    const inconsistentMetadata = structuredClone(ledger);
    inconsistentMetadata.events[0].package_id = "forged-package-id";
    let previousHash = "0".repeat(64);
    const canonicalJson = (value: unknown): string => {
      if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
      if (value && typeof value === "object") {
        return `{${Object.keys(value).sort().map((key) =>
          `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`
        ).join(",")}}`;
      }
      return JSON.stringify(value) ?? "null";
    };
    for (const event of inconsistentMetadata.events) {
      event.previous_hash = previousHash;
      const entry = Object.fromEntries(Object.entries(event).filter(([key]) => key !== "event_hash"));
      event.event_hash = createHash("sha256").update(canonicalJson(entry)).digest("hex");
      previousHash = event.event_hash;
    }
    inconsistentMetadata.chain_head = previousHash;
    expect(verifyPdseSynchronizationLedger(inconsistentMetadata, plan))
      .toContain("event 1 package_id does not match its payload");

    expect(verifyPdseSynchronizationLedger(ledger, { engine: "invalid" }))
      .toContain("source plan is invalid");
    const alteredSnapshot = structuredClone(ledger);
    alteredSnapshot.packages[alteredSnapshot.packages.length - 1].state = "accepted";
    expect(verifyPdseSynchronizationLedger(alteredSnapshot, plan))
      .toContain("ledger package snapshot does not match replayed acceptance events");
    expect(ledger.packages.find((item) => item.package_id === root.package_id).state).toBe("accepted");
    expect(ledger.packages.find((item) => item.package_id === dependent.package_id).state).toBe("accepted");
    expect(ledger.packages.every((item) => item.dispatch_allowed === false)).toBe(true);
    expect(ledger.execution_authorized).toBe(false);
    expect(ledger.implementation_authorized).toBe(false);
    expect(ledger.write_operations).toBe(false);
  });

  test("allows rejected work to be resubmitted with new evidence before final acceptance", () => {
    const plan = buildImpactPlan(baseManifest);
    const root = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages)
      .find((item) => item.depends_on.length === 0);
    const fingerprint = plan.evidence_hashes.impact_fingerprint;
    const common = { package_id: root.package_id, source_impact_fingerprint: fingerprint };
    const events = [
      { ...common, sequence: 1, event_id: "evt-first-submit", event_type: "output_submitted", occurred_at: "2026-11-12T17:00:00Z", evidence_ref: Object.fromEntries(root.required_outputs.map((output, index) => [output, `commit:first#${index + 1}`])) },
      { ...common, sequence: 2, event_id: "evt-first-reject", event_type: "human_rejected", occurred_at: "2026-11-12T17:01:00Z", submission_event_id: "evt-first-submit", reviewer: "project-owner" },
      { ...common, sequence: 3, event_id: "evt-second-submit", event_type: "output_submitted", occurred_at: "2026-11-12T17:02:00Z", evidence_ref: Object.fromEntries(root.required_outputs.map((output, index) => [output, `commit:revision#${index + 1}`])) },
      { ...common, sequence: 4, event_id: "evt-second-accept", event_type: "human_accepted", occurred_at: "2026-11-12T17:03:00Z", submission_event_id: "evt-second-submit", reviewer: "project-owner" },
    ];
    const ledger = buildPdseSynchronizationLedger(plan, events);
    expect(ledger.packages.find((item) => item.package_id === root.package_id))
      .toMatchObject({ state: "accepted", submitted_event_id: "evt-second-submit", decision_event_id: "evt-second-accept" });
    expect(verifyPdseSynchronizationLedger(ledger, plan)).toEqual([]);
  });

  test("snapshots nested evidence references against later caller mutation", () => {
    const plan = buildImpactPlan(baseManifest);
    const root = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages)
      .find((item) => item.depends_on.length === 0);
    const evidenceRef = Object.fromEntries(root.required_outputs.map((output, index) =>
      [output, `commit:immutable#${index + 1}`]
    ));
    const ledger = buildPdseSynchronizationLedger(plan, [{
      sequence: 1,
      event_id: "evt-immutable-evidence",
      event_type: "output_submitted",
      package_id: root.package_id,
      occurred_at: "2026-11-12T17:00:00Z",
      source_impact_fingerprint: plan.evidence_hashes.impact_fingerprint,
      evidence_ref,
    }]);
    evidenceRef[root.required_outputs[0]] = "commit:mutated";
    expect(ledger.events[0].payload.evidence_ref[root.required_outputs[0]])
      .toBe("commit:immutable#1");
    expect(ledger.packages.find((item) => item.package_id === root.package_id)
      .evidence_ref[root.required_outputs[0]]).toBe("commit:immutable#1");
    expect(verifyPdseSynchronizationLedger(ledger, plan)).toEqual([]);
  });

  test("requires one non-empty evidence reference for every required output", () => {
    const plan = buildImpactPlan(baseManifest);
    const root = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages)
      .find((item) => item.depends_on.length === 0);
    const fingerprint = plan.evidence_hashes.impact_fingerprint;
    const common = {
      sequence: 1,
      event_id: "evt-incomplete-evidence",
      event_type: "output_submitted",
      package_id: root.package_id,
      occurred_at: "2026-11-12T17:00:00Z",
      source_impact_fingerprint: fingerprint,
    };
    const completeEvidence = Object.fromEntries(root.required_outputs.map((output, index) =>
      [output, `commit:complete#${index + 1}`]
    ));
    expect(() => buildPdseSynchronizationLedger(plan, [{
      ...common,
      evidence_ref: Object.fromEntries(Object.entries(completeEvidence).slice(1)),
    }])).toThrow("evidence must cover every required output exactly once");
    expect(() => buildPdseSynchronizationLedger(plan, [{
      ...common,
      evidence_ref: { ...completeEvidence, "unrequested output": "commit:extra" },
    }])).toThrow("evidence must cover every required output exactly once");
    const blankEvidence = { ...completeEvidence, [root.required_outputs[0]]: " " };
    expect(() => buildPdseSynchronizationLedger(plan, [{
      ...common,
      evidence_ref: blankEvidence,
    }])).toThrow("requires a non-empty evidence reference for output");
    const ledger = buildPdseSynchronizationLedger(plan, [{
      ...common,
      evidence_ref: completeEvidence,
    }]);
    expect(verifyPdseSynchronizationLedger(ledger, plan)).toEqual([]);
  });

  test("rejects acceptance before all upstream packages are accepted", () => {
    const plan = buildImpactPlan(baseManifest);
    const packages = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const dependent = packages.find((item) => item.depends_on.length > 0);
    const fingerprint = plan.evidence_hashes.impact_fingerprint;
    const events = [
      { sequence: 1, event_id: "evt-submit", event_type: "output_submitted", package_id: dependent.package_id, occurred_at: "2026-11-12T17:00:00Z", source_impact_fingerprint: fingerprint, evidence_ref: Object.fromEntries(dependent.required_outputs.map((output, index) => [output, `commit:xyz#${index + 1}`])) },
      { sequence: 2, event_id: "evt-accept", event_type: "human_accepted", package_id: dependent.package_id, occurred_at: "2026-11-12T17:01:00Z", source_impact_fingerprint: fingerprint, submission_event_id: "evt-submit", reviewer: "project-owner" },
    ];
    expect(() => buildPdseSynchronizationLedger(plan, events))
      .toThrow("cannot be accepted before dependencies");
  });

  test("refuses human acceptance while the package plan gate remains blocked", () => {
    const plan = buildImpactPlan(baseManifest);
    const root = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages)
      .find((item) => item.depends_on.length === 0);
    root.execution_status = "blocked_until_contract_freeze";
    const fingerprint = plan.evidence_hashes.impact_fingerprint;
    const events = [
      { sequence: 1, event_id: "evt-submit-blocked", event_type: "output_submitted", package_id: root.package_id, occurred_at: "2026-11-12T17:00:00Z", source_impact_fingerprint: fingerprint, evidence_ref: Object.fromEntries(root.required_outputs.map((output, index) => [output, `commit:blocked#${index + 1}`])) },
      { sequence: 2, event_id: "evt-accept-blocked", event_type: "human_accepted", package_id: root.package_id, occurred_at: "2026-11-12T17:01:00Z", source_impact_fingerprint: fingerprint, submission_event_id: "evt-submit-blocked", reviewer: "project-owner" },
    ];
    expect(() => buildPdseSynchronizationLedger(plan, events))
      .toThrow("cannot be accepted while its plan execution gate is blocked");
  });

  test("rejects stale fingerprints, duplicate event identities, and malformed event order", () => {
    const plan = buildImpactPlan(baseManifest);
    const root = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages)
      .find((item) => item.depends_on.length === 0);
    const base = { sequence: 1, event_id: "evt-1", event_type: "output_submitted", package_id: root.package_id, occurred_at: "2026-11-12T17:00:00Z", source_impact_fingerprint: plan.evidence_hashes.impact_fingerprint, evidence_ref: Object.fromEntries(root.required_outputs.map((output, index) => [output, `commit:abc#${index + 1}`])) };
    expect(() => buildPdseSynchronizationLedger(plan, [{ ...base, source_impact_fingerprint: "0".repeat(64) }]))
      .toThrow("stale impact fingerprint");
    expect(() => buildPdseSynchronizationLedger(plan, [base, { ...base, sequence: 2 }]))
      .toThrow("duplicate event_id");
    expect(() => buildPdseSynchronizationLedger(plan, [{ ...base, sequence: 2 }]))
      .toThrow("invalid sequence");
  });
});
