-- Zero-value Association rewards are not payable ledger entries and can occupy
-- the UNIQUE(order_id, merchant_id) slot, preventing a later valid reward.
CREATE TRIGGER IF NOT EXISTS trg_association_rewards_positive_amount_insert
BEFORE INSERT ON association_pool_rewards
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'Association rewards must have a positive amount');
END;

-- Preserve the invariant if a future schema version permits amount corrections.
CREATE TRIGGER IF NOT EXISTS trg_association_rewards_positive_amount_update
BEFORE UPDATE OF amount_minor ON association_pool_rewards
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'Association rewards must have a positive amount');
END;
