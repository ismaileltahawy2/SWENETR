-- Immutable, source-backed currency precision definitions and transaction snapshots.
-- Currency approval gates are established before the platform begins creating commerce orders.
CREATE TABLE currency_definition_versions (
  id TEXT PRIMARY KEY,
  currency_code TEXT NOT NULL CHECK(length(currency_code)=3 AND currency_code NOT GLOB '*[^A-Z]*'),
  iso_numeric_code TEXT NOT NULL CHECK(length(iso_numeric_code)=3 AND iso_numeric_code NOT GLOB '*[^0-9]*'),
  minor_unit_precision INTEGER NOT NULL CHECK(typeof(minor_unit_precision)='integer' AND minor_unit_precision BETWEEN 0 AND 4),
  source_authority TEXT NOT NULL CHECK(source_authority='SIX_ISO_4217_MAINTENANCE_AGENCY'),
  source_uri TEXT NOT NULL,
  source_release TEXT NOT NULL,
  source_evidence_reference TEXT NOT NULL,
  approval_status TEXT NOT NULL CHECK(approval_status IN ('source_verified_pending_owner_approval','approved','revoked')),
  effective_at TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  approval_reason TEXT,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(currency_code,id),
  CHECK((approval_status='approved' AND approved_at IS NOT NULL AND approved_by IS NOT NULL AND approval_reason IS NOT NULL AND length(trim(approval_reason))>=10) OR (approval_status='source_verified_pending_owner_approval' AND approved_at IS NULL AND approved_by IS NULL AND approval_reason IS NULL) OR approval_status='revoked')
);
CREATE UNIQUE INDEX idx_currency_definition_one_approved
ON currency_definition_versions(currency_code) WHERE approval_status='approved';
CREATE TRIGGER trg_currency_definition_versions_no_update
BEFORE UPDATE ON currency_definition_versions
BEGIN SELECT RAISE(ABORT,'currency definition versions are immutable; append a new version'); END;
CREATE TRIGGER trg_currency_definition_versions_no_delete
BEFORE DELETE ON currency_definition_versions
BEGIN SELECT RAISE(ABORT,'currency definition versions are append-only'); END;

-- EGP is the initial bootstrap definition only. It remains pending owner approval;
-- the current supported transaction-currency set is established by the live registry.
INSERT INTO currency_definition_versions (
 id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,source_uri,
 source_release,source_evidence_reference,approval_status,effective_at,approved_by,approved_at
) VALUES (
 'iso4217-egp-818-minor2-v1','EGP','818',2,'SIX_ISO_4217_MAINTENANCE_AGENCY',
 'https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html',
 'ISO4217-AMENDMENT-70-EGYPT-EGP-818-MINOR-2',
 'SIX official ISO 4217 List One and Amendment 70: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html ; https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/amendments/dl_currency_iso_amendment_70.pdf',
 'source_verified_pending_owner_approval','2026-11-25T00:00:00Z',NULL,NULL
);

ALTER TABLE products ADD COLUMN currency_minor_unit_precision INTEGER
 CHECK(currency_minor_unit_precision IS NULL OR (typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4));
ALTER TABLE products ADD COLUMN currency_definition_version_id TEXT REFERENCES currency_definition_versions(id);
UPDATE products SET currency_minor_unit_precision=2,currency_definition_version_id='iso4217-egp-818-minor2-v1' WHERE currency='EGP';

ALTER TABLE orders ADD COLUMN currency_minor_unit_precision INTEGER
 CHECK(currency_minor_unit_precision IS NULL OR (typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4));
ALTER TABLE orders ADD COLUMN currency_definition_version_id TEXT REFERENCES currency_definition_versions(id);

ALTER TABLE commission_pending_vault ADD COLUMN currency_minor_unit_precision INTEGER
 CHECK(currency_minor_unit_precision IS NULL OR (typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4));
ALTER TABLE commission_pending_vault ADD COLUMN currency_definition_version_id TEXT REFERENCES currency_definition_versions(id);

ALTER TABLE commission_pending_destination_lines ADD COLUMN currency_minor_unit_precision INTEGER
 CHECK(currency_minor_unit_precision IS NULL OR (typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4));
ALTER TABLE commission_pending_destination_lines ADD COLUMN currency_definition_version_id TEXT REFERENCES currency_definition_versions(id);

ALTER TABLE commission_pending_budget_surplus_entries ADD COLUMN currency_minor_unit_precision INTEGER
 CHECK(currency_minor_unit_precision IS NULL OR (typeof(currency_minor_unit_precision)='integer' AND currency_minor_unit_precision BETWEEN 0 AND 4));
ALTER TABLE commission_pending_budget_surplus_entries ADD COLUMN currency_definition_version_id TEXT REFERENCES currency_definition_versions(id);

CREATE TRIGGER trg_products_currency_definition_insert_guard
BEFORE INSERT ON products
WHEN NOT EXISTS (
 SELECT 1 FROM currency_definition_versions d
 WHERE d.id=NEW.currency_definition_version_id AND d.currency_code=NEW.currency
  AND d.minor_unit_precision=NEW.currency_minor_unit_precision AND d.approval_status='approved'
)
BEGIN SELECT RAISE(ABORT,'product currency must use an approved immutable currency definition'); END;
CREATE TRIGGER trg_products_currency_definition_update_guard
BEFORE UPDATE OF currency,currency_minor_unit_precision,currency_definition_version_id ON products
WHEN NOT EXISTS (
 SELECT 1 FROM currency_definition_versions d
 WHERE d.id=NEW.currency_definition_version_id AND d.currency_code=NEW.currency
  AND d.minor_unit_precision=NEW.currency_minor_unit_precision AND d.approval_status='approved'
)
BEGIN SELECT RAISE(ABORT,'product currency must use an approved immutable currency definition'); END;

