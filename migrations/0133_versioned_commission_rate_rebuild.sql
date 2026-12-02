-- Replace the original 1% table-level CHECK with an immutable, versioned gross-rate snapshot.
-- Historical rows are copied as v1 (100 bp); new application writes must pass v2 (250 bp).
-- Split rule_version remains independent from commission_rate_rule_version.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE commission_allocations_rebuild (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL,
  gross_minor INTEGER NOT NULL CHECK (gross_minor >= 0),
  commission_minor INTEGER NOT NULL CHECK (commission_minor >= 0),
  commission_rate_rule_version TEXT NOT NULL DEFAULT 'commission-rate-v1-100bp'
    CHECK (commission_rate_rule_version IN ('commission-rate-v1-100bp','commission-rate-v2-250bp')),
  project_share_minor INTEGER NOT NULL CHECK (project_share_minor >= 0),
  referral_share_minor INTEGER NOT NULL CHECK (referral_share_minor >= 0),
  association_pool_minor INTEGER NOT NULL CHECK (association_pool_minor >= 0),
  referral_user_id TEXT REFERENCES users(id),
  rule_version TEXT NOT NULL DEFAULT 'commission-split-v1-50-40-10',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','eligible','held','payable','paid','cancelled','reversed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  referral_tree_share_minor INTEGER NOT NULL DEFAULT 0 CHECK (referral_tree_share_minor >= 0),
  transaction_referral_share_minor INTEGER NOT NULL DEFAULT 0 CHECK (transaction_referral_share_minor >= 0),
  commission_tahawy TEXT,
  project_share_tahawy TEXT,
  referral_tree_share_tahawy TEXT,
  transaction_referral_share_tahawy TEXT,
  association_share_tahawy TEXT,
  tahawy_rule_version TEXT,
  CHECK (project_share_minor + referral_share_minor + association_pool_minor = commission_minor),
  CHECK (
    (commission_rate_rule_version = 'commission-rate-v1-100bp'
      AND commission_minor = CAST((gross_minor + 50) / 100 AS INTEGER))
    OR
    (commission_rate_rule_version = 'commission-rate-v2-250bp'
      AND commission_minor = CAST((gross_minor * 250 + 5000) / 10000 AS INTEGER))
  )
);

INSERT INTO commission_allocations_rebuild (
  id, order_id, idempotency_key, currency, gross_minor, commission_minor,
  commission_rate_rule_version, project_share_minor, referral_share_minor,
  association_pool_minor, referral_user_id, rule_version, status, created_at,
  referral_tree_share_minor, transaction_referral_share_minor, commission_tahawy,
  project_share_tahawy, referral_tree_share_tahawy, transaction_referral_share_tahawy,
  association_share_tahawy, tahawy_rule_version
)
SELECT
  id, order_id, idempotency_key, currency, gross_minor, commission_minor,
  'commission-rate-v1-100bp', project_share_minor, referral_share_minor,
  association_pool_minor, referral_user_id, rule_version, status, created_at,
  referral_tree_share_minor, transaction_referral_share_minor, commission_tahawy,
  project_share_tahawy, referral_tree_share_tahawy, transaction_referral_share_tahawy,
  association_share_tahawy, tahawy_rule_version
FROM commission_allocations;

-- Orders triggers reference commission_allocations. SQLite validates those
-- references while DROP TABLE runs, so temporarily remove and immediately
-- restore the guards around this table rebuild. Later migrations may tighten
-- these guards, and 0321 rebinds them again after subsequent rebuild history.
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation_on_insert;
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation;
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_matching_buyer_paid_snapshot;
-- Detach all earlier order guards that query commission_allocations. D1's
-- SQLite engine reparses these dependencies while the referenced table drops.
DROP TRIGGER IF EXISTS trg_allocated_order_cannot_be_cancelled;
DROP TRIGGER IF EXISTS trg_allocated_order_financial_basis_immutable;
DROP TRIGGER IF EXISTS trg_allocated_order_attribution_immutable;
DROP TRIGGER IF EXISTS trg_order_commercial_snapshot_immutable;
DROP TRIGGER IF EXISTS trg_orders_merchant_gross_snapshot_immutable;

DROP TRIGGER IF EXISTS trg_association_reward_allocation_consistency_insert;
DROP TRIGGER IF EXISTS trg_association_reward_allocation_consistency_update;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_currency_matches;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_currency_matches;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_component_cap;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_component_cap;
DROP TRIGGER IF EXISTS trg_commission_component_accrual_matches_snapshot;
DROP TRIGGER IF EXISTS trg_budget_surplus_tahawy_currency_matches;
DROP TRIGGER IF EXISTS trg_association_reward_tahawy_allocation_matches;
DROP TRIGGER IF EXISTS trg_association_reward_tahawy_pool_context;
DROP TRIGGER IF EXISTS trg_association_reward_tahawy_aggregate_pool_cap;
DROP TRIGGER IF EXISTS trg_budget_surplus_tahawy_association_pool_cap;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_allocation_consistency;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_allocation_consistency;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_component_cap_update;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_component_cap_update;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_allocation_consistency_update;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_allocation_consistency_update;
DROP TRIGGER IF EXISTS trg_stockout_route_fulfilled_evidence_valid_insert;
DROP TRIGGER IF EXISTS trg_budget_surplus_currency_matches_allocation;
DROP TRIGGER IF EXISTS trg_budget_surplus_referral_cap;
DROP TRIGGER IF EXISTS trg_budget_surplus_association_cap;
DROP TRIGGER IF EXISTS trg_association_reward_pool_cap;
DROP TRIGGER IF EXISTS trg_association_reward_pool_cap_update;
DROP TRIGGER IF EXISTS trg_association_reserve_pool_cap;
DROP TRIGGER IF EXISTS trg_association_reserve_pool_cap_update;
DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_insert;
DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_update;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_insert;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_insert;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_update;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_update;
DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_insert;
DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_update;
DROP TRIGGER IF EXISTS trg_association_reward_eligibility_insert;
DROP TRIGGER IF EXISTS trg_association_reward_tahawy_eligibility_guard;
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_source_guard;
DROP TRIGGER IF EXISTS trg_commission_reserve_reclassification_valid_insert;
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_commit_guard;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_requires_reclassification;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_requires_reclassification;
DROP TRIGGER IF EXISTS trg_budget_surplus_referral_requires_reclassification;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_update_requires_reclassification;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_update_requires_reclassification;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_identity_immutable;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_identity_immutable;
DROP TABLE commission_allocations;
ALTER TABLE commission_allocations_rebuild RENAME TO commission_allocations;

