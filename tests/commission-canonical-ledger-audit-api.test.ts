import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/lib/api/commission.functions.ts", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../src/routes/developer.tsx", import.meta.url), "utf8");
const audit = source.slice(source.indexOf("export const getOwnerCommissionLedgerAudit"));

test("canonical commission ledger audit is owner-only and reads the single append-only source of truth", () => {
  expect(audit).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(audit).toContain("FROM commission_ledger_entries");
  expect(audit).toContain('sourceOfTruth: "commission_ledger_entries"');
  expect(audit).toContain("source_table,source_id,order_id,line_id");
  expect(audit).toContain("account_code,component");
  expect(audit).toContain("unit_domain");
  expect(audit).toContain("source_currency");
  expect(audit).toContain("source_amount_minor");
  expect(audit).toContain("source_sha256");
  expect(audit).toContain("idempotency_key");
});

test("canonical ledger audit keeps cash and TAHAWY units separate and performs no financial writes", () => {
  expect(audit).toContain('unitDomainsSeparated: true as const');
  expect(audit).toContain("fxApplied: false as const");
  expect(audit).toContain("settlementOrPayoutPerformed: false as const");
  expect(audit).not.toContain("INSERT INTO");
  expect(audit).not.toContain("UPDATE ");
  expect(audit).not.toContain("DELETE FROM");
});

test("owner dashboard renders the canonical journal with separate cash and TAHAWY source contexts", () => {
  expect(dashboard).toContain("getOwnerCommissionLedgerAudit({ data: { limit: 200 } })");
  expect(dashboard).toContain("commissionLedgerAudit.entries.map");
  expect(dashboard).toContain('entry.unit_domain === "currency_minor"');
  expect(dashboard).toContain("entry.source_currency");
  expect(dashboard).toContain("entry.source_currency_definition_version_id");
  expect(dashboard).toContain("entry.currency_definition_version_id");
  expect(dashboard).toContain("لا يجري هذا العرض تحويل عملة أو تحصيلًا أو صرفًا أو تسوية");
});
