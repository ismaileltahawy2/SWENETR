export type ReferralV3ReplayEnrollmentCardinalityReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all<T>(): Promise<{ results?: T[] }>;
    };
  };
};

/** Read at most two enrollment IDs so duplicate V3 enrollment records fail closed. */
export async function loadReferralV3ReplayEnrollmentIds(
  db: ReferralV3ReplayEnrollmentCardinalityReader,
  allocationId: string,
  orderId: string,
): Promise<string[] | undefined> {
  const result = await db.prepare(
    "SELECT id FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 2",
  ).bind(allocationId, orderId).all<{ id: string }>();
  return result.results?.map((row) => row.id);
}
