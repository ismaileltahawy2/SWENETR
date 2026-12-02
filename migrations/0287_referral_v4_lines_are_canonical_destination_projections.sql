-- V4 referral rows are compatibility/evidence projections, never a second
-- economic allocation source. Every V4 row must resolve to one exact V2
-- destination entitlement from the same immutable vault snapshot.
CREATE TRIGGER trg_pending_referral_v4_line_matches_canonical_destination
BEFORE INSERT ON commission_pending_referral_v4_lines
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_pending_destination_lines d
  WHERE d.vault_id=NEW.vault_id
    AND d.order_id=NEW.order_id
    AND d.source_component=NEW.mechanism
    AND d.recipient_id IS NEW.recipient_id
    AND d.disposition=NEW.disposition
    AND d.reason=NEW.disposition_reason
    AND d.amount_minor=NEW.amount_minor
    AND d.depth_from_root IS NEW.depth_from_root
    AND d.currency=NEW.currency
    AND d.currency_minor_unit_precision=NEW.currency_minor_unit_precision
    AND d.currency_definition_version_id=NEW.currency_definition_version_id
    AND (
      (NEW.disposition='reward' AND d.destination=NEW.subpath)
      OR (NEW.disposition='budget_surplus' AND NEW.subpath IS NULL AND d.destination='budget_surplus')
      OR (NEW.disposition='held' AND NEW.subpath IS NULL
        AND d.destination IN ('vertical_merchant','horizontal_merchant'))
    )
    AND NOT EXISTS (
      SELECT 1
      FROM commission_pending_referral_v4_lines prior
      JOIN commission_pending_destination_lines used
        ON used.vault_id=prior.vault_id
       AND used.order_id=prior.order_id
       AND used.source_component=prior.mechanism
       AND used.recipient_id IS prior.recipient_id
       AND used.disposition=prior.disposition
       AND used.reason=prior.disposition_reason
       AND used.amount_minor=prior.amount_minor
       AND used.depth_from_root IS prior.depth_from_root
       AND used.currency=prior.currency
       AND used.currency_minor_unit_precision=prior.currency_minor_unit_precision
       AND used.currency_definition_version_id=prior.currency_definition_version_id
       AND (
         (prior.disposition='reward' AND used.destination=prior.subpath)
         OR (prior.disposition='budget_surplus' AND prior.subpath IS NULL AND used.destination='budget_surplus')
         OR (prior.disposition='held' AND prior.subpath IS NULL
           AND used.destination IN ('vertical_merchant','horizontal_merchant'))
       )
      WHERE prior.plan_id=NEW.plan_id AND used.id=d.id
    )
)
BEGIN
  SELECT RAISE(ABORT,'V4 referral row must be a unique exact projection of a canonical V2 destination entitlement');
END;
