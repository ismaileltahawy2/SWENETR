-- Durable actor/action audit evidence for referral settlement commits.
-- This records who committed the immutable held-reserve reclassification.
-- It does not authorize payout, release rewards, or mutate the reserve.
CREATE TABLE commission_referral_settlement_audit_events (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_settlements(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action = 'committed'),
  from_status TEXT NOT NULL CHECK (from_status = 'preparing'),
  to_status TEXT NOT NULL CHECK (to_status = 'committed'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL CHECK (
    length(created_at) = 19
    AND datetime(created_at) IS NOT NULL
    AND datetime(created_at) = created_at
  )
);

CREATE INDEX idx_commission_referral_settlement_audit_actor_created
  ON commission_referral_settlement_audit_events(actor_user_id, created_at, id);

-- An audit event can only be attached to the exact preparing settlement and
-- must repeat its immutable allocation/order/idempotency identity.
CREATE TRIGGER trg_commission_referral_settlement_audit_source_guard
BEFORE INSERT ON commission_referral_settlement_audit_events
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  WHERE s.id=NEW.settlement_id
    AND s.allocation_id=NEW.allocation_id
    AND s.order_id=NEW.order_id
    AND s.idempotency_key=NEW.idempotency_key
    AND s.status='preparing'
    AND NEW.action='committed'
    AND NEW.from_status='preparing'
    AND NEW.to_status='committed'
)
BEGIN
  SELECT RAISE(ABORT, 'referral settlement audit event must match an exact preparing settlement');
END;

-- A canonical commit timestamp must have one matching actor/action audit event.
-- Invalid timestamps deliberately fall through to migration 0134's more
-- specific canonical-timestamp guard.
CREATE TRIGGER trg_commission_referral_settlement_commit_requires_audit
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing'
  AND NEW.status='committed'
  AND NEW.committed_at IS NOT NULL
  AND length(NEW.committed_at)=19
  AND datetime(NEW.committed_at)=NEW.committed_at
  AND NOT EXISTS (
    SELECT 1
    FROM commission_referral_settlement_audit_events e
    WHERE e.settlement_id=NEW.id
      AND e.allocation_id=NEW.allocation_id
      AND e.order_id=NEW.order_id
      AND e.idempotency_key=NEW.idempotency_key
      AND e.action='committed'
      AND e.from_status='preparing'
      AND e.to_status='committed'
      AND e.created_at=NEW.committed_at
  )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement commit requires matching actor audit evidence');
END;

CREATE TRIGGER trg_commission_referral_settlement_audit_no_update
BEFORE UPDATE ON commission_referral_settlement_audit_events
BEGIN
  SELECT RAISE(ABORT, 'referral settlement audit events are immutable');
END;

CREATE TRIGGER trg_commission_referral_settlement_audit_no_delete
BEFORE DELETE ON commission_referral_settlement_audit_events
BEGIN
  SELECT RAISE(ABORT, 'referral settlement audit events are append-only');
END;
