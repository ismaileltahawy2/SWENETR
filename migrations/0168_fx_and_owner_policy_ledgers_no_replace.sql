-- Preserve immutable FX valuation evidence and owner-policy audit state
-- against SQLite INSERT OR REPLACE when recursive triggers are disabled.
-- The owner-policy setting is mutable only through its audited UPDATE protocol;
-- it must not be deleted or replaced as an alternate state-transition path.

CREATE TRIGGER IF NOT EXISTS trg_exchange_rate_snapshots_no_replace
BEFORE INSERT ON exchange_rate_snapshots
WHEN EXISTS (
  SELECT 1 FROM exchange_rate_snapshots existing
  WHERE existing.id=NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'exchange-rate snapshot identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_currency_conversions_no_replace
BEFORE INSERT ON currency_conversions
WHEN EXISTS (
  SELECT 1 FROM currency_conversions existing
  WHERE existing.id=NEW.id
     OR (
       existing.purpose=NEW.purpose
       AND existing.reference_type=NEW.reference_type
       AND existing.reference_id=NEW.reference_id
       AND existing.rate_snapshot_id=NEW.rate_snapshot_id
     )
)
BEGIN
  SELECT RAISE(ABORT, 'currency conversion identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_price_snapshots_no_replace
BEFORE INSERT ON gold_reference_price_snapshots
WHEN EXISTS (
  SELECT 1 FROM gold_reference_price_snapshots existing
  WHERE existing.id=NEW.id
     OR (
       existing.currency=NEW.currency
       AND existing.effective_at=NEW.effective_at
       AND existing.rate_source=NEW.rate_source
     )
)
BEGIN
  SELECT RAISE(ABORT, 'gold reference price snapshot identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversions_no_replace
BEFORE INSERT ON gold_reference_conversions
WHEN EXISTS (
  SELECT 1 FROM gold_reference_conversions existing
  WHERE existing.id=NEW.id
     OR (
       existing.purpose=NEW.purpose
       AND existing.reference_type=NEW.reference_type
       AND existing.reference_id=NEW.reference_id
       AND existing.source_price_snapshot_id=NEW.source_price_snapshot_id
       AND existing.target_price_snapshot_id=NEW.target_price_snapshot_id
     )
)
BEGIN
  SELECT RAISE(ABORT, 'gold reference conversion identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_owner_policy_settings_no_replace
BEFORE INSERT ON owner_policy_settings
WHEN EXISTS (
  SELECT 1 FROM owner_policy_settings existing
  WHERE existing.policy_key=NEW.policy_key
)
BEGIN
  SELECT RAISE(ABORT, 'owner policy setting identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_owner_policy_settings_no_delete
BEFORE DELETE ON owner_policy_settings
BEGIN
  SELECT RAISE(ABORT, 'owner policy settings cannot be deleted; use an audited state transition');
END;

CREATE TRIGGER IF NOT EXISTS trg_owner_policy_audit_events_no_replace
BEFORE INSERT ON owner_policy_audit_events
WHEN EXISTS (
  SELECT 1 FROM owner_policy_audit_events existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT, 'owner policy audit identities cannot be replaced');
END;
