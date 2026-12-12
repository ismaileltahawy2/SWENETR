import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../src/routes/developer.tsx", import.meta.url), "utf8");

test("owner Budget Surplus reconciliation exposes the canonical commission journal as its authoritative read model", () => {
  expect(source).toContain("FROM commission_ledger_entries WHERE account_code='budget_surplus'");
  expect(source).toContain("canonicalBudgetSurplusEntries: canonicalBudgetSurplusEntries.results ?? []");
  expect(source).toContain("canonicalBudgetSurplusTotals: canonicalBudgetSurplusTotals.results ?? []");
  expect(source).toContain("unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,component,disposition");
  expect(source).toContain("amount_tahawy");
  expect(source).toContain("The V2/V4 pending surplus tables remain");
});

test("legacy and pending surplus projections remain separately available for reconciliation only", () => {
  expect(source).toContain("FROM budget_surplus_entries ORDER BY created_at DESC");
  expect(source).toContain("FROM commission_pending_budget_surplus_entries b");
  expect(source).toContain("pendingDestinationSurplus: pendingDestinationSurplus.results ?? []");
});



test("owner dashboard renders the canonical surplus journal and labels old pending rows as compatibility data", () => {
  expect(dashboard).toContain("دفتر فائض العمولة الموحد — المصدر المحاسبي المعتمد");
  expect(dashboard).toContain("result.canonicalBudgetSurplusEntries.map");
  expect(dashboard).toContain("عرض توافقـي لاستحقاقات فائض العمولة المعلّقة");
  expect(dashboard).toContain("لا تجمع القيمتين ولا تعدّهما استحقاقين منفصلين");
  expect(dashboard).toContain('entry.unit_domain === "currency_minor"');
});

test("owner Budget Surplus view shows TAHAWY source amount and currency snapshot without converting it", () => {
  expect(dashboard).toContain("entry.source_amount_minor");
  expect(dashboard).toContain("entry.source_currency");
  expect(dashboard).toContain("entry.source_currency_minor_unit_precision");
  expect(dashboard).toContain("entry.source_currency_definition_version_id");
  expect(dashboard).toContain("TAHAWY");
});


test("owner Budget Surplus ledger rejects partial D1 read models before calculating totals or rendering success", () => {
  expect(source).toContain("const ledgerReads = [rows,totals,canonicalBudgetSurplusEntries");
  expect(source).toContain("ledgerReads.some((result) => result.success !== true || !Array.isArray(result.results))");
  expect(source).toContain("أوقفنا عرض دفتر جزئي أو إجماليات غير مكتملة");
  expect(source).toContain("calculateTahawyNetTotals(tahawyNetRows.results)");
});
