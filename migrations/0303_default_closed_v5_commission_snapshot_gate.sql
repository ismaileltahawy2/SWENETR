-- Forward-only correction to the legacy 0279 idempotent-order trigger.
-- The launch gate is OFF by default: ordinary commercial orders may be created
-- with their immutable merchant gross/currency snapshots, but no commission
-- policy, rate, payer, split, or amount snapshot may be persisted.
-- When ON, retain the exact shared-payer v5 snapshot contract.
DROP TRIGGER IF EXISTS trg_orders_idempotent_insert_requires_shared_snapshot;

CREATE TRIGGER trg_orders_idempotent_insert_requires_shared_snapshot
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND (
  (
    NEW.commission_snapshot_required IS 0 AND (
      NEW.commission_basis_minor IS NOT NULL
      OR
      NEW.commission_basis_minor IS NOT NULL
      OR
      NEW.commission_policy_version IS NOT NULL
      OR NEW.commission_transaction_kind IS NOT NULL
      OR NEW.commission_rate_rule_version IS NOT NULL
      OR NEW.commission_rate_basis_points IS NOT NULL
      OR NEW.commission_payer_rule_version IS NOT NULL
      OR NEW.commission_payer IS NOT NULL
      OR NEW.commission_split_rule_version IS NOT NULL
      OR NEW.commission_total_minor IS NOT NULL
      OR NEW.buyer_commission_minor IS NOT NULL
      OR NEW.seller_commission_minor IS NOT NULL
      OR NEW.buyer_payable_total_minor IS NOT NULL
      OR NEW.seller_net_minor IS NOT NULL
    )
  )
  OR NEW.commission_snapshot_required IS NOT 0 AND NEW.commission_snapshot_required IS NOT 1
  OR (
    NEW.commission_snapshot_required IS 1 AND (
      NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-shared-payers'
      OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
      OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
      OR NEW.commission_rate_basis_points IS NOT 250
      OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-shared-125bp'
      OR NEW.commission_payer IS NOT 'shared'
      OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
      OR typeof(NEW.commission_basis_minor)<>'integer'
      OR NEW.commission_basis_minor<=0
      OR NEW.commission_basis_minor>9007199254740991
      OR NEW.commission_basis_minor IS NOT NEW.total_minor
      OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
      OR NEW.buyer_commission_minor IS NOT CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
      OR NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
      OR NEW.buyer_commission_minor+NEW.seller_commission_minor IS NOT NEW.commission_total_minor
      OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
      OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
      OR NEW.currency IS NULL OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*'
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'new idempotent orders must be snapshotless while commission launch is OFF or carry a complete exact shared-payer snapshot while ON');
END;
