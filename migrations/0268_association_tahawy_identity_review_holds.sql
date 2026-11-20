-- Preserve explicit identity-review evidence for the Association TAHAWY
-- component, including cases where the Association minor-unit pool is zero.
-- This is a held entitlement record, not a payout or spendable balance.
CREATE TABLE IF NOT EXISTS association_tahawy_review_holds (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  canonical_product_id TEXT REFERENCES canonical_product_identities(id),
  amount_tahawy TEXT NOT NULL CHECK (
    length(amount_tahawy)>0
    AND amount_tahawy NOT GLOB '*[^0-9]*'
    AND amount_tahawy NOT GLOB '0*'
  ),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  identity_verification_status TEXT,
  identity_verified_at TEXT,
  reason TEXT NOT NULL CHECK (reason='canonical_identity_needs_review'),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id)
);

CREATE INDEX IF NOT EXISTS idx_association_tahawy_review_holds_order
  ON association_tahawy_review_holds(order_id,created_at);

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_review_hold_insert_guard
BEFORE INSERT ON association_tahawy_review_holds
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND a.rule_version=NEW.rule_version
    AND a.association_share_tahawy=NEW.amount_tahawy
    AND a.association_share_tahawy IS NOT NULL
    AND o.status='fulfilled'
    AND o.canonical_product_id IS NEW.canonical_product_id
    AND NEW.reason='canonical_identity_needs_review'
    AND NEW.status='held'
    AND NEW.idempotency_key='association-tahawy-review-hold:' || a.id
    AND NOT EXISTS (
      SELECT 1 FROM association_reward_tahawy r
      WHERE r.allocation_id=a.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM association_pool_rewards r
      WHERE r.allocation_id=a.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM budget_surplus_tahawy_entries s
      WHERE s.allocation_id=a.id AND s.component_key='association'
    )
    AND (
      (NEW.canonical_product_id IS NULL
        AND NEW.identity_verification_status IS NULL
        AND NEW.identity_verified_at IS NULL)
      OR EXISTS (
        SELECT 1 FROM canonical_product_identities c
        WHERE c.id=NEW.canonical_product_id
          AND c.verification_status IS NEW.identity_verification_status
          AND c.verified_at IS NEW.identity_verified_at
          AND (
            c.verification_status<>'verified'
            OR c.verified_at IS NULL
            OR length(trim(c.verified_at))=0
          )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY review hold requires exact unverified identity evidence');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_review_hold_immutable
BEFORE UPDATE ON association_tahawy_review_holds
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY review hold evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_review_hold_no_delete
BEFORE DELETE ON association_tahawy_review_holds
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY review hold evidence cannot be deleted');
END;

-- Enforce mutual exclusion in the reverse write order as well. A review hold
-- must never coexist with a reward or an Association TAHAWY surplus disposition.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_no_review_hold
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1 FROM association_tahawy_review_holds h
  WHERE h.allocation_id=NEW.allocation_id
)
BEGIN
  SELECT RAISE(ABORT, 'Association minor reward cannot coexist with a TAHAWY identity review hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_reward_no_review_hold
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1 FROM association_tahawy_review_holds h
  WHERE h.allocation_id=NEW.allocation_id
)
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY reward cannot coexist with an identity review hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_surplus_no_review_hold
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NEW.component_key='association'
 AND EXISTS (
   SELECT 1 FROM association_tahawy_review_holds h
   WHERE h.allocation_id=NEW.allocation_id
 )
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY surplus cannot coexist with an identity review hold');
END;
