-- Append-only, automatic pre-fulfillment partial cancellation.
-- Original orders and payer snapshots remain immutable. Effective quantities are
-- derived from committed adjustments and consumed by the fulfillment pipeline.

CREATE TABLE order_quantity_adjustments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  sequence_number INTEGER NOT NULL CHECK(typeof(sequence_number)='integer' AND sequence_number>=1),
  product_id TEXT NOT NULL REFERENCES products(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  customer_user_id TEXT REFERENCES users(id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  actor_role TEXT NOT NULL CHECK(actor_role IN ('customer','merchant')),
  requested_quantity INTEGER NOT NULL CHECK(typeof(requested_quantity)='integer' AND requested_quantity BETWEEN 1 AND 99),
  accepted_quantity INTEGER NOT NULL CHECK(typeof(accepted_quantity)='integer' AND accepted_quantity BETWEEN 1 AND 99),
  remaining_quantity INTEGER NOT NULL CHECK(typeof(remaining_quantity)='integer' AND remaining_quantity BETWEEN 1 AND 99),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 160),
  original_quantity INTEGER NOT NULL CHECK(typeof(original_quantity)='integer' AND original_quantity BETWEEN 2 AND 100),
  original_gross_minor INTEGER NOT NULL CHECK(typeof(original_gross_minor)='integer' AND original_gross_minor>0),
  original_commission_minor INTEGER NOT NULL CHECK(typeof(original_commission_minor)='integer' AND original_commission_minor>=0),
  original_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(original_buyer_commission_minor)='integer' AND original_buyer_commission_minor>=0),
  original_seller_commission_minor INTEGER NOT NULL CHECK(typeof(original_seller_commission_minor)='integer' AND original_seller_commission_minor>=0),
  remaining_gross_minor INTEGER NOT NULL CHECK(typeof(remaining_gross_minor)='integer' AND remaining_gross_minor>0),
  remaining_commission_minor INTEGER NOT NULL CHECK(typeof(remaining_commission_minor)='integer' AND remaining_commission_minor>=0),
  remaining_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(remaining_buyer_commission_minor)='integer' AND remaining_buyer_commission_minor>=0),
  remaining_seller_commission_minor INTEGER NOT NULL CHECK(typeof(remaining_seller_commission_minor)='integer' AND remaining_seller_commission_minor>=0),
  adjustment_cancelled_gross_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_gross_minor)='integer' AND adjustment_cancelled_gross_minor>=0),
  adjustment_cancelled_commission_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_commission_minor)='integer' AND adjustment_cancelled_commission_minor>=0),
  adjustment_cancelled_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_buyer_commission_minor)='integer' AND adjustment_cancelled_buyer_commission_minor>=0),
  adjustment_cancelled_seller_commission_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_seller_commission_minor)='integer' AND adjustment_cancelled_seller_commission_minor>=0),
  cancelled_gross_minor INTEGER NOT NULL CHECK(typeof(cancelled_gross_minor)='integer' AND cancelled_gross_minor>=0),
  cancelled_commission_minor INTEGER NOT NULL CHECK(typeof(cancelled_commission_minor)='integer' AND cancelled_commission_minor>=0),
  cancelled_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(cancelled_buyer_commission_minor)='integer' AND cancelled_buyer_commission_minor>=0),
  cancelled_seller_commission_minor INTEGER NOT NULL CHECK(typeof(cancelled_seller_commission_minor)='integer' AND cancelled_seller_commission_minor>=0),
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  currency_minor_unit_precision INTEGER NOT NULL CHECK(currency_minor_unit_precision BETWEEN 0 AND 4),
  currency_definition_version_id TEXT NOT NULL,
  original_snapshot_sha256 TEXT NOT NULL CHECK(length(original_snapshot_sha256)=64 AND original_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  adjustment_snapshot_sha256 TEXT NOT NULL CHECK(length(adjustment_snapshot_sha256)=64 AND adjustment_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(order_id,sequence_number),
  CHECK(requested_quantity=accepted_quantity),
  CHECK(original_buyer_commission_minor+original_seller_commission_minor=original_commission_minor),
  CHECK(remaining_buyer_commission_minor+remaining_seller_commission_minor=remaining_commission_minor),
  CHECK(cancelled_buyer_commission_minor+cancelled_seller_commission_minor=cancelled_commission_minor),
  CHECK(remaining_gross_minor+cancelled_gross_minor=original_gross_minor),
  CHECK(remaining_commission_minor+cancelled_commission_minor=original_commission_minor),
  CHECK(remaining_buyer_commission_minor+cancelled_buyer_commission_minor=original_buyer_commission_minor),
  CHECK(remaining_seller_commission_minor+cancelled_seller_commission_minor=original_seller_commission_minor),
  CHECK(adjustment_cancelled_buyer_commission_minor+adjustment_cancelled_seller_commission_minor=adjustment_cancelled_commission_minor)
);

CREATE INDEX idx_order_quantity_adjustments_order_created
  ON order_quantity_adjustments(order_id,created_at,id);
CREATE INDEX idx_order_quantity_adjustments_actor_created
  ON order_quantity_adjustments(actor_user_id,created_at);

CREATE TRIGGER trg_order_quantity_adjustment_insert_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  JOIN products p ON p.id=o.product_id AND p.owner_id=o.merchant_id
  JOIN users actor ON actor.id=NEW.actor_user_id
  WHERE o.id=NEW.order_id
    AND o.product_id=NEW.product_id
    AND o.merchant_id=NEW.merchant_id
    AND o.customer_user_id IS NEW.customer_user_id
    AND o.status IN ('pending','accepted')
    AND o.commission_snapshot_required=1
    AND NEW.sequence_number=COALESCE((SELECT MAX(a.sequence_number)+1 FROM order_quantity_adjustments a WHERE a.order_id=o.id),1)
    AND NEW.original_quantity=o.quantity
    AND NEW.original_gross_minor=o.commission_basis_minor
    AND NEW.original_commission_minor=o.commission_total_minor
    AND NEW.original_buyer_commission_minor=o.buyer_commission_minor
    AND NEW.original_seller_commission_minor=o.seller_commission_minor
    AND NEW.currency=o.currency
    AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
    AND NEW.currency_definition_version_id=o.currency_definition_version_id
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
    AND NEW.adjustment_cancelled_commission_minor=CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)-NEW.remaining_commission_minor
    AND NEW.adjustment_cancelled_buyer_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER) ELSE CAST((CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)+1)/2 AS INTEGER) END-NEW.remaining_buyer_commission_minor
    AND NEW.adjustment_cancelled_seller_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0 ELSE CAST(CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)/2 AS INTEGER) END-NEW.remaining_seller_commission_minor
    AND NEW.remaining_commission_minor=CAST((NEW.remaining_gross_minor*250+5000)/10000 AS INTEGER)
    AND NEW.remaining_buyer_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN NEW.remaining_commission_minor
      ELSE CAST((NEW.remaining_commission_minor+1)/2 AS INTEGER) END
    AND NEW.remaining_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN 0
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
    AND NEW.cancelled_gross_minor=o.commission_basis_minor-NEW.remaining_gross_minor
    AND NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor
    AND NEW.cancelled_buyer_commission_minor=o.buyer_commission_minor-NEW.remaining_buyer_commission_minor
    AND NEW.cancelled_seller_commission_minor=o.seller_commission_minor-NEW.remaining_seller_commission_minor
    AND ((NEW.actor_role='customer' AND actor.role='customer' AND o.customer_user_id=NEW.actor_user_id)
      OR (NEW.actor_role='merchant' AND actor.role='merchant' AND o.merchant_id=NEW.actor_user_id))
    AND NOT EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_no_update
