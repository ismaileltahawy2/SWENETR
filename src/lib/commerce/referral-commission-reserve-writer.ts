export type ReferralCommissionReserveDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const INSERT_HELD_REFERRAL_RESERVE_SQL =
  "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)";

/**
 * Prepare the combined referral reserve statement for the fulfillment batch.
 *
 * The vertical and horizontal referral pools remain distinct in the allocation
 * snapshot. Until both attribution paths are independently verified, their
 * combined referral share remains held for review. This helper never executes
 * SQL and never opens or commits a transaction.
 */
export function buildReferralCommissionReserveStatements(input: {
  db: ReferralCommissionReserveDb;
  allocationId: string;
  referralShareMinor: number;
  createId: () => string;
}): unknown[] {
  if (input.referralShareMinor <= 0) return [];

  return [
    input.db.prepare(INSERT_HELD_REFERRAL_RESERVE_SQL).bind(
      input.createId(),
      input.allocationId,
      input.referralShareMinor,
      input.allocationId,
    ),
  ];
}
