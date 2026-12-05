import { expect, test } from "bun:test";
import { isAssociationRewardReplayDistributionValid } from "../src/lib/commerce/association-reward-replay-validator";

const base = {
  orderId: "order-replay",
  allocationId: "allocation-replay",
  associationPoolMinor: 25,
  canonicalProductId: "canonical-product-x",
  sellerMerchantId: "seller-merchant",
  customerId: "customer-merchant",
  currency: "EGP",
  ruleVersion: "commission-split-v2-50-20-20-10",
  associationTahawy: 11n,
};

const validSnapshot = (matchedProductId = "product-x") => JSON.stringify({
  canonicalProductId: base.canonicalProductId,
  identityVerificationStatus: "verified",
  identityVerifiedAt: "2026-10-25T00:00:00Z",
  membershipStatus: "active",
  matchedProductId,
  productStatus: "active",
  productDeletedAt: null,
  stockAtEligibility: 5,
  priorFulfilledSales: 3,
  ruleVersion: "association-tahawy-v2-floor-remainder",
  sellerExcluded: true,
  buyerExcluded: true,
  eligibilityCheckedAtWrite: "2026-11-20 17:00:00",
});

const validReviewHold = () => ({
  order_id: base.orderId,
  canonical_product_id: base.canonicalProductId,
  amount_tahawy: base.associationTahawy.toString(),
  currency: base.currency,
  rule_version: base.ruleVersion,
  identity_verification_status: "unverified",
  identity_verified_at: null,
  reason: "canonical_identity_needs_review",
  status: "held",
  idempotency_key: "association-tahawy-review-hold:" + base.allocationId,
});

test("accepts a replay with no Association recipients or remainder entries", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    associationTahawy: 0n,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(true);
});

test("rejects minor-unit Association recipients when the immutable TAHAWY pool is zero", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    associationTahawy: 0n,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [{ merchant_id: "merchant-a", matched_product_id: "product-x" }],
  })).toBe(false);
});

test("accepts equal held rewards and the exact fractional remainder record", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [
      { order_id: base.orderId, merchant_id: "merchant-a", matched_product_id: "product-x", amount_tahawy: "5", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: validSnapshot() },
      { order_id: base.orderId, merchant_id: "merchant-b", matched_product_id: "product-x", amount_tahawy: "5", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: validSnapshot() },
    ],
    surplusRows: [{
      amount_tahawy: "1",
      currency: "EGP",
      reason: "fractional_settlement_remainder",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder",
    }],
    minorRewardRows: [
      { merchant_id: "merchant-a", matched_product_id: "product-x" },
      { merchant_id: "merchant-b", matched_product_id: "product-x" },
    ],
  })).toBe(true);
});

test("rejects a replay when a minor-unit recipient has no matching TAHAWY recipient", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [
      { order_id: base.orderId, merchant_id: "merchant-a", matched_product_id: "product-x", amount_tahawy: "11", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: validSnapshot() },
    ],
    surplusRows: [],
    minorRewardRows: [{ merchant_id: "merchant-b", matched_product_id: "product-x" }],
  })).toBe(false);
});

test("rejects an altered remainder amount or an incorrect reward status", () => {
  const rewardRows = [
    { order_id: base.orderId, merchant_id: "merchant-a", matched_product_id: "product-x", amount_tahawy: "5", currency: "EGP", rule_version: base.ruleVersion, status: "released", eligibility_snapshot: validSnapshot() },
    { order_id: base.orderId, merchant_id: "merchant-b", matched_product_id: "product-x", amount_tahawy: "5", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: validSnapshot() },
  ];
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows,
    surplusRows: [{
      amount_tahawy: "2",
      currency: "EGP",
      reason: "fractional_settlement_remainder",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder",
    }],
    minorRewardRows: [
      { merchant_id: "merchant-a", matched_product_id: "product-x" },
      { merchant_id: "merchant-b", matched_product_id: "product-x" },
    ],
  })).toBe(false);
});