BEFORE UPDATE ON order_quantity_adjustments
BEGIN SELECT RAISE(ABORT,'order quantity adjustments are append-only'); END;

CREATE TRIGGER trg_order_quantity_adjustment_no_delete
BEFORE DELETE ON order_quantity_adjustments
BEGIN SELECT RAISE(ABORT,'order quantity adjustments are append-only'); END;

ALTER TABLE order_events ADD COLUMN quantity_adjustment_id TEXT REFERENCES order_quantity_adjustments(id);
CREATE UNIQUE INDEX idx_order_events_quantity_adjustment
  ON order_events(quantity_adjustment_id) WHERE quantity_adjustment_id IS NOT NULL;

CREATE TRIGGER trg_order_event_quantity_adjustment_guard
BEFORE INSERT ON order_events
WHEN NEW.quantity_adjustment_id IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM order_quantity_adjustments a
   WHERE a.id=NEW.quantity_adjustment_id
     AND a.order_id=NEW.order_id
     AND a.actor_user_id=NEW.actor_user_id
     AND NEW.event_type='partially_cancelled'
 )
BEGIN
  SELECT RAISE(ABORT,'partial-cancellation event must match its immutable adjustment');
END;

-- The pending vault stores the effective remaining line, while its JSON payload
-- preserves the original order identity and the complete ordered adjustment proof.
-- Keep each independent proof in a bounded trigger. The earlier 0279 pricing,
-- payer, amount, and allocation guards are replaced because their original-gross
-- predicates are incompatible with a legitimately reduced remaining quantity.
DROP TRIGGER trg_commission_pending_vault_insert_guard;
DROP TRIGGER trg_commission_pending_vault_payload_pricing_guard;
DROP TRIGGER trg_commission_pending_vault_payload_payer_guard;
DROP TRIGGER trg_commission_pending_vault_payload_amounts_guard;
DROP TRIGGER trg_commission_pending_vault_no_posted_allocation_guard;

