import { loadVerifiedReferralV3RoleAncestry, type ReferralV3AncestryReader } from "./referral-v3-role-ancestry-loader";
import { buildReferralV2FulfillmentEvidencePlan, type ReferralV2FulfillmentEvidencePlan } from "./referral-v2-fulfillment-evidence-plan";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";

export async function loadReferralV2FulfillmentEvidence(
  db: ReferralV3AncestryReader,
  input: {
    orderId: string;
    allocationId: string;
    merchantId: string;
    customerId: string;
    actorId: string;
    treeRuleVersion: RegistrationTreeRuleVersion;
  },
): Promise<ReferralV2FulfillmentEvidencePlan | null> {
  const [merchantPath, customerPath] = await Promise.all([
    loadVerifiedReferralV3RoleAncestry(db, input.orderId, input.merchantId, "merchant", "accepted"),
    loadVerifiedReferralV3RoleAncestry(db, input.orderId, input.customerId, "customer", "accepted"),
  ]);
  return buildReferralV2FulfillmentEvidencePlan({
    db: db as never,
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    actorId: input.actorId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels",
    merchantPath,
    customerPath,
  });
}
