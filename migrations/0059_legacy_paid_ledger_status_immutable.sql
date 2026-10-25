-- Legacy payout states are financial history too. Even while payout transitions
-- remain fail-closed, direct SQL must not reopen already-payable or paid ledger rows.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_legacy_payout_status_immutable
BEFORE UPDATE OF status ON commission_allocations
WHEN OLD.status IN ('payable', 'paid') AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocation payout status is immutable until reviewed payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_legacy_payout_status_immutable
BEFORE UPDATE OF status ON association_pool_rewards
WHEN OLD.status IN ('payable', 'paid') AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'Association reward payout status is immutable until reviewed payout controls exist');
END;
