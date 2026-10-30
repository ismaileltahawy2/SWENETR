-- Forward-only foundation for the owner-approved party-paid commission policy.
-- This migration deliberately does NOT switch fulfillment or create money movement.
-- The existing 1% commission_allocations table and all dependent v1 rows remain untouched.

ALTER TABLE orders ADD COLUMN commission_policy_version TEXT;
ALTER TABLE orders ADD COLUMN commission_transaction_type TEXT;
ALTER TABLE orders ADD COLUMN buyer_fee_quote_minor INTEGER;
ALTER TABLE orders ADD COLUMN seller_fee_quote_minor INTEGER;
ALTER TABLE orders ADD COLUMN total_commission_quote_minor INTEGER;
ALTER TABLE orders ADD COLUMN buyer_payable_total_quote_minor INTEGER;

CREATE TRIGGER trg_order_party_fee_quote_valid_on_insert
BEFORE INSERT ON orders
WHEN
  (
    NEW.commission_policy_version IS NULL
    AND (
      NEW.commission_transaction_type IS NOT NULL
      OR NEW.buyer_fee_quote_minor IS NOT NULL
      OR NEW.seller_fee_quote_minor IS NOT NULL
      OR NEW.total_commission_quote_minor IS NOT NULL
      OR NEW.buyer_payable_total_quote_minor IS NOT NULL
    )
  )
  OR
  (
    NEW.commission_policy_version IS NOT NULL
    AND (
      NEW.commission_policy_version <> 'party-fee-v1-standard-250bps-auction-1000bps'
      OR NEW.commission_transaction_type NOT IN ('standard','auction')
      OR NEW.commission_transaction_type IS NULL
      OR typeof(NEW.commission_basis_minor) <> 'integer'
      OR NEW.commission_basis_minor < 1
      OR NEW.commission_basis_minor > 9007199254740991
      OR typeof(NEW.buyer_fee_quote_minor) <> 'integer'
      OR typeof(NEW.seller_fee_quote_minor) <> 'integer'
      OR typeof(NEW.total_commission_quote_minor) <> 'integer'
      OR typeof(NEW.buyer_payable_total_quote_minor) <> 'integer'
      OR NEW.buyer_fee_quote_minor < 0
      OR NEW.seller_fee_quote_minor < 0
      OR NEW.total_commission_quote_minor < 0
      OR NEW.buyer_payable_total_quote_minor < 0
      OR NEW.total_commission_quote_minor <>
        CAST((NEW.commission_basis_minor *
          CASE WHEN NEW.commission_transaction_type='auction' THEN 1000 ELSE 250 END + 5000) / 10000 AS INTEGER)
      OR NEW.seller_fee_quote_minor <> CAST(NEW.total_commission_quote_minor / 2 AS INTEGER)
      OR NEW.buyer_fee_quote_minor <> NEW.total_commission_quote_minor - NEW.seller_fee_quote_minor
      OR NEW.buyer_fee_quote_minor + NEW.seller_fee_quote_minor <> NEW.total_commission_quote_minor
      OR NEW.buyer_payable_total_quote_minor <> NEW.total_minor + NEW.buyer_fee_quote_minor
      OR NEW.buyer_payable_total_quote_minor > 9007199254740991
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'party fee order quote does not match immutable policy arithmetic');
END;

CREATE TRIGGER trg_order_party_fee_quote_immutable
BEFORE UPDATE OF commission_policy_version, commission_transaction_type,
  buyer_fee_quote_minor, seller_fee_quote_minor, total_commission_quote_minor,
  buyer_payable_total_quote_minor
ON orders
WHEN
  NEW.commission_policy_version IS NOT OLD.commission_policy_version
  OR NEW.commission_transaction_type IS NOT OLD.commission_transaction_type
  OR NEW.buyer_fee_quote_minor IS NOT OLD.buyer_fee_quote_minor
  OR NEW.seller_fee_quote_minor IS NOT OLD.seller_fee_quote_minor
  OR NEW.total_commission_quote_minor IS NOT OLD.total_commission_quote_minor
  OR NEW.buyer_payable_total_quote_minor IS NOT OLD.buyer_payable_total_quote_minor
BEGIN
  SELECT RAISE(ABORT, 'party fee order quote snapshots are immutable');
END;

CREATE TRIGGER trg_party_fee_event_order_basis_immutable
BEFORE UPDATE OF total_minor, commission_basis_minor, currency ON orders
WHEN EXISTS (SELECT 1 FROM commission_party_fee_events WHERE order_id=OLD.id)
 AND (
   NEW.total_minor IS NOT OLD.total_minor
   OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
   OR NEW.currency IS NOT OLD.currency
 )
BEGIN
  SELECT RAISE(ABORT, 'party fee event order basis is immutable');
END;

CREATE TABLE commission_party_fee_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  gross_minor INTEGER NOT NULL CHECK (
    typeof(gross_minor)='integer' AND gross_minor BETWEEN 1 AND 9007199254740991
  ),
  currency TEXT NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('standard','auction')),
  policy_version TEXT NOT NULL CHECK (policy_version='party-fee-v1-standard-250bps-auction-1000bps'),
  total_rate_basis_points INTEGER NOT NULL,
  buyer_rate_basis_points INTEGER NOT NULL,
  seller_rate_basis_points INTEGER NOT NULL,
  total_commission_minor INTEGER NOT NULL CHECK (
    typeof(total_commission_minor)='integer' AND total_commission_minor BETWEEN 0 AND 9007199254740991
  ),
  buyer_fee_minor INTEGER NOT NULL CHECK (
    typeof(buyer_fee_minor)='integer' AND buyer_fee_minor BETWEEN 0 AND 9007199254740991
  ),
  seller_fee_minor INTEGER NOT NULL CHECK (
    typeof(seller_fee_minor)='integer' AND seller_fee_minor BETWEEN 0 AND 9007199254740991
  ),
  total_commission_tahawy TEXT NOT NULL CHECK (
    length(total_commission_tahawy)>0 AND total_commission_tahawy NOT GLOB '*[^0-9]*'
  ),
  buyer_fee_tahawy TEXT NOT NULL CHECK (
    length(buyer_fee_tahawy)>0 AND buyer_fee_tahawy NOT GLOB '*[^0-9]*'
  ),
  seller_fee_tahawy TEXT NOT NULL CHECK (
    length(seller_fee_tahawy)>0 AND seller_fee_tahawy NOT GLOB '*[^0-9]*'
  ),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (transaction_type='standard' AND total_rate_basis_points=250
      AND buyer_rate_basis_points=125 AND seller_rate_basis_points=125)
    OR
    (transaction_type='auction' AND total_rate_basis_points=1000
      AND buyer_rate_basis_points=500 AND seller_rate_basis_points=500)
  ),
  CHECK (
    total_commission_minor =
      CAST((gross_minor * total_rate_basis_points + 5000) / 10000 AS INTEGER)
  ),
  CHECK (
    seller_fee_minor = CAST(total_commission_minor / 2 AS INTEGER)
    AND buyer_fee_minor = total_commission_minor - seller_fee_minor
    AND buyer_fee_minor + seller_fee_minor = total_commission_minor
  )
);

