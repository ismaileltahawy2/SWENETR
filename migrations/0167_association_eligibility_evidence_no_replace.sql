-- Protect Association eligibility source records against INSERT OR REPLACE.
-- Membership status and canonical identity verification status may change only
-- through their reviewed UPDATE workflows; REPLACE must not delete/reinsert
-- these rows and bypass those workflows or reset their provenance.
CREATE TRIGGER IF NOT EXISTS trg_merchant_association_memberships_no_replace
BEFORE INSERT ON merchant_association_memberships
WHEN EXISTS (
  SELECT 1 FROM merchant_association_memberships existing
  WHERE existing.merchant_id=NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Association membership identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_product_identities_no_replace
BEFORE INSERT ON canonical_product_identities
WHEN EXISTS (
  SELECT 1 FROM canonical_product_identities existing
  WHERE existing.id=NEW.id
     OR existing.canonical_key=NEW.canonical_key
)
BEGIN
  SELECT RAISE(ABORT, 'canonical product identity records cannot be replaced');
END;
