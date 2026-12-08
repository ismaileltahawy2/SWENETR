#!/usr/bin/env bash
set -euo pipefail

# Reproduce an already-migrated database carrying the original 0280 monolithic
# trigger under the same name, then apply 0338 and verify it is replaced.
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER="$PROJECT_ROOT/node_modules/.bin/wrangler"
TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/swenetr-d1-destination-upgrade.XXXXXX")"
CONFIG="$TMP_ROOT/wrangler.jsonc"
MIGRATIONS="$TMP_ROOT/migrations"
PERSIST="$TMP_ROOT/state"
DATABASE="swenetr-d1-destination-upgrade-test"
cleanup() { rm -rf "$TMP_ROOT"; }
trap cleanup EXIT

command -v node >/dev/null 2>&1 || { echo "Node.js is required for D1 upgrade checks" >&2; exit 1; }
[[ -x "$WRANGLER" ]] || { echo "Pinned Wrangler executable is missing" >&2; exit 1; }
mkdir -p "$MIGRATIONS" "$PERSIST"
cat > "$CONFIG" <<JSON
{
  "name": "$DATABASE",
  "compatibility_date": "2026-11-21",
  "d1_databases": [{
    "binding": "DB",
    "database_name": "$DATABASE",
    "database_id": "00000000-0000-0000-0000-000000000003",
    "migrations_dir": "migrations"
  }]
}
JSON

cat > "$MIGRATIONS/0001_legacy_destination_guard.sql" <<'SQL'
-- Minimal pre-existing table shape required by the exact historical 0280 guard.
-- The trigger body below is copied verbatim from the pre-split migration.
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  merchant_id TEXT,
  customer_user_id TEXT,
  commission_destination_policy_version TEXT,
  idempotency_key TEXT,
  commission_snapshot_required INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE commission_pending_vault (
  order_id TEXT NOT NULL,
  destination_plan_status TEXT NOT NULL,
  destination_policy_version TEXT,
  destination_plan_sha256 TEXT,
  payload_json TEXT NOT NULL,
  commission_total_minor INTEGER NOT NULL
);

INSERT INTO orders(id,merchant_id,customer_user_id,commission_destination_policy_version,idempotency_key,commission_snapshot_required)
VALUES('legacy-order','merchant-1','customer-1',NULL,NULL,0);
CREATE TRIGGER trg_orders_new_shared_snapshot_requires_destination_v2
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL
 AND NEW.commission_snapshot_required=1
 AND NEW.commission_destination_policy_version IS NOT 'commission-destination-v2-project50-association10-horizontal20-vertical20'
BEGIN
 SELECT RAISE(ABORT,'new idempotent commission orders require the approved destination policy version');
END;

