#!/usr/bin/env bash
set -euo pipefail

CONFIG="wrangler.d1-test.jsonc"
DATABASE="swenetr-d1-test-only"

# This harness intentionally always uses Wrangler's local D1 emulator.
# Never remove --local and never add a remote database identifier here.
bunx wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --yes
# A second application must be a no-op; Wrangler's migration ledger should prevent reruns.
bunx wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --yes
bunx wrangler d1 migrations list "$DATABASE" --local --config "$CONFIG"