test("preserves legacy replay only when the TAHAWY recipient has its matching minor-unit row", () => {
  const legacySnapshot = JSON.stringify({
    canonicalProductId: base.canonicalProductId,
    matchedProductId: "product-x",
    ruleVersion: "association-tahawy-v2-floor-remainder",
    eligibilityCheckedAtWrite: "2026-10-30 12:00:00",
  });
  const rewardRows = [{
    order_id: base.orderId,
    merchant_id: "merchant-a",
    matched_product_id: "product-x",
    amount_tahawy: "11",
    currency: "EGP",
    rule_version: base.ruleVersion,
    status: "held",
    eligibility_snapshot: legacySnapshot,
  }];
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows,
    surplusRows: [],
    minorRewardRows: [{ merchant_id: "merchant-a", matched_product_id: "product-x" }],
  })).toBe(true);
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows,
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(false);
});

test("accepts a TAHAWY beneficiary whose minor-unit reward rounded down to zero", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [
      { order_id: base.orderId, merchant_id: "merchant-a", matched_product_id: "product-x", amount_tahawy: "11", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: validSnapshot() },
    ],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(true);
});

test("rejects a TAHAWY recipient whose immutable snapshot records zero stock", () => {
  const invalidSnapshot = JSON.parse(validSnapshot()) as Record<string, unknown>;
  invalidSnapshot.stockAtEligibility = 0;
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [
      { order_id: base.orderId, merchant_id: "merchant-a", matched_product_id: "product-x", amount_tahawy: "11", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: JSON.stringify(invalidSnapshot) },
    ],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(false);
});

test("rejects a TAHAWY recipient whose immutable eligibility snapshot does not prove the three-sale threshold", () => {
  const invalidSnapshot = JSON.stringify({
    canonicalProductId: base.canonicalProductId,
    identityVerificationStatus: "verified",
    identityVerifiedAt: "2026-10-25T00:00:00Z",
    membershipStatus: "active",
    matchedProductId: "product-x",
    productStatus: "active",
    productDeletedAt: null,
    stockAtEligibility: 5,
    priorFulfilledSales: 2,
    ruleVersion: "association-tahawy-v2-floor-remainder",
    sellerExcluded: true,
    eligibilityCheckedAtWrite: "2026-11-20 17:00:00",
  });
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [
      { order_id: base.orderId, merchant_id: "merchant-a", matched_product_id: "product-x", amount_tahawy: "11", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: invalidSnapshot },
    ],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(false);
});

test("rejects duplicate beneficiaries even when their product identity matches", () => {
  const duplicate = { merchant_id: "merchant-a", matched_product_id: "product-x" };
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [
      { order_id: base.orderId, ...duplicate, amount_tahawy: "5", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: validSnapshot() },
      { order_id: base.orderId, ...duplicate, amount_tahawy: "5", currency: "EGP", rule_version: base.ruleVersion, status: "held", eligibility_snapshot: validSnapshot() },
    ],
    surplusRows: [{ amount_tahawy: "1", currency: "EGP", reason: "fractional_settlement_remainder", idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder" }],
    minorRewardRows: [duplicate, duplicate],
  })).toBe(false);
});


test("accepts a no-eligible-merchants replay only when the full TAHAWY pool is in confirmed-unearned surplus", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [{
      amount_tahawy: "11",
      currency: "EGP",
      reason: "confirmed_unearned",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-no-eligible",
    }],
    minorRewardRows: [],
  })).toBe(true);
});

test("rejects a positive no-recipient Association pool when its TAHAWY surplus evidence is missing", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(false);
});

test("accepts a full fractional remainder when the TAHAWY share has no minor-unit recipients", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    associationPoolMinor: 0,
    associationTahawy: 1n,
    rewardRows: [],
    surplusRows: [{
      amount_tahawy: "1",
      currency: "EGP",
      reason: "fractional_settlement_remainder",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder",
    }],
    minorRewardRows: [],
  })).toBe(true);
});

