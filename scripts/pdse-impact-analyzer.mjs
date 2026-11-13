import { createHash } from "node:crypto";
import { isSemanticVersion } from "./pdse-semver.mjs";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateConsumerGateMigration, resolveConsumerContracts } from "./pdse-contract-consumer-resolver.mjs";
import { buildPdseDomainDependencyBatches, verifyPdseDomainDependencyGraph } from "./verify-pdse-domain-dependency-graph.mjs";
import { buildPdseDomainWorkstreamProjection, verifyPdseDomainWorkstreamCrosswalk } from "./verify-pdse-domain-workstream-crosswalk.mjs";
import { verifyPdseDomainSourceEvidenceMap } from "./verify-pdse-domain-source-evidence-map.mjs";

const DOMAINS = new Set([
  "governance", "architecture", "finance", "commerce_backend", "data_schema",
  "api_contracts", "design_system", "ui", "ux_journeys", "security",
  "testing", "integrations", "documentation", "release",
]);
const RISK_TIERS = new Set(["R0", "R1", "R2", "R3", "R4"]);
const APPROVAL_STATES = new Set(["proposed", "owner_approved", "superseded", "rejected"]);
const CONTRACT_STATES = new Set(["draft", "frozen", "deprecated"]);

const WORK_PACKAGE_STATES = new Set([
  "proposed", "ready", "in_progress", "coded", "tested", "reviewed",
  "accepted", "blocked", "superseded", "rejected",
]);
const MANIFEST_KEYS = new Set([
  "change_id", "title", "source", "approval", "created_at", "scope",
  "domains", "risk_tier", "dependencies", "contracts", "work_packages",
  "acceptance", "sensitive_actions",
]);
const SENSITIVE_ACTIONS = new Set([
  "financial_policy", "eligibility_or_attribution", "ledger_or_reversal",
  "currency_activation", "reserve_release", "settlement_or_payout", "legal_terms",
  "production_data", "secrets_or_access", "merge", "deployment", "public_exposure",
]);

const WORKSTREAMS = {
  GOV: { title: "Governance and decision registry", risk: "R0" },
  ARC: { title: "Architecture and shared contracts", risk: "R1" },
  FIN: { title: "Finance and accounting contract review", risk: "R3" },
  DB: { title: "Data schema and migration design", risk: "R2" },
  BE: { title: "Backend and persistence", risk: "R2" },
  API: { title: "API and event contracts", risk: "R2" },
  DSN: { title: "Design system", risk: "R1" },
  UX: { title: "UX journeys and interaction states", risk: "R1" },
  UI: { title: "UI implementation", risk: "R1" },
  SEC: { title: "Security and authorization review", risk: "R3" },
  EXT: { title: "External integration adapters", risk: "R2" },
  QA: { title: "Test impact and verification plan", risk: "R1" },
  DOC: { title: "Documentation and execution register", risk: "R0" },
  REL: { title: "Release readiness assessment", risk: "R4" },
  INT: { title: "Integration and evidence gate", risk: "R2" },
};

const DOMAIN_TO_WORKSTREAMS = {
  governance: ["GOV"],
  architecture: ["ARC"],
  finance: ["FIN"],
  commerce_backend: ["BE"],
  data_schema: ["DB"],
  api_contracts: ["API"],
  design_system: ["DSN"],
  ui: ["UI"],
  ux_journeys: ["UX"],
  security: ["SEC"],
  testing: ["QA"],
  integrations: ["EXT"],
  documentation: ["DOC"],
  release: ["REL"],
};

const OWNERSHIP_REVIEW_DECISION_FOCUS = {
  L3: "Approve the authoritative currency-definition source/release and accountable owner; preserve immutable precision provenance through every amount-bearing writer and consumer.",
  L5: "Separate verified registration ancestry from order/stockout transaction-route attribution; define actors, roles, next-hop facts and source-family evidence.",
  L6: "Name the primary ledger owner and supporting persistence/writer boundaries; freeze source-specific lifecycle, conservation, idempotency, reserve, reversal and authorization rules.",
  L7: "Freeze TAHAWY aggregation and Association cohort/paired-projection semantics, including exact product eligibility, zero-minor disposition, held liability and claim-source evidence.",
  L8: "Define authenticated FX/gold quote ingestion, provider trust, quote provenance, timestamp precision and source/target tuple; preserve the reporting-only boundary.",
};

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = resolve(SCRIPT_DIR, "..");
const DOMAIN_DEPENDENCY_GRAPH_BYTES = readFileSync(resolveContainedEvidencePath(REPOSITORY_ROOT, "schemas/pdse-domain-dependency-graph.json"));
const DOMAIN_DEPENDENCY_GRAPH = JSON.parse(DOMAIN_DEPENDENCY_GRAPH_BYTES.toString("utf8"));
const DOMAIN_DEPENDENCY_GRAPH_ERRORS = verifyPdseDomainDependencyGraph(DOMAIN_DEPENDENCY_GRAPH);
if (DOMAIN_DEPENDENCY_GRAPH_ERRORS.length > 0) {
  throw new Error(`Invalid PDSE domain dependency graph: ${DOMAIN_DEPENDENCY_GRAPH_ERRORS.join("; ")}`);
}
const DOMAIN_DEPENDENCY_BATCHES = buildPdseDomainDependencyBatches(DOMAIN_DEPENDENCY_GRAPH);
const DOMAIN_WORKSTREAM_CROSSWALK_BYTES = readFileSync(resolveContainedEvidencePath(REPOSITORY_ROOT, "schemas/pdse-domain-workstream-crosswalk.json"));
const DOMAIN_WORKSTREAM_CROSSWALK = JSON.parse(DOMAIN_WORKSTREAM_CROSSWALK_BYTES.toString("utf8"));
const DOMAIN_WORKSTREAM_CROSSWALK_ERRORS = verifyPdseDomainWorkstreamCrosswalk(DOMAIN_WORKSTREAM_CROSSWALK);
if (DOMAIN_WORKSTREAM_CROSSWALK_ERRORS.length > 0) {
  throw new Error(`Invalid PDSE domain/workstream crosswalk: ${DOMAIN_WORKSTREAM_CROSSWALK_ERRORS.join("; ")}`);
}
const DOMAIN_WORKSTREAM_PROJECTION = buildPdseDomainWorkstreamProjection(DOMAIN_WORKSTREAM_CROSSWALK);
const DOMAIN_SOURCE_EVIDENCE_MAP_BYTES = readFileSync(resolveContainedEvidencePath(REPOSITORY_ROOT, "schemas/pdse-domain-source-evidence-map.json"));
const DOMAIN_SOURCE_EVIDENCE_MAP = JSON.parse(DOMAIN_SOURCE_EVIDENCE_MAP_BYTES.toString("utf8"));
const DOMAIN_SOURCE_EVIDENCE_MAP_ERRORS = verifyPdseDomainSourceEvidenceMap(DOMAIN_SOURCE_EVIDENCE_MAP, {
  repositoryRoot: REPOSITORY_ROOT,
});
if (DOMAIN_SOURCE_EVIDENCE_MAP_ERRORS.length > 0) {
  throw new Error(`Invalid PDSE domain source evidence map: ${DOMAIN_SOURCE_EVIDENCE_MAP_ERRORS.join("; ")}`);
}
const CONSUMER_MAP_BYTES = readFileSync(resolveContainedEvidencePath(REPOSITORY_ROOT, "schemas/pdse-contract-consumer-map.json"));
const CONSUMER_MAP = JSON.parse(CONSUMER_MAP_BYTES.toString("utf8"));
const SURFACE_CONTRACT_BYTES = readFileSync(resolveContainedEvidencePath(REPOSITORY_ROOT, "schemas/pdse-ui-surface-contract.json"));
const SURFACE_CONTRACT = JSON.parse(SURFACE_CONTRACT_BYTES.toString("utf8"));
const UI_SURFACES = SURFACE_CONTRACT.screens;
const DOMAIN_TO_SURFACES = SURFACE_CONTRACT.domain_to_surfaces;
const DOMAIN_TO_JOURNEYS = SURFACE_CONTRACT.domain_to_journeys;
const JOURNEY_REVIEW_CHECKS = SURFACE_CONTRACT.journey_review_checks;

