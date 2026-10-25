-- Ledger rows represent positive monetary facts, never placeholders.
-- Zero-value Association rewards are skipped by the fulfillment writer; zero-value
-- reserves are skipped by their conditional INSERT statements as well.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_positive_amount
BEFORE INSERT ON commission_reserves
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'commission reserve amount must be positive');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_positive_amount
BEFORE INSERT ON association_pool_rewards
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'Association reward amount must be positive');
END;