CREATE INDEX idx_party_fee_events_type_status_created
  ON commission_party_fee_events(transaction_type,status,created_at);

CREATE TRIGGER trg_party_fee_event_matches_order_quote
BEFORE INSERT ON commission_party_fee_events
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.status='accepted'
    AND o.commission_policy_version=NEW.policy_version
    AND o.commission_transaction_type=NEW.transaction_type
    AND o.commission_basis_minor=NEW.gross_minor
    AND o.currency=NEW.currency
    AND o.total_commission_quote_minor=NEW.total_commission_minor
    AND o.buyer_fee_quote_minor=NEW.buyer_fee_minor
    AND o.seller_fee_quote_minor=NEW.seller_fee_minor
)
BEGIN
  SELECT RAISE(ABORT, 'party fee event must match the accepted order quote');
END;

CREATE TRIGGER trg_party_fee_events_financial_facts_immutable
BEFORE UPDATE ON commission_party_fee_events
BEGIN
  SELECT RAISE(ABORT, 'party fee event facts are immutable');
END;

CREATE TRIGGER trg_party_fee_events_no_delete
BEFORE DELETE ON commission_party_fee_events
BEGIN
  SELECT RAISE(ABORT, 'party fee events are append-only');
END;

-- Standard-sale internal allocation only. Auction events intentionally have no
-- allocation until a separate owner-approved auction accounting map exists.
CREATE TABLE commission_allocations_v2 (
  id TEXT PRIMARY KEY,
  fee_event_id TEXT NOT NULL UNIQUE REFERENCES commission_party_fee_events(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  gross_minor INTEGER NOT NULL CHECK (
    typeof(gross_minor)='integer' AND gross_minor BETWEEN 1 AND 9007199254740991
  ),
  commission_minor INTEGER NOT NULL CHECK (
    typeof(commission_minor)='integer' AND commission_minor BETWEEN 0 AND 9007199254740991
  ),
  project_share_minor INTEGER NOT NULL CHECK (project_share_minor>=0),
  referral_tree_share_minor INTEGER NOT NULL CHECK (referral_tree_share_minor>=0),
  transaction_referral_share_minor INTEGER NOT NULL CHECK (transaction_referral_share_minor>=0),
  referral_share_minor INTEGER NOT NULL CHECK (referral_share_minor>=0),
  association_pool_minor INTEGER NOT NULL CHECK (association_pool_minor>=0),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='commission-split-v2-50-20-20-10'),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    project_share_minor + referral_tree_share_minor
      + transaction_referral_share_minor + association_pool_minor = commission_minor
  ),
  CHECK (referral_share_minor = referral_tree_share_minor + transaction_referral_share_minor)
);

