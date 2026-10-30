-- Canonicalize idempotency-key boundaries before relying on UNIQUE constraints.
-- SQLite's default trim() removes spaces only; include ASCII horizontal/vertical
-- whitespace so equivalent opaque keys cannot bypass uniqueness with tabs/newlines.
CREATE TRIGGER trg_commission_referral_settlement_idempotency_key_canonical
BEFORE INSERT ON commission_referral_settlements
WHEN NEW.idempotency_key IS NULL
  OR length(trim(NEW.idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
  OR NEW.idempotency_key<>trim(NEW.idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
BEGIN
  SELECT RAISE(ABORT, 'referral settlement idempotency key must be canonical');
END;

CREATE TRIGGER trg_commission_reserve_reclassification_idempotency_key_canonical
BEFORE INSERT ON commission_reserve_reclassifications
WHEN NEW.idempotency_key IS NULL
  OR length(trim(NEW.idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
  OR NEW.idempotency_key<>trim(NEW.idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
BEGIN
  SELECT RAISE(ABORT, 'referral reserve reclassification idempotency key must be canonical');
END;
