-- Rebuild the pending commission vault with non-allocating minor-unit payer projections.
-- New exact-TAHAWY payer rows may retain a one-minor-unit projection remainder;
-- historical v5 ceil/floor and v4 buyer-pays rows remain valid and unchanged.
-- The table is referenced by pending sub-ledgers and immutable fulfillment evidence.
PRAGMA defer_foreign_keys = ON;
DROP INDEX IF EXISTS idx_commission_pending_vault_state_created;

CREATE TABLE commission_pending_vault_rebuild (
 id TEXT PRIMARY KEY,
 order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 merchant_id TEXT NOT NULL REFERENCES users(id),
 currency TEXT NOT NULL,
 gross_minor INTEGER NOT NULL CHECK(typeof(gross_minor)='integer' AND gross_minor>0),
 commission_total_minor INTEGER NOT NULL CHECK(typeof(commission_total_minor)='integer' AND commission_total_minor>=0),
 buyer_commission_minor INTEGER NOT NULL CHECK(typeof(buyer_commission_minor)='integer' AND buyer_commission_minor>=0),
 seller_commission_minor INTEGER NOT NULL CHECK(typeof(seller_commission_minor)='integer' AND seller_commission_minor>=0),
 buyer_payable_total_minor INTEGER NOT NULL,
 seller_net_minor INTEGER NOT NULL,
 commission_policy_version TEXT NOT NULL,
 commission_rate_rule_version TEXT NOT NULL,
 commission_rate_basis_points INTEGER NOT NULL,
 commission_payer_rule_version TEXT NOT NULL,
 commission_payer TEXT NOT NULL,
 commission_split_rule_version TEXT NOT NULL,
 snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
 payload_schema_version INTEGER NOT NULL CHECK(payload_schema_version=1),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
 state TEXT NOT NULL DEFAULT 'policy_review' CHECK(state='policy_review'),
 destination_policy_status TEXT NOT NULL DEFAULT 'unresolved' CHECK(destination_policy_status='unresolved'),
 fulfillment_guard_event_id TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 destination_policy_version TEXT CHECK(destination_policy_version IS NULL OR destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'),
 destination_plan_sha256 TEXT CHECK(destination_plan_sha256 IS NULL OR (length(destination_plan_sha256)=64 AND destination_plan_sha256 NOT GLOB '*[^0-9a-f]*')),
 destination_plan_status TEXT NOT NULL DEFAULT 'not_snapshotted' CHECK(destination_plan_status IN ('not_snapshotted','snapshot_approved_pending')),
 currency_minor_unit_precision INTEGER,
 currency_definition_version_id TEXT,
 commission_tahawy TEXT,
 project_share_tahawy TEXT,
 referral_tree_share_tahawy TEXT,
 transaction_referral_share_tahawy TEXT,
 association_share_tahawy TEXT,
 tahawy_rate_rule_version TEXT,
 tahawy_split_rule_version TEXT,
 tahawy_tree_weighting_rule_version TEXT,
 payer_commission_tahawy_rule_version TEXT CHECK(payer_commission_tahawy_rule_version IS NULL OR payer_commission_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'),
 payer_commission_total_tahawy TEXT CHECK(payer_commission_total_tahawy IS NULL OR (length(payer_commission_total_tahawy)>0 AND payer_commission_total_tahawy NOT GLOB '*[^0-9]*' AND (payer_commission_total_tahawy='0' OR substr(payer_commission_total_tahawy,1,1)<>'0'))),
 payer_buyer_commission_tahawy TEXT CHECK(payer_buyer_commission_tahawy IS NULL OR (length(payer_buyer_commission_tahawy)>0 AND payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*' AND (payer_buyer_commission_tahawy='0' OR substr(payer_buyer_commission_tahawy,1,1)<>'0'))),
 payer_seller_commission_tahawy TEXT CHECK(payer_seller_commission_tahawy IS NULL OR (length(payer_seller_commission_tahawy)>0 AND payer_seller_commission_tahawy NOT GLOB '*[^0-9]*' AND (payer_seller_commission_tahawy='0' OR substr(payer_seller_commission_tahawy,1,1)<>'0'))),
 payer_budget_surplus_remainder_tahawy TEXT CHECK(payer_budget_surplus_remainder_tahawy IS NULL OR (length(payer_budget_surplus_remainder_tahawy)>0 AND payer_budget_surplus_remainder_tahawy NOT GLOB '*[^0-9]*' AND (payer_budget_surplus_remainder_tahawy='0' OR substr(payer_budget_surplus_remainder_tahawy,1,1)<>'0'))),
 payer_snapshot_json TEXT CHECK(payer_snapshot_json IS NULL OR json_valid(payer_snapshot_json)),
 payer_snapshot_sha256 TEXT CHECK(payer_snapshot_sha256 IS NULL OR (length(payer_snapshot_sha256)=64 AND payer_snapshot_sha256 NOT GLOB '*[^0-9a-f]*')),
 effective_payer_commission_total_tahawy TEXT CHECK(effective_payer_commission_total_tahawy IS NULL OR (length(effective_payer_commission_total_tahawy)>0 AND effective_payer_commission_total_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_commission_total_tahawy='0' OR substr(effective_payer_commission_total_tahawy,1,1)<>'0'))),
 effective_payer_buyer_commission_tahawy TEXT CHECK(effective_payer_buyer_commission_tahawy IS NULL OR (length(effective_payer_buyer_commission_tahawy)>0 AND effective_payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_buyer_commission_tahawy='0' OR substr(effective_payer_buyer_commission_tahawy,1,1)<>'0'))),
 effective_payer_seller_commission_tahawy TEXT CHECK(effective_payer_seller_commission_tahawy IS NULL OR (length(effective_payer_seller_commission_tahawy)>0 AND effective_payer_seller_commission_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_seller_commission_tahawy='0' OR substr(effective_payer_seller_commission_tahawy,1,1)<>'0'))),
 effective_payer_budget_surplus_remainder_tahawy TEXT CHECK(effective_payer_budget_surplus_remainder_tahawy IS NULL OR (length(effective_payer_budget_surplus_remainder_tahawy)>0 AND effective_payer_budget_surplus_remainder_tahawy NOT GLOB '*[^0-9]*' AND (effective_payer_budget_surplus_remainder_tahawy='0' OR substr(effective_payer_budget_surplus_remainder_tahawy,1,1)<>'0'))),
 effective_payer_snapshot_json TEXT CHECK(effective_payer_snapshot_json IS NULL OR json_valid(effective_payer_snapshot_json)),
 effective_payer_snapshot_sha256 TEXT CHECK(effective_payer_snapshot_sha256 IS NULL OR (length(effective_payer_snapshot_sha256)=64 AND effective_payer_snapshot_sha256 NOT GLOB '*[^0-9a-f]*')),
 CHECK(commission_total_minor-buyer_commission_minor-seller_commission_minor BETWEEN 0 AND 1),
 CHECK(buyer_payable_total_minor=gross_minor+buyer_commission_minor),
 CHECK(seller_net_minor=gross_minor-seller_commission_minor)
);

INSERT INTO commission_pending_vault_rebuild (id,
 order_id,
 merchant_id,
 currency,
 gross_minor,
 commission_total_minor,
 buyer_commission_minor,
 seller_commission_minor,
 buyer_payable_total_minor,
 seller_net_minor,
 commission_policy_version,
 commission_rate_rule_version,
 commission_rate_basis_points,
 commission_payer_rule_version,
 commission_payer,
 commission_split_rule_version,
 snapshot_sha256,
 payload_schema_version,
 payload_json,
 payload_sha256,
 state,
 destination_policy_status,
 fulfillment_guard_event_id,
 created_at,
 destination_policy_version,
 destination_plan_sha256,
 destination_plan_status,
 currency_minor_unit_precision,
 currency_definition_version_id,
 commission_tahawy,
 project_share_tahawy,
 referral_tree_share_tahawy,
 transaction_referral_share_tahawy,
 association_share_tahawy,
 tahawy_rate_rule_version,
 tahawy_split_rule_version,
 tahawy_tree_weighting_rule_version,
 payer_commission_tahawy_rule_version,
 payer_commission_total_tahawy,
 payer_buyer_commission_tahawy,
 payer_seller_commission_tahawy,
 payer_budget_surplus_remainder_tahawy,
 payer_snapshot_json,
 payer_snapshot_sha256,
 effective_payer_commission_total_tahawy,
 effective_payer_buyer_commission_tahawy,
 effective_payer_seller_commission_tahawy,
 effective_payer_budget_surplus_remainder_tahawy,
 effective_payer_snapshot_json,
 effective_payer_snapshot_sha256)
SELECT id,
 order_id,
 merchant_id,
 currency,
 gross_minor,
 commission_total_minor,
 buyer_commission_minor,
 seller_commission_minor,
 buyer_payable_total_minor,
 seller_net_minor,
 commission_policy_version,
 commission_rate_rule_version,
 commission_rate_basis_points,
 commission_payer_rule_version,
 commission_payer,
 commission_split_rule_version,
 snapshot_sha256,
 payload_schema_version,
 payload_json,
 payload_sha256,
 state,
 destination_policy_status,
 fulfillment_guard_event_id,
 created_at,
 destination_policy_version,
 destination_plan_sha256,
 destination_plan_status,
 currency_minor_unit_precision,
 currency_definition_version_id,
 commission_tahawy,
 project_share_tahawy,
 referral_tree_share_tahawy,
 transaction_referral_share_tahawy,
 association_share_tahawy,
 tahawy_rate_rule_version,
 tahawy_split_rule_version,
 tahawy_tree_weighting_rule_version,
 payer_commission_tahawy_rule_version,
 payer_commission_total_tahawy,
 payer_buyer_commission_tahawy,
 payer_seller_commission_tahawy,
 payer_budget_surplus_remainder_tahawy,
 payer_snapshot_json,
 payer_snapshot_sha256,
 effective_payer_commission_total_tahawy,
 effective_payer_buyer_commission_tahawy,
 effective_payer_seller_commission_tahawy,
 effective_payer_budget_surplus_remainder_tahawy,
 effective_payer_snapshot_json,
 effective_payer_snapshot_sha256 FROM commission_pending_vault;

-- Match the established 0133 rebuild pattern: with legacy_alter_table ON,
-- DROP keeps every child FK target and external trigger reference at the canonical
-- table name. Deferred checks cover the short DROP/RENAME window; the full D1 smoke
-- and SQLite regression re-check all FKs after the replacement table is restored.
PRAGMA legacy_alter_table = ON;
DROP TABLE commission_pending_vault;
ALTER TABLE commission_pending_vault_rebuild RENAME TO commission_pending_vault;
PRAGMA legacy_alter_table = OFF;
CREATE INDEX idx_commission_pending_vault_state_created ON commission_pending_vault(state,created_at);
PRAGMA foreign_key_check;
PRAGMA defer_foreign_keys = OFF;

CREATE TRIGGER trg_commission_pending_vault_payload_identity_guard BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
 AND json_extract(NEW.payload_json,'$.schemaVersion') IS 1
 AND json_extract(NEW.payload_json,'$.snapshot.orderId') IS o.id
 AND json_extract(NEW.payload_json,'$.snapshot.merchantId') IS o.merchant_id
 AND json_extract(NEW.payload_json,'$.snapshot.productId') IS o.product_id
 AND json_extract(NEW.payload_json,'$.snapshot.canonicalProductId') IS o.canonical_product_id
 AND json_extract(NEW.payload_json,'$.snapshot.customerUserId') IS o.customer_user_id
 AND json_extract(NEW.payload_json,'$.snapshot.currency') IS o.currency)
