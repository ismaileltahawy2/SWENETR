-- Fixed-policy commission snapshots are created atomically with fulfillment.
-- Components remain reserved; this schema does not release, pay, or transfer funds.
CREATE TABLE IF NOT EXISTS commission_allocations (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL,
  gross_minor INTEGER NOT NULL CHECK (gross_minor >= 0 AND gross_minor <= 9007199254740991),
  commission_rate_numerator INTEGER NOT NULL DEFAULT 250 CHECK (commission_rate_numerator = 250),
  commission_rate_denominator INTEGER NOT NULL DEFAULT 10000 CHECK (commission_rate_denominator = 10000),
  commission_minor INTEGER NOT NULL CHECK (commission_minor >= 0),
  project_share_minor INTEGER NOT NULL CHECK (project_share_minor >= 0),
  vertical_referral_share_minor INTEGER NOT NULL CHECK (vertical_referral_share_minor >= 0),
  horizontal_referral_share_minor INTEGER NOT NULL CHECK (horizontal_referral_share_minor >= 0),
  merchant_association_share_minor INTEGER NOT NULL CHECK (merchant_association_share_minor >= 0),
  policy_version TEXT NOT NULL CHECK (policy_version = 'commission-v2.5-fixed-50-20-20-10'),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status = 'reserved'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (commission_minor = ((gross_minor * 250 + 5000) / 10000)),
  CHECK (project_share_minor + vertical_referral_share_minor
       + horizontal_referral_share_minor + merchant_association_share_minor = commission_minor)
);

CREATE INDEX IF NOT EXISTS idx_commission_allocations_created
  ON commission_allocations(created_at DESC);

CREATE TABLE IF NOT EXISTS commission_allocation_components (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  component_key TEXT NOT NULL CHECK (component_key IN (
    'project','vertical_referral','horizontal_referral','merchant_association'
  )),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status = 'reserved'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, component_key)
);

CREATE INDEX IF NOT EXISTS idx_commission_component_status
  ON commission_allocation_components(status, component_key, created_at);

CREATE TRIGGER IF NOT EXISTS commission_allocations_financial_facts_immutable
BEFORE UPDATE ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocations are immutable');
END;

CREATE TRIGGER IF NOT EXISTS commission_allocations_no_delete
BEFORE DELETE ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocations are retained');
END;

CREATE TRIGGER IF NOT EXISTS commission_allocation_components_immutable
BEFORE UPDATE ON commission_allocation_components
BEGIN
  SELECT RAISE(ABORT, 'commission allocation components are immutable');
END;

CREATE TRIGGER IF NOT EXISTS commission_allocation_components_no_delete
BEFORE DELETE ON commission_allocation_components
BEGIN
  SELECT RAISE(ABORT, 'commission allocation components are retained');
END;