CREATE TRIGGER trg_commission_pending_vault_insert_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
 SELECT 1 FROM orders o
 WHERE o.id=NEW.order_id
  AND o.merchant_id=NEW.merchant_id
  AND o.status='accepted'
  AND o.commission_snapshot_required=1
  AND o.currency=NEW.currency
  AND o.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND o.currency_definition_version_id=NEW.currency_definition_version_id
  AND NEW.gross_minor=o.unit_price_minor*(o.quantity-COALESCE(
    (SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))
  AND NEW.commission_total_minor=CAST((NEW.gross_minor*250+5000)/10000 AS INTEGER)
  AND NEW.buyer_commission_minor=CASE
    WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
      THEN NEW.commission_total_minor
    ELSE CAST((NEW.commission_total_minor+1)/2 AS INTEGER) END
  AND NEW.seller_commission_minor=CASE
    WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
      THEN 0
    ELSE CAST(NEW.commission_total_minor/2 AS INTEGER) END
  AND NEW.buyer_payable_total_minor=NEW.gross_minor+NEW.buyer_commission_minor
  AND NEW.seller_net_minor=NEW.gross_minor-NEW.seller_commission_minor
  AND NEW.commission_policy_version=o.commission_policy_version
  AND NEW.commission_rate_rule_version=o.commission_rate_rule_version
  AND NEW.commission_rate_basis_points=o.commission_rate_basis_points
  AND NEW.commission_payer_rule_version=o.commission_payer_rule_version
  AND NEW.commission_payer=o.commission_payer
  AND NEW.commission_split_rule_version=o.commission_split_rule_version
)
BEGIN
 SELECT RAISE(ABORT,'pending vault must match accepted order effective quantity and commission snapshot');
END;

CREATE TRIGGER trg_commission_pending_vault_quantity_adjustment_snapshot_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
 SELECT 1 FROM orders o
 WHERE o.id=NEW.order_id
  AND o.merchant_id=NEW.merchant_id
  AND json_extract(NEW.payload_json,'$.snapshot.unitPriceMinor') IS o.unit_price_minor
  AND json_extract(NEW.payload_json,'$.snapshot.originalQuantity') IS o.quantity
  AND json_extract(NEW.payload_json,'$.snapshot.cancelledQuantity') IS COALESCE(
    (SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)
  AND json_extract(NEW.payload_json,'$.snapshot.quantityAdjustmentIds') IS NOT NULL
  AND json_array_length(json_extract(NEW.payload_json,'$.snapshot.quantityAdjustmentIds'))=(
    SELECT COUNT(*) FROM order_quantity_adjustments a WHERE a.order_id=o.id)
  AND length(json_extract(NEW.payload_json,'$.snapshot.quantityAdjustmentsSha256'))=64
  AND NOT EXISTS(
    SELECT 1 FROM json_each(NEW.payload_json,'$.snapshot.quantityAdjustmentIds') j
    WHERE NOT EXISTS(
      SELECT 1 FROM order_quantity_adjustments a WHERE a.id=j.value AND a.order_id=o.id))
  AND NOT EXISTS(
    SELECT 1 FROM order_quantity_adjustments a
    WHERE a.order_id=o.id
      AND (SELECT COUNT(*) FROM json_each(NEW.payload_json,'$.snapshot.quantityAdjustmentIds') j
        WHERE j.value=a.id AND CAST(j.key AS INTEGER)=a.sequence_number-1)<>1)
  AND json_extract(NEW.payload_json,'$.snapshot.quantity') IS o.quantity-COALESCE(
    (SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)
  AND json_extract(NEW.payload_json,'$.snapshot.grossMinor') IS NEW.gross_minor
)
BEGIN
 SELECT RAISE(ABORT,'pending vault must preserve the exact ordered quantity-adjustment snapshot');
END;

CREATE TRIGGER trg_commission_pending_vault_payload_pricing_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
 SELECT 1 FROM orders o
 WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
  AND json_extract(NEW.payload_json,'$.snapshot.commissionPolicyVersion') IS o.commission_policy_version
  AND json_extract(NEW.payload_json,'$.snapshot.commissionTransactionKind') IS o.commission_transaction_kind
  AND json_extract(NEW.payload_json,'$.snapshot.commissionRateRuleVersion') IS o.commission_rate_rule_version
  AND json_extract(NEW.payload_json,'$.snapshot.commissionRateBasisPoints') IS o.commission_rate_basis_points
)
BEGIN
 SELECT RAISE(ABORT,'pending vault pricing policy snapshot must match its order');
