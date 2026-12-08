#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

CONFIG="$PROJECT_ROOT/wrangler.d1-test.jsonc"
DATABASE="swenetr-d1-test-only"
WRANGLER="$PROJECT_ROOT/node_modules/.bin/wrangler"
TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/swenetr-d1-local.XXXXXX")"
PERSIST="$TMP_ROOT/persist"

cleanup() {
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

test -x "$WRANGLER" || {
  echo "Pinned project Wrangler executable is missing: $WRANGLER" >&2
  exit 1
}
mkdir -p "$PERSIST"

# Fail closed if this harness is changed to point at a non-test database.
test -f "$CONFIG" || { echo "Missing local D1 test config: $CONFIG" >&2; exit 1; }
grep -Fq '"name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected Wrangler test config name" >&2; exit 1; }
grep -Fq '"database_name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected D1 test database name" >&2; exit 1; }
grep -Fq '"database_id": "00000000-0000-0000-0000-000000000000"' "$CONFIG" || { echo "D1 test config must use the local-only placeholder ID" >&2; exit 1; }
grep -Fq '"migrations_dir": "migrations"' "$CONFIG" || { echo "Unexpected D1 migrations directory" >&2; exit 1; }

# Preserve the established duplicate numeric prefixes already present in
# migration history, while requiring their exact inventory. This catches new
# collisions and accidental additions to an existing duplicate sequence.
ACTUAL_DUPLICATE_MIGRATION_VERSIONS="$(for MIGRATION_FILE in migrations/[0-9]*_*.sql; do
  test -f "$MIGRATION_FILE" || continue
  basename "$MIGRATION_FILE" | sed 's/_.*//'
done | LC_ALL=C sort | uniq -c | awk '$1 > 1 { printf "%s:%s\n", $2, $1 }')"
EXPECTED_DUPLICATE_MIGRATION_VERSIONS="$(printf '%s\n' \
  '0116:2' \
  '0117:2' \
  '0118:3' \
  '0119:2' \
  '0122:2' \
  '0123:2' \
  '0268:2' \
  '0326:3' \
  '0329:2')"
if [[ "$ACTUAL_DUPLICATE_MIGRATION_VERSIONS" != "$EXPECTED_DUPLICATE_MIGRATION_VERSIONS" ]]; then
  echo "D1 migration numeric-prefix collisions differ from the reviewed inventory:" >&2
  diff -u <(printf '%s\n' "$EXPECTED_DUPLICATE_MIGRATION_VERSIONS") \
    <(printf '%s\n' "$ACTUAL_DUPLICATE_MIGRATION_VERSIONS") || true
  exit 1
fi

# Invoke Wrangler through its Node.js CLI entry point, never through Bun.
# Every command is forced into this run's disposable local D1 persistence store.
# Remote and preview modes are rejected even if a future caller adds such a flag.
wrangler() {
  if [[ "${1:-}" != "d1" ]]; then
    echo "D1 harness only permits Wrangler D1 commands." >&2
    return 1
  fi

  local has_local=0
  for arg in "$@"; do
    case "$arg" in
      --local) has_local=1 ;;
      --remote|--remote=*|--preview|--preview=*)
        echo "Refusing unsafe Wrangler D1 flag: $arg" >&2
        return 1
        ;;
    esac
  done

  if [[ "$has_local" -ne 1 ]]; then
    echo "Every Wrangler D1 command must explicitly include --local." >&2
    return 1
  fi

  "$WRANGLER" "$@" --persist-to "$PERSIST"
}

# Wrangler skips the confirmation prompt in non-interactive CI; --yes is not a supported flag.
wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG"
# A second application must be a no-op; Wrangler's migration ledger should prevent reruns.
wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG"
wrangler d1 migrations list "$DATABASE" --local --config "$CONFIG"

# Verify Wrangler's actual local migration ledger contains every checked-in SQL migration.
# This catches a migration file that exists in the repository but was skipped by the runner.
MIGRATION_LEDGER="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM d1_migrations ORDER BY name;")"
printf '%s\n' "$MIGRATION_LEDGER"
for MIGRATION_FILE in migrations/[0-9]*_*.sql; do
  test -f "$MIGRATION_FILE" || continue
  MIGRATION_NAME="${MIGRATION_FILE##*/}"
  MIGRATION_NAME="${MIGRATION_NAME%.sql}"
  printf '%s' "$MIGRATION_LEDGER" | grep -Fq "$MIGRATION_NAME" || {
    echo "D1 migration ledger check failed: $MIGRATION_NAME is not recorded as applied" >&2
    exit 1
  }
done

# Also reject stale/orphaned ledger rows. Presence-only checks above would miss a
# deleted or renamed migration that remains recorded in d1_migrations.
EXPECTED_MIGRATIONS="$(for MIGRATION_FILE in migrations/[0-9]*_*.sql; do
  test -f "$MIGRATION_FILE" || continue
  MIGRATION_NAME="${MIGRATION_FILE##*/}"
  printf '%s\n' "${MIGRATION_NAME%.sql}"
done | LC_ALL=C sort)"
ACTUAL_MIGRATIONS="$(printf '%s\n' "$MIGRATION_LEDGER" |
  grep -Eo '[0-9]+_[A-Za-z0-9_-]+' |
  LC_ALL=C sort -u || true)"
if [[ "$ACTUAL_MIGRATIONS" != "$EXPECTED_MIGRATIONS" ]]; then
  echo "D1 migration ledger does not exactly match checked-in migration filenames." >&2
  diff -u <(printf '%s\n' "$EXPECTED_MIGRATIONS") <(printf '%s\n' "$ACTUAL_MIGRATIONS") || true
  exit 1
fi

# PRAGMA foreign_key_check returns rows; merely placing it in a migration does not
# make a migration runner fail when violations exist. Assert the final D1 schema.
FOREIGN_KEY_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM pragma_foreign_key_check) THEN 'FOREIGN_KEY_VIOLATIONS' ELSE 'FOREIGN_KEY_CHECK_OK' END AS result;")"
printf '%s\n' "$FOREIGN_KEY_CHECK"
printf '%s' "$FOREIGN_KEY_CHECK" | grep -Fq 'FOREIGN_KEY_CHECK_OK' || {
  echo "D1 smoke check failed: migrated schema contains foreign-key violations" >&2
  exit 1
}

# Smoke-check the migrated schema itself, not only Wrangler's migration ledger.
# Keep all execution local and bound to the test-only config above.
ORDER_COLUMNS="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('orders') WHERE name IN ('commission_basis_minor','customer_user_id','commission_snapshot_required','commission_policy_version','commission_transaction_kind','commission_rate_rule_version','commission_rate_basis_points','commission_payer_rule_version','commission_payer','commission_split_rule_version','commission_total_minor','buyer_commission_minor','seller_commission_minor','buyer_payable_total_minor','seller_net_minor','referral_tree_rule_version');")"
printf '%s\n' "$ORDER_COLUMNS"
printf '%s' "$ORDER_COLUMNS" | grep -Fq 'commission_basis_minor' || {
  echo "D1 smoke check failed: orders.commission_basis_minor is missing after migrations" >&2
  exit 1
}

printf '%s' "$ORDER_COLUMNS" | grep -Fq 'customer_user_id' || {
  echo "D1 smoke check failed: orders.customer_user_id is missing after migrations" >&2
  exit 1
}

# The approved buyer-paid commission snapshot must be present on the migrated orders table.
for COLUMN in commission_snapshot_required commission_policy_version commission_transaction_kind commission_rate_rule_version commission_rate_basis_points commission_payer_rule_version commission_payer commission_split_rule_version commission_total_minor buyer_commission_minor seller_commission_minor buyer_payable_total_minor seller_net_minor referral_tree_rule_version; do
  printf '%s' "$ORDER_COLUMNS" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: orders.$COLUMN is missing after migrations" >&2
    exit 1
  }
done

for TRIGGER in trg_orders_buyer_commission_snapshot_insert_guard trg_orders_buyer_commission_snapshot_immutable trg_orders_fulfillment_requires_buyer_commission_snapshot trg_commission_allocation_matches_buyer_paid_order_snapshot trg_fulfilled_order_requires_matching_buyer_paid_snapshot trg_fulfilled_order_requires_buyer_paid_snapshot; do
  SNAPSHOT_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$SNAPSHOT_TRIGGER_CHECK"
  printf '%s' "$SNAPSHOT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: buyer-paid order snapshot guard $TRIGGER is missing" >&2
    exit 1
  }
done


# Migration 0326 replaces the D1-depth-sensitive monolithic effect-intent
# insert guard with equivalent bounded task/dispatch/lease/workload/grant/policy
# guards. Assert every independent validation trigger survives local D1 apply.
for TRIGGER in \
  trg_agent_effect_intent_insert_guard \
  trg_agent_effect_intent_insert_dispatch_guard \
  trg_agent_effect_intent_insert_lease_guard \
  trg_agent_effect_intent_insert_workload_guard \
  trg_agent_effect_intent_insert_grant_guard \
  trg_agent_effect_intent_insert_policy_guard; do
  EFFECT_INTENT_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EFFECT_INTENT_GUARD_CHECK"
  printf '%s' "$EFFECT_INTENT_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split agent effect-intent guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Migrations 0200/0218 split the execution-attempt authority proof into bounded
# guards. The canonical trigger remains scalar-only; each authority domain
# is checked independently and all insert guards must survive D1 application.
for TRIGGER in \
  trg_agent_effect_attempt_insert_guard \
  trg_agent_effect_attempt_insert_effect_identity_guard \
  trg_agent_effect_attempt_insert_digest_guard \
  trg_agent_effect_attempt_insert_lifetime_guard \
  trg_agent_effect_attempt_insert_task_guard \
  trg_agent_effect_attempt_insert_lease_dispatch_guard \
  trg_agent_effect_attempt_insert_workload_guard \
  trg_agent_effect_attempt_insert_grant_guard \
  trg_agent_effect_attempt_insert_policy_guard \
  trg_agent_effect_attempt_insert_approval_guard \
  trg_agent_effect_attempt_insert_owner_authority_guard \
  trg_agent_effect_attempt_insert_human_reviewer_guard \
  trg_agent_effect_attempt_approval_guard \
  trg_agent_effect_attempt_approval_revocation_guard \
  trg_agent_effect_attempt_owner_reviewer_guard \
  trg_agent_effect_attempt_human_reviewer_guard \
  trg_agent_effect_attempt_human_reviewer_revocation_guard \
  trg_agent_effect_attempt_no_approval_authorization_guard \
  trg_agent_effect_attempt_supported_approval_class_guard \
  trg_agent_effect_no_approval_attempt_authority_binding; do
  EFFECT_ATTEMPT_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EFFECT_ATTEMPT_GUARD_CHECK"
  printf '%s' "$EFFECT_ATTEMPT_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split execution-attempt guard $TRIGGER is missing" >&2
    exit 1
  }
done

ATTEMPT_DIGEST_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_digest_guard';")"
printf '%s' "$ATTEMPT_DIGEST_GUARD_SQL" | grep -Fq "e.approval_class IN ('none','human','owner')" || {
  echo "D1 smoke check failed: execution-attempt digest guard excludes a supported approval class" >&2
  exit 1
}

ATTEMPT_SHAPE_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_guard';")"
printf '%s' "$ATTEMPT_SHAPE_GUARD_SQL" | grep -Fq "NEW.status<>'started'" || {
  echo "D1 smoke check failed: execution-attempt shape guard lost its started-state check" >&2
  exit 1
}
if printf '%s' "$ATTEMPT_SHAPE_GUARD_SQL" | grep -Fq 'NOT EXISTS'; then
  echo "D1 smoke check failed: canonical execution-attempt trigger is still monolithic" >&2
  exit 1
fi

ATTEMPT_IDENTITY_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_effect_identity_guard';")"
for REQUIRED_SQL in "e.status='executing'" 'e.effect_id=NEW.effect_id' 'e.workload_id=NEW.workload_id' 'e.lease_id=NEW.lease_id'; do
  printf '%s' "$ATTEMPT_IDENTITY_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt identity binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ATTEMPT_TASK_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_task_guard';")"
for REQUIRED_SQL in "t.status='running'" 't.current_lease_id=e.lease_id' 't.execution_started_at_epoch_seconds IS NOT NULL'; do
  printf '%s' "$ATTEMPT_TASK_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt task binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ATTEMPT_LIFETIME_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_lifetime_guard';")"
for REQUIRED_SQL in 'e.expires_at_epoch_seconds>NEW.started_at_epoch_seconds' "e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)"; do
  printf '%s' "$ATTEMPT_LIFETIME_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt lifetime binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ATTEMPT_HUMAN_REVIEWER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_human_reviewer_guard';")"
