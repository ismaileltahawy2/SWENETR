import { describe, expect, test } from "bun:test";
import { isSemanticVersion } from "../scripts/pdse-semver.mjs";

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
});
