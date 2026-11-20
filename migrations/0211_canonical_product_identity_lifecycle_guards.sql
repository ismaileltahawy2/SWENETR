-- Canonical product identities are durable shared specifications, not editable product labels.
-- A correction creates a new identity; it never rewrites the identity used by historical orders.
CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_specification_immutable
BEFORE UPDATE OF brand, model, variant, capacity_spec, memory_spec, color,
  condition, region_version, barcode, canonical_key
ON canonical_product_identities
BEGIN
  SELECT RAISE(ABORT, 'canonical product identity specification is immutable; create a new identity');
END;

-- Referenced identities cannot be physically removed. Unreferenced legacy rows remain
-- visible in the lifecycle view for explicit review; this migration performs no cleanup.
CREATE TRIGGER IF NOT EXISTS trg_canonical_identity_referenced_no_delete
BEFORE DELETE ON canonical_product_identities
WHEN EXISTS (SELECT 1 FROM products WHERE canonical_product_id = OLD.id)
  OR EXISTS (SELECT 1 FROM orders WHERE canonical_product_id = OLD.id)
  OR EXISTS (SELECT 1 FROM canonical_product_identity_events WHERE canonical_product_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'canonical product identity is referenced by durable history and cannot be deleted');
END;

-- Unique canonical_key already prevents duplicate keys. This view distinguishes
-- unreferenced legacy/orphan rows from identities used by current listings or orders.
CREATE VIEW IF NOT EXISTS canonical_product_identity_lifecycle AS
SELECT
  i.id,
  i.canonical_key,
  i.verification_status,
  i.created_at,
  (SELECT COUNT(*) FROM products p WHERE p.canonical_product_id = i.id) AS product_reference_count,
  (SELECT COUNT(*) FROM orders o WHERE o.canonical_product_id = i.id) AS order_reference_count,
  (SELECT COUNT(*) FROM canonical_product_identity_events e WHERE e.canonical_product_id = i.id) AS review_event_count,
  CASE
    WHEN EXISTS (SELECT 1 FROM orders o WHERE o.canonical_product_id = i.id) THEN 'historically_referenced'
    WHEN EXISTS (SELECT 1 FROM products p WHERE p.canonical_product_id = i.id) THEN 'listing_referenced'
    WHEN EXISTS (SELECT 1 FROM canonical_product_identity_events e WHERE e.canonical_product_id = i.id) THEN 'reviewed_unreferenced'
    ELSE 'orphaned_unreferenced'
  END AS lifecycle_state
FROM canonical_product_identities i;