for REQUIRED_SQL in "reviewer.status='active'" 'reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds' 'reviewer.tenant_id=t.tenant_id'; do
  printf '%s' "$ATTEMPT_HUMAN_REVIEWER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt human reviewer binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0218 splits no-approval authorization into bounded task, dispatch,
# lease, workload, capability, policy and anti-parallel-approval checks.
for TRIGGER in \
  trg_agent_effect_no_approval_authorization_insert_guard \
  trg_agent_effect_no_approval_authorization_task_guard \
  trg_agent_effect_no_approval_authorization_dispatch_guard \
  trg_agent_effect_no_approval_authorization_lease_guard \
  trg_agent_effect_no_approval_authorization_workload_guard \
  trg_agent_effect_no_approval_authorization_capability_guard \
  trg_agent_effect_no_approval_authorization_policy_guard \
  trg_agent_effect_no_approval_authorization_reject_existing_approval_guard; do
  NO_APPROVAL_AUTH_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$NO_APPROVAL_AUTH_GUARD_CHECK"
  printf '%s' "$NO_APPROVAL_AUTH_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split no-approval authorization guard $TRIGGER is missing" >&2
    exit 1
  }
done

NO_APPROVAL_SHAPE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_no_approval_authorization_insert_guard';")"
for REQUIRED_SQL in "e.approval_class='none'" 'e.approval_id IS NULL' 'e.expires_at_epoch_seconds>CAST(strftime'; do
  printf '%s' "$NO_APPROVAL_SHAPE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: no-approval authorization shape is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

NO_APPROVAL_CAPABILITY_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_no_approval_authorization_capability_guard';")"
for REQUIRED_SQL in "g.status='active'" "c.approval_class='none'" 'g.resource_id=e.resource_id'; do
  printf '%s' "$NO_APPROVAL_CAPABILITY_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: no-approval capability scope is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0332 splits cancellation finalization's relational snapshot binding
# from its serialized JSON shape proof while retaining both exact constraints.
for TRIGGER in \
  trg_agent_cancellation_finalization_insert_guard \
  trg_agent_cancellation_finalization_case_snapshot_binding_guard \
  trg_agent_cancellation_finalization_snapshot_shape_guard; do
  CANCELLATION_FINALIZATION_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\\n' "$CANCELLATION_FINALIZATION_GUARD_CHECK"
  printf '%s' "$CANCELLATION_FINALIZATION_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split cancellation-finalization guard $TRIGGER is missing" >&2
    exit 1
  }
done

CANCELLATION_SNAPSHOT_SHAPE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_cancellation_finalization_snapshot_shape_guard';")"
for REQUIRED_SQL in "'$.schemaVersion'" "'$.sourceRevision'" "'$.mission.mission_id'" "'$.decision.decision_id'" "'$.fence.fence_id'"; do
  printf '%s' "$CANCELLATION_SNAPSHOT_SHAPE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: cancellation snapshot shape guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0325 splits owner approval authority into independent bounded proofs.
for TRIGGER in \
  trg_agent_approval_requires_live_owner_authority \
  trg_agent_approval_owner_workload_guard \
  trg_agent_approval_owner_grant_guard \
  trg_agent_approval_owner_policy_guard \
  trg_agent_approval_owner_effect_guard \
  trg_agent_approval_owner_task_mission_guard \
  trg_agent_approval_owner_lease_dispatch_guard; do
  OWNER_APPROVAL_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$OWNER_APPROVAL_GUARD_CHECK"
  printf '%s' "$OWNER_APPROVAL_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split owner-approval guard $TRIGGER is missing" >&2
    exit 1
  }
done

OWNER_EFFECT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_owner_effect_guard';")"
for REQUIRED_SQL in 'e.effect_sha256=NEW.effect_sha256' "e.status='approval_pending'" 'e.workload_id=NEW.requester_principal_id'; do
  printf '%s' "$OWNER_EFFECT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: owner effect guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

OWNER_TASK_MISSION_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_owner_task_mission_guard';")"
for REQUIRED_SQL in "t.status='running'" 't.current_lease_id=e.lease_id' 'm.requester_principal_id=NEW.approver_user_id'; do
  printf '%s' "$OWNER_TASK_MISSION_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: owner task/mission guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

OWNER_LEASE_DISPATCH_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_owner_lease_dispatch_guard';")"
for REQUIRED_SQL in 'l.released_at_epoch_seconds IS NULL' "d.status='claimed'" 'l.workload_id=e.workload_id'; do
  printf '%s' "$OWNER_LEASE_DISPATCH_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: owner lease/dispatch guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0329 installs separately bounded tenant-human reviewer proofs.
for TRIGGER in \\
  trg_agent_approval_owner_authority_shape_guard \\
  trg_agent_approval_human_effect_guard \\
  trg_agent_approval_human_lease_dispatch_guard \\
  trg_agent_approval_human_workload_guard \\
  trg_agent_approval_human_grant_guard \\
  trg_agent_approval_human_policy_guard \\
  trg_agent_approval_human_reviewer_grant_guard; do
  HUMAN_APPROVAL_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\\n' "$HUMAN_APPROVAL_GUARD_CHECK"
  printf '%s' "$HUMAN_APPROVAL_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split human-approval guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Migration 0331 splits the execution-attempt effect identity, digest and
# lifetime checks so later effect-intent schema changes cannot recompile one
# oversized dependent trigger.
for TRIGGER in \
  trg_agent_effect_attempt_insert_guard \
  trg_agent_effect_attempt_insert_effect_identity_guard \
  trg_agent_effect_attempt_insert_digest_guard \
  trg_agent_effect_attempt_insert_lifetime_guard; do
  EFFECT_ATTEMPT_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EFFECT_ATTEMPT_GUARD_CHECK"
  printf '%s' "$EFFECT_ATTEMPT_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split execution-attempt guard $TRIGGER is missing" >&2
    exit 1
  }
done

ATTEMPT_SHAPE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_guard';")"
if printf '%s' "$ATTEMPT_SHAPE_SQL" | grep -Fq 'NOT EXISTS'; then
  echo "D1 smoke check failed: scalar execution-attempt shape guard still contains a relational subquery" >&2
  exit 1
fi

ATTEMPT_IDENTITY_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_effect_identity_guard';")"
for REQUIRED_SQL in "e.status='executing'" 'e.workload_id=NEW.workload_id' 'e.lease_id=NEW.lease_id'; do
  printf '%s' "$ATTEMPT_IDENTITY_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt identity guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ATTEMPT_DIGEST_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_digest_guard';")"
for REQUIRED_SQL in 'e.effect_sha256=NEW.effect_sha256' 'e.payload_sha256=NEW.payload_sha256' "e.approval_class IN ('none','human','owner')"; do
  printf '%s' "$ATTEMPT_DIGEST_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt digest guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ATTEMPT_LIFETIME_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_insert_lifetime_guard';")"
for REQUIRED_SQL in 'e.expires_at_epoch_seconds>NEW.started_at_epoch_seconds' "e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)"; do
  printf '%s' "$ATTEMPT_LIFETIME_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt lifetime guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0330 splits review-resolution authorization into bounded D1 guards.
# Assert all independent invariants are installed and the depth-sensitive
# monolithic trigger has been removed from the effective schema.
for TRIGGER in \
  trg_agent_task_review_resolution_shape_guard \
  trg_agent_task_review_resolution_evidence_guard \
  trg_agent_task_review_resolution_lease_guard \
  trg_agent_task_review_resolution_requester_guard \
  trg_agent_task_review_resolution_grant_guard \
  trg_agent_task_review_resolution_revocation_guard \
  trg_agent_task_review_resolution_capability_guard; do
  REVIEW_RESOLUTION_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$REVIEW_RESOLUTION_GUARD_CHECK"
  printf '%s' "$REVIEW_RESOLUTION_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split review-resolution guard $TRIGGER is missing" >&2
    exit 1
  }
done

MONOLITHIC_REVIEW_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_task_review_resolution_requires_current_snapshot';")"
if printf '%s' "$MONOLITHIC_REVIEW_GUARD_CHECK" | grep -Fq 'trg_agent_task_review_resolution_requires_current_snapshot'; then
  echo "D1 smoke check failed: depth-sensitive monolithic review-resolution guard remains installed" >&2
  exit 1
fi

# Migration 0332 decomposes mission-cancellation finalization into bounded
# proofs while retaining the exact quiescence, approval and evidence invariants.
for TRIGGER in \
  trg_agent_cancellation_finalization_insert_guard \
  trg_agent_cancellation_finalization_decision_fence_guard \
  trg_agent_cancellation_finalization_mission_revision_guard \
  trg_agent_cancellation_finalization_task_tenant_guard \
  trg_agent_cancellation_finalization_task_presence_guard \
  trg_agent_cancellation_finalization_task_status_guard \
  trg_agent_cancellation_finalization_lease_quiescence_guard \
  trg_agent_cancellation_finalization_attempt_quiescence_guard \
  trg_agent_cancellation_finalization_effect_quiescence_guard \
  trg_agent_cancellation_finalization_committed_effect_evidence_guard \
  trg_agent_cancellation_finalization_attempt_effect_state_guard \
  trg_agent_cancellation_finalization_verification_integrity_guard; do
  FINALIZATION_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$FINALIZATION_GUARD_CHECK"
  printf '%s' "$FINALIZATION_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split mission-finalization guard $TRIGGER is missing" >&2
    exit 1
  }
done

FINALIZATION_CORE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_cancellation_finalization_insert_guard';")"
for REQUIRED_SQL in "s.classification='quiescent'" "'$.schemaVersion'" "'$.sourceRevision'"; do
  printf '%s' "$FINALIZATION_CORE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: finalization snapshot guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

FINALIZATION_EVIDENCE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_cancellation_finalization_committed_effect_evidence_guard';")"
for REQUIRED_SQL in "v.verdict='confirmed_applied'" 'a.committed_external_reference=e.committed_external_reference' 'v.external_reference=e.committed_external_reference'; do
  printf '%s' "$FINALIZATION_EVIDENCE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: finalization committed-effect evidence is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

REFERRAL_VERSION_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_referral_channel_rule_version_immutable';")"
printf '%s\n' "$REFERRAL_VERSION_GUARD_CHECK"
printf '%s' "$REFERRAL_VERSION_GUARD_CHECK" | grep -Fq "trg_commission_referral_channel_rule_version_immutable" || {
  echo "D1 smoke check failed: referral channel rule version is not immutable" >&2
  exit 1
}

CURRENT_REFERRAL_INSERT_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_require_current_referral_channel_rule';")"
printf '%s\n' "$CURRENT_REFERRAL_INSERT_GUARD_CHECK"
printf '%s' "$CURRENT_REFERRAL_INSERT_GUARD_CHECK" | grep -Fq "trg_commission_allocations_require_current_referral_channel_rule" || {
  echo "D1 smoke check failed: new allocations are not restricted to the current referral channel rule" >&2
  exit 1
}

GUARD_NAME="trg_commission_allocation_matches_accepted_order"
GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocation_matches_accepted_order';")"
printf '%s\n' "$GUARD_CHECK"
printf '%s' "$GUARD_CHECK" | grep -Fq "$GUARD_NAME" || {
  echo "D1 smoke check failed: commission allocation guard is missing after migrations" >&2
  exit 1
}

# Verify effective trigger bodies, not only trigger-name presence. This catches
# CREATE TRIGGER IF NOT EXISTS collisions that leave an earlier body installed.
RESERVE_TERMINAL_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_reserves_terminal_status_immutable';")"
printf '%s\n' "$RESERVE_TERMINAL_TRIGGER_SQL"
printf '%s' "$RESERVE_TERMINAL_TRIGGER_SQL" | grep -Fq "OLD.status IN ('released', 'reversed')" || {
  echo "D1 smoke check failed: reserve terminal guard does not protect both released and reversed states" >&2
  exit 1
}

ALLOCATION_IDENTITY_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_identity_and_financial_facts_immutable_v2';")"
printf '%s\n' "$ALLOCATION_IDENTITY_TRIGGER_SQL"
for REQUIRED_SQL in 'NEW.id IS NOT OLD.id' 'NEW.created_at IS NOT OLD.created_at' 'NEW.project_share_minor IS NOT OLD.project_share_minor'; do
  printf '%s' "$ALLOCATION_IDENTITY_TRIGGER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: commission allocation V2 identity guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

STOCKOUT_NOTIFICATION_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_notification_identity_immutable';")"
printf '%s\n' "$STOCKOUT_NOTIFICATION_TRIGGER_SQL"
for REQUIRED_SQL in "OLD.kind='stockout_referral'" "OLD.route_id IS NOT NULL" 'NEW.message IS NOT OLD.message'; do
  printf '%s' "$STOCKOUT_NOTIFICATION_TRIGGER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: scoped stockout notification identity guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

