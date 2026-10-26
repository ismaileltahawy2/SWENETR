-- Exact, immutable TAHAWY accruals for each fixed commission component.
-- Text storage preserves arbitrary precision beyond SQLite's signed 64-bit integer range.
CREATE TABLE IF NOT EXISTS commission_component_accruals (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  component_key TEXT NOT NULL CHECK (component_key IN ('project','referral_tree','transaction_referral','association')),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy) > 0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version = 'commission-split-v2-50-20-20-10'),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','eligible','payable','paid','reversed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,component_key)
);
CREATE INDEX IF NOT EXISTS idx_commission_component_accruals_status
  ON commission_component_accruals(status,component_key,created_at);
CREATE INDEX IF NOT EXISTS idx_commission_component_accruals_order
  ON commission_component_accruals(order_id,allocation_id);

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_matches_snapshot
BEFORE INSERT ON commission_component_accruals
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND a.rule_version=NEW.rule_version
    AND CASE NEW.component_key
      WHEN 'project' THEN a.project_share_tahawy
      WHEN 'referral_tree' THEN a.referral_tree_share_tahawy
      WHEN 'transaction_referral' THEN a.transaction_referral_share_tahawy
      WHEN 'association' THEN a.association_share_tahawy
      ELSE NULL
    END = NEW.amount_tahawy
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accrual must match the immutable allocation snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,idempotency_key,created_at
ON commission_component_accruals
BEGIN SELECT RAISE(ABORT, 'TAHAWY component accrual facts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_delete
BEFORE DELETE ON commission_component_accruals
BEGIN SELECT RAISE(ABORT, 'TAHAWY component accruals cannot be deleted; use reviewed compensating entries'); END;

-- Exact unearned TAHAWY is kept separately from the legacy minor-unit surplus ledger.
-- This table is owner-ledger data; only trusted server-side disposition workflows may insert.
CREATE TABLE IF NOT EXISTS budget_surplus_tahawy_entries (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  component_key TEXT NOT NULL CHECK (component_key IN ('project','referral_tree','transaction_referral','association','other')),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy) > 0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('confirmed_unearned','fractional_settlement_remainder','reviewed_correction')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,component_key,reason),
  FOREIGN KEY (allocation_id) REFERENCES commission_allocations(id)
);
CREATE INDEX IF NOT EXISTS idx_budget_surplus_tahawy_currency
  ON budget_surplus_tahawy_entries(currency,component_key,created_at);
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_currency_matches
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'TAHAWY surplus currency must match its allocation'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_immutable
BEFORE UPDATE ON budget_surplus_tahawy_entries
BEGIN SELECT RAISE(ABORT, 'TAHAWY surplus entries are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_no_delete
BEFORE DELETE ON budget_surplus_tahawy_entries
BEGIN SELECT RAISE(ABORT, 'TAHAWY surplus entries cannot be deleted; use reviewed compensating entries'); END;
