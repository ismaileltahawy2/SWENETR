-- The allocation split already accounts for every commission minor unit.
-- Association distribution remainders stay in the Association bucket; a generic
-- rounding reserve must not consume referral or Association funds a second time.
CREATE TRIGGER IF NOT EXISTS trg_commission_rounding_reserve_disabled
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key = 'rounding'
BEGIN
  SELECT RAISE(ABORT, 'rounding reserves are not a distributable commission bucket');
END;
