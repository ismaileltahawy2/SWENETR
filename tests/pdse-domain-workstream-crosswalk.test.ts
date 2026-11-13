import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  buildPdseDomainWorkstreamProjection,
  verifyPdseDomainWorkstreamCrosswalk,
} from "../scripts/verify-pdse-domain-workstream-crosswalk.mjs";
const crosswalk = JSON.parse(readFileSync(new URL("../schemas/pdse-domain-workstream-crosswalk.json", import.meta.url), "utf8"));

describe("PDSE domain-to-workstream crosswalk", () => {
 test("validates all 13 architecture layers", () => {
  expect(verifyPdseDomainWorkstreamCrosswalk(crosswalk)).toEqual([]);
  expect(crosswalk.mappings).toHaveLength(13);
  expect(crosswalk.mappings.every((mapping) => ["confirmed", "partial", "unknown"].includes(mapping.confidence))).toBe(true);
 });

 test("projection exposes confirmed ownership and leaves unresolved candidates non-binding", () => {
  const projection = buildPdseDomainWorkstreamProjection(crosswalk);
  expect(projection.find((item) => item.layer_id === "L0").required_workstreams).toEqual(["GOV"]);
  expect(projection.find((item) => item.layer_id === "L1").required_workstreams).toEqual(["SEC"]);
  expect(projection.find((item) => item.layer_id === "L1").confidence).toBe("confirmed");
  expect(projection.find((item) => item.layer_id === "L1").evidence_refs.length).toBeGreaterThan(0);
  expect(projection.find((item) => item.layer_id === "L9")).toMatchObject({
    mapping_status: "confirmed",
    required_workstreams: ["API"],
    supporting_workstreams: ["BE", "DB"],
  });
  const unresolved = projection.find((item) => item.layer_id === "L3");
  expect(unresolved.required_workstreams).toEqual([]);
  expect(unresolved.candidate_workstreams).toEqual(["DB", "FIN"]);
  expect(unresolved.scheduling_effect).toBe("none_requires_decision");
});

test("crosswalk rejects a candidate mapping promoted without evidence review", () => {
  const invalid = structuredClone(crosswalk);
  invalid.mappings.find((item) => item.layer_id === "L3").required_workstreams = ["DB"];
  expect(verifyPdseDomainWorkstreamCrosswalk(invalid).some((error) =>
    error.includes("unresolved mappings cannot impose")
  )).toBe(true);
});

test("crosswalk fails closed if an authorization guard is opened", () => {
  const invalid = structuredClone(crosswalk);
  invalid.policy.execution_authorized = true;
  expect(verifyPdseDomainWorkstreamCrosswalk(invalid).some((error) =>
    error.includes("keep execution, writes and release unauthorized")
  )).toBe(true);
});

test("crosswalk rejects missing layers and duplicate workstream assignments", () => {
  const invalid = structuredClone(crosswalk);
  invalid.mappings.pop();
  expect(verifyPdseDomainWorkstreamCrosswalk(invalid).some((error) =>
    error.includes("exactly the 13 domain layers")
  )).toBe(true);
  const duplicate = structuredClone(crosswalk);
  duplicate.mappings[0].required_workstreams = ["GOV", "GOV"];
  expect(verifyPdseDomainWorkstreamCrosswalk(duplicate).some((error) =>
    error.includes("required_workstreams")
  )).toBe(true);
  const malformed = structuredClone(crosswalk);
  malformed.mappings[0].required_workstreams = null;
  expect(verifyPdseDomainWorkstreamCrosswalk(malformed).length).toBeGreaterThan(0);
});
});
