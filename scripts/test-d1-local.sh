#!/usr/bin/env bash
set -euo pipefail

# This harness is explicitly test-only and always uses Wrangler's local D1 emulator.
export SWENETR_D1_TEST_MODE=local
CONFIG="wrangler.d1-test.jsonc"
DATABASE="swenetr-d1-test-only"

test "${SWENETR_D1_TEST_MODE:-}" = "local" || { echo "D1 harness requires SWENETR_D1_TEST_MODE=local" >&2; exit 1; }
test -f "$CONFIG" || { echo "Missing local D1 test config: $CONFIG" >&2; exit 1; }

# Fail closed: this config must identify only the disposable local test database.
grep -Fq '"name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected Wrangler test config name" >&2; exit 1; }
grep -Fq '"database_name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected D1 test database name" >&2; exit 1; }
grep -Fq '"database_id": "00000000-0000-0000-0000-000000000000"' "$CONFIG" || { echo "D1 test config must use the local-only placeholder ID" >&2; exit 1; }
grep -Fq '"migrations_dir": "migrations"' "$CONFIG" || { echo "Unexpected D1 migrations directory" >&2; exit 1; }
test "$(grep -c '"database_id"' "$CONFIG")" -eq 1 || { echo "D1 test config must contain exactly one database ID" >&2; exit 1; }
test "$(grep -c '"database_name"' "$CONFIG")" -eq 1 || { echo "D1 test config must contain exactly one database name" >&2; exit 1; }

# Every Wrangler D1 invocation must be explicit and local. Inspect all invocations,
# not only lines with a particular shell prefix; any remote/preview flag is fatal.
if grep -nE 'wrangler[[:space:]]+d1[[:space:]]' "$0" | grep -Ev -- '--local([[:space:]]|$)'; then
  echo "Every Wrangler D1 command in this harness must include --local" >&2
  exit 1
fi
if grep -nE 'wrangler[[:space:]]+d1[[:space:]]' "$0" | grep -Eq -- '--remote|--preview'; then
  echo "Unsafe remote/preview flag found in a Wrangler D1 command" >&2
  exit 1
fi

bunx wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --yes
# A second application must be a no-op; Wrangler's migration ledger should prevent reruns.
bunx wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --yes
bunx wrangler d1 migrations list "$DATABASE" --local --config "$CONFIG"
