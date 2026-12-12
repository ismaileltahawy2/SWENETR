import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commission.functions.ts", import.meta.url), "utf8");
const endpoint = api.slice(api.indexOf("export const getOwnerPendingReferralV4CanonicalAudit"));
const dashboard = readFileSync(new URL("../src/routes/developer.tsx", import.meta.url), "utf8");

test("V4 canonical reconciliation is owner-only and reads both immutable unit domains", () => {
  expect(endpoint).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(endpoint).toContain("FROM commission_pending_referral_v4_plans");
  expect(endpoint).toContain("FROM commission_pending_referral_v4_lines");
  expect(endpoint).toContain("FROM commission_pending_destination_lines");
  expect(endpoint).toContain("FROM commission_pending_referral_v4_tahawy_plans");
  expect(endpoint).toContain("FROM commission_pending_referral_v4_tahawy_lines");
  expect(endpoint).toContain("FROM commission_pending_tahawy_lines");
  expect(endpoint).toContain("nonReferralCurrencySourceIds");
  expect(endpoint).toContain("nonReferralTahawyJournalSourceIds");
  expect(endpoint).toContain("idempotency_key");
  expect(endpoint).toContain("CAST(p.vertical_pool_minor AS TEXT)");
  expect(endpoint).toContain("CAST(p.horizontal_pool_minor AS TEXT)");
  expect(endpoint).toContain("committed_vertical_pool");
  expect(endpoint).toContain("committed_horizontal_pool");
  expect(endpoint).toContain("FROM commission_ledger_entries AS entry");
  expect(endpoint).toContain("WHERE entry.order_id=?");
  expect(endpoint).toContain("SELECT id AS source_id,id AS line_id");
  expect(endpoint).toContain("SELECT vault_id || ':tahawy:line:' || id AS source_id,id AS line_id");
  expect(endpoint).toContain("entry.source_id=source_identity.source_id");
  expect(endpoint).toContain("entry.line_id=source_identity.line_id");
  expect(endpoint).toContain("auditPendingReferralV4CanonicalProjection");
});

test("V4 canonical reconciliation is read-only and cannot post, release, settle, or pay", () => {
  expect(endpoint).toContain("ledgerRowsInserted:false as const");
  expect(endpoint).toContain("reservesChanged:false as const");
  expect(endpoint).toContain("settlementOrPayoutPerformed:false as const");
  expect(endpoint).not.toContain("INSERT INTO");
  expect(endpoint).not.toContain("UPDATE ");
  expect(endpoint).not.toContain("DELETE FROM");
  expect(endpoint).toContain("sourceOfTruth:\"commission_ledger_entries\" as const");
});

test("V4 reconciliation fails closed on missing or ambiguous source commits and plans", () => {
  expect(endpoint).toContain("vaultRows.results.length !== 1");
  expect(endpoint).toContain("destinationCommits.length !== 1");
  expect(endpoint).toContain("currencyPlans.length !== 1");
  expect(endpoint).toContain("tahawyPlans.length !== 1");
  expect(endpoint).toContain("v4_plan_or_source_commit_missing_or_ambiguous");
});

test("V4 reconciliation fails closed when any D1 source read is unconfirmed", () => {
  expect(endpoint).toContain("vaultRows.success !== true");
  expect(endpoint).toContain("readResults.some((result) => result.success !== true || !Array.isArray(result.results))");
  expect(endpoint).toContain('reason:"commission_audit_read_unconfirmed" as const');
  expect(endpoint).not.toContain("destinationCommitRows.results ?? []");
  expect(endpoint).not.toContain("currencyV4Rows.results ?? []");
  expect(endpoint).not.toContain("journalRows.results ?? []");
});

test("commission restatement and ledger list endpoints reject unconfirmed D1 reads", () => {
  const restatement = api.slice(api.indexOf("export const getOwnerCommissionRateRestatementBatchPreview"));
  const ledger = api.slice(api.indexOf("export const getOwnerCommissionLedgerAudit"));
  expect(restatement).toContain("rows.success !== true || !Array.isArray(rows.results)");
  expect(restatement).toContain("!Number.isSafeInteger(count.total_count)");
  expect(restatement).not.toContain("rows.results ?? []");
  expect(ledger).toContain("entries.success !== true || !Array.isArray(entries.results)");
  expect(ledger).not.toContain("entries.results ?? []");
});

