import { describe, expect, test } from "bun:test";
import { isExactTahawyAggregationClaimReadback, type ExpectedTahawyAggregationClaim } from "../src/lib/commerce/tahawy-aggregation-claim-readback";

const expected: ExpectedTahawyAggregationClaim = {
  id: "claim-1",
  account_user_id: "merchant-1",
  route_choice: "swenetr_threshold",
  source_entitlement_type: "association_reward_tahawy",
  source_entitlement_id: "reward-1",
  amount_tahawy: "100000000000000000001",
  source_currency: "EGP",
  source_minor_digits: 2,
  idempotency_key: "aggregate:reward-1",
};

const evidence = {
  ...expected,
  entry_kind: "claim",
};

describe("TAHAWY aggregation claim primary readback", () => {
  test("accepts the exact persisted claim", () => {
    expect(isExactTahawyAggregationClaimReadback(evidence, expected)).toBe(true);
  });

  test("rejects missing evidence and a non-claim entry", () => {
    expect(isExactTahawyAggregationClaimReadback(null, expected)).toBe(false);
    expect(isExactTahawyAggregationClaimReadback({ ...evidence, entry_kind: "reversal" }, expected)).toBe(false);
  });

  test("rejects any identity, ownership, route, amount, currency, precision, or idempotency mismatch", () => {
    const mutations: Array<Partial<typeof evidence>> = [
      { id: "other-id" },
      { account_user_id: "other-user" },
      { route_choice: "direct_live_currency" },
      { source_entitlement_type: "referral_tree_reward" },
      { source_entitlement_id: "other-source" },
      { amount_tahawy: "100000000000000000002" },
      { source_currency: "USD" },
      { source_minor_digits: 3 },
      { idempotency_key: "other-key" },
    ];
    for (const mutation of mutations) {
      expect(isExactTahawyAggregationClaimReadback({ ...evidence, ...mutation }, expected)).toBe(false);
    }
  });
});
