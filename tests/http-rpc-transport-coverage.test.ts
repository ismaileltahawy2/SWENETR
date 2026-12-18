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
test("HTTP/RPC currency fixture enrichment rejects partial snapshots and malformed VALUES tuples", () => {
  const start = httpRpcHarness.indexOf("function addApprovedCurrencySnapshotToProductInserts");
  const end = httpRpcHarness.indexOf("\nfunction addVerifiedCustomerIdentityToOrderInserts", start);
  const helper = httpRpcHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(helper).toContain("precisionCount !== definitionCount");
  expect(helper).toContain("precisionCount > 1 || definitionCount > 1");
  expect(helper).toContain("currency snapshot columns must appear together exactly once");
  expect(helper).toContain("tupleValues.length !== columnNames.length");
  expect(helper).toContain("column/value count mismatch before currency snapshot injection");
  expect(helper).toContain("!/^[A-Z]{3}$/.test(currencyCode)");
  expect(helper).toContain("tupleCount === 0");
  expect(helper).toContain("d.approval_status='approved'");
  expect(helper).toContain("JOIN currency_definition_versions d ON d.id=c.definition_version_id");
  expect(helper).toContain("typeof currencyCode !== \"string\" || !/^[A-Z]{3}$/.test(currencyCode)");
  expect(helper).toContain("Could not parse product/order fixture columns for currency snapshot preflight");
  expect(helper).toContain("Could not parse product/order fixture VALUES tuple");
});