CREATE INDEX idx_commission_allocations_v2_status_created
  ON commission_allocations_v2(status,created_at);

CREATE TRIGGER trg_commission_allocations_v2_matches_standard_event
BEFORE INSERT ON commission_allocations_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_party_fee_events e
  WHERE e.id=NEW.fee_event_id
    AND e.order_id=NEW.order_id
    AND e.transaction_type='standard'
    AND e.status='held'
    AND e.gross_minor=NEW.gross_minor
    AND e.total_commission_minor=NEW.commission_minor
    AND e.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'v2 allocation requires its matching held standard party fee event');
END;

CREATE TRIGGER trg_commission_allocations_v2_fixed_split
BEFORE INSERT ON commission_allocations_v2
WHEN NOT EXISTS (
  WITH weights(component_order,weight) AS (
    VALUES (0,50),(1,20),(2,20),(3,10)
  ),
  parts AS (
    SELECT
      weights.component_order,
      CAST(NEW.commission_minor * weights.weight / 100 AS INTEGER) AS base_amount,
      (NEW.commission_minor * weights.weight) % 100 AS remainder,
      NEW.commission_minor AS commission_minor
    FROM weights
  ),
  ranked AS (
    SELECT
      component_order,
      base_amount,
      ROW_NUMBER() OVER (ORDER BY remainder DESC,component_order ASC) AS remainder_rank,
      commission_minor-SUM(base_amount) OVER () AS remainder_units
    FROM parts
  ),
  expected AS (
    SELECT
      MAX(CASE WHEN component_order=0 THEN base_amount+CASE WHEN remainder_rank<=remainder_units THEN 1 ELSE 0 END END) AS project_share,
      MAX(CASE WHEN component_order=1 THEN base_amount+CASE WHEN remainder_rank<=remainder_units THEN 1 ELSE 0 END END) AS tree_share,
      MAX(CASE WHEN component_order=2 THEN base_amount+CASE WHEN remainder_rank<=remainder_units THEN 1 ELSE 0 END END) AS transaction_share,
      MAX(CASE WHEN component_order=3 THEN base_amount+CASE WHEN remainder_rank<=remainder_units THEN 1 ELSE 0 END END) AS association_share
    FROM ranked
  )
  SELECT 1 FROM expected
  WHERE NEW.project_share_minor=expected.project_share
    AND NEW.referral_tree_share_minor=expected.tree_share
    AND NEW.transaction_referral_share_minor=expected.transaction_share
    AND NEW.referral_share_minor=expected.tree_share+expected.transaction_share
    AND NEW.association_pool_minor=expected.association_share
)
BEGIN
  SELECT RAISE(ABORT, 'v2 allocation does not match fixed 50/20/20/10 split');
END;

CREATE TRIGGER trg_commission_allocations_v2_financial_facts_immutable
BEFORE UPDATE ON commission_allocations_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 commission allocation facts are immutable');
END;

CREATE TRIGGER trg_commission_allocations_v2_no_delete
BEFORE DELETE ON commission_allocations_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 commission allocations are append-only');
END;
