const REFERRAL_SETTLEMENT_BULK_COLUMNS = {
  commission_reserve_reclassifications: [
    "id", "settlement_id", "allocation_id", "reserve_id", "component_key",
    "destination_kind", "destination_id", "amount_minor", "currency", "idempotency_key",
  ],
  budget_surplus_entries: [
    "id", "allocation_id", "bucket_key", "amount_minor", "currency", "reason", "idempotency_key",
  ],
  referral_tree_rewards: [
    "id", "allocation_id", "order_id", "beneficiary_user_id", "child_user_id", "depth_from_root",
    "amount_minor", "currency", "source_minor_digits", "rule_version", "ancestry_snapshot", "attribution_evidence", "status",
  ],
  transaction_referral_rewards: [
    "id", "allocation_id", "order_id", "beneficiary_merchant_id", "referred_to_merchant_id",
    "amount_minor", "currency", "rule_version", "eligibility_snapshot", "status",
  ],
  referral_tree_reward_path_contributions: [
    "id", "settlement_id", "allocation_id", "order_id", "aggregate_reward_id", "beneficiary_user_id",
    "path_kind", "subject_merchant_id", "subject_path_key", "child_user_id", "depth_from_root",
    "weight_numerator", "amount_minor", "currency", "rule_version", "ordered_edge_ids_json",
    "ordered_rule_versions_json", "path_snapshot_json", "path_identity", "idempotency_key",
  ],
  transaction_referral_reward_route_participants: [
    "id", "reward_id", "settlement_id", "allocation_id", "order_id", "beneficiary_merchant_id",
    "order_snapshot_id", "chain_id", "fulfillment_evidence_id", "hop_id", "sequence_no",
    "participant_role", "source_merchant_id", "receiving_merchant_id", "rule_version",
    "evidence_snapshot_json", "path_identity", "idempotency_key",
  ],
} as const;

export type ReferralSettlementBulkTable = keyof typeof REFERRAL_SETTLEMENT_BULK_COLUMNS;

/**
 * Build one of the settlement writer's fixed bulk INSERT statements.
 * Table names and column lists are a closed server-owned contract; caller input
 * must match the complete declared column list and order exactly.
 */
export function buildReferralSettlementBulkInsertSql(
  table: string,
  columns: readonly string[],
): string {
  if (!Object.hasOwn(REFERRAL_SETTLEMENT_BULK_COLUMNS, table)) {
    throw new TypeError("unknown referral settlement bulk-insert table");
  }

  const allowedColumns =
    REFERRAL_SETTLEMENT_BULK_COLUMNS[table as ReferralSettlementBulkTable] as readonly string[];
  if (
    columns.length !== allowedColumns.length
    || columns.some((column, index) => column !== allowedColumns[index])
  ) {
    throw new TypeError("referral settlement bulk-insert columns do not match the table contract");
  }

  const selected = allowedColumns.map((column) => `json_extract(value,'$.${column}')`).join(",");
  return `INSERT INTO ${table} (${allowedColumns.join(",")}) SELECT ${selected} FROM json_each(?)`;
}
