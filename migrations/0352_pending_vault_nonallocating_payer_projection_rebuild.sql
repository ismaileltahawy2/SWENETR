-- Rebuild the pending commission vault with non-allocating minor-unit payer projections.
-- New exact-TAHAWY payer rows may retain a one-minor-unit projection remainder;
-- historical v5 ceil/floor and v4 buyer-pays rows remain valid and unchanged.
-- The table is referenced by pending sub-ledgers and immutable fulfillment evidence.
PRAGMA defer_foreign_keys = ON;

-- Detach every external trigger whose SQL reads the vault while its table is replaced.
DROP TRIGGER IF EXISTS trg_commission_allocations_block_pending_vault;
DROP TRIGGER IF EXISTS trg_stockout_route_vault_fulfilled_evidence_insert_guard;
DROP TRIGGER IF EXISTS trg_commission_pending_destination_line_insert_guard;
DROP TRIGGER IF EXISTS trg_commission_pending_destination_plan_commit_guard;
DROP TRIGGER IF EXISTS trg_order_events_require_destination_commit;
DROP TRIGGER IF EXISTS trg_pending_destination_currency_precision_insert_guard;
DROP TRIGGER IF EXISTS trg_pending_destination_commit_currency_snapshot_guard;
DROP TRIGGER IF EXISTS trg_pending_referral_v4_plan_insert_guard;
DROP TRIGGER IF EXISTS trg_pending_referral_v4_line_insert_guard;
DROP TRIGGER IF EXISTS trg_pending_referral_v4_commit_guard;
DROP TRIGGER IF EXISTS trg_stockout_route_chain_session_update_guard;
DROP TRIGGER IF EXISTS trg_commission_pending_tahawy_line_insert_guard;
DROP TRIGGER IF EXISTS trg_commission_ledger_capture_tahawy_line;
DROP TRIGGER IF EXISTS trg_commission_pending_tahawy_commit_guard;
DROP TRIGGER IF EXISTS trg_order_events_require_tahawy_commission_commit;
DROP TRIGGER IF EXISTS trg_pending_referral_v4_tahawy_plan_insert_guard;
DROP TRIGGER IF EXISTS trg_pending_referral_v4_tahawy_commit_guard;
DROP TRIGGER IF EXISTS trg_commission_ledger_capture_destination;
DROP TRIGGER IF EXISTS trg_commission_ledger_insert_requires_pending_source;
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation;
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_matching_buyer_paid_snapshot;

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
 currency_minor_unit_precision INTEGER CHECK(currency_minor_unit_precision IS NULL OR (typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4)),
 currency_definition_version_id TEXT REFERENCES currency_definition_versions(id),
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

-- Reinstall external triggers after the canonical vault table and its 30 direct guards exist.
CREATE TRIGGER trg_commission_allocations_block_pending_vault
BEFORE INSERT ON commission_allocations
WHEN EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=NEW.order_id)
BEGIN SELECT RAISE(ABORT,'commission allocation cannot be posted while its order is held in the pending vault'); END;

CREATE TRIGGER trg_stockout_route_vault_fulfilled_evidence_insert_guard
BEFORE INSERT ON stockout_route_vault_fulfilled_evidence
WHEN NOT EXISTS (SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 JOIN stockout_route_order_intents i ON i.order_id=o.id
 JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
 JOIN stockout_route_chain_hops h ON h.id=i.terminal_hop_id
 JOIN products p ON p.id=o.product_id JOIN canonical_product_identities c ON c.id=i.canonical_product_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id AND v.state='policy_review'
 AND o.status='fulfilled' AND o.merchant_id=i.receiving_merchant_id AND o.product_id=i.receiving_product_id
 AND o.canonical_product_id=i.canonical_product_id AND i.id=NEW.route_intent_id AND i.route_id=NEW.route_id
 AND i.journey_id=NEW.journey_id AND i.terminal_hop_id=NEW.terminal_hop_id
 AND i.path_snapshot_sha256=NEW.path_snapshot_sha256 AND s.status='order_pending' AND s.order_id=o.id
 AND s.terminal_hop_id=h.id AND s.path_snapshot_sha256=NEW.path_snapshot_sha256
 AND h.journey_id=s.id AND h.route_id=i.route_id AND p.owner_id=i.receiving_merchant_id
 AND p.canonical_product_id=i.canonical_product_id AND c.verification_status='verified'
 AND NEW.canonical_product_id=i.canonical_product_id AND NEW.receiving_product_id=i.receiving_product_id
 AND NEW.receiving_merchant_id=i.receiving_merchant_id)
BEGIN SELECT RAISE(ABORT,'vault route evidence requires exact fulfilled order and journey'); END;

CREATE TRIGGER trg_commission_pending_destination_line_insert_guard
BEFORE INSERT ON commission_pending_destination_lines
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version=NEW.policy_version
  AND v.destination_plan_status='snapshot_approved_pending'
  AND v.destination_plan_sha256 IS NOT NULL
  AND o.commission_destination_policy_version=NEW.policy_version
  AND o.currency=NEW.currency AND o.status='fulfilled'
)
 OR (NEW.destination IN ('vertical_merchant','vertical_customer','horizontal_merchant')
     AND EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND NEW.recipient_id IN (o.merchant_id,o.customer_user_id)))
 OR (NEW.destination='association' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.associationCandidates') c
       WHERE v.id=NEW.vault_id AND json_extract(c.value,'$.merchant_id')=NEW.recipient_id))
 OR (NEW.destination='vertical_merchant' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.merchant.beneficiaryIdsRootToLeaf') a
       WHERE v.id=NEW.vault_id AND a.value=NEW.recipient_id AND CAST(a.key AS INTEGER)=NEW.depth_from_root))
 OR (NEW.destination='vertical_customer' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.customer.beneficiaryIdsRootToLeaf') a
       WHERE v.id=NEW.vault_id AND a.value=NEW.recipient_id AND CAST(a.key AS INTEGER)=NEW.depth_from_root))
 OR (NEW.destination='horizontal_merchant' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.channelAvailability.horizontalReferralEligibilityDecisions') d
       WHERE v.id=NEW.vault_id AND json_extract(d.value,'$.merchantId')=NEW.recipient_id AND json_extract(d.value,'$.eligible')=1))
BEGIN SELECT RAISE(ABORT,'pending destination line must match the immutable vault and verified beneficiary evidence'); END;

CREATE TRIGGER trg_commission_pending_destination_plan_commit_guard
BEFORE INSERT ON commission_pending_destination_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version=NEW.policy_version
  AND v.destination_plan_sha256=NEW.plan_sha256
  AND v.destination_plan_status='snapshot_approved_pending'
  AND json_extract(v.payload_json,'$.destinationPolicy.evidenceSha256')=NEW.evidence_sha256
  AND json_array_length(v.payload_json,'$.destinationPolicy.plan.lines')=NEW.line_count
  AND json_extract(v.payload_json,'$.destinationPolicy.plan.totalAccountedMinor')=NEW.total_minor
  AND NEW.total_minor=v.commission_total_minor
  AND o.commission_destination_policy_version=NEW.policy_version
  AND o.status='fulfilled'
  AND (SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id)=NEW.line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id)=NEW.total_minor
  AND (SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id AND l.destination='budget_surplus')=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id AND l.destination='budget_surplus')=NEW.surplus_total_minor
  AND (SELECT COUNT(*) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=v.id)=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=v.id)=NEW.surplus_total_minor
  AND NOT EXISTS (
   SELECT 1 FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_destination_lines l
    WHERE l.vault_id=v.id
     AND l.line_index=CAST(p.key AS INTEGER)
     AND l.source_component=json_extract(p.value,'$.sourceComponent')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_minor=json_extract(p.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_destination_lines l
   WHERE l.vault_id=v.id AND NOT EXISTS (
    SELECT 1 FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
    WHERE CAST(p.key AS INTEGER)=l.line_index
     AND l.source_component=json_extract(p.value,'$.sourceComponent')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_minor=json_extract(p.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_budget_surplus_entries b
   JOIN commission_pending_destination_lines l ON l.id=b.destination_line_id
   WHERE l.vault_id=v.id AND (l.destination<>'budget_surplus' OR l.disposition<>'budget_surplus'
     OR b.amount_minor<>l.amount_minor OR b.currency<>l.currency OR b.reason<>l.reason)
  )
)
BEGIN SELECT RAISE(ABORT,'pending destination commit requires every immutable plan line and Budget Surplus entry'); END;

CREATE TRIGGER trg_order_events_require_destination_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND EXISTS (SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.order_id=o.id
   WHERE o.id=NEW.order_id AND o.commission_destination_policy_version IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM commission_pending_destination_plan_commits c
      WHERE c.vault_id=v.id AND c.order_id=o.id AND c.plan_sha256=v.destination_plan_sha256))
BEGIN SELECT RAISE(ABORT,'commission vault hold requires a complete committed destination plan'); END;

CREATE TRIGGER trg_pending_destination_currency_precision_insert_guard
BEFORE INSERT ON commission_pending_destination_lines
WHEN NOT EXISTS (
 SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.id=NEW.vault_id
 WHERE o.id=NEW.order_id AND o.currency=NEW.currency
  AND o.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND o.currency_definition_version_id=NEW.currency_definition_version_id
  AND v.order_id=o.id AND v.currency=NEW.currency
  AND v.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND v.currency_definition_version_id=NEW.currency_definition_version_id
)
BEGIN SELECT RAISE(ABORT,'pending destination line must preserve the order and vault currency precision snapshot'); END;

CREATE TRIGGER trg_pending_destination_commit_currency_snapshot_guard
BEFORE INSERT ON commission_pending_destination_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.currency=o.currency
  AND v.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND v.currency_definition_version_id=o.currency_definition_version_id
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_destination_lines l
   WHERE l.vault_id=v.id AND (
    l.currency<>v.currency
    OR l.currency_minor_unit_precision<>v.currency_minor_unit_precision
    OR l.currency_definition_version_id<>v.currency_definition_version_id
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_budget_surplus_entries b
   JOIN commission_pending_destination_lines l ON l.id=b.destination_line_id
   WHERE b.vault_id=v.id AND (
    b.currency<>l.currency
    OR b.currency_minor_unit_precision<>l.currency_minor_unit_precision
    OR b.currency_definition_version_id<>l.currency_definition_version_id
   )
  )
)
BEGIN SELECT RAISE(ABORT,'pending destination commit requires one consistent order and vault currency precision snapshot'); END;

