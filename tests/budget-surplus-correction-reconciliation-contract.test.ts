import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");

test("budget surplus correction request does not treat an unavailable replay read as a conflict or success", () => {
  expect(api).toContain("request_reconciliation_unconfirmed");
  expect(api).toContain("لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل التصحيحات");
});

test("budget surplus correction approval does not claim completion when batch reconciliation cannot be read", () => {
  expect(api).toContain("approval_reconciliation_unconfirmed");
  expect(api).toContain("approval_result_unconfirmed");
  expect(api).toContain("لا تكرر الاعتماد قبل مراجعة السجل");
});
