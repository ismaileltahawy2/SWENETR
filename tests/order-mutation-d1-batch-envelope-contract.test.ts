import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const acceptance = readFileSync(new URL("../src/lib/api/order-acceptance.functions.ts", import.meta.url), "utf8");
const cancellation = readFileSync(new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url), "utf8");
const partialCancellation = readFileSync(new URL("../src/lib/api/order-partial-cancellation.functions.ts", import.meta.url), "utf8");
const budgetSurplus = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
const tahawy = readFileSync(new URL("../src/lib/api/tahawy.functions.ts", import.meta.url), "utf8");
const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");

test("merchant acceptance confirms every atomic D1 result before success", () => {
  expect(acceptance).toContain("results.length !== 3");
  expect(acceptance).toContain("results.some(result => result.success !== true)");
  expect(acceptance).toContain("Number(results[0]?.meta?.changes ?? 0) !== 1");
  expect(acceptance).toContain("Number(results[1]?.meta?.changes ?? 0) !== 1");
  expect(acceptance).toContain("Number(results[2]?.meta?.changes ?? 0) !== 0");
});

test("merchant cancellation confirms its complete six-statement D1 batch", () => {
  expect(cancellation).toContain("results.length !== 6");
  expect(cancellation).toContain("results.some(result => result.success !== true)");
  expect(cancellation).toContain("Number(results[0]?.meta?.changes ?? 0) !== 1");
  expect(cancellation).toContain("Number(results[1]?.meta?.changes ?? 0) !== 1");
  expect(cancellation).toContain("Number(results[2]?.meta?.changes ?? 0) !== 1");
  expect(cancellation).toContain("Number(results[5]?.meta?.changes ?? 0) !== 0");
});

test("partial cancellation confirms all six writes and rollback sentinels", () => {
  expect(partialCancellation).toContain("results.length !== 6");
  expect(partialCancellation).toContain("results.some(result => result.success !== true)");
  for (const [index, changes] of [[0,1],[1,0],[2,1],[3,0],[4,1],[5,0]] as const) {
    expect(partialCancellation).toContain(`Number(results[${index}]?.meta?.changes ?? 0) !== ${changes}`);
  }
});

test("Budget Surplus request replay requires its actor-bound requested event", () => {
  expect(budgetSurplus).toContain("budget surplus correction request batch was not fully confirmed");
  expect(budgetSurplus).toContain("results.length !== 2");
  expect(budgetSurplus).toContain("re.event_type='requested'");
  expect(budgetSurplus).toContain("re.actor_user_id=c.requester_user_id");
  expect((budgetSurplus.match(/re.event_type='requested'/g) ?? []).length).toBe(2);
  expect(budgetSurplus).toContain("Number(results[0]?.meta?.changes ?? 0) !== 1");
  expect(budgetSurplus).toContain("Number(results[1]?.meta?.changes ?? 0) !== 1");
});

test("TAHAWY compensation request requires confirmed reads, both writes, and opened-event replay proof", () => {
  expect(tahawy).toContain("existing.success !== true || !Array.isArray(existing.results)");
  expect(tahawy).toContain("TAHAWY compensation request batch was not fully confirmed");
  expect(tahawy).toContain("results.length !== 2");
  expect(tahawy).toContain("e.sequence=1 AND e.event_type='opened'");
  expect(tahawy).toContain("e.actor_user_id=c.requester_user_id");
  expect(tahawy).toContain("Number(results[0]?.meta?.changes ?? 0) !== 1");
  expect(tahawy).toContain("Number(results[1]?.meta?.changes ?? 0) !== 1");
});

test("TAHAWY compensation approval confirms reversal and every expected return write", () => {
  expect(tahawy).toContain("TAHAWY compensation approval batch was not fully confirmed");
  expect(tahawy).toContain("results.length !== statements.length");
  expect(tahawy).toContain("results.some(result => result.success !== true)");
  expect(tahawy).toContain("results.some(result => Number(result.meta?.changes ?? 0) !== 1)");
  expect(tahawy).toContain("existingApproval.amount_minor > 0 ? 2 : 1");
  expect(tahawy).toContain("source.amountMinor > 0 ? 2 : 1");
  expect(tahawy).toContain("if (!reversal)");
});

test("order fulfillment validates complete activation and fulfillment D1 result envelopes", () => {
  expect(fulfillment).toContain("activationResults.length !== 2");
  expect(fulfillment).toContain("activationResults.some(result => result.success !== true)");
  expect(fulfillment).toContain("Number(activationResults[0]?.meta?.changes ?? 0) !== 1");
  expect(fulfillment).toContain("Number(activationResults[1]?.meta?.changes ?? 0) !== 1");
  expect(fulfillment).toContain("results.length !== statements.length");
  expect(fulfillment).toContain("results.some(result => result.success !== true)");
});

test("Budget Surplus owner approval confirms all four reversal and audit writes", () => {
  expect(budgetSurplus).toContain("Budget Surplus correction approval batch was not fully confirmed");
  expect(budgetSurplus).toContain("results.length !== 4");
  expect(budgetSurplus).toContain("results.some(result => result.success !== true)");
  expect(budgetSurplus).toContain("results.some(result => Number(result.meta?.changes ?? 0) !== 1)");
});