END;

CREATE TRIGGER trg_commission_pending_vault_payload_payer_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
 SELECT 1 FROM orders o
 WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
  AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerRuleVersion') IS o.commission_payer_rule_version
  AND json_extract(NEW.payload_json,'$.snapshot.commissionPayer') IS o.commission_payer
  AND json_extract(NEW.payload_json,'$.snapshot.commissionSplitRuleVersion') IS o.commission_split_rule_version
)
BEGIN
 SELECT RAISE(ABORT,'pending vault payer snapshot must match its order');
END;

CREATE TRIGGER trg_commission_pending_vault_payload_amounts_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT (
 json_extract(NEW.payload_json,'$.snapshot.commissionTotalMinor') IS NEW.commission_total_minor
 AND json_extract(NEW.payload_json,'$.snapshot.buyerCommissionMinor') IS NEW.buyer_commission_minor
 AND json_extract(NEW.payload_json,'$.snapshot.sellerCommissionMinor') IS NEW.seller_commission_minor
 AND json_extract(NEW.payload_json,'$.snapshot.buyerPayableTotalMinor') IS NEW.buyer_payable_total_minor
 AND json_extract(NEW.payload_json,'$.snapshot.sellerNetMinor') IS NEW.seller_net_minor
)
BEGIN
 SELECT RAISE(ABORT,'pending vault commission amount snapshot must match its effective line');
END;

CREATE TRIGGER trg_commission_pending_vault_no_posted_allocation_guard
BEFORE INSERT ON commission_pending_vault
WHEN EXISTS (
 SELECT 1 FROM commission_allocations a WHERE a.order_id=NEW.order_id
)
BEGIN
 SELECT RAISE(ABORT,'pending vault cannot coexist with a posted commission allocation');
END;

DROP TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot;
CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND NEW.commission_snapshot_required=1
 AND NOT (
  EXISTS (SELECT 1 FROM commission_allocations a
    WHERE a.order_id=NEW.id AND a.gross_minor=NEW.commission_basis_minor
      AND a.currency=NEW.currency AND a.commission_minor=NEW.commission_total_minor
      AND a.commission_rate_rule_version=NEW.commission_rate_rule_version
      AND a.rule_version=NEW.commission_split_rule_version)
  OR EXISTS (
  SELECT 1 FROM commission_pending_vault v
  WHERE v.order_id=NEW.id AND v.currency=NEW.currency
    AND v.gross_minor=NEW.unit_price_minor*(NEW.quantity-COALESCE(
      (SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=NEW.id),0))
    AND v.commission_total_minor=CAST((v.gross_minor*250+5000)/10000 AS INTEGER)
    AND v.buyer_commission_minor=CASE
      WHEN NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN v.commission_total_minor
      ELSE CAST((v.commission_total_minor+1)/2 AS INTEGER) END
    AND v.seller_commission_minor=CASE
      WHEN NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN 0
      ELSE CAST(v.commission_total_minor/2 AS INTEGER) END
    AND v.buyer_payable_total_minor=v.gross_minor+v.buyer_commission_minor
    AND v.seller_net_minor=v.gross_minor-v.seller_commission_minor
 ))
BEGIN
 SELECT RAISE(ABORT,'fulfilled order requires matching immutable allocation or pending-vault evidence for its effective quantity');
END;
