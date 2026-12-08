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
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  commission_destination_policy_version TEXT
);
CREATE TABLE commission_pending_vault (
  order_id TEXT NOT NULL,
  destination_plan_status TEXT NOT NULL,
  destination_policy_version TEXT,
  destination_plan_sha256 TEXT,
  payload_json TEXT NOT NULL,
  commission_total_minor INTEGER NOT NULL
);
CREATE TRIGGER trg_commission_pending_vault_destination_snapshot_guard
BEFORE INSERT ON commission_pending_vault
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')
)
BEGIN SELECT RAISE(ABORT,'legacy monolithic destination guard'); END;
SQL

cp "$PROJECT_ROOT/migrations/0338_repair_legacy_destination_header_guard.sql" "$MIGRATIONS/0002_repair_legacy_destination_header_guard.sql"
run_local_d1() {
  for arg in "$@"; do
    case "$arg" in --remote*|--preview*) echo "Refusing unsafe D1 flag: $arg" >&2; return 1;; esac
  done
  "$WRANGLER" d1 "$@" --local --config "$CONFIG" --persist-to "$PERSIST"
}
run_local_d1 migrations apply "$DATABASE"
TRIGGER_SQL="$(run_local_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_destination_snapshot_guard';")"
printf '%s\n' "$TRIGGER_SQL"
if printf '%s' "$TRIGGER_SQL" | grep -Fq 'json_each'; then
  echo "D1 upgrade failed: legacy monolithic destination trigger survived migration 0338" >&2
  exit 1
fi
for fragment in 'destination_plan_status IS' 'destinationPolicy.planSha256' 'commission_destination_policy_version'; do
  compact_actual="$(printf '%s' "$TRIGGER_SQL" | tr -d '[:space:]')"
  compact_fragment="$(printf '%s' "$fragment" | tr -d '[:space:]')"
  [[ "$compact_actual" == *"$compact_fragment"* ]] || { echo "D1 upgrade failed: repaired trigger is missing $fragment" >&2; exit 1; }
done
LEDGER="$(run_local_d1 execute "$DATABASE" --command "SELECT name FROM d1_migrations;")"
printf '%s' "$LEDGER" | grep -Fq '0002_repair_legacy_destination_header_guard' || { echo "D1 upgrade migration is missing from ledger" >&2; exit 1; }
echo "PASS: D1 migration 0338 replaces the legacy monolithic destination guard on an already-migrated database."
