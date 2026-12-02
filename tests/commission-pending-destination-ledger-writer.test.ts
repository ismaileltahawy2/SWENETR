import { expect, test } from "bun:test";
import { buildCommissionDestinationPlanV2 } from "../src/lib/commerce/commission-destination-allocation-v2";
import { buildPendingDestinationLedgerStatements } from "../src/lib/commerce/commission-pending-destination-ledger-writer";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

const db = {
  prepare(sql: string) {
    return { bind: (...values: unknown[]) => ({ sql, values }) };
  },
};
const input = () => ({
  db,
  vaultId: "vault-1",
  orderId: "order-1",
  currency: "EGP",
  currencyMinorUnitPrecision: 2,
  currencyDefinitionVersionId: "egp-v1",
  planSha256: "a".repeat(64),
  evidenceSha256: "b".repeat(64),
  plan: buildCommissionDestinationPlanV2({
    commissionMinor: 1000,
    sellerMerchantId: "seller",
    customerId: "customer",
    associationMerchantIds: ["association-a", "association-b", "association-c"],
    associationState: "verified_present",
    verticalMerchant: { state: "verified_present", recipients: [{ id: "merchant-root", depthFromRoot: 0 }] },
    verticalCustomer: { state: "verified_absent", recipients: [] },
    horizontalMerchant: { state: "verified_present", recipients: [{ id: "route-a" }, { id: "route-b" }, { id: "route-c" }] },
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  }),
});

test("writes only reconciled pending destination lines and their separate surplus mirrors", () => {
  const statements = buildPendingDestinationLedgerStatements(input());
  expect(statements.length).toBeGreaterThan(input().plan.lines.length);
  expect(statements.at(-1)).toMatchObject({ sql: expect.stringContaining("commission_pending_destination_plan_commits") });
});

test("rejects a forged recipient-less reward before preparing ledger statements", () => {
  const value = input();
  const line = value.plan.lines.find(item => item.disposition === "reward")!;
  line.recipientId = null;
  expect(() => buildPendingDestinationLedgerStatements(value)).toThrow("reward destination line requires an eligible recipient");
});

test("rejects component totals that do not match the immutable plan summary", () => {
  const value = input();
  value.plan.associationPoolMinor += 1;
  expect(() => buildPendingDestinationLedgerStatements(value)).toThrow("pending destination ledger envelope is malformed or not conserved");
});

test("rejects a source/destination mismatch even when the overall amount still balances", () => {
  const value = input();
  const line = value.plan.lines.find(item => item.sourceComponent === "horizontal")!;
  line.destination = "association";
  expect(() => buildPendingDestinationLedgerStatements(value)).toThrow("pending destination source and destination are inconsistent");
});

test("rejects reward or held dispositions on a Budget Surplus destination", () => {
  const value = input();
  const surplus = value.plan.lines.find(item => item.destination === "budget_surplus")!;
  surplus.disposition = "reward";
  surplus.recipientId = "forged-recipient";
  surplus.reason = "eligible_beneficiary";
  expect(() => buildPendingDestinationLedgerStatements(value))
    .toThrow("Budget Surplus destination requires the budget_surplus disposition");
});
