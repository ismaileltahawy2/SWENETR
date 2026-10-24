-- Allocation cancellation/reversal changes financial history and must remain
-- blocked until reviewed reconciliation can record an auditable compensating entry.
-- Already-terminal rows are handled by the separate terminal immutability guard.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_unreviewed_reconciliation_update
BEFORE UPDATE OF status ON commission_allocations
WHEN NEW.status IN ('cancelled', 'reversed')
  AND OLD.status NOT IN ('cancelled', 'reversed')
  AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot be cancelled or reversed before reviewed reconciliation controls exist');
END;
