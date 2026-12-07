-- Forward-only D1 depth repair for the pending commission-vault insert proof.
-- The legacy 0279 trigger combines every commercial and JSON snapshot predicate
-- into one expression tree and exceeds D1/SQLite's maximum expression depth.
-- Each replacement proves the same unique order identity against a bounded
-- predicate group. Because orders.id is a primary key, all guards necessarily
-- bind to the same order row; every guard must pass before the insert can commit.
-- Existing databases replace the legacy trigger here. Fresh databases already
-- receive these bounded guards from the corrected 0279 migration.
DROP TRIGGER IF EXISTS trg_commission_pending_vault_insert_guard;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_insert_guard BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
 AND o.status='accepted' AND o.commission_snapshot_required=1 AND o.currency=NEW.currency
 AND o.commission_basis_minor=NEW.gross_minor AND o.commission_total_minor=NEW.commission_total_minor
 AND o.buyer_commission_minor=NEW.buyer_commission_minor AND o.seller_commission_minor=NEW.seller_commission_minor
 AND o.buyer_payable_total_minor=NEW.buyer_payable_total_minor AND o.seller_net_minor=NEW.seller_net_minor
 AND o.commission_policy_version=NEW.commission_policy_version
 AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
 AND o.commission_rate_basis_points=NEW.commission_rate_basis_points
 AND o.commission_payer_rule_version=NEW.commission_payer_rule_version
 AND o.commission_payer=NEW.commission_payer AND o.commission_split_rule_version=NEW.commission_split_rule_version)
BEGIN SELECT RAISE(ABORT,'pending vault must match accepted order snapshot and must not coexist with posted allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_payload_identity_guard BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
 AND json_extract(NEW.payload_json,'$.schemaVersion') IS 1
 AND json_extract(NEW.payload_json,'$.snapshot.orderId') IS o.id
 AND json_extract(NEW.payload_json,'$.snapshot.merchantId') IS o.merchant_id
 AND json_extract(NEW.payload_json,'$.snapshot.productId') IS o.product_id
 AND json_extract(NEW.payload_json,'$.snapshot.canonicalProductId') IS o.canonical_product_id
 AND json_extract(NEW.payload_json,'$.snapshot.customerUserId') IS o.customer_user_id
 AND json_extract(NEW.payload_json,'$.snapshot.currency') IS o.currency)
BEGIN SELECT RAISE(ABORT,'pending vault must match accepted order snapshot and must not coexist with posted allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_payload_pricing_guard BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
 AND o.status='accepted' AND o.commission_snapshot_required=1 AND o.currency=NEW.currency
 AND o.commission_basis_minor=NEW.gross_minor AND o.commission_total_minor=NEW.commission_total_minor
 AND o.buyer_commission_minor=NEW.buyer_commission_minor AND o.seller_commission_minor=NEW.seller_commission_minor
 AND o.buyer_payable_total_minor=NEW.buyer_payable_total_minor AND o.seller_net_minor=NEW.seller_net_minor
 AND o.commission_policy_version=NEW.commission_policy_version
 AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
 AND o.commission_rate_basis_points=NEW.commission_rate_basis_points
 AND o.commission_payer_rule_version=NEW.commission_payer_rule_version
 AND o.commission_payer=NEW.commission_payer AND o.commission_split_rule_version=NEW.commission_split_rule_version
 AND json_extract(NEW.payload_json,'$.snapshot.unitPriceMinor') IS o.unit_price_minor
 AND json_extract(NEW.payload_json,'$.snapshot.quantity') IS o.quantity
 AND json_extract(NEW.payload_json,'$.snapshot.grossMinor') IS o.commission_basis_minor
 AND json_extract(NEW.payload_json,'$.snapshot.commissionPolicyVersion') IS o.commission_policy_version
 AND json_extract(NEW.payload_json,'$.snapshot.commissionTransactionKind') IS o.commission_transaction_kind
 AND json_extract(NEW.payload_json,'$.snapshot.commissionRateRuleVersion') IS o.commission_rate_rule_version
 AND json_extract(NEW.payload_json,'$.snapshot.commissionRateBasisPoints') IS o.commission_rate_basis_points)
