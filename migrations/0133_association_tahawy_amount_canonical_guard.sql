-- Validate TAHAWY Association amounts independently of the aggregate pool guard.
-- Canonical amounts are positive base-10 integer strings: no signs, decimals,
-- whitespace, empty values, zero, or leading zeroes. Keep arbitrary precision;
-- do not cast TAHAWY values to SQLite INTEGER/REAL.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_amount_canonical
BEFORE INSERT ON association_reward_tahawy
WHEN NEW.amount_tahawy IS NULL
  OR typeof(NEW.amount_tahawy) <> 'text'
  OR NEW.amount_tahawy = ''
  OR NEW.amount_tahawy GLOB '*[^0-9]*'
  OR NEW.amount_tahawy NOT GLOB '*[1-9]*'
  OR (length(NEW.amount_tahawy) > 1 AND substr(NEW.amount_tahawy, 1, 1) = '0')
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association amount must be a canonical positive decimal integer');
END;
