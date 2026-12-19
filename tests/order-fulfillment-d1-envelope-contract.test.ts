import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const source = readFileSync(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
  "utf8",
);

test("fulfillment accepts only exact one-row changes for every required vault, order, route and evidence write", () => {
  const start = source.indexOf("const guardIndex=statements.length;");
  const end = source.indexOf("try{results=await db.batch(statements as never);}", start);
  const batchCheckStart = source.indexOf("const requiredChangeIndexes=", end);
  const batchCheckEnd = source.indexOf("if(batchResultInvalid){", batchCheckStart);
  const check = source.slice(batchCheckStart, batchCheckEnd);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(batchCheckStart).toBeGreaterThan(end);
  expect(batchCheckEnd).toBeGreaterThan(batchCheckStart);
  expect(check).toContain("const requiredChangeIndexes=[0,1,fulfilledEventIndex,guardIndex,");
  expect(check).toContain("...(routeEvidenceIndex>=0?[routeEvidenceIndex,routeSessionIndex,routeEventIndex]:[])");
  expect(check).toContain("Array.from({length:horizontalEligibilityCount}");
  expect(check).toContain("...(v4CommitIndex>=0?[v4CommitIndex]:[])");
  expect(check).toContain("...(v4TahawyCommitIndex>=0?[v4TahawyCommitIndex]:[])");
  expect(check).toContain("results.some(result => result.success !== true)");
  expect(check).toContain("requiredChangeIndexes.some(index => { const changes=Number(results[index]?.meta?.changes ?? Number.NaN); return index===0 ? changes<1 : changes!==1; })");
  expect(check).toContain("failedBatchResults");
});
