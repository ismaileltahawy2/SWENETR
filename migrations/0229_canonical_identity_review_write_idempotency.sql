-- Client-supplied idempotency keys make append-only reviewer grant/revoke and
-- duplicate adjudication writes safe to retry after an ambiguous acknowledgement.
-- Nullable columns preserve all historical evidence; new API writes require UUID keys.
ALTER TABLE canonical_identity_reviewer_authorization_events
  ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_identity_reviewer_authorization_idempotency
  ON canonical_identity_reviewer_authorization_events(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE canonical_product_identity_duplicate_adjudications
  ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_identity_duplicate_adjudication_idempotency
  ON canonical_product_identity_duplicate_adjudications(idempotency_key)
  WHERE idempotency_key IS NOT NULL;
