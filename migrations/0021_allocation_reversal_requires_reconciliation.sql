-- An allocation may be cancelled or reversed only after its child ledger rows
-- have been reconciled. This prevents an apparently reversed parent from leaving
-- active rewards or reserves behind.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_requires_reconciled_children
BEFORE UPDATE OF status ON commission_allocations
WHEN OLD.status NOT IN ('cancelled','reversed')
  AND NEW.status IN ('cancelled','reversed')
  AND (
    EXISTS (
      SELECT 1 FROM association_pool_rewards r
      WHERE r.allocation_id = OLD.id
        AND r.status NOT IN ('cancelled','reversed')
    )
    OR EXISTS (
      SELECT 1 FROM commission_reserves c
      WHERE c.allocation_id = OLD.id
        AND c.status <> 'reversed'
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'commission allocation cannot be cancelled or reversed before child ledger entries are reconciled');
END;
