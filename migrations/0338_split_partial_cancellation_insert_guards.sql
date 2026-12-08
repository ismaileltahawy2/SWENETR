-- Forward-only split of the monolithic 0329 partial-cancellation insert guard.
-- Each bounded guard preserves one independent invariant group to avoid SQLite expression-depth overflow.
-- No cancellation, commission, referral, or payer policy is changed.
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_insert_guard;

CREATE TRIGGER trg_order_quantity_adjustment_parent_identity_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  JOIN products p ON p.id=o.product_id AND p.owner_id=o.merchant_id
  JOIN users actor ON actor.id=NEW.actor_user_id
  WHERE WHERE o.id=NEW.order_id
    AND o.product_id=NEW.product_id
    AND o.merchant_id=NEW.merchant_id
    AND o.customer_user_id IS NEW.customer_user_id
    AND o.status IN ('pending','accepted')
    AND NEW.currency=o.currency
    AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
    AND NEW.currency_definition_version_id=o.currency_definition_version_id
    AND ((NEW.actor_role='customer' AND actor.role='customer' AND o.customer_user_id=NEW.actor_user_id)
      OR (NEW.actor_role='merchant' AND actor.role='merchant' AND o.merchant_id=NEW.actor_user_id))
    AND NOT EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)
    AND o.commission_snapshot_required IN (0,1)
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_sequence_quantity_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND NEW.sequence_number=COALESCE((SELECT MAX(a.sequence_number)+1 FROM order_quantity_adjustments a WHERE a.order_id=o.id),1)
    AND NEW.original_quantity=o.quantity
    AND o.total_minor=o.unit_price_minor*o.quantity
    AND (
      NOT EXISTS(SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL)
      OR EXISTS(SELECT 1 FROM stockout_route_order_intents i
        JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
        WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='order_pending')
    )
    AND NEW.accepted_quantity=NEW.requested_quantity
    AND NEW.remaining_quantity=o.quantity
      - COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)
      - NEW.accepted_quantity
    AND NEW.remaining_quantity>0
    AND NEW.accepted_quantity<=o.quantity
      - COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)-1
    AND NEW.remaining_gross_minor=o.unit_price_minor*NEW.remaining_quantity
    AND NEW.adjustment_cancelled_gross_minor=o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))-NEW.remaining_gross_minor
    AND NEW.cancelled_gross_minor=o.total_minor-NEW.remaining_gross_minor
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_snapshot_required_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((o.commission_snapshot_required=1
      AND NEW.original_gross_minor=o.commission_basis_minor
      AND NEW.original_commission_minor=o.commission_total_minor
      AND NEW.original_buyer_commission_minor=o.buyer_commission_minor
      AND NEW.original_seller_commission_minor=o.seller_commission_minor),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.commission_snapshot_required=0
      AND (
          (o.commission_basis_minor IS NULL
            AND o.referral_tree_rule_version IS NULL
            AND o.referral_distribution_policy_version IS NULL)
          OR
          (o.commission_basis_minor IS 0
            AND o.referral_tree_rule_version IS 'registration-tree-v1-child-double-parent'
            AND o.referral_distribution_policy_version IS 'referral-distribution-v1-customer-tree-channel-fallback')
        )
      AND o.commission_destination_policy_version IS NULL
      AND o.commission_policy_version IS NULL
      AND o.commission_transaction_kind IS NULL
      AND o.commission_rate_rule_version IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_02
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.commission_rate_basis_points IS NULL
      AND o.commission_payer_rule_version IS NULL
      AND o.commission_payer IS NULL
      AND o.commission_split_rule_version IS NULL
      AND o.commission_total_minor IS NULL
      AND o.buyer_commission_minor IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_03
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.seller_commission_minor IS NULL
      AND o.buyer_payable_total_minor IS NULL
      AND o.seller_net_minor IS NULL
      AND o.commission_payer_tahawy_rule_version IS NULL
      AND o.commission_total_tahawy IS NULL
      AND o.buyer_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_04
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.seller_commission_tahawy IS NULL
      AND o.budget_surplus_remainder_tahawy IS NULL
      AND o.commission_payer_tahawy_snapshot_json IS NULL
      AND o.commission_payer_tahawy_snapshot_sha256 IS NULL
      AND NEW.original_gross_minor=o.total_minor
      AND NEW.original_commission_minor=0),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_05
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.original_buyer_commission_minor=0
      AND NEW.original_seller_commission_minor=0
      AND NEW.payer_rule_version IS NULL
      AND NEW.original_payer_commission_total_tahawy IS NULL
      AND NEW.original_payer_buyer_commission_tahawy IS NULL
      AND NEW.original_payer_seller_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_06
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.previous_remaining_payer_commission_total_tahawy IS NULL
      AND NEW.previous_remaining_payer_buyer_commission_tahawy IS NULL
      AND NEW.previous_remaining_payer_seller_commission_tahawy IS NULL
      AND NEW.remaining_payer_commission_total_tahawy IS NULL
      AND NEW.remaining_payer_buyer_commission_tahawy IS NULL
      AND NEW.remaining_payer_seller_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_07
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.adjustment_cancelled_payer_commission_total_tahawy IS NULL
      AND NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NULL
      AND NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NULL
      AND NEW.cancelled_payer_commission_total_tahawy IS NULL
      AND NEW.cancelled_payer_buyer_commission_tahawy IS NULL
      AND NEW.cancelled_payer_seller_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_required_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((o.commission_snapshot_required=1
      AND NEW.adjustment_cancelled_commission_minor=CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)-NEW.remaining_commission_minor
      AND NEW.adjustment_cancelled_buyer_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER) ELSE CAST((CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)+1)/2 AS INTEGER) END-NEW.remaining_buyer_commission_minor
      AND NEW.adjustment_cancelled_seller_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0 ELSE CAST(CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)/2 AS INTEGER) END-NEW.remaining_seller_commission_minor
      AND NEW.remaining_commission_minor=CAST((NEW.remaining_gross_minor*250+5000)/10000 AS INTEGER)),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_required_guard_02
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((NEW.remaining_buyer_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN NEW.remaining_commission_minor
      ELSE CAST((NEW.remaining_commission_minor+1)/2 AS INTEGER) END
      AND NEW.remaining_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN 0
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
      AND NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor
      AND NEW.cancelled_buyer_commission_minor=o.buyer_commission_minor-NEW.remaining_buyer_commission_minor
      AND NEW.cancelled_seller_commission_minor=o.seller_commission_minor-NEW.remaining_seller_commission_minor),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_zero_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.commission_snapshot_required=0
      AND NEW.adjustment_cancelled_commission_minor=0
      AND NEW.adjustment_cancelled_buyer_commission_minor=0
      AND NEW.adjustment_cancelled_seller_commission_minor=0
      AND NEW.remaining_commission_minor=0),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_zero_guard_02
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.remaining_buyer_commission_minor=0
      AND NEW.remaining_seller_commission_minor=0
      AND NEW.cancelled_commission_minor=0
      AND NEW.cancelled_buyer_commission_minor=0
      AND NEW.cancelled_seller_commission_minor=0),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;
