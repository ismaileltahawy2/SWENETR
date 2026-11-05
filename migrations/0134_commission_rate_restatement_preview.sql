-- Append-only preview ledger for the owner-approved retroactive 1% -> 2.5% commission delta.
-- This migration creates no receivables, collections, payouts, or balance movements.
-- Historical commission_allocations remain the immutable source of truth.

CREATE TABLE commission_rate_restatement_previews (
  id TEXT PRIMARY KEY,
  source_allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  source_order_id TEXT NOT NULL REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  source_rate_rule_version TEXT NOT NULL
    CHECK (source_rate_rule_version = 'commission-rate-v1-100bp'),
  target_rate_rule_version TEXT NOT NULL
    CHECK (target_rate_rule_version = 'commission-rate-v2-250bp'),
  source_split_rule_version TEXT NOT NULL
    CHECK (source_split_rule_version = 'commission-split-v1-50-40-10'),
  target_split_rule_version TEXT NOT NULL
    CHECK (target_split_rule_version = 'commission-split-v2-50-20-20-10'),
  currency TEXT NOT NULL
    CHECK (length(currency) = 3 AND currency NOT GLOB '*[^A-Z]*'),
  gross_minor INTEGER NOT NULL
    CHECK (typeof(gross_minor) = 'integer' AND gross_minor > 0 AND gross_minor <= 9007199254740991),
  source_commission_minor INTEGER NOT NULL
    CHECK (typeof(source_commission_minor) = 'integer' AND source_commission_minor >= 0 AND source_commission_minor <= 9007199254740991),
  target_commission_minor INTEGER NOT NULL
    CHECK (typeof(target_commission_minor) = 'integer' AND target_commission_minor >= 0 AND target_commission_minor <= 9007199254740991),
  total_delta_minor INTEGER NOT NULL
    CHECK (typeof(total_delta_minor) = 'integer' AND total_delta_minor >= 0 AND total_delta_minor <= 9007199254740991),
  precision_provenance TEXT NOT NULL DEFAULT 'legacy_unknown'
    CHECK (precision_provenance = 'legacy_unknown'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source_allocation_id, target_rate_rule_version),
  CHECK (source_commission_minor = CAST((gross_minor * 100 + 5000) / 10000 AS INTEGER)),
  CHECK (target_commission_minor = CAST((gross_minor * 250 + 5000) / 10000 AS INTEGER)),
  CHECK (total_delta_minor = target_commission_minor - source_commission_minor)
);

CREATE INDEX idx_commission_rate_restatement_previews_order
  ON commission_rate_restatement_previews(source_order_id, created_at);

CREATE TABLE commission_rate_restatement_preview_components (
  id TEXT PRIMARY KEY,
  restatement_id TEXT NOT NULL REFERENCES commission_rate_restatement_previews(id),
  component_key TEXT NOT NULL CHECK (component_key IN (
    'project',
    'referral_aggregate',
    'association',
    'referral_tree_target',
    'transaction_referral_target'
  )),
  reconciliation_role TEXT NOT NULL CHECK (reconciliation_role IN ('aggregate', 'target_detail')),
  source_minor INTEGER,
  target_minor INTEGER,
  delta_minor INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (restatement_id, component_key),
  CHECK (
    (
      reconciliation_role = 'aggregate'
      AND component_key IN ('project', 'referral_aggregate', 'association')
      AND typeof(source_minor) = 'integer' AND source_minor >= 0
      AND typeof(target_minor) = 'integer' AND target_minor >= 0
      AND typeof(delta_minor) = 'integer'
      AND delta_minor = target_minor - source_minor
    )
    OR
    (
      reconciliation_role = 'target_detail'
      AND component_key IN ('referral_tree_target', 'transaction_referral_target')
      AND source_minor IS NULL
      AND typeof(target_minor) = 'integer' AND target_minor >= 0
      AND delta_minor IS NULL
    )
  )
);

CREATE INDEX idx_commission_rate_restatement_components_parent
  ON commission_rate_restatement_preview_components(restatement_id, reconciliation_role);

CREATE TRIGGER trg_commission_rate_restatement_preview_source_matches
BEFORE INSERT ON commission_rate_restatement_previews
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.source_allocation_id
    AND allocation.order_id = NEW.source_order_id
    AND allocation.currency = NEW.currency
    AND allocation.gross_minor = NEW.gross_minor
    AND allocation.commission_minor = NEW.source_commission_minor
    AND allocation.commission_rate_rule_version = NEW.source_rate_rule_version
    AND allocation.rule_version = NEW.source_split_rule_version
)
BEGIN
  SELECT RAISE(ABORT, 'restatement preview must match an immutable historical v1 allocation');
