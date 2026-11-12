import { readFileSync } from "node:fs";
import { verifyPdsePlanArtifact } from "./verify-pdse-plan-artifact.mjs";

const BLOCKED_GATE_PREFIX = "blocked_";
const TERMINAL_PACKAGE_STATES = new Set(["blocked", "superseded", "rejected"]);
const KNOWN_PACKAGE_STATES = new Set([
  "proposed", "awaiting_output", "awaiting_human_decision", "accepted",
  ...TERMINAL_PACKAGE_STATES,
]);

export function buildPdseDispatchReadiness(plan) {
  const validationErrors = verifyPdsePlanArtifact(plan);
  if (validationErrors.length > 0) {
    throw new TypeError(`Cannot project dispatch readiness from an invalid plan: ${validationErrors.join("; ")}`);
  }

  const packages = plan.generated_work_package_batches.flatMap((batch) =>
    batch.work_packages.map((workPackage) => ({
      ...workPackage,
      batch: batch.batch,
    }))
  );
  for (const workPackage of packages) {
    if (workPackage.state != null && !KNOWN_PACKAGE_STATES.has(workPackage.state)) {
      throw new TypeError(`Cannot project dispatch readiness for package ${workPackage.package_id}: unsupported package state ${String(workPackage.state)}`);
    }
  }
  const packageById = new Map(packages.map((workPackage) => [workPackage.package_id, workPackage]));
  const readinessById = new Map();
  const projectedBatches = plan.generated_work_package_batches.map((batch) => ({
    batch: batch.batch,
    parallel: batch.parallel,
    work_packages: batch.work_packages.map((workPackage) => {
      const upstream = workPackage.depends_on.map((dependencyId) => {
        const dependency = packageById.get(dependencyId);
        return {
          package_id: dependencyId,
          state: dependency.state,
          execution_status: dependency.execution_status,
          readiness: readinessById.get(dependencyId)?.readiness ?? "not_scheduled",
        };
      });
      const blockedUpstream = upstream.filter((dependency) =>
        dependency.execution_status !== "planning_only" ||
        dependency.readiness === "blocked_by_execution_gate" ||
        dependency.readiness === "blocked_by_upstream_gate"
      );
      const unacceptedUpstream = upstream.filter((dependency) =>
        dependency.state !== "accepted"
      );
      const terminalPackageState = TERMINAL_PACKAGE_STATES.has(workPackage.state);
      const gateBlocked = terminalPackageState ||
        workPackage.execution_status !== "planning_only" ||
        workPackage.execution_status.startsWith(BLOCKED_GATE_PREFIX);
      const readiness = gateBlocked
        ? "blocked_by_execution_gate"
        : blockedUpstream.length > 0
          ? "blocked_by_upstream_gate"
          : unacceptedUpstream.length > 0
            ? workPackage.state === "accepted"
              ? "blocked_by_upstream_gate"
              : "waiting_for_upstream_acceptance"
            : workPackage.state === "accepted"
              ? "accepted"
              : "awaiting_human_review";
      const nextAction = readiness === "accepted"
        ? "none_package_accepted"
        : readiness === "blocked_by_execution_gate"
        ? terminalPackageState
          ? "resolve_terminal_package_state_before_review"
          : "resolve_declared_gate_with_required_human_approval"
        : readiness === "blocked_by_upstream_gate"
          ? "resolve_upstream_execution_gate_before_review"
          : readiness === "waiting_for_upstream_acceptance"
            ? "wait_for_all_upstream_packages_to_be_accepted"
            : "human_review_of_root_work_package";
      const projection = {
        package_id: workPackage.package_id,
        workstream: workPackage.workstream,
        batch: batch.batch,
        depends_on: [...workPackage.depends_on],
        execution_status: workPackage.execution_status,
        readiness,
        next_action: nextAction,
        upstream,
        execution_authorized: false,
        dispatch_allowed: false,
      };
      readinessById.set(workPackage.package_id, projection);
      return projection;
    }),
  }));

  const all = [...readinessById.values()];
  const count = (readiness) => all.filter((item) => item.readiness === readiness).length;
  return {
    engine: "SWENETR-PDSE",
    projection: "human-review-readiness",
    mode: "read-only-dry-run",
    change_id: plan.change_id,
    source_impact_fingerprint: plan.evidence_hashes.impact_fingerprint,
    package_count: all.length,
    summary: {
      accepted: count("accepted"),
      awaiting_human_review: count("awaiting_human_review"),
      waiting_for_upstream_acceptance: count("waiting_for_upstream_acceptance"),
      blocked_by_execution_gate: count("blocked_by_execution_gate"),
      blocked_by_upstream_gate: count("blocked_by_upstream_gate"),
    },
    batches: projectedBatches,
    execution_authorized: false,
    dispatch_allowed: false,
    write_operations: false,
    note: "This projection orders human review only. It does not dispatch work, mutate repository state, or treat proposed packages as accepted.",
  };
}

function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    process.stderr.write("Usage: node scripts/pdse-dispatch-readiness.mjs <plan.json>\n");
    process.exitCode = 2;
    return;
  }
  try {
    const plan = JSON.parse(readFileSync(filePath, "utf8"));
    const projection = buildPdseDispatchReadiness(plan);
    process.stdout.write(`${JSON.stringify(projection, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`Unable to project PDSE dispatch readiness: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith("pdse-dispatch-readiness.mjs")) main();
