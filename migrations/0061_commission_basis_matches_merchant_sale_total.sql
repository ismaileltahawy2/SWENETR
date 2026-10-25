-- The approved merchant-listed-price model charges SWENETR commission separately.
-- For new orders, commission basis must equal the sale total; retain the legacy
-- zero sentinel only so the existing AFTER INSERT default can set it to total_minor.
-- Existing historical rows are not rewritten by this guard.
CREATE TRIGGER IF NOT EXISTS trg_order_commission_basis_matches_sale_insert
BEFORE INSERT ON orders
WHEN NEW.commission_basis_minor NOT IN (0, NEW.total_minor)
BEGIN
  SELECT RAISE(ABORT, 'commission basis must equal the merchant-listed sale total');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_commission_basis_matches_sale_update
BEFORE UPDATE OF commission_basis_minor, total_minor ON orders
WHEN NEW.commission_basis_minor <> NEW.total_minor
BEGIN
  SELECT RAISE(ABORT, 'commission basis must equal the merchant-listed sale total');
END;
