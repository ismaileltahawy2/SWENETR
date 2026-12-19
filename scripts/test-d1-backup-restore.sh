#!/usr/bin/env bash
set -euo pipefail

# Export and restore rehearsal against two isolated Wrangler local D1 databases.
# It never reads the project's deployment config and refuses remote/preview mode.

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER="$PROJECT_ROOT/node_modules/.bin/wrangler"
TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/swenetr-d1-backup-restore.XXXXXX")"
SOURCE_ROOT="$TMP_ROOT/source"
RESTORE_ROOT="$TMP_ROOT/restore"
SOURCE_CONFIG="$SOURCE_ROOT/wrangler.jsonc"
RESTORE_CONFIG="$RESTORE_ROOT/wrangler.jsonc"
EXPORT_FILE="$TMP_ROOT/source-export.sql"
SOURCE_DB="swenetr-d1-backup-source-test"
RESTORE_DB="swenetr-d1-backup-restore-test"

cleanup() {
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

if [[ ! -x "$WRANGLER" ]]; then
  echo "Pinned project Wrangler executable is missing: $WRANGLER" >&2
  exit 1
fi

mkdir -p "$SOURCE_ROOT/migrations" "$RESTORE_ROOT/migrations"

cat > "$SOURCE_CONFIG" <<JSON
{
  "name": "$SOURCE_DB",
  "compatibility_date": "2026-11-21",
  "d1_databases": [{
    "binding": "DB",
    "database_name": "$SOURCE_DB",
    "database_id": "00000000-0000-0000-0000-000000000001",
    "migrations_dir": "migrations"
  }]
}
JSON

cat > "$RESTORE_CONFIG" <<JSON
{
  "name": "$RESTORE_DB",
  "compatibility_date": "2026-11-21",
  "d1_databases": [{
    "binding": "DB",
    "database_name": "$RESTORE_DB",
    "database_id": "00000000-0000-0000-0000-000000000002",
    "migrations_dir": "migrations"
  }]
}
JSON

run_local_d1() {
  local working_dir="$1"
  local config="$2"
  shift 2
  for arg in "$@"; do
    case "$arg" in
      --remote*|--preview*)
        echo "Refusing unsafe Wrangler D1 flag: $arg" >&2
        return 1
        ;;
    esac
  done
  (cd "$working_dir" && "$WRANGLER" d1 "$@" --local --config "$config")
}

echo "Seeding isolated source D1 with exact-text amounts, relational data, index, view, and immutable trigger..."
run_local_d1 "$SOURCE_ROOT" "$SOURCE_CONFIG" execute "$SOURCE_DB" --command "
CREATE TABLE backup_parent (
  id TEXT PRIMARY KEY,
  amount_text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE backup_child (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL REFERENCES backup_parent(id),
  amount_text TEXT NOT NULL
);
CREATE INDEX idx_backup_child_parent ON backup_child(parent_id);
CREATE VIEW backup_parent_summary AS
  SELECT COUNT(*) AS row_count, SUM(LENGTH(amount_text)) AS text_length
  FROM backup_parent;
CREATE TRIGGER trg_backup_parent_amount_immutable
BEFORE UPDATE OF amount_text ON backup_parent
BEGIN
  SELECT RAISE(ABORT, 'backup fixture amount is immutable');
END;
INSERT INTO backup_parent (id, amount_text, created_at)
VALUES ('parent-1', '900719925474099312345678901', '2026-11-21T00:00:00.000Z');
INSERT INTO backup_child (id, parent_id, amount_text)
VALUES ('child-1', 'parent-1', '900719925474099312345678901');
"

echo "Exporting the isolated source database to a D1-compatible SQL backup..."
run_local_d1 "$SOURCE_ROOT" "$SOURCE_CONFIG" export "$SOURCE_DB" --output "$EXPORT_FILE"
if [[ ! -s "$EXPORT_FILE" ]]; then
  echo "Wrangler export produced an empty or missing SQL file." >&2
  exit 1
fi
EXPORT_BYTES="$(wc -c < "$EXPORT_FILE" | tr -d ' ')"
echo "Exported SQL bytes: $EXPORT_BYTES"

echo "Changing source after export to prove restore uses the captured backup..."
run_local_d1 "$SOURCE_ROOT" "$SOURCE_CONFIG" execute "$SOURCE_DB" --command "
INSERT INTO backup_parent (id, amount_text, created_at)
VALUES ('parent-after-export', '12345678901234567890', '2026-11-21T00:01:00.000Z');
"

echo "Restoring the SQL backup into a different isolated local D1 database..."
run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --file "$EXPORT_FILE"

PARENT_ROW="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT id || ':' || amount_text FROM backup_parent WHERE id='parent-1';")"
printf '%s\n' "$PARENT_ROW"
printf '%s' "$PARENT_ROW" | grep -Fq 'parent-1:900719925474099312345678901' || {
  echo "Restored parent row did not preserve its exact text amount." >&2
  exit 1
}

