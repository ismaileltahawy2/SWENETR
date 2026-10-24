-- Reversed association rewards and reserves are terminal ledger entries.
-- Keep their history immutable in status as well as in their monetary facts.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_reversed_terminal
BEFORE UPDATE OF status ON association_pool_rewards
WHEN OLD.status = 'reversed' AND NEW.status <> 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'reversed association rewards cannot be reopened');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reserve_reversed_terminal
BEFORE UPDATE OF status ON commission_reserves
WHEN OLD.status = 'reversed' AND NEW.status <> 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'reversed commission reserves cannot be reopened');
END;
