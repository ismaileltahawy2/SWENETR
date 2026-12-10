-- A provider delivery failure is terminal but is not a successful OTP
-- consumption. Keep this fact distinct so failed delivery cannot create claim
-- evidence and does not reserve the order's active-challenge slot.
ALTER TABLE guest_order_claim_challenges
  ADD COLUMN delivery_failed_at TEXT
  CHECK (
    delivery_failed_at IS NULL
    OR (
      consumed_at IS NULL
      AND superseded_at IS NULL
      AND delivery_failed_at >= created_at
    )
  );

DROP INDEX IF EXISTS idx_guest_order_claim_one_active_per_order;
CREATE UNIQUE INDEX idx_guest_order_claim_one_active_per_order
  ON guest_order_claim_challenges(order_id)
  WHERE consumed_at IS NULL
    AND superseded_at IS NULL
    AND delivery_failed_at IS NULL;

DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_state;
CREATE TRIGGER trg_guest_order_claim_challenge_state
BEFORE UPDATE OF attempts,consumed_at,superseded_at,delivery_failed_at
ON guest_order_claim_challenges
WHEN NOT (
  (
    NEW.attempts=OLD.attempts
    AND NEW.consumed_at IS OLD.consumed_at
    AND NEW.superseded_at IS OLD.superseded_at
    AND NEW.delivery_failed_at IS OLD.delivery_failed_at
  )
  OR (
    OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND NEW.attempts=OLD.attempts+1
    AND NEW.attempts<=5
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NULL
    AND NEW.delivery_failed_at IS NULL
    AND OLD.expires_at>datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.attempts<5
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND NEW.consumed_at IS NOT NULL
    AND NEW.superseded_at IS NULL
    AND NEW.delivery_failed_at IS NULL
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
    AND NEW.superseded_at>=OLD.resend_after
    AND NEW.superseded_at<=datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.consumed_at IS NULL
    AND OLD.superseded_at IS NULL
    AND OLD.delivery_failed_at IS NULL
    AND NEW.consumed_at IS NULL
    AND NEW.superseded_at IS NULL
    AND NEW.delivery_failed_at IS NOT NULL
    AND NEW.delivery_failed_at>=OLD.created_at
    AND NEW.delivery_failed_at<=datetime('now')
  )
)
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge may only advance one attempt, consume before expiry, supersede after cooldown, or record delivery failure');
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
    AND c.delivery_failed_at IS NULL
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
  SELECT RAISE(ABORT,'guest claim evidence requires an unexpired, unexhausted, non-superseded, successfully delivered challenge');
END;
