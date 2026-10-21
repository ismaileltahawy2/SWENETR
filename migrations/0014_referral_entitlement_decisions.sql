-- Immutable, evidence-backed decisions for each independent referral mechanism.
-- This records adjudication only; it does not itself authorize or execute payouts.
CREATE TABLE IF NOT EXISTS referral_entitlement_decisions (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  mechanism TEXT NOT NULL CHECK (mechanism IN ('generation_tree','merchant_reroute')),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  decision TEXT NOT NULL CHECK (decision IN ('qualifies','does_not_qualify','unresolved')),
  beneficiary_id TEXT REFERENCES users(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  source_evidence_ref TEXT,
  reason_code TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  decided_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, mechanism, revision),
  CHECK (
    (decision = 'qualifies'
      AND beneficiary_id IS NOT NULL
      AND source_evidence_ref IS NOT NULL
      AND length(trim(source_evidence_ref)) > 0)
    OR
    (decision = 'does_not_qualify'
      AND beneficiary_id IS NULL
      AND source_evidence_ref IS NOT NULL
      AND length(trim(source_evidence_ref)) > 0)
    OR
    (decision = 'unresolved' AND beneficiary_id IS NULL)
  ),
  CHECK (decision != 'unresolved' OR amount_minor = 0)
);

CREATE INDEX IF NOT EXISTS idx_referral_entitlement_allocation
  ON referral_entitlement_decisions(allocation_id, mechanism, revision);

CREATE TRIGGER IF NOT EXISTS trg_referral_entitlement_decision_amount_valid
BEFORE INSERT ON referral_entitlement_decisions
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM commission_allocations a
      WHERE a.id = NEW.allocation_id
        AND a.currency = NEW.currency
        AND NEW.amount_minor <= a.referral_share_minor
    ) THEN RAISE(ABORT, 'referral decision amount exceeds allocation bucket or currency differs')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_entitlement_decisions_no_update
BEFORE UPDATE ON referral_entitlement_decisions
BEGIN
  SELECT RAISE(ABORT, 'referral entitlement decisions are immutable; append a new revision');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_entitlement_decisions_no_delete
BEFORE DELETE ON referral_entitlement_decisions
BEGIN
  SELECT RAISE(ABORT, 'referral entitlement decisions cannot be deleted');
END;
