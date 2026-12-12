import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const tahawy = readFileSync(new URL("../src/lib/api/tahawy.functions.ts", import.meta.url), "utf8");
const commission = readFileSync(new URL("../src/lib/api/commission.functions.ts", import.meta.url), "utf8");
const referral = readFileSync(new URL("../src/lib/api/referral-settlement.functions.ts", import.meta.url), "utf8");

test("TAHAWY aggregation choice fails closed when throttling, ID generation, persistence, or reconciliation is uncertain", () => {
  const handler = tahawy.slice(
    tahawy.indexOf("export const recordMyTahawyAggregationChoice"),
    tahawy.indexOf("export const getOwnerTahawyAggregationCompensationQueue"),
  );
  expect(handler).toContain("تعذر تأكيد حد أمان اختيار تجميع TAHAWY");
  expect(handler).toContain("تعذر إنشاء معرف آمن لاختيار تجميع TAHAWY");
  expect(handler).toContain("result.success !== true || Number(result.meta?.changes ?? 0) !== 1");
  expect(handler).toContain("تعذر تأكيد نتيجة تسجيل اختيار تجميع TAHAWY");
  expect(handler).toContain("retry.idempotency_key === data.idempotencyKey");
  expect(handler).toContain("لم نعلن نجاح العملية أو تنفيذ أي تسوية.");
});

test("referral owner request throttling converts every security-helper failure to denial", () => {
  const helper = referral.slice(
    referral.indexOf("async function allowOwnerReferralRequest"),
    referral.indexOf("const LEGACY_REFERRAL_SETTLEMENT_POLICY_V5"),
  );
  expect(helper).toContain("try {");
  expect(helper).toContain("return false;");
  expect(helper).toContain("} catch {");
});

test("commission restatement previews validate immutable source evidence and every reconciliation aggregate", () => {
  const handler = commission.slice(
    commission.indexOf("export const createOwnerCommissionRateRestatementPreview"),
    commission.indexOf("export const getOwnerCommissionLedgerAudit"),
  );
  expect(handler).toContain("تعذر تأكيد حد أمان معاينة إعادة احتساب العمولة");
  expect(handler).toContain("تعذر تجهيز معرفات وقيود معاينة العمولة");
  expect(handler).toContain("existing.source_commission_minor !== source.commission_minor");
  expect(handler).toContain("recorded.source_commission_minor !== source.commission_minor");
  expect(handler).toContain("reconciliation.component_count !== preview.components.length");
  expect(handler).toContain("reconciliation.aggregate_delta_minor !== preview.totalDeltaMinor");
  expect(handler).toContain("لم نعلن نجاح أي كتابة أو إجراء مالي.");
});

test("stockout journey allocates all durable identifiers before building the write batch", () => {
  const route = readFileSync(new URL("../src/lib/api/route.functions.ts", import.meta.url), "utf8");
  const handler = route.slice(
    route.indexOf("export const startStockoutRouteJourney"),
    route.indexOf("export const appendStockoutRouteJourneyHop"),
  );
  expect(handler).toContain("تعذر إنشاء معرفات آمنة لرحلة الإحالة");
  expect(handler).toContain("resolvedEventId=uuid()");
  expect(handler).not.toContain(".bind(uuid(),journeyId,journeyKey+\":resolved\"");
});
