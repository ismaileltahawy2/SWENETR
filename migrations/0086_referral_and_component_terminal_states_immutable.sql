-- Reversed/cancelled referral entitlements and reversed component accruals are
-- terminal accounting history. Recovery must use reviewed compensating entries,
-- never rewrite the original entitlement state.
CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_terminal_status_immutable
BEFORE UPDATE OF status ON transaction_referral_rewards
WHEN OLD.status IN ('cancelled', 'reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward terminal status is immutable; use compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_reversed_status_immutable
BEFORE UPDATE OF status ON commission_component_accruals
WHEN OLD.status = 'reversed'
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accrual reversed status is immutable; use compensating entries');
END;