CREATE TRIGGER trg_fulfilled_order_requires_commission_allocation_on_insert
BEFORE INSERT ON orders
WHEN NEW.status = 'fulfilled'
  AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a commission allocation');
END;

CREATE TRIGGER trg_fulfilled_order_requires_commission_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a commission allocation');
END;

-- Restore the pre-existing order guards with their exact historical semantics.
-- Rebind the merchant-gross guard too: its legacy initialization exception
-- queries commission_allocations, so it must not remain attached during DROP TABLE.
CREATE TRIGGER trg_orders_merchant_gross_snapshot_immutable
BEFORE UPDATE OF unit_price_minor,quantity,total_minor,commission_basis_minor,currency ON orders
WHEN (
  NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.currency IS NOT OLD.currency
) AND NOT (
  OLD.commission_snapshot_required=0
  AND NEW.commission_snapshot_required=OLD.commission_snapshot_required
  AND OLD.commission_basis_minor=0
  AND NEW.commission_basis_minor=OLD.total_minor
  AND NEW.unit_price_minor IS OLD.unit_price_minor
  AND NEW.quantity IS OLD.quantity
  AND NEW.total_minor IS OLD.total_minor
  AND NEW.currency IS OLD.currency
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations allocation
    WHERE allocation.order_id=OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'merchant-listed order gross and currency snapshots are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_allocation_consistency_insert
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward must match its allocation order and currency');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_allocation_consistency_update
BEFORE UPDATE OF allocation_id, order_id, currency ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward must match its allocation order and currency');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_currency_matches
BEFORE INSERT ON referral_tree_rewards
WHEN NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'referral tree reward currency must match allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_currency_matches
BEFORE INSERT ON transaction_referral_rewards
WHEN NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'transaction referral reward currency must match allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_component_cap
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=NEW.allocation_id),0)
 + NEW.amount_minor > COALESCE((
   SELECT referral_tree_share_minor FROM commission_allocations
   WHERE id=NEW.allocation_id AND rule_version='commission-split-v2-50-20-20-10'
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards exceed the fixed 20% tree component');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_component_cap
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=NEW.allocation_id),0)
 + NEW.amount_minor > COALESCE((
   SELECT transaction_referral_share_minor FROM commission_allocations
   WHERE id=NEW.allocation_id AND rule_version='commission-split-v2-50-20-20-10'
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards exceed the fixed 20% transaction component');
END;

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

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_currency_matches
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'TAHAWY surplus currency must match its allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_allocation_matches
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency AND a.rule_version=NEW.rule_version
    AND a.association_share_tahawy IS NOT NULL
)
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association reward must match a v2 allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_pool_context
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id = a.order_id
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
    AND a.rule_version = NEW.rule_version
    AND o.status = 'fulfilled'
    AND o.currency = NEW.currency
    AND a.association_share_tahawy IS NOT NULL
    AND length(a.association_share_tahawy) > 0
    AND a.association_share_tahawy NOT GLOB '*[^0-9]*'
    AND (a.association_share_tahawy = '0' OR a.association_share_tahawy NOT GLOB '0*')
    AND NEW.amount_tahawy NOT GLOB '*[^0-9]*'
    AND NEW.amount_tahawy <> '0'
    AND NEW.amount_tahawy NOT GLOB '0*'
    AND a.association_share_tahawy <> '0'
    AND (
      length(a.association_share_tahawy) > length(NEW.amount_tahawy)
      OR (
        length(a.association_share_tahawy) = length(NEW.amount_tahawy)
        AND a.association_share_tahawy >= NEW.amount_tahawy
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward must fit the fulfilled order allocation pool');
END;

CREATE TRIGGER trg_association_reward_tahawy_aggregate_pool_cap
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.association_share_tahawy IS NOT NULL
    AND (
      WITH RECURSIVE
      items AS (
        SELECT row_number() OVER (ORDER BY source_type, source_id) AS rn, amount
        FROM (
          SELECT 1 AS source_type, id AS source_id, amount_tahawy AS amount
          FROM association_reward_tahawy WHERE allocation_id = NEW.allocation_id
          UNION ALL SELECT 1, NEW.id, NEW.amount_tahawy
          UNION ALL
          SELECT 2, id, amount_tahawy FROM budget_surplus_tahawy_entries
          WHERE allocation_id = NEW.allocation_id AND component_key = 'association'
        )
      ),
      sum_state(rn, digit_pos, sum_text, carry, partial_text) AS (
        SELECT 1, 1, '0', 0, '' WHERE EXISTS (SELECT 1 FROM items)
        UNION ALL
        SELECT
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.rn + 1 ELSE s.rn END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 1 ELSE s.digit_pos + 1 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.partial_text ELSE s.sum_text END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 0 ELSE (
            CAST(COALESCE(NULLIF(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + CAST(COALESCE(NULLIF(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + s.carry) / 10 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN '' ELSE CAST((
            CAST(COALESCE(NULLIF(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + CAST(COALESCE(NULLIF(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + s.carry) % 10 AS TEXT) || s.partial_text END
        FROM sum_state s JOIN items i ON i.rn = s.rn
      )
      SELECT 1 FROM sum_state
      WHERE rn = (SELECT count(*) + 1 FROM items)
        AND digit_pos = 1 AND carry = 0 AND partial_text = ''
        AND (length(sum_text) > length(a.association_share_tahawy)
          OR (length(sum_text) = length(a.association_share_tahawy) AND sum_text > a.association_share_tahawy))
    )
)
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association rewards and surplus exceed the allocation pool'); END;

CREATE TRIGGER trg_budget_surplus_tahawy_association_pool_cap
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NEW.component_key = 'association'
 AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.association_share_tahawy IS NOT NULL
    AND (
      WITH RECURSIVE
      items AS (
        SELECT row_number() OVER (ORDER BY source_type, source_id) AS rn, amount
        FROM (
          SELECT 1 AS source_type, id AS source_id, amount_tahawy AS amount
          FROM association_reward_tahawy WHERE allocation_id = NEW.allocation_id
          UNION ALL
          SELECT 2, id, amount_tahawy FROM budget_surplus_tahawy_entries
          WHERE allocation_id = NEW.allocation_id AND component_key = 'association'
          UNION ALL SELECT 2, NEW.id, NEW.amount_tahawy
        )
      ),
      sum_state(rn, digit_pos, sum_text, carry, partial_text) AS (
        SELECT 1, 1, '0', 0, '' WHERE EXISTS (SELECT 1 FROM items)
        UNION ALL
        SELECT
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.rn + 1 ELSE s.rn END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 1 ELSE s.digit_pos + 1 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.partial_text ELSE s.sum_text END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 0 ELSE (
            CAST(COALESCE(NULLIF(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + CAST(COALESCE(NULLIF(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + s.carry) / 10 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN '' ELSE CAST((
            CAST(COALESCE(NULLIF(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + CAST(COALESCE(NULLIF(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
            + s.carry) % 10 AS TEXT) || s.partial_text END
        FROM sum_state s JOIN items i ON i.rn = s.rn
      )
      SELECT 1 FROM sum_state
      WHERE rn = (SELECT count(*) + 1 FROM items)
        AND digit_pos = 1 AND carry = 0 AND partial_text = ''
        AND (length(sum_text) > length(a.association_share_tahawy)
          OR (length(sum_text) = length(a.association_share_tahawy) AND sum_text > a.association_share_tahawy))
    )
 )
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association rewards and surplus exceed the allocation pool'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_allocation_consistency
BEFORE INSERT ON referral_tree_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.allocation_id
    AND allocation.order_id = NEW.order_id
    AND allocation.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward must match its allocation order and currency');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_allocation_consistency
BEFORE INSERT ON transaction_referral_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.allocation_id
    AND allocation.order_id = NEW.order_id
    AND allocation.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward must match its allocation order and currency');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_component_cap_update
BEFORE UPDATE OF amount_minor, allocation_id ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(amount_minor)
  FROM referral_tree_rewards
  WHERE allocation_id=NEW.allocation_id AND id<>OLD.id
),0) + NEW.amount_minor > COALESCE((
  SELECT referral_tree_share_minor
  FROM commission_allocations
  WHERE id=NEW.allocation_id
    AND rule_version='commission-split-v2-50-20-20-10'
),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards exceed the fixed 20% tree component');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_component_cap_update
BEFORE UPDATE OF amount_minor, allocation_id ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(amount_minor)
  FROM transaction_referral_rewards
  WHERE allocation_id=NEW.allocation_id AND id<>OLD.id
),0) + NEW.amount_minor > COALESCE((
  SELECT transaction_referral_share_minor
  FROM commission_allocations
  WHERE id=NEW.allocation_id
    AND rule_version='commission-split-v2-50-20-20-10'
),-1)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards exceed the fixed 20% transaction component');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_allocation_consistency_update
BEFORE UPDATE OF allocation_id, order_id, currency ON referral_tree_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.allocation_id
    AND allocation.order_id = NEW.order_id
    AND allocation.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward must match its allocation order and currency');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_allocation_consistency_update
BEFORE UPDATE OF allocation_id, order_id, currency ON transaction_referral_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.allocation_id
    AND allocation.order_id = NEW.order_id
    AND allocation.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward must match its allocation order and currency');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_valid_insert
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_order_intents i
  JOIN stockout_referral_routes r ON r.id = i.route_id
  JOIN orders o ON o.id = i.order_id
  JOIN commission_allocations a ON a.order_id = o.id
  JOIN products p ON p.id = o.product_id
  JOIN canonical_product_identities c ON c.id = i.canonical_product_id
  WHERE i.id = NEW.route_intent_id
    AND i.route_id = NEW.route_id
    AND i.order_id = NEW.order_id
    AND r.id = NEW.route_id
    AND o.status = 'fulfilled'
    AND o.product_id = i.receiving_product_id
    AND o.merchant_id = i.receiving_merchant_id
    AND o.canonical_product_id = i.canonical_product_id
    AND a.id = NEW.allocation_id
    AND a.order_id = o.id
    AND p.owner_id = i.receiving_merchant_id
    AND p.canonical_product_id = i.canonical_product_id
    AND c.verification_status = 'verified'
    AND NEW.canonical_product_id = i.canonical_product_id
    AND NEW.receiving_product_id = i.receiving_product_id
    AND NEW.receiving_merchant_id = i.receiving_merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence requires matching fulfilled order and allocation');
END;

CREATE TRIGGER trg_budget_surplus_currency_matches_allocation
BEFORE INSERT ON budget_surplus_entries
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus entry currency must match its commission allocation');
END;

CREATE TRIGGER trg_budget_surplus_association_cap
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='association'
 AND COALESCE((
   SELECT SUM(r.amount_minor) FROM association_pool_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(cr.amount_minor) FROM commission_reserves cr
   WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'
 ),0)
 + COALESCE((
   SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
   WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'
 ),0)
 + NEW.amount_minor
 > COALESCE((
   SELECT a.association_pool_minor FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus Association amount exceeds remaining Association pool');
END;

CREATE TRIGGER trg_association_reward_pool_cap
BEFORE INSERT ON association_pool_rewards
WHEN COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reward exceeds remaining association pool'); END;

CREATE TRIGGER trg_association_reward_pool_cap_update
BEFORE UPDATE OF allocation_id, amount_minor ON association_pool_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor)
  FROM association_pool_rewards r
  WHERE r.allocation_id = NEW.allocation_id
    AND r.id <> OLD.id
), 0)
+ COALESCE((
  SELECT SUM(cr.amount_minor)
  FROM commission_reserves cr
  WHERE cr.allocation_id = NEW.allocation_id
    AND cr.bucket_key = 'association'
), 0)
+ COALESCE((
  SELECT SUM(bs.amount_minor)
  FROM budget_surplus_entries bs
  WHERE bs.allocation_id = NEW.allocation_id
    AND bs.bucket_key = 'association'
), 0)
+ NEW.amount_minor
> COALESCE((
  SELECT a.association_pool_minor
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
), -1)
BEGIN
  SELECT RAISE(ABORT, 'association reward exceeds remaining association pool');
END;

CREATE TRIGGER trg_association_reserve_pool_cap
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='association'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reserve exceeds remaining association pool'); END;

CREATE TRIGGER trg_association_reserve_pool_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN NEW.bucket_key='association'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association' AND cr.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reserve exceeds remaining association pool'); END;

CREATE TRIGGER trg_commission_reserve_bucket_cap_insert
BEFORE INSERT ON commission_reserves
WHEN COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key=NEW.bucket_key),0)
 + CASE WHEN NEW.bucket_key='referral' THEN COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0) ELSE 0 END
 + NEW.amount_minor > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;

CREATE TRIGGER trg_commission_reserve_bucket_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key=NEW.bucket_key AND id<>OLD.id),0)
 + CASE WHEN NEW.bucket_key='referral' THEN COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0) ELSE 0 END
 + NEW.amount_minor > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;

CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_insert
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral' AND cr.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

CREATE TRIGGER trg_association_reward_eligibility_insert
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id = a.order_id
  JOIN merchant_association_memberships m
    ON m.merchant_id = NEW.merchant_id
   AND m.status = 'active'
  JOIN products p
    ON p.id = NEW.matched_product_id
   AND p.owner_id = NEW.merchant_id
   AND p.canonical_product_id = o.canonical_product_id
   AND p.status = 'active'
   AND p.deleted_at IS NULL
  JOIN canonical_product_identities c
    ON c.id = p.canonical_product_id
   AND c.verification_status = 'verified'
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
    AND o.status = 'fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id IS NOT NEW.merchant_id
)
AND (
  SELECT COUNT(*)
  FROM orders completed
  JOIN products p ON p.id = NEW.matched_product_id
  WHERE completed.merchant_id = NEW.merchant_id
    AND completed.status = 'fulfilled'
    AND completed.canonical_product_id = p.canonical_product_id
) < 3
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires three fulfilled sales of the exact canonical product');
END;

CREATE TRIGGER trg_association_reward_tahawy_eligibility_guard
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1
  FROM merchant_association_memberships m
  JOIN products p ON p.owner_id = m.merchant_id
  JOIN canonical_product_identities c ON c.id = p.canonical_product_id
  JOIN orders o ON o.id = NEW.order_id
  WHERE m.merchant_id = NEW.merchant_id
    AND m.status = 'active'
    AND p.id = NEW.matched_product_id
    AND p.canonical_product_id = o.canonical_product_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND c.verification_status = 'verified'
    AND o.status = 'fulfilled'
    AND o.canonical_product_id IS NOT NULL
    AND o.merchant_id IS NOT NEW.merchant_id
    AND EXISTS (
      SELECT 1 FROM commission_allocations a
      WHERE a.id = NEW.allocation_id
        AND a.order_id = NEW.order_id
        AND a.currency = NEW.currency
    )
)
AND (
  SELECT COUNT(*)
  FROM orders completed
  JOIN products p ON p.id = NEW.matched_product_id
  WHERE completed.merchant_id = NEW.merchant_id
    AND completed.status = 'fulfilled'
    AND completed.canonical_product_id = p.canonical_product_id
) < 3
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires three fulfilled sales of the exact canonical product');
END;

CREATE TRIGGER trg_commission_referral_settlement_source_guard
BEFORE INSERT ON commission_referral_settlements
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN commission_reserves r
    ON r.id=NEW.reserve_id
   AND r.allocation_id=a.id
   AND r.bucket_key='referral'
   AND r.reason='held_for_review'
   AND r.status='reserved'
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND o.status='fulfilled'
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.currency=NEW.currency
    AND r.amount_minor=a.referral_share_minor
    AND a.referral_tree_share_minor+a.transaction_referral_share_minor=a.referral_share_minor
    AND NEW.status='preparing'
    AND NEW.committed_at IS NULL
    AND length(trim(NEW.idempotency_key))>0
    AND length(trim(NEW.attribution_snapshot))>0
)
BEGIN
  SELECT RAISE(ABORT, 'referral settlement requires a fulfilled v2 allocation and its full held reserve');
END;

CREATE TRIGGER trg_commission_reserve_reclassification_valid_insert
BEFORE INSERT ON commission_reserve_reclassifications
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  JOIN commission_allocations a ON a.id=s.allocation_id
  JOIN commission_reserves r ON r.id=s.reserve_id
  WHERE s.id=NEW.settlement_id
    AND s.status='preparing'
    AND s.allocation_id=NEW.allocation_id
    AND s.reserve_id=NEW.reserve_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.currency=NEW.currency
    AND r.allocation_id=NEW.allocation_id
    AND r.bucket_key='referral'
    AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND length(trim(NEW.idempotency_key))>0
    AND typeof(NEW.amount_minor)='integer'
    AND NEW.amount_minor>0
    AND NEW.amount_minor<=9007199254740991
    AND length(trim(NEW.destination_id))>0
    AND (
      (NEW.component_key='referral_tree' AND NEW.destination_kind IN ('referral_tree_reward','budget_surplus'))
      OR (NEW.component_key='transaction_referral' AND NEW.destination_kind IN ('transaction_referral_reward','budget_surplus'))
    )
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.reserve_id=NEW.reserve_id
    ),0)+NEW.amount_minor<=r.amount_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.allocation_id=NEW.allocation_id AND x.component_key=NEW.component_key
    ),0)+NEW.amount_minor<=CASE NEW.component_key
      WHEN 'referral_tree' THEN a.referral_tree_share_minor
      WHEN 'transaction_referral' THEN a.transaction_referral_share_minor
    END
    AND NOT (
      (NEW.destination_kind='referral_tree_reward' AND EXISTS (SELECT 1 FROM referral_tree_rewards d WHERE d.id=NEW.destination_id))
      OR (NEW.destination_kind='transaction_referral_reward' AND EXISTS (SELECT 1 FROM transaction_referral_rewards d WHERE d.id=NEW.destination_id))
      OR (NEW.destination_kind='budget_surplus' AND EXISTS (SELECT 1 FROM budget_surplus_entries d WHERE d.id=NEW.destination_id))
    )
)
BEGIN
  SELECT RAISE(ABORT, 'referral reserve reclassification source, component cap, or destination identity is invalid');
END;

CREATE TRIGGER trg_commission_referral_settlement_commit_guard
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
 AND NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN commission_reserves r ON r.id=NEW.reserve_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND o.status='fulfilled'
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.currency=NEW.currency
    AND r.allocation_id=a.id
    AND r.bucket_key='referral'
    AND r.reason='held_for_review'
    AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id AND x.component_key='referral_tree'
    ),0)=a.referral_tree_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id AND x.component_key='transaction_referral'
    ),0)=a.transaction_referral_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id
    ),0)=r.amount_minor
    AND NOT EXISTS (
      SELECT 1 FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id AND (
        (x.destination_kind='referral_tree_reward' AND NOT EXISTS (
          SELECT 1 FROM referral_tree_rewards d
          WHERE d.id=x.destination_id AND d.allocation_id=NEW.allocation_id
            AND d.order_id=NEW.order_id AND d.amount_minor=x.amount_minor
            AND d.currency=NEW.currency AND d.status='held'
        ))
        OR (x.destination_kind='transaction_referral_reward' AND NOT EXISTS (
          SELECT 1 FROM transaction_referral_rewards d
          WHERE d.id=x.destination_id AND d.allocation_id=NEW.allocation_id
            AND d.order_id=NEW.order_id AND d.amount_minor=x.amount_minor
            AND d.currency=NEW.currency AND d.status='held'
        ))
        OR (x.destination_kind='budget_surplus' AND NOT EXISTS (
          SELECT 1 FROM budget_surplus_entries d
          WHERE d.id=x.destination_id AND d.allocation_id=NEW.allocation_id
            AND d.bucket_key='referral' AND d.currency=NEW.currency
            AND d.reason IN ('no_referral_attribution','referral_minor_unit_remainder')
            AND d.amount_minor=(
              SELECT SUM(x2.amount_minor) FROM commission_reserve_reclassifications x2
              WHERE x2.settlement_id=NEW.id AND x2.destination_kind='budget_surplus'
                AND x2.destination_id=x.destination_id
            )
        ))
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM referral_tree_rewards d
      WHERE d.allocation_id=NEW.allocation_id
        AND NOT EXISTS (
          SELECT 1 FROM commission_reserve_reclassifications x
          WHERE x.settlement_id=NEW.id AND x.destination_kind='referral_tree_reward'
            AND x.destination_id=d.id
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM transaction_referral_rewards d
      WHERE d.allocation_id=NEW.allocation_id
        AND NOT EXISTS (
          SELECT 1 FROM commission_reserve_reclassifications x
          WHERE x.settlement_id=NEW.id AND x.destination_kind='transaction_referral_reward'
            AND x.destination_id=d.id
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM budget_surplus_entries d
      WHERE d.allocation_id=NEW.allocation_id AND d.bucket_key='referral'
        AND NOT EXISTS (
          SELECT 1 FROM commission_reserve_reclassifications x
          WHERE x.settlement_id=NEW.id AND x.destination_kind='budget_surplus'
            AND x.destination_id=d.id
        )
    )
    AND COALESCE((SELECT SUM(d.amount_minor) FROM referral_tree_rewards d WHERE d.allocation_id=NEW.allocation_id),0)
      + COALESCE((SELECT SUM(d.amount_minor) FROM transaction_referral_rewards d WHERE d.allocation_id=NEW.allocation_id),0)
      + COALESCE((SELECT SUM(d.amount_minor) FROM budget_surplus_entries d WHERE d.allocation_id=NEW.allocation_id AND d.bucket_key='referral'),0)
      = a.referral_share_minor
 )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement requires complete conserved held destinations');
END;

CREATE TRIGGER trg_referral_tree_reward_requires_reclassification
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='referral_tree_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='referral_tree'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 referral tree reward requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_transaction_referral_reward_requires_reclassification
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 transaction referral reward requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_budget_surplus_referral_requires_reclassification
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral'
 AND EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
 )
 AND COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='budget_surplus'
     AND rc.destination_id=NEW.id
     AND rc.currency=NEW.currency
 ),0)<>NEW.amount_minor
