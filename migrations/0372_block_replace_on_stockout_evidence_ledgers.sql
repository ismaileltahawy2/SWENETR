-- SQLite's REPLACE conflict algorithm can delete a conflicting row without
-- firing ordinary BEFORE DELETE append-only triggers unless recursive_triggers
-- is enabled. Reject replacement attempts at INSERT time for all stockout
-- evidence ledgers, including the episode's partial unique open key.
CREATE TRIGGER trg_merchant_restock_event_reject_replacement
BEFORE INSERT ON merchant_product_restock_events
WHEN EXISTS (
  SELECT 1 FROM merchant_product_restock_events existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT,'merchant restock events are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_episode_reject_replacement
BEFORE INSERT ON merchant_product_stockout_episodes
WHEN EXISTS (
  SELECT 1 FROM merchant_product_stockout_episodes existing
  WHERE existing.id=NEW.id
     OR (existing.merchant_id=NEW.merchant_id
       AND existing.canonical_product_id=NEW.canonical_product_id
       AND existing.episode_number=NEW.episode_number)
     OR (existing.merchant_id=NEW.merchant_id
       AND existing.canonical_product_id=NEW.canonical_product_id
       AND existing.status='open' AND NEW.status='open')
)
BEGIN
  SELECT RAISE(ABORT,'stockout episodes are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_restock_sequence_reject_replacement
BEFORE INSERT ON merchant_product_restock_event_sequences
WHEN EXISTS (
  SELECT 1 FROM merchant_product_restock_event_sequences existing
  WHERE existing.sequence_id=NEW.sequence_id
     OR existing.restock_event_id=NEW.restock_event_id
)
BEGIN
  SELECT RAISE(ABORT,'restock event sequences are append-only and cannot be replaced');
END;


CREATE TRIGGER trg_stockout_route_reject_replacement
BEFORE INSERT ON stockout_referral_routes
WHEN EXISTS (
  SELECT 1 FROM stockout_referral_routes existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.original_product_id=NEW.original_product_id
       AND existing.attempt_no=NEW.attempt_no)
)
BEGIN
  SELECT RAISE(ABORT,'stockout route records are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_notification_reject_replacement
BEFORE INSERT ON user_notifications
WHEN EXISTS (
  SELECT 1 FROM user_notifications existing
  WHERE (
    existing.id=NEW.id
    AND (
      (existing.kind='stockout_referral' AND existing.route_id IS NOT NULL)
      OR (NEW.kind='stockout_referral' AND NEW.route_id IS NOT NULL)
    )
  )
  OR (
    NEW.kind='stockout_referral' AND NEW.route_id IS NOT NULL
    AND existing.kind=NEW.kind
    AND existing.route_id=NEW.route_id
    AND existing.user_id=NEW.user_id
  )
)
BEGIN
  SELECT RAISE(ABORT,'stockout notification audit evidence cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_intent_reject_replacement
BEFORE INSERT ON stockout_route_order_intents
WHEN EXISTS (
  SELECT 1 FROM stockout_route_order_intents existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT,'stockout route order intents are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_reject_replacement
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN EXISTS (
  SELECT 1 FROM stockout_route_fulfilled_evidence existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.allocation_id=NEW.allocation_id
     OR existing.route_intent_id=NEW.route_intent_id
)
BEGIN
  SELECT RAISE(ABORT,'stockout fulfilled route evidence is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_chain_session_reject_replacement
BEFORE INSERT ON stockout_route_chain_sessions
WHEN EXISTS (
  SELECT 1 FROM stockout_route_chain_sessions existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (NEW.order_id IS NOT NULL AND existing.order_id=NEW.order_id)
)
BEGIN
  SELECT RAISE(ABORT,'stockout route journey sessions are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_chain_hop_reject_replacement
BEFORE INSERT ON stockout_route_chain_hops
WHEN EXISTS (
  SELECT 1 FROM stockout_route_chain_hops existing
  WHERE existing.id=NEW.id
     OR (existing.journey_id=NEW.journey_id AND existing.hop_index=NEW.hop_index)
     OR (existing.journey_id=NEW.journey_id AND existing.route_id=NEW.route_id)
     OR (NEW.predecessor_hop_id IS NOT NULL
       AND existing.journey_id=NEW.journey_id
       AND existing.predecessor_hop_id=NEW.predecessor_hop_id)
     OR (NEW.append_idempotency_key IS NOT NULL
       AND existing.append_idempotency_key=NEW.append_idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'stockout route journey hops are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_chain_event_reject_replacement
BEFORE INSERT ON stockout_route_chain_events
WHEN EXISTS (
  SELECT 1 FROM stockout_route_chain_events existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT,'stockout route journey events are append-only and cannot be replaced');
END;

-- Product UPDATE/DELETE guards alone do not stop INSERT OR REPLACE: SQLite
-- may remove the conflicting row without running its ordinary delete trigger.
-- Protect the origin listing even during the open-episode window before a route
-- exists, and also after the terminal listing hide.
CREATE TRIGGER trg_products_reject_replace_open_stockout_origin
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1
  FROM products existing
  JOIN merchant_product_stockout_episodes episode
    ON episode.merchant_id=existing.owner_id
   AND episode.canonical_product_id=existing.canonical_product_id
   AND episode.status='open'
  WHERE existing.id=NEW.id
)
BEGIN
  SELECT RAISE(ABORT,'origin product cannot be replaced while its stockout episode is open');
END;

CREATE TRIGGER trg_horizontal_referral_eligibility_decision_reject_replacement
BEFORE INSERT ON horizontal_referral_eligibility_decisions
WHEN EXISTS (
  SELECT 1 FROM horizontal_referral_eligibility_decisions existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.order_id=NEW.order_id AND existing.merchant_id=NEW.merchant_id)
     OR (NEW.stockout_episode_id IS NOT NULL
       AND existing.stockout_episode_id=NEW.stockout_episode_id
       AND existing.entitlement_sequence=NEW.entitlement_sequence)
)
BEGIN
  SELECT RAISE(ABORT,'horizontal referral eligibility decisions are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_pending_horizontal_eligibility_decision_reject_replacement
BEFORE INSERT ON commission_pending_horizontal_referral_eligibility_decisions
WHEN EXISTS (
  SELECT 1 FROM commission_pending_horizontal_referral_eligibility_decisions existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.order_id=NEW.order_id AND existing.merchant_id=NEW.merchant_id)
     OR (NEW.stockout_episode_id IS NOT NULL
       AND existing.stockout_episode_id=NEW.stockout_episode_id
       AND existing.entitlement_sequence=NEW.entitlement_sequence)
)
BEGIN
  SELECT RAISE(ABORT,'pending horizontal referral eligibility decisions are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_vault_fulfilled_evidence_reject_replacement
BEFORE INSERT ON stockout_route_vault_fulfilled_evidence
WHEN EXISTS (
  SELECT 1 FROM stockout_route_vault_fulfilled_evidence existing
  WHERE existing.id=NEW.id
     OR existing.vault_id=NEW.vault_id
     OR existing.order_id=NEW.order_id
     OR existing.route_intent_id=NEW.route_intent_id
)
BEGIN
  SELECT RAISE(ABORT,'vault route evidence is append-only and cannot be replaced');
END;