STOCKOUT_AUDIT_FIELDS_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_notification_audit_fields_immutable';")"
printf '%s\n' "$STOCKOUT_AUDIT_FIELDS_TRIGGER_SQL"
for REQUIRED_SQL in "OLD.kind='stockout_referral'" "NEW.kind='stockout_referral'" "OLD.route_id IS NOT NULL" "NEW.route_id IS NOT NULL" 'NEW.message IS NOT OLD.message'; do
  printf '%s' "$STOCKOUT_AUDIT_FIELDS_TRIGGER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: stockout audit reclassification guard is missing $REQUIRED_SQL" >&2
    exit 1
  }

done

# Verify the final effective SQL bodies for Association eligibility. Name-only
# checks below cannot detect stale trigger bodies left by CREATE IF NOT EXISTS.
ASSOCIATION_CASH_ELIGIBILITY_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_eligibility_insert';")"
printf '%s\n' "$ASSOCIATION_CASH_ELIGIBILITY_SQL"
for REQUIRED_SQL in "m.status = 'active'" 'p.canonical_product_id = o.canonical_product_id' "c.verification_status = 'verified'" "o.status = 'fulfilled'" "completed.status = 'fulfilled'" ' < 3'; do
  printf '%s' "$ASSOCIATION_CASH_ELIGIBILITY_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: cash Association eligibility guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ASSOCIATION_TAHAWY_ELIGIBILITY_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_eligibility_guard';")"
printf '%s\n' "$ASSOCIATION_TAHAWY_ELIGIBILITY_SQL"
for REQUIRED_SQL in "m.status = 'active'" 'p.canonical_product_id = o.canonical_product_id' "c.verification_status = 'verified'" "o.status = 'fulfilled'" 'a.currency = NEW.currency' "completed.status = 'fulfilled'" ' < 3'; do
  printf '%s' "$ASSOCIATION_TAHAWY_ELIGIBILITY_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY Association eligibility guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0121 cross-ledger conservation: assert the replacement bodies include every
# competing ledger so a stale pre-rebuild cap cannot silently survive.
BUDGET_REFERRAL_CAP_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_referral_cap';")"
printf '%s\n' "$BUDGET_REFERRAL_CAP_SQL"
for REQUIRED_SQL in 'referral_tree_rewards' 'transaction_referral_rewards' 'budget_surplus_cash_net_by_allocation_bucket' "bucket_key='referral'" 'referral_share_minor'; do
  printf '%s' "$BUDGET_REFERRAL_CAP_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Budget Surplus referral cap is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

BUDGET_ASSOCIATION_CAP_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_association_cap';")"
printf '%s\n' "$BUDGET_ASSOCIATION_CAP_SQL"
for REQUIRED_SQL in 'association_pool_rewards' 'budget_surplus_cash_net_by_allocation_bucket' "bucket_key='association'" 'association_pool_minor'; do
  printf '%s' "$BUDGET_ASSOCIATION_CAP_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Budget Surplus Association cap is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ASSOCIATION_UPDATE_CAP_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_pool_cap_update';")"
printf '%s\n' "$ASSOCIATION_UPDATE_CAP_SQL"
for REQUIRED_SQL in 'r.id <> OLD.id' 'commission_reserves' 'budget_surplus_cash_net_by_allocation_bucket' 'association_pool_minor'; do
  printf '%s' "$ASSOCIATION_UPDATE_CAP_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Association update cap is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0121 referral aggregate caps must include both reward channels, held reserves,
# and Budget Surplus. Check all INSERT/UPDATE variants after the table rebuild.
for TRIGGER in \
  trg_referral_tree_reward_aggregate_share_cap_insert \
  trg_transaction_referral_reward_aggregate_share_cap_insert \
  trg_referral_tree_reward_aggregate_share_cap_update \
  trg_transaction_referral_reward_aggregate_share_cap_update \
  trg_referral_reserve_aggregate_share_cap_insert \
  trg_referral_reserve_aggregate_share_cap_update; do
  REFERRAL_AGGREGATE_CAP_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$REFERRAL_AGGREGATE_CAP_SQL"
  for REQUIRED_SQL in 'referral_tree_rewards' 'transaction_referral_rewards' 'commission_reserves' 'budget_surplus_cash_net_by_allocation_bucket' 'referral_share_minor' 'NEW.amount_minor'; do
    printf '%s' "$REFERRAL_AGGREGATE_CAP_SQL" | grep -Fq "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: referral aggregate cap $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

for TRIGGER in trg_referral_tree_reward_aggregate_share_cap_update trg_transaction_referral_reward_aggregate_share_cap_update trg_referral_reserve_aggregate_share_cap_update; do
  REFERRAL_UPDATE_CAP_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$REFERRAL_UPDATE_CAP_SQL"
  printf '%s' "$REFERRAL_UPDATE_CAP_SQL" | grep -Fq 'OLD.id' || {
    echo "D1 smoke check failed: referral aggregate update cap $TRIGGER does not exclude its prior row" >&2
    exit 1
  }
done

# The reserve bucket-level cap is a separate guard from the aggregate reward cap.
# Assert both variants include the referral-surplus offset and all allocation buckets.
for TRIGGER in trg_commission_reserve_bucket_cap_insert trg_commission_reserve_bucket_cap_update; do
  RESERVE_BUCKET_CAP_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$RESERVE_BUCKET_CAP_SQL"
  for REQUIRED_SQL in 'NEW.bucket_key' 'budget_surplus_cash_net_by_allocation_bucket' 'NEW.amount_minor' 'referral_share_minor' 'association_pool_minor' 'project_share_minor'; do
    printf '%s' "$RESERVE_BUCKET_CAP_SQL" | grep -Fq "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: reserve bucket cap $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

RESERVE_BUCKET_UPDATE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_reserve_bucket_cap_update';")"
printf '%s\n' "$RESERVE_BUCKET_UPDATE_SQL"
printf '%s' "$RESERVE_BUCKET_UPDATE_SQL" | grep -Fq 'id<>OLD.id' || {
  echo "D1 smoke check failed: reserve bucket update cap does not exclude its prior row" >&2
  exit 1
}

# 0133 rebuilt commission_allocations trigger family: assert the complete final catalog.
for TRIGGER in trg_commission_allocations_financial_facts_immutable trg_commission_allocations_no_delete trg_commission_allocations_no_payout_insert trg_commission_allocations_no_payout_update trg_commission_allocation_matches_accepted_order trg_commission_allocations_identity_and_financial_facts_immutable_v2 trg_commission_allocations_terminal_status_immutable trg_commission_allocations_no_terminal_insert trg_commission_allocation_split_rule trg_commission_allocations_new_rows_require_current_policy trg_commission_v2_split_requires_250bp_rate trg_commission_allocations_currency_code_insert trg_commission_allocations_minor_amount_safe_insert trg_commission_v2_referral_components_match trg_commission_v2_referral_components_immutable trg_commission_allocations_amounts_exact_safe_integers trg_commission_allocations_referral_components_immutable trg_commission_allocations_no_unreviewed_payout trg_commission_allocations_legacy_payout_status_immutable trg_commission_allocations_no_direct_payout_insert trg_commission_allocations_no_unreviewed_reconciliation_update; do
  ALLOCATION_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ALLOCATION_TRIGGER_CHECK"
  printf '%s' "$ALLOCATION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: rebuilt allocation trigger $TRIGGER is missing" >&2
    exit 1
  }
done

# Critical 0133 trigger bodies: immutable financial facts and disabled unreviewed payouts/reconciliation.
for SPEC in 'trg_commission_allocations_financial_facts_immutable|gross_minor|commission_rate_rule_version|association_pool_minor' 'trg_commission_allocations_no_unreviewed_payout|payable|paid' 'trg_commission_allocations_no_unreviewed_reconciliation_update|cancelled|reversed' 'trg_commission_allocation_split_rule|commission-split-v2-50-20-20-10|referral_tree_share_minor|transaction_referral_share_minor'; do
  TRIGGER="${SPEC%%|*}"
  REQUIRED="${SPEC#*|}"
  BODY="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  while [ -n "$REQUIRED" ]; do
    TOKEN="${REQUIRED%%|*}"
    printf '%s' "$BODY" | grep -Fq "$TOKEN" || {
      echo "D1 smoke check failed: allocation trigger $TRIGGER is missing $TOKEN" >&2
      exit 1
    }
    if [ "$REQUIRED" = "$TOKEN" ]; then REQUIRED=""; else REQUIRED="${REQUIRED#*|}"; fi
  done
done
# 0136 route journey trigger family must survive the complete migration replay.
for TRIGGER in trg_stockout_route_chain_session_insert_guard trg_stockout_route_chain_hop_insert_guard trg_stockout_route_chain_hop_no_update trg_stockout_route_chain_hop_no_delete trg_stockout_route_chain_session_update_guard trg_stockout_route_chain_session_no_delete trg_stockout_route_chain_event_insert_guard trg_stockout_route_chain_event_no_update trg_stockout_route_chain_event_no_delete trg_stockout_route_intent_journey_insert_guard trg_stockout_route_intent_journey_immutable trg_stockout_route_fulfilled_evidence_journey_insert_guard; do
  JOURNEY_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$JOURNEY_TRIGGER_CHECK"
  printf '%s' "$JOURNEY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: route journey guard $TRIGGER is missing" >&2
    exit 1
  }
done

# 0120 route/order evidence protections must survive the later journey-column extension.
for TRIGGER in trg_stockout_route_intent_verified_insert trg_stockout_route_intent_immutable trg_stockout_route_intent_no_delete trg_stockout_route_fulfilled_evidence_valid_insert trg_stockout_route_fulfilled_evidence_immutable trg_stockout_route_fulfilled_evidence_no_delete; do
  EVIDENCE_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EVIDENCE_TRIGGER_SQL"
  printf '%s' "$EVIDENCE_TRIGGER_SQL" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: foundational route evidence trigger $TRIGGER is missing" >&2
    exit 1
  }
done
for SPEC in 'trg_stockout_route_intent_verified_insert|o.status = '"'"'pending'"'"'|o.idempotency_key = NEW.idempotency_key|r.id = NEW.route_id' 'trg_stockout_route_intent_immutable|NEW.route_id IS NOT OLD.route_id|NEW.order_id IS NOT OLD.order_id|NEW.canonical_product_id IS NOT OLD.canonical_product_id' 'trg_stockout_route_intent_no_delete|stockout route order intents are append-only' 'trg_stockout_route_fulfilled_evidence_valid_insert|a.id = NEW.allocation_id|o.status = '"'"'fulfilled'"'"'|i.id = NEW.route_intent_id' 'trg_stockout_route_fulfilled_evidence_immutable|fulfilled route evidence is immutable' 'trg_stockout_route_fulfilled_evidence_no_delete|fulfilled route evidence is append-only'; do
  TRIGGER="${SPEC%%|*}"
  REQUIRED="${SPEC#*|}"
  BODY="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  while [ -n "$REQUIRED" ]; do
    TOKEN="${REQUIRED%%|*}"
    printf '%s' "$BODY" | grep -Fq "$TOKEN" || {
      echo "D1 smoke check failed: foundational route evidence guard $TRIGGER is missing $TOKEN" >&2
      exit 1
    }
    if [ "$REQUIRED" = "$TOKEN" ]; then REQUIRED=""; else REQUIRED="${REQUIRED#*|}"; fi
  done
done
# 0136 table-level uniqueness and bounds: enforce a single linear chain with at most four hops.
for SPEC in 'stockout_route_chain_hops|UNIQUE (journey_id, hop_index)|UNIQUE (journey_id, route_id)|UNIQUE (journey_id, id)|UNIQUE (journey_id, predecessor_hop_id)|append_idempotency_key TEXT UNIQUE|CHECK (hop_index BETWEEN 1 AND 4)' 'stockout_route_chain_sessions|idempotency_key TEXT NOT NULL UNIQUE|order_id TEXT UNIQUE|json_valid(path_snapshot_json)|length(path_snapshot_sha256) = 64|path_snapshot_sha256 NOT GLOB' 'stockout_route_chain_events|idempotency_key TEXT NOT NULL UNIQUE|length(trim(idempotency_key)) > 0'; do
  TABLE="${SPEC%%|*}"
  REQUIRED="${SPEC#*|}"
  TABLE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  while [ -n "$REQUIRED" ]; do
    TOKEN="${REQUIRED%%|*}"
    printf '%s' "$TABLE_SQL" | grep -Fq "$TOKEN" || {
      echo "D1 smoke check failed: journey table $TABLE is missing invariant $TOKEN" >&2
      exit 1
    }
    if [ "$REQUIRED" = "$TOKEN" ]; then REQUIRED=""; else REQUIRED="${REQUIRED#*|}"; fi
  done
