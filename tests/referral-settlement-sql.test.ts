import { describe, expect, test } from "bun:test";
import { buildReferralSettlementBulkInsertSql } from "../src/lib/commerce/referral-settlement-sql";

describe("referral settlement bulk SQL identifier contract", () => {
  const budgetSurplusColumns = [
    "id", "allocation_id", "bucket_key", "amount_minor", "currency", "reason", "idempotency_key",
  ] as const;

  test("builds SQL from the exact server-owned table and column contract", () => {
    const sql = buildReferralSettlementBulkInsertSql("budget_surplus_entries", budgetSurplusColumns);
    expect(sql).toContain("INSERT INTO budget_surplus_entries");
    expect(sql).toContain("id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key");
    expect(sql).toContain("FROM json_each(?)");
  });

  test("rejects an unknown table identifier", () => {
    expect(() => buildReferralSettlementBulkInsertSql("user_supplied_table", budgetSurplusColumns))
      .toThrow(/unknown referral settlement bulk-insert table/);
  });

  test("rejects an unknown column identifier", () => {
    expect(() => buildReferralSettlementBulkInsertSql("budget_surplus_entries", [
      "id", "allocation_id", "bucket_key", "amount_minor", "currency", "reason", "attacker_column",
    ])).toThrow(/columns do not match the table contract/);
  });

  test("rejects incomplete or reordered column lists", () => {
    expect(() => buildReferralSettlementBulkInsertSql("budget_surplus_entries", budgetSurplusColumns.slice(0, 6)))
      .toThrow(/columns do not match the table contract/);
    expect(() => buildReferralSettlementBulkInsertSql("budget_surplus_entries", [
      "allocation_id", "id", "bucket_key", "amount_minor", "currency", "reason", "idempotency_key",
    ])).toThrow(/columns do not match the table contract/);
  });
});
