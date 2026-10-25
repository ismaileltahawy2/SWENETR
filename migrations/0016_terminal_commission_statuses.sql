-- Cancelled, reversed, and paid ledger states are terminal.
-- Pending/held records may move through authorized review workflows, but terminal records cannot reactivate.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_terminal_status
BEFORE UPDATE OF status ON commission_allocations
WHEN OLD.status IN ('cancelled','reversed','paid')
  AND NEW.status <> OLD.status
BEGIN
  SELECT RAISE(ABORT, 'terminal commission allocation status cannot be changed');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_terminal_status
BEFORE UPDATE OF status ON association_pool_rewards
WHEN OLD.status IN ('cancelled','reversed','paid')
  AND NEW.status <> OLD.status
BEGIN
  SELECT RAISE(ABORT, 'terminal Association reward status cannot be changed');
END;
