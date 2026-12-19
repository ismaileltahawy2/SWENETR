-- Tighten the guest-claim database boundary: a challenge that exhausted all
-- verification attempts must never be consumable or support claim evidence.
DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_state;
CREATE TRIGGER trg_guest_order_claim_challenge_state
BEFORE UPDATE OF attempts,consumed_at ON guest_order_claim_challenges
WHEN NOT (
  (NEW.attempts=OLD.attempts AND NEW.consumed_at IS OLD.consumed_at)
  OR (OLD.consumed_at IS NULL AND NEW.attempts=OLD.attempts+1 AND NEW.attempts<=5 AND NEW.consumed_at IS NULL)
  OR (NEW.attempts=OLD.attempts AND OLD.attempts<5 AND OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL)
)
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge state may only advance before the attempt limit');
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
  SELECT RAISE(ABORT,'guest claim evidence requires an unexhausted consumed matching challenge');
END;
