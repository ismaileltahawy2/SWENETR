import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/lib/api/commission.functions.ts", import.meta.url), "utf8");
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
