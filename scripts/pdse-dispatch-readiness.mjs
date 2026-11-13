import { readFileSync } from "node:fs";
import { verifyPdsePlanArtifact } from "./verify-pdse-plan-artifact.mjs";
import { verifyPdseSynchronizationLedger } from "./pdse-synchronization-ledger.mjs";

const BLOCKED_GATE_PREFIX = "blocked_";
const TERMINAL_PACKAGE_STATES = new Set(["blocked", "superseded", "rejected"]);
const KNOWN_PACKAGE_STATES = new Set([
  "proposed", "awaiting_output", "awaiting_human_decision", "accepted",
  ...TERMINAL_PACKAGE_STATES,
]);

export function buildPdseDispatchReadiness(plan, ledger = null) {
  const validationErrors = verifyPdsePlanArtifact(plan);
  if (validationErrors.length > 0) {
    throw new TypeError(`Cannot project dispatch readiness from an invalid plan: ${validationErrors.join("; ")}`);
  }

  if (ledger !== null) {
    const ledgerErrors = verifyPdseSynchronizationLedger(ledger, plan);
    if (ledgerErrors.length > 0) {
      throw new TypeError(`Cannot project dispatch readiness from an invalid synchronization ledger: ${ledgerErrors.join("; ")}`);
    }
  }
  const acceptedPackageIds = new Set(
    ledger?.packages.filter((item) => item.state === "accepted").map((item) => item.package_id) ?? []
  );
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
          state: acceptedPackageIds.has(dependencyId) ? "accepted" : dependency.state,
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
        !acceptedPackageIds.has(dependency.package_id)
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
            ? acceptedPackageIds.has(workPackage.package_id)
              ? "blocked_by_upstream_gate"
              : "waiting_for_upstream_acceptance"
            : acceptedPackageIds.has(workPackage.package_id)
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
  const sourceFileCandidates = plan.domain_source_evidence?.candidate_files ?? [];
  const p0aFinancialFlows = plan.p0a_financial_lineage?.flows ?? [];
  const reviewTasks = (plan.surface_impacts?.review_batches ?? []).flatMap((batch) =>
    batch.tasks.map((task) => {
      const relevantLayerIds = task.layer_id
        ? [task.layer_id]
        : ["DSN", "UI", "UX"].includes(task.workstream)
          ? ["L10"]
          : [];
      const taskSourceFiles = sourceFileCandidates.filter((file) =>
        relevantLayerIds.some((layerId) => file.layer_ids.includes(layerId))
      );
      const relatedFinancialFlows = p0aFinancialFlows.filter((flow) =>
        relevantLayerIds.some((layerId) => flow.layer_ids.includes(layerId))
      );
      return {
      task_id: task.task_id,
      task_type: task.task_type,
      target: task.target,
      workstream: task.workstream,
      batch: batch.batch,
      layer_id: task.layer_id ?? null,
      domain: task.domain ?? null,
      confidence: task.confidence ?? null,
      acceptance: Array.isArray(task.acceptance) ? [...task.acceptance] : [],
      required_checks: Array.isArray(task.required_checks) ? [...task.required_checks] : [],
      readiness: "awaiting_human_review",
      next_action: task.task_type === "workstream_ownership_review"
        ? "human_review_of_domain_workstream_ownership"
        : task.task_type === "architecture_design_review"
          ? "human_review_of_design_system_impact"
          : task.task_type === "mapping_gap_review" && task.workstream === "UI"
            ? "human_review_of_ui_surface_mapping"
            : task.task_type === "mapping_gap_review" && task.workstream === "UX"
              ? "human_review_of_user_journey_mapping"
              : task.task_type === "screen_review"
                ? "human_review_of_ui_surface"
                : task.task_type === "journey_review"
                  ? "human_review_of_user_journey"
                  : "human_review_of_surface_or_journey_impact",
      evidence_refs: Array.isArray(task.evidence_refs) ? [...task.evidence_refs] : [],
      decision_focus: task.decision_focus ?? null,
      candidate_workstreams: Array.isArray(task.candidate_workstreams)
        ? [...task.candidate_workstreams]
        : [],
      source_file_candidates: taskSourceFiles.map((file) => ({
        file_id: file.file_id,
        path: file.path,
        git_blob_sha: file.git_blob_sha,
        evidence_kind: file.evidence_kind,
        scope: file.scope,
      })),
      related_financial_flow_ids: relatedFinancialFlows.map((flow) => flow.flow_id),
      implementation_authorized: false,
      dispatch_allowed: false,
    };
    })
  );
  return {
    engine: "SWENETR-PDSE",
    projection: "human-review-readiness",
    mode: "read-only-dry-run",
    change_id: plan.change_id,
    source_impact_fingerprint: plan.evidence_hashes.impact_fingerprint,
    package_count: all.length,
    review_task_count: reviewTasks.length,
    ownership_review_task_count: reviewTasks.filter((task) =>
      task.task_type === "workstream_ownership_review"
    ).length,
    source_file_candidate_count: sourceFileCandidates.length,
    financial_lineage_flow_count: p0aFinancialFlows.length,
    p0a_financial_lineage: {
      map_id: plan.p0a_financial_lineage.map_id,
      sha256: plan.p0a_financial_lineage.sha256,
      affected_flow_ids: [...plan.p0a_financial_lineage.affected_flow_ids],
      flows: p0aFinancialFlows,
      implementation_authorized: false,
      writes_authorized: false,
      migrations_authorized: false,
    },
    source_evidence: {
      source_revision: plan.domain_source_evidence.source_revision,
      affected_layers: plan.domain_source_evidence.affected_layers,
      candidate_files: sourceFileCandidates,
      implementation_authorized: false,
      writes_authorized: false,
    },
    summary: {
      accepted: count("accepted"),
      awaiting_human_review: count("awaiting_human_review"),
      waiting_for_upstream_acceptance: count("waiting_for_upstream_acceptance"),
      blocked_by_execution_gate: count("blocked_by_execution_gate"),
      blocked_by_upstream_gate: count("blocked_by_upstream_gate"),
    },
    batches: projectedBatches,
    review_tasks: reviewTasks,
    execution_authorized: false,
    dispatch_allowed: false,
    write_operations: false,
    note: "This projection orders human review only. It does not dispatch work, mutate repository state, or treat proposed packages as accepted.",
  };
}

function main() {
  const filePath = process.argv[2];
  const ledgerPath = process.argv[3];
  if (!filePath) {
    process.stderr.write("Usage: node scripts/pdse-dispatch-readiness.mjs <plan.json> [ledger.json]\n");
    process.exitCode = 2;
    return;
  }
  try {
    const plan = JSON.parse(readFileSync(filePath, "utf8"));
    const ledger = ledgerPath ? JSON.parse(readFileSync(ledgerPath, "utf8")) : null;
    const projection = buildPdseDispatchReadiness(plan, ledger);
    process.stdout.write(`${JSON.stringify(projection, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`Unable to project PDSE dispatch readiness: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith("pdse-dispatch-readiness.mjs")) main();
