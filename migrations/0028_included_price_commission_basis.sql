-- Add a separate commission basis while preserving every historical order's basis.
ALTER TABLE orders ADD COLUMN commission_basis_minor INTEGER NOT NULL DEFAULT 0
  CHECK (commission_basis_minor >= 0);

UPDATE orders
SET commission_basis_minor = total_minor
WHERE commission_basis_minor = 0;

-- Legacy insert paths that omit the new field retain their old semantics: their
-- commission basis is the historical payable total. Updated order handlers must
-- pass the merchant base amount explicitly to activate included-price accounting.
CREATE TRIGGER IF NOT EXISTS trg_order_commission_basis_default
AFTER INSERT ON orders
WHEN NEW.commission_basis_minor = 0
BEGIN
  UPDATE orders SET commission_basis_minor = NEW.total_minor WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_commission_basis_valid_on_insert
BEFORE INSERT ON orders
WHEN NEW.commission_basis_minor > NEW.total_minor
BEGIN
  SELECT RAISE(ABORT, 'invalid order commission basis');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_commission_basis_valid_on_update
BEFORE UPDATE OF commission_basis_minor, total_minor ON orders
WHEN NEW.commission_basis_minor < 1
  OR NEW.commission_basis_minor > NEW.total_minor
BEGIN
  SELECT RAISE(ABORT, 'invalid order commission basis');
END;

-- A commission allocation must match the immutable base amount, not the customer payable total.
DROP TRIGGER trg_commission_allocation_matches_accepted_order;
CREATE TRIGGER trg_commission_allocation_matches_accepted_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND status = 'accepted'
    AND commission_basis_minor = NEW.gross_minor
    AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation basis mismatch');
END;

-- Once allocated, neither payable amount nor commission basis may be rewritten.
DROP TRIGGER trg_allocated_order_financial_basis_immutable;
CREATE TRIGGER trg_allocated_order_financial_basis_immutable
BEFORE UPDATE OF total_minor, commission_basis_minor, currency ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
AND (
  NEW.total_minor <> OLD.total_minor
  OR NEW.commission_basis_minor <> OLD.commission_basis_minor
  OR NEW.currency <> OLD.currency
)
BEGIN
  SELECT RAISE(ABORT, 'allocated order financial basis is immutable');
END;
