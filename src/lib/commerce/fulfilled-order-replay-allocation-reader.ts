import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";

export type FulfilledOrderReplayAllocation = {
  id: string;
  referral_channel_rule_version: string;
  referral_tree_rule_version: RegistrationTreeRuleVersion;
  referral_tree_share_minor: number;
  transaction_referral_share_minor: number;
  referral_tree_share_tahawy: string;
  transaction_referral_share_tahawy: string;
  horizontal_referral_rule_version: string | null;
  horizontal_referral_eligibility_snapshot_sha256: string | null;
};

export type FulfilledOrderReplayAllocationReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
    };
  };
};

const LOAD_FULFILLED_ORDER_REPLAY_ALLOCATION_SQL =
  "SELECT id,referral_channel_rule_version,referral_tree_rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE order_id=?";

/** Load the immutable commission-allocation snapshot used to verify a fulfillment retry. */
export async function loadFulfilledOrderReplayAllocation(
  db: FulfilledOrderReplayAllocationReader,
  orderId: string,
): Promise<FulfilledOrderReplayAllocation | null> {
  return db.prepare(LOAD_FULFILLED_ORDER_REPLAY_ALLOCATION_SQL)
    .bind(orderId)
    .first<FulfilledOrderReplayAllocation>();
}
