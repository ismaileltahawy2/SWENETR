import { expect, test } from "bun:test";
import {
  classifyReferralSettlementRetryV2,
  type ExistingReferralSettlementV2,
  type ReferralSettlementV2Identity,
} from "../src/lib/commerce/referral-settlement-retry-v2";

const requested: ReferralSettlementV2Identity = {
  allocationId: "allocation-1",
  orderId: "order-1",
  reserveId: "reserve-1",
  idempotencyKey: "settlement-request-1",
  currency: "EGP",
  attributionSnapshot: '{"tree":[],"routes":[]}',
};

const existing: ExistingReferralSettlementV2 = {
  ...requested,
  id: "settlement-1",
  status: "committed",
};

test("an exact retry reuses the original committed settlement", () => {
  expect(classifyReferralSettlementRetryV2({
    requested,
    existingByIdempotencyKey: existing,
    existingByAllocation: existing,
  })).toEqual({ kind: "reuse", settlementId: "settlement-1", status: "committed" });
});

test("an exact retry also reuses an in-progress preparing settlement", () => {
  expect(classifyReferralSettlementRetryV2({
    requested,
    existingByIdempotencyKey: { ...existing, status: "preparing" },
    existingByAllocation: { ...existing, status: "preparing" },
  })).toEqual({ kind: "reuse", settlementId: "settlement-1", status: "preparing" });
});

test("reusing a key for a different immutable request is rejected", () => {
  expect(classifyReferralSettlementRetryV2({
    requested: { ...requested, allocationId: "other-allocation" },
    existingByIdempotencyKey: existing,
  })).toEqual({ kind: "conflict", reason: "idempotency_key_reused" });
});

test("a different key cannot create a second settlement for an allocation", () => {
  expect(classifyReferralSettlementRetryV2({
    requested: { ...requested, idempotencyKey: "different-key" },
    existingByAllocation: existing,
  })).toEqual({ kind: "conflict", reason: "allocation_already_settled" });
});

test("disagreeing key and allocation lookups fail closed", () => {
  expect(classifyReferralSettlementRetryV2({
    requested,
    existingByIdempotencyKey: existing,
    existingByAllocation: { ...existing, id: "settlement-other" },
  })).toEqual({ kind: "conflict", reason: "existing_records_disagree" });
});

test("same settlement ID with conflicting lookup snapshots fails closed", () => {
  expect(classifyReferralSettlementRetryV2({
    requested,
    existingByIdempotencyKey: existing,
    existingByAllocation: { ...existing, attributionSnapshot: '{"tree":["stale"],"routes":[]}' },
  })).toEqual({ kind: "conflict", reason: "existing_records_disagree" });

  expect(classifyReferralSettlementRetryV2({
    requested,
    existingByIdempotencyKey: existing,
    existingByAllocation: { ...existing, status: "preparing" },
  })).toEqual({ kind: "conflict", reason: "existing_records_disagree" });
});

test("a request with no existing key or allocation is eligible for creation", () => {
  expect(classifyReferralSettlementRetryV2({ requested })).toEqual({ kind: "create" });
});

test("mismatched order, reserve, currency or attribution snapshot is rejected", () => {
  for (const patch of [
    { orderId: "other-order" },
    { reserveId: "other-reserve" },
    { currency: "USD" },
    { attributionSnapshot: '{"tree":["changed"],"routes":[]}' },
  ]) {
    expect(classifyReferralSettlementRetryV2({
      requested,
      existingByIdempotencyKey: { ...existing, ...patch },
    })).toEqual({ kind: "conflict", reason: "idempotency_key_reused" });
  }
});
