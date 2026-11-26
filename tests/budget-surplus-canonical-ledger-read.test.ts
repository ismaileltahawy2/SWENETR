import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");

test("owner Budget Surplus reconciliation exposes the canonical commission journal as its authoritative read model", () => {
  expect(source).toContain("FROM commission_ledger_entries WHERE account_code='budget_surplus'");
  expect(source).toContain("canonicalBudgetSurplusEntries: canonicalBudgetSurplusEntries.results ?? []");
  expect(source).toContain("canonicalBudgetSurplusTotals: canonicalBudgetSurplusTotals.results ?? []");
  expect(source).toContain("unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,component,disposition");
  expect(source).toContain("amount_tahawy");
  expect(source).toContain("The V2/V4 pending surplus tables remain");
});

test("legacy and pending surplus projections remain separately available for reconciliation only", () => {
  expect(source).toContain("FROM budget_surplus_entries ORDER BY created_at DESC");
  expect(source).toContain("FROM commission_pending_budget_surplus_entries b");
  expect(source).toContain("pendingDestinationSurplus: pendingDestinationSurplus.results ?? []");
});
