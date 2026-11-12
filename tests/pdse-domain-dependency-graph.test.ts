import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildPdseDomainDependencyBatches, verifyPdseDomainDependencyGraph } from "../scripts/verify-pdse-domain-dependency-graph.mjs";

const graph = JSON.parse(readFileSync(new URL("../schemas/pdse-domain-dependency-graph.json", import.meta.url), "utf8"));

describe("PDSE machine-readable domain dependency architecture", () => {
  test("validates the evidence-linked layered graph and preserves no-execution guards", () => {
    expect(verifyPdseDomainDependencyGraph(graph)).toEqual([]);
    expect(graph.policy).toMatchObject({
      execution_authorized: false,
      writes_authorized: false,
      release_authorized: false,
    });
  });

  test("produces deterministic parallel batches only for independent layers", () => {
    const first = buildPdseDomainDependencyBatches(graph);
    const second = buildPdseDomainDependencyBatches(graph);
    expect(first).toEqual(second);
    expect(first[0].layers).toEqual(["L0"]);
    expect(first.some((batch) => batch.parallel && batch.layers.includes("L3") && batch.layers.includes("L5"))).toBe(true);
    expect(first.at(-1).layers).toEqual(["L12"]);
  });

  test("rejects missing evidence and duplicate dependency edges", () => {
    const missingEvidence = structuredClone(graph);
    missingEvidence.edges[0].evidence_refs = [];
    expect(verifyPdseDomainDependencyGraph(missingEvidence))
      .toContain("edge 1 requires unique non-empty evidence references");

    const duplicateEdge = structuredClone(graph);
    duplicateEdge.edges.push(structuredClone(duplicateEdge.edges[0]));
    expect(verifyPdseDomainDependencyGraph(duplicateEdge))
      .toContain("edge 24 duplicates a dependency");
  });

  test("rejects backwards dependencies and disconnected architecture layers", () => {
    const backwards = structuredClone(graph);
    backwards.edges[0] = { ...backwards.edges[0], from: "L2", to: "L1" };
    expect(verifyPdseDomainDependencyGraph(backwards))
      .toContain("edge 1 violates dependency layer order");

    const disconnected = structuredClone(graph);
    disconnected.edges = disconnected.edges.filter((edge) => edge.to !== "L8");
    expect(verifyPdseDomainDependencyGraph(disconnected))
      .toContain("layer L8 is disconnected from owner policy");
  });

  test("fails closed if execution or release permissions are enabled", () => {
    const unsafe = structuredClone(graph);
    unsafe.policy.release_authorized = true;
    expect(verifyPdseDomainDependencyGraph(unsafe))
      .toContain("graph policy must keep execution, writes and release disabled");
  });
});
