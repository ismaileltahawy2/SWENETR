import { expect, test } from "bun:test";
import {
  buildReferralV3SettlementPlan,
  buildReferralV3SettlementPlanTahawy,
} from "../src/lib/commerce/referral-v3-settlement-plan";
import { buildReferralV3SettlementPersistencePayload } from "../src/lib/commerce/referral-v3-settlement-persistence-payload";
import { REGISTRATION_TREE_RULE_V2 } from "../src/lib/commerce/registration-referral-weighting";
import type { ReferralV3Evidence, ReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";

const POLICY = "referral-channel-v3-sole-available-mechanism-transfer";

function evidence(
  state: "verified_present" | "verified_absent",
  subjectId: string,
  source: string,
  evidenceId: string,
  beneficiaryIds: string[],
): ReferralV3Evidence {
  return {
    state,
    orderId: "order-dual-unit",
    subjectId,
    source,
    evidenceIds: [evidenceId],
    beneficiaryIds,
    snapshotDigest: "a".repeat(64),
    authoritativeComplete: true,
  };
}

test("V3 persistence payload preserves a TAHAWY-only mechanism line when the other mechanism carries the positive minor-unit reserve", async () => {
  const orderEvidence: ReferralV3OrderEvidence = {
    orderId: "order-dual-unit",
    merchantId: "executing-merchant",
    customerId: "customer",
    verticalMerchant: evidence(
      "verified_present",
      "executing-merchant",
      "referral_tree_edges.role_bound.merchant.fulfilled_order",
      "merchant-ancestry-proof",
      ["merchant-referrer"],
    ),
    verticalCustomer: evidence(
      "verified_absent",
      "customer",
      "referral_tree_edges.role_bound.customer.fulfilled_order",
      "customer-ancestry-proof",
      [],
    ),
    horizontalMerchant: evidence(
      "verified_present",
      "executing-merchant",
      "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
      "horizontal-route-proof",
      ["horizontal-referrer"],
    ),
  };

  const verticalMerchantRecipients = [{ id: "merchant-referrer", depthFromRoot: 0 }];
  const horizontalMerchantRecipients = [{ id: "horizontal-referrer" }];
  const minorPools = { vertical: 0, horizontal: 100 };
  const tahawyPools = { vertical: 9n, horizontal: 0n };

  const minorPlan = buildReferralV3SettlementPlan({
    orderEvidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients,
    verticalPoolMinor: minorPools.vertical,
    horizontalPoolMinor: minorPools.horizontal,
  });
  const tahawyPlan = buildReferralV3SettlementPlanTahawy({
    orderEvidence,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    verticalMerchantRecipients,
    verticalCustomerRecipients: [],
    horizontalMerchantRecipients,
    verticalPoolTahawy: tahawyPools.vertical,
    horizontalPoolTahawy: tahawyPools.horizontal,
  });

  const payload = await buildReferralV3SettlementPersistencePayload({
    preparedByUserId: "owner-1",
    settlementId: "referral-v3-settlement:allocation-dual-unit",
    enrollmentId: "referral-v3-enrollment:allocation-dual-unit",
    evidenceSnapshotId: "referral-v3-evidence:allocation-dual-unit",
    evidenceSnapshotSha256: "b".repeat(64),
    reserveId: "referral-reserve-dual-unit",
    allocationId: "allocation-dual-unit",
    orderId: "order-dual-unit",
    currency: "EGP",
    policyVersion: POLICY,
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V2,
    minorPools,
    tahawyPools,
    minorPlan,
    tahawyPlan,
  });

  const verticalLine = payload.lines.find(
    (line) => line.subpath === "vertical_merchant" && line.recipientId === "merchant-referrer",
  );
  const horizontalLine = payload.lines.find(
    (line) => line.subpath === "horizontal_merchant" && line.recipientId === "horizontal-referrer",
  );

  expect(verticalLine).toMatchObject({
    sourceMechanismMinor: "vertical",
    sourceMechanismTahawy: "vertical",
    effectiveMechanism: "vertical",
    amountMinor: 0,
    amountTahawy: "9",
    disposition: "reward",
  });
  expect(horizontalLine).toMatchObject({
    sourceMechanismMinor: "horizontal",
    sourceMechanismTahawy: "horizontal",
    effectiveMechanism: "horizontal",
    amountMinor: 100,
    amountTahawy: "0",
    disposition: "reward",
  });
  expect(payload.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(100);
  expect(payload.lines.reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(9n);
});
