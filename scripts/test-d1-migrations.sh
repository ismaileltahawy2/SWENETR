#!/usr/bin/env bash
set -euo pipefail

# Report the exact command and line when a migration assertion fails in CI.
trap 'status=$?; echo "D1 migration smoke test failed at line ${LINENO}: ${BASH_COMMAND} (exit ${status})" >&2; exit "$status"' ERR

ROOT="$PWD"
CONFIG="$ROOT/wrangler.test.jsonc"
DB_NAME="swenetr-isolated-d1-test"
TEST_DATABASE_ID="00000000-0000-0000-0000-000000000001"

# Each invocation gets a fresh local persistence directory. This prevents a previous
# developer/CI run from contaminating the clean migration-upgrade test.
PERSIST_DIR="$(mktemp -d)"
LOG="$PERSIST_DIR/worker.log"
RESPONSE="$PERSIST_DIR/response.json"
worker_pid=""
cleanup() {
  if [ -n "$worker_pid" ]; then kill "$worker_pid" 2>/dev/null || true; fi
  rm -rf "$PERSIST_DIR"
}
trap cleanup EXIT

# Fail closed if this test-only config is changed to a real database identifier.
grep -Fq "\"database_id\": \"$TEST_DATABASE_ID\"" "$CONFIG" || {
  echo "Refusing D1 migration smoke test: test config no longer has its dummy database ID." >&2
  exit 1
}

# Every command is explicitly local and uses disposable persistence.
for migration in "$ROOT"/migrations/[0-9][0-9][0-9][0-9]_*.sql; do
  if ! grep -Eq '^[[:space:]]*(CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|PRAGMA|WITH|REPLACE)[[:space:]]' "$migration"; then
    echo "Skipping comment-only migration: $(basename "$migration")"
    continue
  fi
  echo "Applying isolated local migration: $(basename "$migration")"
  bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$migration"
done

# Migration 0010 must be applied in the clean-upgrade path, not silently skipped.
referral_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'users.referral_code' AS invariant WHERE EXISTS (SELECT 1 FROM pragma_table_info('users') WHERE name='referral_code') UNION ALL SELECT 'signup_referral_attributions' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='signup_referral_attributions') UNION ALL SELECT 'idx_users_referral_code' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_users_referral_code');")"
printf '%s\n' "$referral_schema"
for invariant in users.referral_code signup_referral_attributions idx_users_referral_code; do
  grep -Fq "$invariant" <<<"$referral_schema" || {
    echo "Signup referral migration invariant missing: $invariant" >&2
    exit 1
  }
done

# Migration 0017 replaces the obsolete full-only reversal guard with the owner-approved partial-reversal guard.
reversal_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_beneficiary_ledger_reversal_full_once','trg_beneficiary_ledger_reversal_not_above_earning') ORDER BY name;")"
printf '%s\\n' "$reversal_schema"
grep -Fq "trg_beneficiary_ledger_reversal_not_above_earning" <<<"$reversal_schema" || {
  echo "Partial-reversal amount/identity guard trigger is missing after migrations." >&2
  exit 1
}
if grep -Fq "trg_beneficiary_ledger_reversal_full_once" <<<"$reversal_schema"; then
  echo "Obsolete full-only reversal trigger remains installed after migration 0017." >&2
  exit 1
fi

adjustment_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'trg_beneficiary_ledger_adjustment_requires_policy' AS invariant WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_beneficiary_ledger_adjustment_requires_policy');")"
printf '%s\\n' "$adjustment_schema"
grep -Fq "trg_beneficiary_ledger_adjustment_requires_policy" <<<"$adjustment_schema" || {
  echo "Fail-closed ledger adjustment trigger is missing after migrations." >&2
  exit 1
}

