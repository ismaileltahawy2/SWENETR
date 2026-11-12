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
});
