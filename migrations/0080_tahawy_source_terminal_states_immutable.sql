-- Terminal source entitlements must never be reopened after cancellation or reversal.
-- Corrections use new reviewed source/compensating entries; existing financial history
-- and aggregation claims remain append-only.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_terminal_status_immutable
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN OLD.status IN ('cancelled', 'reversed')
 AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward terminal status is immutable; use compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_terminal_status_immutable
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN OLD.status = 'reversed'
 AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward terminal status is immutable; use compensating entries');
END;
