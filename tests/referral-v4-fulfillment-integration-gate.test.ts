import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const v4Writer = readFileSync(new URL("../src/lib/commerce/commission-pending-referral-v4-writer.ts", import.meta.url), "utf8");
const v3Evidence = readFileSync(new URL("../src/lib/commerce/referral-v3-order-evidence.ts", import.meta.url), "utf8");
const routePreflight = readFileSync(new URL("../src/lib/commerce/referral-v3-horizontal-merchant-preflight.ts", import.meta.url), "utf8");

test("V4 writer remains isolated from live fulfillment until its immutable evidence adapter is complete", () => {
  expect(fulfillment).not.toContain("buildPendingReferralV4CurrencyPersistencePlan");
  expect(fulfillment).toContain('loadOrderReferralChannelAvailability(db,order,user.id,"order_pending")');
  expect(fulfillment).toContain("routeIntent.path_snapshot_json");
  expect(fulfillment).toContain("loadReferralV3HorizontalMerchantPreflight");
  expect(fulfillment).toContain("referralV3RoutePreflight,");
  expect(fulfillment).toContain("routeFulfilledEvidenceId,routeFulfilledEventId");
  expect(fulfillment).toContain("id:routeFulfilledEvidenceId!");
  expect(fulfillment).toContain("eventId:routeFulfilledEventId!");
  expect(fulfillment).toContain("buildRouteChainVaultFulfilledEvent");
  expect(v4Writer).toContain("validateReferralV3OrderEvidence(input.orderEvidence)");
});

test("current V3 evidence contract cannot silently reinterpret accepted preflight as fulfilled evidence", () => {
  expect(v3Evidence).toContain('key === "horizontal_merchant"');
  expect(v3Evidence).toContain("fulfilled_order");
  expect(routePreflight).toContain("sessionStatus: string | null");
  expect(routePreflight).toContain('sessionStatus !== "order_pending"');
});

test("guest customer identity is not fabricated to satisfy V3 order evidence", () => {
  expect(v3Evidence).toContain("customerId: string;");
  expect(v3Evidence).toContain("!nonBlank(input.customerId)");
  expect(fulfillment).toContain("if (!order.customer_user_id)");
  expect(fulfillment).toContain("guest order has no authenticated customer account");
});
