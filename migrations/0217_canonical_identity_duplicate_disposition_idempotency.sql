-- One disposition per adjudication makes client retries idempotent.
-- A new adjudication is required before a changed disposition can be recorded.
CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_identity_duplicate_disposition_one_per_adjudication
ON canonical_product_identity_duplicate_dispositions(adjudication_id);
