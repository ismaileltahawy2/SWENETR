-- Bind a product creation idempotency key to the complete normalized request payload.
-- This also covers optional specification fields when no canonical identity is created.
ALTER TABLE products
  ADD COLUMN creation_payload_hash TEXT;
