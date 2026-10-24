-- Cancelled association rewards and released reserves are terminal ledger states.
-- Reopening them would silently reactivate historical accounting rows.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_cancelled_terminal
BEFORE UPDATE OF status ON association_pool_rewards
WHEN OLD.status = 'cancelled'
  AND NEW.status NOT IN ('cancelled','reversed')
BEGIN
  SELECT RAISE(ABORT, 'cancelled association rewards cannot be reopened');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_released_terminal
BEFORE UPDATE OF status ON commission_reserves
WHEN OLD.status = 'released'
  AND NEW.status NOT IN ('released','reversed')
BEGIN
  SELECT RAISE(ABORT, 'released commission reserves cannot be reopened');
END;
