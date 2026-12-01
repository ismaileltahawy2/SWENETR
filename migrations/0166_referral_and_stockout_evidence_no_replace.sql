-- Preserve immutable referral ancestry and stockout-route source evidence
-- against SQLite INSERT OR REPLACE when recursive_triggers is disabled.
-- These guards complement each table's existing UPDATE/DELETE controls.

CREATE TRIGGER IF NOT EXISTS trg_user_referral_codes_no_replace
BEFORE INSERT ON user_referral_codes
WHEN EXISTS (
  SELECT 1 FROM user_referral_codes existing
  WHERE existing.user_id=NEW.user_id
     OR existing.referral_code=NEW.referral_code
)
BEGIN SELECT RAISE(ABORT, 'referral code identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_edges_no_replace
BEFORE INSERT ON referral_tree_edges
WHEN EXISTS (
  SELECT 1 FROM referral_tree_edges existing
  WHERE existing.id=NEW.id
     OR existing.child_user_id=NEW.child_user_id
)
BEGIN SELECT RAISE(ABORT, 'referral ancestry edge identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_referral_routes_no_replace
BEFORE INSERT ON stockout_referral_routes
WHEN EXISTS (
  SELECT 1 FROM stockout_referral_routes existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.original_product_id=NEW.original_product_id
         AND existing.attempt_no=NEW.attempt_no)
)
BEGIN SELECT RAISE(ABORT, 'stockout route identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_intents_no_replace
BEFORE INSERT ON stockout_route_order_intents
WHEN EXISTS (
  SELECT 1 FROM stockout_route_order_intents existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT, 'stockout route order intent identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_no_replace
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN EXISTS (
  SELECT 1 FROM stockout_route_fulfilled_evidence existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.allocation_id=NEW.allocation_id
     OR existing.route_intent_id=NEW.route_intent_id
)
BEGIN SELECT RAISE(ABORT, 'stockout fulfilled route evidence identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_chains_no_replace
BEFORE INSERT ON stockout_route_chains
WHEN EXISTS (
  SELECT 1 FROM stockout_route_chains existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT, 'stockout route chain identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hops_no_replace
BEFORE INSERT ON stockout_route_hops
WHEN EXISTS (
  SELECT 1 FROM stockout_route_hops existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.chain_id=NEW.chain_id AND existing.sequence_no=NEW.sequence_no)
     OR (existing.chain_id=NEW.chain_id AND existing.receiving_merchant_id=NEW.receiving_merchant_id)
)
BEGIN SELECT RAISE(ABORT, 'stockout route hop identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_legacy_hop_links_no_replace
BEFORE INSERT ON stockout_route_legacy_hop_links
WHEN EXISTS (
  SELECT 1 FROM stockout_route_legacy_hop_links existing
  WHERE existing.route_id=NEW.route_id
     OR existing.hop_id=NEW.hop_id
)
BEGIN SELECT RAISE(ABORT, 'stockout legacy hop link identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_snapshots_no_replace
BEFORE INSERT ON stockout_route_order_snapshots
WHEN EXISTS (
  SELECT 1 FROM stockout_route_order_snapshots existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT, 'stockout order snapshot identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_snapshot_hops_no_replace
BEFORE INSERT ON stockout_route_order_snapshot_hops
WHEN EXISTS (
  SELECT 1 FROM stockout_route_order_snapshot_hops existing
  WHERE (existing.order_id=NEW.order_id AND existing.sequence_no=NEW.sequence_no)
     OR (existing.order_id=NEW.order_id AND existing.hop_id=NEW.hop_id)
)
BEGIN SELECT RAISE(ABORT, 'stockout order snapshot hop identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_fulfillment_evidence_no_replace
BEFORE INSERT ON stockout_route_order_fulfillment_evidence
WHEN EXISTS (
  SELECT 1 FROM stockout_route_order_fulfillment_evidence existing
  WHERE existing.id=NEW.id
     OR existing.snapshot_id=NEW.snapshot_id
     OR existing.order_id=NEW.order_id
     OR existing.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT, 'stockout route fulfillment evidence identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_canonical_product_identity_events_no_replace
BEFORE INSERT ON canonical_product_identity_events
WHEN EXISTS (
  SELECT 1 FROM canonical_product_identity_events existing
  WHERE existing.id=NEW.id
)
BEGIN SELECT RAISE(ABORT, 'canonical product identity audit events cannot be replaced'); END;


CREATE TRIGGER IF NOT EXISTS trg_stockout_notifications_no_replace
BEFORE INSERT ON user_notifications
WHEN EXISTS (
  SELECT 1 FROM user_notifications existing
  WHERE existing.id=NEW.id
     OR (existing.route_id=NEW.route_id
         AND existing.user_id=NEW.user_id
         AND existing.kind=NEW.kind)
)
BEGIN SELECT RAISE(ABORT, 'stockout notification audit identities cannot be replaced'); END;
