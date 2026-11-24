-- The V3 enrollment, evidence snapshot, settlement, transfer, and settlement-line
-- ledgers are immutable and non-deletable. SQLite REPLACE can otherwise erase
-- their original evidence without invoking DELETE guards when recursive triggers
-- are disabled. Reject collisions on every primary and business-unique key.

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_enrollment_no_replace
BEFORE INSERT ON commission_referral_v3_policy_enrollments
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments
  WHERE id=NEW.id OR allocation_id=NEW.allocation_id
     OR order_id=NEW.order_id OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'referral V3 enrollments cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_evidence_snapshot_no_replace
BEFORE INSERT ON commission_referral_v3_evidence_snapshots
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_evidence_snapshots
  WHERE id=NEW.id OR enrollment_id=NEW.enrollment_id
     OR allocation_id=NEW.allocation_id OR order_id=NEW.order_id
     OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'referral V3 evidence snapshots cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_settlement_no_replace
BEFORE INSERT ON commission_referral_v3_settlements
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements
  WHERE id=NEW.id OR enrollment_id=NEW.enrollment_id
     OR evidence_snapshot_id=NEW.evidence_snapshot_id
     OR reserve_id=NEW.reserve_id OR allocation_id=NEW.allocation_id
     OR order_id=NEW.order_id OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'referral V3 settlements cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_pool_transfer_no_replace
BEFORE INSERT ON commission_referral_v3_pool_transfers
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_pool_transfers
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
     OR (settlement_id=NEW.settlement_id AND source_mechanism=NEW.source_mechanism)
)
BEGIN SELECT RAISE(ABORT,'referral V3 pool transfers cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_settlement_line_no_replace
BEFORE INSERT ON commission_referral_v3_settlement_lines
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_settlement_lines
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
     OR (settlement_id=NEW.settlement_id AND idempotency_key=NEW.idempotency_key)
)
BEGIN SELECT RAISE(ABORT,'referral V3 settlement lines cannot be replaced'); END;