CREATE TRIGGER trg_pending_referral_v4_plan_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_plans
WHEN NOT EXISTS (
 SELECT 1
 FROM commission_pending_vault v
 JOIN orders o ON o.id=v.order_id
 JOIN commission_pending_destination_plan_commits c
   ON c.vault_id=v.id AND c.order_id=o.id
 JOIN currency_definition_versions d ON d.id=NEW.currency_definition_version_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND o.status='fulfilled'
  AND v.destination_plan_status='snapshot_approved_pending'
  AND v.destination_policy_version=c.policy_version
  AND c.id=NEW.source_destination_commit_id
  AND v.currency=o.currency AND NEW.currency=o.currency
  AND v.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND v.currency_definition_version_id=o.currency_definition_version_id
  AND NEW.currency_definition_version_id=o.currency_definition_version_id
  AND d.currency_code=NEW.currency AND d.minor_unit_precision=NEW.currency_minor_unit_precision
  AND d.approval_status='approved'
  AND json_extract(v.payload_json,'$.destinationPolicy.planSha256')=c.plan_sha256
  AND json_extract(v.payload_json,'$.destinationPolicy.evidenceSha256')=c.evidence_sha256
  AND NEW.source_fulfillment_evidence_sha256=c.evidence_sha256
  AND json_extract(NEW.plan_json,'$.policyVersion')=NEW.policy_version
  AND json_extract(NEW.plan_json,'$.evidenceRuleVersion')=NEW.evidence_rule_version
  AND json_extract(NEW.plan_json,'$.treeWeightingRuleVersion')=NEW.tree_weighting_rule_version
  AND json_extract(NEW.plan_json,'$.orderId')=NEW.order_id
  AND json_extract(NEW.plan_json,'$.totalInputMinor')=NEW.total_input_minor
  AND json_extract(NEW.plan_json,'$.totalAccountedMinor')=NEW.total_accounted_minor
  AND json_array_length(NEW.plan_json,'$.lines')=NEW.line_count
  AND json_extract(NEW.plan_json,'$.snapshotCanonicalMaterial')=NEW.evidence_json
  AND json_extract(NEW.plan_json,'$.verticalPoolMinor') IS NULL
  AND json_extract(NEW.plan_json,'$.horizontalPoolMinor') IS NULL
  AND (
   SELECT COALESCE(SUM(CASE WHEN json_extract(p.value,'$.sourceComponent')='vertical'
    THEN json_extract(p.value,'$.amountMinor') ELSE 0 END),0)
   FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
  )=NEW.vertical_pool_minor
  AND (
   SELECT COALESCE(SUM(CASE WHEN json_extract(p.value,'$.sourceComponent')='horizontal'
    THEN json_extract(p.value,'$.amountMinor') ELSE 0 END),0)
   FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
  )=NEW.horizontal_pool_minor
  AND NEW.total_input_minor=NEW.vertical_pool_minor+NEW.horizontal_pool_minor
)
BEGIN SELECT RAISE(ABORT,'V4 pending plan must bind exact fulfilled vault, V2 commit, currency snapshot and source pools'); END;

CREATE TRIGGER trg_pending_referral_v4_line_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_lines
WHEN EXISTS (SELECT 1 FROM commission_pending_referral_v4_plan_commits c WHERE c.plan_id=NEW.plan_id)
 OR NOT EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_plans p
  JOIN commission_pending_vault v ON v.id=p.vault_id
  JOIN orders o ON o.id=p.order_id
  WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
   AND p.unit_domain='currency_minor'
   AND NEW.currency=p.currency
   AND NEW.currency_minor_unit_precision=p.currency_minor_unit_precision
   AND NEW.currency_definition_version_id=p.currency_definition_version_id
   AND o.status='fulfilled' AND v.id=p.vault_id
   AND (NEW.disposition<>'reward' OR (NEW.recipient_id<>o.merchant_id AND (o.customer_user_id IS NULL OR NEW.recipient_id<>o.customer_user_id)))
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].mechanism')=NEW.mechanism
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].subpath') IS NEW.subpath
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].recipientId') IS NEW.recipient_id
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].disposition')=NEW.disposition
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].dispositionReason')=NEW.disposition_reason
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].amountMinor')=NEW.amount_minor
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].depthFromRoot') IS NEW.depth_from_root
   AND (
    NEW.disposition<>'reward' OR EXISTS (
     SELECT 1 FROM json_each(p.evidence_json) e
     JOIN json_each(e.value,'$[6]') b
     WHERE json_extract(e.value,'$[0]')=CASE NEW.subpath
       WHEN 'vertical_merchant' THEN 'verticalMerchant'
       WHEN 'vertical_customer' THEN 'verticalCustomer'
       WHEN 'horizontal_merchant' THEN 'horizontalMerchant' END
      AND json_extract(e.value,'$[1]')='verified_present'
      AND b.value=NEW.recipient_id
      AND (NEW.mechanism<>'vertical' OR CAST(b.key AS INTEGER)=NEW.depth_from_root)
    )
   )
   AND (
    NEW.disposition<>'held'
    OR (NEW.mechanism='vertical' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
       AND json_extract(e.value,'$[1]')='unverified'
    ))
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='unverified'
    ))
   )
   AND (
    NEW.disposition_reason<>'verified_absent'
    OR (NEW.mechanism='vertical' AND
      (SELECT COUNT(*) FROM json_each(p.evidence_json) e
       WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
        AND json_extract(e.value,'$[1]')='verified_absent')=2)
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='verified_absent'
    ))
   )
   AND (
    NEW.disposition_reason<>'fractional_remainder'
    OR (NEW.mechanism='vertical' AND
      (SELECT COUNT(*) FROM json_each(p.evidence_json) e
       WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
        AND json_extract(e.value,'$[1]')='verified_present')=2)
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='verified_present'
    ))
   )
 )
BEGIN SELECT RAISE(ABORT,'V4 pending line must match an uncommitted exact plan line and its evidence disposition'); END;

CREATE TRIGGER trg_pending_referral_v4_commit_guard
BEFORE INSERT ON commission_pending_referral_v4_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_plans p
 JOIN commission_pending_vault v ON v.id=p.vault_id
 JOIN orders o ON o.id=p.order_id
 JOIN commission_pending_destination_plan_commits source
  ON source.id=p.source_destination_commit_id AND source.vault_id=p.vault_id AND source.order_id=p.order_id
 WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
  AND p.plan_sha256=NEW.plan_sha256 AND p.evidence_sha256=NEW.evidence_sha256
  AND p.line_count=NEW.line_count AND p.total_input_minor=NEW.total_input_minor
  AND p.vertical_pool_minor=NEW.vertical_pool_minor AND p.horizontal_pool_minor=NEW.horizontal_pool_minor
  AND o.status='fulfilled'
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id)=p.line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id)=p.total_accounted_minor
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='vertical')=p.vertical_pool_minor
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='horizontal')=p.horizontal_pool_minor
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND disposition='budget_surplus')=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND disposition='budget_surplus')=NEW.surplus_total_minor
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id)=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id)=NEW.surplus_total_minor
  AND NOT EXISTS (
   SELECT 1 FROM json_each(p.plan_json,'$.lines') x
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_referral_v4_lines l
    WHERE l.plan_id=p.id AND l.line_index=CAST(x.key AS INTEGER)
     AND l.mechanism=json_extract(x.value,'$.mechanism')
     AND l.subpath IS json_extract(x.value,'$.subpath')
     AND l.recipient_id IS json_extract(x.value,'$.recipientId')
     AND l.disposition=json_extract(x.value,'$.disposition')
     AND l.disposition_reason=json_extract(x.value,'$.dispositionReason')
     AND l.amount_minor=json_extract(x.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(x.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_referral_v4_lines l
   WHERE l.plan_id=p.id AND NOT EXISTS (
    SELECT 1 FROM json_each(p.plan_json,'$.lines') x
    WHERE CAST(x.key AS INTEGER)=l.line_index
     AND l.mechanism=json_extract(x.value,'$.mechanism')
     AND l.subpath IS json_extract(x.value,'$.subpath')
     AND l.recipient_id IS json_extract(x.value,'$.recipientId')
     AND l.disposition=json_extract(x.value,'$.disposition')
     AND l.disposition_reason=json_extract(x.value,'$.dispositionReason')
     AND l.amount_minor=json_extract(x.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(x.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_referral_v4_budget_surplus_entries b
   JOIN commission_pending_referral_v4_lines l ON l.id=b.line_id
   WHERE b.plan_id=p.id AND (
    b.vault_id<>p.vault_id OR b.order_id<>p.order_id
    OR l.disposition<>'budget_surplus' OR b.mechanism<>l.mechanism
    OR b.amount_minor<>l.amount_minor OR b.reason<>l.disposition_reason
    OR b.currency<>p.currency
    OR b.currency_minor_unit_precision<>p.currency_minor_unit_precision
    OR b.currency_definition_version_id<>p.currency_definition_version_id
   )
  )
)
BEGIN SELECT RAISE(ABORT,'V4 commit requires exact plan lines, independent pool totals and one-to-one pending surplus mirrors'); END;

CREATE TRIGGER trg_stockout_route_chain_session_update_guard
BEFORE UPDATE ON stockout_route_chain_sessions
WHEN NEW.id IS NOT OLD.id
  OR NEW.starting_route_id IS NOT OLD.starting_route_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.resolution_policy_version IS NOT OLD.resolution_policy_version
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (
      OLD.status = 'resolved' AND NEW.status = 'order_pending'
      AND NEW.order_id IS NOT NULL
      AND NEW.terminal_hop_id IS NOT NULL
      AND NEW.path_snapshot_json IS NOT NULL
      AND length(NEW.path_snapshot_sha256) = 64
      AND EXISTS (
        SELECT 1 FROM orders o
        JOIN stockout_route_order_intents i ON i.order_id = o.id
        JOIN stockout_route_chain_hops h ON h.id = NEW.terminal_hop_id
        WHERE o.id = NEW.order_id AND o.status = 'pending'
          AND i.journey_id = NEW.id AND i.terminal_hop_id = h.id
          AND i.path_snapshot_sha256 = NEW.path_snapshot_sha256
          AND h.journey_id = NEW.id
          AND h.hop_index = (SELECT MAX(last_hop.hop_index)
                             FROM stockout_route_chain_hops last_hop
                             WHERE last_hop.journey_id = NEW.id)
          AND i.route_id = h.route_id
      )
    )
    OR
    (
      OLD.status = 'order_pending' AND NEW.status = 'cancelled'
      AND NEW.order_id IS OLD.order_id
      AND NEW.terminal_hop_id IS OLD.terminal_hop_id
      AND NEW.path_snapshot_json IS OLD.path_snapshot_json
      AND NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256
      AND EXISTS (SELECT 1 FROM orders o WHERE o.id = OLD.order_id AND o.status = 'cancelled')
      AND NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id = OLD.order_id)
      AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = OLD.order_id AND e.event_type = 'cancelled')
    )
    OR
    (
      OLD.status = 'order_pending' AND NEW.status = 'fulfilled'
      AND NEW.order_id IS OLD.order_id
      AND NEW.terminal_hop_id IS OLD.terminal_hop_id
      AND NEW.path_snapshot_json IS OLD.path_snapshot_json
      AND NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256
      AND (
        EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id
          JOIN stockout_route_fulfilled_evidence e ON e.order_id=o.id
          WHERE o.id=OLD.order_id AND o.status='fulfilled' AND e.journey_id=OLD.id
          AND e.terminal_hop_id=OLD.terminal_hop_id AND e.path_snapshot_sha256=OLD.path_snapshot_sha256)
        OR EXISTS (SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.order_id=o.id
          JOIN stockout_route_vault_fulfilled_evidence e ON e.order_id=o.id
          WHERE o.id=OLD.order_id AND o.status='fulfilled' AND v.state='policy_review'
          AND e.journey_id=OLD.id AND e.terminal_hop_id=OLD.terminal_hop_id
          AND e.path_snapshot_sha256=OLD.path_snapshot_sha256)
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'invalid or incomplete stockout journey state transition');
END;

CREATE TRIGGER trg_commission_pending_tahawy_line_insert_guard
BEFORE INSERT ON commission_pending_tahawy_lines
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND v.commission_tahawy IS NOT NULL
  AND NEW.rate_rule_version=v.tahawy_rate_rule_version
  AND NEW.split_rule_version=v.tahawy_split_rule_version
  AND NEW.tree_weighting_rule_version=v.tahawy_tree_weighting_rule_version
  AND EXISTS (
   SELECT 1 FROM commission_pending_destination_plan_commits d
   WHERE d.vault_id=v.id AND d.order_id=v.order_id
    AND d.evidence_sha256=json_extract(v.payload_json,'$.tahawyPolicy.evidenceSha256')
  )
)
OR EXISTS (SELECT 1 FROM commission_pending_tahawy_plan_commits c WHERE c.vault_id=NEW.vault_id)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY line must belong to an uncommitted canonical commission vault snapshot');
END;

CREATE TRIGGER trg_commission_ledger_capture_tahawy_line
AFTER INSERT ON commission_pending_tahawy_lines
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
  disposition,reason,unit_domain,amount_tahawy,source_currency,
  source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor,
  direction,commission_policy_version,destination_policy_version,source_sha256,idempotency_key,created_at
 )
 SELECT
  'commission-tahawy-entry:'||NEW.id,'commission_pending_vault',
  NEW.vault_id||':tahawy:line:'||NEW.id,NEW.order_id,NEW.id,'entitlement',
  CASE
   WHEN NEW.disposition='held' THEN 'commission_pending'
   WHEN NEW.destination='project' THEN 'swenetr_project'
   WHEN NEW.destination='association' THEN 'merchant_association'
   WHEN NEW.destination='vertical_merchant' THEN 'vertical_merchant'
   WHEN NEW.destination='vertical_customer' THEN 'vertical_customer'
   WHEN NEW.destination='horizontal_merchant' THEN 'horizontal_merchant'
   ELSE 'budget_surplus'
  END,
  NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,'tahawy_units',
  NEW.amount_tahawy,v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.payload_sha256,NEW.idempotency_key,NEW.created_at
 FROM commission_pending_vault v WHERE v.id=NEW.vault_id;
