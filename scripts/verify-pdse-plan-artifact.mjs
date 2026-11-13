import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { buildPdseDomainWorkstreamProjection } from "./verify-pdse-domain-workstream-crosswalk.mjs";
import { buildPdseDomainSourceEvidenceProjection, verifyPdseDomainSourceEvidenceMap } from "./verify-pdse-domain-source-evidence-map.mjs";
import { buildPdseP0AFinancialLineageProjection, verifyPdseP0AFinancialLineageMap } from "./verify-pdse-p0a-financial-lineage-map.mjs";

function loadCanonicalArchitectureEvidence() {
  try {
    const graphBytes = readFileSync(new URL("../schemas/pdse-domain-dependency-graph.json", import.meta.url));
    const crosswalkBytes = readFileSync(new URL("../schemas/pdse-domain-workstream-crosswalk.json", import.meta.url));
    const sourceMapBytes = readFileSync(new URL("../schemas/pdse-domain-source-evidence-map.json", import.meta.url));
    const p0aLineageBytes = readFileSync(new URL("../schemas/pdse-p0a-financial-lineage-map.json", import.meta.url));
    const graph = JSON.parse(graphBytes.toString("utf8"));
    const crosswalk = JSON.parse(crosswalkBytes.toString("utf8"));
    const sourceMap = JSON.parse(sourceMapBytes.toString("utf8"));
    const p0aLineageMap = JSON.parse(p0aLineageBytes.toString("utf8"));
    const sourceMapErrors = verifyPdseDomainSourceEvidenceMap(sourceMap);
    const p0aLineageErrors = verifyPdseP0AFinancialLineageMap(p0aLineageMap, sourceMap);
    if (sourceMapErrors.length > 0 || p0aLineageErrors.length > 0) return null;
    return {
      graph,
      graph_sha256: createHash("sha256").update(graphBytes).digest("hex"),
      crosswalk,
      crosswalk_projection: buildPdseDomainWorkstreamProjection(crosswalk),
      crosswalk_sha256: createHash("sha256").update(crosswalkBytes).digest("hex"),
      source_map,
      source_map_sha256: createHash("sha256").update(sourceMapBytes).digest("hex"),
      p0a_lineage_map: p0aLineageMap,
      p0a_lineage_map_sha256: createHash("sha256").update(p0aLineageBytes).digest("hex"),
    };
  } catch {
    return null;
  }
}

