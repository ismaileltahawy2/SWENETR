import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildTerminalFulfillmentGuardStatement } from "../src/lib/commerce/terminal-fulfillment-guard-writer";

function prepareGuard(input: {
  allocationId: string;
  remainder: bigint;
  reason: "confirmed_unearned" | "fractional_settlement_remainder" | null;
  reviewHoldCount?: number;
}) {
  let prepared: { sql: string; values: unknown[] } | undefined;
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          prepared = { sql, values };
          return prepared;
        },
      };
    },
  };
  buildTerminalFulfillmentGuardStatement({
    db,
    createId: () => "guard-event",
    actorUserId: "merchant-guard",
    commissionEventId: "commission-event",
    orderId: "order-guard",
    merchantId: "merchant-guard",
    allocationId: input.allocationId,
    expectedTahawyRewardCount: 0,
    expectedAssociationReviewHoldCount: input.reviewHoldCount ?? 0,
    associationBaseTahawy: 0n,
    associationRemainderTahawy: input.remainder,
    associationRemainderReason: input.reason,
  });
  return prepared!;
}

test("terminal guard SQL placeholder count matches its bound parameters", () => {
  const result = prepareGuard({
    allocationId: "allocation-bind-arity",
    remainder: 1n,
    reason: "fractional_settlement_remainder",
  });
  expect((result.sql.match(/\?/g) ?? []).length).toBe(result.values.length);
});

test("terminal guard rejects duplicate or malformed Association reserve evidence", () => {
  const source = readFileSync("src/lib/commerce/terminal-fulfillment-guard-writer.ts", "utf8");
  expect(source).toContain("commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association')<=1");
  expect(source).toContain("r.reason<>'held_for_review' OR r.status<>'reserved' OR r.amount_minor<=0");
});

test("terminal guard requires the complete confirmed-unearned TAHAWY pool for an empty eligible set", () => {
  const result = prepareGuard({
    allocationId: "allocation-no-eligible",
    remainder: 2500n,
    reason: "confirmed_unearned",
  });
  expect(result.sql).toContain("bs.reason<>? OR bs.idempotency_key<>?");
  expect(result.values).toContain("confirmed_unearned");
  expect(result.values).toContain("budget-surplus-tahawy:allocation-no-eligible:association-no-eligible");
  expect(result.values).toContain("2500");
  expect(result.values).toContain(1);
});

test("terminal guard binds the expected Association identity review hold count", () => {
  const result = prepareGuard({
    allocationId: "allocation-review-hold",
    remainder: 0n,
    reason: null,
    reviewHoldCount: 1,
  });
  expect(result.sql).toContain("association_tahawy_review_holds");
  expect(result.sql).toContain("h.amount_tahawy<>a.association_share_tahawy");
  expect(result.sql).toContain("h.idempotency_key<>'association-tahawy-review-hold:' || a.id");
  expect(result.values).toContain(1);
});

test("terminal guard requires the exact fractional remainder and allocation-scoped key", () => {
  const result = prepareGuard({
    allocationId: "allocation-floor",
    remainder: 1n,
    reason: "fractional_settlement_remainder",
  });
  expect(result.values).toContain("fractional_settlement_remainder");
  expect(result.values).toContain("budget-surplus-tahawy:allocation-floor:association-floor-remainder");
});

test("terminal guard expects no TAHAWY surplus row when the Association pool is fully allocated", () => {
  const result = prepareGuard({
    allocationId: "allocation-exact",
    remainder: 0n,
    reason: null,
  });
  expect(result.values).toContain(0);
  expect(result.values).toContain("");
});
