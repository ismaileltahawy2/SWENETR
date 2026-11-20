-- Record the authenticated owner who prepared a cashless V3 TAHAWY settlement plan.
-- Historical rows remain nullable because their original actor cannot be reconstructed.
ALTER TABLE commission_referral_v3_tahawy_only_settlements
  ADD COLUMN prepared_by_user_id TEXT REFERENCES users(id);

CREATE TRIGGER trg_referral_v3_tahawy_only_settlement_actor_insert_guard
BEFORE INSERT ON commission_referral_v3_tahawy_only_settlements
WHEN NEW.prepared_by_user_id IS NULL
  OR json_extract(NEW.plan_json,'$.preparedByUserId') IS NOT NEW.prepared_by_user_id
  OR NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.prepared_by_user_id)
BEGIN
  SELECT RAISE(ABORT,'TAHAWY-only V3 settlement must record an existing authenticated preparer');
END;

CREATE TRIGGER trg_referral_v3_tahawy_only_settlement_actor_immutable
BEFORE UPDATE OF prepared_by_user_id ON commission_referral_v3_tahawy_only_settlements
WHEN NEW.prepared_by_user_id IS NOT OLD.prepared_by_user_id
BEGIN
  SELECT RAISE(ABORT,'TAHAWY-only V3 settlement preparer identity is immutable');
END;
