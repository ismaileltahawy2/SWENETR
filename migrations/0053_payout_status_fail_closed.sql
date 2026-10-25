-- Current ledger enums use payable/paid for Association rewards and
-- commission allocations. Fail closed on those real payout states until a
-- reviewed authorization, reconciliation, and payout workflow is implemented.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_unreviewed_payout
BEFORE UPDATE OF status ON commission_allocations
WHEN NEW.status IN ('payable', 'paid') AND OLD.status NOT IN ('payable', 'paid')
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot become payable or paid before reviewed payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_direct_payout_insert
BEFORE INSERT ON commission_allocations
WHEN NEW.status IN ('payable', 'paid')
BEGIN
  SELECT RAISE(ABORT, 'commission allocations must be created pending and paid only through reviewed payout controls');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_unreviewed_payout
BEFORE UPDATE OF status ON association_pool_rewards
WHEN NEW.status IN ('payable', 'paid') AND OLD.status NOT IN ('payable', 'paid')
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot become payable or paid before reviewed payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_direct_payout_insert
BEFORE INSERT ON association_pool_rewards
WHEN NEW.status IN ('payable', 'paid')
BEGIN
  SELECT RAISE(ABORT, 'Association rewards must be created held and paid only through reviewed payout controls');
END;