END;

CREATE TRIGGER trg_commission_pending_tahawy_commit_guard
BEFORE INSERT ON commission_pending_tahawy_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND v.commission_tahawy IS NOT NULL
  AND NEW.rate_rule_version=v.tahawy_rate_rule_version
  AND NEW.split_rule_version=v.tahawy_split_rule_version
  AND NEW.tree_weighting_rule_version=v.tahawy_tree_weighting_rule_version
  AND NEW.total_input_tahawy=v.commission_tahawy
  AND NEW.total_accounted_tahawy=v.commission_tahawy
  AND NEW.project_total_tahawy=v.project_share_tahawy
  AND NEW.association_total_tahawy=v.association_share_tahawy
  AND NEW.vertical_total_tahawy=v.referral_tree_share_tahawy
  AND NEW.horizontal_total_tahawy=v.transaction_referral_share_tahawy
  AND NEW.plan_sha256=json_extract(v.payload_json,'$.tahawyPolicy.planSha256')
  AND NEW.evidence_sha256=json_extract(v.payload_json,'$.tahawyPolicy.evidenceSha256')
  AND NEW.evidence_sha256=(SELECT d.evidence_sha256 FROM commission_pending_destination_plan_commits d WHERE d.vault_id=v.id)
  AND NEW.line_count=json_array_length(v.payload_json,'$.tahawyPolicy.plan.lines')
  AND NEW.line_count=(SELECT COUNT(*) FROM commission_pending_tahawy_lines l WHERE l.vault_id=v.id)
  AND NEW.total_accounted_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.totalAccountedTahawy')
  AND NEW.project_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.projectTahawy')
  AND NEW.association_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.associationTahawy')
  AND NEW.vertical_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.referralTreeTahawy')
  AND NEW.horizontal_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.transactionReferralTahawy')
  AND NOT EXISTS (
   SELECT 1 FROM json_each(v.payload_json,'$.tahawyPolicy.plan.lines') p
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_tahawy_lines l
    WHERE l.vault_id=v.id AND l.line_index=CAST(p.key AS INTEGER)
     AND l.component=json_extract(p.value,'$.component')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_tahawy=json_extract(p.value,'$.amountTahawy')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_tahawy_lines l
   WHERE l.vault_id=v.id AND NOT EXISTS (
    SELECT 1 FROM commission_ledger_entries e
    WHERE e.source_table='commission_pending_vault'
      AND e.source_id=l.vault_id||':tahawy:line:'||l.id
      AND e.unit_domain='tahawy_units' AND e.amount_tahawy=l.amount_tahawy
   )
  )
)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY commission plan commit must reconcile with its immutable vault snapshot and canonical journal');
END;

CREATE TRIGGER trg_order_events_require_tahawy_commission_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND EXISTS (
  SELECT 1 FROM commission_pending_vault v
  WHERE v.order_id=NEW.order_id
   AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
 )
 AND NOT EXISTS (
  SELECT 1 FROM commission_pending_vault v
  JOIN commission_pending_tahawy_plan_commits c ON c.vault_id=v.id AND c.order_id=v.order_id
  WHERE v.order_id=NEW.order_id
 )
BEGIN
 SELECT RAISE(ABORT,'commission vault cannot be held before the complete TAHAWY entitlement plan is committed');
END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_plan_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plans
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 JOIN orders o ON o.id=v.order_id
 JOIN commission_pending_destination_plan_commits dc ON dc.vault_id=v.id AND dc.order_id=o.id
 JOIN commission_pending_tahawy_plan_commits tc ON tc.vault_id=v.id AND tc.order_id=o.id
 JOIN commission_pending_referral_v4_plans cp ON cp.vault_id=v.id AND cp.order_id=o.id
 JOIN commission_pending_referral_v4_plan_commits cc ON cc.plan_id=cp.id AND cc.vault_id=v.id
 JOIN currency_definition_versions d ON d.id=NEW.source_currency_definition_version_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id AND o.status='fulfilled'
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND NEW.source_destination_commit_id=dc.id
  AND NEW.source_currency=v.currency AND NEW.source_currency=o.currency
  AND NEW.source_currency_minor_unit_precision=v.currency_minor_unit_precision
  AND NEW.source_currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.source_currency_definition_version_id=v.currency_definition_version_id
  AND NEW.source_currency_definition_version_id=o.currency_definition_version_id
  AND d.currency_code=NEW.source_currency AND d.minor_unit_precision=NEW.source_currency_minor_unit_precision
  AND d.approval_status='approved'
  AND NEW.vertical_pool_tahawy=v.referral_tree_share_tahawy
  AND NEW.horizontal_pool_tahawy=v.transaction_referral_share_tahawy
  AND NEW.vertical_pool_tahawy=json_extract(v.payload_json,'$.snapshot.tahawyComponents.referralTree')
  AND NEW.horizontal_pool_tahawy=json_extract(v.payload_json,'$.snapshot.tahawyComponents.transactionReferral')
  AND NEW.source_fulfillment_evidence_sha256=dc.evidence_sha256
  AND NEW.evidence_json=cp.evidence_json AND NEW.evidence_sha256=cp.evidence_sha256
  AND NEW.evidence_sha256=cc.evidence_sha256
  AND NEW.tree_weighting_rule_version=tc.tree_weighting_rule_version
  AND NEW.vertical_pool_tahawy=tc.vertical_total_tahawy
  AND NEW.horizontal_pool_tahawy=tc.horizontal_total_tahawy
  AND NEW.tree_weighting_rule_version='registration-tree-v1-child-double-parent'
  AND json_extract(NEW.plan_json,'$.policyVersion')=NEW.policy_version
  AND json_extract(NEW.plan_json,'$.evidenceRuleVersion')=NEW.evidence_rule_version
  AND json_extract(NEW.plan_json,'$.treeWeightingRuleVersion')=NEW.tree_weighting_rule_version
  AND json_extract(NEW.plan_json,'$.orderId')=NEW.order_id
  AND json_extract(NEW.plan_json,'$.snapshotCanonicalMaterial')=NEW.evidence_json
  AND json_valid(NEW.plan_json)
  AND json_extract(NEW.plan_json,'$.totalInputTahawy')=NEW.total_input_tahawy
  AND json_extract(NEW.plan_json,'$.totalAccountedTahawy')=NEW.total_accounted_tahawy
  AND json_extract(NEW.plan_json,'$.verticalPoolTahawy') IS NULL
  AND json_extract(NEW.plan_json,'$.horizontalPoolTahawy') IS NULL
  AND json_array_length(NEW.plan_json,'$.lines')=NEW.line_count
  AND NEW.total_input_tahawy=NEW.total_accounted_tahawy
)
BEGIN
 SELECT RAISE(ABORT,'V4 TAHAWY plan must bind to its canonical pending vault and TAHAWY plan commits');
