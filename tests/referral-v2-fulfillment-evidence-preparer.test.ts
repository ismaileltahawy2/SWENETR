import { expect, test } from "bun:test";
import { prepareReferralV2FulfillmentEvidence } from "../src/lib/commerce/referral-v2-fulfillment-evidence-preparer";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

const policyVersion = "referral-distribution-v2-dual-vertical-independent-channels";

function unusedDb() {
  return {
    prepare() {
      throw new Error("database access must not occur in this preflight branch");
    },
  } as never;
}

test("skips V2 evidence reads when V3 is enabled", async () => {
  const result = await prepareReferralV2FulfillmentEvidence({
    db: unusedDb(),
    enabled: false,
    policyVersion,
    orderId: "order-v2-preflight",
    allocationId: "allocation-v2-preflight",
    merchantId: "merchant-v2-preflight",
    customerId: null,
    treeRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
  expect(result).toEqual({ ok: true, evidence: null });
});

test("skips V2 evidence reads for orders outside the V2 distribution policy", async () => {
  const result = await prepareReferralV2FulfillmentEvidence({
    db: unusedDb(),
    enabled: true,
    policyVersion: "referral-distribution-v1",
    orderId: "order-v2-preflight",
    allocationId: "allocation-v2-preflight",
    merchantId: "merchant-v2-preflight",
    customerId: null,
    treeRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
  expect(result).toEqual({ ok: true, evidence: null });
});

test("fails closed before database access when a V2 order has no customer identity", async () => {
  const result = await prepareReferralV2FulfillmentEvidence({
    db: unusedDb(),
    enabled: true,
    policyVersion,
    orderId: "order-v2-preflight",
    allocationId: "allocation-v2-preflight",
    merchantId: "merchant-v2-preflight",
    customerId: null,
    treeRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.message).toContain("هوية عميل موثقة");
});
