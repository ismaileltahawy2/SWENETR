-- Reserve rows are monetary audit evidence. With settlement controls not yet implemented,
-- no field may be rewritten and no reserve may be deleted to free allocation capacity.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_update
BEFORE UPDATE ON commission_reserves
BEGIN
  SELECT RAISE(ABORT, 'commission reserve records are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_delete
BEFORE DELETE ON commission_reserves
BEGIN
  SELECT RAISE(ABORT, 'commission reserve records cannot be deleted');
END;
