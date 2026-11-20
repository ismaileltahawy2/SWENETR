export type CommissionComponentKey =
  | "project"
  | "referral_tree"
  | "transaction_referral"
  | "association";

export type CommissionComponentAccrualDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

export type CommissionComponentAccrualInput = {
  componentKey: CommissionComponentKey;
  amountTahawy: bigint;
};

const INSERT_HELD_COMPONENT_ACCRUAL_SQL =
  "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) SELECT ?,?,?,?,?,?,?,'held',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)";

/**
 * Prepare the four immutable component accrual statements for the caller's
 * fulfillment transaction. This module never executes a statement or a batch.
 */
export function buildCommissionComponentAccrualStatements(input: {
  db: CommissionComponentAccrualDb;
  allocationId: string;
  orderId: string;
  currency: string;
  ruleVersion: string;
  createId: () => string;
  components: readonly CommissionComponentAccrualInput[];
}): unknown[] {
  return input.components.map(({ componentKey, amountTahawy }) =>
    input.db.prepare(INSERT_HELD_COMPONENT_ACCRUAL_SQL).bind(
      input.createId(),
      input.allocationId,
      input.orderId,
      componentKey,
      amountTahawy.toString(),
      input.currency,
      input.ruleVersion,
      "commission:" + input.allocationId + ":" + componentKey,
      input.allocationId,
    ),
  );
}
