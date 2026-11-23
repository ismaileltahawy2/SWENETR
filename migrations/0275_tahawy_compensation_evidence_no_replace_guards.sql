-- Preserve append-only TAHAWY compensation requests, approvals, event history,
-- and source-return legs against SQLite INSERT OR REPLACE collisions.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_compensation_case_no_replace
BEFORE INSERT ON tahawy_aggregation_compensation_cases
WHEN EXISTS (
  SELECT 1 FROM tahawy_aggregation_compensation_cases
  WHERE id=NEW.id OR claim_entry_id=NEW.claim_entry_id
     OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation cases cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_tahawy_compensation_event_no_replace
BEFORE INSERT ON tahawy_aggregation_compensation_case_events
WHEN EXISTS (
  SELECT 1 FROM tahawy_aggregation_compensation_case_events
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
     OR (case_id=NEW.case_id AND sequence=NEW.sequence)
)
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation case events cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_tahawy_compensation_approval_no_replace
BEFORE INSERT ON tahawy_aggregation_compensation_approvals
WHEN EXISTS (
  SELECT 1 FROM tahawy_aggregation_compensation_approvals
  WHERE id=NEW.id OR case_id=NEW.case_id
     OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation approvals cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_tahawy_compensation_return_no_replace
BEFORE INSERT ON tahawy_aggregation_compensation_return_entries
WHEN EXISTS (
  SELECT 1 FROM tahawy_aggregation_compensation_return_entries
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
     OR (claim_entry_id=NEW.claim_entry_id AND instrument_kind=NEW.instrument_kind)
     OR (source_entitlement_type=NEW.source_entitlement_type
         AND source_entitlement_id=NEW.source_entitlement_id
         AND instrument_kind=NEW.instrument_kind)
)
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation return entries cannot be replaced'); END;