BEGIN
  SELECT RAISE(ABORT, 'held v2 referral surplus requires exact reserve reclassification');
END;

CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_insert
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='referral_tree_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM referral_tree_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='transaction_referral_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM transaction_referral_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_budget_surplus_referral_cap
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
   FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
 ),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='budget_surplus'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus referral amount exceeds unallocated referral share');
END;

CREATE TRIGGER trg_referral_tree_reward_update_requires_reclassification
BEFORE UPDATE OF allocation_id, order_id, amount_minor, currency ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='referral_tree_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='referral_tree'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 referral tree reward update requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_transaction_referral_reward_update_requires_reclassification
BEFORE UPDATE OF allocation_id, order_id, amount_minor, currency ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 transaction referral reward update requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_referral_tree_reward_identity_immutable
BEFORE UPDATE OF allocation_id, order_id, currency ON referral_tree_rewards
WHEN (NEW.allocation_id IS NOT OLD.allocation_id
   OR NEW.order_id IS NOT OLD.order_id
   OR NEW.currency IS NOT OLD.currency)
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree reward attribution is immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_identity_immutable
BEFORE UPDATE OF allocation_id, order_id, currency ON transaction_referral_rewards
WHEN (NEW.allocation_id IS NOT OLD.allocation_id
   OR NEW.order_id IS NOT OLD.order_id
   OR NEW.currency IS NOT OLD.currency)
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id, NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral reward attribution is immutable');
END;

