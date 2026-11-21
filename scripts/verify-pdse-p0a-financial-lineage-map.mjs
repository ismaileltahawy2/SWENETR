import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isAbsolute, relative, resolve, sep } from "node:path";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const DOMAIN_IDS = Array.from({ length: 13 }, (_, index) => `L${index}`);
const NODE_KINDS = new Set(["api_projection", "ui_consumer", "test_source", "financial_writer", "schema_migration", "pure_validator", "presentation_formatter", "reference_artifact", "verification_pipeline", "unverified_gap"]);
const NODE_STATUSES = new Set(["source_verified", "consumer_verified", "partial_test_only", "candidate_only", "missing_verified_runtime_source", "not_mapped"]);
const EDGE_STATUSES = new Set(["source_verified", "partial_coverage", "coverage_gap"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function uniqueStrings(value) {
  return Array.isArray(value) &&
    value.every((item) => typeof item === "string" && item.trim() === item && item.length > 0) &&
    new Set(value).size === value.length;
}

export function verifyPdseP0AFinancialLineageMap(map, sourceMap, { repositoryRoot = ROOT } = {}) {
  const errors = verifyPdseDomainSourceEvidenceMap(sourceMap, { repositoryRoot })
    .map((error) => `source evidence map: ${error}`);
  if (!isRecord(map) || map.map_id !== "SWENETR-PDSE-P0A-FINANCIAL-LINEAGE-MAP" ||
      map.version !== "1.0.0" || map.status !== "audited_partial") {
    return ["P0-A financial lineage map identity, version or status is invalid"];
  }
  if (map.source_map_id !== sourceMap?.map_id) {
    errors.push("P0-A financial lineage map does not reference the canonical source evidence map");
  }
  if (!isRecord(map.policy) || map.policy.implementation_authorized !== false ||
      map.policy.writes_authorized !== false || map.policy.migrations_authorized !== false ||
      map.policy.ownership_authorized !== false || map.policy.production_authorized !== false) {
    errors.push("P0-A financial lineage map must remain non-authorizing");
  }
  if (!Array.isArray(map.flows) || map.flows.length === 0) {
    errors.push("P0-A financial lineage map must contain flow records");
    return errors;
  }
  const files = new Map((sourceMap?.files ?? []).map((file) => [file.file_id, file]));
  const flowIds = new Set();
  for (const [flowIndex, flow] of map.flows.entries()) {
    const label = `flow ${flow?.flow_id ?? flowIndex + 1}`;
    if (!isRecord(flow) || typeof flow.flow_id !== "string" || !flow.flow_id.trim() ||
        flowIds.has(flow.flow_id)) {
      errors.push(`${label} has an invalid or duplicate identity`);
      continue;
    }
    flowIds.add(flow.flow_id);
    if (typeof flow.title !== "string" || !flow.title.trim() ||
        !uniqueStrings(flow.layer_ids) || flow.layer_ids.some((id) => !DOMAIN_IDS.includes(id)) ||
        !uniqueStrings(flow.source_file_ids) || !Array.isArray(flow.nodes) || flow.nodes.length < 2 ||
        !Array.isArray(flow.edges) || flow.edges.length === 0 ||
        !Array.isArray(flow.limitations) ||
        flow.limitations.some((item) => typeof item !== "string" || !item.trim())) {
      errors.push(`${label} has invalid layers, source IDs, nodes, edges or limitations`);
      continue;
    }
    const nodeById = new Map();
    const referencedFiles = new Set();
    for (const [nodeIndex, node] of flow.nodes.entries()) {
      if (!isRecord(node) || typeof node.node_id !== "string" || !node.node_id.trim() ||
          nodeById.has(node.node_id) || !NODE_KINDS.has(node.kind) ||
          !NODE_STATUSES.has(node.status) || !uniqueStrings(node.layer_ids) ||
          node.layer_ids.length === 0 || node.layer_ids.some((id) => !flow.layer_ids.includes(id)) ||
          !uniqueStrings(node.evidence_refs) || node.evidence_refs.length === 0) {
        errors.push(`${label} node ${nodeIndex + 1} has invalid identity or evidence metadata`);
        continue;
      }
      nodeById.set(node.node_id, node);
      if (node.kind === "unverified_gap") {
        if (node.file_id !== null || node.line_start !== null || node.line_end !== null ||
            !["missing_verified_runtime_source", "not_mapped"].includes(node.status)) {
          errors.push(`${label} gap node ${node.node_id} must not claim a verified file or line range`);
        }
      } else {
        const file = files.get(node.file_id);
        if (!file) {
          errors.push(`${label} node ${node.node_id} references an unknown source file`);
        } else {
          referencedFiles.add(file.file_id);
          if (node.layer_ids.some((id) => !file.layer_ids.includes(id))) {
            errors.push(`${label} node ${node.node_id} claims a layer not assigned to its source file`);
          }
        }
        if (!Number.isInteger(node.line_start) || !Number.isInteger(node.line_end) ||
            node.line_start < 1 || node.line_end < node.line_start ||
            typeof node.symbol !== "string" || !node.symbol.trim()) {
          errors.push(`${label} node ${node.node_id} must identify a symbol and positive source line range`);
        } else if (file) {
          try {
            const root = realpathSync(resolve(repositoryRoot));
            const sourcePath = resolve(root, file.path);
            const actualPath = realpathSync(sourcePath);
            const fromRoot = relative(root, actualPath);
            if (fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
              errors.push(`${label} node ${node.node_id} source path escapes the repository root`);
            } else {
              const lineCount = readFileSync(actualPath, "utf8").split(/\r?\n/).length;
              if (node.line_end > lineCount) {
                errors.push(`${label} node ${node.node_id} line range exceeds its pinned source file`);
              }
            }
          } catch {
            errors.push(`${label} node ${node.node_id} source file could not be opened for line-range verification`);
          }
        }
      }
    }
    if (referencedFiles.size !== flow.source_file_ids.length ||
        flow.source_file_ids.some((id) => !referencedFiles.has(id)) ||
        [...referencedFiles].some((id) => !flow.source_file_ids.includes(id))) {
      errors.push(`${label} source_file_ids must exactly match its verified source-backed nodes`);
    }
    for (const node of flow.nodes.filter((item) => item.kind === "schema_migration")) {
      const hasTestEvidenceEdge = flow.edges.some((edge) =>
        edge.from === node.node_id &&
        nodeById.get(edge.to)?.kind === "test_source" &&
        edge.status === "partial_coverage"
      );
      if (!hasTestEvidenceEdge) {
        errors.push(`${label} schema migration ${node.node_id} must link to partial test-source evidence`);
      }
    }
    const edgeKeys = new Set();
    for (const [edgeIndex, edge] of flow.edges.entries()) {
      if (!isRecord(edge) || !nodeById.has(edge.from) || !nodeById.has(edge.to) ||
          edge.from === edge.to || typeof edge.relation !== "string" || !edge.relation.trim() ||
          !EDGE_STATUSES.has(edge.status)) {
        errors.push(`${label} edge ${edgeIndex + 1} has invalid endpoints or status`);
        continue;
      }
      const key = `${edge.from}->${edge.to}:${edge.relation}`;
      if (edgeKeys.has(key)) errors.push(`${label} duplicates edge ${key}`);
      edgeKeys.add(key);
    }
  }
  return errors;
}

export function buildPdseP0AFinancialLineageProjection(map, domains, sourceMap, mapSha256) {
  const errors = verifyPdseP0AFinancialLineageMap(map, sourceMap);
  if (errors.length > 0) throw new Error(`Invalid P0-A financial lineage map: ${errors.join("; ")}`);
  if (!Array.isArray(domains) || domains.some((domain) =>
    !Object.hasOwn(sourceMap.manifest_domain_layer_scope, domain)
  )) {
    throw new TypeError("P0-A financial lineage projection requires known manifest domains");
  }
  if (!/^[a-f0-9]{64}$/.test(mapSha256 ?? "")) {
    throw new TypeError("P0-A financial lineage projection requires a SHA-256 map digest");
  }
  const affectedLayerIds = [...new Set(domains.flatMap((domain) =>
    sourceMap.manifest_domain_layer_scope[domain] ?? []
  ))];
  const flows = map.flows.filter((flow) =>
    flow.layer_ids.some((layerId) => affectedLayerIds.includes(layerId))
  );
  return {
    map_id: map.map_id,
    version: map.version,
    status: map.status,
    sha256: mapSha256,
    affected_flow_ids: flows.map((flow) => flow.flow_id),
    flows: flows.map((flow) => ({
      flow_id: flow.flow_id,
      title: flow.title,
      layer_ids: [...flow.layer_ids],
      source_file_ids: [...flow.source_file_ids],
      nodes: flow.nodes.map((node) => ({
        node_id: node.node_id,
        kind: node.kind,
        file_id: node.file_id,
        symbol: node.symbol,
        line_start: node.line_start,
        line_end: node.line_end,
        status: node.status,
        evidence_refs: [...node.evidence_refs],
      })),
      edges: flow.edges.map((edge) => ({ ...edge })),
      limitations: [...flow.limitations],
    })),
    implementation_authorized: false,
    writes_authorized: false,
    migrations_authorized: false,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mapPath = resolve(ROOT, process.argv[2] ?? "schemas/pdse-p0a-financial-lineage-map.json");
  try {
    const map = JSON.parse(readFileSync(mapPath, "utf8"));
    const sourceMap = JSON.parse(readFileSync(resolve(ROOT, "schemas/pdse-domain-source-evidence-map.json"), "utf8"));
    const errors = verifyPdseP0AFinancialLineageMap(map, sourceMap);
    if (errors.length > 0) {
      process.stderr.write(`PDSE P0-A financial lineage validation failed:\\n- ${errors.join("\\n- ")}\\n`);
      process.exitCode = 1;
    } else {
      const nodeCount = map.flows.reduce((sum, flow) => sum + flow.nodes.length, 0);
      process.stdout.write(`PDSE P0-A financial lineage map valid: ${map.flows.length} flows, ${nodeCount} nodes.\\n`);
    }
  } catch (error) {
    process.stderr.write(`Unable to read/validate P0-A financial lineage map: ${error.message}\\n`);
    process.exitCode = 2;
  }
}
