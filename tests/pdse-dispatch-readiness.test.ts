import { describe, expect, test } from "bun:test";
import { buildImpactPlan } from "../scripts/pdse-impact-analyzer.mjs";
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

  test("marks accepted packages complete and rejects acceptance ahead of dependencies", () => {
    const acceptedPlan = buildImpactPlan(manifest);
    const acceptedPackages = acceptedPlan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const acceptedRoot = acceptedPackages.find((item) => item.depends_on.length === 0);
    const downstream = acceptedPackages.find((item) => item.depends_on.includes(acceptedRoot.package_id));
    acceptedRoot.state = "accepted";

    const acceptedProjection = buildPdseDispatchReadiness(acceptedPlan);
    const acceptedItems = acceptedProjection.batches.flatMap((batch) => batch.work_packages);
    expect(acceptedItems.find((item) => item.package_id === acceptedRoot.package_id))
      .toMatchObject({ readiness: "accepted", next_action: "none_package_accepted" });
    expect(acceptedItems.find((item) => item.package_id === downstream.package_id))
      .toMatchObject({ readiness: "awaiting_human_review", next_action: "human_review_of_root_work_package" });
    expect(acceptedProjection.summary.accepted).toBe(1);

    const inconsistentPlan = buildImpactPlan(manifest);
    const inconsistentPackages = inconsistentPlan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
    const inconsistentRoot = inconsistentPackages.find((item) => item.depends_on.length === 0);
    const inconsistentDependent = inconsistentPackages.find((item) => item.depends_on.includes(inconsistentRoot.package_id));
    inconsistentDependent.state = "accepted";
    const inconsistentProjection = buildPdseDispatchReadiness(inconsistentPlan);
    const inconsistentItems = inconsistentProjection.batches.flatMap((batch) => batch.work_packages);
    expect(inconsistentItems.find((item) => item.package_id === inconsistentDependent.package_id))
      .toMatchObject({
        readiness: "blocked_by_upstream_gate",
        next_action: "resolve_upstream_execution_gate_before_review",
      });
    expect(inconsistentProjection.execution_authorized).toBe(false);
    expect(inconsistentProjection.dispatch_allowed).toBe(false);
    expect(inconsistentProjection.write_operations).toBe(false);
  });


  test("fails closed for missing or unknown package lifecycle states", () => {
    for (const invalidState of [undefined, "", "completed_without_acceptance"]) {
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
