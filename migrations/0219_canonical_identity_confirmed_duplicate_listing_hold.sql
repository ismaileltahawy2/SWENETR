-- Confirmed duplicate identities are blocked from NEW listing creation.
-- Existing products, orders, routes and financial snapshots are untouched.
CREATE VIEW IF NOT EXISTS canonical_product_identity_listing_admission AS
SELECT
  i.id AS canonical_product_id,
  CASE WHEN EXISTS (
    SELECT 1
    FROM canonical_product_identity_duplicate_candidates c
    JOIN canonical_product_identity_duplicate_review_queue q
      ON q.candidate_id=c.id
    WHERE q.latest_adjudication_id IS NOT NULL
      AND q.outcome='duplicate_confirmed'
      AND (c.identity_a_id=i.id OR c.identity_b_id=i.id)
  ) THEN 0 ELSE 1 END AS new_listing_allowed,
  CASE WHEN EXISTS (
    SELECT 1
    FROM canonical_product_identity_duplicate_candidates c
    JOIN canonical_product_identity_duplicate_review_queue q
      ON q.candidate_id=c.id
    WHERE q.latest_adjudication_id IS NOT NULL
      AND q.outcome='duplicate_confirmed'
      AND (c.identity_a_id=i.id OR c.identity_b_id=i.id)
  ) THEN 'confirmed_duplicate_hold' ELSE 'eligible' END AS admission_state
FROM canonical_product_identities i;

CREATE TRIGGER IF NOT EXISTS trg_product_new_listing_requires_identity_admission
BEFORE INSERT ON products
WHEN NEW.canonical_product_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM canonical_product_identity_listing_admission a
    WHERE a.canonical_product_id=NEW.canonical_product_id
      AND a.new_listing_allowed=0
  )
BEGIN
  SELECT RAISE(ABORT, 'new product listing blocked: canonical identity has confirmed duplicate hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_product_identity_reassignment_requires_admission
BEFORE UPDATE OF canonical_product_id ON products
WHEN NEW.canonical_product_id IS NOT NULL
  AND NEW.canonical_product_id IS NOT OLD.canonical_product_id
  AND EXISTS (
    SELECT 1
    FROM canonical_product_identity_listing_admission a
    WHERE a.canonical_product_id=NEW.canonical_product_id
      AND a.new_listing_allowed=0
  )
BEGIN
  SELECT RAISE(ABORT, 'product identity reassignment blocked: canonical identity has confirmed duplicate hold');
END;
