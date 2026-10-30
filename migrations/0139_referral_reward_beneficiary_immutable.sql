-- Beneficiary identity is an immutable financial attribution fact for v2
-- referral rewards. Insert-time snapshot membership is insufficient if a later
-- UPDATE can reassign the reward to another account.
CREATE TRIGGER trg_referral_tree_reward_beneficiary_immutable
BEFORE UPDATE OF beneficiary_user_id ON referral_tree_rewards
WHEN NEW.beneficiary_user_id IS NOT OLD.beneficiary_user_id
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree reward beneficiary attribution is immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_beneficiary_immutable
BEFORE UPDATE OF beneficiary_merchant_id ON transaction_referral_rewards
WHEN NEW.beneficiary_merchant_id IS NOT OLD.beneficiary_merchant_id
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral reward beneficiary attribution is immutable');
END;
