-- Preserve append-only TAHAWY V3 hold and settlement evidence against
-- SQLite INSERT OR REPLACE, which can bypass DELETE guards when recursive
-- triggers are disabled. Cover primary, idempotency, and business-unique keys.

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_tahawy_hold_no_replace
BEFORE INSERT ON commission_referral_v3_tahawy_holds
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_tahawy_holds
  WHERE id=NEW.id OR enrollment_id=NEW.enrollment_id
     OR evidence_snapshot_id=NEW.evidence_snapshot_id
     OR allocation_id=NEW.allocation_id OR order_id=NEW.order_id
     OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'TAHAWY V3 holds cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_tahawy_hold_line_no_replace
BEFORE INSERT ON commission_referral_v3_tahawy_hold_lines
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_tahawy_hold_lines
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
     OR (hold_id=NEW.hold_id AND source_mechanism=NEW.source_mechanism)
)
BEGIN SELECT RAISE(ABORT,'TAHAWY V3 hold lines cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_tahawy_only_settlement_no_replace
BEFORE INSERT ON commission_referral_v3_tahawy_only_settlements
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_tahawy_only_settlements
  WHERE id=NEW.id OR hold_id=NEW.hold_id OR enrollment_id=NEW.enrollment_id
     OR evidence_snapshot_id=NEW.evidence_snapshot_id
     OR allocation_id=NEW.allocation_id OR order_id=NEW.order_id
     OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlements cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_tahawy_only_transfer_no_replace
BEFORE INSERT ON commission_referral_v3_tahawy_only_pool_transfers
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_tahawy_only_pool_transfers
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
     OR (settlement_id=NEW.settlement_id AND source_mechanism=NEW.source_mechanism)
)
BEGIN SELECT RAISE(ABORT,'TAHAWY-only transfers cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_v3_tahawy_only_line_no_replace
BEFORE INSERT ON commission_referral_v3_tahawy_only_settlement_lines
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlement lines cannot be replaced'); END;
