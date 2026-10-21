#!/usr/bin/env bash
set -Eeuo pipefail

# Free local verification for SWENETR.
# This script only installs project dependencies and runs checks/builds.
# It does not deploy, migrate a database, or contact production services.

if ! command -v bun >/dev/null 2>&1; then
  echo "ERROR: Bun is not installed."
  echo "Install Bun from https://bun.sh/docs/installation, then reopen your terminal."
  exit 127
fi

echo "== 1/6: Install locked dependencies =="
bun install --frozen-lockfile

echo "== 2/6: Check UI contract =="
bun run check:ui

echo "== 3/6: Check SWENETR adaptation contract =="
bun run check:adapted

echo "== 4/6: Typecheck =="
bun run typecheck

echo "== 5/6: Automated tests =="
bun run test

echo "== 6/6: Production and Cloudflare builds =="
bun run build
bun run build:cloudflare

echo
echo "PASS: All configured local verification commands completed successfully."
echo "Note: this does not verify a deployed production site or apply database migrations."