done
# Session creation starts unresolved and cannot smuggle order or snapshot state.
JOURNEY_SESSION_INSERT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_session_insert_guard';")"
printf '%s\n' "$JOURNEY_SESSION_INSERT_SQL"
for REQUIRED_SQL in "NEW.status <> 'resolved'" 'NEW.order_id IS NOT NULL' 'NEW.terminal_hop_id IS NOT NULL' 'NEW.path_snapshot_sha256 IS NOT NULL' "r.route_status IN ('restock_notified','listing_hidden')"; do
  printf '%s' "$JOURNEY_SESSION_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey session insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Event rows must describe only a persisted, permitted transition and match the session's current state/order.
JOURNEY_EVENT_INSERT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_event_insert_guard';")"
for REQUIRED_SQL in 's.status = NEW.to_status' 's.order_id IS NEW.order_id' "NEW.from_status IS NULL AND NEW.to_status = 'resolved'" "NEW.from_status = 'resolved' AND NEW.to_status = 'order_pending'" "NEW.from_status = 'order_pending' AND NEW.to_status IN ('fulfilled','cancelled')"; do
  printf '%s' "$JOURNEY_EVENT_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey event transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Hop records are immutable and deletion is prohibited.
for SPEC in 'trg_stockout_route_chain_hop_no_update|journey hops are immutable' 'trg_stockout_route_chain_hop_no_delete|journey hops are append-only'; do
  TRIGGER="${SPEC%%|*}"
  EXPECTED="${SPEC#*|}"
  BODY="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$BODY"
  printf '%s' "$BODY" | grep -Fq "$EXPECTED" || {
    echo "D1 smoke check failed: journey hop guard $TRIGGER does not enforce immutability" >&2
    exit 1
  }
done

JOURNEY_HOP_INSERT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_hop_insert_guard';")"
printf '%s\n' "$JOURNEY_HOP_INSERT_SQL"
for REQUIRED_SQL in 'prior.hop_index = NEW.hop_index - 1' 'prior.receiving_product_id = NEW.original_product_id' 'visited.journey_id = NEW.journey_id'; do
  printf '%s' "$JOURNEY_HOP_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route journey hop guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

JOURNEY_SESSION_UPDATE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_session_update_guard';")"
printf '%s\n' "$JOURNEY_SESSION_UPDATE_SQL"
for REQUIRED_SQL in "OLD.status = 'resolved' AND NEW.status = 'order_pending'" "OLD.status = 'order_pending' AND NEW.status = 'cancelled'" "OLD.status = 'order_pending' AND NEW.status = 'fulfilled'" 'NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256'; do
  printf '%s' "$JOURNEY_SESSION_UPDATE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route journey session transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# The state machine may cancel only before allocation, and may fulfill only with exact order/allocation/evidence linkage.
for REQUIRED_SQL in "OLD.status = 'order_pending' AND NEW.status = 'cancelled'" "OLD.status = 'order_pending' AND NEW.status = 'fulfilled'" 'NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id = OLD.order_id)' "e.event_type = 'cancelled'" 'JOIN commission_allocations a ON a.order_id = o.id' 'JOIN stockout_route_fulfilled_evidence e ON e.order_id = o.id' "o.status = 'fulfilled'" 'e.journey_id = OLD.id' 'e.terminal_hop_id = OLD.terminal_hop_id' 'e.path_snapshot_sha256 = OLD.path_snapshot_sha256'; do
  printf '%s' "$JOURNEY_SESSION_UPDATE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey state transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# A hop cannot revisit a product or merchant already present in this journey.
for REQUIRED_SQL in 'visited.original_product_id = NEW.receiving_product_id' 'visited.receiving_product_id = NEW.receiving_product_id' 'visited.original_merchant_id = NEW.receiving_merchant_id' 'visited.receiving_merchant_id = NEW.receiving_merchant_id' 'prior.manufacturing_year = NEW.manufacturing_year'; do
  printf '%s' "$JOURNEY_HOP_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey hop cycle/continuity guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
JOURNEY_EVIDENCE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_fulfilled_evidence_journey_insert_guard';")"
printf '%s\n' "$JOURNEY_EVIDENCE_SQL"
for REQUIRED_SQL in 'commission_allocations a' 'i.journey_id = s.id' 'i.path_snapshot_sha256 = NEW.path_snapshot_sha256' "o.status = 'fulfilled'"; do
  printf '%s' "$JOURNEY_EVIDENCE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route fulfilled evidence guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0133 allocation-table rebuild: verify the complete surviving trigger family.
# This catches triggers lost during DROP/RENAME rebuilds, not just schema columns.
for TRIGGER in \
  trg_commission_allocations_financial_facts_immutable \
  trg_commission_allocations_no_delete \
  trg_commission_allocations_no_payout_insert \
  trg_commission_allocations_no_payout_update \
  trg_commission_allocation_matches_accepted_order \
  trg_commission_allocations_identity_and_financial_facts_immutable_v2 \
  trg_commission_allocations_terminal_status_immutable \
  trg_commission_allocations_no_terminal_insert \
  trg_commission_allocation_split_rule \
  trg_commission_allocations_new_rows_require_current_policy \
  trg_commission_v2_split_requires_250bp_rate \
  trg_commission_allocations_currency_code_insert \
  trg_commission_allocations_minor_amount_safe_insert \
  trg_commission_v2_referral_components_match \
  trg_commission_v2_referral_components_immutable \
  trg_commission_allocations_amounts_exact_safe_integers \
  trg_commission_allocations_referral_components_immutable \
  trg_commission_allocations_no_unreviewed_payout \
  trg_commission_allocations_legacy_payout_status_immutable \
  trg_commission_allocations_no_direct_payout_insert \
  trg_commission_allocations_no_unreviewed_reconciliation_update; do
  ALLOCATION_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ALLOCATION_TRIGGER_CHECK"
  printf '%s' "$ALLOCATION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: rebuilt commission allocation guard $TRIGGER is missing" >&2
    exit 1
  }
done

ALLOCATION_IDENTITY_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_identity_and_financial_facts_immutable_v2';")"
for REQUIRED_SQL in 'NEW.id IS NOT OLD.id' 'NEW.order_id IS NOT OLD.order_id' 'NEW.gross_minor IS NOT OLD.gross_minor' 'NEW.commission_rate_rule_version IS NOT OLD.commission_rate_rule_version' 'NEW.referral_share_minor IS NOT OLD.referral_share_minor'; do
  printf '%s' "$ALLOCATION_IDENTITY_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation identity/financial immutability guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_SPLIT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocation_split_rule';")"
for REQUIRED_SQL in 'commission-split-v2-50-20-20-10' 'VALUES (0, 50), (1, 20), (2, 20), (3, 10)' 'NEW.referral_tree_share_minor = expected.tree_share' 'NEW.transaction_referral_share_minor = expected.transaction_share' 'NEW.association_pool_minor = expected.association_share'; do
  printf '%s' "$ALLOCATION_SPLIT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation split guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_CURRENT_POLICY_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_new_rows_require_current_policy';")"
for REQUIRED_SQL in "NEW.rule_version <> 'commission-split-v2-50-20-20-10'" '250bp'; do
  printf '%s' "$ALLOCATION_CURRENT_POLICY_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: current allocation policy guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_PAYOUT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_no_unreviewed_payout';")"
for REQUIRED_SQL in "NEW.status IN ('payable', 'paid')" 'NEW.status IS NOT OLD.status'; do
  printf '%s' "$ALLOCATION_PAYOUT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: unreviewed payout guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_ORDER_BINDING_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocation_matches_accepted_order';")"
for REQUIRED_SQL in "status = 'accepted'" 'commission_basis_minor = NEW.gross_minor' 'currency = NEW.currency'; do
  printf '%s' "$ALLOCATION_ORDER_BINDING_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation accepted-order binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_TERMINAL_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_terminal_status_immutable';")"
for REQUIRED_SQL in "OLD.status IN ('cancelled', 'reversed')" 'NEW.status IS NOT OLD.status'; do
  printf '%s' "$ALLOCATION_TERMINAL_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation terminal-state guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_CURRENCY_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_currency_code_insert';")"
for REQUIRED_SQL in 'length(NEW.currency) <> 3' "NEW.currency GLOB '*[^A-Z]*'"; do
  printf '%s' "$ALLOCATION_CURRENCY_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation currency guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_SAFE_INTEGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_amounts_exact_safe_integers';")"
for REQUIRED_SQL in "typeof(NEW.gross_minor) <> 'integer'" 'NEW.gross_minor <= 0' 'NEW.gross_minor > 9007199254740991' 'NEW.referral_tree_share_minor > 9007199254740991' 'NEW.transaction_referral_share_minor > 9007199254740991'; do
  printf '%s' "$ALLOCATION_SAFE_INTEGER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation exact-safe-integer guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_TAHAWY_IMMUTABLE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_v2_referral_components_immutable';")"
for REQUIRED_SQL in 'referral_tree_share_minor' 'transaction_referral_share_minor' 'commission_tahawy' 'association_share_tahawy' 'tahawy_rule_version'; do
  printf '%s' "$ALLOCATION_TAHAWY_IMMUTABLE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: commission/TAHAWY snapshot immutability guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

JOURNEY_HOP_INSERT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_hop_insert_guard';")"
for REQUIRED_SQL in "s.status = 'resolved'" "r.route_status IN ('restock_notified','listing_hidden')" 'r.canonical_product_id = NEW.canonical_product_id' 'prior.hop_index = NEW.hop_index - 1' 'prior.receiving_product_id = NEW.original_product_id' 'prior.receiving_merchant_id = NEW.original_merchant_id' 'visited.journey_id = NEW.journey_id'; do
  printf '%s' "$JOURNEY_HOP_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey hop predecessor/route guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

JOURNEY_SESSION_UPDATE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_session_update_guard';")"
for REQUIRED_SQL in 'NEW.id IS NOT OLD.id' "OLD.status = 'resolved' AND NEW.status = 'order_pending'" "OLD.status = 'order_pending' AND NEW.status = 'cancelled'" "OLD.status = 'order_pending' AND NEW.status = 'fulfilled'" 'NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256' "o.status = 'pending'" "o.status = 'cancelled'" "o.status = 'fulfilled'" 'e.path_snapshot_sha256 = OLD.path_snapshot_sha256'; do
  printf '%s' "$JOURNEY_SESSION_UPDATE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey session transition/evidence guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0136 route journey event and intent guards: assert immutable append-only facts
# and exact linkage to the pending/fulfilled order path.
JOURNEY_EVENT_INSERT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_event_insert_guard';")"
for REQUIRED_SQL in 's.status = NEW.to_status' 's.order_id IS NEW.order_id' "NEW.from_status = 'resolved' AND NEW.to_status = 'order_pending'" "NEW.from_status = 'order_pending' AND NEW.to_status IN ('fulfilled','cancelled')"; do
  printf '%s' "$JOURNEY_EVENT_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey event transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

for TRIGGER in trg_stockout_route_chain_event_no_update trg_stockout_route_chain_event_no_delete trg_stockout_route_chain_hop_no_update trg_stockout_route_chain_hop_no_delete trg_stockout_route_chain_session_no_delete; do
  APPEND_ONLY_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$APPEND_ONLY_TRIGGER_SQL"
  printf '%s' "$APPEND_ONLY_TRIGGER_SQL" | grep -Fq 'RAISE(ABORT' || {
    echo "D1 smoke check failed: append-only journey guard $TRIGGER lacks an abort action" >&2
    exit 1
  }
done

JOURNEY_INTENT_INSERT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_intent_journey_insert_guard';")"
for REQUIRED_SQL in "s.status = 'resolved'" 'h.journey_id = s.id' 'h.route_id = NEW.route_id' "o.status = 'pending'" 'o.idempotency_key = NEW.idempotency_key' 'length(NEW.path_snapshot_sha256) = 64'; do
  printf '%s' "$JOURNEY_INTENT_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey intent insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Event records are append-only; assert the effective UPDATE/DELETE guards, not names alone.
for SPEC in 'trg_stockout_route_chain_event_no_update|journey events are append-only' 'trg_stockout_route_chain_event_no_delete|journey events are append-only'; do
  TRIGGER="${SPEC%%|*}"
  EXPECTED="${SPEC#*|}"
  BODY="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$BODY"
  printf '%s' "$BODY" | grep -Fq "$EXPECTED" || {
    echo "D1 smoke check failed: journey event guard $TRIGGER does not enforce append-only records" >&2
    exit 1
  }
done

# Fulfilled evidence must bind the same journey, terminal hop, route, order, allocation and immutable path hash.
for REQUIRED_SQL in 's.terminal_hop_id = h.id' 's.path_snapshot_sha256 = NEW.path_snapshot_sha256' 'i.terminal_hop_id = h.id' 'h.route_id = NEW.route_id' 'a.order_id = o.id' 's.status = '"'"'order_pending'"'"''; do
  printf '%s' "$JOURNEY_EVIDENCE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: fulfilled evidence guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
