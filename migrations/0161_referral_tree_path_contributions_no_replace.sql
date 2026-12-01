-- SQLite REPLACE may delete a conflicting row without firing DELETE triggers
-- when recursive_triggers is disabled. Reject a second INSERT for an existing
-- path identity before conflict resolution can replace immutable evidence.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_path_contributions_no_replace
BEFORE INSERT ON referral_tree_reward_path_contributions
WHEN EXISTS (
  SELECT 1
  FROM referral_tree_reward_path_contributions existing
  WHERE existing.id=NEW.id
     OR existing.path_identity=NEW.path_identity
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.beneficiary_user_id=NEW.beneficiary_user_id
       AND existing.path_kind=NEW.path_kind
       AND existing.subject_path_key=NEW.subject_path_key
     )
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree path contribution identities cannot be replaced');
END;