test("rejects a minor-only fractional replay that names the buyer as an Association beneficiary", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [{
      amount_tahawy: "11",
      currency: "EGP",
      reason: "fractional_settlement_remainder",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder",
    }],
    minorRewardRows: [{ merchant_id: base.customerId, matched_product_id: "product-x" }],
  })).toBe(false);
});

test("rejects an Association eligibility snapshot that explicitly denies buyer exclusion", () => {
  const invalidSnapshot = JSON.parse(validSnapshot()) as Record<string, unknown>;
  invalidSnapshot.buyerExcluded = false;
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [{
      order_id: base.orderId,
      merchant_id: "merchant-a",
      matched_product_id: "product-x",
      amount_tahawy: "11",
      currency: "EGP",
      rule_version: base.ruleVersion,
      status: "held",
      eligibility_snapshot: JSON.stringify(invalidSnapshot),
    }],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(false);
});

test("rejects a legacy-shaped Association snapshot that explicitly denies buyer exclusion", () => {
  const invalidLegacySnapshot = JSON.stringify({
    canonicalProductId: base.canonicalProductId,
    matchedProductId: "product-x",
    ruleVersion: "association-tahawy-v2-floor-remainder",
    buyerExcluded: false,
    eligibilityCheckedAtWrite: "2026-11-20 17:00:00",
  });
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [{
      order_id: base.orderId,
      merchant_id: "merchant-a",
      matched_product_id: "product-x",
      amount_tahawy: "11",
      currency: base.currency,
      rule_version: base.ruleVersion,
      status: "held",
      eligibility_snapshot: invalidLegacySnapshot,
    }],
    surplusRows: [],
    minorRewardRows: [{ merchant_id: "merchant-a", matched_product_id: "product-x" }],
  })).toBe(false);
});

test("rejects an extended Association replay snapshot that omits buyer exclusion evidence", () => {
  const incompleteSnapshot = JSON.parse(validSnapshot()) as Record<string, unknown>;
  delete incompleteSnapshot.buyerExcluded;
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [{
      order_id: base.orderId,
      merchant_id: "merchant-a",
      matched_product_id: "product-x",
      amount_tahawy: "11",
      currency: base.currency,
      rule_version: base.ruleVersion,
      status: "held",
      eligibility_snapshot: JSON.stringify(incompleteSnapshot),
    }],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(false);
});

test("rejects a TAHAWY Association reward row naming the buyer even when its snapshot is otherwise valid", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [{
      order_id: base.orderId,
      merchant_id: base.customerId,
      matched_product_id: "product-x",
      amount_tahawy: "11",
      currency: "EGP",
      rule_version: base.ruleVersion,
      status: "held",
      eligibility_snapshot: validSnapshot(),
    }],
    surplusRows: [],
    minorRewardRows: [],
  })).toBe(false);
});

test("rejects a minor-only fractional replay that names the seller as a beneficiary", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [{
      amount_tahawy: "11",
      currency: "EGP",
      reason: "fractional_settlement_remainder",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder",
    }],
    minorRewardRows: [{ merchant_id: base.sellerMerchantId, matched_product_id: "product-x" }],
  })).toBe(false);
});

test("rejects a minor-only fractional replay with an empty matched product", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [{
      amount_tahawy: "11",
      currency: "EGP",
      reason: "fractional_settlement_remainder",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder",
    }],
    minorRewardRows: [{ merchant_id: "merchant-a", matched_product_id: " " }],
  })).toBe(false);
});