// These sets state where the current contract requires an explicit mapping.
// Domains outside these sets are intentionally not treated as UI/UX gaps.
const SURFACE_MAPPING_REQUIRED_DOMAINS = new Set([
  "architecture", "finance", "commerce_backend", "data_schema", "api_contracts",
  "design_system", "ui", "security",
]);
const JOURNEY_MAPPING_REQUIRED_DOMAINS = new Set([
  "architecture", "finance", "commerce_backend", "data_schema", "api_contracts",
  "ux_journeys", "security",
]);

function unique(values) {
  return [...new Set(values)];
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function resolveContainedEvidencePath(repositoryRoot, relativePath) {
  const rootRealPath = realpathSync(repositoryRoot);
  const candidateRealPath = realpathSync(resolve(rootRealPath, relativePath));
  const pathFromRoot = relative(rootRealPath, candidateRealPath);
  if (pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) {
    throw new Error(`Impact source path escapes repository root: ${relativePath}`);
  }
  return candidateRealPath;
}

function computeEvidenceHashes(manifest, surfaceImpacts) {
  const manifestHash = sha256(JSON.stringify(canonicalize(manifest)));
  const contractHash = sha256(SURFACE_CONTRACT_BYTES);
  const consumerMapHash = sha256(CONSUMER_MAP_BYTES);
  const domainDependencyGraphHash = sha256(DOMAIN_DEPENDENCY_GRAPH_BYTES);
  const domainWorkstreamCrosswalkHash = sha256(DOMAIN_WORKSTREAM_CROSSWALK_BYTES);
  const domainSourceEvidenceMapHash = sha256(DOMAIN_SOURCE_EVIDENCE_MAP_BYTES);
  const enginePaths = [
    "scripts/pdse-impact-analyzer.mjs",
    "scripts/pdse-contract-consumer-resolver.mjs",
    "scripts/pdse-semver.mjs",
    "scripts/verify-pdse-domain-dependency-graph.mjs",
    "scripts/verify-pdse-domain-workstream-crosswalk.mjs",
    "scripts/verify-pdse-domain-source-evidence-map.mjs",
    "schemas/change-manifest.schema.json",
    "schemas/pdse-contract-consumer-map.schema.json",
  ];
  const engineFiles = enginePaths.map((relativePath) => ({
    path: relativePath,
    sha256: sha256(readFileSync(resolveContainedEvidencePath(REPOSITORY_ROOT, relativePath))),
  }));
  const engineHash = sha256(JSON.stringify(engineFiles));
  const referencedPaths = [
    ...surfaceImpacts.screens.map((screen) => screen.path),
    ...surfaceImpacts.journeys.flatMap((journey) => SURFACE_CONTRACT.journey_sources?.[journey.id] ?? []),
  ];
  const sourceFiles = [...new Set(referencedPaths)]
    .sort()
    .map((relativePath) => {
      const sourceRealPath = resolveContainedEvidencePath(REPOSITORY_ROOT, relativePath);
      return {
        path: relativePath,
        sha256: sha256(readFileSync(sourceRealPath)),
      };
    });
  const fingerprintPayload = {
    algorithm: "sha256",
    manifest_sha256: manifestHash,
    surface_contract_sha256: contractHash,
    consumer_map_sha256: consumerMapHash,
    domain_dependency_graph_sha256: domainDependencyGraphHash,
    domain_workstream_crosswalk_sha256: domainWorkstreamCrosswalkHash,
    domain_source_evidence_map_sha256: domainSourceEvidenceMapHash,
    engine_sha256: engineHash,
    engine_files: engineFiles,
    source_files: sourceFiles,
  };
  return {
    ...fingerprintPayload,
    impact_fingerprint: sha256(JSON.stringify(canonicalize(fingerprintPayload))),
  };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(value, allowed, path, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${path} contains unsupported field: ${key}`);
  }
}

function validateStringArray(value, path, errors, { nonEmpty = false, uniqueItems = false } = {}) {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0)) {
    errors.push(`${path} must be ${nonEmpty ? "a non-empty" : "an"} array of strings`);
    return;
  }
  if (value.some((item) => typeof item !== "string")) {
    errors.push(`${path} must contain only strings`);
  }
  if (uniqueItems && unique(value).length !== value.length) {
    errors.push(`${path} must not contain duplicates`);
  }
}

function isDateTime(value) {
  if (typeof value !== "string") return false;
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/i,
  );
  if (!match) return false;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, offsetHourText, offsetMinuteText] = match;
  const [year, month, day, hour, minute, second] = [
    yearText, monthText, dayText, hourText, minuteText, secondText,
  ].map(Number);
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;
  if (offsetHourText !== undefined) {
    const offsetHour = Number(offsetHourText);
    const offsetMinute = Number(offsetMinuteText);
    if (offsetHour > 23 || offsetMinute > 59) return false;
  }

  const calendarDate = new Date(0);
  calendarDate.setUTCFullYear(year, month - 1, day);
  calendarDate.setUTCHours(hour, minute, second, 0);
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day ||
    calendarDate.getUTCHours() !== hour ||
    calendarDate.getUTCMinutes() !== minute ||
    calendarDate.getUTCSeconds() !== second
  ) return false;

  return Number.isFinite(Date.parse(value));
}

export function validateChangeManifest(manifest) {
  const errors = [];
  if (!isRecord(manifest)) return ["Manifest must be a JSON object"];
  hasOnlyKeys(manifest, MANIFEST_KEYS, "manifest", errors);

  const required = [
    "change_id", "title", "source", "approval", "created_at", "scope",
    "domains", "risk_tier", "dependencies", "acceptance",
  ];
  for (const key of required) {
    if (!(key in manifest)) errors.push(`Missing required field: ${key}`);
  }

  if (typeof manifest.change_id !== "string" || !/^SWN-[0-9]{8}-[A-Z0-9-]{3,32}$/.test(manifest.change_id)) {
    errors.push("change_id must match SWN-YYYYMMDD-IDENTIFIER");
  }
  if (typeof manifest.title !== "string" || manifest.title.replace(/\s/g, "").length < 5) {
    errors.push("title must contain at least five non-whitespace characters");
  }

  if (!isRecord(manifest.source)) {
    errors.push("source must be an object");
  } else {
    hasOnlyKeys(manifest.source, new Set(["kind", "reference", "summary"]), "source", errors);
    if (!["owner_request", "approved_decision", "defect", "external_requirement"].includes(manifest.source.kind)) {
      errors.push("source.kind must be a supported source type");
    }
    if (typeof manifest.source.reference !== "string" || !manifest.source.reference.trim()) {
      errors.push("source.reference must be a non-empty string");
    }
    if (manifest.source.summary !== undefined && typeof manifest.source.summary !== "string") {
      errors.push("source.summary must be a string when supplied");
    }
  }

  if (!isRecord(manifest.approval)) {
    errors.push("approval must be an object");
  } else {
    hasOnlyKeys(manifest.approval, new Set(["status", "approved_by", "approved_at", "supersedes"]), "approval", errors);
    if (!APPROVAL_STATES.has(manifest.approval.status)) {
      errors.push("approval.status must be a supported approval state");
    }
    if (manifest.approval.approved_by !== null && typeof manifest.approval.approved_by !== "string") {
      errors.push("approval.approved_by must be a string or null");
    } else if (typeof manifest.approval.approved_by === "string" && !manifest.approval.approved_by.trim()) {
      errors.push("approval.approved_by must not be blank when supplied as a string");
    }
    if (manifest.approval.status === "owner_approved" && typeof manifest.approval.approved_by !== "string") {
      errors.push("owner_approved manifests must identify approved_by");
    }
    if (manifest.approval.approved_at !== undefined &&
        manifest.approval.approved_at !== null && !isDateTime(manifest.approval.approved_at)) {
      errors.push("approval.approved_at must be a date-time string or null");
    }
    if (manifest.approval.supersedes !== undefined &&
        manifest.approval.supersedes !== null && typeof manifest.approval.supersedes !== "string") {
      errors.push("approval.supersedes must be a string or null");
    }
  }

  if (!isDateTime(manifest.created_at)) errors.push("created_at must be an ISO date-time string");

  if (!isRecord(manifest.scope)) {
    errors.push("scope must be an object");
  } else {
    hasOnlyKeys(manifest.scope, new Set(["in_scope", "out_of_scope"]), "scope", errors);
    validateStringArray(manifest.scope.in_scope, "scope.in_scope", errors);
    validateStringArray(manifest.scope.out_of_scope, "scope.out_of_scope", errors);
  }

  if (!Array.isArray(manifest.domains) || manifest.domains.length === 0) {
    errors.push("domains must be a non-empty array");
  } else {
    for (const domain of manifest.domains) {
      if (!DOMAINS.has(domain)) errors.push(`Unsupported domain: ${String(domain)}`);
    }
    if (unique(manifest.domains).length !== manifest.domains.length) {
      errors.push("domains must not contain duplicates");
    }
  }

  if (!RISK_TIERS.has(manifest.risk_tier)) errors.push("risk_tier must be R0, R1, R2, R3 or R4");
  validateStringArray(manifest.dependencies, "dependencies", errors, { uniqueItems: true });
  validateStringArray(manifest.acceptance, "acceptance", errors, { nonEmpty: true });

  if (manifest.contracts !== undefined) {
    if (!Array.isArray(manifest.contracts)) {
      errors.push("contracts must be an array");
    } else {
      manifest.contracts.forEach((contract, index) => {
        const path = `contracts[${index}]`;
        if (!isRecord(contract)) {
          errors.push(`${path} must be an object`);
          return;
        }
        hasOnlyKeys(contract, new Set(["contract_id", "version", "state"]), path, errors);
        for (const key of ["contract_id", "version"]) {
          if (typeof contract[key] !== "string" || !contract[key].trim()) {
            errors.push(`${path}.${key} must be a non-empty string`);
          }
        }
        if (typeof contract.version === "string" && !isSemanticVersion(contract.version)) {
          errors.push(`${path}.version must be a semantic version in MAJOR.MINOR.PATCH form without leading zeroes`);
        }
        if (!CONTRACT_STATES.has(contract.state)) errors.push(`${path}.state is unsupported`);
      });
      const validContracts = manifest.contracts.filter((contract) =>
        isRecord(contract) && typeof contract.contract_id === "string" && contract.contract_id.trim()
      );
      const contractIds = validContracts.map((contract) => contract.contract_id);
      if (unique(contractIds).length !== contractIds.length) {
        errors.push("contracts.contract_id values must be unique");
      }
    }
  }

  if (manifest.work_packages !== undefined) {
    if (!Array.isArray(manifest.work_packages)) {
      errors.push("work_packages must be an array");
    } else {
      manifest.work_packages.forEach((workPackage, index) => {
        const path = `work_packages[${index}]`;
        if (!isRecord(workPackage)) {
          errors.push(`${path} must be an object`);
          return;
        }
        hasOnlyKeys(workPackage, new Set(["package_id", "domain", "depends_on", "state", "branch", "acceptance"]), path, errors);
        for (const key of ["package_id", "domain"]) {
          if (typeof workPackage[key] !== "string" || !workPackage[key].trim()) {
            errors.push(`${path}.${key} must be a non-empty string`);
          }
        }
        if (typeof workPackage.domain === "string" && !DOMAINS.has(workPackage.domain)) {
          errors.push(`${path}.domain is unsupported: ${workPackage.domain}`);
        }
        validateStringArray(workPackage.depends_on, `${path}.depends_on`, errors, { uniqueItems: true });
        if (!WORK_PACKAGE_STATES.has(workPackage.state)) errors.push(`${path}.state is unsupported`);
        if (workPackage.branch !== undefined &&
            workPackage.branch !== null && typeof workPackage.branch !== "string") {
          errors.push(`${path}.branch must be a string or null`);
        }
        validateStringArray(workPackage.acceptance, `${path}.acceptance`, errors);
      });
      const validPackages = manifest.work_packages.filter((item) => isRecord(item) && typeof item.package_id === "string");
      const packageIds = validPackages.map((item) => item.package_id);
      if (unique(packageIds).length !== packageIds.length) {
        errors.push("work_packages.package_id values must be unique");
      }
      const packageIdSet = new Set(packageIds);
      for (const workPackage of validPackages) {
        if (!Array.isArray(workPackage.depends_on)) continue;
        for (const dependency of workPackage.depends_on) {
          if (typeof dependency === "string" && !packageIdSet.has(dependency)) {
            errors.push(`work_packages[${workPackage.package_id}] has unknown dependency: ${dependency}`);
          }
          if (dependency === workPackage.package_id) {
            errors.push(`work_packages[${workPackage.package_id}] cannot depend on itself`);
          }
        }
      }
      const packageGraphShapeValid = validPackages.length === manifest.work_packages.length &&
        packageIds.length === packageIdSet.size &&
        validPackages.every((item) =>
          typeof item.package_id === "string" &&
          Array.isArray(item.depends_on) &&
          item.depends_on.every((dependency) => typeof dependency === "string")
        );
      if (packageGraphShapeValid) {
        try {
          buildWorkPackageLayers(validPackages);
        } catch (error) {
          errors.push(error.message);
        }
      }
    }
  }

  if (manifest.sensitive_actions !== undefined) {
    if (!Array.isArray(manifest.sensitive_actions) ||
        manifest.sensitive_actions.some((action) => !SENSITIVE_ACTIONS.has(action))) {
      errors.push("sensitive_actions contains an unsupported action");
    }
  }
  return errors;
}

function deriveAppliedArchitectureConstraints(nodes) {
  const mappingByLayer = new Map(
    DOMAIN_WORKSTREAM_PROJECTION.map((mapping) => [mapping.layer_id, mapping]),
  );
  const constraints = [];

  for (const edge of DOMAIN_DEPENDENCY_GRAPH.edges) {
    if (edge.confidence !== "confirmed") continue;
    const sourceMapping = mappingByLayer.get(edge.from);
    const targetMapping = mappingByLayer.get(edge.to);
    if (sourceMapping?.mapping_status !== "confirmed" ||
        targetMapping?.mapping_status !== "confirmed") continue;

    const sourceWorkstreams = unique([
      ...sourceMapping.required_workstreams,
      ...sourceMapping.supporting_workstreams,
    ]).filter((id) => nodes.has(id));
    const targetWorkstreams = unique([
      ...targetMapping.required_workstreams,
      ...targetMapping.supporting_workstreams,
    ]).filter((id) => nodes.has(id));

    for (const fromWorkstream of sourceWorkstreams) {
      const toWorkstreams = targetWorkstreams.filter((id) =>
        nodes.get(id)?.dependencies.includes(fromWorkstream)
      );
      if (toWorkstreams.length === 0) continue;
      constraints.push({
        from_layer: edge.from,
        to_layer: edge.to,
        from_workstream: fromWorkstream,
        to_workstreams: toWorkstreams.sort(),
        edge_kind: edge.kind,
        confidence: edge.confidence,
        evidence_refs: [...edge.evidence_refs],
      });
    }
  }
  return constraints.sort((left, right) =>
    left.from_layer.localeCompare(right.from_layer) ||
    left.to_layer.localeCompare(right.to_layer) ||
    left.from_workstream.localeCompare(right.from_workstream)
  );
}

function buildWorkstreamNodes(manifest) {
  const selected = new Set(["GOV", "ARC", "QA", "DOC", "INT"]);
  for (const domain of manifest.domains) {
    for (const id of DOMAIN_TO_WORKSTREAMS[domain] ?? []) selected.add(id);

    // Promote mapped UI/UX review responsibilities into the same dependency
    // graph as the originating change, rather than leaving them diagnostic-only.
    for (const surfaceId of DOMAIN_TO_SURFACES[domain] ?? []) {
      selected.add(surfaceId === "shared_design_system" ? "DSN" : "UI");
    }
    if ((DOMAIN_TO_JOURNEYS[domain] ?? []).length > 0 ||
        JOURNEY_MAPPING_REQUIRED_DOMAINS.has(domain)) selected.add("UX");
    if (SURFACE_MAPPING_REQUIRED_DOMAINS.has(domain)) selected.add("UI");
  }
  // L1 identity/authorization is an upstream prerequisite of L10 role-gated
  // journeys and protected UI surfaces (graph edge L1 -> L10).
  if (selected.has("UI") || selected.has("DSN") || selected.has("UX")) selected.add("SEC");
  if (selected.has("FIN")) selected.add("DB");
  if (selected.has("BE")) selected.add("API");
  if (selected.has("UI")) {
    selected.add("DSN");
    selected.add("UX");
    selected.add("API");
  }
  if (selected.has("EXT")) {
    selected.add("API");
    selected.add("SEC");
  }
  if (manifest.risk_tier === "R3" || manifest.risk_tier === "R4" ||
      (manifest.sensitive_actions?.length ?? 0) > 0) selected.add("SEC");
  if (manifest.risk_tier === "R4" || manifest.domains.includes("release")) selected.add("REL");

  const dependencies = {
    GOV: [],
    ARC: ["GOV"],
    FIN: ["ARC"],
    DB: ["ARC", ...(selected.has("FIN") ? ["FIN"] : [])],
    BE: ["ARC", ...(selected.has("FIN") ? ["FIN"] : []), ...(selected.has("DB") ? ["DB"] : [])],
    API: ["ARC", ...(selected.has("BE") ? ["BE"] : [])],
    DSN: ["ARC", ...(selected.has("SEC") ? ["SEC"] : [])],
    UX: ["ARC", ...(selected.has("SEC") ? ["SEC"] : [])],
    UI: ["API", "DSN", "UX", ...(selected.has("SEC") ? ["SEC"] : [])],
    SEC: ["ARC", ...(selected.has("BE") ? ["BE"] : []), ...(selected.has("API") ? ["API"] : [])],
    EXT: ["API", "SEC"],
    QA: [...selected].filter((id) => !["GOV", "QA", "DOC", "INT", "REL"].includes(id)),
    DOC: ["GOV", "ARC"],
    REL: [...selected].filter((id) => !["REL", "INT"].includes(id)),
    INT: [...selected].filter((id) => id !== "INT"),
  };

  return new Map([...selected].sort().map((id) => [
    id,
    {
      id,
      title: WORKSTREAMS[id].title,
      risk: WORKSTREAMS[id].risk,
      dependencies: unique((dependencies[id] ?? []).filter((dependency) => selected.has(dependency))).sort(),
    },
  ]));
}

export function topologicalLayers(nodes) {
  const remaining = new Map([...nodes].map(([id, node]) => [id, new Set(node.dependencies)]));
  const layers = [];
  const completed = new Set();
  while (remaining.size > 0) {
    const ready = [...remaining.entries()]
      .filter(([, dependencies]) => [...dependencies].every((dependency) => completed.has(dependency)))
      .map(([id]) => id)
      .sort();
    if (ready.length === 0) {
      const blocked = [...remaining.entries()].map(([id, dependencies]) => ({
        id,
        waitingFor: [...dependencies].filter((dependency) => !completed.has(dependency)).sort(),
      }));
      throw new Error(`Dependency cycle or unknown dependency: ${JSON.stringify(blocked)}`);
    }
    layers.push(ready);
    for (const id of ready) {
      completed.add(id);
      remaining.delete(id);
    }
  }
  return layers;
}

function deriveSurfaceImpacts(manifest, terminalApproval = false) {
  if (terminalApproval) {
    return {
      mode: "review-only",
      contract_id: SURFACE_CONTRACT.contract_id,
      contract_version: SURFACE_CONTRACT.version,
      contract_status: SURFACE_CONTRACT.status,
      screens: [],
      journeys: [],
      review_tasks: [],
      unmapped_domains: [],
      unmapped_surface_domains: [],
      unmapped_journey_domains: [],
      blocked_domains: [...manifest.domains].sort(),
      default_review_checks: SURFACE_CONTRACT.default_review_checks,
      implementation_authorized: false,
      blocked: true,
    };
  }
  const surfaceIds = new Set();
  const journeyIds = new Set();
  const unmappedSurfaceDomains = [];
  const unmappedJourneyDomains = [];
  const scopeText = (manifest.scope?.in_scope ?? []).join("\n");
  for (const domain of manifest.domains) {
    const mappedSurfaces = [...(DOMAIN_TO_SURFACES[domain] ?? [])];
    if (domain === "ui") {
      for (const [id, surface] of Object.entries(UI_SURFACES)) {
        if (scopeText.includes(surface.path)) mappedSurfaces.push(id);
      }
    }
    const mappedJourneys = DOMAIN_TO_JOURNEYS[domain] ?? [];
    for (const id of mappedSurfaces) surfaceIds.add(id);
    for (const id of mappedJourneys) journeyIds.add(id);

    // A missing side is a contract gap only where this version explicitly
    // requires that mapping. This also catches a UI scope that names no known route.
    if (SURFACE_MAPPING_REQUIRED_DOMAINS.has(domain) && mappedSurfaces.length === 0) {
      unmappedSurfaceDomains.push(domain);
    }
    if (JOURNEY_MAPPING_REQUIRED_DOMAINS.has(domain) && mappedJourneys.length === 0) {
      unmappedJourneyDomains.push(domain);
    }
  }
  const unmappedDomains = unique([...unmappedSurfaceDomains, ...unmappedJourneyDomains]).sort();
  const screens = [...surfaceIds].sort().map((id) => ({ id, ...UI_SURFACES[id] }));
  const journeys = [...journeyIds].sort().map((id) => ({
    id,
    required_review_checks: JOURNEY_REVIEW_CHECKS[id] ?? [],
  }));
  const workstreamOwnershipReviewTasks = manifest.domains.includes("architecture")
    ? DOMAIN_WORKSTREAM_PROJECTION
      .filter((mapping) => mapping.mapping_status === "requires_architecture_decision")
      .map((mapping) => ({
        task_id: `MAP-WORKSTREAM-${mapping.layer_id}`,
        workstream: "ARC",
        task_type: "workstream_ownership_review",
        target: `${mapping.layer_id}:${mapping.domain}`,
        layer_id: mapping.layer_id,
        domain: mapping.domain,
        candidate_workstreams: [...mapping.candidate_workstreams],
        evidence_refs: [...mapping.evidence_refs],
        confidence: mapping.confidence,
        decision_focus: OWNERSHIP_REVIEW_DECISION_FOCUS[mapping.layer_id] ??
          "Resolve accountable primary/supporting ownership from the cited source evidence without promoting candidates.",
        roles: [],
        acceptance: [
          `Review primary and supporting ownership for ${mapping.domain} using its evidence references; candidate workstreams (${mapping.candidate_workstreams.join(", ")}) are investigation leads, not approved assignments.`,
          "Record an evidence-backed owner decision or retain the mapping as unresolved; do not create scheduler dependencies from candidate workstreams.",
        ],
        state: "proposed",
      }))
    : [];
  const architectureDesignReviewTasks = manifest.domains.includes("architecture")
    ? [{
        task_id: "ARCH-DESIGN-SYSTEM-IMPACT",
        workstream: "DSN",
        task_type: "architecture_design_review",
        target: "shared_design_system",
        evidence_refs: [
          "docs/PDSE-ARCHITECTURE-TO-UI-SYNCHRONIZATION-CONTRACT-20261111.md#design-system-constraints",
          "schemas/pdse-ui-surface-contract.json",
        ],
        required_checks: [...SURFACE_CONTRACT.default_review_checks],
        roles: [],
        acceptance: [
          "Assess whether the architecture change affects shared design tokens, typography, components, responsive behavior, RTL/LTR, accessibility or reduced motion.",
          "Record an evidence-backed impact or explicitly state that no shared design-system change is required; do not modify shared tokens in this review task.",
        ],
        state: "proposed",
      }]
    : [];
  const mappingGapTasks = [
    ...workstreamOwnershipReviewTasks,
    ...architectureDesignReviewTasks,
    ...unmappedSurfaceDomains.map((domain) => ({
      task_id: `MAP-SURFACE-${domain.toUpperCase()}`,
      workstream: "UI",
      task_type: "mapping_gap_review",
      target: domain,
      evidence_refs: [
        "schemas/pdse-ui-surface-contract.json",
        "docs/PDSE-ARCHITECTURE-TO-UI-SYNCHRONIZATION-CONTRACT-20261111.md#deterministic-impact-resolution",
      ],
      roles: [],
      acceptance: ["Review source evidence and either add an explicit affected-surface mapping or document why no surface applies."],
      state: "proposed",
    })),
    ...unmappedJourneyDomains.map((domain) => ({
      task_id: `MAP-JOURNEY-${domain.toUpperCase()}`,
      workstream: "UX",
      task_type: "mapping_gap_review",
      target: domain,
      evidence_refs: [
        "schemas/pdse-ui-surface-contract.json",
        "docs/PDSE-ARCHITECTURE-TO-UI-SYNCHRONIZATION-CONTRACT-20261111.md#deterministic-impact-resolution",
      ],
      roles: [],
      acceptance: ["Review source evidence and either add an explicit affected-journey mapping or document why no journey applies."],
      state: "proposed",
    })),
  ];
  const reviewTasks = [
    ...screens.map((screen) => ({
      task_id: `UI-REVIEW-${screen.id.toUpperCase()}`,
      workstream: screen.id === "shared_design_system" ? "DSN" : "UI",
      task_type: "screen_review",
      target: screen.path,
      evidence_refs: [screen.path],
      roles: screen.roles,
      acceptance: SURFACE_CONTRACT.default_review_checks,
      state: "proposed",
    })),
    ...journeys.map((journey) => ({
      task_id: `UX-REVIEW-${journey.id.toUpperCase()}`,
      workstream: "UX",
      task_type: "journey_review",
      target: journey.id,
      evidence_refs: [...(SURFACE_CONTRACT.journey_sources[journey.id] ?? [])],
      roles: [],
      acceptance: journey.required_review_checks,
      state: "proposed",
    })),
    ...mappingGapTasks,
  ].sort((a, b) => (a.task_id < b.task_id ? -1 : a.task_id > b.task_id ? 1 : 0));

  return {
    mode: "review-only",
    contract_id: SURFACE_CONTRACT.contract_id,
    contract_version: SURFACE_CONTRACT.version,
    contract_status: SURFACE_CONTRACT.status,
    screens,
    journeys,
    review_tasks: reviewTasks,
    unmapped_domains: unmappedDomains,
    unmapped_surface_domains: unmappedSurfaceDomains.sort(),
    unmapped_journey_domains: unmappedJourneyDomains.sort(),
    blocked_domains: [],
    default_review_checks: SURFACE_CONTRACT.default_review_checks,
    implementation_authorized: false,
    blocked: false,
  };
}

export const WORKSTREAM_OUTPUTS = {
  GOV: ["decision record with source, approval, effective date, and supersession"],
  ARC: ["versioned domain contract and dependency boundary"],
  FIN: ["financial invariants and approval-gated change boundary"],
  DB: ["schema impact and migration compatibility plan"],
  BE: ["backend implementation and persistence changes within frozen contracts"],
  API: ["typed API and event contract changes"],
  DSN: ["design tokens and reusable component impact"],
  UX: ["role-based journey and interaction-state changes"],
  UI: ["screen implementation aligned with approved design and API contracts"],
  SEC: ["threat and authorization review with fail-closed cases"],
  EXT: ["integration adapter changes and provider failure handling"],
  QA: ["automated regression coverage and exact verification evidence"],
  DOC: ["synchronized architecture, roadmap, and execution records"],
  REL: ["release readiness evidence; no release action"],
  INT: ["cross-workstream drift and acceptance decision"],
};
const WORKSTREAM_DOMAINS = {
  GOV: "governance", ARC: "architecture", FIN: "finance", DB: "data_schema",
  BE: "commerce_backend", API: "api_contracts", DSN: "design_system",
  UX: "ux_journeys", UI: "ui", SEC: "security", EXT: "integrations",
  QA: "testing", DOC: "documentation", REL: "release", INT: "testing",
};

function buildGeneratedWorkPackageBatches(manifest, workstreamBatches, gates) {
  return workstreamBatches.map((batch) => ({
    batch: batch.batch,
    parallel: batch.parallel,
    work_packages: batch.workstreams.map((workstream) => ({
      package_id: `${manifest.change_id}-${workstream.id}`,
      workstream: workstream.id,
      title: workstream.title,
      domain: WORKSTREAM_DOMAINS[workstream.id],
      risk_tier: workstream.risk,
      depends_on: workstream.dependencies.map((dependency) => `${manifest.change_id}-${dependency}`),
      required_outputs: WORKSTREAM_OUTPUTS[workstream.id],
      acceptance: [
        `Deliver the ${workstream.id} output without exceeding the declared change scope.`,
        "Preserve upstream contract versions and record any detected drift as a blocker.",
        "Do not perform merge, deployment, production-data, or other separately gated actions.",
      ],
      state: "proposed",
      execution_status: gates.reviewBatchIntegrityBlocked
        ? "blocked_review_batch_integrity"
        : gates.changeDependenciesBlocked
          ? "blocked_until_change_dependencies_resolved"
          : gates.authorizationBlockStatus
            ? gates.authorizationBlockStatus
            : gates.blockedImplementationWorkstreams.includes(workstream.id)
              ? "blocked_until_contract_freeze"
              : "planning_only",
      planning_only: true,
      execution_authorized: false,
    })),
  }));
}

function buildWorkPackageLayers(workPackages) {
  const nodes = new Map(workPackages.map((workPackage) => [
    workPackage.package_id,
    {
      id: workPackage.package_id,
      domain: workPackage.domain,
      state: workPackage.state,
      branch: workPackage.branch ?? null,
      acceptance: workPackage.acceptance ?? [],
      dependencies: [...(workPackage.depends_on ?? [])].sort(),
    },
  ]));
  const layers = topologicalLayers(nodes);
  return layers.map((ids, index) => ({
    batch: index + 1,
    parallel: ids.length > 1,
    work_packages: ids.map((id) => nodes.get(id)),
  }));
}

export function buildReviewOnlyBatches(workstreamBatches, reviewTasks) {
  const emptyIntegrity = (status) => ({
    status,
    missing_task_ids: [],
    duplicate_task_ids: [],
    unassigned_task_ids: [],
    configuration_errors: [],
    implementation_authorized: false,
  });
  if (!Array.isArray(workstreamBatches) || !Array.isArray(reviewTasks)) {
    return { batches: [], integrity: emptyIntegrity("configuration_error") };
  }

  const configurationErrors = [];
  const graphWorkstreams = [];
  for (const [batchIndex, batch] of workstreamBatches.entries()) {
    if (!isRecord(batch) || !Array.isArray(batch.workstreams)) {
      configurationErrors.push(`workstream batch ${batchIndex} must contain a workstreams array`);
      continue;
    }
    if (batch.workstreams.length === 0) {
      configurationErrors.push(`workstream batch ${batchIndex} must contain at least one workstream`);
    }
    if (typeof batch.parallel !== "boolean") {
      configurationErrors.push(`workstream batch ${batchIndex} must declare a boolean parallel flag`);
    } else if (batch.parallel !== (batch.workstreams.length > 1)) {
      configurationErrors.push(`workstream batch ${batchIndex} parallel flag must match its workstream count`);
    }
    for (const [workstreamIndex, workstream] of batch.workstreams.entries()) {
      if (!isRecord(workstream) || typeof workstream.id !== "string" || !workstream.id.trim()) {
        configurationErrors.push(`workstream batch ${batchIndex} item ${workstreamIndex} has an invalid id`);
        continue;
      }
      graphWorkstreams.push(workstream.id);
    }
  }
  const duplicateWorkstreams = [...new Set(graphWorkstreams.filter((id, index) =>
    graphWorkstreams.indexOf(id) !== index
  ))].sort();
  if (duplicateWorkstreams.length) {
    configurationErrors.push(`duplicate workstream ids: ${duplicateWorkstreams.join(", ")}`);
  }
  reviewTasks.forEach((task, index) => {
    if (!isRecord(task)) configurationErrors.push(`review task ${index} must be an object`);
    else if (typeof task.workstream !== "string" || !task.workstream.trim()) {
      configurationErrors.push(`review task ${index} must identify a workstream`);
    }
  });
  if (configurationErrors.length) {
    return {
      batches: [],
      integrity: { ...emptyIntegrity("configuration_error"), configuration_errors: configurationErrors },
    };
  }

  const taskIds = reviewTasks.map((task) => task.task_id);
  const validTaskIds = taskIds.filter((id) => typeof id === "string" && id.trim());
  const duplicateTaskIds = [...new Set(validTaskIds.filter((id, index) =>
    validTaskIds.indexOf(id) !== index
  ))].sort();
  const batches = workstreamBatches.map((batch, index) => ({
    batch: index + 1,
    parallel: batch.parallel,
    workstreams: batch.workstreams.map((workstream) => workstream.id),
    tasks: reviewTasks.filter((task) =>
      batch.workstreams.some((workstream) => workstream.id === task.workstream)
    ),
    mode: "review-only",
    implementation_authorized: false,
  })).filter((batch) => batch.tasks.length > 0);

  const assignmentCounts = new Map(reviewTasks.map((task) => [task, 0]));
  for (const batch of batches) {
    for (const task of batch.tasks) {
      assignmentCounts.set(task, (assignmentCounts.get(task) ?? 0) + 1);
    }
  }
  const missingTaskIds = reviewTasks
    .map((task, index) => ({ task, index }))
    .filter(({ task }) => typeof task.task_id !== "string" || !task.task_id.trim())
    .map(({ task, index }) => task.task_id ?? `<task-index-${index}>`);
  const unassignedTaskIds = reviewTasks
    .filter((task) => assignmentCounts.get(task) !== 1)
    .map((task) => task.task_id ?? "<missing-task-id>")
    .sort();
  const status = missingTaskIds.length > 0 || duplicateTaskIds.length > 0 ||
    unassignedTaskIds.length > 0 ? "integrity_error" : "complete";
  return {
    batches,
    integrity: {
      status,
      missing_task_ids: missingTaskIds,
      duplicate_task_ids: duplicateTaskIds,
      unassigned_task_ids: unassignedTaskIds,
      configuration_errors: [],
      implementation_authorized: false,
    },
  };
}

export function buildImpactPlan(manifest) {
  const errors = validateChangeManifest(manifest);
  if (errors.length > 0) throw new Error(`Invalid change manifest:\n- ${errors.join("\n- ")}`);

  const terminalApproval = ["superseded", "rejected"].includes(manifest.approval.status);
  const nodes = terminalApproval ? new Map() : buildWorkstreamNodes(manifest);
  const batches = topologicalLayers(nodes).map((ids, index) => ({
    batch: index + 1,
    parallel: ids.length > 1,
    workstreams: ids.map((id) => nodes.get(id)),
  }));
  const sensitiveActions = unique(manifest.sensitive_actions ?? []).sort();
  const unresolvedChangeDependencies = [...manifest.dependencies].sort();
  const changeDependenciesBlocked = unresolvedChangeDependencies.length > 0;
  const contracts = manifest.contracts ?? [];
  const unresolvedContracts = contracts.filter((contract) => contract.state !== "frozen");
  const contractsMissing = contracts.length === 0;
  const surfaceContractApplies = nodes.has("UI");
  const surfaceContractUnresolved = surfaceContractApplies && SURFACE_CONTRACT.status !== "frozen";
  const unresolvedContractRecords = [
    ...unresolvedContracts.map(({ contract_id, version, state }) => ({ contract_id, version, state })),
    ...(surfaceContractUnresolved ? [{
      contract_id: SURFACE_CONTRACT.contract_id,
      version: SURFACE_CONTRACT.version,
      state: SURFACE_CONTRACT.status,
    }] : []),
  ];
  const blockedImplementationWorkstreams = new Set();
  if (contractsMissing || unresolvedContracts.length > 0) {
    for (const id of ["DB", "BE", "UI", "EXT"]) {
      if (nodes.has(id)) blockedImplementationWorkstreams.add(id);
    }
  }
  if (surfaceContractUnresolved) blockedImplementationWorkstreams.add("UI");
  const appliedArchitectureConstraints = deriveAppliedArchitectureConstraints(nodes);
  const surfaceImpacts = deriveSurfaceImpacts(manifest, terminalApproval);
  // Place every review-only task into exactly one deterministic dependency
  // layer. Missing or multiply assigned tasks are surfaced as integrity errors.
  const reviewBatchPlan = buildReviewOnlyBatches(batches, surfaceImpacts.review_tasks);
  surfaceImpacts.review_batches = reviewBatchPlan.batches;
  surfaceImpacts.review_batch_integrity = reviewBatchPlan.integrity;

  // Include cross-cutting UI/UX consumers created by surface and journey review
  // tasks, not only workstreams directly selected by the manifest domains.
  const diagnosticConsumerIds = new Set(nodes.keys());
  for (const task of surfaceImpacts.review_tasks) {
    if (typeof task.workstream === "string") diagnosticConsumerIds.add(task.workstream);
  }

  // Parallel consumer-scoped resolver is initially diagnostic-only. The legacy
  // gate remains authoritative until the registry has complete reviewed mappings
  // and parity tests prove a safe replacement.
  const observedContractEvidence = [
    ...contracts.map(({ contract_id, version, state }) => ({ contract_id, version, state })),
    {
      contract_id: SURFACE_CONTRACT.contract_id,
      version: SURFACE_CONTRACT.version,
      state: SURFACE_CONTRACT.status,
    },
  ];
  const consumerContractDiagnostics = [...diagnosticConsumerIds].sort().map((consumerId) =>
    resolveConsumerContracts({
      consumerId,
      registry: CONSUMER_MAP,
      observedContracts: observedContractEvidence,
    })
  );
  const consumerGateMigration = evaluateConsumerGateMigration({
    requiredConsumerIds: Object.keys(WORKSTREAMS),
    parityConsumerIds: [...diagnosticConsumerIds].sort(),
    legacyBlockedWorkstreams: [...blockedImplementationWorkstreams].sort(),
    registry: CONSUMER_MAP,
    observedContracts: observedContractEvidence,
  });

  const contractGate = {
    status: contractsMissing ? "missing" : unresolvedContractRecords.length > 0 ? "not_frozen" : "frozen",
    contract_count: contracts.length + (surfaceContractApplies ? 1 : 0),
    unresolved_contracts: unresolvedContractRecords,
    implementation_authorized: false,
    blocked_implementation_workstreams: [...blockedImplementationWorkstreams].sort(),
    note: "The analyzer is advisory and never authorizes execution; implementation still requires separate review and approval.",
  };
  const approvalRequired = manifest.approval.status !== "owner_approved";
  const reviewBatchIntegrityBlocked = reviewBatchPlan.integrity.status !== "complete";
  const elevatedRiskAuthorizationRequired = ["R3", "R4"].includes(manifest.risk_tier);
  const sensitiveActionAuthorizationRequired = sensitiveActions.length > 0;
  const authorizationBlockStatus = approvalRequired
    ? "blocked_until_owner_approval"
    : elevatedRiskAuthorizationRequired
      ? "blocked_until_explicit_risk_authorization_and_independent_review"
      : sensitiveActionAuthorizationRequired
        ? "blocked_until_sensitive_action_authorization"
        : null;
  const workPackages = manifest.work_packages ?? [];
  const blockedWorkPackageIds = new Set(
    workPackages
      .filter((item) => ["blocked", "superseded", "rejected"].includes(item.state))
      .map((item) => item.package_id),
  );
  let packageDependencySetChanged = true;
  while (packageDependencySetChanged) {
    packageDependencySetChanged = false;
    for (const item of workPackages) {
      if (!blockedWorkPackageIds.has(item.package_id) &&
          item.depends_on.some((dependency) => blockedWorkPackageIds.has(dependency))) {
        blockedWorkPackageIds.add(item.package_id);
        packageDependencySetChanged = true;
      }
    }
  }
  const humanGates = [];
  if (blockedWorkPackageIds.size > 0) {
    humanGates.push(
      `Blocked work packages and their dependents are excluded from planning eligibility: ${[...blockedWorkPackageIds].sort().join(", ")}.`,
    );
  }
  if (reviewBatchIntegrityBlocked) {
    humanGates.push("Review-only batch integrity is not complete; scheduling and implementation remain blocked until every review task is assigned exactly once.");
  }
  if (approvalRequired) humanGates.push("Owner approval is not recorded for this change.");
  if (terminalApproval) humanGates.push(`Manifest status is ${manifest.approval.status}; no work packages are generated.`);
  if (unresolvedChangeDependencies.length > 0) {
    humanGates.push(`Change dependencies must be resolved and accepted before scheduling: ${unresolvedChangeDependencies.join(", ")}.`);
  }
  if (contractsMissing) {
    humanGates.push("No change-specific versioned contracts are declared; dependent implementation workstreams remain blocked.");
  }
  if (unresolvedContracts.length > 0 || surfaceContractUnresolved) {
    humanGates.push(`Contracts must be frozen before dependent implementation workstreams proceed: ${unresolvedContractRecords.map((contract) => `${contract.contract_id}@${contract.version} (${contract.state})`).join(", ")}.`);
  }
  if (manifest.risk_tier === "R3" || manifest.risk_tier === "R4") {
    humanGates.push(`Risk tier ${manifest.risk_tier} requires explicit human authorization and independent review.`);
  }
  if (sensitiveActions.length > 0) {
    humanGates.push(`Sensitive actions require separate owner authorization: ${sensitiveActions.join(", ")}.`);
  }

  const evidenceHashes = computeEvidenceHashes(manifest, surfaceImpacts);
  const affectedLayerIds = unique(manifest.domains.flatMap((domain) =>
    DOMAIN_SOURCE_EVIDENCE_MAP.manifest_domain_layer_scope[domain] ?? []
  )).sort();
  const affectedSourceFileIds = new Set(affectedLayerIds.flatMap((layerId) =>
    DOMAIN_SOURCE_EVIDENCE_MAP.layers.find((layer) => layer.layer_id === layerId)?.source_file_ids ?? []
  ));
  const domainSourceEvidence = {
    map_id: DOMAIN_SOURCE_EVIDENCE_MAP.map_id,
    version: DOMAIN_SOURCE_EVIDENCE_MAP.version,
    status: DOMAIN_SOURCE_EVIDENCE_MAP.status,
    source_revision: DOMAIN_SOURCE_EVIDENCE_MAP.source_revision,
    sha256: evidenceHashes.domain_source_evidence_map_sha256,
    affected_layers: DOMAIN_SOURCE_EVIDENCE_MAP.layers
      .filter((layer) => affectedLayerIds.includes(layer.layer_id))
      .map((layer) => ({
        layer_id: layer.layer_id,
        coverage_status: layer.coverage_status,
        source_file_ids: [...layer.source_file_ids],
        limitations: [...layer.limitations],
      })),
    candidate_files: DOMAIN_SOURCE_EVIDENCE_MAP.files
      .filter((file) => affectedSourceFileIds.has(file.file_id))
      .map((file) => ({
        file_id: file.file_id,
        path: file.path,
        git_blob_sha: file.git_blob_sha,
        evidence_kind: file.evidence_kind,
        layer_ids: [...file.layer_ids],
        evidence_refs: [...file.evidence_refs],
        scope: file.scope,
      })),
    implementation_authorized: false,
    writes_authorized: false,
  };
  const generatedWorkPackageBatches = buildGeneratedWorkPackageBatches(manifest, batches, {
    reviewBatchIntegrityBlocked,
    changeDependenciesBlocked,
    authorizationBlockStatus,
    blockedImplementationWorkstreams: [...blockedImplementationWorkstreams],
  });

  return {
    engine: "SWENETR-PDSE",
    analyzer_version: "0.1.0",
    mode: "read-only-dry-run",
    change_id: manifest.change_id,
    title: manifest.title,
    risk_tier: manifest.risk_tier,
    approval_status: manifest.approval.status,
    impacted_domains: [...manifest.domains].sort(),
    unresolved_change_dependencies: unresolvedChangeDependencies,
    workstream_count: nodes.size,
    scheduling_status: terminalApproval
      ? "blocked_terminal_approval"
      : reviewBatchIntegrityBlocked
        ? "blocked_review_batch_integrity"
        : changeDependenciesBlocked
        ? "blocked_unresolved_change_dependencies"
        : authorizationBlockStatus
          ? authorizationBlockStatus
          : contractGate.blocked_implementation_workstreams.length > 0
            ? "blocked_unfrozen_contracts"
            : "planning_only",
    work_package_batches: terminalApproval
      ? []
      : buildWorkPackageLayers(manifest.work_packages ?? []).map((batch) => ({
        ...batch,
        work_packages: batch.work_packages.map((workPackage) => {
          const requiredWorkstreams = DOMAIN_TO_WORKSTREAMS[workPackage.domain] ?? [];
          const blockedByContract = requiredWorkstreams.some((id) =>
            contractGate.blocked_implementation_workstreams.includes(id)
          );
          const packageStateBlocked = ["blocked", "superseded", "rejected"].includes(workPackage.state);
          const blockedByPackageDependency = (workPackage.depends_on ?? []).some((dependency) =>
            blockedWorkPackageIds.has(dependency)
          );
          return {
            ...workPackage,
            execution_status: reviewBatchIntegrityBlocked
              ? "blocked_review_batch_integrity"
              : changeDependenciesBlocked
                ? "blocked_until_change_dependencies_resolved"
              : packageStateBlocked
                ? ["superseded", "rejected"].includes(workPackage.state)
                  ? "blocked_terminal_package_state"
                  : "blocked_declared_package_state"
                : blockedByPackageDependency
                  ? "blocked_by_package_dependency"
                  : authorizationBlockStatus
                    ? authorizationBlockStatus
                    : blockedByContract
                      ? "blocked_until_contract_freeze"
                      : "planning_only",
          };
        }),
      })),
    generated_work_package_batches: generatedWorkPackageBatches,
    generated_work_package_count: generatedWorkPackageBatches.reduce(
      (count, batch) => count + batch.work_packages.length, 0,
    ),
    parallel_batches: batches.map((batch) => ({
      ...batch,
      workstreams: batch.workstreams.map((workstream) => ({
        ...workstream,
        execution_status: reviewBatchIntegrityBlocked
          ? "blocked_review_batch_integrity"
          : changeDependenciesBlocked
            ? "blocked_until_change_dependencies_resolved"
          : authorizationBlockStatus
            ? authorizationBlockStatus
            : contractGate.blocked_implementation_workstreams.includes(workstream.id)
            ? "blocked_until_contract_freeze"
            : "planning_only",
      })),
    })),
    contract_gate: contractGate,
    consumer_contract_diagnostics: {
      registry_id: CONSUMER_MAP.registry_id,
      registry_version: CONSUMER_MAP.version,
      registry_status: CONSUMER_MAP.status,
      mode: "diagnostic_only",
      consumers: consumerContractDiagnostics,
      implementation_authorized: false,
    },
    consumer_gate_migration: consumerGateMigration,
    surface_impacts: surfaceImpacts,
    domain_source_evidence: domainSourceEvidence,
    architecture_dependency_graph: {
      graph_id: DOMAIN_DEPENDENCY_GRAPH.graph_id,
      version: DOMAIN_DEPENDENCY_GRAPH.version,
      sha256: evidenceHashes.domain_dependency_graph_sha256,
      layer_batches: DOMAIN_DEPENDENCY_BATCHES,
      workstream_crosswalk: {
        crosswalk_id: DOMAIN_WORKSTREAM_CROSSWALK.crosswalk_id,
        version: DOMAIN_WORKSTREAM_CROSSWALK.version,
        sha256: evidenceHashes.domain_workstream_crosswalk_sha256,
        mappings: DOMAIN_WORKSTREAM_PROJECTION,
        unresolved_layer_ids: DOMAIN_WORKSTREAM_PROJECTION.filter((mapping) => mapping.mapping_status !== "confirmed").map((mapping) => mapping.layer_id),
        edges: DOMAIN_DEPENDENCY_GRAPH.edges,
        scheduling_constraints_applied: appliedArchitectureConstraints.length > 0,
        applied_constraints: appliedArchitectureConstraints,
      },
      execution_authorized: false,
      writes_authorized: false,
      release_authorized: false,
    },
    evidence_hashes: evidenceHashes,
    human_gates: humanGates,
    execution_authorized: false,
    write_operations: false,
    warnings: [
      "This report proposes work packages only; it does not create branches, edit files, run migrations, or execute tasks.",
      "The built-in manifest checks cover the analyzer's required subset; full JSON Schema conformance remains a separate validation gate.",
      "Consumer-scoped contract diagnostics are not authoritative until all consumer mappings are reviewed and the migration evaluator confirms exact parity; the legacy contract gate remains active.",
      "Evidence hashes are snapshots only; callers must compare impact_fingerprint with a previously accepted plan. The analyzer stores no prior plan and does not invalidate saved output automatically.",
    ],
  };
}

export function writeImmutablePlanArtifact(root, plan) {
  if (!isRecord(plan) || typeof plan.change_id !== "string" ||
      !/^SWN-[0-9]{8}-[A-Z0-9-]{3,32}$/.test(plan.change_id)) {
    throw new TypeError("plan artifact requires a valid SWENETR change id");
  }
  const planDirectory = resolve(root, "artifacts/pdse/plans");
  const planPath = resolve(planDirectory, `${plan.change_id}.plan.json`);
  mkdirSync(planDirectory, { recursive: true });
  writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`, { flag: "wx" });
  return relative(root, planPath);
}

function main() {
  const args = process.argv.slice(2);
  const manifestArg = args.find((arg) => !arg.startsWith("--"));
  const savePlan = args.includes("--save-plan");
  const fingerprintFlagIndex = args.indexOf("--expect-fingerprint");
  const expectedFingerprint = fingerprintFlagIndex >= 0 ? args[fingerprintFlagIndex + 1] : null;
  if (!manifestArg) {
    process.stderr.write("Usage: node scripts/pdse-impact-analyzer.mjs <change-manifest.json> [--expect-fingerprint <sha256>] [--save-plan]\n");
    process.exitCode = 2;
    return;
  }
  if (fingerprintFlagIndex >= 0 && !/^[a-f0-9]{64}$/.test(expectedFingerprint ?? "")) {
    process.stderr.write("--expect-fingerprint requires a 64-character lowercase SHA-256 value\n");
    process.exitCode = 2;
    return;
  }
  const manifestPath = resolve(process.cwd(), manifestArg);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    process.stderr.write(`Unable to read/parse manifest: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }
  try {
    const plan = buildImpactPlan(manifest);
    if (expectedFingerprint !== null &&
        expectedFingerprint !== plan.evidence_hashes.impact_fingerprint) {
      process.stderr.write(
        `Stale impact plan: expected ${expectedFingerprint}, current ${plan.evidence_hashes.impact_fingerprint}\n`,
      );
      process.exitCode = 3;
      return;
    }
    if (savePlan) {
      try {
        const artifactPath = writeImmutablePlanArtifact(REPOSITORY_ROOT, plan);
        process.stderr.write(`Saved immutable planning artifact: ${artifactPath}\n`);
      } catch (error) {
        if (error.code === "EEXIST") {
          process.stderr.write(`Plan already exists and was not overwritten for ${manifest.change_id}\n`);
          process.exitCode = 4;
          return;
        }
        throw error;
      }
    }
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
