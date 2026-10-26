-- Dedicated, append-only book for account-holder-selected TAHAWY aggregation paths.
-- This records claims/compensations only; it does not issue SWENETR or move live currency.
CREATE TABLE IF NOT EXISTS tahawy_aggregation_book_entries (
  id TEXT PRIMARY KEY,
  account_user_id TEXT NOT NULL REFERENCES users(id),
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('claim','reversal')),
  route_choice TEXT NOT NULL CHECK (route_choice IN ('swenetr_threshold','direct_live_currency')),
  source_entitlement_type TEXT NOT NULL CHECK (source_entitlement_type IN (
    'association_reward_tahawy',
    'referral_tree_reward'
  )),
  source_entitlement_id TEXT NOT NULL CHECK (length(trim(source_entitlement_id)) > 0),
  amount_tahawy TEXT NOT NULL CHECK (
    length(amount_tahawy) > 0 AND amount_tahawy NOT GLOB '*[^0-9]*'
    AND amount_tahawy NOT GLOB '0*'
  ),
  source_amount_minor TEXT CHECK (
    source_amount_minor IS NULL OR source_amount_minor = '0' OR
    (length(source_amount_minor) > 0 AND source_amount_minor NOT GLOB '*[^0-9]*'
      AND source_amount_minor NOT GLOB '0*')
  ),
  source_currency TEXT NOT NULL CHECK (
    length(source_currency) = 3 AND source_currency GLOB '[A-Z][A-Z][A-Z]'
  ),
  source_minor_digits INTEGER NOT NULL CHECK (source_minor_digits BETWEEN 0 AND 4),
  source_fx_snapshot_id TEXT REFERENCES exchange_rate_snapshots(id),
  source_fx_rule_version TEXT,
  source_fx_rate_source TEXT,
  source_fx_effective_at TEXT,
  source_fx_context TEXT,
  choice_confirmed_at TEXT NOT NULL,
  choice_policy_version TEXT NOT NULL CHECK (length(trim(choice_policy_version)) > 0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  compensates_entry_id TEXT REFERENCES tahawy_aggregation_book_entries(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (source_fx_snapshot_id IS NULL AND source_fx_rule_version IS NULL
      AND source_fx_rate_source IS NULL AND source_fx_effective_at IS NULL
      AND source_fx_context IS NULL)
    OR
    (source_fx_snapshot_id IS NOT NULL AND length(trim(source_fx_rule_version)) > 0
      AND length(trim(source_fx_rate_source)) > 0
      AND length(trim(source_fx_effective_at)) > 0
      AND length(trim(source_fx_context)) > 0)
  ),
  CHECK (
    (entry_kind = 'claim' AND compensates_entry_id IS NULL)
    OR
    (entry_kind = 'reversal' AND compensates_entry_id IS NOT NULL)
  )
);

-- A source entitlement may be claimed only once, irrespective of route choice.
-- A reversal is compensating evidence and never erases the original claim.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tahawy_aggregation_source_claim
  ON tahawy_aggregation_book_entries(source_entitlement_type, source_entitlement_id)
  WHERE entry_kind = 'claim';

CREATE UNIQUE INDEX IF NOT EXISTS uq_tahawy_aggregation_single_reversal
  ON tahawy_aggregation_book_entries(compensates_entry_id)
  WHERE entry_kind = 'reversal';

CREATE INDEX IF NOT EXISTS idx_tahawy_aggregation_account_created
  ON tahawy_aggregation_book_entries(account_user_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_tahawy_aggregation_route_created
  ON tahawy_aggregation_book_entries(route_choice, created_at);

CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_reversal_matches_claim
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'reversal'
 AND NOT EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries original
   WHERE original.id = NEW.compensates_entry_id
     AND original.entry_kind = 'claim'
     AND original.account_user_id = NEW.account_user_id
     AND original.route_choice = NEW.route_choice
     AND original.source_entitlement_type = NEW.source_entitlement_type
     AND original.source_entitlement_id = NEW.source_entitlement_id
     AND original.amount_tahawy = NEW.amount_tahawy
     AND original.source_amount_minor IS NEW.source_amount_minor
     AND original.source_currency = NEW.source_currency
     AND original.source_minor_digits = NEW.source_minor_digits
     AND original.source_fx_snapshot_id IS NEW.source_fx_snapshot_id
     AND original.source_fx_rule_version IS NEW.source_fx_rule_version
     AND original.source_fx_rate_source IS NEW.source_fx_rate_source
     AND original.source_fx_effective_at IS NEW.source_fx_effective_at
     AND original.source_fx_context IS NEW.source_fx_context
     AND original.choice_policy_version = NEW.choice_policy_version
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation reversal must exactly compensate its original claim');
END;

CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_facts_immutable
BEFORE UPDATE ON tahawy_aggregation_book_entries
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation book entries are immutable; use compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_no_delete
BEFORE DELETE ON tahawy_aggregation_book_entries
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation book entries cannot be deleted');
END;

-- Deliberately no payout, minting, market, conversion, or Budget Surplus trigger.
-- Trusted server workflows must authorize the account holder, validate source
-- eligibility, and keep both live-currency settlement and SWENETR issuance disabled
-- until all owner-approved legal/accounting/security gates pass.
