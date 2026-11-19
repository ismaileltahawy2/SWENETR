-- Vertical referral rewards share the same terminal-history rule as horizontal rewards.
-- A cancelled/reversed entitlement is historical accounting evidence; corrections
-- must use reviewed compensating entries rather than reopening the original row.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_terminal_status_immutable
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN OLD.status IN ('cancelled','reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward terminal status is immutable; use compensating entries');
END;
