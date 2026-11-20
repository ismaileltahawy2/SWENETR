import {
  buildReferralV2VerticalEvidenceInsertPlan,
  type ReferralV2VerticalEvidenceInsertPlan,
} from "./referral-v2-vertical-evidence";
import {
  buildReferralV3RoleAncestryBatchGuard,
  type ReferralV3AncestryGuardStatement,
  type ReferralV3AncestryGuardDb,
} from "./referral-v3-ancestry-batch-guard";
import type { ReferralV3RoleAncestryResult } from "./referral-v3-role-ancestry-loader";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";

type ReferralV2DistributionPolicy = "referral-distribution-v2-dual-vertical-independent-channels";

export type ReferralV2FulfillmentEvidencePlan = {
  evidenceInsert: ReferralV2VerticalEvidenceInsertPlan;
  ancestryGuard: ReferralV3AncestryGuardStatement;
};

/**
 * Compose the immutable V2 vertical snapshot INSERT and its in-batch
 * ancestry-stability guard from the already-loaded role-bound evidence.
 *
 * This function performs no database reads or writes. The guard is only
 * prepared here; its execution remains in the caller-owned atomic batch.
 */
export async function buildReferralV2FulfillmentEvidencePlan(input: {
  db: ReferralV3AncestryGuardDb;
  orderId: string;
  allocationId: string;
  merchantId: string;
  customerId: string;
  actorId: string;
  treeRuleVersion: RegistrationTreeRuleVersion;
  distributionPolicyVersion: ReferralV2DistributionPolicy;
  merchantPath: ReferralV3RoleAncestryResult;
  customerPath: ReferralV3RoleAncestryResult;
}): Promise<ReferralV2FulfillmentEvidencePlan | null> {
  const evidenceInsert = await buildReferralV2VerticalEvidenceInsertPlan({
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
    merchantPath: input.merchantPath,
    customerPath: input.customerPath,
  });
  if (!evidenceInsert) return null;

  const ancestryGuard = buildReferralV3RoleAncestryBatchGuard(input.db, {
    orderId: input.orderId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    actorId: input.actorId,
    guardId: `referral-v2-ancestry-guard:${input.allocationId}`,
    merchant: { role: "merchant", subjectId: input.merchantId, result: input.merchantPath },
    customer: { role: "customer", subjectId: input.customerId, result: input.customerPath },
  });
  if (!ancestryGuard) return null;

  return { evidenceInsert, ancestryGuard };
}
