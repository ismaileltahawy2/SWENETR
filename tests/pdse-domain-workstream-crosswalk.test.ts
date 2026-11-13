import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPdseDomainWorkstreamProjection,
  verifyPdseDomainWorkstreamCrosswalk,
} from "../scripts/verify-pdse-domain-workstream-crosswalk.mjs";
import crosswalk from "../schemas/pdse-domain-workstream-crosswalk.json" with { type: "json" };

test("evidence-gated crosswalk validates all 13 architecture layers", () => {
  assert.deepEqual(verifyPdseDomainWorkstreamCrosswalk(crosswalk), []);
  assert.equal(crosswalk.mappings.length, 13);
});

test("projection exposes confirmed ownership and leaves unresolved candidates non-binding", () => {
  const projection = buildPdseDomainWorkstreamProjection(crosswalk);
  assert.deepEqual(projection.find((item) => item.layer_id === "L0").required_workstreams, ["GOV"]);
  const unresolved = projection.find((item) => item.layer_id === "L3");
  assert.deepEqual(unresolved.required_workstreams, []);
  assert.deepEqual(unresolved.candidate_workstreams, ["DB", "FIN"]);
  assert.equal(unresolved.scheduling_effect, "none_requires_decision");
});

test("crosswalk rejects a candidate mapping promoted without evidence review", () => {
  const invalid = structuredClone(crosswalk);
  invalid.mappings.find((item) => item.layer_id === "L3").required_workstreams = ["DB"];
  assert.ok(verifyPdseDomainWorkstreamCrosswalk(invalid).some((error) =>
    error.includes("unresolved mappings cannot impose")
  ));
});

test("crosswalk fails closed if an authorization guard is opened", () => {
  const invalid = structuredClone(crosswalk);
  invalid.policy.execution_authorized = true;
  assert.ok(verifyPdseDomainWorkstreamCrosswalk(invalid).some((error) =>
    error.includes("keep execution, writes and release unauthorized")
  ));
});

test("crosswalk rejects missing layers and duplicate workstream assignments", () => {
  const invalid = structuredClone(crosswalk);
  invalid.mappings.pop();
  assert.ok(verifyPdseDomainWorkstreamCrosswalk(invalid).some((error) =>
    error.includes("exactly the 13 domain layers")
  ));
  const duplicate = structuredClone(crosswalk);
  duplicate.mappings[0].required_workstreams = ["GOV", "GOV"];
  assert.ok(verifyPdseDomainWorkstreamCrosswalk(duplicate).some((error) =>
    error.includes("required_workstreams")
  ));
});
