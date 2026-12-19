#!/usr/bin/env bash
set -euo pipefail

# This rehearsal creates its own temporary Wrangler config, migration directory,
# and persistence directory. It never reads the project's deploy config.
TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/swenetr-d1-interruption.XXXXXX")"
CONFIG="$TMP_ROOT/wrangler.jsonc"
MIGRATIONS="$TMP_ROOT/migrations"
PERSIST="$TMP_ROOT/state"
DATABASE="swenetr-d1-interruption-test"
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER="$PROJECT_ROOT/node_modules/.bin/wrangler"

command -v node >/dev/null 2>&1 || { echo "Node.js is required to run Wrangler D1 checks" >&2; exit 1; }
[[ -x "$WRANGLER" ]] || { echo "Pinned project Wrangler executable is missing: $WRANGLER" >&2; exit 1; }

cleanup() {
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

mkdir -p "$MIGRATIONS" "$PERSIST"

# Fail closed: this test database has a synthetic name and all-zero local-only ID.
cat > "$CONFIG" <<JSON
{
  "name": "$DATABASE",
  "compatibility_date": "2026-11-21",
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "$DATABASE",
      "database_id": "00000000-0000-0000-0000-000000000000",
      "migrations_dir": "migrations"
    }
  ]
}
JSON

cat > "$MIGRATIONS/0001_legacy_fixture.sql" <<'SQL'
CREATE TABLE legacy_parent (
  id TEXT PRIMARY KEY,
  amount_text TEXT NOT NULL
);
INSERT INTO legacy_parent (id, amount_text)
VALUES ('legacy-1', '900719925474099312345');
SQL

# Every D1 invocation is pinned to the disposable local emulator and isolated
# persistence path. Do not add --remote or --preview to this rehearsal.
run_local_d1() {
  for arg in "$@"; do
    case "$arg" in
      --remote*|--preview*)
        echo "Refusing unsafe Wrangler D1 flag: $arg" >&2
        return 1
        ;;
    esac
  done
  "$WRANGLER" d1 "$@" --local --config "$CONFIG" --persist-to "$PERSIST"
}

echo "Applying the valid legacy fixture migration to disposable local D1..."
[[ ! -e "$MIGRATIONS/0002_interrupted_rebuild.sql" ]] || {
  echo "Interrupted migration fixture was staged too early." >&2
  exit 1
}
run_local_d1 migrations apply "$DATABASE"

INITIAL_LEDGER="$(run_local_d1 execute "$DATABASE" --command "SELECT name FROM d1_migrations ORDER BY name;")"
printf '%s\n' "$INITIAL_LEDGER"
printf '%s' "$INITIAL_LEDGER" | grep -Fq '0001_legacy_fixture' || {
  echo "Valid legacy fixture migration was not recorded before failure injection." >&2
  exit 1
}
if printf '%s' "$INITIAL_LEDGER" | grep -Fq '0002_interrupted_rebuild'; then
  echo "Broken migration was recorded before it was introduced." >&2
  exit 1
fi

# Add the deliberately broken migration only after 0001 has been recorded.
cat > "$MIGRATIONS/0002_interrupted_rebuild.sql" <<'SQL'
CREATE TABLE migration_child (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL REFERENCES legacy_parent(id),
  amount_text TEXT NOT NULL
);
INSERT INTO migration_child (id, parent_id, amount_text)
VALUES ('child-1', 'legacy-1', '900719925474099312345');
INSERT INTO migration_table_that_does_not_exist (id)
VALUES ('injected-failure');
SQL

echo "Injecting a deterministic failure in migration 0002; failure is expected..."
if run_local_d1 migrations apply "$DATABASE"; then
  echo "Expected interrupted migration to fail, but Wrangler reported success." >&2
  exit 1
fi

# Wrangler's migration runner must roll back the failed migration as a unit:
# the earlier successful migration and its high-precision text value survive.
PARENT_ROW="$(run_local_d1 execute "$DATABASE" --command "SELECT id || ':' || amount_text FROM legacy_parent WHERE id='legacy-1';")"
printf '%s\n' "$PARENT_ROW"
printf '%s' "$PARENT_ROW" | grep -Fq 'legacy-1:900719925474099312345' || {
  echo "Legacy fixture was not preserved exactly after the injected failure." >&2
  exit 1
}

CHILD_TABLE="$(run_local_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='migration_child';")"
if printf '%s' "$CHILD_TABLE" | grep -Fq 'migration_child'; then
  echo "Failed migration left its partial table behind." >&2
  exit 1
fi

APPLIED_LEDGER="$(run_local_d1 execute "$DATABASE" --command "SELECT name FROM d1_migrations ORDER BY name;")"
printf '%s\n' "$APPLIED_LEDGER"
printf '%s' "$APPLIED_LEDGER" | grep -Fq '0001_legacy_fixture' || {
  echo "Previously successful migration is missing from D1 ledger." >&2
  exit 1
}
if printf '%s' "$APPLIED_LEDGER" | grep -Fq '0002_interrupted_rebuild'; then
  echo "Failed migration was incorrectly recorded as applied." >&2
  exit 1
fi

# Repair the not-yet-applied fixture migration in place, then prove a clean retry.
cat > "$MIGRATIONS/0002_interrupted_rebuild.sql" <<'SQL'
CREATE TABLE migration_child (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL REFERENCES legacy_parent(id),
  amount_text TEXT NOT NULL
);
INSERT INTO migration_child (id, parent_id, amount_text)
VALUES ('child-1', 'legacy-1', '900719925474099312345');
SQL

echo "Retrying the corrected forward migration..."
run_local_d1 migrations apply "$DATABASE"

CHILD_ROW="$(run_local_d1 execute "$DATABASE" --command "SELECT id || ':' || parent_id || ':' || amount_text FROM migration_child WHERE id='child-1';")"
printf '%s\n' "$CHILD_ROW"
printf '%s' "$CHILD_ROW" | grep -Fq 'child-1:legacy-1:900719925474099312345' || {
  echo "Corrected forward migration did not preserve the exact legacy amount." >&2
  exit 1
}

FK_CHECK="$(run_local_d1 execute "$DATABASE" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM pragma_foreign_key_check) THEN 'FOREIGN_KEY_VIOLATIONS' ELSE 'FOREIGN_KEY_CHECK_OK' END;")"
printf '%s\n' "$FK_CHECK"
printf '%s' "$FK_CHECK" | grep -Fq 'FOREIGN_KEY_CHECK_OK' || {
  echo "Disposable D1 foreign-key check failed after forward repair." >&2
  exit 1
}

FINAL_LEDGER="$(run_local_d1 execute "$DATABASE" --command "SELECT name FROM d1_migrations ORDER BY name;")"
printf '%s\n' "$FINAL_LEDGER"
for migration in 0001_legacy_fixture 0002_interrupted_rebuild; do
  printf '%s' "$FINAL_LEDGER" | grep -Fq "$migration" || {
    echo "Corrected migration is missing from final D1 ledger: $migration" >&2
    exit 1
  }
done

echo "PASS: Wrangler local D1 interrupted-migration rollback and corrected forward retry."
