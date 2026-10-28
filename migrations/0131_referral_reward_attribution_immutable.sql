-- A held v2 referral reward is bound to its original allocation/order/currency.
-- Amount adjustments remain governed by the exact append-only reclassification ledger.
CREATE TRIGGER trg_referral_tree_reward_identity_immutable
BEFORE UPDATE OF allocation_id, order_id, currency ON referral_tree_rewards
WHEN (NEW.allocation_id IS NOT OLD.allocation_id
   OR NEW.order_id IS NOT OLD.order_id
   OR NEW.currency IS NOT OLD.currency)
AND EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 referral tree reward update requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_transaction_referral_reward_identity_immutable
BEFORE UPDATE OF allocation_id, order_id, currency ON transaction_referral_rewards
WHEN (NEW.allocation_id IS NOT OLD.allocation_id
   OR NEW.order_id IS NOT OLD.order_id
   OR NEW.currency IS NOT OLD.currency)
AND EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 transaction referral reward update requires an exact reserve reclassification');
END;
