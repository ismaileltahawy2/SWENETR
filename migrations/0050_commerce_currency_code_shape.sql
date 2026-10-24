-- Currency identifiers stored in commerce ledgers use ISO-style three-letter
-- uppercase codes. This validates code shape only; currency support and precision
-- remain the responsibility of the runtime currency registry.
CREATE TRIGGER IF NOT EXISTS trg_products_currency_code_insert
BEFORE INSERT ON products
WHEN length(NEW.currency) <> 3 OR NEW.currency GLOB '*[^A-Z]*'
BEGIN
  SELECT RAISE(ABORT, 'currency must be a three-letter uppercase code');
END;

CREATE TRIGGER IF NOT EXISTS trg_products_currency_code_update
BEFORE UPDATE OF currency ON products
WHEN length(NEW.currency) <> 3 OR NEW.currency GLOB '*[^A-Z]*'
BEGIN
  SELECT RAISE(ABORT, 'currency must be a three-letter uppercase code');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_currency_code_insert
BEFORE INSERT ON orders
WHEN length(NEW.currency) <> 3 OR NEW.currency GLOB '*[^A-Z]*'
BEGIN
  SELECT RAISE(ABORT, 'currency must be a three-letter uppercase code');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_currency_code_update
BEFORE UPDATE OF currency ON orders
WHEN length(NEW.currency) <> 3 OR NEW.currency GLOB '*[^A-Z]*'
BEGIN
  SELECT RAISE(ABORT, 'currency must be a three-letter uppercase code');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_currency_code_insert
BEFORE INSERT ON commission_allocations
WHEN length(NEW.currency) <> 3 OR NEW.currency GLOB '*[^A-Z]*'
BEGIN
  SELECT RAISE(ABORT, 'currency must be a three-letter uppercase code');
END;
