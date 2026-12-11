import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const v4Writer = readFileSync(new URL("../src/lib/commerce/commission-pending-referral-v4-writer.ts", import.meta.url), "utf8");
const v3Evidence = readFileSync(new URL("../src/lib/commerce/referral-v3-order-evidence.ts", import.meta.url), "utf8");
const routePreflight = readFileSync(new URL("../src/lib/commerce/referral-v3-horizontal-merchant-preflight.ts", import.meta.url), "utf8");
const customerOrders = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
const referralSettlement = readFileSync(new URL("../src/lib/api/referral-settlement.functions.ts", import.meta.url), "utf8");

test("V4 currency and exact TAHAWY writers are both integrated behind immutable fulfillment evidence", () => {
  expect(fulfillment).toContain("buildCommissionReferralV4PendingPlan(db as never");
  expect(fulfillment).toContain("buildCommissionReferralV4PendingTahawyPlan(db as never");
  expect(fulfillment).toContain("v4TahawyCommitIndex");
  expect(fulfillment).toContain("v4TahawyCommitValid");
  expect(fulfillment).toContain('loadOrderReferralChannelAvailability(db,{...order,referral_distribution_policy_version:order.referral_distribution_policy_version!},user.id,"order_pending")');
  expect(fulfillment).toContain("routeIntent.path_snapshot_json");
  expect(fulfillment).toContain("loadReferralV3HorizontalMerchantPreflight");
  expect(fulfillment).toContain("referralV3RoutePreflight,");
  expect(fulfillment).toContain("routeFulfilledEvidenceId,routeFulfilledEventId");
  expect(fulfillment).toContain("id:routeFulfilledEvidenceId!");
  expect(fulfillment).toContain("eventId:routeFulfilledEventId!");
  expect(fulfillment).toContain("buildRouteChainVaultFulfilledEvent");
  expect(v4Writer).toContain("validateReferralV3OrderEvidence(input.orderEvidence)");
  expect(v4Writer).toContain("buildReferralV4SettlementPlanTahawy");
  expect(v4Writer).toContain("amountTahawy");
  expect(v4Writer).toContain("commission_pending_referral_v4_tahawy_plan_commits");
});

test("current V3 evidence contract cannot silently reinterpret accepted preflight as fulfilled evidence", () => {
  expect(v3Evidence).toContain('key === "horizontal_merchant"');
  expect(v3Evidence).toContain("fulfilled_order");
  expect(routePreflight).toContain("sessionStatus: string | null");
  expect(routePreflight).toContain('sessionStatus !== "order_pending"');
});

test("guest fulfillment uses an order-scoped principal and verified absence evidence without fabricating an account", () => {
  expect(v3Evidence).toContain("customerId: string;");
  expect(v3Evidence).toContain("!nonBlank(input.customerId)");
  expect(fulfillment).toContain('const customerUserId = order.customer_user_id ?? "guest-order:" + order.id');
  expect(fulfillment).toContain("customerId:order.customer_user_id");
  expect(fulfillment).toContain("customerId:customerUserId");
  expect(fulfillment).not.toContain("if (!order.customer_user_id)");
  expect(fulfillment).toContain("customerPath:originalCustomerId!==null");
  expect(fulfillment).toContain("guest_order_claim_evidence WHERE order_id=? AND customer_user_id=?");
  expect(readFileSync(new URL("../src/lib/commerce/commission-pending-referral-v4-fulfillment-evidence.ts", import.meta.url), "utf8"))
    .toContain("orders.customer_user_id.null_guest_order");
});

test("fulfillment stops when quantity, referral, or TAHAWY evidence reads are unconfirmed", () => {
  expect(fulfillment).toContain("adjustmentResult.success !== true || !Array.isArray(adjustmentResult.results)");
  expect(fulfillment).toContain("fulfillmentReadSets.some((result) => result.success !== true || !Array.isArray(result.results))");
  expect(fulfillment).toContain("exactHops.success !== true || !Array.isArray(exactHops.results)");
  expect(fulfillment).toContain("commits.success !== true || !Array.isArray(commits.results)");
  expect(fulfillment).toContain("v4TahawyCommit.success !== true || !Array.isArray(v4TahawyCommit.results)");
  expect(fulfillment).toContain("currencyRows.success !== true || !Array.isArray(currencyRows.results)");
  expect(fulfillment).toContain("v4TahawyLines.success !== true || !Array.isArray(v4TahawyLines.results)");
  expect(fulfillment).toContain("v4TahawySurplus.success !== true || !Array.isArray(v4TahawySurplus.results)");
});

test("customer order history and event timeline never convert failed reads into empty success", () => {
  expect(customerOrders).toContain("result.success !== true || !Array.isArray(result.results)");
  expect(customerOrders).toContain("eventResult.success !== true || !Array.isArray(eventResult.results)");
  expect(customerOrders).not.toContain("result.results ?? []");
  expect(customerOrders).not.toContain("eventResult.results ?? []");
});

test("referral settlement readback rejects unconfirmed destination and reward queries", () => {
  expect(referralSettlement).toContain("[reclassifications,heldComponents,treeRewards,transactionRewards,surplus]");
  expect(referralSettlement).toContain("result.success !== true || !Array.isArray(result.results)");
  expect(referralSettlement).toContain('reason:"settlement_readback_unconfirmed" as const');
  expect(referralSettlement).not.toContain("reclassifications.results ?? []");
  expect(referralSettlement).not.toContain("treeRewards.results ?? []");
  expect(referralSettlement).not.toContain("surplus.results ?? []");
});