END;

CREATE TRIGGER trg_commission_rate_restatement_preview_no_update
BEFORE UPDATE ON commission_rate_restatement_previews
BEGIN
  SELECT RAISE(ABORT, 'commission restatement previews are immutable; create a new preview');
END;

CREATE TRIGGER trg_commission_rate_restatement_preview_no_delete
BEFORE DELETE ON commission_rate_restatement_previews
BEGIN
  SELECT RAISE(ABORT, 'commission restatement previews cannot be deleted');
END;

CREATE TRIGGER trg_commission_rate_restatement_component_no_update
BEFORE UPDATE ON commission_rate_restatement_preview_components
BEGIN
  SELECT RAISE(ABORT, 'commission restatement preview components are immutable');
END;

CREATE TRIGGER trg_commission_rate_restatement_component_no_delete
BEFORE DELETE ON commission_rate_restatement_preview_components
BEGIN
  SELECT RAISE(ABORT, 'commission restatement preview components cannot be deleted');
END;

CREATE VIEW commission_rate_restatement_preview_expected_components AS
WITH
source_weights(component_key, weight, sort_order) AS (
  VALUES ('project', 50, 0), ('referral_aggregate', 40, 1), ('association', 10, 2)
),
source_base AS (
  SELECT
    preview.id AS restatement_id,
    weights.component_key,
    weights.sort_order,
    CAST(preview.source_commission_minor * weights.weight / 100 AS INTEGER) AS base_amount,
    (preview.source_commission_minor * weights.weight) % 100 AS remainder,
    preview.source_commission_minor AS commission_minor
  FROM commission_rate_restatement_previews AS preview
  CROSS JOIN source_weights AS weights
),
source_ranked AS (
  SELECT
    restatement_id,
    component_key,
    base_amount + CASE
      WHEN ROW_NUMBER() OVER (PARTITION BY restatement_id ORDER BY remainder DESC, sort_order ASC)
        <= commission_minor - SUM(base_amount) OVER (PARTITION BY restatement_id)
      THEN 1 ELSE 0 END AS amount_minor
  FROM source_base
),
target_weights(component_key, weight, sort_order) AS (
  VALUES
    ('project', 50, 0),
    ('referral_tree_target', 20, 1),
    ('transaction_referral_target', 20, 2),
    ('association', 10, 3)
),
target_base AS (
  SELECT
    preview.id AS restatement_id,
    weights.component_key,
    weights.sort_order,
    CAST(preview.target_commission_minor * weights.weight / 100 AS INTEGER) AS base_amount,
    (preview.target_commission_minor * weights.weight) % 100 AS remainder,
    preview.target_commission_minor AS commission_minor
  FROM commission_rate_restatement_previews AS preview
  CROSS JOIN target_weights AS weights
),
target_ranked AS (
  SELECT
    restatement_id,
    component_key,
    base_amount + CASE
      WHEN ROW_NUMBER() OVER (PARTITION BY restatement_id ORDER BY remainder DESC, sort_order ASC)
        <= commission_minor - SUM(base_amount) OVER (PARTITION BY restatement_id)
      THEN 1 ELSE 0 END AS amount_minor
  FROM target_base
),
source_pivot AS (
  SELECT
    restatement_id,
    MAX(CASE WHEN component_key = 'project' THEN amount_minor END) AS project_minor,
    MAX(CASE WHEN component_key = 'referral_aggregate' THEN amount_minor END) AS referral_minor,
    MAX(CASE WHEN component_key = 'association' THEN amount_minor END) AS association_minor
  FROM source_ranked
  GROUP BY restatement_id
),
target_pivot AS (
  SELECT
    restatement_id,
    MAX(CASE WHEN component_key = 'project' THEN amount_minor END) AS project_minor,
    MAX(CASE WHEN component_key = 'referral_tree_target' THEN amount_minor END) AS referral_tree_minor,
    MAX(CASE WHEN component_key = 'transaction_referral_target' THEN amount_minor END) AS transaction_referral_minor,
    MAX(CASE WHEN component_key = 'association' THEN amount_minor END) AS association_minor
  FROM target_ranked
  GROUP BY restatement_id
)
SELECT
  source.restatement_id,
  'project' AS component_key,
  'aggregate' AS reconciliation_role,
  source.project_minor AS source_minor,
  target.project_minor AS target_minor,
  target.project_minor - source.project_minor AS delta_minor
