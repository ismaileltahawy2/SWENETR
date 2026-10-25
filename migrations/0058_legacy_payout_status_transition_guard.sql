-- Fail closed even for legacy rows already marked payable. A direct transition
-- from payable to paid must not bypass the reviewed payout workflow.
DROP TRIGGER IF EXISTS trg_commission_allocations_no_unreviewed_payout;
CREATE TRIGGER trg_commission_allocations_no_unreviewed_payout
BEFORE UPDATE OF status ON commission_allocations
WHEN NEW.status IN ('payable', 'paid') AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot become payable or paid before reviewed payout controls exist');
END;

DROP TRIGGER IF EXISTS trg_association_rewards_no_unreviewed_payout;
CREATE TRIGGER trg_association_rewards_no_unreviewed_payout
BEFORE UPDATE OF status ON association_pool_rewards
WHEN NEW.status IN ('payable', 'paid') AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot become payable or paid before reviewed payout controls exist');
END;
