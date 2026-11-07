-- A compensating reversal must preserve the original choice-confirmation
-- timestamp as well as the claim's amounts, route, source and policy evidence.
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_reversal_matches_claim;

CREATE TRIGGER trg_tahawy_aggregation_reversal_matches_claim
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='reversal'
 AND NOT EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries original
   WHERE original.id=NEW.compensates_entry_id
     AND original.entry_kind='claim'
     AND original.account_user_id=NEW.account_user_id
     AND original.route_choice=NEW.route_choice
     AND original.source_entitlement_type=NEW.source_entitlement_type
     AND original.source_entitlement_id=NEW.source_entitlement_id
     AND original.amount_tahawy=NEW.amount_tahawy
     AND original.source_amount_minor IS NEW.source_amount_minor
     AND original.source_currency=NEW.source_currency
     AND original.source_minor_digits=NEW.source_minor_digits
     AND original.source_fx_snapshot_id IS NEW.source_fx_snapshot_id
     AND original.source_fx_rule_version IS NEW.source_fx_rule_version
     AND original.source_fx_rate_source IS NEW.source_fx_rate_source
     AND original.source_fx_effective_at IS NEW.source_fx_effective_at
     AND original.source_fx_context IS NEW.source_fx_context
     AND original.choice_confirmed_at IS NEW.choice_confirmed_at
     AND original.choice_policy_version=NEW.choice_policy_version
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY aggregation reversal must exactly compensate its original claim');
END;
