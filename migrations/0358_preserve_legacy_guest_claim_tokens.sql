-- Forward-compatible state guard: retain pre-0357 request tokens while binding all new tokens to confirmed delivery.
-- Existing pre-migration tokens remain usable, but legacy challenges without
-- this marker cannot mint additional cooldown tokens; they must age out and be
-- superseded before a fresh delivery flow is issued.
ALTER TABLE guest_order_claim_challenges
  ADD COLUMN delivery_confirmed_at TEXT
  CHECK (
    delivery_confirmed_at IS NULL
    OR delivery_confirmed_at >= created_at
  );

DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_state;
DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_state;
CREATE TRIGGER trg_guest_order_claim_challenge_state
BEFORE UPDATE OF attempts,consumed_at,superseded_at,delivery_failed_at,delivery_confirmed_at
ON guest_order_claim_challenges
WHEN NOT (
  (
    NEW.attempts=OLD.attempts
    AND NEW.consumed_at IS OLD.consumed_at
    AND NEW.superseded_at IS OLD.superseded_at
    AND NEW.delivery_failed_at IS OLD.delivery_failed_at
    AND NEW.delivery_confirmed_at IS OLD.delivery_confirmed_at
  )
  OR (
    OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND (OLD.delivery_confirmed_at IS NOT NULL OR EXISTS (SELECT 1 FROM guest_order_claim_challenge_tokens t WHERE t.challenge_id=OLD.id AND t.order_id=OLD.order_id AND t.requested_by_user_id=OLD.requested_by_user_id))
    AND NEW.attempts=OLD.attempts+1
    AND NEW.attempts<=5
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NULL
    AND NEW.delivery_failed_at IS NULL
    AND NEW.delivery_confirmed_at IS OLD.delivery_confirmed_at
    AND OLD.expires_at>datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.attempts<5
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND (OLD.delivery_confirmed_at IS NOT NULL OR EXISTS (SELECT 1 FROM guest_order_claim_challenge_tokens t WHERE t.challenge_id=OLD.id AND t.order_id=OLD.order_id AND t.requested_by_user_id=OLD.requested_by_user_id))
    AND NEW.consumed_at IS NOT NULL
    AND NEW.superseded_at IS NULL
    AND NEW.delivery_failed_at IS NULL
    AND NEW.delivery_confirmed_at IS OLD.delivery_confirmed_at
    AND NEW.consumed_at<OLD.expires_at
    AND NEW.consumed_at<=datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NOT NULL
    AND NEW.delivery_failed_at IS NULL
    AND NEW.delivery_confirmed_at IS OLD.delivery_confirmed_at
    AND NEW.superseded_at>=OLD.resend_after
    AND NEW.superseded_at<=datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND OLD.delivery_confirmed_at IS NULL
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NULL
    AND NEW.delivery_failed_at IS NOT NULL
    AND NEW.delivery_confirmed_at IS NULL
    AND NEW.delivery_failed_at>=OLD.created_at
    AND NEW.delivery_failed_at<=datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND OLD.delivery_confirmed_at IS NULL
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NULL
    AND NEW.delivery_failed_at IS NULL
    AND NEW.delivery_confirmed_at IS NOT NULL
    AND NEW.delivery_confirmed_at>=OLD.created_at
    AND NEW.delivery_confirmed_at<=datetime('now')
    AND NEW.delivery_confirmed_at<OLD.expires_at
    AND OLD.attempts<5
  )
)
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge state requires one valid delivery, attempt, consume, supersession, or failure transition');
END;

DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_token_insert_guard;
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
    AND c.delivery_confirmed_at IS NOT NULL
    AND c.attempts<5
    AND c.expires_at>datetime('now')
    AND NEW.created_at>=c.delivery_confirmed_at
    AND NEW.created_at<=datetime('now')
    AND o.customer_user_id IS NULL
    AND u.role='customer'
    AND u.id IS NOT o.merchant_id
)
BEGIN
  SELECT RAISE(ABORT,'guest claim request token requires a provider-confirmed active challenge');
END;
