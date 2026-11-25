-- Immutable ISO currency versions are retained forever; this mutable projection identifies
-- the one currently usable definition per currency. Orders keep their original version IDs.
DROP INDEX IF EXISTS idx_currency_definition_one_approved;

CREATE TABLE currency_definition_registry_current (
  currency_code TEXT PRIMARY KEY CHECK(length(currency_code)=3 AND currency_code NOT GLOB '*[^A-Z]*'),
  definition_version_id TEXT REFERENCES currency_definition_versions(id),
  registry_status TEXT NOT NULL CHECK(registry_status IN ('active','withdrawn')),
  source_release TEXT NOT NULL,
  source_sha256 TEXT CHECK(source_sha256 IS NULL OR (length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*')),
  changed_by TEXT NOT NULL,
  change_reason TEXT NOT NULL CHECK(length(trim(change_reason))>=10),
  changed_at TEXT NOT NULL,
  CHECK((registry_status='active' AND definition_version_id IS NOT NULL) OR (registry_status='withdrawn' AND definition_version_id IS NULL))
);

INSERT INTO currency_definition_registry_current (
  currency_code,definition_version_id,registry_status,source_release,source_sha256,
  changed_by,change_reason,changed_at
)
SELECT currency_code,id,'active',source_release,
  NULL,'migration-0284',
  'Initial current pointer from the previously unique approved currency definition',
  datetime('now')
FROM currency_definition_versions WHERE approval_status='approved';

CREATE TABLE currency_definition_registry_events (
  id TEXT PRIMARY KEY,
  currency_code TEXT NOT NULL CHECK(length(currency_code)=3 AND currency_code NOT GLOB '*[^A-Z]*'),
  event_type TEXT NOT NULL CHECK(event_type IN ('activated','superseded','withdrawn')),
  previous_definition_version_id TEXT REFERENCES currency_definition_versions(id),
  new_definition_version_id TEXT REFERENCES currency_definition_versions(id),
  source_release TEXT NOT NULL,
  source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*'),
  actor_user_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(length(trim(reason))>=10),
  created_at TEXT NOT NULL,
  CHECK((event_type='activated' AND previous_definition_version_id IS NULL AND new_definition_version_id IS NOT NULL)
    OR (event_type='superseded' AND previous_definition_version_id IS NOT NULL AND new_definition_version_id IS NOT NULL AND previous_definition_version_id<>new_definition_version_id)
    OR (event_type='withdrawn' AND previous_definition_version_id IS NOT NULL AND new_definition_version_id IS NULL))
);
CREATE INDEX idx_currency_registry_events_code ON currency_definition_registry_events(currency_code,created_at);

CREATE TRIGGER trg_currency_registry_current_insert_guard
BEFORE INSERT ON currency_definition_registry_current
WHEN NEW.registry_status='active' AND NOT EXISTS (
  SELECT 1 FROM currency_definition_versions d
  WHERE d.id=NEW.definition_version_id AND d.currency_code=NEW.currency_code AND d.approval_status='approved'
)
BEGIN SELECT RAISE(ABORT,'active currency registry pointer must reference an approved matching immutable version'); END;
CREATE TRIGGER trg_currency_registry_current_update_guard
BEFORE UPDATE ON currency_definition_registry_current
WHEN NEW.registry_status='active' AND NOT EXISTS (
  SELECT 1 FROM currency_definition_versions d
  WHERE d.id=NEW.definition_version_id AND d.currency_code=NEW.currency_code AND d.approval_status='approved'
)
BEGIN SELECT RAISE(ABORT,'active currency registry pointer must reference an approved matching immutable version'); END;

CREATE TRIGGER trg_currency_registry_events_no_update
BEFORE UPDATE ON currency_definition_registry_events
BEGIN SELECT RAISE(ABORT,'currency registry events are immutable'); END;
CREATE TRIGGER trg_currency_registry_events_no_delete
BEFORE DELETE ON currency_definition_registry_events
BEGIN SELECT RAISE(ABORT,'currency registry events are append-only'); END;
CREATE TRIGGER trg_currency_registry_current_insert_audit_guard
BEFORE INSERT ON currency_definition_registry_current
WHEN NOT EXISTS (
  SELECT 1 FROM currency_definition_registry_events e
  WHERE e.currency_code=NEW.currency_code AND e.event_type='activated'
    AND e.previous_definition_version_id IS NULL
    AND e.new_definition_version_id=NEW.definition_version_id
    AND e.source_release=NEW.source_release AND e.source_sha256=NEW.source_sha256
    AND e.actor_user_id=NEW.changed_by AND e.reason=NEW.change_reason
)
BEGIN SELECT RAISE(ABORT,'new active currency pointer requires an immutable activation event'); END;
CREATE TRIGGER trg_currency_registry_current_update_audit_guard
BEFORE UPDATE ON currency_definition_registry_current
WHEN (
  NEW.registry_status='active' AND (
    (OLD.registry_status='active' AND NOT EXISTS (
      SELECT 1 FROM currency_definition_registry_events e
      WHERE e.currency_code=NEW.currency_code AND e.event_type='superseded'
        AND e.previous_definition_version_id=OLD.definition_version_id
        AND e.new_definition_version_id=NEW.definition_version_id
        AND e.source_release=NEW.source_release AND e.source_sha256=NEW.source_sha256
        AND e.actor_user_id=NEW.changed_by AND e.reason=NEW.change_reason
    ))
    OR (OLD.registry_status='withdrawn' AND NOT EXISTS (
      SELECT 1 FROM currency_definition_registry_events e
      WHERE e.currency_code=NEW.currency_code AND e.event_type='activated'
        AND e.previous_definition_version_id IS NULL
        AND e.new_definition_version_id=NEW.definition_version_id
        AND e.source_release=NEW.source_release AND e.source_sha256=NEW.source_sha256
        AND e.actor_user_id=NEW.changed_by AND e.reason=NEW.change_reason
    ))
  )
  OR (NEW.registry_status='withdrawn' AND OLD.registry_status='active' AND NOT EXISTS (
    SELECT 1 FROM currency_definition_registry_events e
    WHERE e.currency_code=NEW.currency_code AND e.event_type='withdrawn'
      AND e.previous_definition_version_id=OLD.definition_version_id
      AND e.new_definition_version_id IS NULL
      AND e.source_release=NEW.source_release AND e.source_sha256=NEW.source_sha256
      AND e.actor_user_id=NEW.changed_by AND e.reason=NEW.change_reason
  ))
  OR (NEW.registry_status='withdrawn' AND OLD.registry_status='withdrawn')
)
BEGIN SELECT RAISE(ABORT,'currency registry pointer changes require matching immutable lifecycle evidence'); END;
CREATE TRIGGER trg_currency_registry_current_no_delete
BEFORE DELETE ON currency_definition_registry_current
BEGIN SELECT RAISE(ABORT,'currency registry pointers must be withdrawn, not deleted'); END;

DROP TRIGGER IF EXISTS trg_products_currency_definition_insert_guard;
DROP TRIGGER IF EXISTS trg_products_currency_definition_update_guard;
CREATE TRIGGER trg_products_currency_definition_insert_guard
BEFORE INSERT ON products
WHEN NOT EXISTS (
  SELECT 1 FROM currency_definition_registry_current c
  JOIN currency_definition_versions d ON d.id=c.definition_version_id
  WHERE c.currency_code=NEW.currency AND c.registry_status='active'
    AND d.currency_code=NEW.currency AND d.minor_unit_precision=NEW.currency_minor_unit_precision
    AND d.approval_status='approved' AND NEW.currency_definition_version_id=d.id
)
BEGIN SELECT RAISE(ABORT,'product currency must use the current approved immutable registry definition'); END;
CREATE TRIGGER trg_products_currency_definition_update_guard
BEFORE UPDATE OF currency,currency_minor_unit_precision,currency_definition_version_id ON products
WHEN NOT EXISTS (
  SELECT 1 FROM currency_definition_registry_current c
  JOIN currency_definition_versions d ON d.id=c.definition_version_id
  WHERE c.currency_code=NEW.currency AND c.registry_status='active'
    AND d.currency_code=NEW.currency AND d.minor_unit_precision=NEW.currency_minor_unit_precision
    AND d.approval_status='approved' AND NEW.currency_definition_version_id=d.id
)
BEGIN SELECT RAISE(ABORT,'product currency must use the current approved immutable registry definition'); END;

DROP TRIGGER IF EXISTS trg_orders_require_approved_currency_snapshot;
CREATE TRIGGER trg_orders_require_approved_currency_snapshot
BEFORE INSERT ON orders
WHEN NOT EXISTS (
 SELECT 1
 FROM products p
 JOIN currency_definition_registry_current c
   ON c.currency_code=p.currency AND c.registry_status='active'
 JOIN currency_definition_versions d
   ON d.id=c.definition_version_id AND d.id=p.currency_definition_version_id
 WHERE p.id=NEW.product_id
   AND p.currency=NEW.currency
   AND p.currency_minor_unit_precision=d.minor_unit_precision
   AND NEW.currency_minor_unit_precision=d.minor_unit_precision
   AND NEW.currency_definition_version_id=d.id
   AND d.approval_status='approved'
)
BEGIN
 SELECT RAISE(ABORT,'every new order requires the current approved product currency precision snapshot');
END;