END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_commit_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_tahawy_plans p
 JOIN commission_pending_vault v ON v.id=p.vault_id
 JOIN commission_pending_referral_v4_plan_commits cc ON cc.vault_id=p.vault_id AND cc.order_id=p.order_id
 JOIN commission_pending_tahawy_plan_commits tc ON tc.vault_id=p.vault_id AND tc.order_id=p.order_id
 WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
  AND NEW.plan_sha256=p.plan_sha256 AND NEW.evidence_sha256=p.evidence_sha256
  AND NEW.line_count=p.line_count
  AND NEW.total_input_tahawy=p.total_input_tahawy
  AND NEW.vertical_pool_tahawy=p.vertical_pool_tahawy
  AND NEW.horizontal_pool_tahawy=p.horizontal_pool_tahawy
  AND NEW.total_input_tahawy=p.total_input_tahawy
  AND NEW.vertical_pool_tahawy=tc.vertical_total_tahawy
  AND NEW.horizontal_pool_tahawy=tc.horizontal_total_tahawy
  AND NEW.evidence_sha256=cc.evidence_sha256
  AND NEW.evidence_sha256=p.evidence_sha256
  AND NEW.line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id)
  AND NEW.line_count=json_array_length(p.plan_json,'$.lines')
  AND NEW.surplus_line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id AND l.disposition='budget_surplus')
  AND NEW.surplus_line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_budget_surplus_entries b WHERE b.plan_id=p.id)
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_tahawy_lines t
   WHERE t.vault_id=p.vault_id AND t.order_id=p.order_id AND t.component IN ('vertical','horizontal')
    AND NOT EXISTS (
     SELECT 1 FROM commission_pending_referral_v4_tahawy_lines l
     WHERE l.plan_id=p.id AND l.mechanism=t.component
      AND l.recipient_id IS t.recipient_id AND l.disposition=t.disposition
      AND l.disposition_reason=t.reason AND l.amount_tahawy=t.amount_tahawy
      AND l.depth_from_root IS t.depth_from_root
      AND ((t.disposition='reward' AND l.subpath=t.destination)
       OR (t.disposition='budget_surplus' AND l.subpath IS NULL AND t.destination='budget_surplus')
       OR (t.disposition='held' AND l.subpath IS NULL
        AND t.destination=CASE t.component WHEN 'vertical' THEN 'vertical_merchant' ELSE 'horizontal_merchant' END))
    )
  )
  AND NOT EXISTS (
   SELECT 1 FROM json_each(p.plan_json,'$.lines') j
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_referral_v4_tahawy_lines l
    WHERE l.plan_id=p.id AND l.line_index=CAST(j.key AS INTEGER)
     AND l.mechanism=json_extract(j.value,'$.mechanism')
     AND l.subpath IS json_extract(j.value,'$.subpath')
     AND l.recipient_id IS json_extract(j.value,'$.recipientId')
     AND l.disposition=json_extract(j.value,'$.disposition')
     AND l.disposition_reason=json_extract(j.value,'$.dispositionReason')
     AND l.amount_tahawy=json_extract(j.value,'$.amountTahawy')
     AND l.depth_from_root IS json_extract(j.value,'$.depthFromRoot')
   )
  )
 )
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY plan commit must reconcile exact pools, plan lines, canonical TAHAWY projections and currency V4 evidence'); END;

CREATE TRIGGER trg_commission_ledger_capture_destination
AFTER INSERT ON commission_pending_destination_lines
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM commission_pending_vault v
    WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
      AND v.payload_sha256 IS NOT NULL
  ) THEN RAISE(ABORT,'destination journal source vault or digest is missing') END;

  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,
    recipient_id,disposition,reason,unit_domain,currency,currency_minor_unit_precision,
    currency_definition_version_id,amount_minor,amount_tahawy,direction,
    commission_policy_version,destination_policy_version,source_sha256,idempotency_key,created_at
  )
  SELECT
    'commission-entry:'||NEW.id,'commission_pending_destination_lines',NEW.id,NEW.order_id,NEW.id,
    'entitlement',
    CASE NEW.destination
      WHEN 'project' THEN 'swenetr_project'
      WHEN 'association' THEN 'merchant_association'
      WHEN 'vertical_merchant' THEN 'vertical_merchant'
      WHEN 'vertical_customer' THEN 'vertical_customer'
      WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
      ELSE 'budget_surplus'
    END,
    CASE WHEN NEW.destination='budget_surplus' THEN 'budget_surplus' ELSE NEW.source_component END,
    NEW.recipient_id,NEW.disposition,NEW.reason,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.amount_minor,NULL,
    'memo',NULL,NEW.policy_version,v.payload_sha256,
    'commission-ledger:entitlement:'||NEW.id,NEW.created_at
  FROM commission_pending_vault v
  WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id;
END;

CREATE TRIGGER trg_commission_ledger_insert_requires_pending_source
BEFORE INSERT ON commission_ledger_entries
WHEN NOT (
  (
    NEW.source_table='commission_pending_vault'
    AND EXISTS (
      SELECT 1 FROM commission_pending_vault v
      WHERE NEW.order_id IS v.order_id
        AND (
          NEW.source_sha256 IS v.payload_sha256
          OR (
            NEW.source_sha256 IS v.effective_payer_snapshot_sha256
            AND NEW.id IN (
              'commission-hold-tahawy:'||v.id,
              'commission-buyer-payer-tahawy:'||v.id,
              'commission-seller-payer-tahawy:'||v.id
            )
          )
        )
        AND (
          (
            NEW.id='commission-hold:'||v.id AND NEW.source_id=v.id AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:hold:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold' AND NEW.account_code='commission_pending'
            AND NEW.component='commission_total' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.commission_total_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-buyer-payer:'||v.id AND NEW.source_id=v.id||':buyer' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:buyer-payer:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement' AND NEW.account_code='buyer_commission'
            AND NEW.component='buyer_payer' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.buyer_commission_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-seller-payer:'||v.id AND NEW.source_id=v.id||':seller' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:seller-payer:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement' AND NEW.account_code='seller_commission'
            AND NEW.component='seller_payer' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.seller_commission_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-hold-tahawy:'||v.id
            AND NEW.source_id=v.id||':commission-total-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:hold-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold'
            AND NEW.account_code='commission_pending'
            AND NEW.component='commission_total'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_commission_total_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-buyer-payer-tahawy:'||v.id
            AND NEW.source_id=v.id||':buyer-payer-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:buyer-payer-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement'
            AND NEW.account_code='buyer_commission'
            AND NEW.component='buyer_payer'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_buyer_commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-seller-payer-tahawy:'||v.id
            AND NEW.source_id=v.id||':seller-payer-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:seller-payer-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement'
            AND NEW.account_code='seller_commission'
            AND NEW.component='seller_payer'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_seller_commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-tahawy-hold:'||v.id AND NEW.source_id=v.id||':tahawy:hold' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:tahawy-hold:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold' AND NEW.account_code='commission_pending'
            AND NEW.component='tahawy' AND NEW.recipient_id IS NULL
            AND NEW.disposition='policy_review' AND NEW.reason IS NULL
            AND NEW.unit_domain='tahawy_units' AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL AND NEW.amount_tahawy IS v.commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR EXISTS (
            SELECT 1 FROM commission_pending_tahawy_lines l
            WHERE l.vault_id=v.id
              AND l.order_id IS v.order_id
              AND NEW.order_id IS l.order_id
              AND NEW.id='commission-tahawy-entry:'||l.id
              AND NEW.source_id=v.id||':tahawy:line:'||l.id
              AND NEW.idempotency_key IS l.idempotency_key AND NEW.created_at IS l.created_at
              AND NEW.line_id IS l.id
              AND NEW.entry_kind='entitlement'
              AND NEW.account_code=CASE
                WHEN l.disposition='held' THEN 'commission_pending'
                WHEN l.destination='project' THEN 'swenetr_project'
                WHEN l.destination='association' THEN 'merchant_association'
                WHEN l.destination='vertical_merchant' THEN 'vertical_merchant'
                WHEN l.destination='vertical_customer' THEN 'vertical_customer'
                WHEN l.destination='horizontal_merchant' THEN 'horizontal_merchant'
                ELSE 'budget_surplus' END
              AND NEW.component IS l.component AND NEW.recipient_id IS l.recipient_id
              AND NEW.disposition IS l.disposition AND NEW.reason IS l.reason
              AND NEW.unit_domain='tahawy_units' AND NEW.currency IS NULL
              AND NEW.currency_minor_unit_precision IS NULL AND NEW.currency_definition_version_id IS NULL
              AND NEW.amount_minor IS NULL AND NEW.amount_tahawy IS l.amount_tahawy
              AND NEW.source_currency IS v.currency
              AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
              AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
              AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
              AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
              AND NEW.destination_policy_version IS v.destination_policy_version
          )
        )
    )
  )
  OR (
    NEW.source_table='commission_pending_destination_lines'
    AND EXISTS (
      SELECT 1 FROM commission_pending_destination_lines l
      JOIN commission_pending_vault v ON v.id=l.vault_id
      WHERE NEW.id='commission-entry:'||l.id AND NEW.source_id IS l.id AND NEW.line_id IS l.id
        AND NEW.idempotency_key='commission-ledger:entitlement:'||l.id AND NEW.created_at IS l.created_at
        AND NEW.order_id IS l.order_id
        AND NEW.source_sha256 IS v.payload_sha256
        AND NEW.entry_kind='entitlement'
        AND NEW.account_code=CASE l.destination
          WHEN 'project' THEN 'swenetr_project'
          WHEN 'association' THEN 'merchant_association'
          WHEN 'vertical_merchant' THEN 'vertical_merchant'
          WHEN 'vertical_customer' THEN 'vertical_customer'
          WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
          ELSE 'budget_surplus' END
        AND NEW.component IS CASE WHEN l.destination='budget_surplus' THEN 'budget_surplus' ELSE l.source_component END
        AND NEW.recipient_id IS l.recipient_id
        AND NEW.disposition IS l.disposition AND NEW.reason IS l.reason
        AND NEW.unit_domain='currency_minor' AND NEW.currency IS l.currency
        AND NEW.currency_minor_unit_precision IS l.currency_minor_unit_precision
        AND NEW.currency_definition_version_id IS l.currency_definition_version_id
        AND NEW.amount_minor IS l.amount_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
        AND NEW.direction='memo' AND NEW.commission_policy_version IS NULL
        AND NEW.destination_policy_version IS l.policy_version
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'canonical commission journal rows must exactly project an immutable pending source; posting requires an approved settlement writer');
END;

CREATE TRIGGER trg_fulfilled_order_requires_commission_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NEW.commission_snapshot_required = 1
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations
    WHERE order_id = NEW.id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM commission_pending_vault v
    WHERE v.order_id = NEW.id
      AND v.gross_minor = NEW.commission_basis_minor
      AND v.currency = NEW.currency
      AND v.commission_total_minor = NEW.commission_total_minor
      AND v.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND v.commission_split_rule_version = NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a matching commission allocation or immutable pending vault');
END;

CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND NEW.commission_snapshot_required = 1
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations a
    WHERE a.order_id = NEW.id
      AND a.gross_minor = NEW.commission_basis_minor
      AND a.currency = NEW.currency
      AND a.commission_minor = NEW.commission_total_minor
      AND a.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND a.rule_version = NEW.commission_split_rule_version
  )
  AND NOT EXISTS (
    SELECT 1
    FROM commission_pending_vault v
    WHERE v.order_id = NEW.id
      AND v.gross_minor = NEW.commission_basis_minor
      AND v.currency = NEW.currency
      AND v.commission_total_minor = NEW.commission_total_minor
      AND v.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND v.commission_split_rule_version = NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled order requires a matching immutable commission allocation or pending-vault snapshot');
END;CREATE TRIGGER trg_commission_pending_vault_payload_identity_guard BEFORE INSERT ON commission_pending_vault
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

CREATE TRIGGER trg_commission_allocations_block_pending_vault
BEFORE INSERT ON commission_allocations
WHEN EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=NEW.order_id)
BEGIN SELECT RAISE(ABORT,'commission allocation cannot be posted while its order is held in the pending vault'); END;

CREATE TRIGGER trg_stockout_route_vault_fulfilled_evidence_insert_guard
BEFORE INSERT ON stockout_route_vault_fulfilled_evidence
WHEN NOT EXISTS (SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 JOIN stockout_route_order_intents i ON i.order_id=o.id
 JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
 JOIN stockout_route_chain_hops h ON h.id=i.terminal_hop_id
 JOIN products p ON p.id=o.product_id JOIN canonical_product_identities c ON c.id=i.canonical_product_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id AND v.state='policy_review'
 AND o.status='fulfilled' AND o.merchant_id=i.receiving_merchant_id AND o.product_id=i.receiving_product_id
 AND o.canonical_product_id=i.canonical_product_id AND i.id=NEW.route_intent_id AND i.route_id=NEW.route_id
 AND i.journey_id=NEW.journey_id AND i.terminal_hop_id=NEW.terminal_hop_id
 AND i.path_snapshot_sha256=NEW.path_snapshot_sha256 AND s.status='order_pending' AND s.order_id=o.id
 AND s.terminal_hop_id=h.id AND s.path_snapshot_sha256=NEW.path_snapshot_sha256
 AND h.journey_id=s.id AND h.route_id=i.route_id AND p.owner_id=i.receiving_merchant_id
 AND p.canonical_product_id=i.canonical_product_id AND c.verification_status='verified'
 AND NEW.canonical_product_id=i.canonical_product_id AND NEW.receiving_product_id=i.receiving_product_id
 AND NEW.receiving_merchant_id=i.receiving_merchant_id)
BEGIN SELECT RAISE(ABORT,'vault route evidence requires exact fulfilled order and journey'); END;

CREATE TRIGGER trg_commission_pending_destination_line_insert_guard
BEFORE INSERT ON commission_pending_destination_lines
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version=NEW.policy_version
  AND v.destination_plan_status='snapshot_approved_pending'
  AND v.destination_plan_sha256 IS NOT NULL
  AND o.commission_destination_policy_version=NEW.policy_version
  AND o.currency=NEW.currency AND o.status='fulfilled'
)
 OR (NEW.destination IN ('vertical_merchant','vertical_customer','horizontal_merchant')
     AND EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND NEW.recipient_id IN (o.merchant_id,o.customer_user_id)))
 OR (NEW.destination='association' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.associationCandidates') c
       WHERE v.id=NEW.vault_id AND json_extract(c.value,'$.merchant_id')=NEW.recipient_id))
 OR (NEW.destination='vertical_merchant' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.merchant.beneficiaryIdsRootToLeaf') a
       WHERE v.id=NEW.vault_id AND a.value=NEW.recipient_id AND CAST(a.key AS INTEGER)=NEW.depth_from_root))
 OR (NEW.destination='vertical_customer' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.verticalAncestryEvidence.customer.beneficiaryIdsRootToLeaf') a
       WHERE v.id=NEW.vault_id AND a.value=NEW.recipient_id AND CAST(a.key AS INTEGER)=NEW.depth_from_root))
 OR (NEW.destination='horizontal_merchant' AND NEW.disposition='reward'
     AND NOT EXISTS (SELECT 1 FROM commission_pending_vault v,json_each(v.payload_json,'$.fulfillmentEvidence.channelAvailability.horizontalReferralEligibilityDecisions') d
       WHERE v.id=NEW.vault_id AND json_extract(d.value,'$.merchantId')=NEW.recipient_id AND json_extract(d.value,'$.eligible')=1))