CREATE TRIGGER trg_allocated_order_financial_basis_immutable
BEFORE UPDATE OF total_minor, commission_basis_minor, currency ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
AND (
  NEW.total_minor <> OLD.total_minor
  OR NEW.commission_basis_minor <> OLD.commission_basis_minor
  OR NEW.currency <> OLD.currency
)
BEGIN
  SELECT RAISE(ABORT, 'allocated order financial basis is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_allocated_order_attribution_immutable
BEFORE UPDATE OF product_id, merchant_id, quantity, unit_price_minor, total_minor, currency, commission_basis_minor, canonical_product_id, referral_code ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
  AND (
    NEW.product_id IS NOT OLD.product_id
    OR NEW.merchant_id IS NOT OLD.merchant_id
    OR NEW.quantity IS NOT OLD.quantity
    OR NEW.unit_price_minor IS NOT OLD.unit_price_minor
    OR NEW.total_minor IS NOT OLD.total_minor
    OR NEW.currency IS NOT OLD.currency
    OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
    OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
    OR NEW.referral_code IS NOT OLD.referral_code
  )
BEGIN
  SELECT RAISE(ABORT, 'allocated order attribution is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_allocated_order_cannot_be_cancelled
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'cancelled'
  AND OLD.status <> 'cancelled'
  AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'an order with a commission allocation cannot be cancelled');
END;

CREATE TRIGGER trg_order_commercial_snapshot_immutable
BEFORE UPDATE OF
  product_id,
  merchant_id,
  quantity,
  unit_price_minor,
  total_minor,
  currency,
  commission_basis_minor,
  canonical_product_id,
  referral_code
ON orders
WHEN (
  NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.referral_code IS NOT OLD.referral_code
)
AND NOT (
  OLD.commission_basis_minor = 0
  AND NEW.commission_basis_minor = OLD.total_minor
  AND NEW.product_id IS OLD.product_id
  AND NEW.merchant_id IS OLD.merchant_id
  AND NEW.quantity IS OLD.quantity
  AND NEW.unit_price_minor IS OLD.unit_price_minor
  AND NEW.total_minor IS OLD.total_minor
  AND NEW.currency IS OLD.currency
  AND NEW.canonical_product_id IS OLD.canonical_product_id
  AND NEW.referral_code IS OLD.referral_code
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations
    WHERE order_id = OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'order commercial snapshot is immutable');
END;

CREATE INDEX idx_commission_allocations_status_created
  ON commission_allocations(status, created_at);

CREATE TRIGGER trg_commission_allocations_financial_facts_immutable
BEFORE UPDATE OF order_id, idempotency_key, currency, gross_minor, commission_minor,
  commission_rate_rule_version, project_share_minor, referral_share_minor,
  association_pool_minor, referral_user_id, rule_version, created_at
ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocation financial facts are immutable');
END;

CREATE TRIGGER trg_commission_allocations_no_delete
BEFORE DELETE ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot be deleted; use compensating entries');
END;

CREATE TRIGGER trg_commission_allocations_no_payout_insert
BEFORE INSERT ON commission_allocations
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'commission settlement is disabled until verified attribution and payout controls exist');
END;

