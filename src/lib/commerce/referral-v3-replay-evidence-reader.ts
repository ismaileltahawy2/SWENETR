export type ReferralV3ReplayEvidenceReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all<T>(): Promise<{ results?: T[] }>;
    };
  };
};

/** Load the bounded V3 fulfillment evidence rows for replay integrity verification. */
export async function loadReferralV3ReplayEvidenceSnapshots(
  db: ReferralV3ReplayEvidenceReader,
  allocationId: string,
  orderId: string,
): Promise<Array<{ id: string }>> {
  const result = await db.prepare(
    "SELECT id FROM commission_referral_v3_evidence_snapshots WHERE enrollment_id=? AND allocation_id=? AND order_id=? LIMIT 2",
  ).bind("referral-v3-enrollment:" + allocationId, allocationId, orderId)
    .all<{ id: string }>();
  return result.results ?? [];
}
