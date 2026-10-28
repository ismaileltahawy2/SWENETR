-- The legacy year/sales guard counted fulfilled orders by origin product ID,
-- which conflicts with the canonical-identity rule enforced by migration 0123.
-- Keep its trusted identity/year invariant, but let 0123 validate real sales
-- across the exact canonical product identity rather than only one listing.
DROP TRIGGER IF EXISTS trg_stockout_route_year_and_fulfilled_sales_guard;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_verified_year_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN canonical_product_identities identity
    ON identity.id = origin.canonical_product_id
  WHERE origin.id = NEW.original_product_id
    AND origin.canonical_product_id = NEW.canonical_product_id
    AND identity.verification_status = 'verified'
    AND json_valid(identity.canonical_key)
    AND lower(trim(NEW.manufacturing_year)) =
      lower(trim(json_extract(identity.canonical_key, '$[2]')))
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires matching verified manufacturing year');
END;