CREATE TRIGGER trg_commission_allocations_no_payout_update
BEFORE UPDATE OF status ON commission_allocations
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'commission settlement is disabled until verified attribution and payout controls exist');
END;

CREATE TRIGGER trg_commission_allocation_matches_accepted_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND status = 'accepted'
    AND commission_basis_minor = NEW.gross_minor
    AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation basis mismatch');
END;

CREATE TRIGGER trg_commission_allocations_identity_and_financial_facts_immutable_v2
BEFORE UPDATE OF id, order_id, idempotency_key, currency, gross_minor, commission_minor,
  commission_rate_rule_version, project_share_minor, referral_share_minor,
  association_pool_minor, referral_user_id, rule_version, created_at
ON commission_allocations
WHEN NEW.id IS NOT OLD.id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.currency IS NOT OLD.currency
  OR NEW.gross_minor IS NOT OLD.gross_minor
  OR NEW.commission_minor IS NOT OLD.commission_minor
  OR NEW.commission_rate_rule_version IS NOT OLD.commission_rate_rule_version
  OR NEW.project_share_minor IS NOT OLD.project_share_minor
  OR NEW.referral_share_minor IS NOT OLD.referral_share_minor
  OR NEW.association_pool_minor IS NOT OLD.association_pool_minor
  OR NEW.referral_user_id IS NOT OLD.referral_user_id
  OR NEW.rule_version IS NOT OLD.rule_version
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'commission allocation financial facts are immutable');
END;

