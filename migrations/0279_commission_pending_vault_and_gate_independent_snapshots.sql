-- Forward-only migration: new order snapshots are gate-independent; fulfillment may
-- anchor to an immutable pending vault without posting beneficiary ledgers.
CREATE TABLE commission_pending_vault (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 merchant_id TEXT NOT NULL REFERENCES users(id), currency TEXT NOT NULL,
 gross_minor INTEGER NOT NULL CHECK(typeof(gross_minor)='integer' AND gross_minor>0),
 commission_total_minor INTEGER NOT NULL CHECK(typeof(commission_total_minor)='integer' AND commission_total_minor>=0),
 buyer_commission_minor INTEGER NOT NULL CHECK(typeof(buyer_commission_minor)='integer' AND buyer_commission_minor>=0),
 seller_commission_minor INTEGER NOT NULL CHECK(typeof(seller_commission_minor)='integer' AND seller_commission_minor>=0),
 buyer_payable_total_minor INTEGER NOT NULL, seller_net_minor INTEGER NOT NULL,
 commission_policy_version TEXT NOT NULL, commission_rate_rule_version TEXT NOT NULL,
 commission_rate_basis_points INTEGER NOT NULL, commission_payer_rule_version TEXT NOT NULL,
 commission_payer TEXT NOT NULL, commission_split_rule_version TEXT NOT NULL,
 snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
 payload_schema_version INTEGER NOT NULL CHECK(payload_schema_version=1),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
 state TEXT NOT NULL DEFAULT 'policy_review' CHECK(state='policy_review'),
 destination_policy_status TEXT NOT NULL DEFAULT 'unresolved' CHECK(destination_policy_status='unresolved'),
 fulfillment_guard_event_id TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(buyer_commission_minor+seller_commission_minor=commission_total_minor),
 CHECK(buyer_payable_total_minor=gross_minor+buyer_commission_minor),
 CHECK(seller_net_minor=gross_minor-seller_commission_minor)
);
CREATE INDEX idx_commission_pending_vault_state_created ON commission_pending_vault(state,created_at);
CREATE TRIGGER trg_commission_pending_vault_insert_guard BEFORE INSERT ON commission_pending_vault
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

CREATE TRIGGER trg_commission_pending_vault_payload_pricing_guard BEFORE INSERT ON commission_pending_vault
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

CREATE TRIGGER trg_commission_pending_vault_payload_payer_guard BEFORE INSERT ON commission_pending_vault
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

CREATE TRIGGER trg_commission_pending_vault_payload_amounts_guard BEFORE INSERT ON commission_pending_vault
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

CREATE TRIGGER trg_commission_pending_vault_no_posted_allocation_guard BEFORE INSERT ON commission_pending_vault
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


CREATE TRIGGER trg_commission_pending_vault_no_replace BEFORE INSERT ON commission_pending_vault
WHEN EXISTS(SELECT 1 FROM commission_pending_vault WHERE id=NEW.id OR order_id=NEW.order_id)
BEGIN SELECT RAISE(ABORT,'pending vault identity cannot be replaced'); END;
CREATE TRIGGER trg_commission_allocations_block_pending_vault
BEFORE INSERT ON commission_allocations
WHEN EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=NEW.order_id)
BEGIN SELECT RAISE(ABORT,'commission allocation cannot be posted while its order is held in the pending vault'); END;

CREATE TRIGGER trg_commission_pending_vault_no_update BEFORE UPDATE ON commission_pending_vault
BEGIN SELECT RAISE(ABORT,'pending vault envelope is immutable'); END;
CREATE TRIGGER trg_commission_pending_vault_no_delete BEFORE DELETE ON commission_pending_vault
BEGIN SELECT RAISE(ABORT,'pending vault is append-only'); END;

