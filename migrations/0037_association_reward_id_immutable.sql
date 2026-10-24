-- Association reward IDs are ledger identity and must remain stable for audit references.
CREATE TRIGGER IF NOT EXISTS trg_association_rewards_id_immutable
BEFORE UPDATE OF id ON association_pool_rewards
WHEN NEW.id IS NOT OLD.id
BEGIN
  SELECT RAISE(ABORT, 'Association reward identity is immutable');
END;
