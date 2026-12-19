export type AssociationRewardStatementDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

export type AssociationMinorRewardInput = {
  merchantId: string;
  amountMinor: number;
};

export type AssociationRewardStatementPlan = {
  statements: unknown[];
  associationBaseTahawy: bigint;
  associationRemainderTahawy: bigint;
  associationRemainderReason: "confirmed_unearned" | "fractional_settlement_remainder" | null;
  expectedTahawyRewardCount: number;
  expectedAssociationReviewHoldCount: number;
  expectedRewardCount: number;
};

const INSERT_ASSOCIATION_MINOR_REWARD_SQL = "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'stockAtEligibility',p.stock,'priorFulfilledSales',(SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id),'ruleVersion','association-v1','sellerExcluded',json('true'),'buyerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND c.verified_at IS NOT NULL AND length(trim(c.verified_at))>0 AND m.merchant_id<>? AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND c.verified_at IS NOT NULL AND length(trim(c.verified_at))>0 AND m.merchant_id<>? AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)";
const INSERT_ASSOCIATION_TAHAWY_REWARD_SQL = "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot) SELECT ?,?,?,?,?,?,?,?,json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'stockAtEligibility',p.stock,'priorFulfilledSales',(SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id),'ruleVersion','association-tahawy-v2-floor-remainder','sellerExcluded',json('true'),'buyerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified' AND c.verified_at IS NOT NULL AND length(trim(c.verified_at))>0 AND m.merchant_id<>? AND m.merchant_id<>? AND EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3";

/**
 * Build Association reward, remainder, reserve, and surplus statements.
 * Eligibility is rechecked by SQL at write time; execution and transaction
 * ordering remain the responsibility of the fulfillment coordinator.
 */
