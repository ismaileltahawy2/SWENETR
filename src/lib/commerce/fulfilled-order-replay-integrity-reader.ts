export type FulfilledOrderReplayReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
    };
  };
};

export type FulfilledOrderReplayIntegrityInput = {
  orderId: string;
  merchantId: string;
  expectedCommissionMinor: number;
  expectedProjectShareMinor: number;
  expectedReferralTreeShareMinor: number;
  expectedTransactionReferralShareMinor: number;
  expectedAssociationPoolMinor: number;
  commissionRateRuleVersion: string;
  commissionRuleVersion: string;
  referralChannelRuleVersion: string;
  referralTreeRuleVersion: string;
  referralDistributionPolicyVersion: string;
  commissionTahawy: string;
  projectTahawy: string;
  referralTreeTahawy: string;
  transactionReferralTahawy: string;
  associationTahawy: string;
  tahawyRuleVersion: string;
};

AND a.referral_tree_rule_version=o.referral_tree_rule_version
AND a.referral_tree_rule_version=?
AND a.referral_distribution_policy_version=o.referral_distribution_policy_version
AND a.referral_distribution_policy_version=?

/**
 * Read and verify the complete immutable commission/reward/route footprint
 * for an already-fulfilled order. This query is read-only and creates no entries.
 */
export async function loadFulfilledOrderReplayIntegrity(
  db: FulfilledOrderReplayReader,
  input: FulfilledOrderReplayIntegrityInput,
): Promise<{ id: string } | null> {
  return db.prepare(FULFILLED_ORDER_REPLAY_INTEGRITY_SQL).bind(
    input.orderId,
    input.merchantId,
    input.expectedCommissionMinor,
    input.expectedProjectShareMinor,
    input.expectedReferralTreeShareMinor,
    input.expectedTransactionReferralShareMinor,
    input.expectedAssociationPoolMinor,
    input.commissionRateRuleVersion,
    input.commissionRuleVersion,
    input.referralChannelRuleVersion,
    input.referralTreeRuleVersion,
    input.referralDistributionPolicyVersion,
    input.commissionTahawy,
    input.projectTahawy,
    input.referralTreeTahawy,
    input.transactionReferralTahawy,
    input.associationTahawy,
    input.tahawyRuleVersion,
    input.projectTahawy,
    input.referralTreeTahawy,
    input.transactionReferralTahawy,
    input.associationTahawy,
  ).first<{ id: string }>();
}
