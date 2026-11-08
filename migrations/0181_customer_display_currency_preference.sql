-- Customer display-currency preference is presentation-only.
-- NULL means no explicit preference: keep showing the merchant's original price.
-- This must never be read by transaction, commission, ledger, wallet or payout writers.
ALTER TABLE users ADD COLUMN customer_display_currency TEXT;

CREATE TRIGGER IF NOT EXISTS trg_customer_display_currency_insert_guard
BEFORE INSERT ON users
WHEN NEW.customer_display_currency IS NOT NULL
 AND (
   NEW.role <> 'customer'
   OR NEW.customer_display_currency NOT IN (
     'EGP','USD','EUR','GBP','CAD','DKK','NOK','SEK','CHF','JPY',
     'SAR','KWD','AED','AUD','BHD','OMR','QAR','JOD','CNY'
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'customer display currency must be an allowlisted presentation currency on a customer account');
END;

CREATE TRIGGER IF NOT EXISTS trg_customer_display_currency_update_guard
BEFORE UPDATE OF role, customer_display_currency ON users
WHEN NEW.customer_display_currency IS NOT NULL
 AND (
   NEW.role <> 'customer'
   OR NEW.customer_display_currency NOT IN (
     'EGP','USD','EUR','GBP','CAD','DKK','NOK','SEK','CHF','JPY',
     'SAR','KWD','AED','AUD','BHD','OMR','QAR','JOD','CNY'
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'customer display currency must be an allowlisted presentation currency on a customer account');
END;

CREATE INDEX IF NOT EXISTS idx_users_customer_display_currency
  ON users(role, customer_display_currency);
