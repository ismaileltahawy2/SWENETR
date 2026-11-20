import type {
  AssociationRewardReplayRow,
  AssociationSurplusReplayRow,
  AssociationMinorRewardReplayRow,
  AssociationHeldReserveReplayRow,
  AssociationReviewHoldReplayRow,
} from "./association-reward-replay-validator";

export type AssociationRewardReplayReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all<T>(): Promise<{ results?: T[] }>;
    };
  };
};

const ASSOCIATION_TAHAWY_REWARDS_SQL = "SELECT order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,status,eligibility_snapshot FROM association_reward_tahawy WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)";
const ASSOCIATION_TAHAWY_SURPLUS_SQL = "SELECT amount_tahawy,currency,reason,idempotency_key FROM budget_surplus_tahawy_entries WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?) AND component_key='association'";
const ASSOCIATION_MINOR_REWARDS_SQL = "SELECT merchant_id,matched_product_id FROM association_pool_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)";
const ASSOCIATION_HELD_RESERVE_SQL = "SELECT amount_minor,reason,status FROM commission_reserves WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='association'";
const ASSOCIATION_REVIEW_HOLD_SQL = "SELECT order_id,canonical_product_id,amount_tahawy,currency,rule_version,identity_verification_status,identity_verified_at,reason,status,idempotency_key FROM association_tahawy_review_holds WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)";

/** Read Association reward, surplus, and reserve evidence together for completed-order replay verification. */
export async function loadAssociationRewardReplayRows(
  db: AssociationRewardReplayReader,
  orderId: string,
): Promise<{
  rewardRows: AssociationRewardReplayRow[];
  surplusRows: AssociationSurplusReplayRow[];
  minorRewardRows: AssociationMinorRewardReplayRow[];
  heldReserveRows: AssociationHeldReserveReplayRow[];
  reviewHoldRows: AssociationReviewHoldReplayRow[];
}> {
  const [rewards, surplus, minorRewards, heldReserves, reviewHolds] = await Promise.all([
    db.prepare(ASSOCIATION_TAHAWY_REWARDS_SQL).bind(orderId).all<AssociationRewardReplayRow>(),
    db.prepare(ASSOCIATION_TAHAWY_SURPLUS_SQL).bind(orderId).all<AssociationSurplusReplayRow>(),
    db.prepare(ASSOCIATION_MINOR_REWARDS_SQL).bind(orderId).all<AssociationMinorRewardReplayRow>(),
    db.prepare(ASSOCIATION_HELD_RESERVE_SQL).bind(orderId).all<AssociationHeldReserveReplayRow>(),
    db.prepare(ASSOCIATION_REVIEW_HOLD_SQL).bind(orderId).all<AssociationReviewHoldReplayRow>(),
  ]);
  return {
    rewardRows: rewards.results ?? [],
    surplusRows: surplus.results ?? [],
    minorRewardRows: minorRewards.results ?? [],
    heldReserveRows: heldReserves.results ?? [],
    reviewHoldRows: reviewHolds.results ?? [],
  };
}
