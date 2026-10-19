-- Additive integrity guards for the existing commerce schema.
-- The live D1 database already has migration history through 0004; do not
-- recreate existing tables or change historical migration filenames here.
-- Reject inconsistent monetary totals at the database boundary.
CREATE TRIGGER IF NOT EXISTS trg_orders_total_insert
BEFORE INSERT ON orders
WHEN NEW.quantity <= 0
  OR NEW.unit_price_minor < 0
  OR NEW.total_minor < 0
  OR NEW.total_minor != NEW.quantity * NEW.unit_price_minor
BEGIN
  SELECT RAISE(ABORT, 'invalid order quantity or monetary total');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_total_update
BEFORE UPDATE OF quantity, unit_price_minor, total_minor ON orders
WHEN NEW.quantity <= 0
  OR NEW.unit_price_minor < 0
  OR NEW.total_minor < 0
  OR NEW.total_minor != NEW.quantity * NEW.unit_price_minor
BEGIN
  SELECT RAISE(ABORT, 'invalid order quantity or monetary total');
END;
