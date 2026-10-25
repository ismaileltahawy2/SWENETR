-- Keep the merchant's listed price, SWENETR commission, and any external-platform fee distinct.
-- Existing orders keep their historical totals; no historical commission or platform fee is inferred.
ALTER TABLE orders ADD COLUMN swenetr_commission_unit_minor INTEGER NOT NULL DEFAULT 0 CHECK (swenetr_commission_unit_minor >= 0);
ALTER TABLE orders ADD COLUMN swenetr_commission_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (swenetr_commission_rate_bps >= 0);
ALTER TABLE orders ADD COLUMN external_platform_fee_total_minor INTEGER NOT NULL DEFAULT 0 CHECK (external_platform_fee_total_minor >= 0);
ALTER TABLE orders ADD COLUMN external_platform_id TEXT;
ALTER TABLE orders ADD COLUMN external_platform_fee_policy_version TEXT;
