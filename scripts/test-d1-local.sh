#!/usr/bin/env bash
set -euo pipefail

CONFIG="wrangler.d1-test.jsonc"
DATABASE="swenetr-d1-test-only"

# Only the package's explicit test script may invoke this harness.
if [[ "${SWENETR_D1_TEST_MODE:-}" != "1" ]]; then
  echo "Refusing D1 test command: SWENETR_D1_TEST_MODE=1 is required" >&2
  exit 1
fi

# Fail closed if this harness is changed to point at a non-test database.
test -f "$CONFIG" || { echo "Missing local D1 test config: $CONFIG" >&2; exit 1; }
node - "$CONFIG" <<'NODE'
const fs = require("node:fs");
const config = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const exactKeys = (value, expected) => value !== null
  && typeof value === "object"
  && !Array.isArray(value)
  && Object.keys(value).sort().join(",") === [...expected].sort().join(",");
const expectedTopLevelKeys = [
  "$schema", "name", "main", "compatibility_date",
  "compatibility_flags", "observability", "d1_databases",
];
const expectedDatabaseKeys = [
  "binding", "database_name", "database_id", "migrations_dir",
];
const databases = config?.d1_databases;
const valid = exactKeys(config, expectedTopLevelKeys)
  && config.$schema === "./node_modules/wrangler/config-schema.json"
  && config.name === "swenetr-d1-test-only"
  && config.main === "src/server.ts"
  && config.compatibility_date === "2026-10-12"
  && Array.isArray(config.compatibility_flags)
  && config.compatibility_flags.length === 1
  && config.compatibility_flags[0] === "nodejs_compat"
  && exactKeys(config.observability, ["enabled"])
  && config.observability.enabled === true
  && Array.isArray(databases)
  && databases.length === 1
  && exactKeys(databases[0], expectedDatabaseKeys)
  && databases[0].binding === "DB"
  && databases[0].database_name === "swenetr-d1-test-only"
  && databases[0].database_id === "00000000-0000-0000-0000-000000000000"
  && databases[0].migrations_dir === "migrations";
if (!valid) {
  console.error("Unexpected D1 test config; rejected before any Wrangler D1 operation");
  process.exit(1);
}
NODE
grep -Fq '"name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected Wrangler test config name" >&2; exit 1; }
grep -Fq '"database_name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected D1 test database name" >&2; exit 1; }
grep -Fq '"database_id": "00000000-0000-0000-0000-000000000000"' "$CONFIG" || { echo "D1 test config must use the local-only placeholder ID" >&2; exit 1; }
grep -Fq '"migrations_dir": "migrations"' "$CONFIG" || { echo "Unexpected D1 migrations directory" >&2; exit 1; }

# This harness intentionally always uses Wrangler's local D1 emulator.
# Never remove --local, add --remote, or add a remote database identifier here.
if grep -E '^[[:space:]]*bunx wrangler d1 ' "$0" | grep -Ev -- '--local'; then
  echo "Every Wrangler D1 command in this harness must include --local" >&2
  exit 1
fi
if grep -E '^[[:space:]]*bunx wrangler d1 ' "$0" | grep -Eq -- '--remote|--preview'; then
  echo "Unsafe remote/preview flag found in a Wrangler D1 command" >&2
  exit 1
fi

bunx wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --yes
# A second application must be a no-op; Wrangler's migration ledger should prevent reruns.
bunx wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --yes
bunx wrangler d1 migrations list "$DATABASE" --local --config "$CONFIG"