BEGIN SELECT RAISE(ABORT,'pending destination line must match the immutable vault and verified beneficiary evidence'); END;

CREATE TRIGGER trg_commission_pending_destination_plan_commit_guard
BEFORE INSERT ON commission_pending_destination_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version=NEW.policy_version
  AND v.destination_plan_sha256=NEW.plan_sha256
  AND v.destination_plan_status='snapshot_approved_pending'
  AND json_extract(v.payload_json,'$.destinationPolicy.evidenceSha256')=NEW.evidence_sha256
  AND json_array_length(v.payload_json,'$.destinationPolicy.plan.lines')=NEW.line_count
  AND json_extract(v.payload_json,'$.destinationPolicy.plan.totalAccountedMinor')=NEW.total_minor
  AND NEW.total_minor=v.commission_total_minor
  AND o.commission_destination_policy_version=NEW.policy_version
  AND o.status='fulfilled'
  AND (SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id)=NEW.line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id)=NEW.total_minor
  AND (SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id AND l.destination='budget_surplus')=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=v.id AND l.destination='budget_surplus')=NEW.surplus_total_minor
  AND (SELECT COUNT(*) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=v.id)=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=v.id)=NEW.surplus_total_minor
  AND NOT EXISTS (
   SELECT 1 FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_destination_lines l
    WHERE l.vault_id=v.id
     AND l.line_index=CAST(p.key AS INTEGER)
     AND l.source_component=json_extract(p.value,'$.sourceComponent')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_minor=json_extract(p.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_destination_lines l
   WHERE l.vault_id=v.id AND NOT EXISTS (
    SELECT 1 FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
    WHERE CAST(p.key AS INTEGER)=l.line_index
     AND l.source_component=json_extract(p.value,'$.sourceComponent')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_minor=json_extract(p.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_budget_surplus_entries b
   JOIN commission_pending_destination_lines l ON l.id=b.destination_line_id
   WHERE l.vault_id=v.id AND (l.destination<>'budget_surplus' OR l.disposition<>'budget_surplus'
     OR b.amount_minor<>l.amount_minor OR b.currency<>l.currency OR b.reason<>l.reason)
  )
)
BEGIN SELECT RAISE(ABORT,'pending destination commit requires every immutable plan line and Budget Surplus entry'); END;

CREATE TRIGGER trg_order_events_require_destination_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND EXISTS (SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.order_id=o.id
   WHERE o.id=NEW.order_id AND o.commission_destination_policy_version IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM commission_pending_destination_plan_commits c
      WHERE c.vault_id=v.id AND c.order_id=o.id AND c.plan_sha256=v.destination_plan_sha256))
BEGIN SELECT RAISE(ABORT,'commission vault hold requires a complete committed destination plan'); END;

CREATE TRIGGER trg_pending_destination_currency_precision_insert_guard
BEFORE INSERT ON commission_pending_destination_lines
WHEN NOT EXISTS (
 SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.id=NEW.vault_id
 WHERE o.id=NEW.order_id AND o.currency=NEW.currency
  AND o.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND o.currency_definition_version_id=NEW.currency_definition_version_id
  AND v.order_id=o.id AND v.currency=NEW.currency
  AND v.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND v.currency_definition_version_id=NEW.currency_definition_version_id
)
BEGIN SELECT RAISE(ABORT,'pending destination line must preserve the order and vault currency precision snapshot'); END;

CREATE TRIGGER trg_pending_destination_commit_currency_snapshot_guard
BEFORE INSERT ON commission_pending_destination_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.currency=o.currency
  AND v.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND v.currency_definition_version_id=o.currency_definition_version_id
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_destination_lines l
   WHERE l.vault_id=v.id AND (
    l.currency<>v.currency
    OR l.currency_minor_unit_precision<>v.currency_minor_unit_precision
    OR l.currency_definition_version_id<>v.currency_definition_version_id
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_budget_surplus_entries b
   JOIN commission_pending_destination_lines l ON l.id=b.destination_line_id
   WHERE b.vault_id=v.id AND (
    b.currency<>l.currency
    OR b.currency_minor_unit_precision<>l.currency_minor_unit_precision
    OR b.currency_definition_version_id<>l.currency_definition_version_id
   )
  )
)
BEGIN SELECT RAISE(ABORT,'pending destination commit requires one consistent order and vault currency precision snapshot'); END;

CREATE TRIGGER trg_pending_referral_v4_plan_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_plans
WHEN NOT EXISTS (
 SELECT 1
 FROM commission_pending_vault v
 JOIN orders o ON o.id=v.order_id
 JOIN commission_pending_destination_plan_commits c
   ON c.vault_id=v.id AND c.order_id=o.id
 JOIN currency_definition_versions d ON d.id=NEW.currency_definition_version_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND o.status='fulfilled'
  AND v.destination_plan_status='snapshot_approved_pending'
  AND v.destination_policy_version=c.policy_version
  AND c.id=NEW.source_destination_commit_id
  AND v.currency=o.currency AND NEW.currency=o.currency
  AND v.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND v.currency_definition_version_id=o.currency_definition_version_id
  AND NEW.currency_definition_version_id=o.currency_definition_version_id
  AND d.currency_code=NEW.currency AND d.minor_unit_precision=NEW.currency_minor_unit_precision
  AND d.approval_status='approved'
  AND json_extract(v.payload_json,'$.destinationPolicy.planSha256')=c.plan_sha256
  AND json_extract(v.payload_json,'$.destinationPolicy.evidenceSha256')=c.evidence_sha256
  AND NEW.source_fulfillment_evidence_sha256=c.evidence_sha256
  AND json_extract(NEW.plan_json,'$.policyVersion')=NEW.policy_version
  AND json_extract(NEW.plan_json,'$.evidenceRuleVersion')=NEW.evidence_rule_version
  AND json_extract(NEW.plan_json,'$.treeWeightingRuleVersion')=NEW.tree_weighting_rule_version
  AND json_extract(NEW.plan_json,'$.orderId')=NEW.order_id
  AND json_extract(NEW.plan_json,'$.totalInputMinor')=NEW.total_input_minor
  AND json_extract(NEW.plan_json,'$.totalAccountedMinor')=NEW.total_accounted_minor
  AND json_array_length(NEW.plan_json,'$.lines')=NEW.line_count
  AND json_extract(NEW.plan_json,'$.snapshotCanonicalMaterial')=NEW.evidence_json
  AND json_extract(NEW.plan_json,'$.verticalPoolMinor') IS NULL
  AND json_extract(NEW.plan_json,'$.horizontalPoolMinor') IS NULL
  AND (
   SELECT COALESCE(SUM(CASE WHEN json_extract(p.value,'$.sourceComponent')='vertical'
    THEN json_extract(p.value,'$.amountMinor') ELSE 0 END),0)
   FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
  )=NEW.vertical_pool_minor
  AND (
   SELECT COALESCE(SUM(CASE WHEN json_extract(p.value,'$.sourceComponent')='horizontal'
    THEN json_extract(p.value,'$.amountMinor') ELSE 0 END),0)
   FROM json_each(v.payload_json,'$.destinationPolicy.plan.lines') p
  )=NEW.horizontal_pool_minor
  AND NEW.total_input_minor=NEW.vertical_pool_minor+NEW.horizontal_pool_minor
)
BEGIN SELECT RAISE(ABORT,'V4 pending plan must bind exact fulfilled vault, V2 commit, currency snapshot and source pools'); END;

