import { describe, expect, test } from "bun:test";
import { createServerCommerceReadHandlers } from "../src/lib/ai/server-commerce-read-handlers";

describe("server-owned commerce read handler composition", () => {
  test("exposes exactly the four reviewed read-only specialists in an immutable map", () => {
    const db = { prepare() { throw new Error("handlers must not query during composition"); } };
    const handlers = createServerCommerceReadHandlers(db as never);

    expect(Object.keys(handlers).sort()).toEqual([
      "buyer-support",
      "catalog-guide",
      "merchant-operations",
      "platform-intelligence",
    ]);
    expect(Object.isFrozen(handlers)).toBe(true);
    for (const handler of Object.values(handlers)) expect(typeof handler).toBe("function");
    expect(() => {
      (handlers as Record<string, unknown>)["untrusted-agent"] = () => undefined;
    }).toThrow();
    expect(handlers).not.toHaveProperty("untrusted-agent");
  });

  test("creates request-scoped handlers without retaining a prior database binding", () => {
    const firstDb = { prepare() { throw new Error("first"); } };
    const secondDb = { prepare() { throw new Error("second"); } };
    const first = createServerCommerceReadHandlers(firstDb as never);
    const second = createServerCommerceReadHandlers(secondDb as never);

    expect(first).not.toBe(second);
    expect(first["catalog-guide"]).not.toBe(second["catalog-guide"]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(second)).toBe(true);
  });
});
