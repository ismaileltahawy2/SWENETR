import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const source = readFileSync("src/lib/api/commerce.functions.ts", "utf8");

function handler(name: string, nextName: string) {
  const start = source.indexOf(`export const ${name} = createServerFn`);
  const end = source.indexOf(`export const ${nextName} = createServerFn`, start + 1);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("owner and TAHAWY financial read-model boundaries", () => {
  test("Budget Surplus read is owner-only and reads on the primary session", () => {
    const read = handler("getOwnerBudgetSurplusLedger", "updateOwnerProjectShareException");
    expect(read).toContain('requireDb().withSession("first-primary")');
    expect(read).toContain('bindings().SWENETR_OWNER_USER_ID?.trim()');
    expect(read).toContain("canReadBudgetSurplus(actor.id, ownerId)");
    expect(read).toContain("FROM budget_surplus_entries e");
    expect(read).toContain("JOIN commission_allocations a ON a.id=e.allocation_id");
    expect(read).toContain("JOIN orders o ON o.id=a.order_id");
    expect(read).toContain("CAST(e.amount_minor AS TEXT) AS amount_minor_text");
    expect(read).toContain("aggregateBudgetSurplusMinorTotals(totalSourceRows)");
    expect(read).toContain("LIMIT ? OFFSET ?");
    expect(read).toContain("if (pageRows.length < totalPageSize) break;");
    expect(read).not.toContain("SUM(e.amount_minor)");
    expect(read).toContain("LIMIT 500");
    expect(read).toContain("amount_tahawy:string");
    expect(read).toContain("Never SUM it with SQLite numeric casts");
    expect(read).not.toContain("CAST(amount_tahawy AS INTEGER)");
  });

  test("TAHAWY status is account-scoped and fails closed for non-empty legacy books", () => {
    const read = handler("getMyTahawyAggregationLedgerStatus", "recordMyTahawyAggregationChoice");
    expect(read).toContain('requireDb().withSession("first-primary")');
    expect(read).toContain("WHERE account_user_id=?");
    expect(read).toContain(".bind(actor.id).all<");
    expect(read).toContain("if (aggregationEntries.length > 0)");
    expect(read).toContain("يلزم تدقيق السجل قبل عرض الرصيد");
    expect(read).toContain("issuanceEnabled: false as const");
    expect(read).toContain("liveCurrencySettlementEnabled: false as const");
    expect(read).toContain("marketTradingEnabled: false as const");
  });

  test("TAHAWY choice cannot settle live currency and derives source facts server-side", () => {
    const write = handler("recordMyTahawyAggregationChoice", "createStockoutReferral");
    expect(write).toContain('actor.role !== "merchant"');
    expect(write).toContain('data.routeChoice === "direct_live_currency"');
    expect(write).toContain("لم يُسجل أي اختيار أو تحويل");
    expect(write).toContain("sourceEntitlementId");
    expect(write).toContain("amount_tahawy");
    expect(write).toContain("CAST(r.amount_minor AS TEXT)");
    expect(write).not.toContain("data.amountTahawy");
    expect(write).not.toContain("data.amountMinor");
    expect(write).toContain("issuanceEnabled: false as const");
    expect(write).toContain("liveCurrencySettlementEnabled: false as const");
  });
});
