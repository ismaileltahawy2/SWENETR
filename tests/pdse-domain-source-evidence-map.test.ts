import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { verifyPdseDomainSourceEvidenceMap } from "../scripts/verify-pdse-domain-source-evidence-map.mjs";

const map = JSON.parse(readFileSync(new URL("../schemas/pdse-domain-source-evidence-map.json", import.meta.url), "utf8"));

describe("PDSE domain source evidence map", () => {
  test("verifies the checked-in 13-layer map against exact repository blob snapshots", () => {
    expect(map.layers).toHaveLength(13);
    expect(map.files.length).toBeGreaterThanOrEqual(20);
    expect(map.files.find((file) => file.file_id === "ARTIFACT-ISO4217-LIST-ONE-CANDIDATE")).toMatchObject({
      path: "data/reference/iso-4217/list-one.xml",
      git_blob_sha: "1b8df1bec436592b955286d4e39c72518be9e444",
      evidence_kind: "reference_artifact_candidate",
    });
    expect(map.files.find((file) => file.file_id === "ARTIFACT-CLDR49-CURRENCY-DATA")).toMatchObject({
      path: "data/reference/cldr-49/currencyData.json",
      git_blob_sha: "3f66e0733c578ddea370fdcd2829263f31b40dfc",
      evidence_kind: "reference_artifact_candidate",
    });
    expect(map.files.find((file) => file.file_id === "SRC-CLDR49-CURRENCY-VALIDATOR")).toMatchObject({
      path: "scripts/validate-cldr49-currency-data.py",
      evidence_kind: "implementation_source",
    });
    expect(verifyPdseDomainSourceEvidenceMap(map)).toEqual([]);
  });

  test("rejects source-file drift from the audited blob snapshot", () => {
    const tampered = structuredClone(map);
    tampered.files.find((file) => file.file_id === "SRC-COMMERCE-API").git_blob_sha =
      "0000000000000000000000000000000000000000";
    expect(verifyPdseDomainSourceEvidenceMap(tampered)).toContain(
      "file SRC-COMMERCE-API source blob has drifted from the audited snapshot",
    );
  });

  test("rejects unsupported ownership claims and non-reciprocal layer mappings", () => {
    const tampered = structuredClone(map);
    tampered.policy.ownership_authorized = true;
    tampered.layers.find((layer) => layer.layer_id === "L3").source_file_ids = [];
    const errors = verifyPdseDomainSourceEvidenceMap(tampered);
    expect(errors).toContain("Domain source evidence map must remain read-only and non-authoritative");
    expect(errors).toContain(
      "file SRC-CURRENCY-CONVERSION is not reciprocally assigned to layer L3",
    );
  });

  test("rejects traversal paths before attempting to read outside the repository", () => {
    const tampered = structuredClone(map);
    tampered.files[0].path = "../outside.ts";
    expect(verifyPdseDomainSourceEvidenceMap(tampered)).toContain(
      `file ${tampered.files[0].file_id} has an invalid or duplicate repository path`,
    );
  });
});