JOURNEY_INTENT_IMMUTABLE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_intent_journey_immutable';")"
for REQUIRED_SQL in 'NEW.journey_id IS NOT OLD.journey_id' 'NEW.terminal_hop_id IS NOT OLD.terminal_hop_id' 'NEW.path_snapshot_sha256 IS NOT OLD.path_snapshot_sha256'; do
  printf '%s' "$JOURNEY_INTENT_IMMUTABLE_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey intent immutability guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Commission-policy schema smoke checks. These run only against the local test D1.
for COLUMN in commission_rate_rule_version referral_tree_share_minor transaction_referral_share_minor commission_tahawy project_share_tahawy referral_tree_share_tahawy transaction_referral_share_tahawy association_share_tahawy tahawy_rule_version referral_channel_rule_version referral_tree_rule_version; do
  COLUMN_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_allocations') WHERE name='$COLUMN';")"
  printf '%s\n' "$COLUMN_CHECK"
  printf '%s' "$COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: commission_allocations.$COLUMN is missing" >&2
    exit 1
  }
done

REFERRAL_CHANNEL_DEFAULT_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT dflt_value FROM pragma_table_info('commission_allocations') WHERE name='referral_channel_rule_version';")"
printf '%s\n' "$REFERRAL_CHANNEL_DEFAULT_CHECK"
printf '%s' "$REFERRAL_CHANNEL_DEFAULT_CHECK" | grep -Fq "referral-channel-v1-fixed-10-10" || {
  echo "D1 smoke check failed: pre-existing allocations do not default to the immutable legacy 10% + 10% rule" >&2
  exit 1
}

RATE_SCHEMA_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_allocations';")"
printf '%s\n' "$RATE_SCHEMA_CHECK"
printf '%s' "$RATE_SCHEMA_CHECK" | grep -Fq 'commission-rate-v2-250bp' || {
  echo "D1 smoke check failed: commission allocation table does not enforce the versioned 250bp rate" >&2
  exit 1
}

for TABLE in referral_tree_rewards transaction_referral_rewards referral_tree_edges user_referral_codes budget_surplus_entries commission_component_accruals budget_surplus_tahawy_entries association_reward_tahawy commission_rate_restatement_previews commission_rate_restatement_preview_components merchant_product_restock_events merchant_product_stockout_episodes horizontal_referral_eligibility_decisions; do
  TABLE_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$TABLE_CHECK"
  printf '%s' "$TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: required commission table $TABLE is missing" >&2
    exit 1
  }
done


for TABLE_COLUMN in 'referral_tree_rewards|referral_tree_rule_version' 'commission_referral_settlements|referral_tree_rule_version'; do
  TABLE="${TABLE_COLUMN%%|*}"
  COLUMN="${TABLE_COLUMN##*|}"
  VERSION_COLUMN_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('$TABLE') WHERE name='$COLUMN';")"
  printf '%s\n' "$VERSION_COLUMN_CHECK"
  printf '%s' "$VERSION_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: $TABLE.$COLUMN is missing" >&2
    exit 1
  }
done

for TABLE in orders commission_allocations referral_tree_rewards commission_referral_settlements; do
  TREE_VERSION_DEFAULT_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT dflt_value FROM pragma_table_info('$TABLE') WHERE name='referral_tree_rule_version';")"
  printf '%s\n' "$TREE_VERSION_DEFAULT_CHECK"
  printf '%s' "$TREE_VERSION_DEFAULT_CHECK" | grep -Fq "registration-tree-v1-child-double-parent" || {
    echo "D1 smoke check failed: $TABLE must default to historical tree version v1 for compatibility" >&2
    exit 1
  }
done

for TRIGGER in trg_orders_registration_tree_rule_version_immutable trg_commission_allocation_tree_rule_matches_order trg_commission_allocation_tree_rule_version_immutable trg_referral_tree_reward_tree_rule_matches_allocation trg_referral_tree_reward_tree_rule_version_immutable trg_commission_referral_settlement_tree_rule_matches_source trg_commission_referral_settlement_tree_rule_version_immutable; do
  TREE_VERSION_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$TREE_VERSION_TRIGGER_CHECK"
  printf '%s' "$TREE_VERSION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: registration tree weighting guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Merchant stockout episode and explicit restock ledger guards.
for TRIGGER in trg_merchant_restock_event_insert_guard trg_merchant_restock_event_no_update trg_merchant_restock_event_no_delete trg_stockout_episode_insert_guard trg_stockout_episode_update_guard trg_stockout_episode_no_delete trg_merchant_restock_closes_stockout_episode trg_products_open_stockout_episode_after_depletion trg_stockout_route_requires_open_merchant_product_episode trg_commission_allocation_horizontal_snapshot_insert_guard trg_commission_allocation_horizontal_snapshot_immutable trg_horizontal_referral_eligibility_decision_insert_guard trg_horizontal_referral_eligibility_decision_no_update trg_horizontal_referral_eligibility_decision_no_delete; do
  STOCKOUT_EPISODE_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$STOCKOUT_EPISODE_TRIGGER_CHECK"
  printf '%s' "$STOCKOUT_EPISODE_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: merchant stockout/restock guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Exact referral reserve balance projection used by fulfillment replay and referral reconciliation.
REFERRAL_BALANCE_VIEW_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='view' AND name='commission_referral_reserve_balances';")"
printf '%s\n' "$REFERRAL_BALANCE_VIEW_CHECK"
printf '%s' "$REFERRAL_BALANCE_VIEW_CHECK" | grep -Fq 'commission_referral_reserve_balances' || {
  echo "D1 smoke check failed: net referral reserve balance view is missing" >&2
  exit 1
}

# Owner-only referral settlement schema and guards are present in local D1.
# These checks prove migration shape only; they do not execute materialization or payout.
for TABLE in commission_referral_settlements commission_reserve_reclassifications; do
  SETTLEMENT_TABLE_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$SETTLEMENT_TABLE_CHECK"
  printf '%s' "$SETTLEMENT_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: referral settlement table $TABLE is missing" >&2
    exit 1
  }
done

for COLUMN in id allocation_id order_id reserve_id idempotency_key currency attribution_snapshot status created_at committed_at; do
  COLUMN_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_referral_settlements') WHERE name='$COLUMN';")"
  printf '%s\n' "$COLUMN_CHECK"
  printf '%s' "$COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: commission_referral_settlements.$COLUMN is missing" >&2
    exit 1
  }
done

for COLUMN in id settlement_id allocation_id reserve_id component_key destination_kind destination_id amount_minor currency idempotency_key created_at; do
  COLUMN_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_reserve_reclassifications') WHERE name='$COLUMN';")"
  printf '%s\n' "$COLUMN_CHECK"
  printf '%s' "$COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: commission_reserve_reclassifications.$COLUMN is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_commission_referral_settlement_source_guard trg_commission_reserve_reclassification_valid_insert trg_commission_reserve_reclassifications_immutable trg_commission_reserve_reclassifications_no_delete trg_commission_referral_settlement_commit_guard trg_commission_referral_settlement_facts_immutable trg_commission_referral_settlements_no_delete trg_referral_tree_reward_requires_reclassification trg_transaction_referral_reward_requires_reclassification trg_budget_surplus_referral_requires_reclassification; do
  SETTLEMENT_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$SETTLEMENT_TRIGGER_CHECK"
  printf '%s' "$SETTLEMENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: referral settlement guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Standard V2 fulfillment-time vertical evidence must exist as its own immutable
# two-role snapshot contract; it is not the V3 enrollment/evidence table.
V2_VERTICAL_SNAPSHOT_SCHEMA="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_referral_v2_vertical_evidence_snapshots';")"
printf '%s\n' "$V2_VERTICAL_SNAPSHOT_SCHEMA"
for REQUIRED_SQL in 'allocation_id' 'order_id' 'merchant_id' 'customer_user_id' 'tree_rule_version' 'distribution_policy_version' 'snapshot_json' 'snapshot_sha256' 'idempotency_key' 'UNIQUE' 'json_valid(snapshot_json)'; do
  printf '%s' "$V2_VERTICAL_SNAPSHOT_SCHEMA" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: V2 vertical evidence snapshot schema is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

for TRIGGER in trg_referral_v2_vertical_evidence_insert_guard trg_referral_v2_vertical_evidence_immutable trg_referral_v2_vertical_evidence_no_delete; do
  V2_VERTICAL_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$V2_VERTICAL_TRIGGER_CHECK"
  printf '%s' "$V2_VERTICAL_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: V2 vertical evidence guard $TRIGGER is missing" >&2
    exit 1
  }
done

V2_VERTICAL_INSERT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v2_vertical_evidence_insert_guard';")"
printf '%s\n' "$V2_VERTICAL_INSERT_GUARD_SQL"
for REQUIRED_SQL in "o.status='fulfilled'" 'o.merchant_id=NEW.merchant_id' 'o.customer_user_id=NEW.customer_user_id' 'a.referral_tree_rule_version=NEW.tree_rule_version' 'a.referral_distribution_policy_version=NEW.distribution_policy_version' 'merchantPath' 'customerPath' 'authoritativeComplete'; do
  printf '%s' "$V2_VERTICAL_INSERT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: V2 vertical evidence insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

V2_VERTICAL_IMMUTABLE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v2_vertical_evidence_immutable';")"
printf '%s\n' "$V2_VERTICAL_IMMUTABLE_SQL"
printf '%s' "$V2_VERTICAL_IMMUTABLE_SQL" | grep -Fq 'BEFORE UPDATE' || {
  echo "D1 smoke check failed: V2 vertical evidence update guard is not active" >&2
  exit 1
}

V2_VERTICAL_NO_DELETE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v2_vertical_evidence_no_delete';")"
printf '%s\n' "$V2_VERTICAL_NO_DELETE_SQL"
printf '%s' "$V2_VERTICAL_NO_DELETE_SQL" | grep -Fq 'BEFORE DELETE' || {
  echo "D1 smoke check failed: V2 vertical evidence delete guard is not active" >&2
  exit 1
}

RESTATE_VIEW_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='view' AND name='commission_rate_restatement_preview_reconciliation';")"
printf '%s\n' "$RESTATE_VIEW_CHECK"
printf '%s' "$RESTATE_VIEW_CHECK" | grep -Fq 'commission_rate_restatement_preview_reconciliation' || {
  echo "D1 smoke check failed: commission restatement reconciliation view is missing" >&2
  exit 1
}

for TRIGGER in trg_commission_allocation_split_rule trg_commission_v2_split_requires_250bp_rate trg_commission_allocations_new_rows_require_current_policy trg_commission_rate_restatement_preview_source_matches trg_commission_rate_restatement_preview_no_update trg_commission_rate_restatement_preview_no_delete trg_commission_rate_restatement_component_matches_parent trg_commission_rate_restatement_component_matches_policy trg_commission_rate_restatement_component_no_update trg_commission_rate_restatement_component_no_delete trg_referral_tree_reward_attribution_facts_immutable trg_transaction_referral_reward_attribution_facts_immutable trg_referral_tree_reward_no_payout_insert trg_transaction_referral_reward_no_payout_insert trg_referral_tree_reward_component_cap trg_transaction_referral_reward_component_cap trg_commission_component_accrual_matches_snapshot trg_budget_surplus_tahawy_currency_matches trg_budget_surplus_association_cap trg_association_reward_pool_cap_update trg_association_reserve_pool_cap_update trg_association_reward_tahawy_eligibility_guard trg_association_reward_tahawy_facts_immutable trg_association_reward_tahawy_no_delete trg_association_reward_tahawy_no_payout_insert trg_association_reward_tahawy_aggregate_pool_cap trg_budget_surplus_tahawy_association_pool_cap trg_association_reward_eligibility_insert trg_user_referral_code_on_user_insert trg_stockout_route_insert_verified_state trg_stockout_route_receiver_must_be_merchant trg_stockout_route_status_requires_both_notifications trg_stockout_route_verified_year_guard; do
  TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$TRIGGER_CHECK"
  printf '%s' "$TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: required commission guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Owner policy persistence smoke checks. The project-share exception must start disabled,
# and every setting update must be paired with an append-only audit event.
for TABLE in owner_policy_settings owner_policy_audit_events; do
  OWNER_POLICY_TABLE_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$OWNER_POLICY_TABLE_CHECK"
  printf '%s' "$OWNER_POLICY_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: owner policy table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_owner_policy_audit_no_update trg_owner_policy_audit_no_delete trg_owner_policy_setting_requires_audit trg_owner_policy_audit_matches_current_state; do
  OWNER_POLICY_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$OWNER_POLICY_TRIGGER_CHECK"
  printf '%s' "$OWNER_POLICY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: owner policy guard $TRIGGER is missing" >&2
    exit 1
  }
