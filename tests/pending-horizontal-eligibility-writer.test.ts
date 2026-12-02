import { expect, test } from "bun:test";
import {
  buildPendingHorizontalEligibilityStatements,
  type PendingHorizontalEligibilityDb,
} from "../src/lib/commerce/pending-horizontal-eligibility-writer";

function mockDb() {
  const captured: Array<{ sql: string; values: unknown[] }> = [];
  const db: PendingHorizontalEligibilityDb = {
    prepare(sql: string) {
      return { bind(...values: unknown[]) { captured.push({ sql, values }); return { sql, values }; } };
    },
  };
  return { db, captured };
}

const decision = {
  merchantId: "merchant-referrer",
  hopIndex: 1,
  routeHopId: "hop-1",
  canonicalProductId: "canonical-product",
  priorFulfilledSales: 3,
  stockAtDecision: 0,
  stockoutEpisodeId: "episode-1",
  entitlementCountBefore: 1,
  entitlementSequence: 2,
  eligible: true,
  reason: "eligible_within_post_stockout_allowance",
  snapshotJson: JSON.stringify({
    policyVersion: "horizontal-referral-eligibility-v1",
    merchantId: "merchant-referrer",
    hopIndex: 1,
    routeHopId: "hop-1",
    canonicalProductId: "canonical-product",
    priorFulfilledSales: 3,
    stockAtDecision: 0,
    stockoutEpisodeId: "episode-1",
    entitlementCountBefore: 1,
    entitlementSequence: 2,
    eligible: true,
    reason: "eligible_within_post_stockout_allowance",
  }),
};

test("pending horizontal writer emits one deterministic append-only decision per route merchant", () => {
  const { db, captured } = mockDb();
  const statements = buildPendingHorizontalEligibilityStatements({
    db, vaultId: "vault-1", orderId: "order-1", decisions: [decision],
  });
  expect(statements).toHaveLength(1);
  expect(captured).toHaveLength(1);
  expect(captured[0].sql).toContain("INSERT INTO commission_pending_horizontal_referral_eligibility_decisions");
  expect(captured[0].values).toEqual([
    "horizontal-referral-eligibility-preflight:order-1:hop-1",
    "vault-1", "order-1", "merchant-referrer", "canonical-product", "hop-1",
    "horizontal-referral-eligibility-v1", 3, 0, "episode-1", 1, 2, 1,
    "eligible_within_post_stockout_allowance", decision.snapshotJson,
    "commission-pending-horizontal-eligibility:vault-1:merchant-referrer",
  ]);
});

test("pending horizontal writer records ineligible decisions instead of dropping them", () => {
  const { db, captured } = mockDb();
  buildPendingHorizontalEligibilityStatements({
    db, vaultId: "vault-2", orderId: "order-2",
    decisions: [{ ...decision, eligible: false, reason: "post_stockout_allowance_exhausted",
      entitlementSequence: null, entitlementCountBefore: 3,
      snapshotJson: JSON.stringify({ ...JSON.parse(decision.snapshotJson),
        eligible: false, reason: "post_stockout_allowance_exhausted",
        entitlementSequence: null, entitlementCountBefore: 3,
      }),
    }],
  });
  expect(captured[0].values[12]).toBe(0);
  expect(captured[0].values[11]).toBeNull();
  expect(captured[0].values[13]).toBe("post_stockout_allowance_exhausted");
});

test("pending horizontal writer builds statements without performing database writes", () => {
  const { db, captured } = mockDb();
  const statements = buildPendingHorizontalEligibilityStatements({
    db, vaultId: "vault-3", orderId: "order-3", decisions: [decision],
  });
  expect(statements).toHaveLength(captured.length);
  expect("batch" in db).toBe(false);
});
