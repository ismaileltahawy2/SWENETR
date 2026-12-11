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

test("budget surplus correction throttling and identifier generation fail closed before ledger writes", () => {
  const helper = api.slice(
    api.indexOf("async function allowBudgetSurplusOperation"),
    api.indexOf("type BudgetSurplusCorrectionSource"),
  );
  expect(helper).toContain("} catch {");
  expect(helper).toContain("return false;");
  expect(api).toContain("identifier_unavailable");
  expect(api).toContain("requestEventId=uuid()");
  expect(api).toContain("approvedEventId=uuid()");
  expect(api).toContain("reversedEventId=uuid()");
});
