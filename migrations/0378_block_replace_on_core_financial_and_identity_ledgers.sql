-- Protect core immutable commerce snapshots and append-only identity/referral
-- evidence from SQLite REPLACE conflict deletion. Ordinary authorized status
-- transitions remain available because these guards apply only to INSERT.
CREATE TRIGGER trg_commission_allocation_reject_replacement
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM commission_allocations existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT,'commission allocations are immutable financial snapshots and cannot be replaced');
END;

CREATE TRIGGER trg_commission_reserve_reject_replacement
BEFORE INSERT ON commission_reserves
WHEN EXISTS (
  SELECT 1 FROM commission_reserves existing
  WHERE existing.id=NEW.id
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.bucket_key=NEW.bucket_key
       AND existing.reason=NEW.reason
     )
)
BEGIN
  SELECT RAISE(ABORT,'commission reserves are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_association_pool_reward_reject_replacement
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1 FROM association_pool_rewards existing
  WHERE existing.id=NEW.id
     OR (
       existing.order_id=NEW.order_id
       AND existing.merchant_id=NEW.merchant_id
     )
)
BEGIN
  SELECT RAISE(ABORT,'Association pool reward evidence cannot be replaced');
END;

CREATE TRIGGER trg_referral_tree_edge_reject_replacement
BEFORE INSERT ON referral_tree_edges
WHEN EXISTS (
  SELECT 1 FROM referral_tree_edges existing
  WHERE existing.id=NEW.id
     OR existing.child_user_id=NEW.child_user_id
)
BEGIN
  SELECT RAISE(ABORT,'referral ancestry edges are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_referral_tree_reward_reject_replacement
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM referral_tree_rewards existing
  WHERE existing.id=NEW.id
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.beneficiary_user_id=NEW.beneficiary_user_id
     )
)
BEGIN
  SELECT RAISE(ABORT,'referral tree reward evidence is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_referral_code_reject_replacement
BEFORE INSERT ON user_referral_codes
WHEN EXISTS (
  SELECT 1 FROM user_referral_codes existing
  WHERE existing.user_id=NEW.user_id
     OR existing.referral_code=NEW.referral_code
)
BEGIN
  SELECT RAISE(ABORT,'referral code identity cannot be replaced');
END;

CREATE TRIGGER trg_canonical_identity_event_reject_replacement
BEFORE INSERT ON canonical_product_identity_events
WHEN EXISTS (
  SELECT 1 FROM canonical_product_identity_events existing
  WHERE existing.id=NEW.id
)
BEGIN
  SELECT RAISE(ABORT,'canonical product identity review events are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_identity_review_event_reject_replacement
BEFORE INSERT ON identity_review_events
WHEN EXISTS (
  SELECT 1 FROM identity_review_events existing
  WHERE existing.id=NEW.id
)
BEGIN
  SELECT RAISE(ABORT,'identity review events are append-only and cannot be replaced');
END;