BEGIN SELECT RAISE(ABORT,'pending vault must match accepted order snapshot and must not coexist with posted allocation'); END;

CREATE TRIGGER trg_commission_pending_vault_no_replace BEFORE INSERT ON commission_pending_vault
WHEN EXISTS(SELECT 1 FROM commission_pending_vault WHERE id=NEW.id OR order_id=NEW.order_id)
BEGIN SELECT RAISE(ABORT,'pending vault identity cannot be replaced'); END;

CREATE TRIGGER trg_commission_pending_vault_no_update BEFORE UPDATE ON commission_pending_vault
BEGIN SELECT RAISE(ABORT,'pending vault envelope is immutable'); END;

CREATE TRIGGER trg_commission_pending_vault_no_delete BEFORE DELETE ON commission_pending_vault
BEGIN SELECT RAISE(ABORT,'pending vault is append-only'); END;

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
    WHEN o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL THEN CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
    ELSE CAST(NEW.commission_total_minor/2 AS INTEGER) END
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

CREATE TRIGGER trg_commission_pending_vault_requires_tahawy_snapshot
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
 AND (
   NEW.commission_tahawy IS NULL OR NEW.commission_tahawy='' OR NEW.commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.commission_tahawy<>'0' AND substr(NEW.commission_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.project_share_tahawy IS NULL OR NEW.project_share_tahawy='' OR NEW.project_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.project_share_tahawy<>'0' AND substr(NEW.project_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.referral_tree_share_tahawy IS NULL OR NEW.referral_tree_share_tahawy='' OR NEW.referral_tree_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.referral_tree_share_tahawy<>'0' AND substr(NEW.referral_tree_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.transaction_referral_share_tahawy IS NULL OR NEW.transaction_referral_share_tahawy='' OR NEW.transaction_referral_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.transaction_referral_share_tahawy<>'0' AND substr(NEW.transaction_referral_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.association_share_tahawy IS NULL OR NEW.association_share_tahawy='' OR NEW.association_share_tahawy GLOB '*[^0-9]*'
   OR (NEW.association_share_tahawy<>'0' AND substr(NEW.association_share_tahawy,1,1) NOT BETWEEN '1' AND '9')
   OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
   OR NEW.commission_rate_basis_points IS NOT 250
   OR NEW.tahawy_rate_rule_version IS NOT 'commission-tahawy-v2-250bp'
   OR NEW.tahawy_split_rule_version IS NOT 'commission-tahawy-v1-50-20-20-10'
   OR NEW.tahawy_tree_weighting_rule_version NOT IN ('registration-tree-v1-child-double-parent','registration-tree-v2-parent-double-child')
   OR NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.referral_tree_rule_version=NEW.tahawy_tree_weighting_rule_version)
   OR json_extract(NEW.payload_json,'$.snapshot.commissionTahawy') IS NOT NEW.commission_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyRateRuleVersion') IS NOT NEW.tahawy_rate_rule_version
   OR json_extract(NEW.payload_json,'$.snapshot.tahawySplitRuleVersion') IS NOT NEW.tahawy_split_rule_version
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyTreeWeightingRuleVersion') IS NOT NEW.tahawy_tree_weighting_rule_version
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.project') IS NOT NEW.project_share_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.referralTree') IS NOT NEW.referral_tree_share_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.transactionReferral') IS NOT NEW.transaction_referral_share_tahawy
   OR json_extract(NEW.payload_json,'$.snapshot.tahawyComponents.association') IS NOT NEW.association_share_tahawy
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.commissionTahawy') IS NOT NEW.commission_tahawy
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.rateRuleVersion') IS NOT NEW.tahawy_rate_rule_version
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.splitRuleVersion') IS NOT NEW.tahawy_split_rule_version
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.plan.treeWeightingRuleVersion') IS NOT NEW.tahawy_tree_weighting_rule_version
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.planSha256') IS NULL
   OR json_extract(NEW.payload_json,'$.tahawyPolicy.evidenceSha256') IS NULL
 )
BEGIN
 SELECT RAISE(ABORT,'new shared-payer commission vault requires an exact immutable TAHAWY snapshot');
END;

CREATE TRIGGER trg_commission_ledger_capture_tahawy_hold
AFTER INSERT ON commission_pending_vault
WHEN NEW.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
  unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
  source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
  destination_policy_version,source_sha256,idempotency_key,created_at
 ) VALUES (
  'commission-tahawy-hold:'||NEW.id,'commission_pending_vault',NEW.id||':tahawy:hold',
  NEW.order_id,'commission_hold','commission_pending','tahawy','policy_review',
  'tahawy_units',NEW.commission_tahawy,NEW.currency,NEW.currency_minor_unit_precision,
  NEW.currency_definition_version_id,CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,
  NEW.destination_policy_version,NEW.payload_sha256,
  'commission-ledger:tahawy-hold:'||NEW.id,NEW.created_at
 );
END;

CREATE TRIGGER trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      (o.commission_payer_tahawy_rule_version IS NULL
        AND NEW.payer_commission_tahawy_rule_version IS NULL
        AND NEW.payer_commission_total_tahawy IS NULL
        AND NEW.payer_buyer_commission_tahawy IS NULL
        AND NEW.payer_seller_commission_tahawy IS NULL
        AND NEW.payer_budget_surplus_remainder_tahawy IS NULL
        AND NEW.payer_snapshot_json IS NULL
        AND NEW.payer_snapshot_sha256 IS NULL
        AND NEW.effective_payer_commission_total_tahawy IS NULL
        AND NEW.effective_payer_buyer_commission_tahawy IS NULL
        AND NEW.effective_payer_seller_commission_tahawy IS NULL
        AND NEW.effective_payer_budget_surplus_remainder_tahawy IS NULL
        AND NEW.effective_payer_snapshot_json IS NULL
        AND NEW.effective_payer_snapshot_sha256 IS NULL)
      OR
      (o.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
        AND NEW.payer_commission_tahawy_rule_version IS o.commission_payer_tahawy_rule_version
        AND NEW.payer_commission_total_tahawy IS o.commission_total_tahawy
        AND NEW.payer_buyer_commission_tahawy IS o.buyer_commission_tahawy
        AND NEW.payer_seller_commission_tahawy IS o.seller_commission_tahawy
        AND NEW.payer_budget_surplus_remainder_tahawy IS o.budget_surplus_remainder_tahawy
        AND NEW.payer_snapshot_json IS o.commission_payer_tahawy_snapshot_json
        AND NEW.payer_snapshot_sha256 IS o.commission_payer_tahawy_snapshot_sha256
        AND NEW.payer_buyer_commission_tahawy IS NEW.payer_seller_commission_tahawy
        AND NEW.payer_budget_surplus_remainder_tahawy IS '0'
        AND NEW.effective_payer_commission_total_tahawy IS NOT NULL
        AND NEW.effective_payer_buyer_commission_tahawy IS NOT NULL
        AND NEW.effective_payer_seller_commission_tahawy IS NEW.effective_payer_buyer_commission_tahawy
        AND NEW.effective_payer_budget_surplus_remainder_tahawy IS '0'
        AND NEW.effective_payer_commission_total_tahawy IS NEW.commission_tahawy
        AND NEW.effective_payer_snapshot_json IS NOT NULL
        AND NEW.effective_payer_snapshot_sha256 IS NOT NULL
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveCommissionTotalTahawy') IS NEW.effective_payer_commission_total_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveBuyerCommissionTahawy') IS NEW.effective_payer_buyer_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveSellerCommissionTahawy') IS NEW.effective_payer_seller_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveBudgetSurplusRemainderTahawy') IS NEW.effective_payer_budget_surplus_remainder_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveCommissionPayerTahawySnapshotJson') IS NEW.effective_payer_snapshot_json
        AND json_extract(NEW.payload_json,'$.snapshot.effectiveCommissionPayerTahawySnapshotSha256') IS NEW.effective_payer_snapshot_sha256
        AND json_extract(NEW.effective_payer_snapshot_json,'$.payerRuleVersion') IS NEW.payer_commission_tahawy_rule_version
        AND json_extract(NEW.effective_payer_snapshot_json,'$.grossMinor') IS NEW.gross_minor
        AND json_extract(NEW.effective_payer_snapshot_json,'$.currency') IS NEW.currency
        AND json_extract(NEW.effective_payer_snapshot_json,'$.merchantId') IS NEW.merchant_id
        AND json_extract(NEW.effective_payer_snapshot_json,'$.commissionTahawy') IS NEW.effective_payer_commission_total_tahawy
        AND json_extract(NEW.effective_payer_snapshot_json,'$.buyerCommissionTahawy') IS NEW.effective_payer_buyer_commission_tahawy
        AND json_extract(NEW.effective_payer_snapshot_json,'$.sellerCommissionTahawy') IS NEW.effective_payer_seller_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerTahawyRuleVersion') IS NEW.payer_commission_tahawy_rule_version
        AND json_extract(NEW.payload_json,'$.snapshot.commissionTotalTahawy') IS NEW.payer_commission_total_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.buyerCommissionTahawy') IS NEW.payer_buyer_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.sellerCommissionTahawy') IS NEW.payer_seller_commission_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.budgetSurplusRemainderTahawy') IS NEW.payer_budget_surplus_remainder_tahawy
        AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerTahawySnapshotJson') IS NEW.payer_snapshot_json
        AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerTahawySnapshotSha256') IS NEW.payer_snapshot_sha256)
    )
)
BEGIN
  SELECT RAISE(ABORT,'pending vault must preserve the exact immutable TAHAWY payer snapshot from its order');
