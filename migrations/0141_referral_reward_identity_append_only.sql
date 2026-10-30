-- A reclassification row points to a reward by its primary key. Changing that
-- key or deleting the reward would orphan the immutable reserve destination.
-- V2 referral reward rows are append-only financial facts.
CREATE TRIGGER trg_referral_tree_reward_id_immutable
BEFORE UPDATE OF id ON referral_tree_rewards
WHEN NEW.id IS NOT OLD.id
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree reward identity is immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_id_immutable
BEFORE UPDATE OF id ON transaction_referral_rewards
WHEN NEW.id IS NOT OLD.id
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral reward identity is immutable');
END;

CREATE TRIGGER trg_referral_tree_reward_no_delete
BEFORE DELETE ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree rewards are append-only; use compensating entries');
END;

CREATE TRIGGER trg_transaction_referral_reward_no_delete
BEFORE DELETE ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral rewards are append-only; use compensating entries');
END;
