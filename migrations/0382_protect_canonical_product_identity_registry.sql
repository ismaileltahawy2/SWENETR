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

CREATE TRIGGER trg_canonical_product_identity_facts_immutable
BEFORE UPDATE OF id,brand,model,variant,capacity_spec,memory_spec,color,condition,
  region_version,barcode,canonical_key,created_at
ON canonical_product_identities
BEGIN
  SELECT RAISE(ABORT,'canonical product identity facts are immutable; use the review status workflow');
END;

CREATE TRIGGER trg_canonical_product_identity_review_timestamp_guard
BEFORE UPDATE OF verification_status,verified_at ON canonical_product_identities
WHEN NOT (
  (NEW.verification_status='verified' AND NEW.verified_at IS NOT NULL)
  OR (NEW.verification_status<>'verified' AND NEW.verified_at IS NULL)
)
BEGIN
  SELECT RAISE(ABORT,'canonical identity verified_at must match its review status');
END;
