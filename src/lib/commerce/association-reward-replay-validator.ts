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
}): boolean {
  const { rewardRows, surplusRows, minorRewardRows } = input;
  const minorRewardProducts = new Map(minorRewardRows.map((row) => [row.merchant_id, row.matched_product_id]));
  const uniqueTahawyBeneficiaries = new Set(rewardRows.map((row) => row.merchant_id)).size === rewardRows.length;
  const uniqueMinorBeneficiaries = new Set(minorRewardRows.map((row) => row.merchant_id)).size === minorRewardRows.length;
  const tahawyRecipientIdentityMatch = uniqueTahawyBeneficiaries
    && rewardRows.every((row) =>
      minorRewardProducts.has(row.merchant_id)
      && minorRewardProducts.get(row.merchant_id) === row.matched_product_id
    );
  const minorRecipientsHaveTahawyMatch = uniqueMinorBeneficiaries && minorRewardRows.every((row) =>
    rewardRows.some((reward) => reward.merchant_id === row.merchant_id && reward.matched_product_id === row.matched_product_id)
  );
  const rewardIdentityMatch = tahawyRecipientIdentityMatch && minorRecipientsHaveTahawyMatch;
  let associationDistributionValid = input.associationTahawy === 0n
    && rewardRows.length === 0
    && surplusRows.length === 0
    && minorRewardRows.length === 0;
  if (rewardRows.length > 0) {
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
      : surplusRows.length === 1
        && surplusRows[0].amount_tahawy === expectedRemainder.toString()
        && surplusRows[0].currency === input.currency
        && surplusRows[0].reason === "fractional_settlement_remainder"
        && surplusRows[0].idempotency_key === "budget-surplus-tahawy:" + input.allocationId + ":association-floor-remainder";
    associationDistributionValid = rewardsMatch && surplusMatch && rewardIdentityMatch;
  }
  return associationDistributionValid && rewardIdentityMatch;
}