test("accepts a sub-unit per-recipient pool only when the entire TAHAWY amount is the exact floor remainder", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    associationTahawy: 1n,
    rewardRows: [],
    surplusRows: [{
      amount_tahawy: "1",
      currency: "EGP",
      reason: "fractional_settlement_remainder",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-floor-remainder",
    }],
    minorRewardRows: [
      { merchant_id: "merchant-a", matched_product_id: "product-x" },
      { merchant_id: "merchant-b", matched_product_id: "product-x" },
    ],
  })).toBe(true);
});


test("accepts a positive TAHAWY pool held for identity review when the Association reserve is explicit", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [{
      amount_minor: 25,
      reason: "held_for_review",
      status: "reserved",
    }],
    reviewHoldRows: [validReviewHold()],
  })).toBe(true);
});

test("accepts a review hold when the canonical identity row is missing", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [{
      amount_minor: 25,
      reason: "held_for_review",
      status: "reserved",
    }],
    reviewHoldRows: [{
      ...validReviewHold(),
      identity_verification_status: null,
      identity_verified_at: null,
    }],
  })).toBe(true);
});

test("preserves legacy identity-review replay backed by the positive minor reserve", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [{
      amount_minor: 25,
      reason: "held_for_review",
      status: "reserved",
    }],
    reviewHoldRows: [],
  })).toBe(true);
});

test("accepts an explicit TAHAWY review hold when the minor-unit pool is zero", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    associationPoolMinor: 0,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [],
    reviewHoldRows: [validReviewHold()],
  })).toBe(true);
});

test("rejects duplicate or altered Association TAHAWY review-hold evidence", () => {
  const valid = validReviewHold();
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [{ amount_minor: 25, reason: "held_for_review", status: "reserved" }],
    reviewHoldRows: [valid, valid],
  })).toBe(false);
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [{ amount_minor: 25, reason: "held_for_review", status: "reserved" }],
    reviewHoldRows: [{ ...valid, amount_tahawy: "10" }],
  })).toBe(false);
});

test("rejects an Association TAHAWY review hold whose identity snapshot is not actually under review", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [{ amount_minor: 25, reason: "held_for_review", status: "reserved" }],
    reviewHoldRows: [{
      ...validReviewHold(),
      identity_verification_status: "verified",
      identity_verified_at: "2026-10-25T00:00:00Z",
    }],
  })).toBe(false);
});

test("rejects a partial held reserve that does not conserve the Association minor pool", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [{
      amount_minor: 24,
      reason: "held_for_review",
      status: "reserved",
    }],
    reviewHoldRows: [validReviewHold()],
  })).toBe(false);
});

test("rejects malformed or duplicated Association review-reserve evidence", () => {
  const malformed = {
    amount_minor: 25,
    reason: "confirmed_unearned",
    status: "reserved",
  };
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [malformed],
  })).toBe(false);
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [],
    minorRewardRows: [],
    heldReserveRows: [
      { amount_minor: 25, reason: "held_for_review", status: "reserved" },
      { amount_minor: 10, reason: "held_for_review", status: "reserved" },
    ],
  })).toBe(false);
});

test("rejects fractional or unsafe Association review-reserve amounts", () => {
  for (const amount_minor of [0.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(isAssociationRewardReplayDistributionValid({
      ...base,
      rewardRows: [],
      surplusRows: [],
      minorRewardRows: [],
      heldReserveRows: [{
        amount_minor,
        reason: "held_for_review",
        status: "reserved",
      }],
    })).toBe(false);
  }
});

test("does not accept an Association review reserve and a surplus disposition simultaneously", () => {
  expect(isAssociationRewardReplayDistributionValid({
    ...base,
    rewardRows: [],
    surplusRows: [{
      amount_tahawy: "11",
      currency: "EGP",
      reason: "confirmed_unearned",
      idempotency_key: "budget-surplus-tahawy:allocation-replay:association-no-eligible",
    }],
    minorRewardRows: [],
    heldReserveRows: [{
      amount_minor: 25,
      reason: "held_for_review",
      status: "reserved",
    }],
    reviewHoldRows: [validReviewHold()],
  })).toBe(false);
});