FROM source_pivot AS source
JOIN target_pivot AS target USING (restatement_id)
UNION ALL
SELECT
  source.restatement_id,
  'referral_aggregate',
  'aggregate',
  source.referral_minor,
  target.referral_tree_minor + target.transaction_referral_minor,
  target.referral_tree_minor + target.transaction_referral_minor - source.referral_minor
FROM source_pivot AS source
JOIN target_pivot AS target USING (restatement_id)
UNION ALL
SELECT
  source.restatement_id,
  'association',
  'aggregate',
  source.association_minor,
  target.association_minor,
  target.association_minor - source.association_minor
FROM source_pivot AS source
JOIN target_pivot AS target USING (restatement_id)
UNION ALL
SELECT
  target.restatement_id,
  'referral_tree_target',
  'target_detail',
  NULL,
  target.referral_tree_minor,
  NULL
FROM target_pivot AS target
UNION ALL
SELECT
  target.restatement_id,
  'transaction_referral_target',
  'target_detail',
  NULL,
  target.transaction_referral_minor,
  NULL
FROM target_pivot AS target;

CREATE TRIGGER trg_commission_rate_restatement_component_matches_policy
BEFORE INSERT ON commission_rate_restatement_preview_components
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_rate_restatement_preview_expected_components AS expected
  WHERE expected.restatement_id = NEW.restatement_id
    AND expected.component_key = NEW.component_key
    AND expected.reconciliation_role = NEW.reconciliation_role
    AND expected.source_minor IS NEW.source_minor
    AND expected.target_minor IS NEW.target_minor
    AND expected.delta_minor IS NEW.delta_minor
)
BEGIN
  SELECT RAISE(ABORT, 'restatement component does not match the versioned source and target splits');
END;

CREATE TRIGGER trg_commission_rate_restatement_component_matches_parent
BEFORE INSERT ON commission_rate_restatement_preview_components
WHEN NOT EXISTS (
  SELECT 1 FROM commission_rate_restatement_previews AS preview
  WHERE preview.id = NEW.restatement_id
)
BEGIN
  SELECT RAISE(ABORT, 'restatement component requires an existing preview');
END;

CREATE VIEW commission_rate_restatement_preview_reconciliation AS
SELECT
  preview.id AS restatement_id,
  preview.source_allocation_id,
  preview.source_order_id,
  preview.currency,
  preview.source_commission_minor,
  preview.target_commission_minor,
  preview.total_delta_minor,
  COUNT(component.id) AS component_count,
  COALESCE(SUM(CASE WHEN component.reconciliation_role = 'aggregate' THEN component.source_minor ELSE 0 END), 0) AS aggregate_source_minor,
  COALESCE(SUM(CASE WHEN component.reconciliation_role = 'aggregate' THEN component.target_minor ELSE 0 END), 0) AS aggregate_target_minor,
  COALESCE(SUM(CASE WHEN component.reconciliation_role = 'aggregate' THEN component.delta_minor ELSE 0 END), 0) AS aggregate_delta_minor,
  COALESCE(SUM(CASE WHEN component.component_key = 'referral_tree_target' THEN component.target_minor ELSE 0 END), 0)
    + COALESCE(SUM(CASE WHEN component.component_key = 'transaction_referral_target' THEN component.target_minor ELSE 0 END), 0) AS referral_target_detail_minor,
  CASE
    WHEN COUNT(component.id) = 5
      AND COALESCE(SUM(CASE WHEN component.reconciliation_role = 'aggregate' THEN component.source_minor ELSE 0 END), 0) = preview.source_commission_minor
      AND COALESCE(SUM(CASE WHEN component.reconciliation_role = 'aggregate' THEN component.target_minor ELSE 0 END), 0) = preview.target_commission_minor
      AND COALESCE(SUM(CASE WHEN component.reconciliation_role = 'aggregate' THEN component.delta_minor ELSE 0 END), 0) = preview.total_delta_minor
      AND COALESCE(SUM(CASE WHEN component.component_key = 'referral_aggregate' THEN component.target_minor ELSE 0 END), 0)
        = COALESCE(SUM(CASE WHEN component.component_key = 'referral_tree_target' THEN component.target_minor ELSE 0 END), 0)
        + COALESCE(SUM(CASE WHEN component.component_key = 'transaction_referral_target' THEN component.target_minor ELSE 0 END), 0)
    THEN 'balanced'
    ELSE 'incomplete_or_unbalanced'
  END AS reconciliation_state
FROM commission_rate_restatement_previews AS preview
LEFT JOIN commission_rate_restatement_preview_components AS component
  ON component.restatement_id = preview.id
GROUP BY preview.id;