export function buildAssociationRewardStatementPlan(input: {
  db: AssociationRewardStatementDb;
  allocationId: string;
  orderId: string;
  sellerMerchantId: string;
  customerId: string;
  canonicalProductId: string | null;
  currency: string;
  ruleVersion: string;
  associationPoolMinor: number;
  associationPoolTahawy: bigint;
  eligibleMerchantIds: readonly string[];
  rewards: readonly AssociationMinorRewardInput[];
  matchedProductByMerchant: ReadonlyMap<string, string>;
  identityNeedsReview: boolean;
  identityVerificationStatus?: string | null;
  identityVerifiedAt?: string | null;
  createId: () => string;
}): AssociationRewardStatementPlan {
  if (!input.sellerMerchantId.trim() || !input.customerId.trim()
    || input.sellerMerchantId !== input.sellerMerchantId.trim()
    || input.customerId !== input.customerId.trim()
    || input.sellerMerchantId === input.customerId) {
    throw new TypeError("Association reward transaction principals must be distinct valid identities");
  }
  // The executing seller and buyer are never Association reward beneficiaries.
  const principals = new Set([input.sellerMerchantId, input.customerId]);
  const eligibleMerchantIds = [...new Set(input.eligibleMerchantIds)].filter((id) => !principals.has(id));
  // Never calculate a per-merchant TAHAWY denominator from candidates that
  // cannot be tied to an exact active listing. Failing closed keeps the pool
  // inside the caller's transaction instead of silently stranding a share.
  if (eligibleMerchantIds.length > 0 && (
    !input.canonicalProductId
    || eligibleMerchantIds.some((merchantId) => {
      const productId = input.matchedProductByMerchant.get(merchantId);
      return !productId || productId.trim() !== productId;
    })
  )) {
    throw new TypeError("Association eligible merchants require an exact-product listing mapping");
  }
  const statements: unknown[] = [];
  for (const reward of input.rewards) {
    if (principals.has(reward.merchantId)) continue;
    const matchedProductId = input.matchedProductByMerchant.get(reward.merchantId);
    if (reward.amountMinor <= 0 || !matchedProductId) continue;
    statements.push(input.db.prepare(INSERT_ASSOCIATION_MINOR_REWARD_SQL).bind(
      input.createId(), input.allocationId, input.orderId, reward.merchantId,
      matchedProductId, reward.amountMinor, input.currency, reward.merchantId,
      matchedProductId, input.canonicalProductId, input.sellerMerchantId, input.customerId,
      input.allocationId, reward.merchantId, matchedProductId,
      input.canonicalProductId, input.sellerMerchantId, input.customerId,
    ));
  }

  const associationCount = BigInt(eligibleMerchantIds.length);
  const associationBaseTahawy = associationCount > 0n
    ? input.associationPoolTahawy / associationCount
    : 0n;
  const associationRemainderTahawy = associationCount > 0n
    ? input.associationPoolTahawy % associationCount
    : input.identityNeedsReview ? 0n : input.associationPoolTahawy;
  const associationRemainderReason = associationRemainderTahawy > 0n
    ? associationCount === 0n ? "confirmed_unearned" as const : "fractional_settlement_remainder" as const
    : null;
  for (const merchantId of eligibleMerchantIds) {
    const matchedProductId = input.matchedProductByMerchant.get(merchantId);
    if (!matchedProductId || !input.canonicalProductId) continue;
    const amountTahawy = associationBaseTahawy;
    if (amountTahawy <= 0n) continue;
    statements.push(input.db.prepare(INSERT_ASSOCIATION_TAHAWY_REWARD_SQL).bind(
      input.createId(), input.allocationId, input.orderId, merchantId,
      matchedProductId, amountTahawy.toString(), input.currency, input.ruleVersion,
      merchantId, matchedProductId, input.canonicalProductId, input.sellerMerchantId, input.customerId,
      input.allocationId,
    ));
  }

  const expectedTahawyRewardCount = associationBaseTahawy > 0n
    ? eligibleMerchantIds.length
    : 0;
  if (associationRemainderTahawy > 0n && associationRemainderReason) {
    const idempotencyKey = associationRemainderReason === "confirmed_unearned"
      ? "budget-surplus-tahawy:" + input.allocationId + ":association-no-eligible"
      : "budget-surplus-tahawy:" + input.allocationId + ":association-floor-remainder";
    statements.push(input.db.prepare("INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) SELECT ?,?,'association',?,?,?,? FROM commission_allocations a WHERE a.id=? AND a.association_share_tahawy IS NOT NULL AND (SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries s WHERE s.allocation_id=a.id AND s.component_key='association')").bind(
      input.createId(), input.allocationId, associationRemainderTahawy.toString(),
      input.currency, associationRemainderReason, idempotencyKey,
      input.allocationId, expectedTahawyRewardCount,
    ));
  }

  const expectedAssociationReviewHoldCount = input.identityNeedsReview && input.associationPoolTahawy > 0n ? 1 : 0;
  if (expectedAssociationReviewHoldCount === 1) {
    statements.push(input.db.prepare("INSERT INTO association_tahawy_review_holds (id,allocation_id,order_id,canonical_product_id,amount_tahawy,currency,rule_version,identity_verification_status,identity_verified_at,reason,status,idempotency_key) SELECT ?,a.id,o.id,o.canonical_product_id,a.association_share_tahawy,a.currency,a.rule_version,?,?,'canonical_identity_needs_review','held','association-tahawy-review-hold:' || a.id FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE ?=1 AND a.id=? AND a.association_share_tahawy>0 AND NOT EXISTS (SELECT 1 FROM association_reward_tahawy r WHERE r.allocation_id=a.id) AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries s WHERE s.allocation_id=a.id AND s.component_key='association') AND NOT EXISTS (SELECT 1 FROM association_tahawy_review_holds h WHERE h.allocation_id=a.id)").bind(
      input.createId(), input.identityVerificationStatus ?? null, input.identityVerifiedAt ?? null,
      expectedAssociationReviewHoldCount, input.allocationId,
    ));
  }

  const expectedRewardCount = input.rewards.filter((reward) =>
    !principals.has(reward.merchantId) && reward.amountMinor > 0 && input.matchedProductByMerchant.has(reward.merchantId)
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

  return {
    statements,
    associationBaseTahawy,
    associationRemainderTahawy,
    associationRemainderReason,
    expectedTahawyRewardCount,
    expectedAssociationReviewHoldCount,
    expectedRewardCount,
  };
}
