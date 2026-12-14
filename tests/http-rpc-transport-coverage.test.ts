import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const httpRpcHarness = readFileSync(
  new URL("../scripts/test-http-rpc-security.mjs", import.meta.url),
  "utf8",
);
const transportVerifier = readFileSync(
  new URL("../scripts/verify-server-function-transport.mjs", import.meta.url),
  "utf8",
);

test("built transport verification covers every server function exercised by HTTP/RPC security", () => {
  const exercised = [...new Set(
    [...httpRpcHarness.matchAll(/findRpcId\("([^"]+)"/g)].map((match) => match[1]),
  )].sort();
  const targetBlock = transportVerifier.match(/const targetFunctions = \[([\s\S]*?)\];/)?.[1];
  expect(targetBlock).toBeDefined();
  const verified = [...(targetBlock?.matchAll(/"([^"]+)"/g) ?? [])].map((match) => match[1]);
  expect(new Set(verified).size).toBe(verified.length);
  expect(exercised.filter((name) => !verified.includes(name))).toEqual([]);
});
