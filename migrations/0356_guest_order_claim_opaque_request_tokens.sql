-- A per-request opaque token decouples public verification handles from
-- the internal challenge primary key. Repeated cooldown requests receive fresh
-- tokens, preventing stable challenge IDs from becoming an order-enumeration
-- side channel. Tokens are append-only and valid only while their challenge remains active.
CREATE TABLE guest_order_claim_challenge_tokens (
  token_digest TEXT PRIMARY KEY
    CHECK (length(token_digest)=64 AND token_digest NOT GLOB '*[^0-9a-f]*'),
  order_id TEXT NOT NULL REFERENCES orders(id),
  challenge_id TEXT NOT NULL REFERENCES guest_order_claim_challenges(id),
  requested_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_guest_order_claim_challenge_tokens_challenge_created
  ON guest_order_claim_challenge_tokens(challenge_id,created_at DESC);

CREATE TRIGGER trg_guest_order_claim_challenge_token_insert_guard
BEFORE INSERT ON guest_order_claim_challenge_tokens
WHEN NOT EXISTS (
  SELECT 1
  FROM guest_order_claim_challenges c
  JOIN orders o ON o.id=c.order_id
  JOIN users u ON u.id=NEW.requested_by_user_id
  WHERE c.id=NEW.challenge_id
    AND c.order_id=NEW.order_id
    AND c.requested_by_user_id=NEW.requested_by_user_id
    AND c.consumed_at IS NULL
    AND c.superseded_at IS NULL
    AND c.delivery_failed_at IS NULL
    AND c.attempts<5
    AND c.expires_at>datetime('now')
    AND NEW.created_at>=c.created_at
    AND NEW.created_at<=datetime('now')
    AND o.customer_user_id IS NULL
    AND u.role='customer'
    AND u.id IS NOT o.merchant_id
)
BEGIN
  SELECT RAISE(ABORT,'guest claim request token requires an active challenge owned by the requesting customer');
END;

CREATE TRIGGER trg_guest_order_claim_challenge_token_no_update
BEFORE UPDATE ON guest_order_claim_challenge_tokens
BEGIN
  SELECT RAISE(ABORT,'guest claim request tokens are immutable');
END;

CREATE TRIGGER trg_guest_order_claim_challenge_token_no_delete
BEFORE DELETE ON guest_order_claim_challenge_tokens
BEGIN
  SELECT RAISE(ABORT,'guest claim request tokens are append-only');
END;
