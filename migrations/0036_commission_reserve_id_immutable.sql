-- Reserve IDs are ledger identity, not editable metadata. Changing one can break
-- audit references and make append-only records appear to be different entries.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_id_immutable
BEFORE UPDATE OF id ON commission_reserves
WHEN NEW.id IS NOT OLD.id
BEGIN
  SELECT RAISE(ABORT, 'commission reserve identity is immutable');
END;
