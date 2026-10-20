#!/usr/bin/env bash
set -euo pipefail

ROOT="$PWD"
CONFIG="$ROOT/wrangler.test.jsonc"
DB_NAME="swenetr-isolated-d1-test"
TEST_DATABASE_ID="00000000-0000-0000-0000-000000000001"

# Fail closed if this test-only config is changed to a real database identifier.
grep -Fq "\"database_id\": \"$TEST_DATABASE_ID\"" "$CONFIG" || {
  echo "Refusing D1 migration smoke test: test config no longer has its dummy database ID." >&2
  exit 1
}

# Every command is explicitly local. Never change these calls to --remote.
for migration in "$ROOT"/migrations/000*.sql; do
  # Some historical migration files are intentionally comment-only placeholders.
  if ! grep -Eq '^[[:space:]]*(CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|PRAGMA|WITH|REPLACE)[[:space:]]' "$migration"; then
    echo "Skipping comment-only migration: $(basename "$migration")"
    continue
  fi
  echo "Applying isolated local migration: $(basename "$migration")"
  bunx wrangler d1 execute "$DB_NAME" --local --config "$CONFIG" --file "$migration"
done

output="$(bunx wrangler d1 execute "$DB_NAME" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_fulfilled_order_requires_allocation','trg_commission_allocation_requires_open_order','trg_association_reward_requires_current_eligibility') ORDER BY name;")"
printf '%s\n' "$output"
for trigger in \
  trg_fulfilled_order_requires_allocation \
  trg_commission_allocation_requires_open_order \
  trg_association_reward_requires_current_eligibility; do
  grep -Fq "$trigger" <<<"$output" || {
    echo "Expected D1 guard trigger was not found after migrations: $trigger" >&2
    exit 1
  }
done

echo "Isolated local D1 migration smoke test passed."