CREATE TRIGGER trg_pending_referral_v4_line_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_lines
WHEN EXISTS (SELECT 1 FROM commission_pending_referral_v4_plan_commits c WHERE c.plan_id=NEW.plan_id)
 OR NOT EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_plans p
  JOIN commission_pending_vault v ON v.id=p.vault_id
  JOIN orders o ON o.id=p.order_id
  WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
   AND p.unit_domain='currency_minor'
   AND NEW.currency=p.currency
   AND NEW.currency_minor_unit_precision=p.currency_minor_unit_precision
   AND NEW.currency_definition_version_id=p.currency_definition_version_id
   AND o.status='fulfilled' AND v.id=p.vault_id
   AND (NEW.disposition<>'reward' OR (NEW.recipient_id<>o.merchant_id AND (o.customer_user_id IS NULL OR NEW.recipient_id<>o.customer_user_id)))
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].mechanism')=NEW.mechanism
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].subpath') IS NEW.subpath
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].recipientId') IS NEW.recipient_id
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].disposition')=NEW.disposition
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].dispositionReason')=NEW.disposition_reason
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].amountMinor')=NEW.amount_minor
   AND json_extract(p.plan_json,'$.lines[' || NEW.line_index || '].depthFromRoot') IS NEW.depth_from_root
   AND (
    NEW.disposition<>'reward' OR EXISTS (
     SELECT 1 FROM json_each(p.evidence_json) e
     JOIN json_each(e.value,'$[6]') b
     WHERE json_extract(e.value,'$[0]')=CASE NEW.subpath
       WHEN 'vertical_merchant' THEN 'verticalMerchant'
       WHEN 'vertical_customer' THEN 'verticalCustomer'
       WHEN 'horizontal_merchant' THEN 'horizontalMerchant' END
      AND json_extract(e.value,'$[1]')='verified_present'
      AND b.value=NEW.recipient_id
      AND (NEW.mechanism<>'vertical' OR CAST(b.key AS INTEGER)=NEW.depth_from_root)
    )
   )
   AND (
    NEW.disposition<>'held'
    OR (NEW.mechanism='vertical' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
       AND json_extract(e.value,'$[1]')='unverified'
    ))
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='unverified'
    ))
   )
   AND (
    NEW.disposition_reason<>'verified_absent'
    OR (NEW.mechanism='vertical' AND
      (SELECT COUNT(*) FROM json_each(p.evidence_json) e
       WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
        AND json_extract(e.value,'$[1]')='verified_absent')=2)
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='verified_absent'
    ))
   )
   AND (
    NEW.disposition_reason<>'fractional_remainder'
    OR (NEW.mechanism='vertical' AND
      (SELECT COUNT(*) FROM json_each(p.evidence_json) e
       WHERE json_extract(e.value,'$[0]') IN ('verticalMerchant','verticalCustomer')
        AND json_extract(e.value,'$[1]')='verified_present')=2)
    OR (NEW.mechanism='horizontal' AND EXISTS (
      SELECT 1 FROM json_each(p.evidence_json) e
      WHERE json_extract(e.value,'$[0]')='horizontalMerchant'
       AND json_extract(e.value,'$[1]')='verified_present'
    ))
   )
 )
BEGIN SELECT RAISE(ABORT,'V4 pending line must match an uncommitted exact plan line and its evidence disposition'); END;

CREATE TRIGGER trg_pending_referral_v4_commit_guard
BEFORE INSERT ON commission_pending_referral_v4_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_plans p
 JOIN commission_pending_vault v ON v.id=p.vault_id
 JOIN orders o ON o.id=p.order_id
 JOIN commission_pending_destination_plan_commits source
  ON source.id=p.source_destination_commit_id AND source.vault_id=p.vault_id AND source.order_id=p.order_id
 WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
  AND p.plan_sha256=NEW.plan_sha256 AND p.evidence_sha256=NEW.evidence_sha256
  AND p.line_count=NEW.line_count AND p.total_input_minor=NEW.total_input_minor
  AND p.vertical_pool_minor=NEW.vertical_pool_minor AND p.horizontal_pool_minor=NEW.horizontal_pool_minor
  AND o.status='fulfilled'
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id)=p.line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id)=p.total_accounted_minor
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='vertical')=p.vertical_pool_minor
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='horizontal')=p.horizontal_pool_minor
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND disposition='budget_surplus')=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND disposition='budget_surplus')=NEW.surplus_total_minor
  AND (SELECT COUNT(*) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id)=NEW.surplus_line_count
  AND (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id)=NEW.surplus_total_minor
  AND NOT EXISTS (
   SELECT 1 FROM json_each(p.plan_json,'$.lines') x
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_referral_v4_lines l
    WHERE l.plan_id=p.id AND l.line_index=CAST(x.key AS INTEGER)
     AND l.mechanism=json_extract(x.value,'$.mechanism')
     AND l.subpath IS json_extract(x.value,'$.subpath')
     AND l.recipient_id IS json_extract(x.value,'$.recipientId')
     AND l.disposition=json_extract(x.value,'$.disposition')
     AND l.disposition_reason=json_extract(x.value,'$.dispositionReason')
     AND l.amount_minor=json_extract(x.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(x.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_referral_v4_lines l
   WHERE l.plan_id=p.id AND NOT EXISTS (
    SELECT 1 FROM json_each(p.plan_json,'$.lines') x
    WHERE CAST(x.key AS INTEGER)=l.line_index
     AND l.mechanism=json_extract(x.value,'$.mechanism')
     AND l.subpath IS json_extract(x.value,'$.subpath')
     AND l.recipient_id IS json_extract(x.value,'$.recipientId')
     AND l.disposition=json_extract(x.value,'$.disposition')
     AND l.disposition_reason=json_extract(x.value,'$.dispositionReason')
     AND l.amount_minor=json_extract(x.value,'$.amountMinor')
     AND l.depth_from_root IS json_extract(x.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_referral_v4_budget_surplus_entries b
   JOIN commission_pending_referral_v4_lines l ON l.id=b.line_id
   WHERE b.plan_id=p.id AND (
    b.vault_id<>p.vault_id OR b.order_id<>p.order_id
    OR l.disposition<>'budget_surplus' OR b.mechanism<>l.mechanism
    OR b.amount_minor<>l.amount_minor OR b.reason<>l.disposition_reason
    OR b.currency<>p.currency
    OR b.currency_minor_unit_precision<>p.currency_minor_unit_precision
    OR b.currency_definition_version_id<>p.currency_definition_version_id
   )
  )
)
BEGIN SELECT RAISE(ABORT,'V4 commit requires exact plan lines, independent pool totals and one-to-one pending surplus mirrors'); END;

CREATE TRIGGER trg_stockout_route_chain_session_update_guard
BEFORE UPDATE ON stockout_route_chain_sessions
WHEN NEW.id IS NOT OLD.id
  OR NEW.starting_route_id IS NOT OLD.starting_route_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.resolution_policy_version IS NOT OLD.resolution_policy_version
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (
      OLD.status = 'resolved' AND NEW.status = 'order_pending'
      AND NEW.order_id IS NOT NULL
      AND NEW.terminal_hop_id IS NOT NULL
      AND NEW.path_snapshot_json IS NOT NULL
      AND length(NEW.path_snapshot_sha256) = 64
      AND EXISTS (
        SELECT 1 FROM orders o
        JOIN stockout_route_order_intents i ON i.order_id = o.id
        JOIN stockout_route_chain_hops h ON h.id = NEW.terminal_hop_id
        WHERE o.id = NEW.order_id AND o.status = 'pending'
          AND i.journey_id = NEW.id AND i.terminal_hop_id = h.id
          AND i.path_snapshot_sha256 = NEW.path_snapshot_sha256
          AND h.journey_id = NEW.id
          AND h.hop_index = (SELECT MAX(last_hop.hop_index)
                             FROM stockout_route_chain_hops last_hop
                             WHERE last_hop.journey_id = NEW.id)
          AND i.route_id = h.route_id
      )
    )
    OR
    (
      OLD.status = 'order_pending' AND NEW.status = 'cancelled'
      AND NEW.order_id IS OLD.order_id
      AND NEW.terminal_hop_id IS OLD.terminal_hop_id
      AND NEW.path_snapshot_json IS OLD.path_snapshot_json
      AND NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256
      AND EXISTS (SELECT 1 FROM orders o WHERE o.id = OLD.order_id AND o.status = 'cancelled')
      AND NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id = OLD.order_id)
      AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = OLD.order_id AND e.event_type = 'cancelled')
    )
    OR
    (
      OLD.status = 'order_pending' AND NEW.status = 'fulfilled'
      AND NEW.order_id IS OLD.order_id
      AND NEW.terminal_hop_id IS OLD.terminal_hop_id
      AND NEW.path_snapshot_json IS OLD.path_snapshot_json
      AND NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256
      AND (
        EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id
          JOIN stockout_route_fulfilled_evidence e ON e.order_id=o.id
          WHERE o.id=OLD.order_id AND o.status='fulfilled' AND e.journey_id=OLD.id
          AND e.terminal_hop_id=OLD.terminal_hop_id AND e.path_snapshot_sha256=OLD.path_snapshot_sha256)
        OR EXISTS (SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.order_id=o.id
          JOIN stockout_route_vault_fulfilled_evidence e ON e.order_id=o.id
          WHERE o.id=OLD.order_id AND o.status='fulfilled' AND v.state='policy_review'
          AND e.journey_id=OLD.id AND e.terminal_hop_id=OLD.terminal_hop_id
          AND e.path_snapshot_sha256=OLD.path_snapshot_sha256)
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'invalid or incomplete stockout journey state transition');
END;

CREATE TRIGGER trg_commission_pending_tahawy_line_insert_guard
BEFORE INSERT ON commission_pending_tahawy_lines
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND v.commission_tahawy IS NOT NULL
  AND NEW.rate_rule_version=v.tahawy_rate_rule_version
  AND NEW.split_rule_version=v.tahawy_split_rule_version
  AND NEW.tree_weighting_rule_version=v.tahawy_tree_weighting_rule_version
  AND EXISTS (
   SELECT 1 FROM commission_pending_destination_plan_commits d
   WHERE d.vault_id=v.id AND d.order_id=v.order_id
    AND d.evidence_sha256=json_extract(v.payload_json,'$.tahawyPolicy.evidenceSha256')
  )
)
OR EXISTS (SELECT 1 FROM commission_pending_tahawy_plan_commits c WHERE c.vault_id=NEW.vault_id)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY line must belong to an uncommitted canonical commission vault snapshot');
END;

CREATE TRIGGER trg_commission_ledger_capture_tahawy_line
AFTER INSERT ON commission_pending_tahawy_lines
BEGIN
 INSERT INTO commission_ledger_entries (
  id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
  disposition,reason,unit_domain,amount_tahawy,source_currency,
  source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor,
  direction,commission_policy_version,destination_policy_version,source_sha256,idempotency_key,created_at
 )
 SELECT
  'commission-tahawy-entry:'||NEW.id,'commission_pending_vault',
  NEW.vault_id||':tahawy:line:'||NEW.id,NEW.order_id,NEW.id,'entitlement',
  CASE
   WHEN NEW.disposition='held' THEN 'commission_pending'
   WHEN NEW.destination='project' THEN 'swenetr_project'
   WHEN NEW.destination='association' THEN 'merchant_association'
   WHEN NEW.destination='vertical_merchant' THEN 'vertical_merchant'
   WHEN NEW.destination='vertical_customer' THEN 'vertical_customer'
   WHEN NEW.destination='horizontal_merchant' THEN 'horizontal_merchant'
   ELSE 'budget_surplus'
  END,
  NEW.component,NEW.recipient_id,NEW.disposition,NEW.reason,'tahawy_units',
  NEW.amount_tahawy,v.currency,v.currency_minor_unit_precision,v.currency_definition_version_id,
  CAST(v.gross_minor AS TEXT),'memo',v.commission_policy_version,v.destination_policy_version,
  v.payload_sha256,NEW.idempotency_key,NEW.created_at
 FROM commission_pending_vault v WHERE v.id=NEW.vault_id;