done

OWNER_POLICY_DEFAULT="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT policy_key||'|'||enabled||'|'||version FROM owner_policy_settings WHERE policy_key='project_share_exception';")"
printf '%s\n' "$OWNER_POLICY_DEFAULT"
printf '%s' "$OWNER_POLICY_DEFAULT" | grep -Fq 'project_share_exception|0|0' || {
  echo "D1 smoke check failed: project-share exception must default to disabled at version zero" >&2
  exit 1
}


# V3 enrollment is the exclusive ownership boundary for referral funds.
# Verify every legacy V2 posting/release trigger is present and keyed to enrollment.
for TRIGGER in trg_referral_v3_blocks_legacy_settlement_insert trg_referral_v3_blocks_legacy_reclassification_insert trg_referral_v3_blocks_legacy_tree_reward_insert trg_referral_v3_blocks_legacy_transaction_reward_insert trg_referral_v3_blocks_legacy_referral_surplus_insert trg_referral_v3_blocks_legacy_referral_tahawy_surplus_insert trg_referral_v3_locks_legacy_referral_reserve_update trg_referral_v3_locks_legacy_referral_reserve_delete trg_referral_v3_enrollment_referral_reserve_insert_guard trg_referral_v3_enrollment_requires_positive_pool trg_referral_v3_enrollment_rejects_legacy_materialization; do
  V3_ENROLLMENT_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$V3_ENROLLMENT_TRIGGER_CHECK"
  printf '%s' "$V3_ENROLLMENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: V3 enrollment legacy-writer guard $TRIGGER is missing" >&2
    exit 1
  }
done

V3_ENROLLMENT_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_blocks_legacy_settlement_insert';")"
printf '%s\n' "$V3_ENROLLMENT_TRIGGER_SQL"
printf '%s' "$V3_ENROLLMENT_TRIGGER_SQL" | grep -Fq 'commission_referral_v3_policy_enrollments' || {
  echo "D1 smoke check failed: legacy referral settlement lock is not keyed to V3 enrollment" >&2
  exit 1
}


V3_RESERVE_UPDATE_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_locks_legacy_referral_reserve_update';")"
printf '%s\n' "$V3_RESERVE_UPDATE_TRIGGER_SQL"
printf '%s' "$V3_RESERVE_UPDATE_TRIGGER_SQL" | grep -Fq 'OLD.allocation_id' || {
  echo "D1 smoke check failed: referral reserve move guard does not protect the source allocation" >&2
  exit 1
}
printf '%s' "$V3_RESERVE_UPDATE_TRIGGER_SQL" | grep -Fq 'NEW.allocation_id' || {
  echo "D1 smoke check failed: referral reserve move guard does not protect the destination allocation" >&2
  exit 1
}

# V3 TAHAWY aggregation integration smoke checks. The full behavioral cases live
# in Bun SQLite tests; this local D1 check confirms Wrangler actually applied
# migrations 0171-0180 and installed their production SQL objects.
for TABLE in tahawy_aggregation_book_entries commission_referral_v3_settlements commission_referral_v3_settlement_lines commission_referral_v3_tahawy_holds commission_referral_v3_tahawy_hold_lines commission_referral_v3_tahawy_only_settlements commission_referral_v3_tahawy_only_pool_transfers commission_referral_v3_tahawy_only_settlement_lines commission_reserves; do
  V3_TAHAWY_TABLE_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$V3_TAHAWY_TABLE_CHECK"
  printf '%s' "$V3_TAHAWY_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: V3 TAHAWY source table $TABLE is missing" >&2
    exit 1
  }
done


for COLUMN in tahawy_hold_id; do
  V3_HOLD_REFERENCE_COLUMN_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_referral_v3_settlements') WHERE name='$COLUMN';")"
  printf '%s\n' "$V3_HOLD_REFERENCE_COLUMN_CHECK"
  printf '%s' "$V3_HOLD_REFERENCE_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: V3 settlement TAHAWY hold reference column $COLUMN is missing" >&2
    exit 1
  }
done

for COLUMN in source_entitlement_type source_entitlement_id amount_tahawy source_amount_minor source_currency source_minor_digits compensates_entry_id; do
  V3_TAHAWY_COLUMN_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('tahawy_aggregation_book_entries') WHERE name='$COLUMN';")"
  printf '%s\n' "$V3_TAHAWY_COLUMN_CHECK"
  printf '%s' "$V3_TAHAWY_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: TAHAWY aggregation source column $COLUMN is missing" >&2
    exit 1
  }
done


for TRIGGER in trg_referral_v3_tahawy_only_settlement_commit_guard trg_referral_v3_tahawy_only_line_insert_guard trg_tahawy_v3_tahawy_only_claim_hold_guard; do
  CASHLESS_TAHAWY_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CASHLESS_TAHAWY_TRIGGER_CHECK"
  printf '%s' "$CASHLESS_TAHAWY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: cashless TAHAWY V3 guard $TRIGGER is missing" >&2
    exit 1
  }
done

CASHLESS_BOOK_SCHEMA_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='tahawy_aggregation_book_entries';")"
printf '%s\n' "$CASHLESS_BOOK_SCHEMA_CHECK"
printf '%s' "$CASHLESS_BOOK_SCHEMA_CHECK" | grep -Fq 'referral_v3_tahawy_only_settlement_line' || {
  echo "D1 smoke check failed: account aggregation book does not accept the cashless V3 source type" >&2
  exit 1
}

TAHAWY_REVERSAL_INDEX_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='index' AND name='uq_tahawy_aggregation_single_reversal';")"
printf '%s\n' "$TAHAWY_REVERSAL_INDEX_CHECK"
printf '%s' "$TAHAWY_REVERSAL_INDEX_CHECK" | grep -Fq 'uq_tahawy_aggregation_single_reversal' || {
  echo "D1 smoke check failed: TAHAWY single-reversal unique index is missing" >&2
  exit 1
}

for TRIGGER in trg_tahawy_aggregation_claim_source_owner_amount trg_tahawy_aggregation_claim_requires_held_source trg_tahawy_aggregation_claim_requires_fulfilled_order trg_tahawy_aggregation_claim_requires_source_amount trg_tahawy_aggregation_reversal_matches_claim trg_tahawy_v3_aggregation_reserve_conservation trg_tahawy_v3_aggregation_locks_referral_reserve_update trg_tahawy_v3_aggregation_locks_referral_reserve_delete trg_referral_v3_enrollment_requires_positive_pool trg_referral_v3_tahawy_hold_insert_guard trg_referral_v3_tahawy_hold_line_insert_guard trg_referral_v3_tahawy_hold_commit_guard trg_referral_v3_tahawy_hold_facts_immutable trg_referral_v3_tahawy_hold_no_delete trg_referral_v3_tahawy_hold_line_immutable trg_referral_v3_tahawy_hold_line_no_delete trg_referral_v3_settlement_requires_tahawy_hold trg_referral_v3_settlement_tahawy_hold_reference_immutable; do
  V3_TAHAWY_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$V3_TAHAWY_TRIGGER_CHECK"
  printf '%s' "$V3_TAHAWY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: V3 TAHAWY source/reserve guard $TRIGGER is missing" >&2
    exit 1
  }
done

V3_SETTLEMENT_COMMIT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_settlement_commit_guard';")"
printf '%s\n' "$V3_SETTLEMENT_COMMIT_GUARD_SQL"
for REQUIRED_SQL in 'source_mechanism_tahawy' 'ROW_NUMBER() OVER' 'arbitrary-precision TAHAWY source-pool conservation'; do
  printf '%s' "$V3_SETTLEMENT_COMMIT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: V3 settlement commit guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done


TAHAWY_ONLY_HOLD_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_tahawy_hold_insert_guard';")"
printf '%s\n' "$TAHAWY_ONLY_HOLD_GUARD_SQL"
for REQUIRED_SQL in 'referral_share_minor=0' 'evidence_snapshot_sha256' 'fulfilled'; do
  printf '%s' "$TAHAWY_ONLY_HOLD_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY-only hold guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done


V3_SETTLEMENT_TAHAWY_HOLD_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_settlement_requires_tahawy_hold';")"
printf '%s\n' "$V3_SETTLEMENT_TAHAWY_HOLD_TRIGGER_SQL"
for REQUIRED_SQL in 'NEW.tahawy_hold_id' "h.status='held'" 'vertical_source_pool_tahawy' 'horizontal_source_pool_tahawy'; do
  printf '%s' "$V3_SETTLEMENT_TAHAWY_HOLD_TRIGGER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: mixed-unit V3 settlement hold link is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

TAHAWY_ONLY_HOLD_COMMIT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_tahawy_hold_commit_guard';")"
printf '%s\n' "$TAHAWY_ONLY_HOLD_COMMIT_SQL"
for REQUIRED_SQL in 'vertical_source_pool_tahawy' 'horizontal_source_pool_tahawy' 'commission_referral_v3_tahawy_hold_lines'; do
  printf '%s' "$TAHAWY_ONLY_HOLD_COMMIT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY-only hold commit guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

V3_REVERSAL_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_aggregation_reversal_matches_claim';")"
printf '%s\n' "$V3_REVERSAL_TRIGGER_SQL"
printf '%s' "$V3_REVERSAL_TRIGGER_SQL" | grep -Fq 'original.choice_confirmed_at IS NEW.choice_confirmed_at' || {
  echo "D1 smoke check failed: TAHAWY reversal does not preserve the original choice-confirmation timestamp" >&2
  exit 1
}


V3_TAHAWY_CLAIM_HOLD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_v3_aggregation_reserve_conservation';")"
printf '%s\n' "$V3_TAHAWY_CLAIM_HOLD_SQL"
for REQUIRED_SQL in 'commission_referral_v3_tahawy_holds' 'commission_referral_v3_tahawy_hold_lines' "h.status='held'" 'source_mechanism_tahawy'; do
  printf '%s' "$V3_TAHAWY_CLAIM_HOLD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY aggregation claim does not require its independent hold ($REQUIRED_SQL)" >&2
    exit 1
  }
done

V3_RESERVE_CONSERVATION_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_v3_aggregation_reserve_conservation';")"
printf '%s\n' "$V3_RESERVE_CONSERVATION_SQL"
printf '%s' "$V3_RESERVE_CONSERVATION_SQL" | grep -Fq 'vertical_source_pool_minor+s.horizontal_source_pool_minor' || {
  echo "D1 smoke check failed: V3 TAHAWY reserve conservation guard does not reconcile both source pools" >&2
  exit 1
}

V3_RESERVE_LOCK_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_v3_aggregation_locks_referral_reserve_update';")"
printf '%s\n' "$V3_RESERVE_LOCK_SQL"
for LOCKED_FIELD in 'NEW.status' 'NEW.bucket_key' 'NEW.reason' 'NEW.allocation_id' 'NEW.amount_minor'; do
  printf '%s' "$V3_RESERVE_LOCK_SQL" | grep -Fq "$LOCKED_FIELD" || {
    echo "D1 smoke check failed: V3 TAHAWY reserve lock does not protect $LOCKED_FIELD" >&2
    exit 1
  }
done


# Agent control-plane schema smoke checks. These run only against the local test D1.
for TABLE in agent_registry agent_workload_identities agent_capability_definitions agent_capability_grants agent_policy_decisions agent_approval_records agent_approval_events agent_audit_events; do
  AGENT_TABLE_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$AGENT_TABLE_CHECK"
  printf '%s' "$AGENT_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: agent control-plane table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_agent_capability_grant_insert_guard trg_agent_capability_grant_update_guard trg_agent_capability_grant_revoke_descendants trg_agent_workload_status_revokes_grants trg_agent_registry_suspend_revokes_authority trg_agent_audit_events_no_update trg_agent_audit_events_no_delete; do
  AGENT_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$AGENT_TRIGGER_CHECK"
  printf '%s' "$AGENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: agent control-plane guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Credential-version allocation smoke checks. These guards prevent counter rollback,
