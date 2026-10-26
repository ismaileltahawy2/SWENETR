-- Exact TAHAWY Association allocations. Minor-unit rewards remain the legacy
-- settlement projection; these rows preserve equal entitlement at TAHAWY precision.
CREATE TABLE IF NOT EXISTS association_reward_tahawy (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  matched_product_id TEXT NOT NULL REFERENCES products(id),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy) > 0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version = 'commission-split-v2-50-20-20-10'),
  eligibility_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','eligible','payable','paid','reversed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,merchant_id)
);
CREATE INDEX IF NOT EXISTS idx_association_reward_tahawy_merchant
  ON association_reward_tahawy(merchant_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_association_reward_tahawy_allocation
  ON association_reward_tahawy(allocation_id);

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_allocation_matches
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency AND a.rule_version=NEW.rule_version
    AND a.association_share_tahawy IS NOT NULL
)
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association reward must match a v2 allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_eligibility_guard
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1 FROM merchant_association_memberships m
  JOIN products p ON p.owner_id=m.merchant_id
  JOIN canonical_product_identities c ON c.id=p.canonical_product_id
  JOIN orders o ON o.id=NEW.order_id
  WHERE m.merchant_id=NEW.merchant_id AND m.status='active'
    AND p.id=NEW.matched_product_id AND p.canonical_product_id=o.canonical_product_id
    AND p.status='active' AND p.deleted_at IS NULL
    AND c.verification_status='verified'
    AND m.merchant_id<>o.merchant_id
)
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association reward requires verified same-product eligibility'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,created_at
ON association_reward_tahawy
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association reward facts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_delete
BEFORE DELETE ON association_reward_tahawy
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association rewards cannot be deleted; use reviewed compensating entries'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_payout_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association payouts remain disabled pending full reconciliation'); END;
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_payout_update
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association payouts remain disabled pending full reconciliation'); END;
