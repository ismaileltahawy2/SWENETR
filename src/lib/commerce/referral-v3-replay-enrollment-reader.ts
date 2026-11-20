export type ReferralV3ReplayEnrollment = {
  policy_version: string;
  currency: string;
  vertical_source_pool_minor: number;
  horizontal_source_pool_minor: number;
  vertical_source_pool_tahawy: string;
  horizontal_source_pool_tahawy: string;
  tree_weighting_rule_version: string;
  horizontal_referral_rule_version: string;
  horizontal_eligibility_snapshot_sha256: string;
};

export type ReferralV3ReplayEnrollmentReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
    };
  };
};

const LOAD_REFERRAL_V3_REPLAY_ENROLLMENT_SQL =
  "SELECT policy_version,currency,vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,tree_weighting_rule_version,horizontal_referral_rule_version,horizontal_eligibility_snapshot_sha256 FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 1";

/** Load the immutable V3 source-pool snapshot for completed-order replay. */
export async function loadReferralV3ReplayEnrollment(
  db: ReferralV3ReplayEnrollmentReader,
  allocationId: string,
  orderId: string,
): Promise<ReferralV3ReplayEnrollment | null> {
  return db.prepare(LOAD_REFERRAL_V3_REPLAY_ENROLLMENT_SQL)
    .bind(allocationId, orderId)
    .first<ReferralV3ReplayEnrollment>();
}
