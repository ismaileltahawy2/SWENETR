export type AssociationRewardReplayRow = {
  order_id: string;
  merchant_id: string;
  matched_product_id: string;
  amount_tahawy: string;
  currency: string;
  rule_version: string;
  status: string;
  eligibility_snapshot: string;
};

export type AssociationSurplusReplayRow = {
  amount_tahawy: string;
  currency: string;
  reason: string;
  idempotency_key: string;
};

export type AssociationMinorRewardReplayRow = {
  merchant_id: string;
  matched_product_id: string;
};

export type AssociationHeldReserveReplayRow = {
  amount_minor: number;
  reason: string;
  status: string;
};

export type AssociationReviewHoldReplayRow = {
  order_id: string;
  canonical_product_id: string | null;
  amount_tahawy: string;
  currency: string;
  rule_version: string;
  identity_verification_status: string | null;
  identity_verified_at: string | null;
  reason: string;
  status: string;
  idempotency_key: string;
};

/**
 * Verify that replayed Association TAHAWY, minor-unit recipients, and fractional
 * remainder records still reconcile to the immutable fulfillment allocation.
 */
export function isAssociationRewardReplayDistributionValid(input: {
  orderId: string;
  allocationId: string;
  associationPoolMinor: number;
  canonicalProductId: string | null;
  sellerMerchantId: string;
  customerId: string;
  currency: string;
  ruleVersion: string;
  associationTahawy: bigint;
  rewardRows: readonly AssociationRewardReplayRow[];
  surplusRows: readonly AssociationSurplusReplayRow[];
  minorRewardRows: readonly AssociationMinorRewardReplayRow[];
  heldReserveRows?: readonly AssociationHeldReserveReplayRow[];
  reviewHoldRows?: readonly AssociationReviewHoldReplayRow[];
}): boolean {
  if (!Number.isSafeInteger(input.associationPoolMinor) || input.associationPoolMinor < 0) return false;
  const { rewardRows, surplusRows, minorRewardRows } = input;
  const heldReserveRows = input.heldReserveRows ?? [];
  const reviewHoldRows = input.reviewHoldRows ?? [];
  const reserveRow = heldReserveRows[0];
  const reserveAmount = reserveRow?.amount_minor ?? -1;
  const validHeldReserve = input.associationPoolMinor > 0
    && heldReserveRows.length === 1
    && reserveRow !== undefined
    && Number.isSafeInteger(reserveAmount)
    && reserveAmount > 0
    && reserveAmount === input.associationPoolMinor
    && reserveRow.reason === "held_for_review"
    && reserveRow.status === "reserved";
  const reviewHold = reviewHoldRows[0];
  const identitySnapshotNeedsReview = reviewHold !== undefined && (
    input.canonicalProductId === null
      ? reviewHold.identity_verification_status === null && reviewHold.identity_verified_at === null
      : (reviewHold.identity_verification_status === null && reviewHold.identity_verified_at === null)
        || (reviewHold.identity_verification_status !== null
          && (reviewHold.identity_verification_status !== "verified"
            || typeof reviewHold.identity_verified_at !== "string"
            || reviewHold.identity_verified_at.trim().length === 0))
  );
  const validReviewHold = reviewHoldRows.length === 1
    && reviewHold !== undefined
    && reviewHold.order_id === input.orderId
    && reviewHold.canonical_product_id === input.canonicalProductId
    && reviewHold.amount_tahawy === input.associationTahawy.toString()
    && reviewHold.currency === input.currency
    && reviewHold.rule_version === input.ruleVersion
    && identitySnapshotNeedsReview
    && reviewHold.reason === "canonical_identity_needs_review"
    && reviewHold.status === "held"
    && reviewHold.idempotency_key === "association-tahawy-review-hold:" + input.allocationId;
  const uniqueMinorBeneficiaries = new Set(minorRewardRows.map((row) => row.merchant_id)).size === minorRewardRows.length;
  const validMinorRecipients = uniqueMinorBeneficiaries
    && input.canonicalProductId !== null
    && minorRewardRows.every((row) =>
      row.merchant_id !== input.sellerMerchantId
      && row.merchant_id !== input.customerId
      && typeof row.matched_product_id === "string"
      && row.matched_product_id.trim().length > 0
    );
  const uniqueTahawyBeneficiaries = new Set(rewardRows.map((row) => row.merchant_id)).size === rewardRows.length;
  // TAHAWY is finer than the live-currency minor unit: a qualified merchant can
  // have a positive TAHAWY entitlement even when the minor-unit share is zero.
  // New snapshots therefore prove eligibility independently of the minor ledger.
  const tahawySnapshotsValid = rewardRows.every((row) => {
    try {
      const snapshot = JSON.parse(row.eligibility_snapshot) as Record<string, unknown>;
      const extendedProofKeys = [
        "identityVerificationStatus",
        "identityVerifiedAt",
        "membershipStatus",
        "productStatus",
        "productDeletedAt",
        "stockAtEligibility",
        "priorFulfilledSales",
        "sellerExcluded",
      ];
      const hasExtendedProof = extendedProofKeys.some((key) => key in snapshot);
      const identityBound = input.canonicalProductId !== null
        && row.merchant_id !== input.sellerMerchantId
        && row.merchant_id !== input.customerId
        && snapshot.canonicalProductId === input.canonicalProductId
        && snapshot.matchedProductId === row.matched_product_id
        && snapshot.ruleVersion === "association-tahawy-v2-floor-remainder"
        && (snapshot.buyerExcluded === true || (!hasExtendedProof && !("buyerExcluded" in snapshot)))
        && typeof snapshot.eligibilityCheckedAtWrite === "string"
        && snapshot.eligibilityCheckedAtWrite.trim().length > 0;
      if (!identityBound) return false;
      if (!hasExtendedProof) {
        // Historical rows predate the extended snapshot. Preserve replay only
        // when the legacy TAHAWY recipient also has its positive minor-unit row.
        return minorRewardRows.some((minor) =>
          minor.merchant_id === row.merchant_id && minor.matched_product_id === row.matched_product_id
        );
      }
      return snapshot.identityVerificationStatus === "verified"
        && typeof snapshot.identityVerifiedAt === "string"
        && snapshot.identityVerifiedAt.trim().length > 0
        && snapshot.membershipStatus === "active"
        && snapshot.productStatus === "active"
        && snapshot.productDeletedAt === null
        && typeof snapshot.stockAtEligibility === "number"
        && Number.isSafeInteger(snapshot.stockAtEligibility)
        && snapshot.stockAtEligibility > 0
        && typeof snapshot.priorFulfilledSales === "number"
        && Number.isSafeInteger(snapshot.priorFulfilledSales)
        && snapshot.priorFulfilledSales >= 3
        && snapshot.sellerExcluded === true;
    } catch {
      return false;
    }
  });
  const minorRecipientsCovered = validMinorRecipients
    && minorRewardRows.every((row) =>
      rewardRows.some((reward) => reward.merchant_id === row.merchant_id && reward.matched_product_id === row.matched_product_id)
    );
  const tahawyRecipientsValid = uniqueTahawyBeneficiaries && tahawySnapshotsValid && minorRecipientsCovered;

  const expectedSurplus = (
    amount: bigint,
    reason: "confirmed_unearned" | "fractional_settlement_remainder",
    keySuffix: "association-no-eligible" | "association-floor-remainder",
  ) => surplusRows.length === 1
    && surplusRows[0].amount_tahawy === amount.toString()
    && surplusRows[0].currency === input.currency
    && surplusRows[0].reason === reason
    && surplusRows[0].idempotency_key === "budget-surplus-tahawy:" + input.allocationId + ":" + keySuffix;

  if (input.associationTahawy === 0n) {
    return rewardRows.length === 0 && surplusRows.length === 0
      && minorRewardRows.length === 0 && heldReserveRows.length === 0
      && reviewHoldRows.length === 0;
  }

  if (rewardRows.length === 0) {
    if (minorRewardRows.length === 0) {
      if (validReviewHold && surplusRows.length === 0) {
        return input.associationPoolMinor === 0
          ? heldReserveRows.length === 0
          : validHeldReserve;
      }
      // Older fulfilled allocations predate the dedicated TAHAWY review-hold
      // table. A positive, explicit held_for_review minor reserve remains valid
      // legacy evidence when no new-format hold row exists.
      if (reviewHoldRows.length === 0 && validHeldReserve && surplusRows.length === 0) return true;
      if (reviewHoldRows.length > 0 || heldReserveRows.length > 0) return false;
      return expectedSurplus(input.associationTahawy, "confirmed_unearned", "association-no-eligible")
        || expectedSurplus(input.associationTahawy, "fractional_settlement_remainder", "association-floor-remainder");
    }
    if (!validMinorRecipients || heldReserveRows.length > 0 || reviewHoldRows.length > 0) return false;
    return expectedSurplus(input.associationTahawy, "fractional_settlement_remainder", "association-floor-remainder");
  }

  if (!tahawyRecipientsValid || heldReserveRows.length > 0 || reviewHoldRows.length > 0) return false;
  const rewardCount = BigInt(rewardRows.length);
  const expectedBase = input.associationTahawy / rewardCount;
  const expectedRemainder = input.associationTahawy % rewardCount;
  const rewardsMatch = expectedBase > 0n && rewardRows.every((row) =>
    row.order_id === input.orderId
    && row.amount_tahawy === expectedBase.toString()
    && row.currency === input.currency
    && row.rule_version === input.ruleVersion
    && row.status === "held"
  );
  const surplusMatch = expectedRemainder === 0n
    ? surplusRows.length === 0
    : expectedSurplus(expectedRemainder, "fractional_settlement_remainder", "association-floor-remainder");
  return rewardsMatch && surplusMatch;
}
