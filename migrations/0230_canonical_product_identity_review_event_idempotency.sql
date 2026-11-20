-- Reviewer identity-state transitions are append-only and retryable by caller key.
-- Existing event history remains intact with NULL idempotency keys.
ALTER TABLE canonical_product_identity_events
  ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_product_identity_events_idempotency
  ON canonical_product_identity_events(idempotency_key)
  WHERE idempotency_key IS NOT NULL;
