-- Snapshot numeric currency precision at the product-price and order boundaries.
-- EGP is the only currency created by the current merchant product API, which
-- converts entered major units with exactly two decimal places. Existing EGP
-- rows can therefore be backfilled from that historical writer contract.
-- Other currencies remain NULL until a reviewed currency-definition registry
-- can establish their precision and release provenance.
ALTER TABLE products
  ADD COLUMN currency_minor_digits INTEGER
  CHECK (currency_minor_digits IS NULL OR currency_minor_digits BETWEEN 0 AND 4);

ALTER TABLE orders
  ADD COLUMN currency_minor_digits INTEGER
  CHECK (currency_minor_digits IS NULL OR currency_minor_digits BETWEEN 0 AND 4);

UPDATE products
SET currency_minor_digits=2
WHERE currency='EGP' AND currency_minor_digits IS NULL;

UPDATE orders
SET currency_minor_digits=2
WHERE currency='EGP'
  AND currency_minor_digits IS NULL
  AND EXISTS (
    SELECT 1 FROM products p
    WHERE p.id=orders.product_id AND p.currency='EGP'
      AND p.currency_minor_digits=2
  );

-- Keep compatibility for existing EGP-only SQL fixtures and legacy insert
-- callers. This is not a generic fallback: no other currency is assigned digits.
CREATE TRIGGER IF NOT EXISTS trg_product_currency_precision_supported_on_insert
BEFORE INSERT ON products
WHEN (
  NEW.currency='EGP'
  AND NEW.currency_minor_digits IS NOT NULL
  AND NEW.currency_minor_digits<>2
) OR (
  NEW.currency<>'EGP'
  AND NEW.currency_minor_digits IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'new product precision must match the current reviewed EGP-only creation path');
END;

CREATE TRIGGER IF NOT EXISTS trg_product_egp_precision_snapshot_on_insert
AFTER INSERT ON products
WHEN NEW.currency='EGP' AND NEW.currency_minor_digits IS NULL
BEGIN
  UPDATE products SET currency_minor_digits=2 WHERE id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_product_currency_precision_immutable
BEFORE UPDATE OF currency_minor_digits ON products
WHEN NEW.currency_minor_digits IS NOT OLD.currency_minor_digits
 AND NOT (
   OLD.currency_minor_digits IS NULL
   AND NEW.currency_minor_digits=2
   AND OLD.currency='EGP'
 )
BEGIN
  SELECT RAISE(ABORT, 'product currency precision is immutable after its source snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_product_currency_immutable_after_precision
BEFORE UPDATE OF currency ON products
WHEN OLD.currency_minor_digits IS NOT NULL
 AND NEW.currency IS NOT OLD.currency
BEGIN
  SELECT RAISE(ABORT, 'product currency cannot change after its precision snapshot; create a new product price version');
END;

-- An order can only inherit a known precision snapshot from the exact product
-- and currency it purchases. NULL order precision is populated by the AFTER
-- trigger below; a caller-supplied value must already match the product.
CREATE TRIGGER IF NOT EXISTS trg_order_precision_matches_product_on_insert
BEFORE INSERT ON orders
WHEN NOT EXISTS (
  SELECT 1 FROM products p
  WHERE p.id=NEW.product_id
    AND p.currency=NEW.currency
    AND p.currency_minor_digits IS NOT NULL
    AND (
      NEW.currency_minor_digits IS NULL
      OR NEW.currency_minor_digits=p.currency_minor_digits
    )
)
BEGIN
  SELECT RAISE(ABORT, 'order requires the exact product currency precision snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_precision_snapshot_on_insert
AFTER INSERT ON orders
WHEN NEW.currency_minor_digits IS NULL
BEGIN
  UPDATE orders
  SET currency_minor_digits=(
    SELECT p.currency_minor_digits FROM products p
    WHERE p.id=NEW.product_id AND p.currency=NEW.currency
  )
  WHERE id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_currency_precision_immutable
BEFORE UPDATE OF currency_minor_digits ON orders
WHEN NEW.currency_minor_digits IS NOT OLD.currency_minor_digits
 AND NOT (
   OLD.currency_minor_digits IS NULL
   AND NEW.currency_minor_digits=(
     SELECT p.currency_minor_digits FROM products p
     WHERE p.id=OLD.product_id AND p.currency=OLD.currency
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'order currency precision is an immutable product-price snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_currency_snapshot_immutable
BEFORE UPDATE OF currency,product_id ON orders
WHEN NEW.currency IS NOT OLD.currency OR NEW.product_id IS NOT OLD.product_id
BEGIN
  SELECT RAISE(ABORT, 'order product and currency snapshots cannot be rewritten');
END;
