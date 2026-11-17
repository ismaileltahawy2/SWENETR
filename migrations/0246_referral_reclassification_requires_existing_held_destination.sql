-- A reclassification may only point at an already-persisted held destination.
-- Migration 0122 inverted this predicate and admitted dangling destination IDs.
DROP TRIGGER IF EXISTS trg_commission_reserve_reclassification_valid_insert;

CREATE TRIGGER trg_commission_reserve_reclassification_valid_insert
BEFORE INSERT ON commission_reserve_reclassifications
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  JOIN commission_allocations a ON a.id=s.allocation_id
  JOIN commission_reserves r ON r.id=s.reserve_id
  WHERE s.id=NEW.settlement_id
    AND s.status='preparing'
    AND s.allocation_id=NEW.allocation_id
    AND s.reserve_id=NEW.reserve_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.currency=NEW.currency
    AND r.allocation_id=NEW.allocation_id
    AND r.bucket_key='referral'
    AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND length(trim(NEW.idempotency_key))>0
    AND typeof(NEW.amount_minor)='integer'
    AND NEW.amount_minor>0
    AND NEW.amount_minor<=9007199254740991
    AND length(trim(NEW.destination_id))>0
    AND (
      (NEW.component_key='referral_tree' AND NEW.destination_kind='referral_tree_reward')
      OR (NEW.component_key='transaction_referral' AND NEW.destination_kind='transaction_referral_reward')
      OR (NEW.component_key IN ('referral_tree','transaction_referral') AND NEW.destination_kind='budget_surplus')
    )
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.reserve_id=NEW.reserve_id
    ),0)+NEW.amount_minor<=r.amount_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.allocation_id=NEW.allocation_id AND x.component_key=NEW.component_key
    ),0)+NEW.amount_minor<=CASE NEW.component_key
      WHEN 'referral_tree' THEN a.referral_tree_share_minor
      WHEN 'transaction_referral' THEN a.transaction_referral_share_minor
    END
    AND (
      (NEW.destination_kind='referral_tree_reward' AND EXISTS (
        SELECT 1 FROM referral_tree_rewards d
        WHERE d.id=NEW.destination_id AND d.allocation_id=NEW.allocation_id
          AND d.order_id=NEW.order_id AND d.amount_minor>=NEW.amount_minor
          AND d.currency=NEW.currency AND d.status='held'
      ))
      OR (NEW.destination_kind='transaction_referral_reward' AND EXISTS (
        SELECT 1 FROM transaction_referral_rewards d
        WHERE d.id=NEW.destination_id AND d.allocation_id=NEW.allocation_id
          AND d.order_id=NEW.order_id AND d.amount_minor>=NEW.amount_minor
          AND d.currency=NEW.currency AND d.status='held'
      ))
      OR (NEW.destination_kind='budget_surplus' AND EXISTS (
        SELECT 1 FROM budget_surplus_entries d
        WHERE d.id=NEW.destination_id AND d.allocation_id=NEW.allocation_id
          AND d.bucket_key='referral' AND d.currency=NEW.currency
          AND d.reason IN ('no_referral_attribution','referral_minor_unit_remainder')
          AND d.amount_minor>=NEW.amount_minor
      ))
    )
)
BEGIN
  SELECT RAISE(ABORT, 'referral reserve reclassification source, component cap, or destination identity is invalid');
END;
