import { describe, expect, test } from "bun:test";
import { buildImpactPlan } from "../scripts/pdse-impact-analyzer.mjs";
import { buildPdseSynchronizationLedger } from "../scripts/pdse-synchronization-ledger.mjs";
import { buildPdseDispatchReadiness } from "../scripts/pdse-dispatch-readiness.mjs";

const manifest = {
  change_id: "SWN-20261112-PDSE-GATE",
  title: "Validate terminal package readiness gates",
  source: { kind: "owner_request", reference: "owner-approved regression case" },
  approval: {
    status: "owner_approved",
    approved_by: "project-owner",
    approved_at: "2026-11-12T19:00:00Z",
  },
  created_at: "2026-11-12T19:00:00Z",
  scope: { in_scope: ["PDSE readiness projection"], out_of_scope: ["execution", "writes"] },
  domains: ["documentation"],
  risk_tier: "R1",
  dependencies: [],
  acceptance: ["Terminal package states cannot enter human review"],
  sensitive_actions: [],
};

describe("PDSE dispatch readiness terminal-state gates", () => {
  test.each(["blocked", "superseded", "rejected"])(
    "holds a %s root package and propagates the block downstream",
    (terminalState) => {
      const plan = buildImpactPlan(manifest);
      const packages = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
      const root = packages.find((item) => item.depends_on.length === 0);
      const dependent = packages.find((item) => item.depends_on.includes(root.package_id));
      expect(root).toBeDefined();
      expect(dependent).toBeDefined();

      root.state = terminalState;
      const projection = buildPdseDispatchReadiness(plan);
      const projected = projection.batches.flatMap((batch) => batch.work_packages);
      const projectedRoot = projected.find((item) => item.package_id === root.package_id);
      const projectedDependent = projected.find((item) => item.package_id === dependent.package_id);

      expect(projectedRoot.readiness).toBe("blocked_by_execution_gate");
      expect(projectedRoot.next_action).toBe("resolve_terminal_package_state_before_review");
      expect(projectedDependent.readiness).toBe("blocked_by_upstream_gate");
      expect(projectedDependent.next_action).toBe("resolve_upstream_execution_gate_before_review");
      expect(projected.every((item) =>
        item.execution_authorized === false && item.dispatch_allowed === false
      )).toBe(true);
      expect(projection.execution_authorized).toBe(false);
      expect(projection.dispatch_allowed).toBe(false);
      expect(projection.write_operations).toBe(false);
    },
  );

  test("surfaces unresolved architecture ownership as human-review work without dispatch", () => {
    const plan = buildImpactPlan({
      ...manifest,
      domains: ["architecture"],
      risk_tier: "R2",
    });
    const projection = buildPdseDispatchReadiness(plan);
    expect(projection.review_task_count).toBeGreaterThanOrEqual(5);
    expect(projection.ownership_review_task_count).toBe(5);
    const ownership = projection.review_tasks.filter((task) =>
      task.task_type === "workstream_ownership_review"
    );
    expect(ownership.map((task) => task.task_id)).toEqual([
      "MAP-WORKSTREAM-L3",
      "MAP-WORKSTREAM-L5",
      "MAP-WORKSTREAM-L6",
      "MAP-WORKSTREAM-L7",
      "MAP-WORKSTREAM-L8",
    ]);
    expect(ownership.every((task) =>
      task.readiness === "awaiting_human_review" &&
      task.next_action === "human_review_of_domain_workstream_ownership" &&
      task.workstream === "ARC" &&
      task.evidence_refs.length > 0 &&
      typeof task.decision_focus === "string" && task.decision_focus.length > 30 &&
      task.implementation_authorized === false &&
      task.dispatch_allowed === false
    )).toBe(true);
    const referralOwnership = ownership.find((task) => task.task_id === "MAP-WORKSTREAM-L5");
    expect(referralOwnership.source_file_candidates.map((file) => file.file_id)).toEqual(
      expect.arrayContaining(["SRC-REFERRAL-ATTRIBUTION", "SRC-REFERRAL-SNAPSHOT"]),
    );
    expect(projection.source_file_candidate_count).toBeGreaterThan(0);
    expect(projection.source_evidence.implementation_authorized).toBe(false);
    expect(projection.source_evidence.writes_authorized).toBe(false);
    expect(projection.financial_lineage_flow_count).toBe(8);
    expect(projection.p0a_financial_lineage.implementation_authorized).toBe(false);
    expect(projection.p0a_financial_lineage.migrations_authorized).toBe(false);
    const designReview = projection.review_tasks.find((task) =>
      task.task_id === "ARCH-DESIGN-SYSTEM-IMPACT"
    );
    expect(designReview.related_financial_flow_ids).toEqual(expect.arrayContaining([
      "P0A-PUBLIC-STOREFRONT-PRICE",
      "P0A-MERCHANT-SALES-KPI",
      "P0A-OWNER-BUDGET-SURPLUS",
      "P0A-TAHAWY-AGGREGATION-CONTEXT",
      "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT",
      "P0A-MERCHANT-INVENTORY-AND-ORDER-LIST",
      "P0A-FX-REPORTING-CONVERSION",
      "P0A-COMMISSION-ALLOCATION-DESCENDANT-PRECISION",
    ]));
    const allocationLineage = projection.p0a_financial_lineage.flows.find((flow) =>
      flow.flow_id === "P0A-COMMISSION-ALLOCATION-DESCENDANT-PRECISION"
    );
    expect(allocationLineage.nodes.find((node) => node.node_id === "allocation-release-provenance-gap").kind)
      .toBe("unverified_gap");
    const checkoutLineage = projection.p0a_financial_lineage.flows.find((flow) =>
      flow.flow_id === "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT"
    );
    expect(checkoutLineage.nodes.find((node) => node.node_id === "checkout-precision-migration")).toMatchObject({
      kind: "schema_migration",
      file_id: "MIG-PRODUCT-ORDER-PRECISION",
    });
    expect(projection.review_tasks).toContainEqual(expect.objectContaining({
      task_id: "MAP-SURFACE-ARCHITECTURE",
      workstream: "UI",
      readiness: "awaiting_human_review",
      next_action: "human_review_of_ui_surface_mapping",
    }));
    expect(projection.review_tasks).toContainEqual(expect.objectContaining({
      task_id: "MAP-JOURNEY-ARCHITECTURE",
      workstream: "UX",
      readiness: "awaiting_human_review",
      next_action: "human_review_of_user_journey_mapping",
    }));
    expect(projection.review_tasks).toContainEqual(expect.objectContaining({
      task_id: "ARCH-DESIGN-SYSTEM-IMPACT",
      task_type: "architecture_design_review",
      workstream: "DSN",
      readiness: "awaiting_human_review",
      next_action: "human_review_of_design_system_impact",
    }));
    const designReview = projection.review_tasks.find((task) =>
      task.task_id === "ARCH-DESIGN-SYSTEM-IMPACT"
    );
    expect(designReview.required_checks.length).toBeGreaterThan(0);
    expect(designReview.acceptance.length).toBeGreaterThan(0);
    expect(designReview.source_file_candidates.map((file) => file.file_id)).toEqual(
      expect.arrayContaining(["UI-STOREFRONT", "UI-MERCHANT-DASHBOARD", "UI-OWNER-DEVELOPER"]),
    );
    expect(projection.execution_authorized).toBe(false);
    expect(projection.dispatch_allowed).toBe(false);
    expect(projection.write_operations).toBe(false);
  });

  test("keeps architecture review tasks pending even when an implementation package is accepted", () => {
    const plan = buildImpactPlan({
      ...manifest,
      domains: ["architecture"],
      risk_tier: "R2",
    });
    const root = plan.generated_work_package_batches
      .flatMap((batch) => batch.work_packages)
      .find((item) => item.depends_on.length === 0);
    const fingerprint = plan.evidence_hashes.impact_fingerprint;
    const ledger = buildPdseSynchronizationLedger(plan, [
      {
        sequence: 1,
        event_id: "evt-architecture-root-output",
        event_type: "output_submitted",
        package_id: root.package_id,
        occurred_at: "2026-11-13T07:00:00Z",
        source_impact_fingerprint: fingerprint,
        evidence_ref: Object.fromEntries(root.required_outputs.map((output, index) =>
          [output, `commit:architecture-root#${index + 1}`]
        )),
      },
      {
        sequence: 2,
        event_id: "evt-architecture-root-accepted",
        event_type: "human_accepted",
        package_id: root.package_id,
        occurred_at: "2026-11-13T07:01:00Z",
        source_impact_fingerprint: fingerprint,
        submission_event_id: "evt-architecture-root-output",
        reviewer: "project-owner",
      },
    ]);
    const projection = buildPdseDispatchReadiness(plan, ledger);
    expect(projection.batches.flatMap((batch) => batch.work_packages)
      .find((item) => item.package_id === root.package_id).readiness).toBe("accepted");
    expect(projection.ownership_review_task_count).toBe(5);
    expect(projection.review_tasks.every((task) =>
      task.readiness === "awaiting_human_review" &&
      task.implementation_authorized === false &&
      task.dispatch_allowed === false
    )).toBe(true);
  });

  test("derives accepted readiness only from a verified synchronization ledger", () => {
    const plan = buildImpactPlan(manifest);
    const packages = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const root = packages.find((item) => item.depends_on.length === 0);
    const downstream = packages.find((item) => item.depends_on.includes(root.package_id));
    const fingerprint = plan.evidence_hashes.impact_fingerprint;
    const ledger = buildPdseSynchronizationLedger(plan, [
      {
        sequence: 1,
        event_id: "evt-root-output",
        event_type: "output_submitted",
        package_id: root.package_id,
        occurred_at: "2026-11-12T19:10:00Z",
        source_impact_fingerprint: fingerprint,
        evidence_ref: Object.fromEntries(root.required_outputs.map((output, index) =>
          [output, `commit:root#${index + 1}`]
        )),
      },
      {
        sequence: 2,
        event_id: "evt-root-accepted",
        event_type: "human_accepted",
        package_id: root.package_id,
        occurred_at: "2026-11-12T19:11:00Z",
        source_impact_fingerprint: fingerprint,
        submission_event_id: "evt-root-output",
        reviewer: "project-owner",
      },
    ]);

    root.state = "proposed";
    const projection = buildPdseDispatchReadiness(plan, ledger);
    const projected = projection.batches.flatMap((batch) => batch.work_packages);
    expect(projected.find((item) => item.package_id === root.package_id))
      .toMatchObject({ readiness: "accepted", next_action: "none_package_accepted" });
    expect(projected.find((item) => item.package_id === downstream.package_id))
      .toMatchObject({ readiness: "awaiting_human_review", next_action: "human_review_of_root_work_package" });
    expect(projection.summary.accepted).toBe(1);

    const forgedPlan = buildImpactPlan(manifest);
    const forgedPackages = forgedPlan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const forgedRoot = forgedPackages.find((item) => item.depends_on.length === 0);
    forgedRoot.state = "accepted";
    const forgedProjection = buildPdseDispatchReadiness(forgedPlan);
    const forgedItems = forgedProjection.batches.flatMap((batch) => batch.work_packages);
    expect(forgedItems.find((item) => item.package_id === forgedRoot.package_id))
      .toMatchObject({ readiness: "awaiting_human_review", next_action: "human_review_of_root_work_package" });
    expect(forgedProjection.summary.accepted).toBe(0);
    expect(projection.execution_authorized).toBe(false);
    expect(projection.dispatch_allowed).toBe(false);
    expect(projection.write_operations).toBe(false);
  });

  test("rejects a forged accepted package snapshot before projecting readiness", () => {
    const plan = buildImpactPlan(manifest);
    const packages = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const downstream = packages.find((item) => item.depends_on.length > 0);
    const ledger = buildPdseSynchronizationLedger(plan);

    ledger.packages.find((item) => item.package_id === downstream.package_id).state = "accepted";

    expect(() => buildPdseDispatchReadiness(plan, ledger))
      .toThrow("Cannot project dispatch readiness from an invalid synchronization ledger");
  });

  test("fails closed for missing or unknown package lifecycle states", () => {
    for (const invalidState of ["", "completed_without_acceptance"]) {
      const plan = buildImpactPlan(manifest);
      const root = plan.generated_work_package_batches
        .flatMap((batch) => batch.work_packages)
        .find((item) => item.depends_on.length === 0);
      root.state = invalidState;
      expect(() => buildPdseDispatchReadiness(plan))
        .toThrow(/unsupported package state/);
    }
  });

});
