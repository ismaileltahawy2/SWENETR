import { isSemanticVersion } from "./pdse-semver.mjs";

const LAYER_IDS = Array.from({ length: 13 }, (_, index) => `L${index}`);
const MAPPING_STATES = new Set(["confirmed", "requires_architecture_decision"]);
const WORKSTREAM_IDS = new Set([
  "GOV", "ARC", "FIN", "DB", "BE", "API", "DSN", "UX", "UI",
  "SEC", "EXT", "QA", "DOC", "REL", "INT",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUniqueStringArray(value) {
  return Array.isArray(value) &&
    value.every((item) => typeof item === "string" && item.trim() === item && item.length > 0) &&
    new Set(value).size === value.length;
}

export function verifyPdseDomainWorkstreamCrosswalk(crosswalk) {
  const errors = [];
  if (!isRecord(crosswalk)) return ["Crosswalk must be a JSON object"];
  if (crosswalk.crosswalk_id !== "SWENETR-PDSE-DOMAIN-WORKSTREAM-CROSSWALK") {
    errors.push("Crosswalk identity is invalid");
  }
  if (typeof crosswalk.version !== "string" || !isSemanticVersion(crosswalk.version)) {
    errors.push("Crosswalk version must be semantic MAJOR.MINOR.PATCH");
  }
  if (!["conservative_evidence_mapping", "reviewed"].includes(crosswalk.status)) {
    errors.push("Crosswalk status is unsupported");
  }
  if (!isRecord(crosswalk.policy) ||
      crosswalk.policy.execution_authorized !== false ||
      crosswalk.policy.writes_authorized !== false ||
      crosswalk.policy.release_authorized !== false) {
    errors.push("Crosswalk policy must keep execution, writes and release unauthorized");
  }
  if (!Array.isArray(crosswalk.mappings) || crosswalk.mappings.length !== LAYER_IDS.length) {
    errors.push("Crosswalk must map exactly the 13 domain layers");
    return errors;
  }

  const seen = new Set();
  for (const [index, mapping] of crosswalk.mappings.entries()) {
    const path = `mappings[${index}]`;
    if (!isRecord(mapping)) {
      errors.push(`${path} must be an object`);
      continue;
    }
    if (!LAYER_IDS.includes(mapping.layer_id) || seen.has(mapping.layer_id)) {
      errors.push(`${path}.layer_id must be a unique known layer ID`);
    }
    seen.add(mapping.layer_id);
    if (typeof mapping.domain !== "string" || !mapping.domain.trim()) {
      errors.push(`${path}.domain must be a non-empty string`);
    }
    if (!["confirmed", "partial", "unknown"].includes(mapping.confidence)) {
      errors.push(`${path}.confidence must be confirmed, partial or unknown`);
    }
    if (mapping.mapping_status === "confirmed" && mapping.confidence !== "confirmed") {
      errors.push(`${path} confirmed ownership requires confirmed evidence confidence`);
    }
    if (mapping.mapping_status === "requires_architecture_decision" && mapping.confidence === "confirmed") {
      errors.push(`${path} cannot claim confirmed confidence while ownership is unresolved`);
    }
    if (!MAPPING_STATES.has(mapping.mapping_status)) {
      errors.push(`${path}.mapping_status is unsupported`);
    }
    for (const key of ["required_workstreams", "supporting_workstreams", "candidate_workstreams"]) {
      if (!isUniqueStringArray(mapping[key]) ||
          mapping[key].some((id) => !WORKSTREAM_IDS.has(id))) {
        errors.push(`${path}.${key} must contain unique known workstream IDs`);
      }
    }
    const requiredValid = isUniqueStringArray(mapping.required_workstreams);
    const supportingValid = isUniqueStringArray(mapping.supporting_workstreams);
    const candidatesValid = isUniqueStringArray(mapping.candidate_workstreams);
    if (mapping.mapping_status === "confirmed" &&
        (!requiredValid || mapping.required_workstreams.length === 0 ||
          !candidatesValid || mapping.candidate_workstreams.length > 0)) {
      errors.push(`${path} confirmed mappings require at least one required workstream and no candidates`);
    }
    if (mapping.mapping_status === "requires_architecture_decision" &&
        ((!requiredValid || mapping.required_workstreams.length > 0) ||
          (!supportingValid || mapping.supporting_workstreams.length > 0))) {
      errors.push(`${path} unresolved mappings cannot impose required or supporting workstreams`);
    }
    if (!isUniqueStringArray(mapping.evidence_refs) || mapping.evidence_refs.length === 0) {
      errors.push(`${path}.evidence_refs must be a non-empty unique string array`);
    }
  }
  for (const id of LAYER_IDS) {
    if (!seen.has(id)) errors.push(`Crosswalk is missing layer ${id}`);
  }
  return errors;
}

/**
 * Return only evidence-confirmed workstream ownership. Candidate mappings remain
 * visible as unresolved metadata and never constrain the workstream scheduler.
 */
export function buildPdseDomainWorkstreamProjection(crosswalk) {
  const errors = verifyPdseDomainWorkstreamCrosswalk(crosswalk);
  if (errors.length > 0) throw new Error(`Invalid PDSE domain/workstream crosswalk: ${errors.join("; ")}`);
  return crosswalk.mappings.map((mapping) => ({
    layer_id: mapping.layer_id,
    domain: mapping.domain,
    mapping_status: mapping.mapping_status,
    confidence: mapping.confidence,
    required_workstreams: [...mapping.required_workstreams].sort(),
    supporting_workstreams: [...mapping.supporting_workstreams].sort(),
    candidate_workstreams: [...mapping.candidate_workstreams].sort(),
    evidence_refs: [...mapping.evidence_refs],
    ...(mapping.note ? { note: mapping.note } : {}),
    scheduling_effect: mapping.mapping_status === "confirmed" ? "confirmed_ownership_only" : "none_requires_decision",
  }));
}
