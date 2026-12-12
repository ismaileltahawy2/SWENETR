import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/tahawy.functions.ts", import.meta.url), "utf8");

test("account TAHAWY read model exposes committed V2 commission entitlements separately from claimable balances", () => {
  expect(api).toContain("FROM commission_ledger_entries e");
  expect(api).toContain("JOIN commission_pending_tahawy_lines l ON l.id=e.line_id");
  expect(api).toContain("JOIN commission_pending_tahawy_plan_commits c ON c.vault_id=l.vault_id AND c.order_id=l.order_id");
  expect(api).toContain("e.unit_domain='tahawy_units' AND e.recipient_id=?");
  expect(api).toContain("e.disposition='reward' AND v.state='policy_review' AND o.status='fulfilled'");
  expect(api).toContain("pending_receipt_or_policy_review");
  expect(api).toContain("pendingCommissionClaimingEnabled: false as const");
  expect(api).toContain("claimable:false as const");
});

test("pending TAHAWY balances retain source currency precision and definition without FX conversion", () => {
  expect(api).toContain("source_currency_minor_unit_precision");
  expect(api).toContain("source_currency_definition_version_id");
  expect(api).toContain("source_amount_minor");
  expect(api).toContain("pendingCommissionContexts");
  expect(api).toContain("pendingTahawyTotal:group.amount.toString()");
  expect(api).not.toContain("convertTahawyToLiveCurrency");
  expect(api).not.toContain("issueSwenetrUnitsFromPendingCommission");
});

test("pending V2 commission TAHAWY lines cannot enter the legacy aggregation claim endpoint", () => {
  expect(api).toContain('sourceEntitlementType: z.enum(["referral_tree_reward", "referral_v3_settlement_line", "referral_v3_tahawy_only_settlement_line"])');
  expect(api).not.toContain('"commission_pending_tahawy_line"');
  expect(api).not.toContain('"commission_ledger_entry"');
});

test("TAHAWY ledger and compensation queues reject unconfirmed reads instead of returning empty lists", () => {
  expect(api).toContain("pendingCommission.success !== true || !Array.isArray(pendingCommission.results)");
  expect(api).toContain("تعذر تأكيد قراءة حالات تعويض TAHAWY");
  expect(api).toContain("returns.success !== true || !Array.isArray(returns.results)");
  expect(api).not.toContain("rows.results ?? []");
  expect(api).not.toContain("pendingCommission.results ?? []");
  expect(api).not.toContain("returns.results??[]");
});
