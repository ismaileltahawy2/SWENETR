-- Attribution is an immutable financial fact for every v2 referral reward,
-- not only while its reserve is held. Otherwise changing reserve status could
-- disable the held-reserve guard and make a settled reward reassignable.
DROP TRIGGER IF EXISTS trg_referral_tree_reward_identity_immutable;
CREATE TRIGGER trg_referral_tree_reward_identity_immutable
BEFORE UPDATE OF allocation_id, order_id, currency ON referral_tree_rewards
WHEN (NEW.allocation_id IS NOT OLD.allocation_id
   OR NEW.order_id IS NOT OLD.order_id
   OR NEW.currency IS NOT OLD.currency)
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree reward attribution is immutable');
END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_identity_immutable;
CREATE TRIGGER trg_transaction_referral_reward_identity_immutable
BEFORE UPDATE OF allocation_id, order_id, currency ON transaction_referral_rewards
WHEN (NEW.allocation_id IS NOT OLD.allocation_id
   OR NEW.order_id IS NOT OLD.order_id
   OR NEW.currency IS NOT OLD.currency)
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral reward attribution is immutable');
END;