CREATE TRIGGER trg_commission_pending_vault_destination_snapshot_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS NOT 'snapshot_approved_pending'
 OR NEW.destination_policy_version IS NOT 'commission-destination-v2-project50-association10-horizontal20-vertical20'
 OR NEW.destination_plan_sha256 IS NULL
 OR json_extract(NEW.payload_json,'$.destinationPolicy.status') IS NOT 'snapshot_approved_pending'
 OR json_extract(NEW.payload_json,'$.destinationPolicy.policyVersion') IS NOT NEW.destination_policy_version
 OR json_extract(NEW.payload_json,'$.destinationPolicy.planSha256') IS NOT NEW.destination_plan_sha256
 OR json_type(NEW.payload_json,'$.destinationPolicy.evidenceSha256') IS NOT 'text'
 OR length(json_extract(NEW.payload_json,'$.destinationPolicy.evidenceSha256'))<>64
 OR json_extract(NEW.payload_json,'$.destinationPolicy.plan.policyVersion') IS NOT NEW.destination_policy_version
 OR json_extract(NEW.payload_json,'$.destinationPolicy.plan.commissionMinor') IS NOT NEW.commission_total_minor
 OR json_extract(NEW.payload_json,'$.destinationPolicy.plan.totalAccountedMinor') IS NOT NEW.commission_total_minor
 OR json_type(NEW.payload_json,'$.destinationPolicy.plan.lines') IS NOT 'array'
 OR json_extract(NEW.payload_json,'$.snapshot.commissionDestinationPolicyVersion') IS NOT NEW.destination_policy_version
 OR NOT EXISTS (
   SELECT 1 FROM orders o
   WHERE o.id=NEW.order_id
     AND o.commission_destination_policy_version=NEW.destination_policy_version
 )
 OR (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
     FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines'))<>NEW.commission_total_minor
 OR (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
     FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
     WHERE json_extract(value,'$.sourceComponent')='project')<>json_extract(NEW.payload_json,'$.destinationPolicy.plan.projectShareMinor')
 OR (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
     FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
     WHERE json_extract(value,'$.sourceComponent')='association')<>json_extract(NEW.payload_json,'$.destinationPolicy.plan.associationPoolMinor')
 OR (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
     FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
     WHERE json_extract(value,'$.sourceComponent')='vertical')<>json_extract(NEW.payload_json,'$.destinationPolicy.plan.verticalPoolMinor')
 OR (SELECT COALESCE(SUM(CAST(json_extract(value,'$.amountMinor') AS INTEGER)),0)
     FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
     WHERE json_extract(value,'$.sourceComponent')='horizontal')<>json_extract(NEW.payload_json,'$.destinationPolicy.plan.horizontalPoolMinor')
 OR EXISTS (
   SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines') line
   JOIN orders o ON o.id=NEW.order_id
   WHERE json_type(line.value,'$.amountMinor') IS NOT 'integer'
      OR CAST(json_extract(line.value,'$.amountMinor') AS INTEGER)<=0
      OR json_extract(line.value,'$.sourceComponent') NOT IN ('project','association','vertical','horizontal')
      OR json_extract(line.value,'$.destination') NOT IN ('project','association','vertical_merchant','vertical_customer','horizontal_merchant','budget_surplus')
      OR json_extract(line.value,'$.disposition') NOT IN ('retained','reward','budget_surplus','held')
      OR (json_extract(line.value,'$.destination') IN ('vertical_merchant','vertical_customer','horizontal_merchant')
          AND json_extract(line.value,'$.recipientId') IN (o.merchant_id,o.customer_user_id))
      OR (json_extract(line.value,'$.destination')='association' AND json_extract(line.value,'$.recipientId')=o.merchant_id)
      OR (json_extract(line.value,'$.sourceComponent')='project' AND json_extract(line.value,'$.destination')<>'project')
      OR (json_extract(line.value,'$.sourceComponent')='association' AND json_extract(line.value,'$.destination') NOT IN ('association','budget_surplus'))
      OR (json_extract(line.value,'$.sourceComponent')='vertical' AND json_extract(line.value,'$.destination') NOT IN ('vertical_merchant','vertical_customer','budget_surplus'))
      OR (json_extract(line.value,'$.sourceComponent')='horizontal' AND json_extract(line.value,'$.destination') NOT IN ('horizontal_merchant','budget_surplus'))
 )
BEGIN
 SELECT RAISE(ABORT,'pending vault requires a complete conserved V2 destination plan bound to order and evidence');
END;

CREATE TRIGGER trg_commission_pending_vault_destination_snapshot_no_update
BEFORE UPDATE OF destination_policy_version,destination_plan_sha256,destination_plan_status ON commission_pending_vault
BEGIN SELECT RAISE(ABORT,'pending vault destination snapshot is immutable'); END;

SQL

cp "$PROJECT_ROOT/migrations/0337_bound_pending_commission_vault_insert_guards.sql" "$MIGRATIONS/0002_bound_pending_commission_vault_insert_guards.sql"
run_local_d1() {
  for arg in "$@"; do
    case "$arg" in --remote*|--preview*) echo "Refusing unsafe D1 flag: $arg" >&2; return 1;; esac
  done
  "$WRANGLER" d1 "$@" --local --config "$CONFIG" --persist-to "$PERSIST"
}
run_local_d1 migrations apply "$DATABASE"

# 0337 uses CREATE TRIGGER IF NOT EXISTS. On a legacy database it must leave
# the pre-existing monolithic header untouched while installing the ten other
# bounded guards; 0338 is the forward repair that replaces that same-name body.
LEGACY_TRIGGER_BEFORE_REPAIR="$(run_local_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_destination_snapshot_guard';")"
printf '%s\\n' "$LEGACY_TRIGGER_BEFORE_REPAIR"
printf '%s' "$LEGACY_TRIGGER_BEFORE_REPAIR" | grep -Fq 'json_each' || {
  echo "D1 upgrade fixture failed: migration 0337 unexpectedly replaced the legacy header before 0338" >&2
  exit 1
}
PRE_REPAIR_GUARD_COUNT="$(run_local_d1 execute "$DATABASE" --command "SELECT COUNT(*) AS result FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_commission_pending_vault_destination_%_guard';")"
printf '%s\\n' "$PRE_REPAIR_GUARD_COUNT"
printf '%s' "$PRE_REPAIR_GUARD_COUNT" | grep -Eq '(^|[^0-9])11([^0-9]|$)' || {
  echo "D1 upgrade fixture failed: migration 0337 did not install the full bounded destination guard set" >&2
  exit 1
}
if run_local_d1 execute "$DATABASE" --command "INSERT INTO commission_pending_vault(order_id,destination_plan_status,destination_policy_version,destination_plan_sha256,payload_json,commission_total_minor) VALUES('legacy-order','not_snapshotted',NULL,NULL,'{}',100);"; then
  echo "D1 upgrade fixture failed: the legacy monolithic guard unexpectedly accepted an unsnapshotted row" >&2
  exit 1
fi