END;

CREATE TRIGGER trg_commission_pending_tahawy_commit_guard
BEFORE INSERT ON commission_pending_tahawy_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND v.commission_tahawy IS NOT NULL
  AND NEW.rate_rule_version=v.tahawy_rate_rule_version
  AND NEW.split_rule_version=v.tahawy_split_rule_version
  AND NEW.tree_weighting_rule_version=v.tahawy_tree_weighting_rule_version
  AND NEW.total_input_tahawy=v.commission_tahawy
  AND NEW.total_accounted_tahawy=v.commission_tahawy
  AND NEW.project_total_tahawy=v.project_share_tahawy
  AND NEW.association_total_tahawy=v.association_share_tahawy
  AND NEW.vertical_total_tahawy=v.referral_tree_share_tahawy
  AND NEW.horizontal_total_tahawy=v.transaction_referral_share_tahawy
  AND NEW.plan_sha256=json_extract(v.payload_json,'$.tahawyPolicy.planSha256')
  AND NEW.evidence_sha256=json_extract(v.payload_json,'$.tahawyPolicy.evidenceSha256')
  AND NEW.evidence_sha256=(SELECT d.evidence_sha256 FROM commission_pending_destination_plan_commits d WHERE d.vault_id=v.id)
  AND NEW.line_count=json_array_length(v.payload_json,'$.tahawyPolicy.plan.lines')
  AND NEW.line_count=(SELECT COUNT(*) FROM commission_pending_tahawy_lines l WHERE l.vault_id=v.id)
  AND NEW.total_accounted_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.totalAccountedTahawy')
  AND NEW.project_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.projectTahawy')
  AND NEW.association_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.associationTahawy')
  AND NEW.vertical_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.referralTreeTahawy')
  AND NEW.horizontal_total_tahawy=json_extract(v.payload_json,'$.tahawyPolicy.plan.transactionReferralTahawy')
  AND NOT EXISTS (
   SELECT 1 FROM json_each(v.payload_json,'$.tahawyPolicy.plan.lines') p
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_tahawy_lines l
    WHERE l.vault_id=v.id AND l.line_index=CAST(p.key AS INTEGER)
     AND l.component=json_extract(p.value,'$.component')
     AND l.destination=json_extract(p.value,'$.destination')
     AND l.recipient_id IS json_extract(p.value,'$.recipientId')
     AND l.disposition=json_extract(p.value,'$.disposition')
     AND l.reason=json_extract(p.value,'$.reason')
     AND l.amount_tahawy=json_extract(p.value,'$.amountTahawy')
     AND l.depth_from_root IS json_extract(p.value,'$.depthFromRoot')
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_tahawy_lines l
   WHERE l.vault_id=v.id AND NOT EXISTS (
    SELECT 1 FROM commission_ledger_entries e
    WHERE e.source_table='commission_pending_vault'
      AND e.source_id=l.vault_id||':tahawy:line:'||l.id
      AND e.unit_domain='tahawy_units' AND e.amount_tahawy=l.amount_tahawy
   )
  )
)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY commission plan commit must reconcile with its immutable vault snapshot and canonical journal');
END;

CREATE TRIGGER trg_order_events_require_tahawy_commission_commit
BEFORE INSERT ON order_events
WHEN NEW.event_type='commission_vault_held'
 AND EXISTS (
  SELECT 1 FROM commission_pending_vault v
  WHERE v.order_id=NEW.order_id
   AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
 )
 AND NOT EXISTS (
  SELECT 1 FROM commission_pending_vault v
  JOIN commission_pending_tahawy_plan_commits c ON c.vault_id=v.id AND c.order_id=v.order_id
  WHERE v.order_id=NEW.order_id
 )
BEGIN
 SELECT RAISE(ABORT,'commission vault cannot be held before the complete TAHAWY entitlement plan is committed');
END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_plan_insert_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plans
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v
 JOIN orders o ON o.id=v.order_id
 JOIN commission_pending_destination_plan_commits dc ON dc.vault_id=v.id AND dc.order_id=o.id
 JOIN commission_pending_tahawy_plan_commits tc ON tc.vault_id=v.id AND tc.order_id=o.id
 JOIN commission_pending_referral_v4_plans cp ON cp.vault_id=v.id AND cp.order_id=o.id
 JOIN commission_pending_referral_v4_plan_commits cc ON cc.plan_id=cp.id AND cc.vault_id=v.id
 JOIN currency_definition_versions d ON d.id=NEW.source_currency_definition_version_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id AND o.status='fulfilled'
  AND v.destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20'
  AND NEW.source_destination_commit_id=dc.id
  AND NEW.source_currency=v.currency AND NEW.source_currency=o.currency
  AND NEW.source_currency_minor_unit_precision=v.currency_minor_unit_precision
  AND NEW.source_currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.source_currency_definition_version_id=v.currency_definition_version_id
  AND NEW.source_currency_definition_version_id=o.currency_definition_version_id
  AND d.currency_code=NEW.source_currency AND d.minor_unit_precision=NEW.source_currency_minor_unit_precision
  AND d.approval_status='approved'
  AND NEW.vertical_pool_tahawy=v.referral_tree_share_tahawy
  AND NEW.horizontal_pool_tahawy=v.transaction_referral_share_tahawy
  AND NEW.vertical_pool_tahawy=json_extract(v.payload_json,'$.snapshot.tahawyComponents.referralTree')
  AND NEW.horizontal_pool_tahawy=json_extract(v.payload_json,'$.snapshot.tahawyComponents.transactionReferral')
  AND NEW.source_fulfillment_evidence_sha256=dc.evidence_sha256
  AND NEW.evidence_json=cp.evidence_json AND NEW.evidence_sha256=cp.evidence_sha256
  AND NEW.evidence_sha256=cc.evidence_sha256
  AND NEW.tree_weighting_rule_version=tc.tree_weighting_rule_version
  AND NEW.vertical_pool_tahawy=tc.vertical_total_tahawy
  AND NEW.horizontal_pool_tahawy=tc.horizontal_total_tahawy
  AND NEW.tree_weighting_rule_version='registration-tree-v1-child-double-parent'
  AND json_extract(NEW.plan_json,'$.policyVersion')=NEW.policy_version
  AND json_extract(NEW.plan_json,'$.evidenceRuleVersion')=NEW.evidence_rule_version
  AND json_extract(NEW.plan_json,'$.treeWeightingRuleVersion')=NEW.tree_weighting_rule_version
  AND json_extract(NEW.plan_json,'$.orderId')=NEW.order_id
  AND json_extract(NEW.plan_json,'$.snapshotCanonicalMaterial')=NEW.evidence_json
  AND json_valid(NEW.plan_json)
  AND json_extract(NEW.plan_json,'$.totalInputTahawy')=NEW.total_input_tahawy
  AND json_extract(NEW.plan_json,'$.totalAccountedTahawy')=NEW.total_accounted_tahawy
  AND json_extract(NEW.plan_json,'$.verticalPoolTahawy') IS NULL
  AND json_extract(NEW.plan_json,'$.horizontalPoolTahawy') IS NULL
  AND json_array_length(NEW.plan_json,'$.lines')=NEW.line_count
  AND NEW.total_input_tahawy=NEW.total_accounted_tahawy
)
BEGIN
 SELECT RAISE(ABORT,'V4 TAHAWY plan must bind to its canonical pending vault and TAHAWY plan commits');
END;

CREATE TRIGGER trg_pending_referral_v4_tahawy_commit_guard
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_referral_v4_tahawy_plans p
 JOIN commission_pending_vault v ON v.id=p.vault_id
 JOIN commission_pending_referral_v4_plan_commits cc ON cc.vault_id=p.vault_id AND cc.order_id=p.order_id
 JOIN commission_pending_tahawy_plan_commits tc ON tc.vault_id=p.vault_id AND tc.order_id=p.order_id
 WHERE p.id=NEW.plan_id AND p.vault_id=NEW.vault_id AND p.order_id=NEW.order_id
  AND NEW.plan_sha256=p.plan_sha256 AND NEW.evidence_sha256=p.evidence_sha256
  AND NEW.line_count=p.line_count
  AND NEW.total_input_tahawy=p.total_input_tahawy
  AND NEW.vertical_pool_tahawy=p.vertical_pool_tahawy
  AND NEW.horizontal_pool_tahawy=p.horizontal_pool_tahawy
  AND NEW.total_input_tahawy=p.total_input_tahawy
  AND NEW.vertical_pool_tahawy=tc.vertical_total_tahawy
  AND NEW.horizontal_pool_tahawy=tc.horizontal_total_tahawy
  AND NEW.evidence_sha256=cc.evidence_sha256
  AND NEW.evidence_sha256=p.evidence_sha256
  AND NEW.line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id)
  AND NEW.line_count=json_array_length(p.plan_json,'$.lines')
  AND NEW.surplus_line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id AND l.disposition='budget_surplus')
  AND NEW.surplus_line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_budget_surplus_entries b WHERE b.plan_id=p.id)
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_tahawy_lines t
   WHERE t.vault_id=p.vault_id AND t.order_id=p.order_id AND t.component IN ('vertical','horizontal')
    AND NOT EXISTS (
     SELECT 1 FROM commission_pending_referral_v4_tahawy_lines l
     WHERE l.plan_id=p.id AND l.mechanism=t.component
      AND l.recipient_id IS t.recipient_id AND l.disposition=t.disposition
      AND l.disposition_reason=t.reason AND l.amount_tahawy=t.amount_tahawy
      AND l.depth_from_root IS t.depth_from_root
      AND ((t.disposition='reward' AND l.subpath=t.destination)
       OR (t.disposition='budget_surplus' AND l.subpath IS NULL AND t.destination='budget_surplus')
       OR (t.disposition='held' AND l.subpath IS NULL
        AND t.destination=CASE t.component WHEN 'vertical' THEN 'vertical_merchant' ELSE 'horizontal_merchant' END))
    )
  )
  AND NOT EXISTS (
   SELECT 1 FROM json_each(p.plan_json,'$.lines') j
   WHERE NOT EXISTS (
    SELECT 1 FROM commission_pending_referral_v4_tahawy_lines l
    WHERE l.plan_id=p.id AND l.line_index=CAST(j.key AS INTEGER)
     AND l.mechanism=json_extract(j.value,'$.mechanism')
     AND l.subpath IS json_extract(j.value,'$.subpath')
     AND l.recipient_id IS json_extract(j.value,'$.recipientId')
     AND l.disposition=json_extract(j.value,'$.disposition')
     AND l.disposition_reason=json_extract(j.value,'$.dispositionReason')
     AND l.amount_tahawy=json_extract(j.value,'$.amountTahawy')
     AND l.depth_from_root IS json_extract(j.value,'$.depthFromRoot')
   )
  )
 )
