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
