-- Payout/release transitions must remain fail-closed until the reviewed,
-- authorized reconciliation and payout workflow exists. A status column alone
-- is not proof of approval, so direct SQL writes cannot release held ledger funds.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_unreviewed_release
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'released' AND OLD.status <> 'released'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be released before reviewed payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_unreviewed_release
BEFORE UPDATE OF status ON association_pool_rewards
WHEN NEW.status = 'released' AND OLD.status <> 'released'
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot be released before reviewed payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_direct_released_insert
BEFORE INSERT ON association_pool_rewards
WHEN NEW.status = 'released'
BEGIN
  SELECT RAISE(ABORT, 'Association rewards must be created held and released only through reviewed payout controls');
END;
