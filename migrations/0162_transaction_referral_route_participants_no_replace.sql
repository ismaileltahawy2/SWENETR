-- The route-role evidence ledger is append-only. Guard against SQLite's
-- INSERT OR REPLACE conflict path, which can bypass DELETE triggers when
-- recursive_triggers is disabled.
CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_route_participants_no_replace
BEFORE INSERT ON transaction_referral_reward_route_participants
WHEN EXISTS (
  SELECT 1
  FROM transaction_referral_reward_route_participants existing
  WHERE existing.id=NEW.id
     OR existing.path_identity=NEW.path_identity
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       existing.reward_id=NEW.reward_id
       AND existing.order_snapshot_id=NEW.order_snapshot_id
       AND existing.hop_id=NEW.hop_id
       AND existing.participant_role=NEW.participant_role
     )
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral route participant identities cannot be replaced');
END;