CREATE TABLE stockout_route_vault_fulfilled_evidence (
 id TEXT PRIMARY KEY, vault_id TEXT NOT NULL UNIQUE REFERENCES commission_pending_vault(id),
 route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id), order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 route_intent_id TEXT NOT NULL UNIQUE REFERENCES stockout_route_order_intents(id),
 canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
 receiving_product_id TEXT NOT NULL REFERENCES products(id), receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
 journey_id TEXT NOT NULL REFERENCES stockout_route_chain_sessions(id),
 terminal_hop_id TEXT NOT NULL REFERENCES stockout_route_chain_hops(id),
 path_snapshot_sha256 TEXT NOT NULL CHECK(length(path_snapshot_sha256)=64),
 evidence_at TEXT NOT NULL DEFAULT(datetime('now'))
);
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
CREATE TRIGGER trg_stockout_route_vault_fulfilled_evidence_no_update BEFORE UPDATE ON stockout_route_vault_fulfilled_evidence
BEGIN SELECT RAISE(ABORT,'vault route evidence is immutable'); END;
CREATE TRIGGER trg_stockout_route_vault_fulfilled_evidence_no_delete BEFORE DELETE ON stockout_route_vault_fulfilled_evidence
BEGIN SELECT RAISE(ABORT,'vault route evidence is append-only'); END;