# version reuse, identity re-keying, and SQLite INSERT OR REPLACE bypasses.
for TABLE in agent_workload_credential_version_counters agent_verifier_credentials agent_verifier_credential_version_allocators agent_verifier_credential_version_reservations agent_workload_secret_envelopes agent_verifier_secret_envelopes agent_verifier_secret_quarantine agent_workload_secret_quarantine; do
  CREDENTIAL_TABLE_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$CREDENTIAL_TABLE_CHECK"
  printf '%s' "$CREDENTIAL_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: credential-version table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in \
  trg_agent_workload_credential_version_counter_insert_guard \
  trg_agent_workload_credential_version_counter_update_guard \
  trg_agent_workload_credential_version_counter_no_delete \
  trg_agent_workload_credential_version_counter_initialization_guard \
  trg_agent_workload_credential_version_counter_no_replace \
  trg_agent_verifier_allocator_reserve_insert \
  trg_agent_verifier_allocator_reserve_update \
  trg_agent_verifier_credential_insert_guard \
  trg_agent_verifier_credential_version_reservations_no_update \
  trg_agent_verifier_credential_version_reservations_no_delete \
  trg_agent_verifier_credential_version_reservations_require_allocator \
  trg_agent_verifier_credential_version_allocators_no_decrease \
  trg_agent_verifier_credential_version_allocator_initialization_guard \
  trg_agent_verifier_credential_version_allocator_no_delete \
  trg_agent_verifier_credential_version_allocator_single_step \
  trg_agent_verifier_credential_version_allocator_identity_immutable \
  trg_agent_verifier_credential_version_reservations_no_replace \
  trg_agent_verifier_credential_version_allocator_no_replace \
  agent_workload_secret_envelopes_no_update \
  trg_agent_verifier_secret_envelope_no_update \
  trg_agent_workload_secret_quarantine_identity_immutable \
  trg_agent_workload_secret_quarantine_no_regression \
  trg_agent_workload_secret_quarantine_no_delete \
  trg_agent_workload_secret_quarantine_no_replace \
  trg_agent_verifier_secret_quarantine_identity_immutable \
  trg_agent_verifier_secret_quarantine_no_regression \
  trg_agent_verifier_secret_quarantine_no_delete \
  trg_agent_verifier_secret_quarantine_no_replace \
  trg_agent_workload_secret_quarantine_recovery_time_guard \
  trg_agent_verifier_secret_quarantine_recovery_time_guard; do
  CREDENTIAL_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CREDENTIAL_TRIGGER_CHECK"
  printf '%s' "$CREDENTIAL_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: credential-version invariant $TRIGGER is missing" >&2
    exit 1
  }
done


WORKLOAD_QUARANTINE_SCHEMA_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_workload_secret_quarantine';")"
printf '%s\n' "$WORKLOAD_QUARANTINE_SCHEMA_CHECK"
for REQUIRED_WORKLOAD_QUARANTINE_FIELD in 'credential_reference' 'workload_id' 'agent_id' 'credential_version' 'reason_code' 'provision_cleanup_failed' 'revocation_cleanup_failed' 'status' 'cleanup_attempts' 'first_failure_epoch_seconds' 'last_failure_epoch_seconds' 'recovered_at_epoch_seconds' 'last_error_code'; do
  printf '%s' "$WORKLOAD_QUARANTINE_SCHEMA_CHECK" | grep -Fq "$REQUIRED_WORKLOAD_QUARANTINE_FIELD" || {
    echo "D1 smoke check failed: workload secret quarantine is missing $REQUIRED_WORKLOAD_QUARANTINE_FIELD" >&2
    exit 1
  }
done

# Encrypted secret storage must retain ciphertext envelopes and immutable rows;
# cleanup failures must have a durable quarantine record without plaintext material.
for ENVELOPE_TABLE in agent_workload_secret_envelopes agent_verifier_secret_envelopes; do
  ENVELOPE_SCHEMA_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='$ENVELOPE_TABLE';")"
  printf '%s\n' "$ENVELOPE_SCHEMA_CHECK"
  printf '%s' "$ENVELOPE_SCHEMA_CHECK" | grep -Fq 'AES-256-GCM' || {
    echo "D1 smoke check failed: $ENVELOPE_TABLE does not enforce the expected authenticated-encryption algorithm" >&2
    exit 1
  }
  for REQUIRED_ENVELOPE_FIELD in 'credential_reference' 'credential_version' 'schema_version' 'algorithm' 'root_key_id' 'wrapped_dek_nonce' 'wrapped_dek_ciphertext' 'secret_nonce' 'secret_ciphertext' 'created_at_epoch_seconds'; do
    printf '%s' "$ENVELOPE_SCHEMA_CHECK" | grep -Fq "$REQUIRED_ENVELOPE_FIELD" || {
      echo "D1 smoke check failed: $ENVELOPE_TABLE is missing $REQUIRED_ENVELOPE_FIELD" >&2
      exit 1
    }
  done
  if printf '%s' "$ENVELOPE_SCHEMA_CHECK" | grep -Eiq 'plaintext|bearer_token|secret_value|private_key'; then
    echo "D1 smoke check failed: $ENVELOPE_TABLE exposes a plaintext-secret column" >&2
    exit 1
  fi
  if [ "$ENVELOPE_TABLE" = "agent_workload_secret_envelopes" ]; then
    for REQUIRED_IDENTITY_FIELD in 'workload_id' 'agent_id'; do
      printf '%s' "$ENVELOPE_SCHEMA_CHECK" | grep -Fq "$REQUIRED_IDENTITY_FIELD" || {
        echo "D1 smoke check failed: workload envelope is missing $REQUIRED_IDENTITY_FIELD" >&2
        exit 1
      }
    done
  else
    for REQUIRED_IDENTITY_FIELD in 'verifier_id' 'verifier_version' 'verifier_grant_id' 'attempt_id' 'effect_id'; do
      printf '%s' "$ENVELOPE_SCHEMA_CHECK" | grep -Fq "$REQUIRED_IDENTITY_FIELD" || {
        echo "D1 smoke check failed: verifier envelope is missing $REQUIRED_IDENTITY_FIELD" >&2
        exit 1
      }
    done
  fi
done

QUARANTINE_SCHEMA_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_verifier_secret_quarantine';")"
printf '%s\n' "$QUARANTINE_SCHEMA_CHECK"
for REQUIRED_QUARANTINE_FIELD in 'credential_reference' 'verifier_id' 'verifier_version' 'credential_version' 'reason_code' 'provision_cleanup_failed' 'revocation_cleanup_failed' 'status' 'cleanup_attempts' 'first_failure_epoch_seconds' 'last_failure_epoch_seconds' 'recovered_at_epoch_seconds' 'last_error_code'; do
  printf '%s' "$QUARANTINE_SCHEMA_CHECK" | grep -Fq "$REQUIRED_QUARANTINE_FIELD" || {
    echo "D1 smoke check failed: verifier secret quarantine is missing $REQUIRED_QUARANTINE_FIELD" >&2
    exit 1
  }
done

CLEANUP_LEASE_SCHEMA_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_secret_quarantine_cleanup_leases';")"
printf '%s\n' "$CLEANUP_LEASE_SCHEMA_CHECK"
for REQUIRED_LEASE_FIELD in 'secret_kind' 'credential_reference' 'lease_token' 'lease_expires_at_epoch_seconds' 'claimed_at_epoch_seconds'; do
  printf '%s' "$CLEANUP_LEASE_SCHEMA_CHECK" | grep -Fq "$REQUIRED_LEASE_FIELD" || {
    echo "D1 smoke check failed: quarantine cleanup lease table is missing $REQUIRED_LEASE_FIELD" >&2
    exit 1
  }
done


# Budget Surplus linked correction workflow (0256): verify the effective migrated
# schema and trigger bodies, not merely the migration filename/ledger entry.
for TABLE in budget_surplus_correction_cases budget_surplus_correction_approvals budget_surplus_correction_reversal_entries budget_surplus_correction_events; do
  CORRECTION_TABLE_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$CORRECTION_TABLE_CHECK"
  printf '%s' "$CORRECTION_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: Budget Surplus correction table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in \
  trg_budget_surplus_correction_case_source_snapshot \
  trg_budget_surplus_correction_case_amount_within_source \
  trg_budget_surplus_correction_approval_independent \
  trg_budget_surplus_correction_approval_requires_request \
  trg_budget_surplus_correction_request_event_actor \
  trg_budget_surplus_correction_approval_event_actor \
  trg_budget_surplus_correction_reversal_guard \
  trg_budget_surplus_correction_reversed_event_guard \
  trg_budget_surplus_correction_cases_immutable \
  trg_budget_surplus_correction_cases_no_delete \
  trg_budget_surplus_correction_approvals_immutable \
  trg_budget_surplus_correction_approvals_no_delete \
  trg_budget_surplus_correction_reversals_immutable \
  trg_budget_surplus_correction_reversals_no_delete \
  trg_budget_surplus_correction_events_immutable \
  trg_budget_surplus_correction_events_no_delete; do
  CORRECTION_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CORRECTION_TRIGGER_CHECK"
  printf '%s' "$CORRECTION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: Budget Surplus correction guard $TRIGGER is missing" >&2
    exit 1
  }
done

CORRECTION_SOURCE_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_correction_case_source_snapshot';")"
for REQUIRED_SQL in 'budget_surplus_entries' 'budget_surplus_tahawy_entries' 'amount_minor' 'amount_tahawy' 'source_amount_text'; do
  printf '%s' "$CORRECTION_SOURCE_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: correction source snapshot guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

CORRECTION_REVERSAL_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_correction_reversal_guard';")"
for REQUIRED_SQL in "event_type='approved'" 'WITH RECURSIVE' 'source_amount_text' 'amount_text'; do
  printf '%s' "$CORRECTION_REVERSAL_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: exact cumulative correction cap is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

CORRECTION_TERMINAL_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_correction_reversed_event_guard';")"
for REQUIRED_SQL in 'budget_surplus_correction_approvals' 'budget_surplus_correction_reversal_entries' "event_type='approved'" 'correction_amount_text'; do
  printf '%s' "$CORRECTION_TERMINAL_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: correction terminal guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

CASH_NET_VIEW_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='view' AND name='budget_surplus_cash_net_by_allocation_bucket';")"
for REQUIRED_SQL in 'budget_surplus_correction_reversal_entries' 'budget_surplus_correction_cases' "e.event_type='reversed'" 'CAST(r.amount_text AS INTEGER)' 'GROUP BY s.allocation_id,s.bucket_key,s.currency'; do
  printf '%s' "$CASH_NET_VIEW_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: net cash Budget Surplus view is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

for TRIGGER in trg_budget_surplus_entries_no_replace trg_budget_surplus_tahawy_entries_no_replace; do
  SOURCE_NO_REPLACE_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$SOURCE_NO_REPLACE_SQL"
  printf '%s' "$SOURCE_NO_REPLACE_SQL" | grep -Fq 'cannot be replaced' || {
    echo "D1 smoke check failed: immutable original surplus source guard $TRIGGER is missing" >&2
    exit 1
  }
done

for TRIGGER in \
  trg_budget_surplus_correction_cases_no_replace \
  trg_budget_surplus_correction_approvals_no_replace \
  trg_budget_surplus_correction_reversals_no_replace \
  trg_budget_surplus_correction_events_no_replace; do
  NO_REPLACE_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$NO_REPLACE_GUARD_SQL"
  printf '%s' "$NO_REPLACE_GUARD_SQL" | grep -Fq 'cannot be replaced' || {
    echo "D1 smoke check failed: append-only correction evidence guard $TRIGGER does not block replacement" >&2
    exit 1
  }
done

for TRIGGER in trg_budget_surplus_tahawy_canonical_pool_guard trg_association_reward_tahawy_canonical_pool_guard; do
  CANONICAL_TAHAWY_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CANONICAL_TAHAWY_GUARD_SQL"
  for REQUIRED_SQL in "NOT GLOB '0*'" 'canonical positive decimal'; do
    printf '%s' "$CANONICAL_TAHAWY_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: canonical TAHAWY pool guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

for TRIGGER in trg_association_reward_tahawy_aggregate_pool_cap trg_budget_surplus_tahawy_association_pool_cap; do
  TAHAWY_NET_CAP_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$TAHAWY_NET_CAP_SQL"
  for REQUIRED_SQL in 'budget_surplus_correction_reversal_entries' 'budget_surplus_correction_cases' "e.event_type='reversed'" 'WITH RECURSIVE' 'association_share_tahawy'; do
    printf '%s' "$TAHAWY_NET_CAP_SQL" | grep -Fq "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: TAHAWY net pool guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done


# 0266–0268 Association eligibility and identity-review guards: verify the
# effective D1 catalog after the complete lexical migration replay. The Bun
# SQLite tests cover behavior; these checks catch missing/stale D1 trigger bodies.
for TRIGGER in \
  trg_association_pool_reward_positive_stock_insert \
  trg_association_reward_tahawy_positive_stock_insert; do
  ASSOCIATION_STOCK_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ASSOCIATION_STOCK_GUARD_SQL"
  for REQUIRED_SQL in 'p.owner_id=NEW.merchant_id' 'p.stock>0'; do
    printf '%s' "$ASSOCIATION_STOCK_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: Association stock guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