END;

CREATE TRIGGER trg_commission_ledger_capture_vault
AFTER INSERT ON commission_pending_vault
BEGIN
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
  )
  SELECT 'commission-hold:'||NEW.id,'commission_pending_vault',NEW.id,NEW.order_id,'commission_hold',
    'commission_pending','commission_total',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.commission_total_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    'commission-ledger:hold:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
  )
  SELECT 'commission-buyer-payer:'||NEW.id,'commission_pending_vault',NEW.id||':buyer',NEW.order_id,'entitlement',
    'buyer_commission','buyer_payer',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.buyer_commission_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    'commission-ledger:buyer-payer:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
    unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
    amount_minor,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at
  )
  SELECT 'commission-seller-payer:'||NEW.id,'commission_pending_vault',NEW.id||':seller',NEW.order_id,'entitlement',
    'seller_commission','seller_payer',NEW.state,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.seller_commission_minor,
    'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    'commission-ledger:seller-payer:'||NEW.id,NEW.created_at
  WHERE NEW.payer_commission_tahawy_rule_version IS NULL;
END;

CREATE TRIGGER trg_commission_ledger_capture_exact_tahawy_payers
AFTER INSERT ON commission_pending_vault
WHEN NEW.payer_commission_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
BEGIN
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,reason,
    unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
    source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
    destination_policy_version,source_sha256,idempotency_key,created_at
  ) VALUES (
    'commission-hold-tahawy:'||NEW.id,'commission_pending_vault',NEW.id||':commission-total-tahawy',
    NEW.order_id,'commission_hold','commission_pending','commission_total',NEW.state,
    'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',NEW.effective_payer_commission_total_tahawy,
    NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
    CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.effective_payer_snapshot_sha256,'commission-ledger:hold-tahawy:'||NEW.id,NEW.created_at
  );
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,reason,
    unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
    source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
    destination_policy_version,source_sha256,idempotency_key,created_at
  ) VALUES (
    'commission-buyer-payer-tahawy:'||NEW.id,'commission_pending_vault',NEW.id||':buyer-payer-tahawy',
    NEW.order_id,'entitlement','buyer_commission','buyer_payer',NEW.state,
    'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',NEW.effective_payer_buyer_commission_tahawy,
    NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
    CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.effective_payer_snapshot_sha256,'commission-ledger:buyer-payer-tahawy:'||NEW.id,NEW.created_at
  );
  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,reason,
    unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
    source_currency_definition_version_id,source_amount_minor,direction,commission_policy_version,
    destination_policy_version,source_sha256,idempotency_key,created_at
  ) VALUES (
    'commission-seller-payer-tahawy:'||NEW.id,'commission_pending_vault',NEW.id||':seller-payer-tahawy',
    NEW.order_id,'entitlement','seller_commission','seller_payer',NEW.state,
    'exact_equal_125bp_tahawy_payer_snapshot','tahawy_units',NEW.effective_payer_seller_commission_tahawy,
    NEW.currency,NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,
    CAST(NEW.gross_minor AS TEXT),'memo',NEW.commission_policy_version,NEW.destination_policy_version,
    NEW.effective_payer_snapshot_sha256,'commission-ledger:seller-payer-tahawy:'||NEW.id,NEW.created_at
  );
