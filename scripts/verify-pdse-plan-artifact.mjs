import { readFileSync } from "node:fs";

export function verifyPdsePlanArtifact(plan) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return ["plan must be a JSON object"];
  }
  if (plan.engine !== "SWENETR-PDSE") errors.push("plan engine is not SWENETR-PDSE");
  if (plan.mode !== "read-only-dry-run") errors.push("plan mode must be read-only-dry-run");
  if (plan.execution_authorized !== false) errors.push("plan must not authorize execution");
  if (plan.write_operations !== false) errors.push("plan must not enable write operations");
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
