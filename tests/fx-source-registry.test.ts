import { describe, expect, test } from "bun:test";
import { isApprovedFxSource, isEligibleFxSource } from "../src/lib/commerce/fx-source-registry";

describe("FX source allowlist", () => {
  const approved = new Set(["provider-a", "gold-reference:provider-b"]);

  test("accepts exact server-allowlisted source identifiers", () => {
    expect(isApprovedFxSource("provider-a", approved)).toBe(true);
    expect(isEligibleFxSource("gold-reference:provider-b", approved)).toBe(true);
  });

  test("rejects caller-invented, case-changed, and whitespace-padded identifiers", () => {
    expect(isApprovedFxSource("unlisted-provider", approved)).toBe(false);
    expect(isApprovedFxSource("Provider-A", approved)).toBe(false);
    expect(isApprovedFxSource(" provider-a", approved)).toBe(false);
    expect(isApprovedFxSource("provider-a ", approved)).toBe(false);
  });

  test("rejects missing, non-string, and empty registry inputs", () => {
    expect(isApprovedFxSource("", approved)).toBe(false);
    expect(isApprovedFxSource("   ", approved)).toBe(false);
    expect(isApprovedFxSource(null, approved)).toBe(false);
    expect(isApprovedFxSource(7, approved)).toBe(false);
    expect(isApprovedFxSource("provider-a", new Set())).toBe(false);
  });

  test("does not silently normalize source labels", () => {
    const registry = new Set(["provider-a"]);
    expect(isApprovedFxSource("PROVIDER-A", registry)).toBe(false);
    expect(isApprovedFxSource("provider-a", registry)).toBe(true);
  });
});
