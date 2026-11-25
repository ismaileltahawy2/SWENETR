export type CommissionAllocationInsertPlan = {
  sql: string;
  values: unknown[];
};

const INSERT_COMMISSION_ALLOCATION_SQL = "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,rounding_surplus_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,referral_user_id,status,rule_version,referral_tree_rule_version,referral_distribution_policy_version,referral_channel_rule_version,horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'pending',?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=? AND canonical_product_id IS ? AND referral_code IS ? AND referral_distribution_policy_version=?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)";

/**
 * Build the immutable allocation-row insert plan.
 * Values and SQL predicates are preserved verbatim; execution remains in
 * the fulfillment coordinator's atomic D1 batch.
 */
export function buildCommissionAllocationInsertPlan(input: {
  allocationId: string;
  orderId: string;
  currency: string;
  grossMinor: number;
  commissionMinor: number;
  roundingSurplusMinor: number;
  commissionRateRuleVersion: string;
  projectShareMinor: number;
  referralShareMinor: number;
  associationPoolMinor: number;
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
  commissionTahawy: string;
  projectTahawy: string;
  referralTreeTahawy: string;
  transactionReferralTahawy: string;
  associationTahawy: string;
  tahawyRuleVersion: string;
  ruleVersion: string;
  referralTreeRuleVersion: string;
  referralDistributionPolicyVersion: string;
  referralChannelRuleVersion: string;
  horizontalReferralRuleVersion: string;
  horizontalReferralEligibilitySnapshotJson: string | null;
  horizontalReferralEligibilitySnapshotSha256: string | null;
  merchantId: string;
  canonicalProductId: string | null;
  referralCode: string | null;
}): CommissionAllocationInsertPlan {
  return {
    sql: INSERT_COMMISSION_ALLOCATION_SQL,
    values: [
      input.allocationId,
      input.orderId,
      "commission:" + input.orderId,
      input.currency,
      input.grossMinor,
      input.commissionMinor,
      input.roundingSurplusMinor,
      input.commissionRateRuleVersion,
      input.projectShareMinor,
      input.referralShareMinor,
      input.associationPoolMinor,
      input.referralTreeShareMinor,
      input.transactionReferralShareMinor,
      input.commissionTahawy,
      input.projectTahawy,
      input.referralTreeTahawy,
      input.transactionReferralTahawy,
      input.associationTahawy,
      input.tahawyRuleVersion,
      input.ruleVersion,
      input.referralTreeRuleVersion,
      input.referralDistributionPolicyVersion,
      input.referralChannelRuleVersion,
      input.horizontalReferralRuleVersion,
      input.horizontalReferralEligibilitySnapshotJson,
      input.horizontalReferralEligibilitySnapshotSha256,
      input.orderId,
      input.merchantId,
      input.grossMinor,
      input.canonicalProductId,
      input.referralCode,
      input.referralDistributionPolicyVersion,
      input.orderId,
    ],
  };
}