# Migration 0014 must persist immutable, evidence-backed per-mechanism referral decisions.
echo "Checking migration 0014 decision table and four guards"
entitlement_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'referral_entitlement_decisions' AS invariant WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='referral_entitlement_decisions') UNION ALL SELECT 'trg_referral_entitlement_decision_amount_valid' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_referral_entitlement_decision_amount_valid') UNION ALL SELECT 'trg_referral_entitlement_latest_amounts_conserved' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_referral_entitlement_latest_amounts_conserved') UNION ALL SELECT 'trg_referral_entitlement_decisions_no_update' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_referral_entitlement_decisions_no_update') UNION ALL SELECT 'trg_referral_entitlement_decisions_no_delete' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_referral_entitlement_decisions_no_delete');")"
printf '%s\\n' "$entitlement_schema"
for invariant in referral_entitlement_decisions trg_referral_entitlement_decision_amount_valid trg_referral_entitlement_latest_amounts_conserved trg_referral_entitlement_decisions_no_update trg_referral_entitlement_decisions_no_delete; do
  grep -Fq "$invariant" <<<"$entitlement_schema" || {
    echo "Referral entitlement evidence invariant missing: $invariant" >&2
    exit 1
  }
done

# Migrations 0015–0016 must preserve sequential, auditable decision history.
echo "Checking referral decision revision and audit metadata guards"
referral_audit_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'trg_referral_entitlement_revision_sequential' AS invariant WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_referral_entitlement_revision_sequential') UNION ALL SELECT 'trg_referral_entitlement_audit_metadata_nonempty' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_referral_entitlement_audit_metadata_nonempty');")"
printf '%s\\n' "$referral_audit_schema"
for invariant in trg_referral_entitlement_revision_sequential trg_referral_entitlement_audit_metadata_nonempty; do
  grep -Fq "$invariant" <<<"$referral_audit_schema" || {
    echo "Referral decision audit invariant missing: $invariant" >&2
    exit 1
  }
done

# Reapplying migrations 0015–0016 must be safe and preserve both audit guards.
echo "Reapplying migrations 0015 and 0016 to verify referral audit-guard idempotency"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0015_sequential_referral_decision_revisions.sql"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0016_referral_decision_audit_metadata.sql"
referral_audit_guard_count="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'REFERRAL_AUDIT_GUARDS_OK' AS invariant WHERE (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('trg_referral_entitlement_revision_sequential','trg_referral_entitlement_audit_metadata_nonempty')) = 2;")"
printf '%s\\n' "$referral_audit_guard_count"
grep -Fq 'REFERRAL_AUDIT_GUARDS_OK' <<<"$referral_audit_guard_count" || {
  echo "Referral decision audit guards were not preserved after reapplying migrations 0015–0016." >&2
  exit 1
}

# Migration 0011 must persist resolved referral ownership and make attribution immutable.
order_referral_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'orders.referral_user_id' AS invariant WHERE EXISTS (SELECT 1 FROM pragma_table_info('orders') WHERE name='referral_user_id') UNION ALL SELECT 'idx_orders_referral_user_created' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_orders_referral_user_created') UNION ALL SELECT 'trg_orders_referral_attribution_immutable' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_orders_referral_attribution_immutable');")"
printf '%s\\n' "$order_referral_schema"
for invariant in orders.referral_user_id idx_orders_referral_user_created trg_orders_referral_attribution_immutable; do
  grep -Fq "$invariant" <<<"$order_referral_schema" || {
    echo "Order referral ownership invariant missing: $invariant" >&2
    exit 1
  }
done

# Exercise the order-referral immutability trigger, not merely its existence.
# Use disposable fixture rows and require an attempted attribution rewrite to fail.
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "INSERT INTO users (id,full_name,email,password_hash,password_salt,role,referral_code) VALUES ('test-referral-owner','Referral Owner','referral-owner@test.invalid','test-hash','test-salt','customer','SWN-TEST-OWNER'); INSERT INTO orders (id,product_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status,referral_user_id) VALUES ('test-referral-order','seed-product-phone','Test Customer','0000000000','Test Address',1,100,100,'EGP','pending','SWN-TEST-OWNER','pending','test-referral-owner');"
if bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "UPDATE orders SET referral_user_id=NULL WHERE id='test-referral-order';"; then
  echo "Order referral attribution trigger allowed a forbidden rewrite." >&2
  exit 1
else
  echo "Order referral attribution immutability trigger rejected rewrite as expected."
fi

# The same database guard must also reject changing the human-readable referral code.
if bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "UPDATE orders SET referral_code='SWN-CHANGED-CODE' WHERE id='test-referral-order';"; then
  echo "Order referral-code trigger allowed a forbidden rewrite." >&2
  exit 1
else
  echo "Order referral-code immutability trigger rejected rewrite as expected."
