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



# Start a disposable Worker bound to the same local-only D1 database and exercise batch semantics.
LOG="/tmp/swenetr-isolated-d1-worker.log"
RESPONSE="/tmp/swenetr-isolated-d1-response.json"
WRANGLER_SEND_METRICS=false bunx wrangler dev --local --config "$CONFIG" --ip 127.0.0.1 --port 8799 --log-level error >"$LOG" 2>&1 &
worker_pid=$!
trap 'kill "$worker_pid" 2>/dev/null || true' EXIT

ready=false
for attempt in $(seq 1 30); do
  code="$(curl -sS -o /dev/null -w "%{http_code}" http://127.0.0.1:8799/not-found || true)"
  if [ "$code" = "404" ]; then
    ready=true
    break
  fi
  sleep 1
done
if [ "$ready" != "true" ]; then
  cat "$LOG" >&2
  echo "Isolated local D1 test Worker did not become ready." >&2
  exit 1
fi

curl --fail --silent --show-error http://127.0.0.1:8799/__test/run -o "$RESPONSE" || {
  cat "$RESPONSE" >&2 || true
  cat "$LOG" >&2
  exit 1
}
cat "$RESPONSE"
grep -Fq '"ok":true' "$RESPONSE" || {
  echo "D1 runtime assertions failed." >&2
  exit 1
}

echo "Isolated local D1 migration and batch/eligibility tests passed."
