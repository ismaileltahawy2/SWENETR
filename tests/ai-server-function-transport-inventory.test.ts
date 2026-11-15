import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const apiSource = readFileSync("src/lib/api/commerce.functions.ts", "utf8");
const transportSource = readFileSync("scripts/verify-server-function-transport.mjs", "utf8");

const registeredServerFunctions = [
  ...apiSource.matchAll(/export const ([A-Za-z0-9_]+)\\s*=\\s*createServerFn/g),
].map((match) => match[1]);

const aiServerFunctions = registeredServerFunctions.filter((name) => name.includes("Ai"));
const targetList = transportSource.match(/const targetFunctions = \\[([\\s\\S]*?)\\];/);
const transportTargets = targetList
  ? [...targetList[1].matchAll(/"([^"]+)"/g)].map((match) => match[1])
  : [];

test("generated transport contract covers every AI server-function export", () => {
  expect(targetList).not.toBeNull();
  expect(aiServerFunctions).toHaveLength(9);
  for (const functionName of aiServerFunctions) {
    expect(transportTargets).toContain(functionName);
  }
});