CREATE TRIGGER trg_orders_currency_snapshot_insert_guard
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND NEW.commission_snapshot_required=1
 AND NOT EXISTS (
  SELECT 1 FROM products p JOIN currency_definition_versions d
   ON d.id=p.currency_definition_version_id
  WHERE p.id=NEW.product_id AND p.currency=NEW.currency
   AND p.currency_minor_unit_precision=d.minor_unit_precision
   AND p.currency_definition_version_id=d.id AND d.approval_status='approved'
   AND NEW.currency_minor_unit_precision=d.minor_unit_precision
   AND NEW.currency_definition_version_id=d.id
 )
BEGIN SELECT RAISE(ABORT,'new commission order requires the product approved currency precision snapshot'); END;
CREATE TRIGGER trg_orders_currency_snapshot_immutable
BEFORE UPDATE OF currency_minor_unit_precision,currency_definition_version_id ON orders
WHEN OLD.currency_minor_unit_precision IS NOT NEW.currency_minor_unit_precision
 OR OLD.currency_definition_version_id IS NOT NEW.currency_definition_version_id
BEGIN SELECT RAISE(ABORT,'order currency precision snapshot is immutable'); END;

CREATE TRIGGER trg_pending_vault_currency_precision_insert_guard
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
 SELECT 1 FROM orders o JOIN currency_definition_versions d
  ON d.id=o.currency_definition_version_id
 WHERE o.id=NEW.order_id AND o.currency=NEW.currency
  AND o.currency_minor_unit_precision=d.minor_unit_precision
  AND NEW.currency=o.currency
  AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND NEW.currency_definition_version_id=o.currency_definition_version_id
  AND json_extract(NEW.payload_json,'$.snapshot.currencyMinorUnitPrecision')=o.currency_minor_unit_precision
  AND json_extract(NEW.payload_json,'$.snapshot.currencyDefinitionVersionId')=o.currency_definition_version_id
)
BEGIN SELECT RAISE(ABORT,'pending commission vault must preserve the order currency precision snapshot'); END;

CREATE TRIGGER trg_pending_destination_currency_precision_insert_guard
BEFORE INSERT ON commission_pending_destination_lines
WHEN NOT EXISTS (
 SELECT 1 FROM orders o JOIN commission_pending_vault v ON v.id=NEW.vault_id
 WHERE o.id=NEW.order_id AND o.currency=NEW.currency
  AND o.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND o.currency_definition_version_id=NEW.currency_definition_version_id
  AND v.order_id=o.id AND v.currency=NEW.currency
  AND v.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND v.currency_definition_version_id=NEW.currency_definition_version_id
)
BEGIN SELECT RAISE(ABORT,'pending destination line must preserve the order and vault currency precision snapshot'); END;

CREATE TRIGGER trg_pending_surplus_currency_precision_insert_guard
BEFORE INSERT ON commission_pending_budget_surplus_entries
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_destination_lines l
 WHERE l.id=NEW.destination_line_id
  AND l.currency=NEW.currency
  AND l.currency_minor_unit_precision=NEW.currency_minor_unit_precision
  AND l.currency_definition_version_id=NEW.currency_definition_version_id
)
BEGIN SELECT RAISE(ABORT,'pending Budget Surplus must preserve the destination currency precision snapshot'); END;

-- A destination-plan commit is valid only when every normalized line and
-- every mirrored pending-surplus entitlement preserves the order and vault scale.
CREATE TRIGGER trg_pending_destination_commit_currency_snapshot_guard
BEFORE INSERT ON commission_pending_destination_plan_commits
WHEN NOT EXISTS (
 SELECT 1 FROM commission_pending_vault v JOIN orders o ON o.id=v.order_id
 WHERE v.id=NEW.vault_id AND v.order_id=NEW.order_id
  AND v.currency=o.currency
  AND v.currency_minor_unit_precision=o.currency_minor_unit_precision
  AND v.currency_definition_version_id=o.currency_definition_version_id
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_destination_lines l
   WHERE l.vault_id=v.id AND (
    l.currency<>v.currency
    OR l.currency_minor_unit_precision<>v.currency_minor_unit_precision
    OR l.currency_definition_version_id<>v.currency_definition_version_id
   )
  )
  AND NOT EXISTS (
   SELECT 1 FROM commission_pending_budget_surplus_entries b
   JOIN commission_pending_destination_lines l ON l.id=b.destination_line_id
   WHERE b.vault_id=v.id AND (
    b.currency<>l.currency
    OR b.currency_minor_unit_precision<>l.currency_minor_unit_precision
    OR b.currency_definition_version_id<>l.currency_definition_version_id
   )
  )
)
BEGIN SELECT RAISE(ABORT,'pending destination commit requires one consistent order and vault currency precision snapshot'); END;

CREATE TRIGGER trg_pending_destination_precision_immutable
BEFORE UPDATE OF currency_minor_unit_precision,currency_definition_version_id ON commission_pending_destination_lines
BEGIN SELECT RAISE(ABORT,'pending destination currency precision snapshot is immutable'); END;
CREATE TRIGGER trg_pending_surplus_precision_immutable
BEFORE UPDATE OF currency_minor_unit_precision,currency_definition_version_id ON commission_pending_budget_surplus_entries
BEGIN SELECT RAISE(ABORT,'pending Budget Surplus currency precision snapshot is immutable'); END;