BEGIN SELECT RAISE(ABORT,'V4 TAHAWY plan commit must reconcile exact pools, plan lines, canonical TAHAWY projections and currency V4 evidence'); END;

CREATE TRIGGER trg_commission_ledger_capture_destination
AFTER INSERT ON commission_pending_destination_lines
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM commission_pending_vault v
    WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
      AND v.payload_sha256 IS NOT NULL
  ) THEN RAISE(ABORT,'destination journal source vault or digest is missing') END;

  INSERT INTO commission_ledger_entries (
    id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,
    recipient_id,disposition,reason,unit_domain,currency,currency_minor_unit_precision,
    currency_definition_version_id,amount_minor,amount_tahawy,direction,
    commission_policy_version,destination_policy_version,source_sha256,idempotency_key,created_at
  )
  SELECT
    'commission-entry:'||NEW.id,'commission_pending_destination_lines',NEW.id,NEW.order_id,NEW.id,
    'entitlement',
    CASE NEW.destination
      WHEN 'project' THEN 'swenetr_project'
      WHEN 'association' THEN 'merchant_association'
      WHEN 'vertical_merchant' THEN 'vertical_merchant'
      WHEN 'vertical_customer' THEN 'vertical_customer'
      WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
      ELSE 'budget_surplus'
    END,
    CASE WHEN NEW.destination='budget_surplus' THEN 'budget_surplus' ELSE NEW.source_component END,
    NEW.recipient_id,NEW.disposition,NEW.reason,'currency_minor',NEW.currency,
    NEW.currency_minor_unit_precision,NEW.currency_definition_version_id,NEW.amount_minor,NULL,
    'memo',NULL,NEW.policy_version,v.payload_sha256,
    'commission-ledger:entitlement:'||NEW.id,NEW.created_at
  FROM commission_pending_vault v
  WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id;
END;

CREATE TRIGGER trg_commission_ledger_insert_requires_pending_source
BEFORE INSERT ON commission_ledger_entries
WHEN NOT (
  (
    NEW.source_table='commission_pending_vault'
    AND EXISTS (
      SELECT 1 FROM commission_pending_vault v
      WHERE NEW.order_id IS v.order_id
        AND (
          NEW.source_sha256 IS v.payload_sha256
          OR (
            NEW.source_sha256 IS v.effective_payer_snapshot_sha256
            AND NEW.id IN (
              'commission-hold-tahawy:'||v.id,
              'commission-buyer-payer-tahawy:'||v.id,
              'commission-seller-payer-tahawy:'||v.id
            )
          )
        )
        AND (
          (
            NEW.id='commission-hold:'||v.id AND NEW.source_id=v.id AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:hold:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold' AND NEW.account_code='commission_pending'
            AND NEW.component='commission_total' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.commission_total_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-buyer-payer:'||v.id AND NEW.source_id=v.id||':buyer' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:buyer-payer:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement' AND NEW.account_code='buyer_commission'
            AND NEW.component='buyer_payer' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.buyer_commission_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-seller-payer:'||v.id AND NEW.source_id=v.id||':seller' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:seller-payer:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement' AND NEW.account_code='seller_commission'
            AND NEW.component='seller_payer' AND NEW.recipient_id IS NULL
            AND NEW.disposition=v.state AND NEW.reason IS NULL
            AND NEW.unit_domain='currency_minor' AND NEW.currency IS v.currency
            AND NEW.currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.amount_minor IS v.seller_commission_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR (
            NEW.id='commission-hold-tahawy:'||v.id
            AND NEW.source_id=v.id||':commission-total-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:hold-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold'
            AND NEW.account_code='commission_pending'
            AND NEW.component='commission_total'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_commission_total_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-buyer-payer-tahawy:'||v.id
            AND NEW.source_id=v.id||':buyer-payer-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:buyer-payer-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement'
            AND NEW.account_code='buyer_commission'
            AND NEW.component='buyer_payer'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_buyer_commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-seller-payer-tahawy:'||v.id
            AND NEW.source_id=v.id||':seller-payer-tahawy'
            AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:seller-payer-tahawy:'||v.id
            AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='entitlement'
            AND NEW.account_code='seller_commission'
            AND NEW.component='seller_payer'
            AND NEW.recipient_id IS NULL
            AND NEW.disposition IS v.state
            AND NEW.reason='exact_equal_125bp_tahawy_payer_snapshot'
            AND NEW.unit_domain='tahawy_units'
            AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL
            AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL
            AND NEW.amount_tahawy IS v.effective_payer_seller_commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo'
            AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
            AND NEW.source_sha256 IS v.effective_payer_snapshot_sha256
          )
          OR (
            NEW.id='commission-tahawy-hold:'||v.id AND NEW.source_id=v.id||':tahawy:hold' AND NEW.line_id IS NULL
            AND NEW.idempotency_key='commission-ledger:tahawy-hold:'||v.id AND NEW.created_at IS v.created_at
            AND NEW.entry_kind='commission_hold' AND NEW.account_code='commission_pending'
            AND NEW.component='tahawy' AND NEW.recipient_id IS NULL
            AND NEW.disposition='policy_review' AND NEW.reason IS NULL
            AND NEW.unit_domain='tahawy_units' AND NEW.currency IS NULL
            AND NEW.currency_minor_unit_precision IS NULL AND NEW.currency_definition_version_id IS NULL
            AND NEW.amount_minor IS NULL AND NEW.amount_tahawy IS v.commission_tahawy
            AND NEW.source_currency IS v.currency
            AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
            AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
            AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
            AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
            AND NEW.destination_policy_version IS v.destination_policy_version
          )
          OR EXISTS (
            SELECT 1 FROM commission_pending_tahawy_lines l
            WHERE l.vault_id=v.id
              AND l.order_id IS v.order_id
              AND NEW.order_id IS l.order_id
              AND NEW.id='commission-tahawy-entry:'||l.id
              AND NEW.source_id=v.id||':tahawy:line:'||l.id
              AND NEW.idempotency_key IS l.idempotency_key AND NEW.created_at IS l.created_at
              AND NEW.line_id IS l.id
              AND NEW.entry_kind='entitlement'
              AND NEW.account_code=CASE
                WHEN l.disposition='held' THEN 'commission_pending'
                WHEN l.destination='project' THEN 'swenetr_project'
                WHEN l.destination='association' THEN 'merchant_association'
                WHEN l.destination='vertical_merchant' THEN 'vertical_merchant'
                WHEN l.destination='vertical_customer' THEN 'vertical_customer'
                WHEN l.destination='horizontal_merchant' THEN 'horizontal_merchant'
                ELSE 'budget_surplus' END
              AND NEW.component IS l.component AND NEW.recipient_id IS l.recipient_id
              AND NEW.disposition IS l.disposition AND NEW.reason IS l.reason
              AND NEW.unit_domain='tahawy_units' AND NEW.currency IS NULL
              AND NEW.currency_minor_unit_precision IS NULL AND NEW.currency_definition_version_id IS NULL
              AND NEW.amount_minor IS NULL AND NEW.amount_tahawy IS l.amount_tahawy
              AND NEW.source_currency IS v.currency
              AND NEW.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
              AND NEW.source_currency_definition_version_id IS v.currency_definition_version_id
              AND NEW.source_amount_minor IS CAST(v.gross_minor AS TEXT)
              AND NEW.direction='memo' AND NEW.commission_policy_version IS v.commission_policy_version
              AND NEW.destination_policy_version IS v.destination_policy_version
          )
        )
    )
  )
  OR (
    NEW.source_table='commission_pending_destination_lines'
    AND EXISTS (
      SELECT 1 FROM commission_pending_destination_lines l
      JOIN commission_pending_vault v ON v.id=l.vault_id
      WHERE NEW.id='commission-entry:'||l.id AND NEW.source_id IS l.id AND NEW.line_id IS l.id
        AND NEW.idempotency_key='commission-ledger:entitlement:'||l.id AND NEW.created_at IS l.created_at
        AND NEW.order_id IS l.order_id
        AND NEW.source_sha256 IS v.payload_sha256
        AND NEW.entry_kind='entitlement'
        AND NEW.account_code=CASE l.destination
          WHEN 'project' THEN 'swenetr_project'
          WHEN 'association' THEN 'merchant_association'
          WHEN 'vertical_merchant' THEN 'vertical_merchant'
          WHEN 'vertical_customer' THEN 'vertical_customer'
          WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
          ELSE 'budget_surplus' END
        AND NEW.component IS CASE WHEN l.destination='budget_surplus' THEN 'budget_surplus' ELSE l.source_component END
        AND NEW.recipient_id IS l.recipient_id
        AND NEW.disposition IS l.disposition AND NEW.reason IS l.reason
        AND NEW.unit_domain='currency_minor' AND NEW.currency IS l.currency
        AND NEW.currency_minor_unit_precision IS l.currency_minor_unit_precision
        AND NEW.currency_definition_version_id IS l.currency_definition_version_id
        AND NEW.amount_minor IS l.amount_minor AND NEW.amount_tahawy IS NULL
            AND NEW.source_currency IS NULL AND NEW.source_currency_minor_unit_precision IS NULL
            AND NEW.source_currency_definition_version_id IS NULL AND NEW.source_amount_minor IS NULL
        AND NEW.direction='memo' AND NEW.commission_policy_version IS NULL
        AND NEW.destination_policy_version IS l.policy_version
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'canonical commission journal rows must exactly project an immutable pending source; posting requires an approved settlement writer');
END;

CREATE TRIGGER trg_fulfilled_order_requires_commission_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NEW.commission_snapshot_required = 1
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations
    WHERE order_id = NEW.id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM commission_pending_vault v
    WHERE v.order_id = NEW.id
      AND v.gross_minor = NEW.commission_basis_minor
      AND v.currency = NEW.currency
      AND v.commission_total_minor = NEW.commission_total_minor
      AND v.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND v.commission_split_rule_version = NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a matching commission allocation or immutable pending vault');
END;

CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND NEW.commission_snapshot_required = 1
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations a
    WHERE a.order_id = NEW.id
      AND a.gross_minor = NEW.commission_basis_minor
      AND a.currency = NEW.currency
      AND a.commission_minor = NEW.commission_total_minor
      AND a.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND a.rule_version = NEW.commission_split_rule_version
  )
  AND NOT EXISTS (
    SELECT 1
    FROM commission_pending_vault v
    WHERE v.order_id = NEW.id
      AND v.gross_minor = NEW.commission_basis_minor
      AND v.currency = NEW.currency
      AND v.commission_total_minor = NEW.commission_total_minor
      AND v.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND v.commission_split_rule_version = NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled order requires a matching immutable commission allocation or pending-vault snapshot');
END;
