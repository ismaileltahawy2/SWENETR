-- Product creation idempotency evidence is the immutable receipt for the original
-- normalized request. Listing fields (including price and stock) may change later.
-- Legacy products keep both receipt fields NULL.
CREATE TRIGGER IF NOT EXISTS trg_products_creation_receipt_pair_insert
BEFORE INSERT ON products
WHEN (NEW.creation_idempotency_key IS NULL) <> (NEW.creation_payload_hash IS NULL)
  OR (NEW.creation_idempotency_key IS NOT NULL AND length(trim(NEW.creation_idempotency_key)) = 0)
  OR (NEW.creation_payload_hash IS NOT NULL AND length(NEW.creation_payload_hash) <> 44)
BEGIN
  SELECT RAISE(ABORT,'product creation receipt requires a complete canonical key and SHA-256 fingerprint');
END;

CREATE TRIGGER IF NOT EXISTS trg_products_creation_receipt_immutable
BEFORE UPDATE OF creation_idempotency_key,creation_payload_hash ON products
WHEN OLD.creation_idempotency_key IS NOT NEW.creation_idempotency_key
  OR OLD.creation_payload_hash IS NOT NEW.creation_payload_hash
BEGIN
  SELECT RAISE(ABORT,'product creation receipt is immutable');
END;
