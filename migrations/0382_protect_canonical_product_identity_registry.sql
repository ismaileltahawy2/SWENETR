-- Canonical identity IDs and keys are durable registry identities. Review status
-- remains mutable through the authorized UPDATE workflow, but REPLACE and DELETE
-- must not detach products or erase the identity's audit history.
CREATE TRIGGER trg_canonical_product_identity_reject_replacement
BEFORE INSERT ON canonical_product_identities
WHEN EXISTS (
  SELECT 1 FROM canonical_product_identities existing
  WHERE existing.id=NEW.id
     OR existing.canonical_key=NEW.canonical_key
)
BEGIN
  SELECT RAISE(ABORT,'canonical product identity cannot be replaced');
END;

CREATE TRIGGER trg_canonical_product_identity_reject_delete
BEFORE DELETE ON canonical_product_identities
BEGIN
  SELECT RAISE(ABORT,'canonical product identity is permanent; change review status instead');
END;
