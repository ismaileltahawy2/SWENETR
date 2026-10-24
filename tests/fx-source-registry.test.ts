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

  test("accepts a valid ReadonlySet implementation without requiring native Set identity", () => {
    const registry: ReadonlySet<string> = {
      size: 1,
      has: (value) => value === "provider-a",
      forEach: () => undefined,
      entries: function* () { yield ["provider-a", "provider-a"] as [string, string]; },
      keys: function* () { yield "provider-a"; },
      values: function* () { yield "provider-a"; },
      [Symbol.iterator]: function* () { yield "provider-a"; },
    };
    expect(isApprovedFxSource("provider-a", registry)).toBe(true);
    expect(isApprovedFxSource("unlisted-provider", registry)).toBe(false);
  });

  test("rejects malformed runtime registry objects", () => {
    expect(isApprovedFxSource("provider-a", null as unknown as ReadonlySet<string>)).toBe(false);
    expect(isApprovedFxSource("provider-a", { size: 1 } as unknown as ReadonlySet<string>)).toBe(false);
    expect(isApprovedFxSource("provider-a", { size: 0, has: () => true } as unknown as ReadonlySet<string>)).toBe(false);
  });

  test("rejects truthy non-boolean membership results at runtime", () => {
    const malformed = {
      size: 1,
      has: () => "false",
    } as unknown as ReadonlySet<string>;
    expect(isApprovedFxSource("provider-a", malformed)).toBe(false);
  });

  test("fails closed when registry accessors or membership checks throw", () => {
    const throwingHas = {
      size: 1,
      has: () => { throw new Error("registry unavailable"); },
    } as unknown as ReadonlySet<string>;
    const throwingSize = Object.defineProperty({ has: () => true }, "size", {
      get() { throw new Error("registry unavailable"); },
    }) as unknown as ReadonlySet<string>;

    expect(isApprovedFxSource("provider-a", throwingHas)).toBe(false);
    expect(isApprovedFxSource("provider-a", throwingSize)).toBe(false);
  });

  test("does not silently normalize source labels", () => {
    const registry = new Set(["provider-a"]);
    expect(isApprovedFxSource("PROVIDER-A", registry)).toBe(false);
    expect(isApprovedFxSource("provider-a", registry)).toBe(true);
  });
});
