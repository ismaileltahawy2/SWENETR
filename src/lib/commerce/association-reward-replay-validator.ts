export type AssociationRewardReplayRow = {
  order_id: string;
  merchant_id: string;
  matched_product_id: string;
  amount_tahawy: string;
  currency: string;
  rule_version: string;
  status: string;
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

/**
 * Verify that replayed Association TAHAWY, minor-unit recipients, and fractional
 * remainder records still reconcile to the immutable fulfillment allocation.
 */
export function isAssociationRewardReplayDistributionValid(input: {
  orderId: string;
  allocationId: string;
  currency: string;
  ruleVersion: string;
  associationTahawy: bigint;
  rewardRows: readonly AssociationRewardReplayRow[];
  surplusRows: readonly AssociationSurplusReplayRow[];
  minorRewardRows: readonly AssociationMinorRewardReplayRow[];
  heldReserveRows?: readonly AssociationHeldReserveReplayRow[];
}): boolean {
  const { rewardRows, surplusRows, minorRewardRows } = input;
  const heldReserveRows = input.heldReserveRows ?? [];
  const validHeldReserve = heldReserveRows.length === 1
    && heldReserveRows[0].amount_minor > 0
    && heldReserveRows[0].reason === "held_for_review"
    && heldReserveRows[0].status === "reserved";
  const uniqueMinorBeneficiaries = new Set(minorRewardRows.map((row) => row.merchant_id)).size === minorRewardRows.length;
  const uniqueTahawyBeneficiaries = new Set(rewardRows.map((row) => row.merchant_id)).size === rewardRows.length;
  const minorProducts = new Map(minorRewardRows.map((row) => [row.merchant_id, row.matched_product_id]));
  const tahawyRecipientsMatchMinor = uniqueMinorBeneficiaries
    && uniqueTahawyBeneficiaries
    && rewardRows.length === minorRewardRows.length
    && rewardRows.every((row) => minorProducts.get(row.merchant_id) === row.matched_product_id)
    && minorRewardRows.every((row) =>
      rewardRows.some((reward) => reward.merchant_id === row.merchant_id && reward.matched_product_id === row.matched_product_id)
    );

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
    return rewardRows.length === 0 && surplusRows.length === 0 && uniqueMinorBeneficiaries
      && (heldReserveRows.length === 0 || validHeldReserve);
  }

  if (rewardRows.length === 0) {
    if (minorRewardRows.length === 0) {
      if (validHeldReserve && surplusRows.length === 0) return true;
      return heldReserveRows.length === 0
        && expectedSurplus(input.associationTahawy, "confirmed_unearned", "association-no-eligible");
    }
    if (!uniqueMinorBeneficiaries || heldReserveRows.length > 0) return false;
    const expectedBase = input.associationTahawy / BigInt(minorRewardRows.length);
    return expectedBase === 0n
      && expectedSurplus(input.associationTahawy, "fractional_settlement_remainder", "association-floor-remainder");
  }

  if (!tahawyRecipientsMatchMinor || heldReserveRows.length > 0) return false;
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