export function verifyPdsePlanArtifact(plan) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return ["plan must be a JSON object"];
  }
  if (plan.engine !== "SWENETR-PDSE") errors.push("plan engine is not SWENETR-PDSE");
  if (plan.mode !== "read-only-dry-run") errors.push("plan mode must be read-only-dry-run");
  if (plan.execution_authorized !== false) errors.push("plan must not authorize execution");
  if (plan.write_operations !== false) errors.push("plan must not enable write operations");
  if (plan.surface_impacts !== undefined) {
    const surface = plan.surface_impacts;
    if (!surface || typeof surface !== "object" || Array.isArray(surface)) {
      errors.push("surface impact metadata must be an object");
    } else {
      const tasks = surface.review_tasks;
      const batches = surface.review_batches;
      const integrity = surface.review_batch_integrity;
      if (!Array.isArray(tasks) || !Array.isArray(batches)) {
        errors.push("surface review tasks and batches must be arrays");
      } else {
        const taskById = new Map();
        for (const [index, task] of tasks.entries()) {
          if (!task || typeof task !== "object" || Array.isArray(task) ||
              typeof task.task_id !== "string" || !task.task_id.trim() ||
              typeof task.workstream !== "string" || !task.workstream.trim()) {
            errors.push(`surface review task ${index + 1} has an invalid identity or workstream`);
            continue;
          }
          if (taskById.has(task.task_id)) errors.push(`surface review task ${task.task_id} is duplicated`);
          if (task.task_type === "workstream_ownership_review" &&
              (task.workstream !== "ARC" || task.state !== "proposed" ||
                !/^L(?:[0-9]|1[0-2])$/.test(task.layer_id ?? "") ||
                typeof task.domain !== "string" || !task.domain.trim() ||
                typeof task.decision_focus !== "string" || !task.decision_focus.trim() ||
                !Array.isArray(task.candidate_workstreams) || task.candidate_workstreams.length === 0 ||
                task.candidate_workstreams.some((id) => typeof id !== "string" || !id.trim()) ||
                !Array.isArray(task.evidence_refs) || task.evidence_refs.length === 0 ||
                task.evidence_refs.some((ref) => typeof ref !== "string" || !ref.trim()))) {
            errors.push(`surface ownership review task ${task.task_id} lacks evidence or is not non-binding`);
          }
          if (task.task_type === "architecture_design_review" &&
              (task.workstream !== "DSN" || task.state !== "proposed" ||
                task.target !== "shared_design_system" ||
                !Array.isArray(task.evidence_refs) || task.evidence_refs.length === 0 ||
                task.evidence_refs.some((ref) => typeof ref !== "string" || !ref.trim()) ||
                !Array.isArray(task.required_checks) || task.required_checks.length === 0 ||
                task.required_checks.some((check) => typeof check !== "string" || !check.trim()))) {
            errors.push(`surface design-system review task ${task.task_id} lacks evidence or required checks`);
          }
          if (["screen_review", "journey_review", "mapping_gap_review"].includes(task.task_type) &&
              (!Array.isArray(task.evidence_refs) || task.evidence_refs.length === 0 ||
                task.evidence_refs.some((ref) => typeof ref !== "string" || !ref.trim()))) {
            errors.push(`surface review task ${task.task_id} lacks source evidence references`);
          }
          taskById.set(task.task_id, task);
        }
        const assignmentCounts = new Map([...taskById.keys()].map((id) => [id, 0]));
        for (const [index, batch] of batches.entries()) {
          if (!batch || typeof batch !== "object" || Array.isArray(batch) ||
              !Array.isArray(batch.workstreams) || !Array.isArray(batch.tasks) ||
              batch.mode !== "review-only" || batch.implementation_authorized !== false) {
            errors.push(`surface review batch ${index + 1} is malformed or authorizes implementation`);
            continue;
          }
          for (const item of batch.tasks) {
            if (!item || typeof item !== "object" || typeof item.task_id !== "string") {
              errors.push(`surface review batch ${index + 1} contains an invalid task`);
              continue;
            }
            const canonical = taskById.get(item.task_id);
            if (!canonical) {
              errors.push(`surface review batch ${index + 1} references unknown task ${item.task_id}`);
              continue;
            }
            assignmentCounts.set(item.task_id, (assignmentCounts.get(item.task_id) ?? 0) + 1);
            if (item.workstream !== canonical.workstream ||
                !batch.workstreams.includes(canonical.workstream)) {
              errors.push(`surface review task ${item.task_id} is assigned outside its declared workstream`);
            }
          }
        }
        for (const [taskId, count] of assignmentCounts) {
          if (count !== 1) errors.push(`surface review task ${taskId} must be assigned exactly once`);
        }
      }
      if (!integrity || typeof integrity !== "object" ||
          integrity.status !== "complete" ||
          !Array.isArray(integrity.missing_task_ids) || integrity.missing_task_ids.length !== 0 ||
          !Array.isArray(integrity.duplicate_task_ids) || integrity.duplicate_task_ids.length !== 0 ||
          !Array.isArray(integrity.unassigned_task_ids) || integrity.unassigned_task_ids.length !== 0 ||
          !Array.isArray(integrity.configuration_errors) || integrity.configuration_errors.length !== 0 ||
          integrity.implementation_authorized !== false) {
        errors.push("surface review batch integrity must be complete and non-authorizing");
      }
    }
  }
  if (plan.architecture_dependency_graph !== undefined) {
    const architecture = plan.architecture_dependency_graph;
    if (!architecture || typeof architecture !== "object" || Array.isArray(architecture)) {
      errors.push("architecture dependency graph metadata must be an object");
    } else {
      if (architecture.graph_id !== "SWENETR-PDSE-DOMAIN-DEPENDENCY-GRAPH") {
        errors.push("architecture dependency graph identity is invalid");
      }
      if (typeof architecture.version !== "string" || !/^\d+\.\d+\.\d+$/.test(architecture.version)) {
        errors.push("architecture dependency graph version is invalid");
      }
      if (!/^[a-f0-9]{64}$/.test(architecture.sha256 ?? "") ||
          architecture.sha256 !== plan.evidence_hashes?.domain_dependency_graph_sha256) {
        errors.push("architecture dependency graph hash does not match plan evidence");
      }
      if (!Array.isArray(architecture.layer_batches) ||
          architecture.layer_batches.some((batch, index) =>
            !batch || batch.batch !== index + 1 || !Array.isArray(batch.layers) ||
            batch.layers.length === 0 || batch.parallel !== (batch.layers.length > 1)
          )) {
        errors.push("architecture dependency graph batches are invalid");
      }
      if (architecture.execution_authorized !== false ||
          architecture.writes_authorized !== false ||
          architecture.release_authorized !== false) {
        errors.push("architecture dependency graph must preserve no-execution guards");
      }
      const crosswalk = architecture.workstream_crosswalk;
      const canonicalArchitectureEvidence = loadCanonicalArchitectureEvidence();
      const sourceEvidence = plan.domain_source_evidence;
      if (!canonicalArchitectureEvidence) {
        errors.push("canonical architecture graph or crosswalk evidence could not be loaded");
      } else {
        if (plan.evidence_hashes?.domain_source_evidence_map_sha256 !== canonicalArchitectureEvidence.source_map_sha256) {
          errors.push("domain source evidence map hash does not match the canonical repository source");
        }
        if (!sourceEvidence || typeof sourceEvidence !== "object" || Array.isArray(sourceEvidence)) {
          errors.push("domain source evidence projection must be an object");
        } else {
          const expectedSourceEvidence = buildPdseDomainSourceEvidenceProjection(
            canonicalArchitectureEvidence.source_map,
            plan.impacted_domains,
            canonicalArchitectureEvidence.source_map_sha256,
          );
          if (JSON.stringify(sourceEvidence) !== JSON.stringify(expectedSourceEvidence)) {
            errors.push("domain source evidence projection differs from canonical source map or impacted domains");
          }
        }
        if (plan.evidence_hashes?.p0a_financial_lineage_map_sha256 !== canonicalArchitectureEvidence.p0a_lineage_map_sha256) {
          errors.push("P0-A financial lineage map hash does not match the canonical repository source");
        }
        const p0aLineage = plan.p0a_financial_lineage;
        if (!p0aLineage || typeof p0aLineage !== "object" || Array.isArray(p0aLineage)) {
          errors.push("P0-A financial lineage projection must be an object");
        } else {
          const expectedP0ALineage = buildPdseP0AFinancialLineageProjection(
            canonicalArchitectureEvidence.p0a_lineage_map,
            plan.impacted_domains,
            canonicalArchitectureEvidence.source_map,
            canonicalArchitectureEvidence.p0a_lineage_map_sha256,
          );
          if (JSON.stringify(p0aLineage) !== JSON.stringify(expectedP0ALineage)) {
            errors.push("P0-A financial lineage projection differs from canonical flows or impacted domains");
          }
        }
      }
      if (canonicalArchitectureEvidence) {
        if (architecture.sha256 !== canonicalArchitectureEvidence.graph_sha256 ||
            plan.evidence_hashes?.domain_dependency_graph_sha256 !== canonicalArchitectureEvidence.graph_sha256) {
          errors.push("architecture dependency graph does not match the canonical repository source");
        }
        if (crosswalk?.sha256 !== canonicalArchitectureEvidence.crosswalk_sha256 ||
            plan.evidence_hashes?.domain_workstream_crosswalk_sha256 !== canonicalArchitectureEvidence.crosswalk_sha256) {
          errors.push("architecture workstream crosswalk does not match the canonical repository source");
        }
        if (JSON.stringify(crosswalk?.edges) !== JSON.stringify(canonicalArchitectureEvidence.graph.edges)) {
          errors.push("projected architecture dependency edges differ from the canonical graph");
        }
        if (JSON.stringify(crosswalk?.mappings) !== JSON.stringify(canonicalArchitectureEvidence.crosswalk_projection)) {
          errors.push("projected architecture workstream mappings differ from the canonical crosswalk");
        }
      }
      if (!crosswalk || typeof crosswalk !== "object" || Array.isArray(crosswalk)) {
        errors.push("architecture workstream crosswalk metadata must be an object");
      } else {
        if (crosswalk.crosswalk_id !== "SWENETR-PDSE-DOMAIN-WORKSTREAM-CROSSWALK" ||
            typeof crosswalk.version !== "string" || !/^\d+\.\d+\.\d+$/.test(crosswalk.version)) {
          errors.push("architecture workstream crosswalk identity or version is invalid");
        }
        if (!/^[a-f0-9]{64}$/.test(crosswalk.sha256 ?? "") ||
            crosswalk.sha256 !== plan.evidence_hashes?.domain_workstream_crosswalk_sha256) {
          errors.push("architecture workstream crosswalk hash does not match plan evidence");
        }
        if (!Array.isArray(crosswalk.mappings) || crosswalk.mappings.length !== 13 ||
            !Array.isArray(crosswalk.unresolved_layer_ids) ||
            !Array.isArray(crosswalk.edges) ||
            typeof crosswalk.scheduling_constraints_applied !== "boolean" ||
            !Array.isArray(crosswalk.applied_constraints) ||
            (crosswalk.scheduling_constraints_applied !== (crosswalk.applied_constraints.length > 0))) {
          errors.push("architecture workstream crosswalk projection is invalid or imposes unreviewed scheduling constraints");
        }
        if (Array.isArray(crosswalk.edges) && crosswalk.edges.some((edge) =>
          !edge || typeof edge !== "object" ||
          !/^L(?:[0-9]|1[0-2])$/.test(edge.from ?? "") ||
          !/^L(?:[0-9]|1[0-2])$/.test(edge.to ?? "") ||
          typeof edge.kind !== "string" || !edge.kind.trim() ||
          !["confirmed", "partial"].includes(edge.confidence) ||
          !Array.isArray(edge.evidence_refs) || edge.evidence_refs.length === 0 ||
          edge.evidence_refs.some((ref) => typeof ref !== "string" || !ref.trim())
        )) {
          errors.push("architecture dependency edge projection is malformed");
        }
        if (crosswalk.mappings?.some((mapping) =>
          !mapping || typeof mapping.layer_id !== "string" ||
          !["confirmed", "requires_architecture_decision"].includes(mapping.mapping_status) ||
          !Array.isArray(mapping.required_workstreams) ||
          !Array.isArray(mapping.supporting_workstreams) ||
          !Array.isArray(mapping.candidate_workstreams) ||
          !["confirmed", "partial", "unknown"].includes(mapping.confidence) ||
          (mapping.mapping_status === "requires_architecture_decision" &&
            (mapping.required_workstreams.length > 0 || mapping.supporting_workstreams.length > 0))
        )) {
          errors.push("architecture workstream crosswalk contains an invalid or binding unresolved mapping");
        }
        if (crosswalk.applied_constraints?.some((constraint) =>
          !constraint || typeof constraint !== "object" ||
          !/^L(?:[0-9]|1[0-2])$/.test(constraint.from_layer ?? "") ||
          !/^L(?:[0-9]|1[0-2])$/.test(constraint.to_layer ?? "") ||
          typeof constraint.from_workstream !== "string" || !constraint.from_workstream.trim() ||
          !Array.isArray(constraint.to_workstreams) || constraint.to_workstreams.length === 0 ||
          constraint.to_workstreams.some((id) => typeof id !== "string" || !id.trim()) ||
          new Set(constraint.to_workstreams).size !== constraint.to_workstreams.length ||
          typeof constraint.edge_kind !== "string" || !constraint.edge_kind.trim() ||
          constraint.confidence !== "confirmed" ||
          !Array.isArray(constraint.evidence_refs) || constraint.evidence_refs.length === 0 ||
          constraint.evidence_refs.some((ref) => typeof ref !== "string" || !ref.trim())
        )) {
          errors.push("architecture workstream crosswalk contains a malformed or unsupported applied constraint");
        }
        if (Array.isArray(crosswalk.applied_constraints) &&
            Array.isArray(crosswalk.edges) && Array.isArray(crosswalk.mappings)) {
          const mappingsByLayer = new Map(crosswalk.mappings.map((mapping) => [mapping.layer_id, mapping]));
          for (const constraint of crosswalk.applied_constraints) {
            if (!constraint || typeof constraint !== "object") continue;
            const graphEdge = crosswalk.edges.find((edge) =>
              edge?.from === constraint.from_layer &&
              edge?.to === constraint.to_layer &&
              edge?.kind === constraint.edge_kind &&
              edge?.confidence === "confirmed"
            );
            if (!graphEdge ||
                JSON.stringify(graphEdge.evidence_refs) !== JSON.stringify(constraint.evidence_refs)) {
              errors.push(`applied architecture constraint ${constraint.from_workstream} -> ${(constraint.to_workstreams ?? []).join(", ")} is not backed by its confirmed graph edge`);
              continue;
            }
            const sourceMapping = mappingsByLayer.get(constraint.from_layer);
            const targetMapping = mappingsByLayer.get(constraint.to_layer);
            const sourceOwners = [
              ...(sourceMapping?.required_workstreams ?? []),
              ...(sourceMapping?.supporting_workstreams ?? []),
            ];
            const targetOwners = [
              ...(targetMapping?.required_workstreams ?? []),
              ...(targetMapping?.supporting_workstreams ?? []),
            ];
            if (sourceMapping?.mapping_status !== "confirmed" ||
                targetMapping?.mapping_status !== "confirmed" ||
                !sourceOwners.includes(constraint.from_workstream) ||
                constraint.to_workstreams.some((id) => !targetOwners.includes(id))) {
              errors.push(`applied architecture constraint ${constraint.from_workstream} -> ${(constraint.to_workstreams ?? []).join(", ")} uses an unconfirmed workstream mapping`);
            }
          }
        }
        if (Array.isArray(crosswalk.applied_constraints)) {
          const scheduledWorkstreams = new Map(
            (Array.isArray(plan.parallel_batches) ? plan.parallel_batches : [])
              .flatMap((batch) => Array.isArray(batch?.workstreams) ? batch.workstreams : [])
              .filter((workstream) => workstream && typeof workstream.id === "string")
              .map((workstream) => [workstream.id, workstream]),
          );
          for (const constraint of crosswalk.applied_constraints) {
            if (!constraint || typeof constraint !== "object" || !Array.isArray(constraint.to_workstreams)) continue;
            for (const targetId of constraint.to_workstreams) {
              const target = scheduledWorkstreams.get(targetId);
              if (!target || !Array.isArray(target.dependencies) ||
                  !target.dependencies.includes(constraint.from_workstream)) {
                errors.push(`applied architecture constraint ${constraint.from_workstream} -> ${targetId} is not enforced by parallel_batches`);
              }
            }
          }
        }
      }
    }
  }
  if (!/^[a-f0-9]{64}$/.test(plan.evidence_hashes?.impact_fingerprint ?? "")) {
    errors.push("plan must contain a SHA-256 impact fingerprint");
  }
  if (!Array.isArray(plan.generated_work_package_batches)) {
    errors.push("generated work-package batches must be an array");
    return errors;
  }

  const batches = plan.generated_work_package_batches;
  const packages = batches.flatMap((batch) =>
    Array.isArray(batch?.work_packages) ? batch.work_packages : []
  );
  if (plan.generated_work_package_count !== packages.length) {
    errors.push("generated work-package count does not match batch contents");
  }
  const ids = packages.map((item) => item?.package_id);
  if (ids.some((id) => typeof id !== "string" || !id.trim())) {
    errors.push("every generated work package must have an identity");
  }
  if (new Set(ids).size !== ids.length) errors.push("generated work-package identities must be unique");

  const batchById = new Map();
  for (const [index, batch] of batches.entries()) {
    if (!batch || typeof batch !== "object" || Array.isArray(batch)) {
      errors.push(`batch ${index + 1} must be an object`);
      continue;
    }
    if (batch.batch !== index + 1) errors.push(`batch ${index + 1} has an invalid sequence number`);
    if (!Array.isArray(batch.work_packages)) {
      errors.push(`batch ${index + 1} work_packages must be an array`);
      continue;
    }
    if (batch.parallel !== (batch.work_packages.length > 1)) {
      errors.push(`batch ${index + 1} has an inconsistent parallel flag`);
    }
    for (const item of batch.work_packages) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push(`batch ${index + 1} contains a non-object work package`);
        continue;
      }
      if (typeof item.package_id === "string") batchById.set(item.package_id, index + 1);
      if (item?.planning_only !== true || item?.execution_authorized !== false) {
        errors.push(`package ${item?.package_id ?? "<unknown>"} is not planning-only`);
      }
      if (typeof item?.execution_status !== "string" || !item.execution_status) {
        errors.push(`package ${item?.package_id ?? "<unknown>"} has no execution gate status`);
      }
      if (!Array.isArray(item.depends_on)) {
        errors.push(`package ${item.package_id ?? "<unknown>"} dependencies must be an array`);
      } else if (item.depends_on.some((dependency) => typeof dependency !== "string" || !dependency.trim()) ||
          new Set(item.depends_on).size !== item.depends_on.length) {
        errors.push(`package ${item.package_id ?? "<unknown>"} dependencies must be unique non-empty identifiers`);
      }
      if (!Array.isArray(item?.required_outputs) || item.required_outputs.length === 0) {
        errors.push(`package ${item?.package_id ?? "<unknown>"} has no required outputs`);
      } else {
        if (item.required_outputs.some((output) => typeof output !== "string" || !output.trim())) {
          errors.push(`package ${item?.package_id ?? "<unknown>"} required outputs must contain only non-empty strings`);
        }
        if (new Set(item.required_outputs).size !== item.required_outputs.length) {
          errors.push(`package ${item?.package_id ?? "<unknown>"} required outputs must be unique`);
        }
      }
      if (!Array.isArray(item?.acceptance) || item.acceptance.length === 0) {
        errors.push(`package ${item?.package_id ?? "<unknown>"} has no acceptance criteria`);
      } else {
        if (item.acceptance.some((criterion) => typeof criterion !== "string" || !criterion.trim())) {
          errors.push(`package ${item?.package_id ?? "<unknown>"} acceptance criteria must contain only non-empty strings`);
        }
        if (new Set(item.acceptance).size !== item.acceptance.length) {
          errors.push(`package ${item?.package_id ?? "<unknown>"} acceptance criteria must be unique`);
        }
      }
    }
  }
  for (const [index, batch] of batches.entries()) {
    if (!Array.isArray(batch?.work_packages)) continue;
    for (const item of batch.work_packages) {
      if (!item || typeof item !== "object" || Array.isArray(item) || !Array.isArray(item.depends_on)) continue;
      for (const dependency of item.depends_on) {
        const dependencyBatch = batchById.get(dependency);
        if (dependencyBatch === undefined) {
          errors.push(`package ${item.package_id} references unknown dependency ${dependency}`);
        } else if (dependencyBatch >= index + 1) {
          errors.push(`package ${item.package_id} is scheduled before dependency ${dependency}`);
        }
      }
    }
  }
  return errors;
}

function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    process.stderr.write("Usage: node scripts/verify-pdse-plan-artifact.mjs <plan.json>\n");
    process.exitCode = 2;
    return;
  }
  try {
    const plan = JSON.parse(readFileSync(filePath, "utf8"));
    const errors = verifyPdsePlanArtifact(plan);
    if (errors.length) {
      process.stderr.write(`Invalid PDSE plan artifact:\n- ${errors.join("\n- ")}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write("PDSE plan artifact verified\n");
  } catch (error) {
    process.stderr.write(`Unable to verify PDSE plan artifact: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith("verify-pdse-plan-artifact.mjs")) main();