fi

# Migration 0006 uses guarded CREATE TRIGGER IF NOT EXISTS statements; reapplying
# it must be safe and must leave all three invariants installed exactly once.
echo "Reapplying migration 0006 to verify trigger-install idempotency"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0006_fulfillment_allocation_invariant.sql"

output="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_fulfilled_order_requires_allocation','trg_commission_allocation_requires_open_order','trg_association_reward_requires_current_eligibility') ORDER BY name;")"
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

# Reapplying migration 0014 must preserve the immutable referral decision guards.
echo "Reapplying migration 0014 to verify referral decision guard idempotency"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0014_referral_entitlement_decisions.sql"
echo "Checking migration 0014 re-application idempotency"
entitlement_guard_count="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'REFERRAL_GUARDS_OK' AS invariant WHERE (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('trg_referral_entitlement_decision_amount_valid','trg_referral_entitlement_latest_amounts_conserved','trg_referral_entitlement_decisions_no_update','trg_referral_entitlement_decisions_no_delete')) = 4;")"
printf '%s\\n' "$entitlement_guard_count"
grep -Fq 'REFERRAL_GUARDS_OK' <<<"$entitlement_guard_count" || {
  echo "Referral entitlement decision guards were not preserved after reapplying migration 0014." >&2
  exit 1
}

# Reapplying migrations 0017, 0013, and 0021 must preserve all approved financial guards.
echo "Reapplying migrations 0017, 0013, and 0021 to verify financial-guard idempotency"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0017_partial_beneficiary_reversals.sql"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0013_disable_unimplemented_ledger_adjustments.sql"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0021_canonical_ledger_currency.sql"
echo "Checking migration 0017/0013/0021 financial guard idempotency"
financial_guard_count="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'FINANCIAL_GUARDS_OK' AS invariant WHERE (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('trg_beneficiary_ledger_reversal_not_above_earning','trg_beneficiary_ledger_adjustment_requires_policy','trg_beneficiary_ledger_currency_canonical')) = 3 AND NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_beneficiary_ledger_reversal_full_once');")"
printf '%s\n' "$financial_guard_count"
grep -Fq 'FINANCIAL_GUARDS_OK' <<<"$financial_guard_count" || {
  echo "Financial guard triggers (including canonical currency guard) were not preserved after reapplying migrations." >&2
  exit 1
}

# Migration 0018 must install the allocation/mechanism identity guard and be safe to reapply.
echo "Checking migration 0018 reversal allocation/mechanism guard"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0018_reversal_allocation_mechanism_match.sql"
reversal_identity_guard="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'REVERSAL_IDENTITY_GUARD_OK' AS invariant WHERE (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='trg_beneficiary_ledger_reversal_same_allocation_mechanism') = 1;")"
printf '%s\\n' "$reversal_identity_guard"
grep -Fq 'REVERSAL_IDENTITY_GUARD_OK' <<<"$reversal_identity_guard" || {
  echo "Reversal allocation/mechanism identity guard is missing after migration 0018." >&2
  exit 1
}

# Migration 0019 must install the cumulative-reversal guard/operation schema and
# all fail-closed triggers. Presence checks do not prove a trusted writer exists.
echo "Checking migration 0019 cumulative reversal guard schema"
reversal_guard_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'beneficiary_reversal_guards' AS invariant WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='beneficiary_reversal_guards') UNION ALL SELECT 'beneficiary_reversal_operations' WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='beneficiary_reversal_operations') UNION ALL SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_beneficiary_reversal_guard_initialize_clean','trg_beneficiary_reversal_guard_state_integrity','trg_beneficiary_reversal_operation_validate','trg_beneficiary_reversal_guard_advance','trg_beneficiary_ledger_reversal_requires_guard','trg_beneficiary_reversal_operation_commit','trg_beneficiary_reversal_operation_immutable','trg_beneficiary_reversal_operation_no_delete','trg_beneficiary_reversal_guard_no_delete') ORDER BY name;")"
reversal_operation_column="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'reversal_entry_id' AS invariant FROM pragma_table_info('beneficiary_reversal_operations') WHERE name='reversal_entry_id' AND [notnull]=1;")"
printf '%s\\n' "$reversal_operation_column"
grep -Fq 'reversal_entry_id' <<<"$reversal_operation_column" || {
  echo "Cumulative reversal operation must persist a non-null reversal_entry_id." >&2
  exit 1
}
printf '%s\\n' "$reversal_guard_schema"
for invariant in \
  beneficiary_reversal_guards \
  beneficiary_reversal_operations \
  trg_beneficiary_reversal_guard_initialize_clean \
  trg_beneficiary_reversal_guard_state_integrity \
  trg_beneficiary_reversal_operation_validate \
  trg_beneficiary_reversal_guard_advance \
  trg_beneficiary_ledger_reversal_requires_guard \
  trg_beneficiary_reversal_operation_commit \
  trg_beneficiary_reversal_operation_immutable \
  trg_beneficiary_reversal_operation_no_delete \
  trg_beneficiary_reversal_guard_no_delete; do
  grep -Fq "$invariant" <<<"$reversal_guard_schema" || {
    echo "Cumulative reversal guard invariant missing after migration 0019: $invariant" >&2
    exit 1
  }
