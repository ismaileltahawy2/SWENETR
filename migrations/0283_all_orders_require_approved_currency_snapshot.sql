-- Every newly created order must snapshot an owner-approved ISO currency definition.
-- The project is still under construction; this is not a legacy-order conversion.
CREATE TRIGGER trg_orders_require_approved_currency_snapshot
BEFORE INSERT ON orders
WHEN NOT EXISTS (
 SELECT 1
 FROM products p
 JOIN currency_definition_versions d
   ON d.id=p.currency_definition_version_id
 WHERE p.id=NEW.product_id
   AND p.currency=NEW.currency
   AND p.currency_minor_unit_precision=d.minor_unit_precision
   AND NEW.currency_minor_unit_precision=d.minor_unit_precision
   AND NEW.currency_definition_version_id=d.id
   AND d.approval_status='approved'
)
BEGIN
 SELECT RAISE(ABORT,'every new order requires the product approved immutable currency precision snapshot');
END;