BEGIN SELECT RAISE(ABORT,'pending vault must match accepted order snapshot and must not coexist with posted allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_payload_payer_guard BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
 AND o.status='accepted' AND o.commission_snapshot_required=1 AND o.currency=NEW.currency
 AND o.commission_basis_minor=NEW.gross_minor AND o.commission_total_minor=NEW.commission_total_minor
 AND o.buyer_commission_minor=NEW.buyer_commission_minor AND o.seller_commission_minor=NEW.seller_commission_minor
 AND o.buyer_payable_total_minor=NEW.buyer_payable_total_minor AND o.seller_net_minor=NEW.seller_net_minor
 AND o.commission_policy_version=NEW.commission_policy_version
 AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
 AND o.commission_rate_basis_points=NEW.commission_rate_basis_points
 AND o.commission_payer_rule_version=NEW.commission_payer_rule_version
 AND o.commission_payer=NEW.commission_payer AND o.commission_split_rule_version=NEW.commission_split_rule_version
 AND json_extract(NEW.payload_json,'$.snapshot.commissionPayerRuleVersion') IS o.commission_payer_rule_version
 AND json_extract(NEW.payload_json,'$.snapshot.commissionPayer') IS o.commission_payer
 AND json_extract(NEW.payload_json,'$.snapshot.commissionSplitRuleVersion') IS o.commission_split_rule_version)
BEGIN SELECT RAISE(ABORT,'pending vault must match accepted order snapshot and must not coexist with posted allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_payload_amounts_guard BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
 AND o.status='accepted' AND o.commission_snapshot_required=1 AND o.currency=NEW.currency
 AND o.commission_basis_minor=NEW.gross_minor AND o.commission_total_minor=NEW.commission_total_minor
 AND o.buyer_commission_minor=NEW.buyer_commission_minor AND o.seller_commission_minor=NEW.seller_commission_minor
 AND o.buyer_payable_total_minor=NEW.buyer_payable_total_minor AND o.seller_net_minor=NEW.seller_net_minor
 AND o.commission_policy_version=NEW.commission_policy_version
 AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
 AND o.commission_rate_basis_points=NEW.commission_rate_basis_points
 AND o.commission_payer_rule_version=NEW.commission_payer_rule_version
 AND o.commission_payer=NEW.commission_payer AND o.commission_split_rule_version=NEW.commission_split_rule_version
 AND json_extract(NEW.payload_json,'$.snapshot.commissionTotalMinor') IS o.commission_total_minor
 AND json_extract(NEW.payload_json,'$.snapshot.buyerCommissionMinor') IS o.buyer_commission_minor
 AND json_extract(NEW.payload_json,'$.snapshot.sellerCommissionMinor') IS o.seller_commission_minor
 AND json_extract(NEW.payload_json,'$.snapshot.buyerPayableTotalMinor') IS o.buyer_payable_total_minor
 AND json_extract(NEW.payload_json,'$.snapshot.sellerNetMinor') IS o.seller_net_minor)
BEGIN SELECT RAISE(ABORT,'pending vault must match accepted order snapshot and must not coexist with posted allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_no_posted_allocation_guard BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.merchant_id=NEW.merchant_id
 AND o.status='accepted' AND o.commission_snapshot_required=1 AND o.currency=NEW.currency
 AND o.commission_basis_minor=NEW.gross_minor AND o.commission_total_minor=NEW.commission_total_minor
 AND o.buyer_commission_minor=NEW.buyer_commission_minor AND o.seller_commission_minor=NEW.seller_commission_minor
 AND o.buyer_payable_total_minor=NEW.buyer_payable_total_minor AND o.seller_net_minor=NEW.seller_net_minor
 AND o.commission_policy_version=NEW.commission_policy_version
 AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
 AND o.commission_rate_basis_points=NEW.commission_rate_basis_points
 AND o.commission_payer_rule_version=NEW.commission_payer_rule_version
 AND o.commission_payer=NEW.commission_payer AND o.commission_split_rule_version=NEW.commission_split_rule_version
 AND NOT EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id))
BEGIN SELECT RAISE(ABORT,'pending vault must match accepted order snapshot and must not coexist with posted allocation'); END;

-- Keep the historical public trigger name as the payload-identity proof.
-- Ensure all other bounded proofs are installed before migration completion.
