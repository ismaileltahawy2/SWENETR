import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("orders reject soft-deleted products both at lookup and stock-decrement time", () => {
  expect(api).toContain('FROM products WHERE id=? AND deleted_at IS NULL');
  expect(api).toContain('product.status !== "active"');
  expect(api).toContain("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=?");
  expect(api).toContain('!product.owner_id');
});
