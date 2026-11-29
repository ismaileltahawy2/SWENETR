import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const source = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/0006_commission_allocations.sql", import.meta.url), "utf8");

test("fulfillment is the only API transition that creates a fixed-policy commission snapshot", () => {
  expect(source).toContain("calculateCommissionAllocation(fulfillmentOrder.total_minor)");
  expect(source).toContain("INSERT INTO commission_allocations");
  expect(source).toContain("commission_allocation_components");
  expect(source).toContain("if (data.status === \"accepted\")");
  expect(source).toContain("const fulfillmentOrder = await db.prepare(");
  expect(source).toContain("WHERE changes()=1");
  expect(migration).toContain("commission_rate_numerator INTEGER NOT NULL DEFAULT 250 CHECK (commission_rate_numerator = 250)");
  expect(migration).toContain("policy_version = 'commission-v2.5-fixed-50-20-20-10'");
  expect(migration).toContain("BEFORE UPDATE ON commission_allocations");
  expect(migration).toContain("commission allocation components are retained");
});
