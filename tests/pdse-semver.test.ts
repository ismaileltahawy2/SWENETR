import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { isSemanticVersion } from "../scripts/pdse-semver.mjs";

const manifestSchema = JSON.parse(readFileSync(
  new URL("../schemas/change-manifest.schema.json", import.meta.url), "utf8",
));
const consumerMapSchema = JSON.parse(readFileSync(
  new URL("../schemas/pdse-contract-consumer-map.schema.json", import.meta.url), "utf8",
));

function schemaVersionPatterns() {
  return [
    manifestSchema.properties.contracts.items.properties.version.pattern,
    consumerMapSchema.properties.version.pattern,
    consumerMapSchema.properties.consumers.items.properties.required_contracts.items.properties.version.pattern,
  ].map((pattern) => new RegExp(pattern));
}

describe("PDSE shared semantic version validator", () => {
  test("accepts three-part numeric versions including zero", () => {
    for (const version of ["0.0.0", "0.1.0", "1.0.0", "12.34.56"]) {
      expect(isSemanticVersion(version)).toBe(true);
    }
  });

  test("rejects missing components, non-numeric components, and leading zeroes", () => {
    for (const version of ["", "1", "1.0", "1.0.0.0", "1.x.0", "01.0.0", "1.01.0", "1.0.01", " 1.0.0"]) {
      expect(isSemanticVersion(version)).toBe(false);
    }
  });

  test("rejects non-string values", () => {
    for (const value of [null, undefined, 1, {}, []]) {
      expect(isSemanticVersion(value)).toBe(false);
    }
  });

  test("keeps JSON Schema version patterns aligned with the shared runtime validator", () => {
    const patterns = schemaVersionPatterns();
    const valid = ["0.0.0", "0.1.0", "1.0.0", "12.34.56"];
    const invalid = ["", "1", "1.0", "1.0.0.0", "1.x.0", "01.0.0", "1.01.0", "1.0.01"];

    for (const pattern of patterns) {
      for (const version of valid) expect(pattern.test(version)).toBe(true);
      for (const version of invalid) expect(pattern.test(version)).toBe(false);
    }
    for (const version of [...valid, ...invalid]) {
      expect(isSemanticVersion(version)).toBe(valid.includes(version));
    }
  });
});