CREATE TRIGGER trg_commission_allocations_terminal_status_immutable
BEFORE UPDATE OF status ON commission_allocations
WHEN OLD.status IN ('cancelled', 'reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocation terminal status is immutable');
END;

CREATE TRIGGER trg_commission_allocations_no_terminal_insert
BEFORE INSERT ON commission_allocations
WHEN NEW.status IN ('cancelled', 'reversed')
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot be created in a terminal status');
END;

CREATE TRIGGER trg_commission_allocation_split_rule
BEFORE INSERT ON commission_allocations
WHEN
  (
    NEW.rule_version = 'commission-split-v1-50-40-10'
    AND (
      NEW.project_share_minor <>
        CAST(NEW.commission_minor * 50 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (1, 3, 5) THEN 1 ELSE 0 END
      OR NEW.referral_share_minor <>
        CAST(NEW.commission_minor * 40 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (2, 4, 7, 9) THEN 1 ELSE 0 END
      OR NEW.association_pool_minor <>
        CAST(NEW.commission_minor * 10 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (6, 7, 8, 9) THEN 1 ELSE 0 END
    )
  )
  OR
  (
    NEW.rule_version = 'commission-split-v2-50-20-20-10'
    AND NOT EXISTS (
      WITH weights(component_order, weight) AS (
        VALUES (0, 50), (1, 20), (2, 20), (3, 10)
      ),
      parts AS (
        SELECT
          weights.component_order,
          weights.weight,
          CAST(NEW.commission_minor * weights.weight / 100 AS INTEGER) AS base_amount,
          (NEW.commission_minor * weights.weight) % 100 AS remainder,
          NEW.commission_minor AS commission_minor
        FROM weights
      ),
      ranked AS (
        SELECT
          component_order,
          base_amount,
          ROW_NUMBER() OVER (ORDER BY remainder DESC, component_order ASC) AS remainder_rank,
          commission_minor - SUM(base_amount) OVER () AS remainder_units
        FROM parts
      ),
      expected AS (
        SELECT
          MAX(CASE WHEN component_order = 0 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS project_share,
          MAX(CASE WHEN component_order = 1 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS tree_share,
          MAX(CASE WHEN component_order = 2 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS transaction_share,
          MAX(CASE WHEN component_order = 3 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS association_share
        FROM ranked
      )
      SELECT 1 FROM expected
      WHERE NEW.project_share_minor = expected.project_share
        AND NEW.referral_tree_share_minor = expected.tree_share
        AND NEW.transaction_referral_share_minor = expected.transaction_share
        AND NEW.referral_share_minor = expected.tree_share + expected.transaction_share
        AND NEW.association_pool_minor = expected.association_share
    )
  )
  OR NEW.rule_version NOT IN (
    'commission-split-v1-50-40-10',
    'commission-split-v2-50-20-20-10'
  )
BEGIN
  SELECT RAISE(ABORT, 'commission allocation does not match its versioned fixed split');
END;

CREATE TRIGGER trg_commission_allocations_new_rows_require_current_policy
BEFORE INSERT ON commission_allocations
WHEN NEW.rule_version <> 'commission-split-v2-50-20-20-10'
BEGIN
  SELECT RAISE(ABORT, 'new commission allocations must use the approved 250bp 50/20/20/10 policy');
END;

CREATE TRIGGER trg_commission_v2_split_requires_250bp_rate
BEFORE INSERT ON commission_allocations
WHEN NEW.rule_version = 'commission-split-v2-50-20-20-10'
  AND NEW.commission_rate_rule_version <> 'commission-rate-v2-250bp'
BEGIN
  SELECT RAISE(ABORT, 'the active 50/20/20/10 split requires the 250bp commission rate');
END;

CREATE TRIGGER trg_commission_allocations_currency_code_insert
BEFORE INSERT ON commission_allocations
WHEN length(NEW.currency) <> 3 OR NEW.currency GLOB '*[^A-Z]*'
BEGIN
  SELECT RAISE(ABORT, 'currency must be a three-letter uppercase code');
END;

CREATE TRIGGER trg_commission_allocations_minor_amount_safe_insert
BEFORE INSERT ON commission_allocations
WHEN typeof(NEW.gross_minor) <> 'integer'
  OR NEW.gross_minor < 0 OR NEW.gross_minor > 9007199254740991
  OR typeof(NEW.commission_minor) <> 'integer'
  OR NEW.commission_minor < 0 OR NEW.commission_minor > 9007199254740991
  OR typeof(NEW.project_share_minor) <> 'integer'
  OR NEW.project_share_minor < 0 OR NEW.project_share_minor > 9007199254740991
  OR typeof(NEW.referral_share_minor) <> 'integer'
  OR NEW.referral_share_minor < 0 OR NEW.referral_share_minor > 9007199254740991
  OR typeof(NEW.association_pool_minor) <> 'integer'
  OR NEW.association_pool_minor < 0 OR NEW.association_pool_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'commission allocation amounts must be exact safe integers in minor units');
END;

CREATE TRIGGER trg_commission_v2_referral_components_match
BEFORE INSERT ON commission_allocations
WHEN NEW.rule_version = 'commission-split-v2-50-20-20-10'
 AND NEW.referral_tree_share_minor + NEW.transaction_referral_share_minor <> NEW.referral_share_minor
BEGIN
  SELECT RAISE(ABORT, '50/20/20/10 referral subcomponents must sum to aggregate referral share');
END;

CREATE TRIGGER trg_commission_v2_referral_components_immutable
BEFORE UPDATE OF referral_tree_share_minor, transaction_referral_share_minor,
  commission_tahawy, project_share_tahawy, referral_tree_share_tahawy,
  transaction_referral_share_tahawy, association_share_tahawy, tahawy_rule_version
ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission subcomponents and TAHAWY snapshots are immutable');
END;

CREATE TRIGGER trg_commission_allocations_amounts_exact_safe_integers
BEFORE INSERT ON commission_allocations
WHEN typeof(NEW.gross_minor) <> 'integer'
  OR typeof(NEW.commission_minor) <> 'integer'
  OR typeof(NEW.project_share_minor) <> 'integer'
  OR typeof(NEW.referral_share_minor) <> 'integer'
  OR typeof(NEW.association_pool_minor) <> 'integer'
  OR typeof(NEW.referral_tree_share_minor) <> 'integer'
  OR typeof(NEW.transaction_referral_share_minor) <> 'integer'
  OR NEW.gross_minor <= 0
  OR NEW.gross_minor > 9007199254740991
  OR NEW.commission_minor < 0
  OR NEW.commission_minor > 9007199254740991
  OR NEW.project_share_minor < 0
  OR NEW.project_share_minor > 9007199254740991
  OR NEW.referral_share_minor < 0
  OR NEW.referral_share_minor > 9007199254740991
  OR NEW.association_pool_minor < 0
  OR NEW.association_pool_minor > 9007199254740991
  OR NEW.referral_tree_share_minor < 0
  OR NEW.referral_tree_share_minor > 9007199254740991
  OR NEW.transaction_referral_share_minor < 0
  OR NEW.transaction_referral_share_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'commission allocation amounts must be exact safe integer minor-unit amounts');
END;

CREATE TRIGGER trg_commission_allocations_referral_components_immutable
BEFORE UPDATE OF referral_tree_share_minor, transaction_referral_share_minor ON commission_allocations
WHEN NEW.referral_tree_share_minor IS NOT OLD.referral_tree_share_minor
  OR NEW.transaction_referral_share_minor IS NOT OLD.transaction_referral_share_minor
BEGIN
  SELECT RAISE(ABORT, 'commission allocation referral components are immutable');
END;

PRAGMA foreign_key_check;
PRAGMA defer_foreign_keys = OFF;


-- Preserve legacy payout-state guards across the allocation-table rebuild.
CREATE TRIGGER trg_commission_allocations_no_unreviewed_payout
BEFORE UPDATE OF status ON commission_allocations
WHEN NEW.status IN ('payable', 'paid') AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot become payable or paid before reviewed payout controls exist');
END;

CREATE TRIGGER trg_commission_allocations_legacy_payout_status_immutable
BEFORE UPDATE OF status ON commission_allocations
WHEN OLD.status IN ('payable', 'paid') AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocation payout status is immutable until reviewed payout controls exist');
END;

CREATE TRIGGER trg_commission_allocations_no_direct_payout_insert
BEFORE INSERT ON commission_allocations
WHEN NEW.status IN ('payable', 'paid')
BEGIN
  SELECT RAISE(ABORT, 'commission allocations must be created pending and paid only through reviewed payout controls');
END;

CREATE TRIGGER trg_commission_allocations_no_unreviewed_reconciliation_update
BEFORE UPDATE OF status ON commission_allocations
WHEN NEW.status IN ('cancelled', 'reversed')
  AND OLD.status NOT IN ('cancelled', 'reversed')
  AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot be cancelled or reversed before reviewed reconciliation controls exist');
END;
