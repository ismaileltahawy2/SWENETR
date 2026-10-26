#!/usr/bin/env bash
set -euo pipefail

ROOT="$PWD"
CONFIG="$ROOT/wrangler.http-test.jsonc"
DB_NAME="swenetr-http-entry-test"
TEST_DATABASE_ID="00000000-0000-0000-0000-000000000001"

# This smoke test is intentionally limited to the built production-shaped Worker entry.
# It does NOT claim server-function authentication coverage.
PERSIST_DIR="$(mktemp -d)"
LOG="$PERSIST_DIR/worker.log"
BODY="$PERSIST_DIR/home.html"
HEADERS="$PERSIST_DIR/headers.txt"
worker_pid=""
cleanup() {
  if [ -n "$worker_pid" ]; then kill "$worker_pid" 2>/dev/null || true; fi
  rm -rf "$PERSIST_DIR"
}
trap cleanup EXIT

grep -Fq "\"database_id\": \"$TEST_DATABASE_ID\"" "$CONFIG" || {
  echo "Refusing HTTP-entry smoke test: test config no longer has the dummy database ID." >&2
  exit 1
}
test -f "$ROOT/dist/server/index.js" || {
  echo "Missing dist/server/index.js; run bun run build:cloudflare first." >&2
  exit 1
}
test -d "$ROOT/dist/client" || {
  echo "Missing dist/client; run bun run build:cloudflare first." >&2
  exit 1
}

# Initialize only disposable local D1, never a remote database.
for migration in "$ROOT"/migrations/[0-9][0-9][0-9][0-9]_*.sql; do
  if grep -Eq '^[[:space:]]*(CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|PRAGMA|WITH|REPLACE)[[:space:]]' "$migration"; then
    bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$migration"
  fi
done

WRANGLER_SEND_METRICS=false bunx wrangler dev --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --ip 127.0.0.1 --port 8801 --log-level error >"$LOG" 2>&1 &
worker_pid=$!

ready=false
for attempt in $(seq 1 30); do
  code="$(curl -sS -o "$BODY" -D "$HEADERS" -w "%{http_code}" http://127.0.0.1:8801/ || true)"
  if [ "$code" = "200" ]; then
    ready=true
    break
  fi
  if ! kill -0 "$worker_pid" 2>/dev/null; then break; fi
  sleep 1
done
if [ "$ready" != "true" ]; then
  cat "$LOG" >&2
  echo "Built SWENETR HTTP entry did not return HTTP 200 for /." >&2
  exit 1
fi

grep -qi '^content-type: text/html' "$HEADERS" || {
  cat "$HEADERS" >&2
  echo "Built SWENETR HTTP entry returned 200 but not HTML." >&2
  exit 1
}
grep -Fq 'SWENETR' "$BODY" || {
  echo "Built SWENETR homepage response did not contain the expected app identity." >&2
  exit 1
}

echo "Built SWENETR Worker HTTP-entry smoke test passed (GET / returned HTML with SWENETR identity)."
echo "Scope limitation: this does not test TanStack server-function POST transport, sessions, authorization, or commerce mutations."
