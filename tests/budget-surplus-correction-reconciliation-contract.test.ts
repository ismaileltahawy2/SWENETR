import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
const httpRpcHarness = readFileSync(new URL("../scripts/test-http-rpc-security.mjs", import.meta.url), "utf8");

test("Seroval primitive constants preserve null, undefined, booleans, and numeric sentinels", () => {
  expect(httpRpcHarness).toContain("case 0: return null;");
  expect(httpRpcHarness).toContain("case 1: return undefined;");
  expect(httpRpcHarness).toContain("case 2: return true;");
  expect(httpRpcHarness).toContain("case 3: return false;");
  expect(httpRpcHarness).toContain("case 4: return -0;");
  expect(httpRpcHarness).toContain("case 5: return Infinity;");
  expect(httpRpcHarness).toContain("case 6: return -Infinity;");
  expect(httpRpcHarness).toContain("case 7: return NaN;");
});

test("HTTP/RPC success assertions exclude returned business denials", () => {
  expect(httpRpcHarness).toContain("function isSuccessfulServerFunctionResult(result)");
  expect(httpRpcHarness).toContain("result?.okValue?.v?.ok !== false");
});

test("HTTP/RPC rejection assertions accept either transport errors or returned business denials", () => {
  expect(httpRpcHarness).toContain("function isRejectedServerFunctionResult(result)");
  expect(httpRpcHarness).toContain("result?.okValue?.s === 3");
  expect(httpRpcHarness).toContain("result?.okValue?.v?.ok === false");
  expect(httpRpcHarness).toContain("x.okValue?.v?.ok === true");
});

test("owner-only read RPCs assert controlled business denials rather than transport failures", () => {
  expect(httpRpcHarness).toContain("function isControlledBusinessDenial(result)");
  expect(httpRpcHarness).toContain("isControlledBusinessDenial(nonOwnerLedgerRead)");
  expect(httpRpcHarness).toContain("isControlledBusinessDenial(unauthenticatedLedgerRead)");
  expect(httpRpcHarness).toContain("isControlledBusinessDenial(expiredSessionLedgerRead)");
  expect(httpRpcHarness).toContain("isControlledBusinessDenial(nonOwnerLegacyGap)");
  expect(httpRpcHarness).toContain("isControlledBusinessDenial(nonOwnerBatchPreview)");
});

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

test("HTTP/RPC correction idempotency fixtures satisfy the API UUID validator", () => {
  const keys = [
    "d60c6f60-a1f4-4d44-8162-ae9180716d54",
    "e71d7071-b205-4e55-9273-bf0291827e65",
    "f82e8182-c316-4f66-a384-c01392838f76",
    "091f9293-d427-4077-8495-d124a9498f87",
  ];
  const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  for (const key of keys) {
    expect(uuidV4.test(key)).toBe(true);
    expect(httpRpcHarness).toContain(key);
  }
});
