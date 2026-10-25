-- Preserve original merchant price and snapshot SWENETR's one-time uplift per order.
ALTER TABLE orders ADD COLUMN base_unit_price_minor INTEGER NOT NULL DEFAULT 0 CHECK (base_unit_price_minor >= 0);
ALTER TABLE orders ADD COLUMN project_uplift_unit_minor INTEGER NOT NULL DEFAULT 0 CHECK (project_uplift_unit_minor >= 0);
ALTER TABLE orders ADD COLUMN project_uplift_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (project_uplift_rate_bps >= 0);
-- Historical orders retain their original totals; do not retroactively add an uplift.
UPDATE orders SET base_unit_price_minor = unit_price_minor WHERE base_unit_price_minor = 0 AND unit_price_minor > 0;