CHILD_ROW="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT id || ':' || parent_id || ':' || amount_text FROM backup_child WHERE id='child-1';")"
printf '%s\n' "$CHILD_ROW"
printf '%s' "$CHILD_ROW" | grep -Fq 'child-1:parent-1:900719925474099312345678901' || {
  echo "Restored child row or foreign-key relationship is incorrect." >&2
  exit 1
}

POST_EXPORT_ROW="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT id FROM backup_parent WHERE id='parent-after-export';")"
if printf '%s' "$POST_EXPORT_ROW" | grep -Fq 'parent-after-export'; then
  echo "Restore unexpectedly contains a row written after the backup was captured." >&2
  exit 1
fi

SCHEMA_OBJECTS="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT type || ':' || name FROM sqlite_schema WHERE name IN ('backup_parent','backup_child','idx_backup_child_parent','backup_parent_summary','trg_backup_parent_amount_immutable') ORDER BY type,name;")"
printf '%s\n' "$SCHEMA_OBJECTS"
for object in \
  'table:backup_child' \
  'table:backup_parent' \
  'index:idx_backup_child_parent' \
  'view:backup_parent_summary' \
  'trigger:trg_backup_parent_amount_immutable'; do
  printf '%s' "$SCHEMA_OBJECTS" | grep -Fq "$object" || {
    echo "Restored schema is missing object: $object" >&2
    exit 1
  }
done

SUMMARY_ROW="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT row_count || ':' || text_length FROM backup_parent_summary;")"
printf '%s\n' "$SUMMARY_ROW"
printf '%s' "$SUMMARY_ROW" | grep -Fq '1:27' || {
  echo "Restored aggregate view did not preserve its source rows." >&2
  exit 1
}

if run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "UPDATE backup_parent SET amount_text='1' WHERE id='parent-1';"; then
  echo "Restored immutable trigger did not reject a financial-text mutation." >&2
  exit 1
fi
echo "PASS: restored immutable trigger rejected a financial-text mutation."

UNCHANGED_ROW="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT amount_text FROM backup_parent WHERE id='parent-1';")"
printf '%s' "$UNCHANGED_ROW" | grep -Fq '900719925474099312345678901' || {
  echo "Rejected update changed the restored source amount." >&2
  exit 1
}

FK_CHECK="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM pragma_foreign_key_check) THEN 'FOREIGN_KEY_VIOLATIONS' ELSE 'FOREIGN_KEY_CHECK_OK' END;")"
printf '%s\n' "$FK_CHECK"
printf '%s' "$FK_CHECK" | grep -Fq 'FOREIGN_KEY_CHECK_OK' || {
  echo "Restored database foreign-key check failed." >&2
  exit 1
}

# D1's SQL authorizer rejects PRAGMA integrity_check with SQLITE_AUTH.
# Use supported relational/schema invariants plus pragma_foreign_key_check instead.
RESTORE_INTEGRITY_CHECK="$(run_local_d1 "$RESTORE_ROOT" "$RESTORE_CONFIG" execute "$RESTORE_DB" --command "SELECT CASE WHEN (SELECT COUNT(*) FROM backup_parent)=1 AND (SELECT COUNT(*) FROM backup_child)=1 AND (SELECT COUNT(*) FROM backup_parent_summary WHERE row_count=1 AND text_length=27)=1 AND (SELECT COUNT(*) FROM sqlite_master WHERE name IN ('backup_parent','backup_child','idx_backup_child_parent','backup_parent_summary','trg_backup_parent_amount_immutable'))=5 AND NOT EXISTS (SELECT 1 FROM backup_parent WHERE id='parent-after-export') AND NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check) THEN 'RESTORE_INTEGRITY_OK' ELSE 'RESTORE_INTEGRITY_FAILED' END;")"
printf '%s\n' "$RESTORE_INTEGRITY_CHECK"
printf '%s' "$RESTORE_INTEGRITY_CHECK" | grep -Fq 'RESTORE_INTEGRITY_OK' || {
  echo "Restored D1 data/schema/relationship invariants failed." >&2
  exit 1
}

echo "PASS: isolated Wrangler D1 export/import restore preserved data, schema, immutability, and relational integrity."
