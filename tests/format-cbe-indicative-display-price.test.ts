import { describe, expect, test } from "bun:test";
import { formatCbeIndicativeDisplayPrice } from "../src/lib/commerce/format-cbe-indicative-display-price";

describe("CBE indicative display price formatting", () => {
  test("uses the pinned CLDR-49 fraction digits for USD, JPY and KWD", () => {
    expect(formatCbeIndicativeDisplayPrice(12_345, "USD", "en-US")).toBe("$123.45");
    expect(formatCbeIndicativeDisplayPrice(123, "JPY", "en-US")).toBe("¥123");
    expect(formatCbeIndicativeDisplayPrice(12_345, "KWD", "en-US")).toContain("12.345");
  });

  test("preserves the exact minor-unit fraction for large safe integers", () => {
    expect(formatCbeIndicativeDisplayPrice(Number.MAX_SAFE_INTEGER, "USD", "en-US")?.endsWith(".91"))
      .toBe(true);
  });

  test("rejects unsupported currencies and unsafe amounts", () => {
    expect(formatCbeIndicativeDisplayPrice(12_345, "XXX", "en-US")).toBeNull();
    expect(formatCbeIndicativeDisplayPrice(Number.MAX_SAFE_INTEGER + 1, "USD", "en-US")).toBeNull();
    expect(formatCbeIndicativeDisplayPrice(-1, "USD", "en-US")).toBeNull();
  });
});