END;

CREATE TRIGGER trg_commission_pending_vault_exact_tahawy_arithmetic
BEFORE INSERT ON commission_pending_vault
WHEN NEW.payer_commission_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   NEW.gross_minor IS NULL
   OR NEW.effective_payer_buyer_commission_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(CAST(NEW.gross_minor AS TEXT))),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
   OR NEW.effective_payer_buyer_commission_tahawy IS NOT NEW.effective_payer_seller_commission_tahawy
   OR NEW.effective_payer_budget_surplus_remainder_tahawy IS NOT '0'
   OR NEW.effective_payer_commission_total_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(NEW.effective_payer_buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
 )
BEGIN
 SELECT RAISE(ABORT,'pending vault effective TAHAWY payer amounts are not exactly conserved');
END;

CREATE TRIGGER trg_commission_pending_vault_destination_snapshot_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT (
 (NEW.destination_plan_status IS 'not_snapshotted'
  AND NEW.destination_policy_version IS NULL
  AND NEW.destination_plan_sha256 IS NULL
  AND EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.commission_destination_policy_version IS NULL))
 OR
 (NEW.destination_plan_status IS 'snapshot_approved_pending'
  AND NEW.destination_policy_version IS 'commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND NEW.destination_plan_sha256 IS NOT NULL
  AND json_extract(NEW.payload_json,'$.destinationPolicy.status') IS 'snapshot_approved_pending'
  AND json_extract(NEW.payload_json,'$.destinationPolicy.policyVersion') IS NEW.destination_policy_version
  AND json_extract(NEW.payload_json,'$.destinationPolicy.planSha256') IS NEW.destination_plan_sha256
  AND json_type(NEW.payload_json,'$.destinationPolicy.evidenceSha256') IS 'text'
  AND length(json_extract(NEW.payload_json,'$.destinationPolicy.evidenceSha256'))=64
  AND json_extract(NEW.payload_json,'$.destinationPolicy.plan.policyVersion') IS NEW.destination_policy_version
  AND json_extract(NEW.payload_json,'$.snapshot.commissionDestinationPolicyVersion') IS NEW.destination_policy_version
  AND EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id
    AND o.commission_destination_policy_version=NEW.destination_policy_version))
)
BEGIN SELECT RAISE(ABORT,'pending vault requires a valid destination policy snapshot header'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_plan_totals_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND NOT (
 json_extract(NEW.payload_json,'$.destinationPolicy.plan.commissionMinor') IS NEW.commission_total_minor
 AND json_extract(NEW.payload_json,'$.destinationPolicy.plan.totalAccountedMinor') IS NEW.commission_total_minor
 AND json_type(NEW.payload_json,'$.destinationPolicy.plan.lines') IS 'array'
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
      FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines'))=NEW.commission_total_minor
)
BEGIN SELECT RAISE(ABORT,'pending vault destination plan totals do not conserve commission'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_component_totals_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND NOT (
 (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'project') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.projectShareMinor')
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'association') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.associationPoolMinor')
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'vertical') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.verticalPoolMinor')
 AND (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
  FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
  WHERE json_extract(value,'$.sourceComponent') IS 'horizontal') IS json_extract(NEW.payload_json,'$.destinationPolicy.plan.horizontalPoolMinor')
)
BEGIN SELECT RAISE(ABORT,'pending vault destination component totals do not conserve each independent pool'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_line_shape_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_type(line.value,'$.amountMinor') IS NOT 'integer'
    OR CAST(json_extract(line.value,'$.amountMinor') AS INTEGER)<=0
    OR json_type(line.value,'$.sourceComponent') IS NOT 'text'
    OR json_type(line.value,'$.destination') IS NOT 'text'
    OR json_type(line.value,'$.disposition') IS NOT 'text'
    OR json_type(line.value,'$.reason') IS NOT 'text'
    OR json_extract(line.value,'$.sourceComponent') NOT IN ('project','association','vertical','horizontal')
    OR json_extract(line.value,'$.destination') NOT IN ('project','association','vertical_merchant','vertical_customer','horizontal_merchant','budget_surplus')
    OR json_extract(line.value,'$.disposition') NOT IN ('retained','reward','budget_surplus','held')
    OR json_extract(line.value,'$.reason') NOT IN ('project_share','eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')
    OR (json_extract(line.value,'$.disposition') IN ('retained','reward') AND json_type(line.value,'$.recipientId') IS NOT 'text')
    OR (json_extract(line.value,'$.disposition') IN ('budget_surplus','held') AND json_type(line.value,'$.recipientId') IS NOT 'null')
)
BEGIN SELECT RAISE(ABORT,'pending vault destination line has an invalid shape or enum'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_line_reason_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE (json_extract(line.value,'$.disposition')='reward' AND json_extract(line.value,'$.reason')<>'eligible_beneficiary')
    OR (json_extract(line.value,'$.disposition')='held' AND json_extract(line.value,'$.reason')<>'evidence_unverified')
    OR (json_extract(line.value,'$.disposition')='budget_surplus' AND json_extract(line.value,'$.reason') NOT IN ('verified_absent','fractional_remainder'))
    OR (json_extract(line.value,'$.disposition')='retained' AND json_extract(line.value,'$.reason')<>'project_share')
)
BEGIN SELECT RAISE(ABORT,'pending vault destination line reason does not match its disposition'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_recipient_scope_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 JOIN orders o ON o.id=NEW.order_id
 WHERE (json_extract(line.value,'$.destination') IN ('vertical_merchant','vertical_customer','horizontal_merchant')
        AND json_extract(line.value,'$.recipientId') IN (o.merchant_id,o.customer_user_id))
    OR (json_extract(line.value,'$.destination')='association'
        AND json_extract(line.value,'$.recipientId')=o.merchant_id)
    OR (json_extract(line.value,'$.sourceComponent')='project'
        AND (json_extract(line.value,'$.destination')<>'project'
          OR json_extract(line.value,'$.disposition')<>'retained'
          OR json_extract(line.value,'$.recipientId')<>'swenetr_project'))
)
BEGIN SELECT RAISE(ABORT,'pending vault destination recipient or project scope is invalid'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_association_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='association'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.associationCandidates') candidate
     WHERE json_extract(candidate.value,'$.merchant_id')=json_extract(line.value,'$.recipientId'))
)
BEGIN SELECT RAISE(ABORT,'association destination reward lacks exact candidate evidence'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_vertical_merchant_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='vertical_merchant'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.merchant.beneficiaryIdsRootToLeaf') ancestor
     WHERE ancestor.value=json_extract(line.value,'$.recipientId')
       AND CAST(ancestor.key AS INTEGER)=json_extract(line.value,'$.depthFromRoot'))
)
BEGIN SELECT RAISE(ABORT,'vertical merchant reward lacks exact ancestry evidence'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_vertical_customer_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='vertical_customer'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.customer.beneficiaryIdsRootToLeaf') ancestor
     WHERE ancestor.value=json_extract(line.value,'$.recipientId')
       AND CAST(ancestor.key AS INTEGER)=json_extract(line.value,'$.depthFromRoot'))
)
BEGIN SELECT RAISE(ABORT,'vertical customer reward lacks exact ancestry evidence'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_horizontal_evidence_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE json_extract(line.value,'$.destination')='horizontal_merchant'
   AND json_extract(line.value,'$.disposition')='reward'
   AND NOT EXISTS (SELECT 1 FROM json_each(NEW.payload_json,'$.fulfillmentEvidence.channelAvailability.horizontalReferralEligibilityDecisions') decision
     WHERE json_extract(decision.value,'$.merchantId')=json_extract(line.value,'$.recipientId')
       AND json_extract(decision.value,'$.eligible')=1)
)
BEGIN SELECT RAISE(ABORT,'horizontal merchant reward lacks exact eligibility evidence'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_component_routing_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending' AND EXISTS (
 SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
 WHERE (json_extract(line.value,'$.sourceComponent')='association'
        AND NOT ((json_extract(line.value,'$.destination')='association' AND json_extract(line.value,'$.disposition') IN ('reward','held'))
          OR (json_extract(line.value,'$.destination')='budget_surplus' AND json_extract(line.value,'$.disposition')='budget_surplus')))
    OR (json_extract(line.value,'$.sourceComponent')='vertical'
        AND NOT ((json_extract(line.value,'$.destination') IN ('vertical_merchant','vertical_customer') AND json_extract(line.value,'$.disposition') IN ('reward','held'))
          OR (json_extract(line.value,'$.destination')='budget_surplus' AND json_extract(line.value,'$.disposition')='budget_surplus')))
    OR (json_extract(line.value,'$.sourceComponent')='horizontal'
        AND NOT ((json_extract(line.value,'$.destination')='horizontal_merchant' AND json_extract(line.value,'$.disposition') IN ('reward','held'))
          OR (json_extract(line.value,'$.destination')='budget_surplus' AND json_extract(line.value,'$.disposition')='budget_surplus')))
)
BEGIN SELECT RAISE(ABORT,'pending vault destination does not match its independent source component'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_pool_weights_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending'
 AND (
  json_type(NEW.payload_json,'$.destinationPolicy.plan.projectShareMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.projectShareMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*50)/100
    + CASE WHEN
      ((NEW.commission_total_minor*10)%100 > (NEW.commission_total_minor*50)%100)
      + 2*((NEW.commission_total_minor*20)%100 > (NEW.commission_total_minor*50)%100)
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
  OR json_type(NEW.payload_json,'$.destinationPolicy.plan.associationPoolMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.associationPoolMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*10)/100
    + CASE WHEN
      ((NEW.commission_total_minor*50)%100 >= (NEW.commission_total_minor*10)%100)
      + 2*((NEW.commission_total_minor*20)%100 > (NEW.commission_total_minor*10)%100)
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
  OR json_type(NEW.payload_json,'$.destinationPolicy.plan.verticalPoolMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.verticalPoolMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*20)/100
    + CASE WHEN
      ((NEW.commission_total_minor*50)%100 >= (NEW.commission_total_minor*20)%100)
      + ((NEW.commission_total_minor*10)%100 >= (NEW.commission_total_minor*20)%100)
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
  OR json_type(NEW.payload_json,'$.destinationPolicy.plan.horizontalPoolMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.horizontalPoolMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*20)/100
    + CASE WHEN
      ((NEW.commission_total_minor*50)%100 >= (NEW.commission_total_minor*20)%100)
      + ((NEW.commission_total_minor*10)%100 >= (NEW.commission_total_minor*20)%100)
      -- Vertical has the same 20% remainder and precedes horizontal in tie order.
      + 1
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
 )
BEGIN
 SELECT RAISE(ABORT,'pending vault destination component pools do not match the approved 50/10/20/20 policy');
END;

CREATE TRIGGER trg_pending_vault_currency_precision_insert_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
 SELECT 1 FROM orders o JOIN currency_definition_versions d
  ON d.id=o.currency_definition_version_id
 WHERE o.id=NEW.order_id AND o.currency=NEW.currency
  AND o.currency_minor_unit_precision=d.minor_unit_precision
  AND NEW.currency=o.currency
  AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.currency_definition_version_id=o.currency_definition_version_id
  AND json_extract(NEW.payload_json,'$.snapshot.currencyMinorUnitPrecision')=o.currency_minor_unit_precision
  AND json_extract(NEW.payload_json,'$.snapshot.currencyDefinitionVersionId')=o.currency_definition_version_id
)
BEGIN SELECT RAISE(ABORT,'pending commission vault must preserve the order currency precision snapshot'); END;

CREATE TRIGGER trg_commission_pending_vault_destination_snapshot_no_update
BEFORE UPDATE OF destination_policy_version,destination_plan_sha256,destination_plan_status ON commission_pending_vault
BEGIN SELECT RAISE(ABORT,'pending vault destination snapshot is immutable'); END;
