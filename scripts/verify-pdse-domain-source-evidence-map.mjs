import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const LAYER_IDS = Array.from({ length: 13 }, (_, index) => `L${index}`);
const MANIFEST_DOMAINS = new Set([
  "governance", "architecture", "finance", "commerce_backend", "data_schema",
  "api_contracts", "design_system", "ui", "ux_journeys", "security",
  "testing", "integrations", "documentation", "release",
]);
const EVIDENCE_KINDS = new Set([
  "implementation_source", "legacy_precision_helper", "pure_validator",
  "migration_guard", "ui_consumer", "test_source", "verification_pipeline", "reference_artifact_candidate",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUniqueStringArray(value) {
  return Array.isArray(value) &&
    value.every((item) => typeof item === "string" && item.trim() === item && item.length > 0) &&
    new Set(value).size === value.length;
}

function pathTraversesSymlink(candidatePath, repositoryRoot) {
  let current = resolve(candidatePath);
  while (current !== repositoryRoot && current.startsWith(repositoryRoot + sep)) {
    try {
      if (lstatSync(current).isSymbolicLink()) return true;
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") return true;
    }
    current = resolve(current, "..");
  }
  return false;
}

function gitBlobSha(bytes) {
  return createHash("sha1")
    .update(Buffer.from(`blob ${bytes.length}\0`))
    .update(bytes)
    .digest("hex");
}

export function verifyPdseDomainSourceEvidenceMap(map, { repositoryRoot = ROOT } = {}) {
  const errors = [];
  let root;
  try {
    root = realpathSync(resolve(repositoryRoot));
  } catch {
    return ["Repository root cannot be resolved"];
  }
  if (!isRecord(map)) return ["Domain source evidence map must be an object"];
  if (map.map_id !== "SWENETR-PDSE-DOMAIN-SOURCE-EVIDENCE-MAP" ||
      map.version !== "1.0.0" || map.status !== "audited_partial") {
    errors.push("Domain source evidence map identity, version or status is invalid");
  }
  if (!/^[a-f0-9]{40}$/.test(map.source_revision ?? "")) {
    errors.push("Domain source evidence map must pin a 40-character source revision");
  }
  if (!isRecord(map.policy) ||
      map.policy.execution_authorized !== false ||
      map.policy.writes_authorized !== false ||
      map.policy.ownership_authorized !== false) {
    errors.push("Domain source evidence map must remain read-only and non-authoritative");
  }
  if (!Array.isArray(map.layers) || map.layers.length !== LAYER_IDS.length) {
    errors.push("Domain source evidence map must contain exactly 13 layer records");
    return errors;
  }
  if (!Array.isArray(map.files) || map.files.length === 0) {
    errors.push("Domain source evidence map must contain source file records");
    return errors;
  }

  const layersById = new Map();
  for (const [index, layer] of map.layers.entries()) {
    if (!isRecord(layer) || !LAYER_IDS.includes(layer.layer_id) || layersById.has(layer.layer_id)) {
      errors.push(`layers[${index}] must have a unique known layer identity`);
      continue;
    }
    layersById.set(layer.layer_id, layer);
    if (typeof layer.domain !== "string" || !layer.domain.trim() ||
        !["partial", "no_verified_runtime_source", "no_verified_source"].includes(layer.coverage_status) ||
        !isUniqueStringArray(layer.source_file_ids) ||
        !Array.isArray(layer.limitations) ||
        layer.limitations.some((item) => typeof item !== "string" || !item.trim())) {
      errors.push(`layer ${layer.layer_id} has invalid coverage or source references`);
    }
  }
  for (const id of LAYER_IDS) {
    if (!layersById.has(id)) errors.push(`Domain source evidence map is missing layer ${id}`);
  }

  const filesById = new Map();
  const paths = new Set();
  for (const [index, file] of map.files.entries()) {
    if (!isRecord(file) || typeof file.file_id !== "string" || !file.file_id.trim() ||
        filesById.has(file.file_id)) {
      errors.push(`files[${index}] must have a unique file identity`);
      continue;
    }
    filesById.set(file.file_id, file);
    if (typeof file.path !== "string" || !file.path.trim() ||
        isAbsolute(file.path) || file.path.split(/[\\/]/).includes("..") ||
        paths.has(file.path)) {
      errors.push(`file ${file.file_id} has an invalid or duplicate repository path`);
      continue;
    }
    paths.add(file.path);
    if (!EVIDENCE_KINDS.has(file.evidence_kind) ||
        !isUniqueStringArray(file.layer_ids) ||
        file.layer_ids.some((id) => !LAYER_IDS.includes(id)) ||
        !isUniqueStringArray(file.evidence_refs) ||
        typeof file.scope !== "string" || !file.scope.trim() ||
        !/^[a-f0-9]{40}$/.test(file.git_blob_sha ?? "")) {
      errors.push(`file ${file.file_id} has invalid evidence metadata`);
      continue;
    }

    const absolutePath = resolve(root, file.path);
    const relativePath = relative(root, absolutePath);
    if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
      errors.push(`file ${file.file_id} escapes the repository root`);
      continue;
    }
    try {
      if (pathTraversesSymlink(absolutePath, root)) {
        errors.push(`file ${file.file_id} resolves through a symbolic link`);
        continue;
      }
      if (!existsSync(absolutePath)) {
        errors.push(`file ${file.file_id} is missing from the repository`);
        continue;
      }
      const actualPath = realpathSync(absolutePath);
      const actualRelative = relative(root, actualPath);
      if (actualRelative === ".." || actualRelative.startsWith(`..${sep}`) || isAbsolute(actualRelative)) {
        errors.push(`file ${file.file_id} resolves outside the repository root`);
        continue;
      }
      const actualSha = gitBlobSha(readFileSync(actualPath));
      if (actualSha !== file.git_blob_sha) {
        errors.push(`file ${file.file_id} source blob has drifted from the audited snapshot`);
      }
    } catch {
      errors.push(`file ${file.file_id} could not be verified against the repository snapshot`);
    }
  }

  for (const layer of map.layers) {
    for (const fileId of layer.source_file_ids) {
      const file = filesById.get(fileId);
      if (!file || !file.layer_ids.includes(layer.layer_id)) {
        errors.push(`layer ${layer.layer_id} references a missing or inconsistent source file ${fileId}`);
      }
    }
  }
  for (const file of map.files) {
    for (const layerId of file.layer_ids) {
      const layer = layersById.get(layerId);
      if (!layer || !layer.source_file_ids.includes(file.file_id)) {
        errors.push(`file ${file.file_id} is not reciprocally assigned to layer ${layerId}`);
      }
    }
  }

  if (!isRecord(map.manifest_domain_layer_scope) ||
      Object.keys(map.manifest_domain_layer_scope).some((domain) =>
        !MANIFEST_DOMAINS.has(domain) ||
        !isUniqueStringArray(map.manifest_domain_layer_scope[domain]) ||
        map.manifest_domain_layer_scope[domain].some((id) => !LAYER_IDS.includes(id))
      )) {
    errors.push("Manifest-domain layer scope contains an unsupported domain or layer");
  }
  for (const domain of MANIFEST_DOMAINS) {
    if (!Object.hasOwn(map.manifest_domain_layer_scope ?? {}, domain)) {
      errors.push(`Manifest-domain layer scope is missing ${domain}`);
    }
  }
  return errors;
}

export function buildPdseDomainSourceEvidenceProjection(map, domains, mapSha256) {
  const errors = verifyPdseDomainSourceEvidenceMap(map);
  if (errors.length > 0) throw new Error(`Invalid PDSE domain source evidence map: ${errors.join("; ")}`);
  if (!Array.isArray(domains) || domains.some((domain) => !MANIFEST_DOMAINS.has(domain))) {
    throw new TypeError("Source evidence projection requires known manifest domains");
  }
  if (!/^[a-f0-9]{64}$/.test(mapSha256 ?? "")) {
    throw new TypeError("Source evidence projection requires a SHA-256 map digest");
  }
  const affectedLayerIds = [...new Set(domains.flatMap((domain) =>
    map.manifest_domain_layer_scope[domain] ?? []
  ))].sort();
  const affectedSourceFileIds = new Set(affectedLayerIds.flatMap((layerId) =>
    map.layers.find((layer) => layer.layer_id === layerId)?.source_file_ids ?? []
  ));
  return {
    map_id: map.map_id,
    version: map.version,
    status: map.status,
    source_revision: map.source_revision,
    sha256: mapSha256,
    affected_layers: map.layers
      .filter((layer) => affectedLayerIds.includes(layer.layer_id))
      .map((layer) => ({
        layer_id: layer.layer_id,
        coverage_status: layer.coverage_status,
        source_file_ids: [...layer.source_file_ids],
        limitations: [...layer.limitations],
      })),
    candidate_files: map.files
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
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mapPath = resolve(ROOT, process.argv[2] ?? "schemas/pdse-domain-source-evidence-map.json");
  let map;
  try {
    map = JSON.parse(readFileSync(mapPath, "utf8"));
  } catch (error) {
    process.stderr.write(`Unable to read/parse domain source evidence map: ${error.message}\n`);
    process.exitCode = 2;
  }
  if (map) {
    const errors = verifyPdseDomainSourceEvidenceMap(map);
    if (errors.length > 0) {
      process.stderr.write(`PDSE domain source evidence map validation failed:\n- ${errors.join("\n- ")}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write(`PDSE domain source evidence map valid: ${map.layers.length} layers, ${map.files.length} audited source files.\n`);
    }
  }
}