for TRIGGER in \
  trg_association_pool_reward_verified_timestamp_insert \
  trg_association_reward_tahawy_verified_timestamp_insert; do
  ASSOCIATION_IDENTITY_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ASSOCIATION_IDENTITY_GUARD_SQL"
  for REQUIRED_SQL in \
    "m.status='active'" \
    'p.canonical_product_id=o.canonical_product_id' \
    "p.status='active'" \
    'p.deleted_at IS NULL' \
    'p.stock>0' \
    "c.verification_status='verified'" \
    'c.verified_at IS NOT NULL' \
    'length(trim(c.verified_at))>0' \
    "o.status='fulfilled'" \
    'o.merchant_id<>NEW.merchant_id' \
    "completed.status='fulfilled'" \
    '>=3'; do
    printf '%s' "$ASSOCIATION_IDENTITY_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: Association identity guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

ASSOCIATION_MINOR_AMOUNT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_pool_reward_positive_amount_insert';")"
printf '%s\n' "$ASSOCIATION_MINOR_AMOUNT_GUARD_SQL"
for REQUIRED_SQL in 'NEW.amount_minor<=0' 'Association minor-unit reward must be positive'; do
  printf '%s' "$ASSOCIATION_MINOR_AMOUNT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Association positive minor-unit amount guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ASSOCIATION_REVIEW_HOLD_COLUMNS="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('association_tahawy_review_holds');")"
printf '%s\n' "$ASSOCIATION_REVIEW_HOLD_COLUMNS"
for REQUIRED_COLUMN in allocation_id order_id canonical_product_id amount_tahawy currency rule_version identity_verification_status identity_verified_at reason status idempotency_key; do
  printf '%s' "$ASSOCIATION_REVIEW_HOLD_COLUMNS" | grep -Fq "$REQUIRED_COLUMN" || {
    echo "D1 smoke check failed: Association TAHAWY review-hold table is missing $REQUIRED_COLUMN" >&2
    exit 1
  }
done

for TRIGGER in \
  trg_association_tahawy_review_hold_insert_guard \
  trg_association_tahawy_review_hold_immutable \
  trg_association_tahawy_review_hold_no_delete \
  trg_association_pool_reward_no_review_hold \
  trg_association_tahawy_reward_no_review_hold \
  trg_association_tahawy_surplus_no_review_hold; do
  ASSOCIATION_REVIEW_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ASSOCIATION_REVIEW_TRIGGER_SQL"
  printf '%s' "$ASSOCIATION_REVIEW_TRIGGER_SQL" | grep -Fq 'association_tahawy_review_holds' || {
    echo "D1 smoke check failed: Association review-hold guard $TRIGGER is missing its evidence-table binding" >&2
    exit 1
  }
done

ASSOCIATION_REVIEW_INSERT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_tahawy_review_hold_insert_guard';")"
for REQUIRED_SQL in \
  'a.association_share_tahawy=NEW.amount_tahawy' \
  "o.status='fulfilled'" \
  "NEW.reason='canonical_identity_needs_review'" \
  'length(trim(c.verified_at))=0' \
  'association_reward_tahawy' \
  'association_pool_rewards' \
  'budget_surplus_tahawy_entries'; do
  printf '%s' "$ASSOCIATION_REVIEW_INSERT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Association review-hold insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done


# 0269: canonical positive TAHAWY Association amounts remain text-backed and exact.
ASSOCIATION_TAHAWY_AMOUNT_GUARD_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_amount_canonical';")"
printf '%s\\n' "$ASSOCIATION_TAHAWY_AMOUNT_GUARD_SQL"
for REQUIRED_SQL in \
  "typeof(NEW.amount_tahawy) <> 'text'" \
  "NEW.amount_tahawy GLOB '*[^0-9]*'" \
  "NEW.amount_tahawy NOT GLOB '*[1-9]*'" \
  "substr(NEW.amount_tahawy, 1, 1) = '0'" \
  'TAHAWY Association amount must be a canonical positive decimal integer'; do
  printf '%s' "$ASSOCIATION_TAHAWY_AMOUNT_GUARD_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: canonical TAHAWY Association amount guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0296-0299 exact TAHAWY payer snapshot and cancellation guards.
# These assertions run after Wrangler has replayed every migration against the
# disposable local D1 database. They intentionally inspect the effective
# sqlite_schema, not merely the migration files or the Bun minimal-schema test.

for TABLE_COLUMN in \
  'orders|commission_payer_tahawy_rule_version' \
  'orders|commission_total_tahawy' \
  'orders|buyer_commission_tahawy' \
  'orders|seller_commission_tahawy' \
  'orders|budget_surplus_remainder_tahawy' \
  'orders|commission_payer_tahawy_snapshot_json' \
  'orders|commission_payer_tahawy_snapshot_sha256' \
  'commission_pending_vault|payer_commission_tahawy_rule_version' \
  'commission_pending_vault|payer_commission_total_tahawy' \
  'commission_pending_vault|payer_buyer_commission_tahawy' \
  'commission_pending_vault|payer_seller_commission_tahawy' \
  'commission_pending_vault|payer_budget_surplus_remainder_tahawy' \
  'commission_pending_vault|payer_snapshot_json' \
  'commission_pending_vault|payer_snapshot_sha256' \
  'commission_pending_vault|effective_payer_commission_total_tahawy' \
  'commission_pending_vault|effective_payer_buyer_commission_tahawy' \
  'commission_pending_vault|effective_payer_seller_commission_tahawy' \
  'commission_pending_vault|effective_payer_budget_surplus_remainder_tahawy' \
  'commission_pending_vault|effective_payer_snapshot_json' \
  'commission_pending_vault|effective_payer_snapshot_sha256' \
  'order_quantity_adjustments|payer_rule_version' \
  'order_quantity_adjustments|original_payer_commission_total_tahawy' \
  'order_quantity_adjustments|original_payer_buyer_commission_tahawy' \
  'order_quantity_adjustments|original_payer_seller_commission_tahawy' \
  'order_quantity_adjustments|previous_remaining_payer_commission_total_tahawy' \
  'order_quantity_adjustments|previous_remaining_payer_buyer_commission_tahawy' \
  'order_quantity_adjustments|previous_remaining_payer_seller_commission_tahawy' \
  'order_quantity_adjustments|remaining_payer_commission_total_tahawy' \
  'order_quantity_adjustments|remaining_payer_buyer_commission_tahawy' \
  'order_quantity_adjustments|remaining_payer_seller_commission_tahawy' \
  'order_quantity_adjustments|adjustment_cancelled_payer_commission_total_tahawy' \
  'order_quantity_adjustments|adjustment_cancelled_payer_buyer_commission_tahawy' \
  'order_quantity_adjustments|adjustment_cancelled_payer_seller_commission_tahawy' \
  'order_quantity_adjustments|cancelled_payer_commission_total_tahawy' \
  'order_quantity_adjustments|cancelled_payer_buyer_commission_tahawy' \
  'order_quantity_adjustments|cancelled_payer_seller_commission_tahawy'; do
  TABLE="${TABLE_COLUMN%%|*}"
  COLUMN="${TABLE_COLUMN##*|}"
  EXACT_PAYER_COLUMN_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('$TABLE') WHERE name='$COLUMN';")"
  printf '%s\n' "$EXACT_PAYER_COLUMN_CHECK"
  printf '%s' "$EXACT_PAYER_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: exact TAHAWY payer column $TABLE.$COLUMN is missing after migrations" >&2
    exit 1
  }
done

for TRIGGER in \
  trg_orders_require_exact_tahawy_payer_snapshot \
  trg_orders_exact_tahawy_payer_snapshot_immutable \
  trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot \
  trg_commission_ledger_capture_exact_tahawy_payers \
  trg_commission_ledger_capture_vault \
  trg_order_quantity_adjustment_exact_tahawy_payer_guard \
  trg_orders_exact_tahawy_payer_arithmetic \
  trg_commission_pending_vault_exact_tahawy_arithmetic \
  trg_order_quantity_adjustment_exact_tahawy_arithmetic \
  trg_order_quantity_adjustment_exact_tahawy_conservation; do
  EXACT_PAYER_TRIGGER_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EXACT_PAYER_TRIGGER_CHECK"
  printf '%s' "$EXACT_PAYER_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: exact TAHAWY payer trigger $TRIGGER is missing after migrations" >&2
    exit 1
  }
done

ORDERS_EXACT_PAYER_INSERT_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_require_exact_tahawy_payer_snapshot';")"
for REQUIRED_SQL in \
  'commission-payer-v3-equal-125bp-tahawy' \
  'buyer_commission_tahawy IS NOT seller_commission_tahawy' \
  "budget_surplus_remainder_tahawy IS NOT '0'" \
  'commission_payer_tahawy_snapshot_sha256' \
  "json_each(NEW.commission_payer_tahawy_snapshot_json))<>14"; do
  printf '%s' "$ORDERS_EXACT_PAYER_INSERT_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: exact order payer snapshot guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

PENDING_EXACT_PAYER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot';")"
for REQUIRED_SQL in \
  'o.commission_payer_tahawy_rule_version' \
  'NEW.payer_snapshot_sha256 IS o.commission_payer_tahawy_snapshot_sha256' \
  'NEW.effective_payer_snapshot_sha256 IS NOT NULL' \
  "NEW.effective_payer_budget_surplus_remainder_tahawy IS '0'" \
  'effectiveCommissionPayerTahawySnapshotSha256'; do
  printf '%s' "$PENDING_EXACT_PAYER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: pending-vault payer/order snapshot binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

for SPEC in \
  'trg_orders_exact_tahawy_payer_arithmetic|1250000|commission_basis_minor|commission_total_tahawy' \
  'trg_commission_pending_vault_exact_tahawy_arithmetic|1250000|NEW.gross_minor|effective_payer_commission_total_tahawy' \
  'trg_order_quantity_adjustment_exact_tahawy_arithmetic|original_payer_commission_total_tahawy|remaining_payer_commission_total_tahawy|adjustment_cancelled_payer_commission_total_tahawy' \
  'trg_order_quantity_adjustment_exact_tahawy_conservation|NEW.previous_remaining_payer_buyer_commission_tahawy|NEW.cancelled_payer_buyer_commission_tahawy|ltrim(output'; do
  TRIGGER="${SPEC%%|*}"
  REMAINING="${SPEC#*|}"
  BODY="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$BODY"
  while [[ -n "$REMAINING" ]]; do
    REQUIRED_SQL="${REMAINING%%|*}"
    if [[ "$REMAINING" == *'|'* ]]; then
      REMAINING="${REMAINING#*|}"
    else
      REMAINING=""
    fi
    printf '%s' "$BODY" | grep -Fq "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: exact TAHAWY arithmetic/conservation trigger $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

LEDGER_PAYER_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_ledger_capture_vault';")"
for REQUIRED_SQL in 'WHERE NEW.payer_commission_tahawy_rule_version IS NULL' 'commission_ledger_entries' 'commission-buyer-payer:' 'commission-seller-payer:'; do
  printf '%s' "$LEDGER_PAYER_TRIGGER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: canonical commission ledger legacy/v3 payer separation is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

echo "PASS: D1 effective schema includes exact TAHAWY payer snapshots, arithmetic, cancellation conservation, and canonical journal guards."


# 0133/0323 must preserve every order guard that reads commission_allocations.
for TRIGGER in \
  trg_allocated_order_cannot_be_cancelled \
  trg_allocated_order_financial_basis_immutable \
  trg_allocated_order_attribution_immutable \
  trg_order_commercial_snapshot_immutable \
  trg_orders_merchant_gross_snapshot_immutable \
  trg_association_reward_allocation_consistency_insert \
  trg_association_reward_allocation_consistency_update \
  trg_referral_tree_reward_allocation_consistency \
  trg_transaction_referral_reward_allocation_consistency \
  trg_stockout_route_fulfilled_evidence_valid_insert \
  trg_budget_surplus_currency_matches_allocation \
  trg_commission_referral_settlement_source_guard \
  trg_commission_reserve_reclassification_valid_insert \
  trg_referral_tree_reward_requires_reclassification \
  trg_association_reward_tahawy_pool_context; do
  ORDER_GUARD_CHECK="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ORDER_GUARD_CHECK"
  printf '%s' "$ORDER_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: allocation-dependent order guard $TRIGGER is missing after migrations" >&2
    exit 1
  }
done

# 0277 merchant-gross snapshot immutability, including the one-time safe
# initialization window for legacy orders that have no commission allocation.
MERCHANT_GROSS_TRIGGER_SQL="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_merchant_gross_snapshot_immutable';")"
for REQUIRED_SQL in \
  'OLD.commission_snapshot_required=0' \
  'OLD.commission_basis_minor=0' \
  'NEW.commission_basis_minor=OLD.total_minor' \
  'NOT EXISTS' \
  'FROM commission_allocations allocation'; do
  printf '%s' "$MERCHANT_GROSS_TRIGGER_SQL" | grep -Fq "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: legacy-safe merchant gross immutability exception is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