done
echo "Reapplying migration 0019 to verify cumulative reversal guard idempotency"
bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --file "$ROOT/migrations/0019_beneficiary_reversal_guard.sql"
reversal_guard_count="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'REVERSAL_GUARD_SCHEMA_OK' AS invariant WHERE (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('trg_beneficiary_reversal_guard_initialize_clean','trg_beneficiary_reversal_guard_state_integrity','trg_beneficiary_reversal_operation_validate','trg_beneficiary_reversal_guard_advance','trg_beneficiary_ledger_reversal_requires_guard','trg_beneficiary_reversal_operation_commit','trg_beneficiary_reversal_operation_immutable','trg_beneficiary_reversal_operation_no_delete','trg_beneficiary_reversal_guard_no_delete')) = 9;")"
printf '%s\\n' "$reversal_guard_count"
grep -Fq "REVERSAL_GUARD_SCHEMA_OK" <<<"$reversal_guard_count" || {
  echo "Cumulative reversal guard triggers were not preserved after reapplying migration 0019." >&2
  exit 1
}

# Migration 0020 must preserve the immutable surplus-ledger index and triggers,
# and its CHECK vocabulary must include the reason emitted by fulfillment.
echo "Checking migration 0020 budget-surplus schema and guards"
surplus_schema="$(bunx wrangler d1 execute "$DB_NAME" --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --command "SELECT 'no_qualifying_referral_mechanism' AS invariant WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='budget_surplus_entries' AND sql LIKE '%no_qualifying_referral_mechanism%') UNION ALL SELECT name FROM sqlite_master WHERE type IN ('index','trigger') AND name IN ('idx_budget_surplus_allocation','trg_budget_surplus_financial_facts_immutable','trg_budget_surplus_no_delete') ORDER BY invariant;")"
printf '%s\n' "$surplus_schema"
for invariant in \
  no_qualifying_referral_mechanism \
  idx_budget_surplus_allocation \
  trg_budget_surplus_financial_facts_immutable \
  trg_budget_surplus_no_delete; do
  grep -Fq "$invariant" <<<"$surplus_schema" || {
    echo "Budget-surplus schema invariant missing after migration 0020: $invariant" >&2
    exit 1
  }
done

# Start a disposable Worker against the same local-only D1 store.
WRANGLER_SEND_METRICS=false bunx wrangler dev --local --persist-to "$PERSIST_DIR" --config "$CONFIG" --ip 127.0.0.1 --port 8799 --log-level error >"$LOG" 2>&1 &
worker_pid=$!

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

# Preserve the response body even on HTTP 500 so the failing runtime assertion is visible in CI.
http_code="$(curl --silent --show-error -o "$RESPONSE" -w "%{http_code}" http://127.0.0.1:8799/__test/run)" || {
  cat "$LOG" >&2
  exit 1
}
cat "$RESPONSE"
if [ "$http_code" != "200" ]; then
  echo "D1 runtime Worker returned HTTP $http_code; response body and Worker log are shown above." >&2
  cat "$LOG" >&2
  exit 1
fi
grep -Fq '"ok":true' "$RESPONSE" || {
  echo "D1 runtime assertions failed." >&2
  exit 1
}

echo "Isolated local D1 migration, migration-0006 idempotency, and batch/eligibility tests passed."
