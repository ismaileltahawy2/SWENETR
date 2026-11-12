import { readFileSync } from "node:fs";

const CONFIDENCE = new Set(["confirmed", "partial", "unknown"]);

export function verifyPdseDomainDependencyGraph(graph) {
  const errors = [];
  if (!graph || typeof graph !== "object" || Array.isArray(graph)) {
    return ["dependency graph must be an object"];
  }
  if (graph.graph_id !== "SWENETR-PDSE-DOMAIN-DEPENDENCY-GRAPH") errors.push("graph identity is invalid");
  if (typeof graph.version !== "string" || !/^\\d+\\.\\d+\\.\\d+$/.test(graph.version)) errors.push("graph version must be semantic");
  if (!Array.isArray(graph.layers) || graph.layers.length === 0) return [...errors, "graph layers must be a non-empty array"];
  if (!Array.isArray(graph.edges)) return [...errors, "graph edges must be an array"];
  if (graph.policy?.execution_authorized !== false ||
      graph.policy?.writes_authorized !== false ||
      graph.policy?.release_authorized !== false) {
    errors.push("graph policy must keep execution, writes and release disabled");
  }

  const layerById = new Map();
  const layerIndex = new Map();
  for (const [index, layer] of graph.layers.entries()) {
    if (!layer || typeof layer !== "object" || Array.isArray(layer)) {
      errors.push(`layer ${index + 1} must be an object`);
      continue;
    }
    if (typeof layer.id !== "string" || !/^L\\d+$/.test(layer.id) || layerById.has(layer.id)) {
      errors.push(`layer ${index + 1} has a missing or duplicate identity`);
      continue;
    }
    if (typeof layer.domain !== "string" || !layer.domain.trim() ||
        typeof layer.label !== "string" || !layer.label.trim()) {
      errors.push(`layer ${layer.id} requires domain and label`);
    }
    layerById.set(layer.id, layer);
    layerIndex.set(layer.id, index);
  }
  if (layerById.size !== graph.layers.length) return errors;

  const edgeKeys = new Set();
  const outgoing = new Map([...layerById.keys()].map((id) => [id, []]));
  const incomingCount = new Map([...layerById.keys()].map((id) => [id, 0]));
  for (const [index, edge] of graph.edges.entries()) {
    if (!edge || typeof edge !== "object" || Array.isArray(edge)) {
      errors.push(`edge ${index + 1} must be an object`);
      continue;
    }
    const { from, to, kind, confidence, evidence_refs } = edge;
    if (!layerById.has(from) || !layerById.has(to)) {
      errors.push(`edge ${index + 1} references an unknown layer`);
      continue;
    }
    if (from === to) errors.push(`edge ${index + 1} cannot be a self dependency`);
    if (layerIndex.get(from) >= layerIndex.get(to)) {
      errors.push(`edge ${index + 1} violates dependency layer order`);
    }
    if (typeof kind !== "string" || !kind.trim()) errors.push(`edge ${index + 1} requires a dependency kind`);
    if (!CONFIDENCE.has(confidence)) errors.push(`edge ${index + 1} has unsupported confidence`);
    if (!Array.isArray(evidence_refs) || evidence_refs.length === 0 ||
        evidence_refs.some((ref) => typeof ref !== "string" || !ref.trim()) ||
        new Set(evidence_refs).size !== evidence_refs.length) {
      errors.push(`edge ${index + 1} requires unique non-empty evidence references`);
    }
    const key = `${from}->${to}:${kind}`;
    if (edgeKeys.has(key)) errors.push(`edge ${index + 1} duplicates a dependency`);
    edgeKeys.add(key);
    outgoing.get(from).push(to);
    incomingCount.set(to, incomingCount.get(to) + 1);
  }

  const roots = [...incomingCount].filter(([, count]) => count === 0).map(([id]) => id);
  if (!roots.includes("L0")) errors.push("owner-policy layer L0 must be a graph root");
  const queue = [...roots];
  const visited = [];
  const remaining = new Map(incomingCount);
  while (queue.length) {
    const current = queue.shift();
    visited.push(current);
    for (const next of outgoing.get(current) ?? []) {
      remaining.set(next, remaining.get(next) - 1);
      if (remaining.get(next) === 0) queue.push(next);
    }
  }
  if (visited.length !== layerById.size) errors.push("dependency graph contains a cycle");

  const reachableFrom = (start, reverse = false) => {
    const seen = new Set([start]);
    const pending = [start];
    while (pending.length) {
      const current = pending.pop();
      for (const edge of graph.edges) {
        const source = reverse ? edge.to : edge.from;
        const target = reverse ? edge.from : edge.to;
        if (source === current && !seen.has(target)) {
          seen.add(target);
          pending.push(target);
        }
      }
    }
    return seen;
  };
  const fromPolicy = reachableFrom("L0");
  for (const id of layerById.keys()) {
    if (!fromPolicy.has(id)) errors.push(`layer ${id} is disconnected from owner policy`);
  }
  const toRelease = reachableFrom("L12", true);
  for (const id of layerById.keys()) {
    if (!toRelease.has(id)) errors.push(`layer ${id} has no dependency path to release gate L12`);
  }
  return [...new Set(errors)];
}

export function buildPdseDomainDependencyBatches(graph) {
  const errors = verifyPdseDomainDependencyGraph(graph);
  if (errors.length) throw new TypeError(`Cannot schedule invalid dependency graph: ${errors.join("; ")}`);
  const remaining = new Map(graph.layers.map((layer) => [layer.id, 0]));
  const outgoing = new Map(graph.layers.map((layer) => [layer.id, []]));
  for (const edge of graph.edges) {
    outgoing.get(edge.from).push(edge.to);
    remaining.set(edge.to, remaining.get(edge.to) + 1);
  }
  let ready = graph.layers.filter((layer) => remaining.get(layer.id) === 0).map((layer) => layer.id).sort();
  const batches = [];
  while (ready.length) {
    const current = ready;
    batches.push({ batch: batches.length + 1, parallel: current.length > 1, layers: current });
    const next = [];
    for (const id of current) {
      for (const target of outgoing.get(id)) {
        remaining.set(target, remaining.get(target) - 1);
        if (remaining.get(target) === 0) next.push(target);
      }
    }
    ready = next.sort();
  }
  return batches;
}

function main() {
  const path = process.argv[2];
  if (!path) {
    process.stderr.write("Usage: node scripts/verify-pdse-domain-dependency-graph.mjs <graph.json>\\n");
    process.exitCode = 2;
    return;
  }
  try {
    const graph = JSON.parse(readFileSync(path, "utf8"));
    const errors = verifyPdseDomainDependencyGraph(graph);
    if (errors.length) {
      process.stderr.write(`Invalid PDSE domain dependency graph:\\n- ${errors.join("\\n- ")}\\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`${JSON.stringify({ status: "valid", batches: buildPdseDomainDependencyBatches(graph) }, null, 2)}\\n`);
  } catch (error) {
    process.stderr.write(`Unable to verify PDSE domain dependency graph: ${error.message}\\n`);
    process.exitCode = 1;
  }
}
if (process.argv[1] && process.argv[1].endsWith("verify-pdse-domain-dependency-graph.mjs")) main();
