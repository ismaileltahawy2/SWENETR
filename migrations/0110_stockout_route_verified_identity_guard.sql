-- A caller-supplied identity_verified flag is not proof. Require the canonical
-- identity row itself to be verified before accepting a durable route.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_canonical_identity_verified
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM canonical_product_identities identity
  WHERE identity.id = NEW.canonical_product_id
    AND identity.verification_status = 'verified'
    AND identity.canonical_key IS NOT NULL
    AND length(trim(identity.canonical_key)) > 0
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires a verified canonical product identity');
END;