test("owner dashboard exposes the read-only V4 reconciliation result and both unit-domain counts", () => {
  expect(dashboard).toContain("getOwnerPendingReferralV4CanonicalAudit");
  expect(dashboard).toContain("v4AuditOrderId");
  expect(dashboard).toContain("currencyV4Lines");
  expect(dashboard).toContain("tahawyV4Lines");
  expect(dashboard).toContain("فحص مطابقة V4");
  expect(dashboard).toContain("لا ينشئ قيودًا ولا يغيّر الاحتياطيات أو حالة الأموال");
});


test("V4 canonical audit converts thrown identity, database, and D1 read exceptions into a fail-closed result", () => {
  expect(endpoint).toContain(".handler(async ({ data }) => {");
  expect(endpoint).toContain("    try {");
  expect(endpoint.indexOf("    try {")).toBeLessThan(endpoint.indexOf("const actor = await currentUser()"));
  expect(endpoint.indexOf("} catch {")).toBeGreaterThan(endpoint.indexOf("const actor = await currentUser()"));
  expect(endpoint).toContain("setPrivateNoStore();");
  expect(endpoint).toContain('reason:"commission_audit_read_unconfirmed" as const');
  expect(endpoint).toContain("catch {");
  expect(endpoint).toContain("readOnly:true as const");
  expect(endpoint).toContain("settlementOrPayoutPerformed:false as const");
});


test("V4 canonical audit fetches journal rows by immutable V4 projection identity even when order_id is damaged", () => {
  expect(endpoint).toContain("FROM commission_pending_referral_v4_lines");
  expect(endpoint).toContain("FROM commission_pending_referral_v4_tahawy_lines");
  expect(endpoint).toContain("FROM commission_pending_referral_v4_budget_surplus_entries");
  expect(endpoint).toContain("FROM commission_pending_referral_v4_tahawy_budget_surplus_entries");
  expect(endpoint).toContain("v4ProjectionSourceIds:[");
  expect(endpoint).toContain("...currencyV4Rows.results.map(row => row.id)");
  expect(endpoint).toContain("...tahawyV4Rows.results.map(row => row.id)");
  expect(endpoint).toContain("...currencyV4SurplusRows.results.map(row => row.id)");
  expect(endpoint).toContain("...tahawyV4SurplusRows.results.map(row => row.id)");
});


test("V4 journal audit scans known projection tables even when order, source, and line identities are corrupted", () => {
  const queryStart = endpoint.indexOf("FROM commission_ledger_entries AS entry");
  const queryEnd = endpoint.indexOf(").all<{", queryStart);
  const journalRead = endpoint.slice(queryStart, queryEnd);
  const bindStart = journalRead.indexOf(").bind(");
  const journalBind = journalRead.slice(bindStart);

  expect(queryStart).toBeGreaterThanOrEqual(0);
  expect(journalRead).toContain("WHERE entry.order_id=?");
  expect(journalRead).toContain("entry.source_table=v4_source_table.source_table");
  for (const table of [
    "commission_pending_referral_v4_lines",
    "commission_pending_referral_v4_tahawy_lines",
    "commission_pending_referral_v4_budget_surplus_entries",
    "commission_pending_referral_v4_tahawy_budget_surplus_entries",
  ]) {
    expect(journalRead).toContain("SELECT '" + table + "' AS source_table");
    expect(journalRead).toContain("FROM " + table + "\\n                WHERE vault_id=? AND order_id=?");
  }
  expect((journalRead.match(/\\?/g) ?? []).length).toBe(23);
  expect((journalBind.match(/vault\\.id,vault\\.order_id/g) ?? []).length).toBe(11);
  expect(journalBind).toContain("vault.order_id");
});

