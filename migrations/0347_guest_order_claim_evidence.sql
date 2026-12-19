-- Guest order account-claim persistence boundary.
-- Delivery and verification handlers must use a real server-side provider; this
-- migration deliberately does not make an unverified contact an identity proof.
CREATE TABLE guest_order_claim_challenges (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  requested_by_user_id TEXT NOT NULL REFERENCES users(id),
  contact_type TEXT NOT NULL CHECK (contact_type IN ('email','phone')),
  contact_digest TEXT NOT NULL CHECK (length(contact_digest)=64),
  challenge_digest TEXT NOT NULL CHECK (length(challenge_digest)=64),
  expires_at TEXT NOT NULL,
  resend_after TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (consumed_at IS NULL OR consumed_at >= created_at),
  CHECK (expires_at > created_at),
  CHECK (resend_after > created_at AND resend_after <= expires_at)
);

CREATE INDEX idx_guest_order_claim_challenge_order
  ON guest_order_claim_challenges(order_id, created_at DESC);
CREATE INDEX idx_guest_order_claim_challenge_requester
  ON guest_order_claim_challenges(requested_by_user_id, created_at DESC);
CREATE UNIQUE INDEX idx_guest_order_claim_one_active_per_order
  ON guest_order_claim_challenges(order_id) WHERE consumed_at IS NULL;

CREATE TABLE guest_order_claim_evidence (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  challenge_id TEXT NOT NULL UNIQUE REFERENCES guest_order_claim_challenges(id),
  customer_user_id TEXT NOT NULL REFERENCES users(id),
  contact_type TEXT NOT NULL CHECK (contact_type IN ('email','phone')),
  contact_digest TEXT NOT NULL CHECK (length(contact_digest)=64),
  verified_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (length(id) BETWEEN 1 AND 120)
);

CREATE TRIGGER trg_guest_order_claim_challenge_identity
BEFORE INSERT ON guest_order_claim_challenges
WHEN NOT EXISTS (
  SELECT 1
  FROM orders o
  JOIN users u ON u.id=NEW.requested_by_user_id
  WHERE o.id=NEW.order_id
    AND o.customer_user_id IS NULL
    AND u.role='customer'
    AND u.id IS NOT o.merchant_id
    AND (
      (NEW.contact_type='email' AND o.customer_email IS NOT NULL)
      OR (NEW.contact_type='phone' AND o.customer_phone IS NOT NULL)
    )
)
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge requires an unclaimed guest order and customer account');
END;

CREATE TRIGGER trg_guest_order_claim_challenge_immutable
BEFORE UPDATE OF id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after,created_at
ON guest_order_claim_challenges
WHEN NEW.id IS NOT OLD.id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.requested_by_user_id IS NOT OLD.requested_by_user_id
  OR NEW.contact_type IS NOT OLD.contact_type
  OR NEW.contact_digest IS NOT OLD.contact_digest
  OR NEW.challenge_digest IS NOT OLD.challenge_digest
  OR NEW.expires_at IS NOT OLD.expires_at
  OR NEW.resend_after IS NOT OLD.resend_after
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge identity and digest are immutable');
END;

CREATE TRIGGER trg_guest_order_claim_challenge_state
BEFORE UPDATE OF attempts,consumed_at ON guest_order_claim_challenges
WHEN NOT (
  (NEW.attempts=OLD.attempts AND NEW.consumed_at IS OLD.consumed_at)
  OR (OLD.consumed_at IS NULL AND NEW.attempts=OLD.attempts+1 AND NEW.attempts<=5 AND NEW.consumed_at IS NULL)
  OR (NEW.attempts=OLD.attempts AND OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL)
)
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge state may only advance by one attempt or one consumption');
END;

CREATE TRIGGER trg_guest_order_claim_challenge_no_delete
BEFORE DELETE ON guest_order_claim_challenges
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge evidence is retained');
END;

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
  SELECT RAISE(ABORT,'guest claim evidence requires a consumed matching challenge and customer identity');
END;

CREATE TRIGGER trg_guest_order_claim_evidence_no_update
BEFORE UPDATE ON guest_order_claim_evidence
BEGIN
  SELECT RAISE(ABORT,'guest order claim evidence is immutable');
END;

CREATE TRIGGER trg_guest_order_claim_evidence_no_delete
BEFORE DELETE ON guest_order_claim_evidence
BEGIN
  SELECT RAISE(ABORT,'guest order claim evidence is immutable');
END;

-- Replace the historical absolute identity lock with the one narrowly scoped,
-- evidence-backed NULL -> customer transition. Every other mutation stays blocked.
DROP TRIGGER IF EXISTS trg_order_customer_identity_immutable;

CREATE TRIGGER trg_order_customer_identity_immutable
BEFORE UPDATE OF customer_user_id ON orders
WHEN NEW.customer_user_id IS NOT OLD.customer_user_id
 AND NOT (
   OLD.customer_user_id IS NULL
   AND NEW.customer_user_id IS NOT NULL
   AND EXISTS (
     SELECT 1
     FROM guest_order_claim_evidence e
     JOIN users u ON u.id=e.customer_user_id
     WHERE e.order_id=OLD.id
       AND e.customer_user_id=NEW.customer_user_id
       AND u.role='customer'
       AND u.id IS NOT OLD.merchant_id
   )
 )
BEGIN
  SELECT RAISE(ABORT,'order customer identity may change only through a verified guest claim');
END;