-- Production order placement always supplies an idempotency key; require v5 there.
CREATE TRIGGER trg_orders_idempotent_insert_requires_shared_snapshot BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND (
 NEW.commission_snapshot_required IS NOT 1
 OR NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-shared-payers'
 OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
 OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
 OR NEW.commission_rate_basis_points IS NOT 250
 OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-shared-125bp'
 OR NEW.commission_payer IS NOT 'shared'
 OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
 OR typeof(NEW.commission_basis_minor)<>'integer' OR NEW.commission_basis_minor<=0
 OR NEW.commission_basis_minor IS NOT NEW.total_minor
 OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
 OR NEW.buyer_commission_minor IS NOT CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
 OR NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
 OR NEW.buyer_commission_minor+NEW.seller_commission_minor IS NOT NEW.commission_total_minor
 OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
 OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
 OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*')
BEGIN SELECT RAISE(ABORT,'new idempotent orders require a complete shared-payer snapshot'); END;

-- Replace the EGP-only 0278 insert guard with minor-unit/currency-code validation.
DROP TRIGGER trg_orders_buyer_commission_snapshot_insert_guard;
CREATE TRIGGER trg_orders_buyer_commission_snapshot_insert_guard BEFORE INSERT ON orders
WHEN (NEW.commission_snapshot_required=0 AND (
 NEW.commission_policy_version IS NOT NULL OR NEW.commission_transaction_kind IS NOT NULL
 OR NEW.commission_rate_rule_version IS NOT NULL OR NEW.commission_rate_basis_points IS NOT NULL
 OR NEW.commission_payer_rule_version IS NOT NULL OR NEW.commission_payer IS NOT NULL
 OR NEW.commission_split_rule_version IS NOT NULL OR NEW.commission_total_minor IS NOT NULL
 OR NEW.buyer_commission_minor IS NOT NULL OR NEW.seller_commission_minor IS NOT NULL
 OR NEW.buyer_payable_total_minor IS NOT NULL OR NEW.seller_net_minor IS NOT NULL))
OR (NEW.commission_snapshot_required=1 AND (
 NEW.commission_policy_version NOT IN ('commission-policy-v4-ordinary-250bp-buyer-pays','commission-policy-v5-ordinary-250bp-shared-payers')
 OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
 OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
 OR NEW.commission_rate_basis_points IS NOT 250
 OR typeof(NEW.commission_basis_minor)<>'integer' OR NEW.commission_basis_minor<=0
 OR NEW.commission_basis_minor>9007199254740991 OR NEW.commission_basis_minor IS NOT NEW.total_minor
 OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
 OR NEW.currency IS NULL OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*'
 OR NOT (
  (NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
   AND NEW.commission_payer_rule_version='commission-payer-v1-buyer-full-fee' AND NEW.commission_payer='buyer'
   AND NEW.buyer_commission_minor=NEW.commission_total_minor AND NEW.seller_commission_minor=0
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.commission_total_minor AND NEW.seller_net_minor=NEW.total_minor)
  OR
  (NEW.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'
   AND NEW.commission_payer_rule_version='commission-payer-v2-shared-125bp' AND NEW.commission_payer='shared'
   AND NEW.buyer_commission_minor=CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
   AND NEW.seller_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
   AND NEW.buyer_commission_minor+NEW.seller_commission_minor=NEW.commission_total_minor
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.buyer_commission_minor
   AND NEW.seller_net_minor=NEW.total_minor-NEW.seller_commission_minor))))
BEGIN SELECT RAISE(ABORT,'new orders require complete immutable commission snapshot'); END;

DROP TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot;
CREATE TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND (
 NEW.commission_snapshot_required IS NOT 1
 OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
 OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
 OR NEW.commission_rate_basis_points IS NOT 250
 OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
 OR typeof(NEW.unit_price_minor)<>'integer' OR NEW.unit_price_minor<=0
 OR typeof(NEW.quantity)<>'integer' OR NEW.quantity NOT BETWEEN 1 AND 100
 OR typeof(NEW.total_minor)<>'integer' OR NEW.total_minor IS NOT NEW.unit_price_minor*NEW.quantity
 OR NEW.commission_basis_minor IS NOT NEW.total_minor
 OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
 OR NOT (
  (NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
   AND NEW.commission_payer_rule_version='commission-payer-v1-buyer-full-fee'
   AND NEW.commission_payer='buyer' AND NEW.buyer_commission_minor=NEW.commission_total_minor
   AND NEW.seller_commission_minor=0 AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.commission_total_minor
   AND NEW.seller_net_minor=NEW.total_minor)
  OR
  (NEW.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'
   AND NEW.commission_payer_rule_version='commission-payer-v2-shared-125bp'
   AND NEW.commission_payer='shared'
   AND NEW.buyer_commission_minor=CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
   AND NEW.seller_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
   AND NEW.buyer_commission_minor+NEW.seller_commission_minor=NEW.commission_total_minor
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.buyer_commission_minor
   AND NEW.seller_net_minor=NEW.total_minor-NEW.seller_commission_minor)
 )
)
BEGIN SELECT RAISE(ABORT,'fulfillment requires a complete immutable commission payer snapshot'); END;

-- The first 0278 trigger still validates the snapshot; this second trigger accepts
-- either the ordinary allocation anchor or a matching pending-vault anchor.
-- Replace the legacy allocation-only completion gate: a verified pending-vault
-- snapshot is an equally valid atomic fulfillment anchor while commission is held.
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation;
DROP TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot;
CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND NEW.commission_snapshot_required=1
AND NOT (
 EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=NEW.id
  AND a.gross_minor=NEW.commission_basis_minor AND a.currency=NEW.currency
  AND a.commission_minor=NEW.commission_total_minor
  AND a.commission_rate_rule_version=NEW.commission_rate_rule_version
  AND a.rule_version=NEW.commission_split_rule_version)
 OR EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=NEW.id
  AND v.merchant_id=NEW.merchant_id AND v.currency=NEW.currency
  AND v.gross_minor=NEW.commission_basis_minor AND v.commission_total_minor=NEW.commission_total_minor
  AND v.buyer_commission_minor=NEW.buyer_commission_minor AND v.seller_commission_minor=NEW.seller_commission_minor
  AND v.buyer_payable_total_minor=NEW.buyer_payable_total_minor AND v.seller_net_minor=NEW.seller_net_minor
  AND v.state='policy_review'))
BEGIN SELECT RAISE(ABORT,'fulfilled order requires matching allocation or pending vault evidence'); END;

DROP TRIGGER trg_stockout_route_chain_session_update_guard;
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

