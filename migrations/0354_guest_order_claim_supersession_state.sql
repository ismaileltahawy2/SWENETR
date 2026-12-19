-- Separate challenge supersession from successful/failed consumption.
-- Expired and exhausted challenges remain immutable audit evidence but must
-- release the one-active-challenge slot after the resend cooldown.
ALTER TABLE guest_order_claim_challenges
  ADD COLUMN superseded_at TEXT
  CHECK (
    superseded_at IS NULL
    OR (consumed_at IS NULL AND superseded_at >= created_at)
  );

DROP INDEX IF EXISTS idx_guest_order_claim_one_active_per_order;
CREATE UNIQUE INDEX idx_guest_order_claim_one_active_per_order
  ON guest_order_claim_challenges(order_id)
  WHERE consumed_at IS NULL AND superseded_at IS NULL;

DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_state;
CREATE TRIGGER trg_guest_order_claim_challenge_state
BEFORE UPDATE OF attempts,consumed_at,superseded_at ON guest_order_claim_challenges
WHEN NOT (
  (
    NEW.attempts=OLD.attempts
    AND NEW.consumed_at IS OLD.consumed_at
    AND NEW.superseded_at IS OLD.superseded_at
  )
  OR (
    OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND NEW.attempts=OLD.attempts+1
    AND NEW.attempts<=5
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NULL
    AND OLD.expires_at>datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.attempts<5
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND NEW.consumed_at IS NOT NULL
    AND NEW.superseded_at IS NULL
    AND NEW.consumed_at<OLD.expires_at
    AND NEW.consumed_at<=datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NOT NULL
    AND NEW.superseded_at>=OLD.resend_after
    AND NEW.superseded_at<=datetime('now')
  )
)
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge may only advance one attempt, consume before expiry, or supersede after cooldown');
END;

DROP TRIGGER IF EXISTS trg_guest_order_claim_evidence_insert_guard;
CREATE TRIGGER trg_guest_order_claim_evidence_insert_guard
BEFORE INSERT ON guest_order_claim_evidence
WHEN NOT EXISTS (
  SELECT 1
  FROM guest_order_claim_challenges c
  JOIN orders o ON o.id=c.order_id
  JOIN users u ON u.id=NEW.customer_user_id
  WHERE c.id=NEW.challenge_id
    AND c.order_id=NEW.order_id
    AND c.contact_type=NEW.contact_type
    AND c.contact_digest=NEW.contact_digest
    AND c.consumed_at IS NOT NULL
    AND c.superseded_at IS NULL
    AND c.attempts < 5
    AND c.consumed_at <= NEW.verified_at
    AND c.expires_at >= NEW.verified_at
    AND NEW.verified_at <= datetime('now')
    AND c.requested_by_user_id=NEW.customer_user_id
    AND o.customer_user_id IS NULL
    AND u.role='customer'
    AND u.id IS NOT o.merchant_id
    AND (
      (NEW.contact_type='email' AND o.customer_email IS NOT NULL)
      OR (NEW.contact_type='phone' AND o.customer_phone IS NOT NULL)
    )
)
BEGIN
  SELECT RAISE(ABORT,'guest claim evidence requires an unexpired, unexhausted, non-superseded consumed challenge');
END;
