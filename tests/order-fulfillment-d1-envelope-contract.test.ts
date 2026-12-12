import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const source = readFileSync(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
  "utf8",
);

test("fulfillment accepts only exact one-row changes for every required vault, order, route and evidence write", () => {
  const start = source.indexOf("const guardIndex=statements.length;");
  const end = source.indexOf("try{results=await db.batch(statements as never);}", start);
  const batchCheckStart = source.indexOf("if(!Array.isArray(results)", end);
  const batchCheckEnd = source.indexOf("try {", batchCheckStart);
  const check = source.slice(batchCheckStart, batchCheckEnd);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(batchCheckStart).toBeGreaterThan(end);
  expect(batchCheckEnd).toBeGreaterThan(batchCheckStart);
  expect(check).toContain("[0,1,fulfilledEventIndex,guardIndex].some(index => Number(results[index]?.meta?.changes ?? Number.NaN) !== 1)");
  expect(check).toContain("[routeEvidenceIndex,routeSessionIndex,routeEventIndex].some(index => Number(results[index]?.meta?.changes ?? Number.NaN) !== 1)");
  expect(check).toContain("Number(result?.meta?.changes ?? Number.NaN) !== 1");
  expect(check).toContain("Number(results[v4CommitIndex]?.meta?.changes ?? Number.NaN) !== 1");
  expect(check).toContain("Number(results[v4TahawyCommitIndex]?.meta?.changes ?? Number.NaN) !== 1");
  expect(check).not.toContain("!results[");
});