cp "$PROJECT_ROOT/migrations/0338_repair_legacy_destination_header_guard.sql" "$MIGRATIONS/0003_repair_legacy_destination_header_guard.sql"
run_local_d1 migrations apply "$DATABASE"
TRIGGER_SQL="$(run_local_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_destination_snapshot_guard';")"
printf '%s\n' "$TRIGGER_SQL"
if printf '%s' "$TRIGGER_SQL" | grep -Fq 'json_each'; then
  echo "D1 upgrade failed: legacy monolithic destination trigger survived migration 0338" >&2
  exit 1
fi

ORDER_POLICY_GUARD_SQL="$(run_local_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_destination_policy_version_immutable';")"
for fragment in 'OLD.commission_destination_policy_version IS NOT NEW.commission_destination_policy_version' 'order destination policy version is immutable'; do
  compact_actual="$(printf '%s' "$ORDER_POLICY_GUARD_SQL" | tr -d '[:space:]')"
  compact_fragment="$(printf '%s' "$fragment" | tr -d '[:space:]')"
  [[ "$compact_actual" == *"$compact_fragment"* ]] || { echo "D1 upgrade failed: order destination policy immutability guard is missing $fragment" >&2; exit 1; }
done
for fragment in 'destination_plan_status IS' 'destinationPolicy.planSha256' 'commission_destination_policy_version'; do
  compact_actual="$(printf '%s' "$TRIGGER_SQL" | tr -d '[:space:]')"
  compact_fragment="$(printf '%s' "$fragment" | tr -d '[:space:]')"
  [[ "$compact_actual" == *"$compact_fragment"* ]] || { echo "D1 upgrade failed: repaired trigger is missing $fragment" >&2; exit 1; }
done

DESTINATION_GUARD_COUNT="$(run_local_d1 execute "$DATABASE" --command "SELECT COUNT(*) AS result FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_commission_pending_vault_destination_%_guard';")"
printf '%s\n' "$DESTINATION_GUARD_COUNT"
printf '%s' "$DESTINATION_GUARD_COUNT" | grep -Eq '(^|[^0-9])11([^0-9]|$)' || { echo "D1 upgrade failed: the complete set of 11 bounded destination guards was not installed" >&2; exit 1; }
LEDGER="$(run_local_d1 execute "$DATABASE" --command "SELECT name FROM d1_migrations;")"
for migration in 0002_bound_pending_commission_vault_insert_guards 0003_repair_legacy_destination_header_guard; do
  printf '%s' "$LEDGER" | grep -Fq "$migration" || { echo "D1 upgrade migration is missing from ledger: $migration" >&2; exit 1; }
done
# The repaired header must retain the pre-v2 policy-review path for legacy rows.
run_local_d1 execute "$DATABASE" --command "INSERT INTO commission_pending_vault(order_id,destination_plan_status,destination_policy_version,destination_plan_sha256,payload_json,commission_total_minor) VALUES('legacy-order','not_snapshotted',NULL,NULL,'{}',100);"

if run_local_d1 execute "$DATABASE" --command "UPDATE orders SET commission_destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20' WHERE id='legacy-order';"; then
  echo "D1 upgrade failed: immutable destination policy version accepted a post-insert change" >&2
  exit 1
fi

if run_local_d1 execute "$DATABASE" --command "INSERT INTO orders(id,merchant_id,customer_user_id,commission_destination_policy_version,idempotency_key,commission_snapshot_required) VALUES('invalid-modern-order','merchant-2','customer-2',NULL,'idem-modern',1);"; then
  echo "D1 upgrade failed: legacy shared-snapshot order guard did not require destination v2" >&2
  exit 1
fi
if run_local_d1 execute "$DATABASE" --command "UPDATE commission_pending_vault SET destination_plan_status='snapshot_approved_pending' WHERE order_id='legacy-order';"; then
  echo "D1 upgrade failed: legacy pending-vault destination snapshot was mutable" >&2
  exit 1
fi
LEGACY_ROW_COUNT="$(run_local_d1 execute "$DATABASE" --command "SELECT COUNT(*) AS result FROM commission_pending_vault WHERE order_id='legacy-order' AND destination_plan_status='not_snapshotted';")"
printf '%s' "$LEGACY_ROW_COUNT" | grep -Eq '(^|[^0-9])1([^0-9]|$)' || { echo "D1 upgrade failed: legacy policy-review row path was not preserved" >&2; exit 1; }
if run_local_d1 execute "$DATABASE" --command "INSERT INTO commission_pending_vault(order_id,destination_plan_status,destination_policy_version,destination_plan_sha256,payload_json,commission_total_minor) VALUES('legacy-order','snapshot_approved_pending',NULL,NULL,'{}',100);"; then
  echo "D1 upgrade failed: incomplete approved destination snapshot was accepted" >&2
  exit 1
fi
echo "PASS: D1 migration 0338 replaces the legacy monolithic destination guard on an already-migrated database."
