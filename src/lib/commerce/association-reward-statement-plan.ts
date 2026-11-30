export type AssociationRewardStatementDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

export type AssociationMinorRewardInput = {
  merchantId: string;
  amountMinor: number;
};

export type AssociationRewardStatementPlan = {
  statements: unknown[];
  expectedRewardCount: number;
};

const INSERT_ASSOCIATION_MINOR_REWARD_SQL = "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'stockAtEligibility',p.stock,'priorFulfilledSales',(SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id),'ruleVersion','association-v1','sellerExcluded',json('true'),'buyerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND c.verified_at IS NOT NULL AND length(trim(c.verified_at))>0 AND m.merchant_id<>? AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND c.verified_at IS NOT NULL AND length(trim(c.verified_at))>0 AND m.merchant_id<>? AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)";

/**
 * Build the native currency-minor Association reward and reserve statements.
 * Association has no TAHAWY representation. Eligibility is rechecked in SQL
 * at write time; the enclosing fulfillment batch owns atomic execution.
 */
export function buildAssociationRewardStatementPlan(input: {
  db: AssociationRewardStatementDb;
  allocationId: string;
  orderId: string;
  sellerMerchantId: string;
  customerId: string;
  canonicalProductId: string | null;
  currency: string;
  associationPoolMinor: number;
  eligibleMerchantIds: readonly string[];
  rewards: readonly AssociationMinorRewardInput[];
  matchedProductByMerchant: ReadonlyMap<string, string>;
  identityNeedsReview: boolean;
  createId: () => string;
}): AssociationRewardStatementPlan {
  if (!input.sellerMerchantId.trim() || !input.customerId.trim() || input.sellerMerchantId === input.customerId) {
    throw new TypeError("Association reward order principals must be distinct valid identities");
  }
  if (!Number.isSafeInteger(input.associationPoolMinor) || input.associationPoolMinor < 0) {
    throw new RangeError("Association currency-minor pool must be a non-negative safe integer");
  }
  const principals = new Set([input.sellerMerchantId, input.customerId]);
  const eligibleMerchantIds = [...new Set(input.eligibleMerchantIds)].filter((id) => !principals.has(id));
  const statements: unknown[] = [];
  for (const reward of input.rewards) {
    if (principals.has(reward.merchantId)) continue;
    if (!Number.isSafeInteger(reward.amountMinor) || reward.amountMinor <= 0) continue;
    const matchedProductId = input.matchedProductByMerchant.get(reward.merchantId);
    if (!matchedProductId) continue;
    statements.push(input.db.prepare(INSERT_ASSOCIATION_MINOR_REWARD_SQL).bind(
      input.createId(), input.allocationId, input.orderId, reward.merchantId,
      matchedProductId, reward.amountMinor, input.currency, reward.merchantId,
      matchedProductId, input.canonicalProductId, input.sellerMerchantId, input.customerId,
      input.allocationId, reward.merchantId, matchedProductId,
      input.canonicalProductId, input.sellerMerchantId, input.customerId,
    ));
  }

  const expectedRewardCount = input.rewards.filter((reward) =>
    !principals.has(reward.merchantId)
      && Number.isSafeInteger(reward.amountMinor)
      && reward.amountMinor > 0
      && input.matchedProductByMerchant.has(reward.merchantId)
  ).length;
  if (input.associationPoolMinor > 0) {
    statements.push(input.db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=1 AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(
      input.createId(), input.allocationId, input.identityNeedsReview ? 1 : 0, input.allocationId,
    ));
    statements.push(input.db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(
      input.createId(), input.allocationId, input.identityNeedsReview ? 1 : 0, expectedRewardCount, input.allocationId,
    ));
    statements.push(input.db.prepare("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),a.currency,CASE WHEN ?=0 THEN 'no_eligible_merchants' ELSE 'fractional_minor_unit_remainder' END,? FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id)>=? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(
      input.createId(), input.allocationId, eligibleMerchantIds.length,
      "budget-surplus:" + input.allocationId + ":association",
      input.identityNeedsReview ? 1 : 0, expectedRewardCount, input.allocationId,
    ));
  }

  return { statements, expectedRewardCount };
}
