import { describe, expect, test } from "bun:test";
import { buildReferralSettlementBulkInsertSql } from "../src/lib/commerce/referral-settlement-sql";

const contracts = {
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

describe("referral settlement bulk SQL identifier contract", () => {
  test("builds SQL for every server-owned table and exact ordered column contract", () => {
    for (const [table, columns] of Object.entries(contracts)) {
      const sql = buildReferralSettlementBulkInsertSql(table, columns);
      expect(sql).toContain(`INSERT INTO ${table}`);
      expect(sql).toContain(columns.join(","));
      expect(sql).toContain("FROM json_each(?)");
    }
  });

  test("rejects unknown and inherited table identifiers", () => {
    for (const table of ["user_supplied_table", "toString", "constructor", "__proto__"]) {
      expect(() => buildReferralSettlementBulkInsertSql(table, contracts.budget_surplus_entries))
        .toThrow(/unknown referral settlement bulk-insert table/);
    }
  });

  test("rejects unknown column identifiers", () => {
    expect(() => buildReferralSettlementBulkInsertSql("budget_surplus_entries", [
      "id", "allocation_id", "bucket_key", "amount_minor", "currency", "reason", "attacker_column",
    ])).toThrow(/columns do not match the table contract/);
  });

  test("rejects incomplete, extra, or reordered column lists", () => {
    expect(() => buildReferralSettlementBulkInsertSql("budget_surplus_entries", contracts.budget_surplus_entries.slice(0, 6)))
      .toThrow(/columns do not match the table contract/);
    expect(() => buildReferralSettlementBulkInsertSql("budget_surplus_entries", [
      ...contracts.budget_surplus_entries, "unexpected_extra",
    ])).toThrow(/columns do not match the table contract/);
    expect(() => buildReferralSettlementBulkInsertSql("budget_surplus_entries", [
      "allocation_id", "id", "bucket_key", "amount_minor", "currency", "reason", "idempotency_key",
    ])).toThrow(/columns do not match the table contract/);
  });
});
