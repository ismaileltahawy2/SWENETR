import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const orderApi = readFileSync(
  new URL("../src/lib/api/order.functions.ts", import.meta.url),
  "utf8",
);

test("order placement validates the complete dynamic D1 batch and its final rollback sentinel", () => {
  const start = orderApi.indexOf("export const placeOrder");
  const after = orderApi.indexOf("// Do not infer success from an order row alone", start);
  const handler = orderApi.slice(start, after);
  const batch = handler.indexOf("const results = await db.batch(statements);");
  const expected = handler.indexOf("const expectedChanges = statements.map", batch);
  const lengthCheck = handler.indexOf("results.length !== statements.length", expected);
  const successCheck = handler.indexOf("results.every((result) => result.success === true)", lengthCheck);
  const changesCheck = handler.indexOf("expectedChanges.some((expected,index)", successCheck);
  const reconcile = handler.indexOf("} catch {", changesCheck);
  expect(batch).toBeGreaterThanOrEqual(0);
  expect(expected).toBeGreaterThan(batch);
  expect(lengthCheck).toBeGreaterThan(expected);
  expect(successCheck).toBeGreaterThan(lengthCheck);
  expect(changesCheck).toBeGreaterThan(successCheck);
  expect(reconcile).toBeGreaterThan(changesCheck);
  expect(handler).toContain("index === statements.length - 1 ? 0 : 1");
  expect(handler).toContain("throw new Error(\"order placement D1 batch result envelope mismatch\")");
});
