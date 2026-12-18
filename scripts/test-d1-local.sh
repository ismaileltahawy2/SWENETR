#!/usr/bin/env bash
set -euo pipefail

# Compare effective SQLite SQL independently of cosmetic whitespace.

# Reuse one authoritative sqlite_master snapshot for object names and SQL bodies.
# This avoids repeated Wrangler startups while retaining the individual assertions.
d1_execute() {
  local database="$1"
  shift
  local sql=""
  local i
  local -a args=("$@")
  local has_local=0
  local arg
  for arg in "${args[@]}"; do
    case "$arg" in
      --local) has_local=1 ;;
      --remote*|--preview*)
        echo "Refusing unsafe D1 execution flag: $arg" >&2
        return 1
        ;;
    esac
  done
  if [[ "$has_local" -ne 1 ]]; then
    echo "Every D1 query must explicitly use --local" >&2
    return 1
  fi
  for ((i=0; i<${#args[@]}-1; i++)); do
    if [[ "${args[i]}" == "--command" ]]; then
      sql="${args[i+1]}"
      break
    fi
  done
  local schema_query_re="^SELECT (name|sql) FROM sqlite_master WHERE type='([^']+)' AND name='([^']+)';$"
  if [[ "$sql" =~ $schema_query_re ]]; then
    local selected_field="${BASH_REMATCH[1]}"
    local object_type="${BASH_REMATCH[2]}"
    local object_name="${BASH_REMATCH[3]}"
    local cached_value=""
    if cached_value="$(printf '%s' "$SCHEMA_OBJECTS_JSON" | node -e '
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", chunk => input += chunk);
      process.stdin.on("end", () => {
        try {
          const objects = JSON.parse(input);
          const [field, type, name] = process.argv.slice(1);
          const object = objects.find(item => item.type === type && item.name === name);
          if (!object) process.exitCode = 3;
          else if (object[field] != null) process.stdout.write(String(object[field]));
        } catch (error) {
          process.stderr.write("Invalid D1 schema snapshot JSON: " + error.message + "\n");
          process.exitCode = 2;
        }
      });
    ' "$selected_field" "$object_type" "$object_name")"; then
      if [[ -n "$cached_value" ]]; then
        printf '%s\n' "$cached_value"
        return 0
      fi
    else
      local cache_status=$?
      if [[ "$cache_status" -ne 3 ]]; then
        echo "D1 schema snapshot could not be decoded (node exit $cache_status)" >&2
        return "$cache_status"
      fi
    fi
    echo "D1 schema snapshot miss for $object_type $object_name; confirming directly" >&2
    wrangler d1 execute "$database" "${args[@]}" --persist-to "$PERSIST"
    return $?
  fi
  wrangler d1 execute "$database" "${args[@]}" --persist-to "$PERSIST"
}

contains_sql_fragment() {
  local actual compact_actual compact_expected
  actual="$1"
  compact_actual="$(printf '%s' "$actual" | tr -d '[:space:]')"
  compact_expected="$(printf '%s' "$2" | tr -d '[:space:]')"
  [[ "$compact_actual" == *"$compact_expected"* ]]
}

require_trigger_sql_fragments() {
  local trigger="$1"
  shift
  local body required_sql
  body="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$trigger';")"
  for required_sql in "$@"; do
    contains_sql_fragment "$body" "$required_sql" || {
      echo "D1 smoke check failed: effective trigger $trigger is missing $required_sql" >&2
      return 1
    }
  done
}

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER_ENTRY="$PROJECT_ROOT/node_modules/wrangler/bin/wrangler.js"
CONFIG="wrangler.d1-test.jsonc"
DATABASE="swenetr-d1-test-only"
PERSIST="$(mktemp -d "${TMPDIR:-/tmp}/swenetr-d1-local.XXXXXX")"
cd "$PROJECT_ROOT"

# The smoke database must never reuse project-local Wrangler state.
case "$PERSIST" in
  "$PROJECT_ROOT"/*)
    echo "D1 smoke check failed: temporary persistence path is inside the repository" >&2
    exit 1
    ;;
esac
[[ -d "$PERSIST" && -w "$PERSIST" ]] || {
  echo "D1 smoke check failed: isolated D1 persistence directory is unavailable" >&2
  exit 1
}

# Keep Wrangler's verbose migration ledger and schema-query output out of the
# Actions job log. On failure, emit only the diagnostic tail so the first real
# SQLite/Wrangler error remains visible and retrievable.
DIAGNOSTIC_LOG="$(mktemp "${TMPDIR:-/tmp}/swenetr-d1-smoke.XXXXXX.log")"
exec 3>&1
exec >"$DIAGNOSTIC_LOG" 2>&1
finish_d1_diagnostics() {
  local status=$?
  trap - EXIT
  if [[ "$status" -eq 0 ]]; then
    # Preserve focused Bun test evidence before deleting the diagnostic log.
    # Keep Actions output concise while exposing the pass/fail totals.
    grep -E 'Running focused D1-depth migration regression tests|[0-9]+ pass|[0-9]+ fail|Ran [0-9]+ tests across' "$DIAGNOSTIC_LOG" \
      | sed -E 's/\x1B\[[0-9;]*[[:alpha:]]//g' >&3 || true
    printf 'PASS: local D1 migration smoke checks completed.\n' >&3
  else
    printf 'FAIL: local D1 migration smoke checks (exit %s); diagnostic tail follows.\n' "$status" >&3
    tail -n 200 "$DIAGNOSTIC_LOG" >&3 || true
  fi
  rm -f "$DIAGNOSTIC_LOG"
  rm -rf "$PERSIST"
  exit "$status"
}
trap finish_d1_diagnostics EXIT

# Wrangler must execute under Node.js; Bun launching Wrangler can crash its
# native SQLite/SQLite-vec memory allocator before D1 migrations even start.
command -v node >/dev/null 2>&1 || { echo "Node.js is required to run Wrangler D1 checks" >&2; exit 1; }
[[ -f "$WRANGLER_ENTRY" ]] || { echo "Pinned Wrangler Node.js entrypoint is missing: $WRANGLER_ENTRY" >&2; exit 1; }
wrangler() { node "$WRANGLER_ENTRY" "$@"; }

# Fail closed if this harness is changed to point at a non-test database.
test -f "$CONFIG" || { echo "Missing local D1 test config: $CONFIG" >&2; exit 1; }
grep -Fq '"name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected Wrangler test config name" >&2; exit 1; }
grep -Fq '"database_name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected D1 test database name" >&2; exit 1; }
grep -Fq '"database_id": "00000000-0000-0000-0000-000000000000"' "$CONFIG" || { echo "D1 test config must use the local-only placeholder ID" >&2; exit 1; }
grep -Fq '"migrations_dir": "migrations"' "$CONFIG" || { echo "Unexpected D1 migrations directory" >&2; exit 1; }

# This harness intentionally always uses Wrangler's local D1 emulator.
# Never remove --local, add --remote, or add a remote database identifier here.
WRANGLER_COMMAND='wrangler d1 '
if grep -F "$WRANGLER_COMMAND" "$0" | grep -v "WRANGLER_COMMAND=" | grep -Fv 'd1 execute "$database"' | grep -Ev -- '--local'; then
  echo "Every Wrangler D1 command in this harness must include --local" >&2
  exit 1
fi
if grep -F "$WRANGLER_COMMAND" "$0" | grep -v "WRANGLER_COMMAND=" | grep -Eq -- '--remote|--preview'; then
  echo "Unsafe remote/preview flag found in a Wrangler D1 command" >&2
  exit 1
fi

# Wrangler skips the confirmation prompt in non-interactive CI; --yes is not a supported flag.
wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST"
# A second application must be a no-op; Wrangler's migration ledger should prevent reruns.
wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST"
MIGRATION_STATUS="$(wrangler d1 migrations list "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST")"
# Keep a narrow status trace so a missing ledger entry can be distinguished
# from a Wrangler output/formatting issue without dumping the full migration list.
printf '%s\n' "$MIGRATION_STATUS" | grep -E '0050_commerce_currency_code_shape|0051_payout_release_fail_closed|0059_legacy_paid_ledger_status_immutable|[Pp]ending|[Aa]pplied' || true

# Verify Wrangler's actual local migration ledger contains every checked-in SQL migration.
# This catches a migration file that exists in the repository but was skipped by the runner.
MIGRATION_LEDGER="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT group_concat(name, '|') AS name FROM (SELECT name FROM d1_migrations ORDER BY name);")"
# Emit only the boundary rows and the result envelope for actionable diagnostics.
printf '%s\n' "$MIGRATION_LEDGER" | grep -E '0050_commerce_currency_code_shape|0051_payout_release_fail_closed|0059_legacy_paid_ledger_status_immutable|results|success' || true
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
FOREIGN_KEY_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM pragma_foreign_key_check) THEN 'FOREIGN_KEY_VIOLATIONS' ELSE 'FOREIGN_KEY_CHECK_OK' END AS result;")"
printf '%s\n' "$FOREIGN_KEY_CHECK"
printf '%s' "$FOREIGN_KEY_CHECK" | grep -Fq 'FOREIGN_KEY_CHECK_OK' || {
  echo "D1 smoke check failed: migrated schema contains foreign-key violations" >&2
  exit 1
}

# Snapshot the effective schema definitions once. The JSON aggregate keeps
# Wrangler's result to one row while caching exact names and SQL bodies for the
# many assertions below; an unexpected cache miss is confirmed with one live lookup.
refresh_schema_objects() {
  local raw_snapshot
  raw_snapshot="$(wrangler d1 execute "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST" --command "SELECT json_group_array(json_object('type',type,'name',name,'sql',sql)) AS schema_objects_json FROM sqlite_master WHERE name IS NOT NULL AND type IN ('table','view','trigger','index');")"
  SCHEMA_OBJECTS_JSON="$(printf '%s' "$raw_snapshot" | node -e '
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", chunk => input += chunk);
    process.stdin.on("end", () => {
      try {
        // Wrangler writes its human-readable banner before the JSON result.
        const jsonStart = input.indexOf("[");
        if (jsonStart < 0) throw new Error("Wrangler output contains no JSON result array");
        const outer = JSON.parse(input.slice(jsonStart));
        const nested = outer?.[0]?.results?.[0]?.schema_objects_json;
        if (typeof nested !== "string") throw new Error("Wrangler did not return schema_objects_json");
        const objects = JSON.parse(nested);
        if (!Array.isArray(objects)) throw new Error("schema_objects_json is not an array");
        process.stdout.write(JSON.stringify(objects));
      } catch (error) {
        process.stderr.write("Unable to decode D1 schema snapshot: " + error.message + "\n");
        process.exitCode = 1;
      }
    });
  ')"
}
refresh_schema_objects
if [[ -z "$SCHEMA_OBJECTS_JSON" || "$SCHEMA_OBJECTS_JSON" == "[]" ]]; then
  echo "D1 smoke check failed: schema object snapshot is empty" >&2
  exit 1
fi

# The closed-gate basis sentinel may only be replaced by the validated same-order
# commission activation (0 -> 1). Verify the forward guard exists and carries
# both sides of that state predicate in the effective D1 trigger body.
CLOSED_GATE_BASIS_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_closed_gate_basis_requires_activation';")"
printf '%s\n' "$CLOSED_GATE_BASIS_GUARD_SQL"
for REQUIRED_SQL in "OLD.commission_snapshot_required=0" "NEW.commission_snapshot_required=0" "OLD.idempotency_key IS NOT NULL" "NEW.commission_basis_minor IS NOT OLD.commission_basis_minor"; do
  contains_sql_fragment "$CLOSED_GATE_BASIS_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: closed-gate basis guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Pending commission-vault snapshot proofs are split into D1-depth-bounded guards.
for TRIGGER in \
  trg_orders_unclaimed_guest_fulfillment_guard \
  trg_commission_pending_vault_requires_claimed_customer \
  trg_commission_allocations_requires_claimed_customer \
  trg_commission_pending_vault_insert_guard \
  trg_commission_pending_vault_quantity_adjustment_snapshot_guard \
  trg_commission_pending_vault_payload_identity_guard \
  trg_commission_pending_vault_exact_tahawy_arithmetic \
  trg_commission_pending_vault_destination_pool_weights_guard \
  trg_commission_pending_vault_payload_pricing_guard \
  trg_commission_pending_vault_payload_payer_guard \
  trg_commission_pending_vault_payload_amounts_guard \
  trg_commission_pending_vault_no_posted_allocation_guard \
  trg_commission_pending_vault_no_replace \
  trg_commission_pending_vault_no_update \
  trg_commission_pending_vault_no_delete; do
  PENDING_VAULT_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$PENDING_VAULT_GUARD_CHECK"
  printf '%s' "$PENDING_VAULT_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: bounded pending-vault guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Guest checkout remains open, but fulfillment and either commission path require
# the immutable order identity to be bound by a verified customer claim.
for SPEC in \
  "trg_orders_unclaimed_guest_fulfillment_insert_guard|BEFORE INSERT ON orders|NEW.status='fulfilled'|NEW.customer_user_id IS NULL" \
  "trg_orders_unclaimed_guest_fulfillment_guard|BEFORE UPDATE OF status ON orders|NEW.status='fulfilled'|NEW.customer_user_id IS NULL" \
  "trg_commission_pending_vault_requires_claimed_customer|BEFORE INSERT ON commission_pending_vault|commission_pending_vault|o.customer_user_id IS NOT NULL" \
  "trg_commission_allocations_requires_claimed_customer|BEFORE INSERT ON commission_allocations|commission_allocations|o.customer_user_id IS NOT NULL"; do
  IFS='|' read -r TRIGGER REQUIRED_ONE REQUIRED_TWO REQUIRED_THREE <<< "$SPEC"
  GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  for REQUIRED_SQL in "$REQUIRED_ONE" "$REQUIRED_TWO" "$REQUIRED_THREE"; do
    contains_sql_fragment "$GUARD_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: guest-claim boundary $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

# Verify the effective SQL bodies, not only trigger names. These are the
# financial snapshot, payer, allocation-exclusion, and append-only invariants.
PENDING_VAULT_INSERT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_insert_guard';")"
for REQUIRED_SQL in "o.id=NEW.order_id" "o.merchant_id=NEW.merchant_id" "o.status='accepted'" "o.commission_snapshot_required=1" "o.currency=NEW.currency"; do
  contains_sql_fragment "$PENDING_VAULT_INSERT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: pending-vault order-binding guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

PENDING_VAULT_QUANTITY_SNAPSHOT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_quantity_adjustment_snapshot_guard';")"
for REQUIRED_SQL in \
  "json_extract(NEW.payload_json,'$.snapshot.quantityAdjustmentIds') IS NOT NULL" \
  "json_array_length(json_extract(NEW.payload_json,'$.snapshot.quantityAdjustmentIds'))" \
  "quantityAdjustmentsSha256" \
  "CAST(j.key AS INTEGER)=a.sequence_number-1" \
  "json_extract(NEW.payload_json,'$.snapshot.quantity') IS o.quantity-COALESCE" \
  "json_extract(NEW.payload_json,'$.snapshot.grossMinor') IS NEW.gross_minor"; do
  contains_sql_fragment "$PENDING_VAULT_QUANTITY_SNAPSHOT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: pending-vault quantity-adjustment snapshot proof is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

PENDING_VAULT_IDENTITY_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_payload_identity_guard';")"
contains_sql_fragment "$PENDING_VAULT_IDENTITY_GUARD_SQL" "json_extract(NEW.payload_json,'$.snapshot.canonicalProductId') IS o.canonical_product_id" || {
  echo "D1 smoke check failed: pending-vault canonical-product identity proof is missing" >&2
  exit 1
}

PENDING_VAULT_PRICING_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_payload_pricing_guard';")"
for REQUIRED_SQL in "json_extract(NEW.payload_json,'$.snapshot.commissionPolicyVersion') IS o.commission_policy_version" "json_extract(NEW.payload_json,'$.snapshot.commissionTransactionKind') IS o.commission_transaction_kind" "json_extract(NEW.payload_json,'$.snapshot.commissionRateRuleVersion') IS o.commission_rate_rule_version" "json_extract(NEW.payload_json,'$.snapshot.commissionRateBasisPoints') IS o.commission_rate_basis_points"; do
  contains_sql_fragment "$PENDING_VAULT_PRICING_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: pending-vault pricing snapshot proof is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

PENDING_VAULT_PAYER_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_payload_payer_guard';")"
contains_sql_fragment "$PENDING_VAULT_PAYER_GUARD_SQL" "json_extract(NEW.payload_json,'$.snapshot.commissionPayer') IS o.commission_payer" || {
  echo "D1 smoke check failed: pending-vault payer snapshot proof is missing" >&2
  exit 1
}

PENDING_VAULT_AMOUNTS_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_payload_amounts_guard';")"
for REQUIRED_SQL in "json_extract(NEW.payload_json,'$.snapshot.buyerCommissionMinor') IS NEW.buyer_commission_minor" "json_extract(NEW.payload_json,'$.snapshot.sellerNetMinor') IS NEW.seller_net_minor"; do
  contains_sql_fragment "$PENDING_VAULT_AMOUNTS_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: pending-vault amount snapshot proof is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

PENDING_VAULT_ALLOCATION_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_no_posted_allocation_guard';")"
contains_sql_fragment "$PENDING_VAULT_ALLOCATION_GUARD_SQL" "EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=NEW.order_id)" || {
  echo "D1 smoke check failed: pending-vault posted-allocation exclusion is missing" >&2
  exit 1
}

PENDING_VAULT_NO_REPLACE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_no_replace';")"
contains_sql_fragment "$PENDING_VAULT_NO_REPLACE_SQL" "EXISTS(SELECT 1 FROM commission_pending_vault WHERE id=NEW.id OR order_id=NEW.order_id)" || {
  echo "D1 smoke check failed: pending-vault no-replacement invariant is missing" >&2
  exit 1
}
PENDING_VAULT_NO_UPDATE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_no_update';")"
contains_sql_fragment "$PENDING_VAULT_NO_UPDATE_SQL" "RAISE(ABORT,'pending vault envelope is immutable')" || {
  echo "D1 smoke check failed: pending-vault immutability invariant is missing" >&2
  exit 1
}
PENDING_VAULT_NO_DELETE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_no_delete';")"
contains_sql_fragment "$PENDING_VAULT_NO_DELETE_SQL" "RAISE(ABORT,'pending vault is append-only')" || {
  echo "D1 smoke check failed: pending-vault append-only invariant is missing" >&2
  exit 1
}

# Migration 0280's monolithic destination-plan trigger is replaced by bounded proofs.
for TRIGGER in \
  trg_commission_pending_vault_destination_snapshot_guard \
  trg_commission_pending_vault_destination_plan_totals_guard \
  trg_commission_pending_vault_destination_component_totals_guard \
  trg_commission_pending_vault_destination_line_shape_guard \
  trg_commission_pending_vault_destination_line_reason_guard \
  trg_commission_pending_vault_destination_recipient_scope_guard \
  trg_commission_pending_vault_destination_association_evidence_guard \
  trg_commission_pending_vault_destination_vertical_merchant_evidence_guard \
  trg_commission_pending_vault_destination_vertical_customer_evidence_guard \
  trg_commission_pending_vault_destination_horizontal_evidence_guard \
  trg_commission_pending_vault_destination_component_routing_guard \
  trg_commission_pending_vault_destination_pool_weights_guard; do
  DESTINATION_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$DESTINATION_GUARD_CHECK"
  printf '%s' "$DESTINATION_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: bounded pending-vault destination guard $TRIGGER is missing" >&2
    exit 1
  }
done

DESTINATION_POOL_WEIGHTS_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_destination_pool_weights_guard';")"
HORIZONTAL_POOL_WEIGHT_SQL="${DESTINATION_POOL_WEIGHTS_SQL#*horizontalPoolMinor}"
contains_sql_fragment "$HORIZONTAL_POOL_WEIGHT_SQL" '+ 1' || {
  echo "D1 smoke check failed: horizontal pool guard does not count the equal vertical remainder as its higher-priority tie competitor" >&2
  exit 1
}

DESTINATION_ORDER_POLICY_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_destination_policy_version_immutable';")"
contains_sql_fragment "$DESTINATION_ORDER_POLICY_GUARD_SQL" 'OLD.commission_destination_policy_version IS NOT NEW.commission_destination_policy_version' || {
  echo "D1 smoke check failed: order destination policy version immutability guard is missing" >&2
  exit 1
}
DESTINATION_HEADER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_destination_snapshot_guard';")"
for REQUIRED_SQL in "snapshot_approved_pending" "commission-destination-v2-project50-association10-horizontal20-vertical20" "destinationPolicy.planSha256"; do
  contains_sql_fragment "$DESTINATION_HEADER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: pending-vault destination header guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
if printf '%s' "$DESTINATION_HEADER_SQL" | grep -Fq 'json_each'; then
  echo "D1 smoke check failed: monolithic pending-vault destination proof remains installed" >&2
  exit 1
fi

for REQUIRED_SQL in "projectShareMinor" "associationPoolMinor" "verticalPoolMinor" "horizontalPoolMinor" "commission_total_minor*50" "commission_total_minor*20" "50/10/20/20 policy"; do
  contains_sql_fragment "$DESTINATION_POOL_WEIGHTS_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: destination 50/10/20/20 component-weight guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0312: the compatibility allocation row must preserve the exact
# destination-policy snapshot bound to its order, and that snapshot is immutable.
ALLOCATION_DESTINATION_POLICY_COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_allocations') WHERE name='commission_destination_policy_version';")"
printf '%s\n' "$ALLOCATION_DESTINATION_POLICY_COLUMN_CHECK"
printf '%s' "$ALLOCATION_DESTINATION_POLICY_COLUMN_CHECK" | grep -Fq 'commission_destination_policy_version' || {
  echo "D1 smoke check failed: commission_allocations destination policy snapshot column is missing" >&2
  exit 1
}

ALLOCATION_DESTINATION_MATCH_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_destination_policy_matches_order';")"
for REQUIRED_SQL in \
  "BEFORE INSERT ON commission_allocations" \
  "o.id=NEW.order_id" \
  "o.commission_destination_policy_version IS NEW.commission_destination_policy_version" \
  "allocation destination policy must match the immutable order snapshot"; do
  contains_sql_fragment "$ALLOCATION_DESTINATION_MATCH_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation/order destination policy binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_DESTINATION_IMMUTABLE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_destination_policy_immutable';")"
for REQUIRED_SQL in \
  "BEFORE UPDATE OF commission_destination_policy_version ON commission_allocations" \
  "NEW.commission_destination_policy_version IS NOT OLD.commission_destination_policy_version" \
  "allocation destination policy snapshot is immutable"; do
  contains_sql_fragment "$ALLOCATION_DESTINATION_IMMUTABLE_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation destination policy immutability is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0338 replaces the monolithic 0329 insert trigger with bounded
# guards. Verify every guard exists in the migrated D1 schema and the old
# monolithic trigger is absent.
for TRIGGER in \
  trg_order_quantity_adjustment_parent_identity_guard \
  trg_order_quantity_adjustment_sequence_quantity_guard \
  trg_order_quantity_adjustment_commission_snapshot_required_guard_01 \
  trg_order_quantity_adjustment_snapshotless_state_guard_01 \
  trg_order_quantity_adjustment_snapshotless_state_guard_02 \
  trg_order_quantity_adjustment_snapshotless_state_guard_03 \
  trg_order_quantity_adjustment_snapshotless_state_guard_04 \
  trg_order_quantity_adjustment_snapshotless_state_guard_05 \
  trg_order_quantity_adjustment_snapshotless_state_guard_06 \
  trg_order_quantity_adjustment_snapshotless_state_guard_07 \
  trg_order_quantity_adjustment_commission_math_required_guard_01 \
  trg_order_quantity_adjustment_commission_math_required_guard_02 \
  trg_order_quantity_adjustment_commission_math_zero_guard_01 \
  trg_order_quantity_adjustment_commission_math_zero_guard_02; do
  CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CHECK"
  printf '%s' "$CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split partial-cancellation guard $TRIGGER is missing" >&2
    exit 1
  }
done
for TRIGGER in \
  trg_orders_validate_commission_snapshot_activation_guard_01 \
  trg_orders_validate_commission_snapshot_activation_guard_02 \
  trg_orders_validate_commission_snapshot_activation_guard_03 \
  trg_orders_validate_commission_snapshot_activation_guard_04; do
  TRIGGER_STATE="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER') THEN 'PRESENT' ELSE 'ABSENT' END AS result;")"
  printf '%s' "$TRIGGER_STATE" | grep -Fq 'PRESENT' || {
    echo "D1 smoke check failed: split commission activation guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Migration 0349 makes the new shared-payer minor fields non-allocating
# projections. Exact payer liability remains in the TAHAWY snapshot/ledger.
for TRIGGER in \
  trg_orders_idempotent_insert_requires_shared_snapshot \
  trg_orders_validate_commission_snapshot_activation_guard_03; do
  EFFECTIVE_PAYER_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EFFECTIVE_PAYER_GUARD_SQL"
  printf '%s' "$EFFECTIVE_PAYER_GUARD_SQL" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: migration 0349 effective payer projection guard $TRIGGER is missing" >&2
    exit 1
  }
  if printf '%s' "$EFFECTIVE_PAYER_GUARD_SQL" | grep -Fq '(NEW.commission_total_minor+1)/2' ||
     printf '%s' "$EFFECTIVE_PAYER_GUARD_SQL" | grep -Fq '(NEW.remaining_commission_minor+1)/2'; then
    echo "D1 smoke check failed: legacy ceil payer projection remains in $TRIGGER" >&2
    exit 1
  fi
done
# Migration 0351 preserves the historical v5 ceil/floor projection only when
# the immutable original snapshot proves that legacy shape. Current floor/floor
# orders continue to use non-allocating deltas.
for TRIGGER in \
  trg_order_quantity_adjustment_commission_math_required_guard_01 \
  trg_order_quantity_adjustment_commission_math_required_guard_02; do
  LEGACY_COMPAT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  contains_sql_fragment "$LEGACY_COMPAT_GUARD_SQL" "o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL" || {
    echo "D1 smoke check failed: historical v5 projection compatibility is missing from $TRIGGER" >&2
    exit 1
  }
  if [[ "$TRIGGER" == "trg_order_quantity_adjustment_commission_math_required_guard_01" ]]; then
    contains_sql_fragment "$LEGACY_COMPAT_GUARD_SQL" "ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END" || {
      echo "D1 smoke check failed: current floor/floor incremental projection is missing" >&2
      exit 1
    }
  else
    contains_sql_fragment "$LEGACY_COMPAT_GUARD_SQL" "ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END" || {
      echo "D1 smoke check failed: current floor/floor remaining projection is missing" >&2
      exit 1
    }
    contains_sql_fragment "$LEGACY_COMPAT_GUARD_SQL" "ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END" || {
      echo "D1 smoke check failed: current floor/floor cumulative cancellation projection is missing" >&2
      exit 1
    }
  fi
done
# Migration 0352: the pending vault permits only the 0-or-1 non-allocating
# minor projection remainder; all dependent order, destination, TAHAWY and
# canonical-ledger guards must survive the FK-safe table rebuild.
PENDING_VAULT_TABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_pending_vault';")"
contains_sql_fragment "$PENDING_VAULT_TABLE_SQL" "commission_total_minor-buyer_commission_minor-seller_commission_minor BETWEEN 0 AND 1" || {
  echo "D1 smoke check failed: pending vault still rejects the non-allocating payer remainder" >&2
  exit 1
}
for TRIGGER in \
  trg_commission_pending_vault_insert_guard \
  trg_commission_pending_vault_payload_identity_guard \
  trg_commission_pending_vault_payload_pricing_guard \
  trg_commission_pending_vault_payload_payer_guard \
  trg_commission_pending_vault_payload_amounts_guard \
  trg_commission_pending_vault_no_posted_allocation_guard \
  trg_commission_pending_vault_no_replace \
  trg_commission_pending_vault_no_update \
  trg_commission_pending_vault_no_delete \
  trg_commission_pending_vault_destination_snapshot_guard \
  trg_commission_pending_vault_destination_plan_totals_guard \
  trg_commission_pending_vault_destination_component_totals_guard \
  trg_commission_pending_vault_destination_line_shape_guard \
  trg_commission_pending_vault_destination_line_reason_guard \
  trg_commission_pending_vault_destination_recipient_scope_guard \
  trg_commission_pending_vault_destination_association_evidence_guard \
  trg_commission_pending_vault_destination_vertical_merchant_evidence_guard \
  trg_commission_pending_vault_destination_vertical_customer_evidence_guard \
  trg_commission_pending_vault_destination_horizontal_evidence_guard \
  trg_commission_pending_vault_destination_component_routing_guard \
  trg_commission_pending_vault_destination_snapshot_no_update \
  trg_commission_pending_vault_requires_tahawy_snapshot \
  trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot \
  trg_commission_pending_vault_quantity_adjustment_snapshot_guard \
  trg_commission_pending_vault_exact_tahawy_arithmetic \
  trg_commission_pending_vault_destination_pool_weights_guard \
  trg_pending_vault_currency_precision_insert_guard \
  trg_commission_ledger_capture_tahawy_hold \
  trg_commission_ledger_capture_exact_tahawy_payers \
  trg_commission_ledger_capture_vault; do
  VAULT_TRIGGER_STATE="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER') THEN 'PRESENT' ELSE 'ABSENT' END AS result;")"
  printf '%s' "$VAULT_TRIGGER_STATE" | grep -Fq 'PRESENT' || {
    echo "D1 smoke check failed: pending-vault rebuild lost required guard $TRIGGER" >&2
    exit 1
  }
done

# The rebuild also detaches and restores all external triggers that read the
# pending vault; otherwise D1 can recompile the full order/journal trigger graph
# while the canonical table is temporarily absent.
for TRIGGER in \
  trg_commission_allocations_block_pending_vault \
  trg_stockout_route_vault_fulfilled_evidence_insert_guard \
  trg_commission_pending_destination_line_insert_guard \
  trg_commission_pending_destination_plan_commit_guard \
  trg_order_events_require_destination_commit \
  trg_pending_destination_currency_precision_insert_guard \
  trg_pending_destination_commit_currency_snapshot_guard \
  trg_pending_referral_v4_plan_insert_guard \
  trg_pending_referral_v4_line_insert_guard \
  trg_pending_referral_v4_commit_guard \
  trg_stockout_route_chain_session_update_guard \
  trg_commission_pending_tahawy_line_insert_guard \
  trg_commission_ledger_capture_tahawy_line \
  trg_commission_pending_tahawy_commit_guard \
  trg_order_events_require_tahawy_commission_commit \
  trg_pending_referral_v4_tahawy_plan_insert_guard \
  trg_pending_referral_v4_tahawy_commit_guard \
  trg_commission_ledger_capture_destination \
  trg_commission_ledger_insert_requires_pending_source \
  trg_fulfilled_order_requires_commission_allocation \
  trg_fulfilled_order_requires_matching_buyer_paid_snapshot; do
  EXTERNAL_VAULT_TRIGGER_STATE="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER') THEN 'PRESENT' ELSE 'ABSENT' END AS result;")"
  printf '%s' "$EXTERNAL_VAULT_TRIGGER_STATE" | grep -Fq 'PRESENT' || {
    echo "D1 smoke check failed: pending-vault rebuild lost external dependent trigger $TRIGGER" >&2
    exit 1
  }
done
# The latest exact payer journal trigger must retain source-currency provenance.
EXACT_PAYER_CAPTURE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_ledger_capture_exact_tahawy_payers';")"
contains_sql_fragment "$EXACT_PAYER_CAPTURE_SQL" "source_currency_minor_unit_precision" || {
  echo "D1 smoke check failed: exact TAHAWY journal capture lost currency precision provenance" >&2
  exit 1
}
PENDING_SOURCE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_ledger_insert_requires_pending_source';")"
contains_sql_fragment "$PENDING_SOURCE_GUARD_SQL" "commission_ledger_pending_vault_hold_projection" || {
  echo "D1 smoke check failed: canonical journal pending-source guard lost its bounded source projection" >&2
  exit 1
}
PENDING_SOURCE_PROJECTION_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT group_concat(sql,' ') FROM sqlite_master WHERE type='view' AND name LIKE 'commission_ledger_pending_%_projection';")"
for PROJECTION_FRAGMENT in \
  "commission-hold-tahawy:" \
  "commission-buyer-payer-tahawy:" \
  "commission-seller-payer-tahawy:" \
  "commission-tahawy-entry:" \
  "commission-entry:" \
  "effective_payer_snapshot_sha256" \
  "source_amount_minor"; do
  contains_sql_fragment "$PENDING_SOURCE_PROJECTION_SQL" "$PROJECTION_FRAGMENT" || {
    echo "D1 smoke check failed: canonical pending-source projection lost $PROJECTION_FRAGMENT" >&2
    exit 1
  }
done
INSERT_PAYER_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_idempotent_insert_requires_shared_snapshot';")"
ACTIVATION_PAYER_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_validate_commission_snapshot_activation_guard_03';")"
for GUARD_SQL in "$INSERT_PAYER_GUARD_SQL" "$ACTIVATION_PAYER_GUARD_SQL"; do
  contains_sql_fragment "$GUARD_SQL" "NEW.buyer_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)" || {
    echo "D1 smoke check failed: new shared-payer buyer minor projection is not floor/floor" >&2
    exit 1
  }
  contains_sql_fragment "$GUARD_SQL" "NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)" || {
    echo "D1 smoke check failed: new shared-payer seller minor projection is not floor/floor" >&2
    exit 1
  }
  if printf '%s' "$GUARD_SQL" | grep -Fq 'buyer_commission_minor+NEW.seller_commission_minor IS NOT NEW.commission_total_minor'; then
    echo "D1 smoke check failed: minor projection guard still allocates the whole-minor remainder" >&2
    exit 1
  fi
done

OLD_ACTIVATION_GUARD="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_orders_validate_commission_snapshot_activation') THEN 'PRESENT' ELSE 'ABSENT' END AS result;")"
if printf '%s' "$OLD_ACTIVATION_GUARD" | grep -Fq 'PRESENT'; then
  echo "D1 smoke check failed: monolithic commission snapshot activation trigger remains installed" >&2
  exit 1
fi

OLD_PARTIAL_CANCELLATION_GUARD="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_order_quantity_adjustment_insert_guard') THEN 'PRESENT' ELSE 'ABSENT' END AS result;")"
if printf '%s' "$OLD_PARTIAL_CANCELLATION_GUARD" | grep -Fq 'PRESENT'; then
  echo "D1 smoke check failed: monolithic partial-cancellation trigger remains installed" >&2
  exit 1
fi
PARTIAL_PARENT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_order_quantity_adjustment_parent_identity_guard';")"
for REQUIRED_SQL in "o.product_id=NEW.product_id" "o.status IN ('pending','accepted')" "o.commission_snapshot_required IN (0,1)" "commission_pending_vault" "commission_allocations"; do
  contains_sql_fragment "$PARTIAL_PARENT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: partial-cancellation parent guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
PARTIAL_STATE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_order_quantity_adjustment_snapshotless_state_guard_01';")"
for REQUIRED_SQL in "o.commission_basis_minor IS NULL" "o.commission_basis_minor IS 0" "registration-tree-v1-child-double-parent" "referral-distribution-v1-customer-tree-channel-fallback"; do
  contains_sql_fragment "$PARTIAL_STATE_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: snapshotless state guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0353 replaces the legacy exact-sum table CHECKs with bounded non-allocating
# projection remainders; exact gross, commission, and TAHAWY invariants remain guarded.
PARTIAL_ADJUSTMENT_COLUMN_COUNT="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT COUNT(*) FROM pragma_table_info('order_quantity_adjustments');")"
printf '%s\n' "$PARTIAL_ADJUSTMENT_COLUMN_COUNT"
printf '%s' "$PARTIAL_ADJUSTMENT_COLUMN_COUNT" | grep -Fq '52' || {
  echo "D1 smoke check failed: rebuilt order_quantity_adjustments does not contain all 52 columns" >&2
  exit 1
}
PARTIAL_ADJUSTMENT_PAYER_COLUMN_COUNT="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT COUNT(*) FROM pragma_table_info('order_quantity_adjustments') WHERE name IN ('payer_rule_version','original_payer_commission_total_tahawy','original_payer_buyer_commission_tahawy','original_payer_seller_commission_tahawy','previous_remaining_payer_commission_total_tahawy','previous_remaining_payer_buyer_commission_tahawy','previous_remaining_payer_seller_commission_tahawy','remaining_payer_commission_total_tahawy','remaining_payer_buyer_commission_tahawy','remaining_payer_seller_commission_tahawy','adjustment_cancelled_payer_commission_total_tahawy','adjustment_cancelled_payer_buyer_commission_tahawy','adjustment_cancelled_payer_seller_commission_tahawy','cancelled_payer_commission_total_tahawy','cancelled_payer_buyer_commission_tahawy','cancelled_payer_seller_commission_tahawy');")"
printf '%s\n' "$PARTIAL_ADJUSTMENT_PAYER_COLUMN_COUNT"
printf '%s' "$PARTIAL_ADJUSTMENT_PAYER_COLUMN_COUNT" | grep -Fq '16' || {
  echo "D1 smoke check failed: rebuilt order_quantity_adjustments is missing one or more TAHAWY evidence columns" >&2
  exit 1
}
PARTIAL_ADJUSTMENT_TABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='order_quantity_adjustments';")"
for REQUIRED_SQL in \
  "original_commission_minor-original_buyer_commission_minor-original_seller_commission_minor BETWEEN 0 AND 1" \
  "remaining_commission_minor-remaining_buyer_commission_minor-remaining_seller_commission_minor BETWEEN 0 AND 1" \
  "cancelled_commission_minor-cancelled_buyer_commission_minor-cancelled_seller_commission_minor BETWEEN 0 AND 1" \
  "adjustment_cancelled_commission_minor-adjustment_cancelled_buyer_commission_minor-adjustment_cancelled_seller_commission_minor BETWEEN 0 AND 1" \
  "original_buyer_commission_minor-remaining_buyer_commission_minor-cancelled_buyer_commission_minor BETWEEN 0 AND 1" \
  "original_seller_commission_minor-remaining_seller_commission_minor-cancelled_seller_commission_minor BETWEEN 0 AND 1" \
  "remaining_gross_minor+cancelled_gross_minor=original_gross_minor" \
  "remaining_commission_minor+cancelled_commission_minor=original_commission_minor"; do
  contains_sql_fragment "$PARTIAL_ADJUSTMENT_TABLE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: 0353 partial-adjustment projection constraint is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
if contains_sql_fragment "$PARTIAL_ADJUSTMENT_TABLE_SQL" "original_buyer_commission_minor+original_seller_commission_minor=original_commission_minor"; then
  echo "D1 smoke check failed: legacy exact-sum partial-adjustment CHECK remains active" >&2
  exit 1
fi
for TRIGGER in \
  trg_order_quantity_adjustment_no_update \
  trg_order_quantity_adjustment_no_delete \
  trg_order_quantity_adjustment_exact_tahawy_payer_guard \
  trg_order_quantity_adjustment_exact_tahawy_required_fields \
  trg_order_quantity_adjustment_exact_tahawy_canonical_group_1 \
  trg_order_quantity_adjustment_exact_tahawy_canonical_group_2 \
  trg_order_quantity_adjustment_exact_tahawy_canonical_group_3 \
  trg_order_quantity_adjustment_exact_tahawy_sequence_guard \
  trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard \
  trg_order_quantity_adjustment_exact_tahawy_conservation \
  trg_order_quantity_adjustment_parent_identity_guard \
  trg_order_quantity_adjustment_sequence_quantity_guard \
  trg_order_quantity_adjustment_commission_snapshot_required_guard_01 \
  trg_order_quantity_adjustment_snapshotless_state_guard_01 \
  trg_order_quantity_adjustment_snapshotless_state_guard_02 \
  trg_order_quantity_adjustment_snapshotless_state_guard_03 \
  trg_order_quantity_adjustment_snapshotless_state_guard_04 \
  trg_order_quantity_adjustment_snapshotless_state_guard_05 \
  trg_order_quantity_adjustment_snapshotless_state_guard_06 \
  trg_order_quantity_adjustment_snapshotless_state_guard_07 \
  trg_order_quantity_adjustment_commission_math_required_guard_01 \
  trg_order_quantity_adjustment_commission_math_required_guard_02 \
  trg_order_quantity_adjustment_commission_math_zero_guard_01 \
  trg_order_quantity_adjustment_commission_math_zero_guard_02 \
  trg_order_quantity_adjustment_exact_tahawy_gross_arithmetic; do
  PARTIAL_ADJUSTMENT_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$PARTIAL_ADJUSTMENT_TRIGGER_CHECK"
  printf '%s' "$PARTIAL_ADJUSTMENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: 0353 partial-adjustment guard $TRIGGER is missing" >&2
    exit 1
  }
done

for INDEX in idx_order_quantity_adjustments_order_created idx_order_quantity_adjustments_actor_created idx_order_events_quantity_adjustment; do
  PARTIAL_ADJUSTMENT_INDEX_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='index' AND name='$INDEX';")"
  printf '%s\n' "$PARTIAL_ADJUSTMENT_INDEX_CHECK"
  printf '%s' "$PARTIAL_ADJUSTMENT_INDEX_CHECK" | grep -Fq "$INDEX" || {
    echo "D1 smoke check failed: 0353 adjustment or event index $INDEX is missing" >&2
    exit 1
  }
done
ORDER_ADJUSTMENT_INDEX_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_order_quantity_adjustments_order_created';")"
contains_sql_fragment "$ORDER_ADJUSTMENT_INDEX_SQL" "ON order_quantity_adjustments(order_id,created_at,id)" || {
  echo "D1 smoke check failed: order/created adjustment index lost its id tie-breaker" >&2
  exit 1
}
ACTOR_ADJUSTMENT_INDEX_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_order_quantity_adjustments_actor_created';")"
contains_sql_fragment "$ACTOR_ADJUSTMENT_INDEX_SQL" "ON order_quantity_adjustments(actor_user_id,created_at)" || {
  echo "D1 smoke check failed: actor/created adjustment index key changed" >&2
  exit 1
}
EVENT_ADJUSTMENT_INDEX_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_order_events_quantity_adjustment';")"
contains_sql_fragment "$EVENT_ADJUSTMENT_INDEX_SQL" "ON order_events(quantity_adjustment_id) WHERE quantity_adjustment_id IS NOT NULL" || {
  echo "D1 smoke check failed: order-event adjustment index predicate changed" >&2
  exit 1
}
PARTIAL_ADJUSTMENT_EVENT_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_order_event_quantity_adjustment_guard';")"
printf '%s\n' "$PARTIAL_ADJUSTMENT_EVENT_TRIGGER_CHECK"
printf '%s' "$PARTIAL_ADJUSTMENT_EVENT_TRIGGER_CHECK" | grep -Fq 'trg_order_event_quantity_adjustment_guard' || {
  echo "D1 smoke check failed: external order-event adjustment guard was not preserved by 0353" >&2
  exit 1
}
PARTIAL_ADJUSTMENT_EVENT_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_order_event_quantity_adjustment_guard';")"
contains_sql_fragment "$PARTIAL_ADJUSTMENT_EVENT_TRIGGER_SQL" "FROM order_quantity_adjustments a" || {
  echo "D1 smoke check failed: external order-event guard no longer references the canonical adjustment table" >&2
  exit 1
}
if contains_sql_fragment "$PARTIAL_ADJUSTMENT_EVENT_TRIGGER_SQL" "order_quantity_adjustments_rebuild"; then
  echo "D1 smoke check failed: external order-event guard retained the temporary rebuild table name" >&2
  exit 1
fi

# Mission-cancellation finalization uses D1-depth-bounded exact-identity guards.
# The old monolithic insert guard must be absent only after all replacements exist.
for TRIGGER in \
  trg_agent_cancellation_finalization_created_at_guard \
  trg_agent_cancellation_finalization_case_guard \
  trg_agent_cancellation_finalization_snapshot_guard \
  trg_agent_cancellation_finalization_source_revision_guard \
  trg_agent_cancellation_finalization_authority_guard \
  trg_agent_cancellation_finalization_task_presence_guard \
  trg_agent_cancellation_finalization_task_tenant_guard \
  trg_agent_cancellation_finalization_task_status_guard \
  trg_agent_cancellation_finalization_active_lease_guard \
  trg_agent_cancellation_finalization_uncertain_attempt_guard \
  trg_agent_cancellation_finalization_uncertain_effect_guard \
  trg_agent_cancellation_finalization_committed_effect_evidence_guard \
  trg_agent_cancellation_finalization_attempt_state_guard \
  trg_agent_cancellation_finalization_verification_integrity_guard; do
  FINALIZATION_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$FINALIZATION_GUARD_CHECK"
  printf '%s' "$FINALIZATION_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: bounded mission-finalization guard $TRIGGER is missing" >&2
    exit 1
  }
done

FINALIZATION_HOLD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_cancellation_finalization_insert_guard';")"
if printf '%s' "$FINALIZATION_HOLD_CHECK" | grep -Fq 'trg_agent_cancellation_finalization_insert_guard'; then
  echo "D1 smoke check failed: temporary mission-finalization hold/monolithic guard is still installed" >&2
  exit 1
fi

FINALIZATION_AUTHORITY_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_cancellation_finalization_authority_guard';")"
for REQUIRED_SQL in "d.decision='approved'" "d.request_sha256=f.request_sha256" "r.plan_sha256=f.plan_sha256" "m.plan_sha256=f.plan_sha256" "m.status=NEW.mission_from_status"; do
  contains_sql_fragment "$FINALIZATION_AUTHORITY_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: bounded finalization authority proof is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

FINALIZATION_SNAPSHOT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_cancellation_finalization_snapshot_guard';")"
for REQUIRED_SQL in "s.snapshot_sha256=NEW.snapshot_sha256" "s.classification='quiescent'" "mission-cancellation-quiescence.v1" "$.mission.mission_id" "$.decision.decision_id" "$.fence.fence_id"; do
  contains_sql_fragment "$FINALIZATION_SNAPSHOT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: exact quiescence snapshot proof is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Smoke-check the migrated schema itself, not only Wrangler's migration ledger.
# Keep all execution local and bound to the test-only config above.
ORDER_COLUMNS="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('orders') WHERE name IN ('commission_basis_minor','customer_user_id','commission_snapshot_required','commission_policy_version','commission_transaction_kind','commission_rate_rule_version','commission_rate_basis_points','commission_payer_rule_version','commission_payer','commission_split_rule_version','commission_total_minor','buyer_commission_minor','seller_commission_minor','buyer_payable_total_minor','seller_net_minor','referral_tree_rule_version');")"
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
  SNAPSHOT_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$SNAPSHOT_TRIGGER_CHECK"
  printf '%s' "$SNAPSHOT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: buyer-paid order snapshot guard $TRIGGER is missing" >&2
    exit 1
  }
done


# Migration 0325 replaces the D1-depth-sensitive monolithic effect-intent
# insert guard with equivalent bounded task/dispatch/lease/workload/grant/policy
# guards. Assert every independent validation trigger survives local D1 apply.
for TRIGGER in \
  trg_agent_effect_intent_insert_guard \
  trg_agent_effect_intent_insert_dispatch_guard \
  trg_agent_effect_intent_insert_lease_guard \
  trg_agent_effect_intent_insert_workload_guard \
  trg_agent_effect_intent_insert_grant_guard \
  trg_agent_effect_intent_insert_policy_guard; do
  EFFECT_INTENT_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EFFECT_INTENT_GUARD_CHECK"
  printf '%s' "$EFFECT_INTENT_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split agent effect-intent guard $TRIGGER is missing" >&2
    exit 1
  }
done

# 0328 must retire the digest-wide 0195 transition. Only the exact effect_id
# owner/human transitions may remain after approval binding is installed.
LEGACY_APPROVAL_TRANSITION_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT CASE WHEN EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='trg_agent_approval_decision_transitions_effect') THEN 'LEGACY_DIGEST_TRANSITION_PRESENT' ELSE 'EXACT_EFFECT_TRANSITIONS_ONLY' END AS result;")"
printf '%s\n' "$LEGACY_APPROVAL_TRANSITION_CHECK"
printf '%s' "$LEGACY_APPROVAL_TRANSITION_CHECK" | grep -Fq 'LEGACY_DIGEST_TRANSITION_PRESENT' && {
  echo "D1 smoke check failed: legacy digest-wide approval transition remains installed" >&2
  exit 1
}
for SPEC in \
  'trg_agent_approval_owner_decision_transitions_effect|owner' \
  'trg_agent_approval_human_decision_transitions_effect|human'; do
  TRIGGER="${SPEC%%|*}"
  AUTHORITY="${SPEC#*|}"
  APPROVAL_TRANSITION_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  for REQUIRED_SQL in "NEW.authority_class='$AUTHORITY'" 'WHERE effect_id=NEW.effect_id' "AND status='approval_pending'"; do
    contains_sql_fragment "$APPROVAL_TRANSITION_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: exact-effect approval transition $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

# The approval bridge must be fully released only after exact-effect authority
# guards exist. No digest-wide owner guard or temporary hold may survive 0328.
APPROVAL_BRIDGE_REMAINDERS="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_agent_approval_requires_live_owner_authority','trg_agent_approval_migration_0326_hold','trg_agent_approval_migration_0327_hold') ORDER BY name;")"
printf '%s\n' "$APPROVAL_BRIDGE_REMAINDERS"
for REMAINDER in trg_agent_approval_requires_live_owner_authority trg_agent_approval_migration_0326_hold trg_agent_approval_migration_0327_hold; do
  printf '%s' "$APPROVAL_BRIDGE_REMAINDERS" | grep -Fq "$REMAINDER" && {
    echo "D1 smoke check failed: temporary or digest-wide approval guard $REMAINDER remains installed" >&2
    exit 1
  }
done

# Verify every bounded owner/human proof fragment survived actual D1 migration
# replay; transition-only checks cannot detect a missing insert authority guard.
for TRIGGER in \
  trg_agent_approval_owner_shape_identity_guard \
  trg_agent_approval_owner_created_at_guard \
  trg_agent_approval_owner_expiry_guard \
  trg_agent_approval_owner_effect_identity_guard \
  trg_agent_approval_owner_effect_window_guard \
  trg_agent_approval_owner_task_mission_guard \
  trg_agent_approval_owner_lease_dispatch_guard \
  trg_agent_approval_owner_workload_guard \
  trg_agent_approval_owner_grant_guard \
  trg_agent_approval_owner_policy_guard \
  trg_agent_approval_requires_live_human_reviewer_authority \
  trg_agent_approval_human_reviewer_grant_guard \
  trg_agent_approval_human_task_mission_guard \
  trg_agent_approval_human_lease_dispatch_guard \
  trg_agent_approval_human_workload_guard \
  trg_agent_approval_human_grant_guard \
  trg_agent_approval_human_policy_guard \
  trg_agent_effect_intent_exact_approval_binding \
  trg_agent_effect_intent_exact_approval_commit_binding \
  trg_agent_human_effect_requires_live_reviewer_grant; do
  APPROVAL_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$APPROVAL_GUARD_CHECK"
  printf '%s' "$APPROVAL_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: exact-effect approval authority guard $TRIGGER is missing" >&2
    exit 1
  }
done

# 0334 replaces the D1-depth-sensitive no-approval authorization proof only
# after every independently bounded authority guard has been installed; 0400
# adds the persisted grant/policy snapshots and their exact-effect insert guard.
for TRIGGER in \
  trg_agent_no_approval_authorization_created_at_guard \
  trg_agent_no_approval_authorization_effect_guard \
  trg_agent_no_approval_authorization_task_guard \
  trg_agent_no_approval_authorization_dispatch_guard \
  trg_agent_no_approval_authorization_lease_guard \
  trg_agent_no_approval_authorization_workload_guard \
  trg_agent_no_approval_authorization_grant_guard \
  trg_agent_no_approval_authorization_policy_guard \
  trg_agent_no_approval_authorization_approval_exclusion_guard; do
  NO_APPROVAL_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$NO_APPROVAL_GUARD_CHECK"
  printf '%s' "$NO_APPROVAL_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: split no-approval authorization guard $TRIGGER is missing" >&2
    exit 1
  }
done

NO_APPROVAL_AUTHORITY_COLUMNS_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "PRAGMA table_info(agent_effect_no_approval_authorizations);")"
printf '%s\n' "$NO_APPROVAL_AUTHORITY_COLUMNS_CHECK"
for REQUIRED_COLUMN in grant_id policy_decision_id; do
  printf '%s' "$NO_APPROVAL_AUTHORITY_COLUMNS_CHECK" | grep -Fq "$REQUIRED_COLUMN" || {
    echo "D1 smoke check failed: no-approval authorization authority snapshot column $REQUIRED_COLUMN is missing" >&2
    exit 1
  }
done

NO_APPROVAL_AUTHORITY_INSERT_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_no_approval_authorization_authority_snapshot_insert_guard';")"
printf '%s\n' "$NO_APPROVAL_AUTHORITY_INSERT_GUARD_CHECK"
printf '%s' "$NO_APPROVAL_AUTHORITY_INSERT_GUARD_CHECK" | grep -Fq 'trg_agent_effect_no_approval_authorization_authority_snapshot_insert_guard' || {
  echo "D1 smoke check failed: no-approval authority snapshot insert guard is missing" >&2
  exit 1
}

NO_APPROVAL_LEGACY_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_no_approval_authorization_insert_guard';")"
if printf '%s' "$NO_APPROVAL_LEGACY_GUARD_CHECK" | grep -Fq 'trg_agent_effect_no_approval_authorization_insert_guard'; then
  echo "D1 smoke check failed: D1-depth-sensitive no-approval authorization trigger remains installed" >&2
  exit 1
fi

NO_APPROVAL_EXCLUSION_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_no_approval_authorization_approval_exclusion_guard';")"
for REQUIRED_SQL in "approval.effect_id=e.effect_id" "approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256"; do
  contains_sql_fragment "$NO_APPROVAL_EXCLUSION_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: no-approval exact-effect exclusion is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0335/0336 must leave every independently bounded execution-attempt
# context guard installed after retiring the temporary fail-closed bridge.
for TRIGGER in \
  trg_agent_effect_attempt_status_time_guard \
  trg_agent_effect_attempt_effect_identity_guard \
  trg_agent_effect_attempt_task_context_guard \
  trg_agent_effect_attempt_lease_context_guard \
  trg_agent_effect_attempt_dispatch_context_guard \
  trg_agent_effect_attempt_workload_context_guard \
  trg_agent_effect_attempt_capability_context_guard \
  trg_agent_effect_attempt_policy_context_guard; do
  ATTEMPT_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ATTEMPT_GUARD_CHECK"
  printf '%s' "$ATTEMPT_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: bounded execution-attempt guard $TRIGGER is missing" >&2
    exit 1
  }
done

ATTEMPT_BRIDGE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_context_guard';")"
if printf '%s' "$ATTEMPT_BRIDGE_CHECK" | grep -Fq 'trg_agent_effect_attempt_context_guard'; then
  echo "D1 smoke check failed: temporary execution-attempt fail-closed bridge remains installed" >&2
  exit 1
fi

REFERRAL_VERSION_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_referral_channel_rule_version_immutable';")"
printf '%s\n' "$REFERRAL_VERSION_GUARD_CHECK"
printf '%s' "$REFERRAL_VERSION_GUARD_CHECK" | grep -Fq "trg_commission_referral_channel_rule_version_immutable" || {
  echo "D1 smoke check failed: referral channel rule version is not immutable" >&2
  exit 1
}

CURRENT_REFERRAL_INSERT_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_require_current_referral_channel_rule';")"
printf '%s\n' "$CURRENT_REFERRAL_INSERT_GUARD_CHECK"
printf '%s' "$CURRENT_REFERRAL_INSERT_GUARD_CHECK" | grep -Fq "trg_commission_allocations_require_current_referral_channel_rule" || {
  echo "D1 smoke check failed: new allocations are not restricted to the current referral channel rule" >&2
  exit 1
}

GUARD_NAME="trg_commission_allocation_matches_accepted_order"
GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocation_matches_accepted_order';")"
printf '%s\n' "$GUARD_CHECK"
printf '%s' "$GUARD_CHECK" | grep -Fq "$GUARD_NAME" || {
  echo "D1 smoke check failed: commission allocation guard is missing after migrations" >&2
  exit 1
}

# Verify effective trigger bodies, not only trigger-name presence. This catches
# CREATE TRIGGER IF NOT EXISTS collisions that leave an earlier body installed.
RESERVE_TERMINAL_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_reserves_terminal_status_immutable';")"
printf '%s\n' "$RESERVE_TERMINAL_TRIGGER_SQL"
printf '%s' "$RESERVE_TERMINAL_TRIGGER_SQL" | grep -Fq "OLD.status IN ('released', 'reversed')" || {
  echo "D1 smoke check failed: reserve terminal guard does not protect both released and reversed states" >&2
  exit 1
}

ALLOCATION_IDENTITY_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_identity_and_financial_facts_immutable_v2';")"
printf '%s\n' "$ALLOCATION_IDENTITY_TRIGGER_SQL"
for REQUIRED_SQL in 'NEW.id IS NOT OLD.id' 'NEW.created_at IS NOT OLD.created_at' 'NEW.project_share_minor IS NOT OLD.project_share_minor'; do
  contains_sql_fragment "$ALLOCATION_IDENTITY_TRIGGER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: commission allocation V2 identity guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

STOCKOUT_NOTIFICATION_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_notification_identity_immutable';")"
printf '%s\n' "$STOCKOUT_NOTIFICATION_TRIGGER_SQL"
for REQUIRED_SQL in "OLD.kind='stockout_referral'" "OLD.route_id IS NOT NULL" 'NEW.message IS NOT OLD.message'; do
  contains_sql_fragment "$STOCKOUT_NOTIFICATION_TRIGGER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: scoped stockout notification identity guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

STOCKOUT_AUDIT_FIELDS_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_notification_audit_fields_immutable';")"
printf '%s\n' "$STOCKOUT_AUDIT_FIELDS_TRIGGER_SQL"
for REQUIRED_SQL in "OLD.kind='stockout_referral'" "NEW.kind='stockout_referral'" "OLD.route_id IS NOT NULL" "NEW.route_id IS NOT NULL" 'NEW.message IS NOT OLD.message'; do
  contains_sql_fragment "$STOCKOUT_AUDIT_FIELDS_TRIGGER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: stockout audit reclassification guard is missing $REQUIRED_SQL" >&2
    exit 1
  }

done

# Verify the final effective SQL bodies for Association eligibility. Name-only
# checks below cannot detect stale trigger bodies left by CREATE IF NOT EXISTS.
ASSOCIATION_CASH_ELIGIBILITY_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_eligibility_insert';")"
printf '%s\n' "$ASSOCIATION_CASH_ELIGIBILITY_SQL"
for REQUIRED_SQL in "m.status = 'active'" 'p.canonical_product_id = o.canonical_product_id' "c.verification_status = 'verified'" "o.status = 'fulfilled'" "completed.status = 'fulfilled'" ' < 3'; do
  contains_sql_fragment "$ASSOCIATION_CASH_ELIGIBILITY_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: cash Association eligibility guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ASSOCIATION_TAHAWY_ELIGIBILITY_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_eligibility_guard';")"
printf '%s\n' "$ASSOCIATION_TAHAWY_ELIGIBILITY_SQL"
for REQUIRED_SQL in "m.status = 'active'" 'p.canonical_product_id = o.canonical_product_id' "c.verification_status = 'verified'" "o.status = 'fulfilled'" 'a.currency = NEW.currency' "completed.status = 'fulfilled'" ' < 3'; do
  contains_sql_fragment "$ASSOCIATION_TAHAWY_ELIGIBILITY_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY Association eligibility guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0121 cross-ledger conservation: assert the replacement bodies include every
# competing ledger so a stale pre-rebuild cap cannot silently survive.
BUDGET_REFERRAL_CAP_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_referral_cap';")"
printf '%s\n' "$BUDGET_REFERRAL_CAP_SQL"
for REQUIRED_SQL in 'referral_tree_rewards' 'transaction_referral_rewards' 'budget_surplus_cash_net_by_allocation_bucket' "bucket_key='referral'" 'referral_share_minor'; do
  contains_sql_fragment "$BUDGET_REFERRAL_CAP_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Budget Surplus referral cap is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

BUDGET_ASSOCIATION_CAP_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_association_cap';")"
printf '%s\n' "$BUDGET_ASSOCIATION_CAP_SQL"
for REQUIRED_SQL in 'association_pool_rewards' 'budget_surplus_cash_net_by_allocation_bucket' "bucket_key='association'" 'association_pool_minor'; do
  contains_sql_fragment "$BUDGET_ASSOCIATION_CAP_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Budget Surplus Association cap is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ASSOCIATION_UPDATE_CAP_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_pool_cap_update';")"
printf '%s\n' "$ASSOCIATION_UPDATE_CAP_SQL"
for REQUIRED_SQL in 'r.id <> OLD.id' 'commission_reserves' 'budget_surplus_cash_net_by_allocation_bucket' 'association_pool_minor'; do
  contains_sql_fragment "$ASSOCIATION_UPDATE_CAP_SQL" "$REQUIRED_SQL" || {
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
  REFERRAL_AGGREGATE_CAP_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$REFERRAL_AGGREGATE_CAP_SQL"
  for REQUIRED_SQL in 'referral_tree_rewards' 'transaction_referral_rewards' 'commission_referral_reserve_balances' 'budget_surplus_cash_net_by_allocation_bucket' 'referral_share_minor' 'NEW.amount_minor'; do
    contains_sql_fragment "$REFERRAL_AGGREGATE_CAP_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: referral aggregate cap $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
  case "$TRIGGER" in
    trg_referral_tree_reward_aggregate_share_cap_*|trg_transaction_referral_reward_aggregate_share_cap_*)
      ;;
    trg_referral_reserve_aggregate_share_cap_*)
      printf '%s' "$REFERRAL_AGGREGATE_CAP_SQL" | grep -Fq 'commission_reserves' || {
        echo "D1 smoke check failed: referral reserve aggregate cap $TRIGGER is not bound to commission_reserves" >&2
        exit 1
      }
      ;;
  esac
done

for TRIGGER in trg_referral_tree_reward_aggregate_share_cap_update trg_transaction_referral_reward_aggregate_share_cap_update trg_referral_reserve_aggregate_share_cap_update; do
  REFERRAL_UPDATE_CAP_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$REFERRAL_UPDATE_CAP_SQL"
  printf '%s' "$REFERRAL_UPDATE_CAP_SQL" | grep -Fq 'OLD.id' || {
    echo "D1 smoke check failed: referral aggregate update cap $TRIGGER does not exclude its prior row" >&2
    exit 1
  }
done

# The reserve bucket-level cap is a separate guard from the aggregate reward cap.
# Assert both variants include the referral-surplus offset and all allocation buckets.
for TRIGGER in trg_commission_reserve_bucket_cap_insert trg_commission_reserve_bucket_cap_update; do
  RESERVE_BUCKET_CAP_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$RESERVE_BUCKET_CAP_SQL"
  for REQUIRED_SQL in 'NEW.bucket_key' 'budget_surplus_cash_net_by_allocation_bucket' 'NEW.amount_minor' 'referral_share_minor' 'association_pool_minor' 'project_share_minor'; do
    contains_sql_fragment "$RESERVE_BUCKET_CAP_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: reserve bucket cap $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

RESERVE_BUCKET_UPDATE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_reserve_bucket_cap_update';")"
printf '%s\n' "$RESERVE_BUCKET_UPDATE_SQL"
printf '%s' "$RESERVE_BUCKET_UPDATE_SQL" | grep -Fq 'id<>OLD.id' || {
  echo "D1 smoke check failed: reserve bucket update cap does not exclude its prior row" >&2
  exit 1
}

# 0133 rebuilt commission_allocations trigger family: assert the complete final catalog.
for TRIGGER in trg_commission_allocations_financial_facts_immutable trg_commission_allocations_no_delete trg_commission_allocations_no_payout_insert trg_commission_allocations_no_payout_update trg_commission_allocation_matches_accepted_order trg_commission_allocations_identity_and_financial_facts_immutable_v2 trg_commission_allocations_terminal_status_immutable trg_commission_allocations_no_terminal_insert trg_commission_allocation_split_rule trg_commission_allocations_new_rows_require_current_policy trg_commission_v2_split_requires_250bp_rate trg_commission_allocations_currency_code_insert trg_commission_allocations_minor_amount_safe_insert trg_commission_v2_referral_components_match trg_commission_v2_referral_components_immutable trg_commission_allocations_amounts_exact_safe_integers trg_commission_allocations_referral_components_immutable trg_commission_allocations_no_unreviewed_payout trg_commission_allocations_legacy_payout_status_immutable trg_commission_allocations_no_direct_payout_insert trg_commission_allocations_no_unreviewed_reconciliation_update; do
  ALLOCATION_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ALLOCATION_TRIGGER_CHECK"
  printf '%s' "$ALLOCATION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {    echo "D1 smoke check failed: rebuilt allocation trigger $TRIGGER is missing" >&2
    exit 1
  }
done

# Critical 0133 trigger bodies: immutable financial facts and disabled unreviewed payouts/reconciliation.
for SPEC in 'trg_commission_allocations_financial_facts_immutable|gross_minor|commission_rate_rule_version|association_pool_minor' 'trg_commission_allocations_no_unreviewed_payout|payable|paid' 'trg_commission_allocations_no_unreviewed_reconciliation_update|cancelled|reversed' 'trg_commission_allocation_split_rule|commission-split-v2-50-20-20-10|referral_tree_share_minor|transaction_referral_share_minor'; do
  TRIGGER="${SPEC%%|*}"
  REQUIRED="${SPEC#*|}"
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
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
  JOURNEY_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$JOURNEY_TRIGGER_CHECK"
  printf '%s' "$JOURNEY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: route journey guard $TRIGGER is missing" >&2
    exit 1
  }
done

# 0390 route/episode binding must survive the complete ordered migration replay.
for TRIGGER in trg_stockout_route_immutable trg_stockout_route_episode_insert_guard trg_stockout_episode_update_guard trg_stockout_route_chain_session_insert_guard trg_stockout_route_chain_hop_insert_guard trg_stockout_route_intent_journey_insert_guard trg_stockout_route_status_requires_both_notifications trg_stockout_terminal_hide_requires_open_zero_stock_origin; do
  EPISODE_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EPISODE_TRIGGER_CHECK"
  printf '%s' "$EPISODE_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: route/episode binding trigger $TRIGGER is missing" >&2
    exit 1
  }
done

ROUTE_IMMUTABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_immutable';")"
contains_sql_fragment "$ROUTE_IMMUTABLE_SQL" "NEW.stockout_episode_id IS NOT OLD.stockout_episode_id" || {
  echo "D1 smoke check failed: route episode identity is not NULL-safe immutable" >&2
  exit 1
}
ROUTE_EPISODE_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_episode_insert_guard';")"
for REQUIRED_SQL in "NEW.stockout_episode_id IS NULL" "episode.id=NEW.stockout_episode_id" "episode.merchant_id=NEW.original_merchant_id" "episode.canonical_product_id=NEW.canonical_product_id" "episode.status='open'"; do
  contains_sql_fragment "$ROUTE_EPISODE_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route episode insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
for SPEC in "trg_stockout_route_chain_session_insert_guard|episode.id=r.stockout_episode_id|episode.status" "trg_stockout_route_chain_hop_insert_guard|episode.id=r.stockout_episode_id|episode.status" "trg_stockout_route_intent_journey_insert_guard|episode.id=active_route.stockout_episode_id|active_episode.status" "trg_stockout_route_status_requires_both_notifications|episode.id=NEW.stockout_episode_id|episode.status" "trg_stockout_terminal_hide_requires_open_zero_stock_origin|episode.id=NEW.stockout_episode_id|episode.status" "trg_stockout_episode_update_guard|terminal.stockout_episode_id=OLD.id"; do
  TRIGGER="${SPEC%%|*}"
  REQUIRED="${SPEC#*|}"
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  while [ -n "$REQUIRED" ]; do
    TOKEN="${REQUIRED%%|*}"
    contains_sql_fragment "$BODY" "$TOKEN" || {
      echo "D1 smoke check failed: episode-bound trigger $TRIGGER is missing $TOKEN" >&2
      exit 1
    }
    if [ "$REQUIRED" = "$TOKEN" ]; then REQUIRED=""; else REQUIRED="${REQUIRED#*|}"; fi
  done
done

# 0391 explicitly persists the opening timestamp instead of relying on a table default.
EPISODE_OPEN_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_products_open_stockout_episode_after_depletion';")"
for REQUIRED_SQL in "opened_at)" "datetime('now')"; do
  contains_sql_fragment "$EPISODE_OPEN_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: stockout episode opening trigger is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0392 scopes product edit/delete locks to the exact route episode; ambiguous legacy rows stay conservative.
for TRIGGER in trg_stockout_origin_listing_lock_while_episode_open trg_stockout_origin_listing_delete_lock_while_episode_open; do
  LOCK_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$LOCK_TRIGGER_SQL"
  printf '%s' "$LOCK_TRIGGER_SQL" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: episode-scoped origin listing lock $TRIGGER is missing" >&2
    exit 1
  }
  for REQUIRED_SQL in "e.id=r.stockout_episode_id" "r.stockout_episode_id IS NULL"; do
    contains_sql_fragment "$LOCK_TRIGGER_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: origin listing lock $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

# Route attempts are lifetime-per-original-listing; episode IDs are immutable provenance only.
ROUTE_TABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='stockout_referral_routes';")"
contains_sql_fragment "$ROUTE_TABLE_SQL" "UNIQUE (original_product_id, attempt_no)" || {
  echo "D1 smoke check failed: lifetime route-attempt uniqueness is missing" >&2
  exit 1
}
contains_sql_fragment "$ROUTE_TABLE_SQL" "CHECK (attempt_no BETWEEN 1 AND 3)" || {
  echo "D1 smoke check failed: lifetime route-attempt cap 1–3 is missing" >&2
  exit 1
}
if printf '%s' "$ROUTE_TABLE_SQL" | grep -Fq "UNIQUE (original_product_id, stockout_episode_id, attempt_no)"; then
  echo "D1 smoke check failed: route attempts must not reset by stockout episode" >&2
  exit 1
fi

# 0399 provides a bounded, token-owned lease for concurrent route creation.
ROUTE_CREATION_LEASE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='stockout_referral_creation_leases';")"
for REQUIRED_SQL in "PRIMARY KEY(original_product_id)" "stockout_episode_idTEXTNOTNULL" "lease_tokenTEXTNOTNULLUNIQUE" "expires_atINTEGERNOTNULL"; do
  contains_sql_fragment "$ROUTE_CREATION_LEASE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route-creation lease schema is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
# Lease ownership is per original listing, not per restock episode.
ROUTE_LEASE_API="$(grep -F 'DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND expires_at<=unixepoch()' "$PROJECT_ROOT/src/lib/api/route.functions.ts" || true)"
printf '%s' "$ROUTE_LEASE_API" | grep -Fq 'original_product_id=? AND expires_at<=unixepoch()' || {
  echo "D1 smoke check failed: expired lease cleanup is not lifetime-listing scoped" >&2
  exit 1
}
ROUTE_CREATION_LEASE_INDEX="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_stockout_referral_creation_leases_expiry';")"
printf '%s' "$ROUTE_CREATION_LEASE_INDEX" | grep -Fq "idx_stockout_referral_creation_leases_expiry" || {
  echo "D1 smoke check failed: route-creation lease expiry index is missing" >&2
  exit 1
}

for SPEC in "trg_stockout_route_sequential_attempt|original_product_id" "trg_stockout_route_next_attempt_requires_notification|previous_route.original_product_id" "trg_stockout_route_reject_replacement|existing.original_product_id"; do
  TRIGGER="${SPEC%%|*}"
  REQUIRED="${SPEC#*|}"
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  contains_sql_fragment "$BODY" "$REQUIRED" || {
    echo "D1 smoke check failed: lifetime-per-listing attempt guard $TRIGGER is missing $REQUIRED" >&2
    exit 1
  }
  if printf '%s' "$BODY" | grep -Fq "stockout_episode_id"; then
    echo "D1 smoke check failed: route attempt guard $TRIGGER must not reset by episode" >&2
    exit 1
  fi
done

# Require the full lifetime route-attempt and recipient-reuse predicates, not just trigger names.
ROUTE_SEQUENCE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_sequential_attempt';")"
for REQUIRED_SQL in "SELECTCOUNT(*)+1FROMstockout_referral_routesWHEREoriginal_product_id=NEW.original_product_id" "receiving_merchant_id=NEW.receiving_merchant_id"; do
  contains_sql_fragment "$ROUTE_SEQUENCE_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: lifetime route sequence guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
ROUTE_NOTIFICATION_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_next_attempt_requires_notification';")"
for REQUIRED_SQL in "previous_route.attempt_no=NEW.attempt_no-1" "previous_route.route_status='restock_notified'"; do
  contains_sql_fragment "$ROUTE_NOTIFICATION_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: lifetime route notification guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
ROUTE_REPLACEMENT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_reject_replacement';")"
for REQUIRED_SQL in "existing.original_product_id=NEW.original_product_id" "existing.attempt_no=NEW.attempt_no"; do
  contains_sql_fragment "$ROUTE_REPLACEMENT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: append-only lifetime route guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0120 route/order evidence protections must survive the later journey-column extension.
for TRIGGER in trg_stockout_route_intent_verified_insert trg_stockout_route_intent_immutable trg_stockout_route_intent_no_delete trg_stockout_route_fulfilled_evidence_valid_insert trg_stockout_route_fulfilled_evidence_immutable trg_stockout_route_fulfilled_evidence_no_delete; do
  EVIDENCE_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EVIDENCE_TRIGGER_SQL"
  printf '%s' "$EVIDENCE_TRIGGER_SQL" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: foundational route evidence trigger $TRIGGER is missing" >&2
    exit 1
  }
done
for SPEC in 'trg_stockout_route_intent_verified_insert|o.status = '"'"'pending'"'"'|o.idempotency_key = NEW.idempotency_key|r.id = NEW.route_id' 'trg_stockout_route_intent_immutable|NEW.route_id IS NOT OLD.route_id|NEW.order_id IS NOT OLD.order_id|NEW.canonical_product_id IS NOT OLD.canonical_product_id' 'trg_stockout_route_intent_no_delete|stockout route order intents are append-only' 'trg_stockout_route_fulfilled_evidence_valid_insert|a.id = NEW.allocation_id|o.status = '"'"'fulfilled'"'"'|i.id = NEW.route_intent_id' 'trg_stockout_route_fulfilled_evidence_immutable|fulfilled route evidence is immutable' 'trg_stockout_route_fulfilled_evidence_no_delete|fulfilled route evidence is append-only'; do
  TRIGGER="${SPEC%%|*}"
  REQUIRED="${SPEC#*|}"
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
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
  TABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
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
JOURNEY_SESSION_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_session_insert_guard';")"
printf '%s\n' "$JOURNEY_SESSION_INSERT_SQL"
for REQUIRED_SQL in "NEW.status <> 'resolved'" 'NEW.order_id IS NOT NULL' 'NEW.terminal_hop_id IS NOT NULL' 'NEW.path_snapshot_sha256 IS NOT NULL' "r.route_status IN ('restock_notified','listing_hidden')"; do
  contains_sql_fragment "$JOURNEY_SESSION_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey session insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Event rows must describe only a persisted, permitted transition and match the session's current state/order.
JOURNEY_EVENT_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_event_insert_guard';")"
for REQUIRED_SQL in 's.status = NEW.to_status' 's.order_id IS NEW.order_id' "NEW.from_status IS NULL AND NEW.to_status = 'resolved'" "NEW.from_status = 'resolved' AND NEW.to_status = 'order_pending'" "NEW.from_status = 'order_pending' AND NEW.to_status IN ('fulfilled','cancelled')"; do
  contains_sql_fragment "$JOURNEY_EVENT_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey event transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Hop records are immutable and deletion is prohibited.
for SPEC in 'trg_stockout_route_chain_hop_no_update|journey hops are immutable' 'trg_stockout_route_chain_hop_no_delete|journey hops are append-only'; do
  TRIGGER="${SPEC%%|*}"
  EXPECTED="${SPEC#*|}"
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$BODY"
  printf '%s' "$BODY" | grep -Fq "$EXPECTED" || {
    echo "D1 smoke check failed: journey hop guard $TRIGGER does not enforce immutability" >&2
    exit 1
  }
done

JOURNEY_HOP_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_hop_insert_guard';")"
printf '%s\n' "$JOURNEY_HOP_INSERT_SQL"
for REQUIRED_SQL in 'prior.hop_index = NEW.hop_index - 1' 'prior.receiving_product_id = NEW.original_product_id' 'visited.journey_id = NEW.journey_id'; do
  contains_sql_fragment "$JOURNEY_HOP_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route journey hop guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

JOURNEY_SESSION_UPDATE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_session_update_guard';")"
printf '%s\n' "$JOURNEY_SESSION_UPDATE_SQL"
for REQUIRED_SQL in "OLD.status = 'resolved' AND NEW.status = 'order_pending'" "OLD.status = 'order_pending' AND NEW.status = 'cancelled'" "OLD.status = 'order_pending' AND NEW.status = 'fulfilled'" 'NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256'; do
  contains_sql_fragment "$JOURNEY_SESSION_UPDATE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route journey session transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# The state machine may cancel only before allocation, and may fulfill only with exact order/allocation/evidence linkage.
for REQUIRED_SQL in "OLD.status = 'order_pending' AND NEW.status = 'cancelled'" "OLD.status = 'order_pending' AND NEW.status = 'fulfilled'" 'NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id = OLD.order_id)' "e.event_type = 'cancelled'" 'JOIN commission_allocations a ON a.order_id = o.id' 'JOIN stockout_route_fulfilled_evidence e ON e.order_id = o.id' "o.status = 'fulfilled'" 'e.journey_id = OLD.id' 'e.terminal_hop_id = OLD.terminal_hop_id' 'e.path_snapshot_sha256 = OLD.path_snapshot_sha256'; do
  contains_sql_fragment "$JOURNEY_SESSION_UPDATE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey state transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# A hop cannot revisit a product or merchant already present in this journey.
for REQUIRED_SQL in 'visited.original_product_id = NEW.receiving_product_id' 'visited.receiving_product_id = NEW.receiving_product_id' 'visited.original_merchant_id = NEW.receiving_merchant_id' 'visited.receiving_merchant_id = NEW.receiving_merchant_id' 'prior.manufacturing_year = NEW.manufacturing_year'; do
  contains_sql_fragment "$JOURNEY_HOP_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey hop cycle/continuity guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
JOURNEY_EVIDENCE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_fulfilled_evidence_journey_insert_guard';")"
printf '%s\n' "$JOURNEY_EVIDENCE_SQL"
for REQUIRED_SQL in 'commission_allocations a' 'i.journey_id = s.id' 'i.path_snapshot_sha256 = NEW.path_snapshot_sha256' "o.status = 'fulfilled'"; do
  contains_sql_fragment "$JOURNEY_EVIDENCE_SQL" "$REQUIRED_SQL" || {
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
  ALLOCATION_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ALLOCATION_TRIGGER_CHECK"
  printf '%s' "$ALLOCATION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: rebuilt commission allocation guard $TRIGGER is missing" >&2
    exit 1
  }
done

ALLOCATION_IDENTITY_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_identity_and_financial_facts_immutable_v2';")"
for REQUIRED_SQL in 'NEW.id IS NOT OLD.id' 'NEW.order_id IS NOT OLD.order_id' 'NEW.gross_minor IS NOT OLD.gross_minor' 'NEW.commission_rate_rule_version IS NOT OLD.commission_rate_rule_version' 'NEW.referral_share_minor IS NOT OLD.referral_share_minor'; do
  contains_sql_fragment "$ALLOCATION_IDENTITY_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation identity/financial immutability guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_SPLIT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocation_split_rule';")"
for REQUIRED_SQL in 'commission-split-v2-50-20-20-10' 'VALUES (0, 50), (1, 20), (2, 20), (3, 10)' 'NEW.referral_tree_share_minor = expected.tree_share' 'NEW.transaction_referral_share_minor = expected.transaction_share' 'NEW.association_pool_minor = expected.association_share'; do
  contains_sql_fragment "$ALLOCATION_SPLIT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation split guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_CURRENT_POLICY_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_new_rows_require_current_policy';")"
for REQUIRED_SQL in "NEW.rule_version <> 'commission-split-v2-50-20-20-10'" '250bp'; do
  contains_sql_fragment "$ALLOCATION_CURRENT_POLICY_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: current allocation policy guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_PAYOUT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_no_unreviewed_payout';")"
for REQUIRED_SQL in "NEW.status IN ('payable', 'paid')" 'NEW.status IS NOT OLD.status'; do
  contains_sql_fragment "$ALLOCATION_PAYOUT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: unreviewed payout guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_ORDER_BINDING_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocation_matches_accepted_order';")"
for REQUIRED_SQL in "status = 'accepted'" 'commission_basis_minor = NEW.gross_minor' 'currency = NEW.currency'; do
  contains_sql_fragment "$ALLOCATION_ORDER_BINDING_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation accepted-order binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_TERMINAL_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_terminal_status_immutable';")"
for REQUIRED_SQL in "OLD.status IN ('cancelled', 'reversed')" 'NEW.status IS NOT OLD.status'; do
  contains_sql_fragment "$ALLOCATION_TERMINAL_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation terminal-state guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_CURRENCY_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_currency_code_insert';")"
for REQUIRED_SQL in 'length(NEW.currency) <> 3' "NEW.currency GLOB '*[^A-Z]*'"; do
  contains_sql_fragment "$ALLOCATION_CURRENCY_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation currency guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_SAFE_INTEGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocations_amounts_exact_safe_integers';")"
for REQUIRED_SQL in "typeof(NEW.gross_minor) <> 'integer'" 'NEW.gross_minor <= 0' 'NEW.gross_minor > 9007199254740991' 'NEW.referral_tree_share_minor > 9007199254740991' 'NEW.transaction_referral_share_minor > 9007199254740991'; do
  contains_sql_fragment "$ALLOCATION_SAFE_INTEGER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: allocation exact-safe-integer guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ALLOCATION_TAHAWY_IMMUTABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_v2_referral_components_immutable';")"
for REQUIRED_SQL in 'referral_tree_share_minor' 'transaction_referral_share_minor' 'commission_tahawy' 'association_share_tahawy' 'tahawy_rule_version'; do
  contains_sql_fragment "$ALLOCATION_TAHAWY_IMMUTABLE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: commission/TAHAWY snapshot immutability guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

JOURNEY_HOP_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_hop_insert_guard';")"
for REQUIRED_SQL in "s.status = 'resolved'" "r.route_status IN ('restock_notified','listing_hidden')" 'r.canonical_product_id = NEW.canonical_product_id' 'prior.hop_index = NEW.hop_index - 1' 'prior.receiving_product_id = NEW.original_product_id' 'prior.receiving_merchant_id = NEW.original_merchant_id' 'visited.journey_id = NEW.journey_id'; do
  contains_sql_fragment "$JOURNEY_HOP_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey hop predecessor/route guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
JOURNEY_SESSION_UPDATE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_session_update_guard';")"
for REQUIRED_SQL in 'NEW.id IS NOT OLD.id' "OLD.status = 'resolved' AND NEW.status = 'order_pending'" "OLD.status = 'order_pending' AND NEW.status = 'cancelled'" "OLD.status = 'order_pending' AND NEW.status = 'fulfilled'" 'NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256' "o.status = 'pending'" "o.status = 'cancelled'" "o.status = 'fulfilled'" 'e.path_snapshot_sha256 = OLD.path_snapshot_sha256'; do
  contains_sql_fragment "$JOURNEY_SESSION_UPDATE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey session transition/evidence guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0136 route journey event and intent guards: assert immutable append-only facts
# and exact linkage to the pending/fulfilled order path.
JOURNEY_EVENT_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_event_insert_guard';")"
for REQUIRED_SQL in 's.status = NEW.to_status' 's.order_id IS NEW.order_id' "NEW.from_status = 'resolved' AND NEW.to_status = 'order_pending'" "NEW.from_status = 'order_pending' AND NEW.to_status IN ('fulfilled','cancelled')"; do
  contains_sql_fragment "$JOURNEY_EVENT_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey event transition guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

for TRIGGER in trg_stockout_route_chain_event_no_update trg_stockout_route_chain_event_no_delete trg_stockout_route_chain_hop_no_update trg_stockout_route_chain_hop_no_delete trg_stockout_route_chain_session_no_delete; do
  APPEND_ONLY_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$APPEND_ONLY_TRIGGER_SQL"
  printf '%s' "$APPEND_ONLY_TRIGGER_SQL" | grep -Fq 'RAISE(ABORT' || {
    echo "D1 smoke check failed: append-only journey guard $TRIGGER lacks an abort action" >&2
    exit 1
  }
done

JOURNEY_INTENT_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_intent_journey_insert_guard';")"
for REQUIRED_SQL in "s.status = 'resolved'" 'h.journey_id = s.id' 'h.route_id = NEW.route_id' "o.status = 'pending'" 'o.idempotency_key = NEW.idempotency_key' 'length(NEW.path_snapshot_sha256) = 64'; do
  contains_sql_fragment "$JOURNEY_INTENT_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey intent insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Event records are append-only; assert the effective UPDATE/DELETE guards, not names alone.
for SPEC in 'trg_stockout_route_chain_event_no_update|journey events are append-only' 'trg_stockout_route_chain_event_no_delete|journey events are append-only'; do
  TRIGGER="${SPEC%%|*}"
  EXPECTED="${SPEC#*|}"
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$BODY"
  printf '%s' "$BODY" | grep -Fq "$EXPECTED" || {
    echo "D1 smoke check failed: journey event guard $TRIGGER does not enforce append-only records" >&2
    exit 1
  }
done

# Fulfilled evidence must bind the same journey, terminal hop, route, order, allocation and immutable path hash.
for REQUIRED_SQL in 's.terminal_hop_id = h.id' 's.path_snapshot_sha256 = NEW.path_snapshot_sha256' 'i.terminal_hop_id = h.id' 'h.route_id = NEW.route_id' 'a.order_id = o.id' 's.status = '"'"'order_pending'"'"''; do
  contains_sql_fragment "$JOURNEY_EVIDENCE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: fulfilled evidence guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
JOURNEY_INTENT_IMMUTABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_intent_journey_immutable';")"
for REQUIRED_SQL in 'NEW.journey_id IS NOT OLD.journey_id' 'NEW.terminal_hop_id IS NOT OLD.terminal_hop_id' 'NEW.path_snapshot_sha256 IS NOT OLD.path_snapshot_sha256'; do
  contains_sql_fragment "$JOURNEY_INTENT_IMMUTABLE_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: journey intent immutability guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Commission-policy schema smoke checks. These run only against the local test D1.
for COLUMN in commission_rate_rule_version referral_tree_share_minor transaction_referral_share_minor commission_tahawy project_share_tahawy referral_tree_share_tahawy transaction_referral_share_tahawy association_share_tahawy tahawy_rule_version referral_channel_rule_version referral_tree_rule_version; do
  COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_allocations') WHERE name='$COLUMN';")"
  printf '%s\n' "$COLUMN_CHECK"
  printf '%s' "$COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: commission_allocations.$COLUMN is missing" >&2
    exit 1
  }
done

REFERRAL_CHANNEL_DEFAULT_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT dflt_value FROM pragma_table_info('commission_allocations') WHERE name='referral_channel_rule_version';")"
printf '%s\n' "$REFERRAL_CHANNEL_DEFAULT_CHECK"
printf '%s' "$REFERRAL_CHANNEL_DEFAULT_CHECK" | grep -Fq "referral-channel-v1-fixed-10-10" || {
  echo "D1 smoke check failed: pre-existing allocations do not default to the immutable legacy 10% + 10% rule" >&2
  exit 1
}

RATE_SCHEMA_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_allocations';")"
printf '%s\n' "$RATE_SCHEMA_CHECK"
printf '%s' "$RATE_SCHEMA_CHECK" | grep -Fq 'commission-rate-v2-250bp' || {
  echo "D1 smoke check failed: commission allocation table does not enforce the versioned 250bp rate" >&2
  exit 1
}

for TABLE in referral_tree_rewards transaction_referral_rewards referral_tree_edges user_referral_codes budget_surplus_entries commission_component_accruals budget_surplus_tahawy_entries association_reward_tahawy commission_rate_restatement_previews commission_rate_restatement_preview_components merchant_product_restock_events merchant_product_stockout_episodes horizontal_referral_eligibility_decisions; do
  TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$TABLE_CHECK"
  printf '%s' "$TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: required commission table $TABLE is missing" >&2
    exit 1
  }
done


for TABLE_COLUMN in 'referral_tree_rewards|referral_tree_rule_version' 'commission_referral_settlements|referral_tree_rule_version'; do
  TABLE="${TABLE_COLUMN%%|*}"
  COLUMN="${TABLE_COLUMN##*|}"
  VERSION_COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('$TABLE') WHERE name='$COLUMN';")"
  printf '%s\n' "$VERSION_COLUMN_CHECK"
  printf '%s' "$VERSION_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: $TABLE.$COLUMN is missing" >&2
    exit 1
  }
done

for TABLE in orders commission_allocations referral_tree_rewards commission_referral_settlements; do
  TREE_VERSION_DEFAULT_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT dflt_value FROM pragma_table_info('$TABLE') WHERE name='referral_tree_rule_version';")"
  printf '%s\n' "$TREE_VERSION_DEFAULT_CHECK"
  printf '%s' "$TREE_VERSION_DEFAULT_CHECK" | grep -Fq "registration-tree-v1-child-double-parent" || {
    echo "D1 smoke check failed: $TABLE must default to historical tree version v1 for compatibility" >&2
    exit 1
  }
done

for TRIGGER in trg_orders_registration_tree_rule_version_immutable trg_commission_allocation_tree_rule_matches_order trg_commission_allocation_tree_rule_version_immutable trg_referral_tree_reward_tree_rule_matches_allocation trg_referral_tree_reward_tree_rule_version_immutable trg_commission_referral_settlement_tree_rule_matches_source trg_commission_referral_settlement_tree_rule_version_immutable; do
  TREE_VERSION_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$TREE_VERSION_TRIGGER_CHECK"
  printf '%s' "$TREE_VERSION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: registration tree weighting guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Merchant stockout episode and explicit restock ledger guards.
for TRIGGER in trg_pending_horizontal_eligibility_insert_guard trg_horizontal_referral_eligibility_decision_insert_guard trg_merchant_restock_event_insert_guard trg_merchant_restock_event_no_update trg_merchant_restock_event_no_delete trg_merchant_restock_event_reject_replacement trg_stockout_episode_reject_replacement trg_products_reject_replace_open_stockout_origin trg_stockout_terminal_origin_restock_reject trg_stockout_terminal_new_listing_restock_guard trg_stockout_episode_insert_guard trg_stockout_episode_update_guard trg_stockout_episode_no_delete trg_stockout_episode_capture_restock_sequence trg_stockout_episode_reject_caller_sequence trg_restock_sequence_reject_caller_sequence trg_restock_sequence_no_update trg_restock_sequence_no_delete trg_merchant_restock_sequence_and_close_episode trg_products_open_stockout_episode_after_depletion trg_stockout_route_requires_open_merchant_product_episode trg_stockout_terminal_hidden_listing_no_reopen trg_stockout_terminal_hidden_listing_no_delete trg_products_reject_replacement trg_stockout_terminal_hide_requires_open_zero_stock_origin trg_commission_allocation_horizontal_snapshot_insert_guard trg_commission_allocation_horizontal_snapshot_immutable trg_horizontal_referral_eligibility_decision_insert_guard trg_horizontal_referral_eligibility_decision_no_update trg_horizontal_referral_eligibility_decision_no_delete; do
  STOCKOUT_EPISODE_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$STOCKOUT_EPISODE_TRIGGER_CHECK"
  printf '%s' "$STOCKOUT_EPISODE_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: merchant stockout/restock guard $TRIGGER is missing" >&2
    exit 1
  }
done

# SQLite REPLACE bypasses ordinary product UPDATE/DELETE guards. Verify the
# specialized open-episode INSERT guard retains its exact listing/episode join.
require_trigger_sql_fragments trg_products_reject_replace_open_stockout_origin \
  "JOIN merchant_product_stockout_episodes episode" \
  "episode.merchant_id=existing.owner_id" \
  "episode.canonical_product_id=existing.canonical_product_id" \
  "episode.status='open'" \
  "WHERE existing.id=NEW.id"

# 0394 reasserts both terminal-restock guards and
# bind them to the terminal route's still-open episode. Unbound legacy routes
# conservatively match any open episode for the same merchant/canonical product.
for TRIGGER in trg_stockout_terminal_origin_restock_reject trg_stockout_terminal_new_listing_restock_guard; do
  TERMINAL_RESTOCK_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  for REQUIRED_SQL in "JOIN merchant_product_stockout_episodes episode" "episode.status='open'" "episode.id=terminal.stockout_episode_id" "terminal.stockout_episode_id IS NULL"; do
    contains_sql_fragment "$TERMINAL_RESTOCK_TRIGGER_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: terminal restock guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done


# 0394 reasserts every external guard that binds evidence to the route episode snapshot.
for SPEC in "trg_products_reject_replacement|stockout_referral_routes terminal" "trg_pending_horizontal_eligibility_insert_guard|JOIN stockout_referral_routes route" "trg_horizontal_referral_eligibility_decision_insert_guard|JOIN stockout_referral_routes route"; do
  TRIGGER="${SPEC%%|*}"
  REQUIRED_SQL="${SPEC#*|}"
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  contains_sql_fragment "$BODY" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: route-dependent external guard $TRIGGER is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Fulfillment and horizontal entitlement evidence remain bound to the immutable route episode,
# including after that episode closes while a previously-created order is pending.
for TRIGGER in trg_pending_horizontal_eligibility_insert_guard trg_horizontal_referral_eligibility_decision_insert_guard; do
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  for REQUIRED_SQL in "JOIN merchant_product_stockout_episodes route_episode" "ON route_episode.id=route.stockout_episode_id"; do
    contains_sql_fragment "$BODY" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: horizontal route snapshot guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
  if [[ "$TRIGGER" == "trg_pending_horizontal_eligibility_insert_guard" ]]; then
    SNAPSHOT_EPISODE_SQL="NEW.stockout_episode_id IS (SELECT route_episode.id"
  else
    # The decision guard preserves legacy NULL-episode routes via LEFT JOIN,
    # validates any non-NULL episode against the route, then snapshots the
    # immutable route.stockout_episode_id directly.
    SNAPSHOT_EPISODE_SQL="NEW.stockout_episode_id IS (SELECT route.stockout_episode_id"
    contains_sql_fragment "$BODY" "LEFT JOIN merchant_product_stockout_episodes route_episode" || {
      echo "D1 smoke check failed: legacy-safe horizontal decision guard lost its nullable episode join" >&2
      exit 1
    }
    contains_sql_fragment "$BODY" "route_episode.id=route.stockout_episode_id" || {
      echo "D1 smoke check failed: horizontal decision guard no longer validates the route episode reference" >&2
      exit 1
    }
  fi
  contains_sql_fragment "$BODY" "$SNAPSHOT_EPISODE_SQL" || {
    echo "D1 smoke check failed: horizontal route snapshot guard $TRIGGER is missing $SNAPSHOT_EPISODE_SQL" >&2
    exit 1
  }
  if printf '%s' "$BODY" | grep -Fq "route_episode.status='open'"; then
    echo "D1 smoke check failed: historical horizontal route evidence must not require an open episode" >&2
    exit 1
  fi
done

# 0395 reasserts stockout route eligibility and terminal-hide lifecycle invariants. Verify the final D1 trigger
# bodies, not only their names, so Bun SQLite cannot mask D1 migration drift.
for TRIGGER in \
  trg_stockout_route_receiver_merchant_guard \
  trg_stockout_route_year_and_fulfilled_sales_guard \
  trg_stockout_origin_listing_lock_while_episode_open \
  trg_stockout_terminal_hidden_listing_no_reopen \
  trg_stockout_terminal_hidden_listing_no_delete \
  trg_stockout_terminal_hidden_listing_no_replace \
  trg_stockout_route_hide_origin_listing_after_terminal_attempt; do
  ROUTE_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ROUTE_GUARD_CHECK"
  printf '%s' "$ROUTE_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: 0395 stockout route guard $TRIGGER is missing" >&2
    exit 1
  }
done

RECEIVER_MERCHANT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_receiver_merchant_guard';")"
for REQUIRED_SQL in "receiver.role='merchant'" "receiving.owner_id=NEW.receiving_merchant_id"; do
  contains_sql_fragment "$RECEIVER_MERCHANT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: receiver merchant ownership guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Migration 0398 intentionally evaluates sales through the origin listing's
# canonical identity, not by comparing the orders column to NEW directly.
# Assert both the actual-sales threshold and the caller-supplied count ceiling.
ROUTE_SALES_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_year_and_fulfilled_sales_guard';")"
for REQUIRED_SQL in \
  "identity.verification_status='verified'" \
  "json_extract(identity.canonical_key,'\$[2]')" \
  "fulfilled_order.merchant_id=origin.owner_id" \
  "fulfilled_order.canonical_product_id=origin.canonical_product_id" \
  "fulfilled_order.status='fulfilled'" \
  ")>=3" \
  "NEW.confirmed_fulfilled_sales<=(SELECTCOUNT(*)FROMordersfulfilled_orderWHEREfulfilled_order.merchant_id=origin.owner_idANDfulfilled_order.canonical_product_id=origin.canonical_product_idANDfulfilled_order.status='fulfilled')"; do
  contains_sql_fragment "$ROUTE_SALES_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: canonical fulfilled-sales guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

TERMINAL_HIDE_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_hide_origin_listing_after_terminal_attempt';")"
for REQUIRED_SQL in "AFTER UPDATE OF route_status" "NEW.route_status='listing_hidden'" "SET status='paused'" "AND stock=0"; do
  contains_sql_fragment "$TERMINAL_HIDE_TRIGGER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: terminal hide transition is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Durable restock sequence schema and episode cursor must be present after the
# full migration replay; old rowid-only guards are not sufficient.
RESTOCK_SEQUENCE_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='merchant_product_restock_event_sequences';")"
printf '%s\n' "$RESTOCK_SEQUENCE_TABLE_CHECK"
printf '%s' "$RESTOCK_SEQUENCE_TABLE_CHECK" | grep -Fq 'merchant_product_restock_event_sequences' || {
  echo "D1 smoke check failed: durable merchant restock sequence table is missing" >&2
  exit 1
}
for COLUMN in sequence_id restock_event_id; do
  RESTOCK_SEQUENCE_COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('merchant_product_restock_event_sequences') WHERE name='$COLUMN';")"
  printf '%s\n' "$RESTOCK_SEQUENCE_COLUMN_CHECK"
  printf '%s' "$RESTOCK_SEQUENCE_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: durable restock sequence column $COLUMN is missing" >&2
    exit 1
  }
done

RESTOCK_SEQUENCE_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_merchant_restock_sequence_and_close_episode';")"
printf '%s\n' "$RESTOCK_SEQUENCE_TRIGGER_SQL"
printf '%s' "$RESTOCK_SEQUENCE_TRIGGER_SQL" | grep -Fq 'INSERT INTO merchant_product_restock_event_sequences' || {
  echo "D1 smoke check failed: restock event trigger does not allocate a durable sequence" >&2
  exit 1
}
printf '%s' "$RESTOCK_SEQUENCE_TRIGGER_SQL" | grep -Fq 'UPDATE merchant_product_stockout_episodes' || {
  echo "D1 smoke check failed: restock event trigger does not close the matching episode" >&2
  exit 1
}

EPISODE_CURSOR_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_episode_update_guard';")"
printf '%s\n' "$EPISODE_CURSOR_TRIGGER_SQL"
printf '%s' "$EPISODE_CURSOR_TRIGGER_SQL" | grep -Fq 'opened_after_restock_event_sequence' || {
  echo "D1 smoke check failed: episode guard lacks the durable restock cursor" >&2
  exit 1
}
printf '%s' "$EPISODE_CURSOR_TRIGGER_SQL" | grep -Fq 's.sequence_id>OLD.opened_after_restock_event_sequence' || {
  echo "D1 smoke check failed: episode guard does not require a post-opening durable restock sequence" >&2
  exit 1
}

TERMINAL_HIDE_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_terminal_hide_requires_open_zero_stock_origin';")"
printf '%s\n' "$TERMINAL_HIDE_TRIGGER_SQL"
printf '%s' "$TERMINAL_HIDE_TRIGGER_SQL" | grep -Fq "pending_order.status IN ('pending','accepted')" || {
  echo "D1 smoke check failed: terminal hide does not preserve pending/accepted origin orders" >&2
  exit 1
}

# The current permanent and pending-vault eligibility guards must both enforce
# the shared per-episode cursor. Trigger-name presence alone would miss a stale
# pre-0386 definition that silently permits cross-ledger sequence reuse.
PERMANENT_HORIZONTAL_CURSOR_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_horizontal_referral_eligibility_decision_insert_guard';")"
printf '%s\n' "$PERMANENT_HORIZONTAL_CURSOR_SQL"
printf '%s' "$PERMANENT_HORIZONTAL_CURSOR_SQL" | grep -Fq 'commission_pending_horizontal_referral_eligibility_decisions' || {
  echo "D1 smoke check failed: permanent horizontal eligibility guard lacks the pending-vault cursor" >&2
  exit 1
}
printf '%s' "$PERMANENT_HORIZONTAL_CURSOR_SQL" | grep -Fq 'prior.entitlement_sequence=NEW.entitlement_sequence' || {
  echo "D1 smoke check failed: permanent horizontal eligibility guard lacks cross-ledger sequence collision protection" >&2
  exit 1
}

PENDING_HORIZONTAL_CURSOR_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_pending_horizontal_eligibility_insert_guard';")"
printf '%s\n' "$PENDING_HORIZONTAL_CURSOR_SQL"
printf '%s' "$PENDING_HORIZONTAL_CURSOR_SQL" | grep -Fq 'horizontal_referral_eligibility_decisions' || {
  echo "D1 smoke check failed: pending horizontal eligibility guard lacks the permanent-ledger cursor" >&2
  exit 1
}
printf '%s' "$PENDING_HORIZONTAL_CURSOR_SQL" | grep -Fq 'commission_pending_horizontal_referral_eligibility_decisions' || {
  echo "D1 smoke check failed: pending horizontal eligibility guard lacks its own cross-ledger cursor" >&2
  exit 1
}

# Exact referral reserve balance projection used by fulfillment replay and referral reconciliation.
REFERRAL_BALANCE_VIEW_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='view' AND name='commission_referral_reserve_balances';")"
printf '%s\n' "$REFERRAL_BALANCE_VIEW_CHECK"
printf '%s' "$REFERRAL_BALANCE_VIEW_CHECK" | grep -Fq 'commission_referral_reserve_balances' || {
  echo "D1 smoke check failed: net referral reserve balance view is missing" >&2
  exit 1
}

# Owner-only referral settlement schema and guards are present in local D1.
# These checks prove migration shape only; they do not execute materialization or payout.
for TABLE in commission_referral_settlements commission_reserve_reclassifications; do
  SETTLEMENT_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$SETTLEMENT_TABLE_CHECK"
  printf '%s' "$SETTLEMENT_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: referral settlement table $TABLE is missing" >&2
    exit 1
  }
done

for COLUMN in id allocation_id order_id reserve_id idempotency_key currency attribution_snapshot status created_at committed_at; do
  COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_referral_settlements') WHERE name='$COLUMN';")"
  printf '%s\n' "$COLUMN_CHECK"
  printf '%s' "$COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: commission_referral_settlements.$COLUMN is missing" >&2
    exit 1
  }
done

for COLUMN in id settlement_id allocation_id reserve_id component_key destination_kind destination_id amount_minor currency idempotency_key created_at; do
  COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_reserve_reclassifications') WHERE name='$COLUMN';")"
  printf '%s\n' "$COLUMN_CHECK"
  printf '%s' "$COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: commission_reserve_reclassifications.$COLUMN is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_commission_referral_settlement_source_guard trg_commission_reserve_reclassification_valid_insert trg_commission_reserve_reclassifications_immutable trg_commission_reserve_reclassifications_no_delete trg_commission_referral_settlement_commit_guard trg_commission_referral_settlement_facts_immutable trg_commission_referral_settlements_no_delete trg_referral_tree_reward_requires_reclassification trg_transaction_referral_reward_requires_reclassification trg_budget_surplus_referral_requires_reclassification; do
  SETTLEMENT_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$SETTLEMENT_TRIGGER_CHECK"
  printf '%s' "$SETTLEMENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: referral settlement guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Standard V2 fulfillment-time vertical evidence must exist as its own immutable
# two-role snapshot contract; it is not the V3 enrollment/evidence table.
V2_VERTICAL_SNAPSHOT_SCHEMA="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_referral_v2_vertical_evidence_snapshots';")"
printf '%s\n' "$V2_VERTICAL_SNAPSHOT_SCHEMA"
for REQUIRED_SQL in 'allocation_id' 'order_id' 'merchant_id' 'customer_user_id' 'tree_rule_version' 'distribution_policy_version' 'snapshot_json' 'snapshot_sha256' 'idempotency_key' 'UNIQUE' 'json_valid(snapshot_json)'; do
  contains_sql_fragment "$V2_VERTICAL_SNAPSHOT_SCHEMA" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: V2 vertical evidence snapshot schema is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

for TRIGGER in trg_referral_v2_vertical_evidence_insert_guard trg_referral_v2_vertical_evidence_immutable trg_referral_v2_vertical_evidence_no_delete; do
  V2_VERTICAL_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$V2_VERTICAL_TRIGGER_CHECK"
  printf '%s' "$V2_VERTICAL_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: V2 vertical evidence guard $TRIGGER is missing" >&2
    exit 1
  }
done

V2_VERTICAL_INSERT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v2_vertical_evidence_insert_guard';")"
printf '%s\n' "$V2_VERTICAL_INSERT_GUARD_SQL"
for REQUIRED_SQL in "o.status='fulfilled'" 'o.merchant_id=NEW.merchant_id' 'o.customer_user_id=NEW.customer_user_id' 'a.referral_tree_rule_version=NEW.tree_rule_version' 'a.referral_distribution_policy_version=NEW.distribution_policy_version' 'merchantPath' 'customerPath' 'authoritativeComplete'; do
  contains_sql_fragment "$V2_VERTICAL_INSERT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: V2 vertical evidence insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

V2_VERTICAL_IMMUTABLE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v2_vertical_evidence_immutable';")"
printf '%s\n' "$V2_VERTICAL_IMMUTABLE_SQL"
printf '%s' "$V2_VERTICAL_IMMUTABLE_SQL" | grep -Fq 'BEFORE UPDATE' || {
  echo "D1 smoke check failed: V2 vertical evidence update guard is not active" >&2
  exit 1
}

V2_VERTICAL_NO_DELETE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v2_vertical_evidence_no_delete';")"
printf '%s\n' "$V2_VERTICAL_NO_DELETE_SQL"
printf '%s' "$V2_VERTICAL_NO_DELETE_SQL" | grep -Fq 'BEFORE DELETE' || {
  echo "D1 smoke check failed: V2 vertical evidence delete guard is not active" >&2
  exit 1
}

RESTATE_VIEW_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='view' AND name='commission_rate_restatement_preview_reconciliation';")"
printf '%s\n' "$RESTATE_VIEW_CHECK"
printf '%s' "$RESTATE_VIEW_CHECK" | grep -Fq 'commission_rate_restatement_preview_reconciliation' || {
  echo "D1 smoke check failed: commission restatement reconciliation view is missing" >&2
  exit 1
}

for TRIGGER in trg_commission_allocation_split_rule trg_commission_v2_split_requires_250bp_rate trg_commission_allocations_new_rows_require_current_policy trg_commission_rate_restatement_preview_source_matches trg_commission_rate_restatement_preview_no_update trg_commission_rate_restatement_preview_no_delete trg_commission_rate_restatement_component_matches_parent trg_commission_rate_restatement_component_matches_policy trg_commission_rate_restatement_component_no_update trg_commission_rate_restatement_component_no_delete trg_referral_tree_reward_attribution_facts_immutable trg_transaction_referral_reward_attribution_facts_immutable trg_referral_tree_reward_no_payout_insert trg_transaction_referral_reward_no_payout_insert trg_referral_tree_reward_component_cap trg_transaction_referral_reward_component_cap trg_commission_component_accrual_matches_snapshot trg_budget_surplus_tahawy_currency_matches trg_budget_surplus_association_cap trg_association_reward_pool_cap_update trg_association_reserve_pool_cap_update trg_association_reward_tahawy_eligibility_guard trg_association_reward_tahawy_facts_immutable trg_association_reward_tahawy_no_delete trg_association_reward_tahawy_no_payout_insert trg_association_reward_tahawy_aggregate_pool_cap trg_budget_surplus_tahawy_association_pool_cap trg_association_reward_eligibility_insert trg_user_referral_code_on_user_insert trg_stockout_route_insert_verified_state trg_stockout_route_receiver_merchant_guard trg_stockout_route_status_requires_both_notifications trg_stockout_route_year_and_fulfilled_sales_guard; do
  TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$TRIGGER_CHECK"
  printf '%s' "$TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: required commission guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Owner policy persistence smoke checks. The project-share exception must start disabled,
# and every setting update must be paired with an append-only audit event.
for TABLE in owner_policy_settings owner_policy_audit_events; do
  OWNER_POLICY_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$OWNER_POLICY_TABLE_CHECK"
  printf '%s' "$OWNER_POLICY_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: owner policy table $TABLE is missing" >&2
    exit 1
  }
done
for TRIGGER in trg_owner_policy_audit_no_update trg_owner_policy_audit_no_delete trg_owner_policy_setting_requires_audit trg_owner_policy_audit_matches_current_state; do
  OWNER_POLICY_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$OWNER_POLICY_TRIGGER_CHECK"
  printf '%s' "$OWNER_POLICY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: owner policy guard $TRIGGER is missing" >&2
    exit 1
  }
done

OWNER_POLICY_DEFAULT="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT policy_key||'|'||enabled||'|'||version FROM owner_policy_settings WHERE policy_key='project_share_exception';")"
printf '%s\n' "$OWNER_POLICY_DEFAULT"
printf '%s' "$OWNER_POLICY_DEFAULT" | grep -Fq 'project_share_exception|0|0' || {
  echo "D1 smoke check failed: project-share exception must default to disabled at version zero" >&2
  exit 1
}


# V3 enrollment is the exclusive ownership boundary for referral funds.
# Verify every legacy V2 posting/release trigger is present and keyed to enrollment.
for TRIGGER in trg_referral_v3_blocks_legacy_settlement_insert trg_referral_v3_blocks_legacy_reclassification_insert trg_referral_v3_blocks_legacy_tree_reward_insert trg_referral_v3_blocks_legacy_transaction_reward_insert trg_referral_v3_blocks_legacy_referral_surplus_insert trg_referral_v3_blocks_legacy_referral_tahawy_surplus_insert trg_referral_v3_locks_legacy_referral_reserve_update trg_referral_v3_locks_legacy_referral_reserve_delete trg_referral_v3_enrollment_referral_reserve_insert_guard trg_referral_v3_enrollment_requires_positive_pool trg_referral_v3_enrollment_rejects_legacy_materialization; do
  V3_ENROLLMENT_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$V3_ENROLLMENT_TRIGGER_CHECK"
  printf '%s' "$V3_ENROLLMENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: V3 enrollment legacy-writer guard $TRIGGER is missing" >&2
    exit 1
  }
done

V3_ENROLLMENT_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_blocks_legacy_settlement_insert';")"
printf '%s\n' "$V3_ENROLLMENT_TRIGGER_SQL"
printf '%s' "$V3_ENROLLMENT_TRIGGER_SQL" | grep -Fq 'commission_referral_v3_policy_enrollments' || {
  echo "D1 smoke check failed: legacy referral settlement lock is not keyed to V3 enrollment" >&2
  exit 1
}


V3_RESERVE_UPDATE_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_locks_legacy_referral_reserve_update';")"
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
  V3_TAHAWY_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$V3_TAHAWY_TABLE_CHECK"
  printf '%s' "$V3_TAHAWY_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: V3 TAHAWY source table $TABLE is missing" >&2
    exit 1
  }
done


for COLUMN in tahawy_hold_id; do
  V3_HOLD_REFERENCE_COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('commission_referral_v3_settlements') WHERE name='$COLUMN';")"
  printf '%s\n' "$V3_HOLD_REFERENCE_COLUMN_CHECK"
  printf '%s' "$V3_HOLD_REFERENCE_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: V3 settlement TAHAWY hold reference column $COLUMN is missing" >&2
    exit 1
  }
done

for COLUMN in source_entitlement_type source_entitlement_id amount_tahawy source_amount_minor source_currency source_minor_digits compensates_entry_id; do
  V3_TAHAWY_COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('tahawy_aggregation_book_entries') WHERE name='$COLUMN';")"
  printf '%s\n' "$V3_TAHAWY_COLUMN_CHECK"
  printf '%s' "$V3_TAHAWY_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: TAHAWY aggregation source column $COLUMN is missing" >&2
    exit 1
  }
done


for TRIGGER in trg_referral_v3_tahawy_only_settlement_commit_guard trg_referral_v3_tahawy_only_line_insert_guard trg_tahawy_v3_tahawy_only_claim_hold_guard; do
  CASHLESS_TAHAWY_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CASHLESS_TAHAWY_TRIGGER_CHECK"
  printf '%s' "$CASHLESS_TAHAWY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: cashless TAHAWY V3 guard $TRIGGER is missing" >&2
    exit 1
  }
done

CASHLESS_BOOK_SCHEMA_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='tahawy_aggregation_book_entries';")"
printf '%s\n' "$CASHLESS_BOOK_SCHEMA_CHECK"
printf '%s' "$CASHLESS_BOOK_SCHEMA_CHECK" | grep -Fq 'referral_v3_tahawy_only_settlement_line' || {
  echo "D1 smoke check failed: account aggregation book does not accept the cashless V3 source type" >&2
  exit 1
}

TAHAWY_REVERSAL_INDEX_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='index' AND name='uq_tahawy_aggregation_single_reversal';")"
printf '%s\n' "$TAHAWY_REVERSAL_INDEX_CHECK"
printf '%s' "$TAHAWY_REVERSAL_INDEX_CHECK" | grep -Fq 'uq_tahawy_aggregation_single_reversal' || {
  echo "D1 smoke check failed: TAHAWY single-reversal unique index is missing" >&2
  exit 1
}

for TRIGGER in trg_tahawy_aggregation_claim_source_owner_amount trg_tahawy_aggregation_claim_requires_held_source trg_tahawy_aggregation_claim_requires_fulfilled_order trg_tahawy_aggregation_claim_requires_source_amount trg_tahawy_aggregation_reversal_matches_claim trg_tahawy_v3_aggregation_reserve_conservation trg_tahawy_v3_aggregation_locks_referral_reserve_update trg_tahawy_v3_aggregation_locks_referral_reserve_delete trg_referral_v3_enrollment_requires_positive_pool trg_referral_v3_tahawy_hold_insert_guard trg_referral_v3_tahawy_hold_line_insert_guard trg_referral_v3_tahawy_hold_commit_guard trg_referral_v3_tahawy_hold_facts_immutable trg_referral_v3_tahawy_hold_no_delete trg_referral_v3_tahawy_hold_line_immutable trg_referral_v3_tahawy_hold_line_no_delete trg_referral_v3_settlement_requires_tahawy_hold trg_referral_v3_settlement_tahawy_hold_reference_immutable; do
  V3_TAHAWY_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$V3_TAHAWY_TRIGGER_CHECK"
  printf '%s' "$V3_TAHAWY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: V3 TAHAWY source/reserve guard $TRIGGER is missing" >&2
    exit 1
  }
done

V3_SETTLEMENT_COMMIT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_settlement_commit_guard';")"
printf '%s\n' "$V3_SETTLEMENT_COMMIT_GUARD_SQL"
for REQUIRED_SQL in 'source_mechanism_tahawy' 'ROW_NUMBER() OVER' 'arbitrary-precision TAHAWY source-pool conservation'; do
  contains_sql_fragment "$V3_SETTLEMENT_COMMIT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: V3 settlement commit guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done


TAHAWY_ONLY_HOLD_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_tahawy_hold_insert_guard';")"
printf '%s\n' "$TAHAWY_ONLY_HOLD_GUARD_SQL"
# Migration 0178 supersedes the original 0177 cashless-only rule: a TAHAWY
# hold may coexist with the exact held minor-unit referral reserve, or stand alone
# when both minor-unit pools are zero. TAHAWY itself is never booked as cash.
for REQUIRED_SQL in \
  'a.referral_share_minor=e.vertical_source_pool_minor+e.horizontal_source_pool_minor' \
  'a.referral_tree_share_minor=e.vertical_source_pool_minor' \
  'a.transaction_referral_share_minor=e.horizontal_source_pool_minor' \
  'e.vertical_source_pool_tahawy=NEW.vertical_source_pool_tahawy' \
  'e.horizontal_source_pool_tahawy=NEW.horizontal_source_pool_tahawy' \
  'a.referral_tree_share_tahawy=NEW.vertical_source_pool_tahawy' \
  'a.transaction_referral_share_tahawy=NEW.horizontal_source_pool_tahawy' \
  "o.status='fulfilled'" \
  'e.vertical_source_pool_minor+e.horizontal_source_pool_minor=0' \
  "r.reason='held_for_review'" \
  "r.status='reserved'" \
  'r.amount_minor=e.vertical_source_pool_minor+e.horizontal_source_pool_minor'; do
  contains_sql_fragment "$TAHAWY_ONLY_HOLD_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY hold cash/TAHAWY source conservation guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
if contains_sql_fragment "$TAHAWY_ONLY_HOLD_GUARD_SQL" 'a.referral_share_minor=0'; then
  echo "D1 smoke check failed: stale 0177 cashless-only hold restriction remains installed" >&2
  exit 1
fi


V3_SETTLEMENT_TAHAWY_HOLD_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_settlement_requires_tahawy_hold';")"
printf '%s\n' "$V3_SETTLEMENT_TAHAWY_HOLD_TRIGGER_SQL"
for REQUIRED_SQL in 'NEW.tahawy_hold_id' "h.status='held'" 'vertical_source_pool_tahawy' 'horizontal_source_pool_tahawy'; do
  contains_sql_fragment "$V3_SETTLEMENT_TAHAWY_HOLD_TRIGGER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: mixed-unit V3 settlement hold link is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

TAHAWY_ONLY_HOLD_COMMIT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_v3_tahawy_hold_commit_guard';")"
printf '%s\n' "$TAHAWY_ONLY_HOLD_COMMIT_SQL"
for REQUIRED_SQL in 'vertical_source_pool_tahawy' 'horizontal_source_pool_tahawy' 'commission_referral_v3_tahawy_hold_lines'; do
  contains_sql_fragment "$TAHAWY_ONLY_HOLD_COMMIT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY-only hold commit guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

V3_REVERSAL_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_aggregation_reversal_matches_claim';")"
printf '%s\n' "$V3_REVERSAL_TRIGGER_SQL"
contains_sql_fragment "$V3_REVERSAL_TRIGGER_SQL" 'original.choice_confirmed_at IS NEW.choice_confirmed_at' || {
  echo "D1 smoke check failed: TAHAWY reversal does not preserve the original choice-confirmation timestamp" >&2
  exit 1
}


V3_TAHAWY_CLAIM_HOLD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_v3_aggregation_reserve_conservation';")"
printf '%s\n' "$V3_TAHAWY_CLAIM_HOLD_SQL"
for REQUIRED_SQL in 'commission_referral_v3_tahawy_holds' 'commission_referral_v3_tahawy_hold_lines' "h.status='held'" 'source_mechanism_tahawy'; do
  contains_sql_fragment "$V3_TAHAWY_CLAIM_HOLD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: TAHAWY aggregation claim does not require its independent hold ($REQUIRED_SQL)" >&2
    exit 1
  }
done

V3_RESERVE_CONSERVATION_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_v3_aggregation_reserve_conservation';")"
printf '%s\n' "$V3_RESERVE_CONSERVATION_SQL"
contains_sql_fragment "$V3_RESERVE_CONSERVATION_SQL" 'vertical_source_pool_minor+s.horizontal_source_pool_minor' || {
  echo "D1 smoke check failed: V3 TAHAWY reserve conservation guard does not reconcile both source pools" >&2
  exit 1
}

V3_RESERVE_LOCK_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_v3_aggregation_locks_referral_reserve_update';")"
printf '%s\n' "$V3_RESERVE_LOCK_SQL"
for LOCKED_FIELD in 'NEW.status' 'NEW.bucket_key' 'NEW.reason' 'NEW.allocation_id' 'NEW.amount_minor'; do
  contains_sql_fragment "$V3_RESERVE_LOCK_SQL" "$LOCKED_FIELD" || {
    echo "D1 smoke check failed: V3 TAHAWY reserve lock does not protect $LOCKED_FIELD" >&2
    exit 1
  }
done


# Agent control-plane schema smoke checks. These run only against the local test D1.
for TABLE in agent_registry agent_workload_identities agent_capability_definitions agent_capability_grants agent_policy_decisions agent_approval_records agent_approval_events agent_audit_events; do
  AGENT_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$AGENT_TABLE_CHECK"
  printf '%s' "$AGENT_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: agent control-plane table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_agent_capability_grant_insert_guard trg_agent_capability_grant_update_guard trg_agent_capability_grant_revoke_descendants trg_agent_workload_status_revokes_grants trg_agent_registry_suspend_revokes_authority trg_agent_audit_events_no_update trg_agent_audit_events_no_delete; do
  AGENT_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$AGENT_TRIGGER_CHECK"
  printf '%s' "$AGENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: agent control-plane guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Credential-version allocation smoke checks. These guards prevent counter rollback,
# version reuse, identity re-keying, and SQLite INSERT OR REPLACE bypasses.
for TABLE in agent_workload_credential_version_counters agent_verifier_credentials agent_verifier_credential_version_allocators agent_verifier_credential_version_reservations agent_workload_secret_envelopes agent_verifier_secret_envelopes agent_verifier_secret_quarantine agent_workload_secret_quarantine; do
  CREDENTIAL_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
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
  CREDENTIAL_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CREDENTIAL_TRIGGER_CHECK"
  printf '%s' "$CREDENTIAL_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: credential-version invariant $TRIGGER is missing" >&2
    exit 1
  }
done


WORKLOAD_QUARANTINE_SCHEMA_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_workload_secret_quarantine';")"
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
  ENVELOPE_SCHEMA_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='$ENVELOPE_TABLE';")"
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

QUARANTINE_SCHEMA_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_verifier_secret_quarantine';")"
printf '%s\n' "$QUARANTINE_SCHEMA_CHECK"
for REQUIRED_QUARANTINE_FIELD in 'credential_reference' 'verifier_id' 'verifier_version' 'credential_version' 'reason_code' 'provision_cleanup_failed' 'revocation_cleanup_failed' 'status' 'cleanup_attempts' 'first_failure_epoch_seconds' 'last_failure_epoch_seconds' 'recovered_at_epoch_seconds' 'last_error_code'; do
  printf '%s' "$QUARANTINE_SCHEMA_CHECK" | grep -Fq "$REQUIRED_QUARANTINE_FIELD" || {
    echo "D1 smoke check failed: verifier secret quarantine is missing $REQUIRED_QUARANTINE_FIELD" >&2
    exit 1
  }
done

CLEANUP_LEASE_SCHEMA_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='table' AND name='agent_secret_quarantine_cleanup_leases';")"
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
  CORRECTION_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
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
  CORRECTION_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CORRECTION_TRIGGER_CHECK"
  printf '%s' "$CORRECTION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: Budget Surplus correction guard $TRIGGER is missing" >&2
    exit 1
  }
done

CORRECTION_SOURCE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_correction_case_source_snapshot';")"
for REQUIRED_SQL in 'budget_surplus_entries' 'budget_surplus_tahawy_entries' 'amount_minor' 'amount_tahawy' 'source_amount_text'; do
  contains_sql_fragment "$CORRECTION_SOURCE_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: correction source snapshot guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

CORRECTION_REVERSAL_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_correction_reversal_guard';")"
for REQUIRED_SQL in "event_type='approved'" 'WITH RECURSIVE' 'source_amount_text' 'amount_text'; do
  contains_sql_fragment "$CORRECTION_REVERSAL_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: exact cumulative correction cap is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

CORRECTION_TERMINAL_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_budget_surplus_correction_reversed_event_guard';")"
for REQUIRED_SQL in 'budget_surplus_correction_approvals' 'budget_surplus_correction_reversal_entries' "event_type='approved'" 'correction_amount_text'; do
  contains_sql_fragment "$CORRECTION_TERMINAL_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: correction terminal guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

CASH_NET_VIEW_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='view' AND name='budget_surplus_cash_net_by_allocation_bucket';")"
for REQUIRED_SQL in 'budget_surplus_correction_reversal_entries' 'budget_surplus_correction_cases' "e.event_type='reversed'" 'CAST(r.amount_text AS INTEGER)' 'GROUP BY s.allocation_id,s.bucket_key,s.currency'; do
  contains_sql_fragment "$CASH_NET_VIEW_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: net cash Budget Surplus view is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

for TRIGGER in trg_budget_surplus_entries_no_replace trg_budget_surplus_tahawy_entries_no_replace; do
  SOURCE_NO_REPLACE_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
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
  NO_REPLACE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$NO_REPLACE_GUARD_SQL"
  printf '%s' "$NO_REPLACE_GUARD_SQL" | grep -Fq 'cannot be replaced' || {
    echo "D1 smoke check failed: append-only correction evidence guard $TRIGGER does not block replacement" >&2
    exit 1
  }
done

for TRIGGER in trg_budget_surplus_tahawy_canonical_pool_guard trg_association_reward_tahawy_canonical_pool_guard; do
  CANONICAL_TAHAWY_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CANONICAL_TAHAWY_GUARD_SQL"
  for REQUIRED_SQL in "NOT GLOB '0*'" 'canonical positive decimal'; do
    contains_sql_fragment "$CANONICAL_TAHAWY_GUARD_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: canonical TAHAWY pool guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

for TRIGGER in trg_association_reward_tahawy_aggregate_pool_cap trg_budget_surplus_tahawy_association_pool_cap; do
  TAHAWY_NET_CAP_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$TAHAWY_NET_CAP_SQL"
  for REQUIRED_SQL in 'budget_surplus_correction_reversal_entries' 'budget_surplus_correction_cases' "e.event_type='reversed'" 'WITH RECURSIVE' 'association_share_tahawy'; do
    contains_sql_fragment "$TAHAWY_NET_CAP_SQL" "$REQUIRED_SQL" || {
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
  ASSOCIATION_STOCK_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ASSOCIATION_STOCK_GUARD_SQL"
  for REQUIRED_SQL in 'p.owner_id=NEW.merchant_id' 'p.stock>0'; do
    contains_sql_fragment "$ASSOCIATION_STOCK_GUARD_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: Association stock guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

for TRIGGER in \
  trg_association_pool_reward_verified_timestamp_insert \
  trg_association_reward_tahawy_verified_timestamp_insert; do
  ASSOCIATION_IDENTITY_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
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
    contains_sql_fragment "$ASSOCIATION_IDENTITY_GUARD_SQL" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: Association identity guard $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

ASSOCIATION_MINOR_AMOUNT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_pool_reward_positive_amount_insert';")"
printf '%s\n' "$ASSOCIATION_MINOR_AMOUNT_GUARD_SQL"
for REQUIRED_SQL in 'NEW.amount_minor<=0' 'Association minor-unit reward must be positive'; do
  contains_sql_fragment "$ASSOCIATION_MINOR_AMOUNT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Association positive minor-unit amount guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done
ASSOCIATION_REVIEW_HOLD_COLUMNS="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('association_tahawy_review_holds');")"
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
  ASSOCIATION_REVIEW_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ASSOCIATION_REVIEW_TRIGGER_SQL"
  printf '%s' "$ASSOCIATION_REVIEW_TRIGGER_SQL" | grep -Fq 'association_tahawy_review_holds' || {
    echo "D1 smoke check failed: Association review-hold guard $TRIGGER is missing its evidence-table binding" >&2
    exit 1
  }
done

ASSOCIATION_REVIEW_INSERT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_tahawy_review_hold_insert_guard';")"
for REQUIRED_SQL in \
  'a.association_share_tahawy=NEW.amount_tahawy' \
  "o.status='fulfilled'" \
  "NEW.reason='canonical_identity_needs_review'" \
  'length(trim(c.verified_at))=0' \
  'association_reward_tahawy' \
  'association_pool_rewards' \
  'budget_surplus_tahawy_entries'; do
  contains_sql_fragment "$ASSOCIATION_REVIEW_INSERT_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: Association review-hold insert guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done


# 0269: canonical positive TAHAWY Association amounts remain text-backed and exact.
ASSOCIATION_TAHAWY_AMOUNT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_association_reward_tahawy_amount_canonical';")"
printf '%s\n' "$ASSOCIATION_TAHAWY_AMOUNT_GUARD_SQL"
for REQUIRED_SQL in \
  "typeof(NEW.amount_tahawy) <> 'text'" \
  "NEW.amount_tahawy GLOB '*[^0-9]*'" \
  "NEW.amount_tahawy NOT GLOB '*[1-9]*'" \
  "substr(NEW.amount_tahawy, 1, 1) = '0'" \
  'TAHAWY Association amount must be a canonical positive decimal integer'; do
  contains_sql_fragment "$ASSOCIATION_TAHAWY_AMOUNT_GUARD_SQL" "$REQUIRED_SQL" || {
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
  EXACT_PAYER_COLUMN_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM pragma_table_info('$TABLE') WHERE name='$COLUMN';")"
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
  trg_order_quantity_adjustment_exact_tahawy_required_fields \
  trg_order_quantity_adjustment_exact_tahawy_canonical_group_1 \
  trg_order_quantity_adjustment_exact_tahawy_canonical_group_2 \
  trg_order_quantity_adjustment_exact_tahawy_canonical_group_3 \
  trg_order_quantity_adjustment_exact_tahawy_sequence_guard \
  trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard \
  trg_orders_exact_tahawy_payer_arithmetic \
  trg_orders_exact_tahawy_activation_gross_arithmetic \
  trg_commission_pending_vault_exact_tahawy_arithmetic \
  trg_order_quantity_adjustment_exact_tahawy_arithmetic \
  trg_order_quantity_adjustment_exact_tahawy_conservation \
  trg_order_quantity_adjustment_exact_tahawy_gross_arithmetic; do
  EXACT_PAYER_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EXACT_PAYER_TRIGGER_CHECK"
  printf '%s' "$EXACT_PAYER_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: exact TAHAWY payer trigger $TRIGGER is missing after migrations" >&2
    exit 1
  }
done

# Verify the seven bounded 0396 replacement guards by their effective SQL bodies.
require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_payer_guard \
  "o.commission_payer_tahawy_rule_version IS NOT NULL" \
  "NEW.payer_rule_version IS NOT o.commission_payer_tahawy_rule_version" \
  "NEW.original_payer_commission_total_tahawy IS NOT o.commission_total_tahawy" \
  "NEW.original_payer_buyer_commission_tahawy IS NOT o.buyer_commission_tahawy" \
  "NEW.original_payer_seller_commission_tahawy IS NOT o.seller_commission_tahawy" \
  "NEW.original_payer_buyer_commission_tahawy IS NOT NEW.original_payer_seller_commission_tahawy" \
  "NEW.previous_remaining_payer_buyer_commission_tahawy IS NOT NEW.previous_remaining_payer_seller_commission_tahawy" \
  "NEW.remaining_payer_buyer_commission_tahawy IS NOT NEW.remaining_payer_seller_commission_tahawy" \
  "NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NOT NEW.adjustment_cancelled_payer_seller_commission_tahawy" \
  "NEW.cancelled_payer_buyer_commission_tahawy IS NOT NEW.cancelled_payer_seller_commission_tahawy"

require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_required_fields \
  "NEW.payer_rule_version IS NULL" \
  "NEW.original_payer_commission_total_tahawy IS NULL" \
  "NEW.original_payer_buyer_commission_tahawy IS NULL" \
  "NEW.original_payer_seller_commission_tahawy IS NULL" \
  "NEW.previous_remaining_payer_commission_total_tahawy IS NULL" \
  "NEW.previous_remaining_payer_buyer_commission_tahawy IS NULL" \
  "NEW.previous_remaining_payer_seller_commission_tahawy IS NULL" \
  "NEW.remaining_payer_commission_total_tahawy IS NULL" \
  "NEW.remaining_payer_buyer_commission_tahawy IS NULL" \
  "NEW.remaining_payer_seller_commission_tahawy IS NULL" \
  "NEW.adjustment_cancelled_payer_commission_total_tahawy IS NULL" \
  "NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NULL" \
  "NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NULL" \
  "NEW.cancelled_payer_commission_total_tahawy IS NULL" \
  "NEW.cancelled_payer_buyer_commission_tahawy IS NULL" \
  "NEW.cancelled_payer_seller_commission_tahawy IS NULL"

require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_canonical_group_1 \
  "NEW.original_payer_commission_total_tahawy GLOB '*[^0-9]*'" \
  "NEW.original_payer_buyer_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.original_payer_seller_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.previous_remaining_payer_commission_total_tahawy GLOB '*[^0-9]*'" \
  "NEW.previous_remaining_payer_buyer_commission_tahawy GLOB '*[^0-9]*'"

require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_canonical_group_2 \
  "NEW.previous_remaining_payer_seller_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.remaining_payer_commission_total_tahawy GLOB '*[^0-9]*'" \
  "NEW.remaining_payer_buyer_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.remaining_payer_seller_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.adjustment_cancelled_payer_commission_total_tahawy GLOB '*[^0-9]*'"

require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_canonical_group_3 \
  "NEW.adjustment_cancelled_payer_buyer_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.adjustment_cancelled_payer_seller_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.cancelled_payer_commission_total_tahawy GLOB '*[^0-9]*'" \
  "NEW.cancelled_payer_buyer_commission_tahawy GLOB '*[^0-9]*'" \
  "NEW.cancelled_payer_seller_commission_tahawy GLOB '*[^0-9]*'"

require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_sequence_guard \
  "NEW.sequence_number=1" \
  "previous.sequence_number=NEW.sequence_number-1" \
  "previous.remaining_payer_commission_total_tahawy IS NEW.previous_remaining_payer_commission_total_tahawy" \
  "previous.remaining_payer_buyer_commission_tahawy IS NEW.previous_remaining_payer_buyer_commission_tahawy" \
  "previous.remaining_payer_seller_commission_tahawy IS NEW.previous_remaining_payer_seller_commission_tahawy"

require_trigger_sql_fragments trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard \
  "o.commission_payer_tahawy_rule_version IS NULL" \
  "NEW.payer_rule_version IS NOT NULL" \
  "NEW.original_payer_commission_total_tahawy IS NOT NULL" \
  "NEW.remaining_payer_commission_total_tahawy IS NOT NULL" \
  "NEW.cancelled_payer_seller_commission_tahawy IS NOT NULL"

ORDERS_EXACT_PAYER_INSERT_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_require_exact_tahawy_payer_snapshot';")"
for REQUIRED_SQL in \
  'commission-payer-v3-equal-125bp-tahawy' \
  'NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy' \
  "budget_surplus_remainder_tahawy IS NOT '0'" \
  'commission_payer_tahawy_snapshot_sha256' \
  "json_each(NEW.commission_payer_tahawy_snapshot_json))<>14"; do
  contains_sql_fragment "$ORDERS_EXACT_PAYER_INSERT_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: exact order payer snapshot guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

PENDING_EXACT_PAYER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot';")"
for REQUIRED_SQL in \
  'o.commission_payer_tahawy_rule_version' \
  'NEW.payer_snapshot_sha256 IS o.commission_payer_tahawy_snapshot_sha256' \
  'NEW.effective_payer_snapshot_sha256 IS NOT NULL' \
  "NEW.effective_payer_budget_surplus_remainder_tahawy IS '0'" \
  'effectiveCommissionPayerTahawySnapshotSha256'; do
  contains_sql_fragment "$PENDING_EXACT_PAYER_SQL" "$REQUIRED_SQL" || {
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
  BODY="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$BODY"
  while [[ -n "$REMAINING" ]]; do
    REQUIRED_SQL="${REMAINING%%|*}"
    if [[ "$REMAINING" == *'|'* ]]; then
      REMAINING="${REMAINING#*|}"
    else
      REMAINING=""
    fi
    contains_sql_fragment "$BODY" "$REQUIRED_SQL" || {
      echo "D1 smoke check failed: exact TAHAWY arithmetic/conservation trigger $TRIGGER is missing $REQUIRED_SQL" >&2
      exit 1
    }
  done
done

ACTIVATION_TAHAWY_GROSS_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_exact_tahawy_activation_gross_arithmetic';")"
for REQUIRED_SQL in \
  'OLD.commission_snapshot_required=0' \
  'NEW.commission_snapshot_required=1' \
  'NEW.commission_basis_minor' \
  'NEW.commission_payer_tahawy_rule_version' \
  "NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-v3-equal-125bp-tahawy'" \
  'NEW.buyer_commission_tahawy' \
  'NEW.commission_total_tahawy' \
  '1250000+carry'; do
  contains_sql_fragment "$ACTIVATION_TAHAWY_GROSS_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: exact TAHAWY activation gross guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

ADJUSTMENT_TAHAWY_GROSS_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_order_quantity_adjustment_exact_tahawy_gross_arithmetic';")"
for REQUIRED_SQL in \
  'NEW.remaining_gross_minor' \
  'NEW.remaining_payer_buyer_commission_tahawy' \
  'NEW.adjustment_cancelled_gross_minor' \
  'NEW.adjustment_cancelled_payer_buyer_commission_tahawy' \
  '1250000+carry'; do
  contains_sql_fragment "$ADJUSTMENT_TAHAWY_GROSS_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: exact TAHAWY adjustment gross binding is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

LEDGER_PAYER_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_commission_ledger_capture_vault';")"
for REQUIRED_SQL in 'WHERE NEW.payer_commission_tahawy_rule_version IS NULL' 'commission_ledger_entries' 'commission-buyer-payer:' 'commission-seller-payer:'; do
  contains_sql_fragment "$LEDGER_PAYER_TRIGGER_SQL" "$REQUIRED_SQL" || {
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
  ORDER_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ORDER_GUARD_CHECK"
  printf '%s' "$ORDER_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: allocation-dependent order guard $TRIGGER is missing after migrations" >&2
    exit 1
  }
done

# 0277 merchant-gross snapshot immutability, including the one-time safe
# initialization window for legacy orders that have no commission allocation.
MERCHANT_GROSS_TRIGGER_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_orders_merchant_gross_snapshot_immutable';")"
for REQUIRED_SQL in \
  'OLD.commission_snapshot_required=0' \
  'OLD.commission_basis_minor=0' \
  'NEW.commission_basis_minor=OLD.total_minor' \
  'NOT EXISTS' \
  'FROM commission_allocations allocation'; do
  contains_sql_fragment "$MERCHANT_GROSS_TRIGGER_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: legacy-safe merchant gross immutability exception is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# Exact snapshotless-state and split-trigger assertions are performed above against the final D1 schema.

# Issue #209 excludes both order transaction principals from Association rewards.
# Verify all four database-boundary guards survive the real D1 migration replay.
for TRIGGER in \
  trg_association_pool_rewards_exclude_transaction_principals_insert \
  trg_association_pool_rewards_exclude_transaction_principals_update \
  trg_association_reward_tahawy_exclude_transaction_principals_insert \
  trg_association_reward_tahawy_exclude_transaction_principals_update; do
  ASSOCIATION_PRINCIPAL_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ASSOCIATION_PRINCIPAL_GUARD_CHECK"
  printf '%s' "$ASSOCIATION_PRINCIPAL_GUARD_CHECK" | grep -Fq "$TRIGGER" || {    echo "D1 smoke check failed: Association transaction-principal guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Simulate an already-migrated database receiving the previously unseen 0218_z
# file after 0335. Its bridge must be temporary: 0336 must restore the final
# guards before the D1 smoke check below accepts the schema.
d1_execute "$DATABASE" --local --config "$CONFIG" --file migrations/0218_z_retire_oversized_agent_effect_attempt_context_guard.sql
refresh_schema_objects
LATE_ATTEMPT_BRIDGE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_context_guard';")"
printf '%s\n' "$LATE_ATTEMPT_BRIDGE_CHECK"
printf '%s' "$LATE_ATTEMPT_BRIDGE_CHECK" | grep -Fq 'trg_agent_effect_attempt_context_guard' || {
  echo "D1 replay check failed: simulated late 0218_z application did not install its temporary bridge" >&2
  exit 1
}
d1_execute "$DATABASE" --local --config "$CONFIG" --file migrations/0336_reassert_agent_effect_attempt_context_guards_after_legacy_bridge.sql
# The 0218_z simulation and 0336 repair mutate sqlite_schema; refresh the
# object-name snapshot before validating the final post-bridge guard set.
refresh_schema_objects

# 0331/0335/0336: execution-attempt authorization is split into D1-depth-bounded
# guards. The temporary fail-closed bridge must be absent only after all
# eight exact context guards and both approval-class guards are installed.
for TRIGGER in \
  trg_agent_effect_attempt_status_time_guard \
  trg_agent_effect_attempt_effect_identity_guard \
  trg_agent_effect_attempt_task_context_guard \
  trg_agent_effect_attempt_lease_context_guard \
  trg_agent_effect_attempt_dispatch_context_guard \
  trg_agent_effect_attempt_workload_context_guard \
  trg_agent_effect_attempt_capability_context_guard \
  trg_agent_effect_attempt_policy_context_guard \
  trg_agent_effect_attempt_no_approval_guard \
  trg_agent_effect_attempt_approval_guard; do
  ATTEMPT_GUARD_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ATTEMPT_GUARD_CHECK"
  printf '%s' "$ATTEMPT_GUARD_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: execution-attempt guard $TRIGGER is missing" >&2
    exit 1
  }
done

ATTEMPT_BRIDGE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_context_guard';")"
if printf '%s' "$ATTEMPT_BRIDGE_CHECK" | grep -Fq 'trg_agent_effect_attempt_context_guard'; then
  echo "D1 smoke check failed: fail-closed execution-attempt bridge remains after bounded guards" >&2
  exit 1
fi

ATTEMPT_POLICY_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_agent_effect_attempt_policy_context_guard';")"
for REQUIRED_SQL in \
  "p.decision='allow'" \
  'p.grant_id=e.grant_id' \
  'p.tenant_id=t.tenant_id' \
  'p.capability_id=t.required_capability_id' \
  'p.resource_type=e.resource_type' \
  'p.resource_id=e.resource_id' \
  'p.operation=e.operation' \
  'p.policy_version=e.policy_version'; do
  contains_sql_fragment "$ATTEMPT_POLICY_GUARD_SQL" "$REQUIRED_SQL" || {
    echo "D1 smoke check failed: execution-attempt policy guard is missing $REQUIRED_SQL" >&2
    exit 1
  }
done

# 0347/0348/0350/0354/0355/0356: guest-order claim evidence is one-way; expired and
# exhausted challenges can be superseded after cooldown; failed delivery and opaque request tokens have distinct append-only state.
GUEST_CLAIM_SUPERSESSION_COLUMN_COUNT="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT COUNT(*) FROM pragma_table_info('guest_order_claim_challenges') WHERE name='superseded_at';")"
printf '%s\n' "$GUEST_CLAIM_SUPERSESSION_COLUMN_COUNT"
printf '%s' "$GUEST_CLAIM_SUPERSESSION_COLUMN_COUNT" | grep -Fq '1' || {
  echo "D1 smoke check failed: guest claim superseded_at state column is missing" >&2
  exit 1
}
GUEST_CLAIM_DELIVERY_FAILURE_COLUMN_COUNT="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT COUNT(*) FROM pragma_table_info('guest_order_claim_challenges') WHERE name='delivery_failed_at';")"
printf '%s\n' "$GUEST_CLAIM_DELIVERY_FAILURE_COLUMN_COUNT"
printf '%s' "$GUEST_CLAIM_DELIVERY_FAILURE_COLUMN_COUNT" | grep -Fq '1' || {
  echo "D1 smoke check failed: guest claim delivery_failed_at state column is missing" >&2
  exit 1
}
GUEST_CLAIM_ACTIVE_INDEX_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_guest_order_claim_one_active_per_order';")"
contains_sql_fragment "$GUEST_CLAIM_ACTIVE_INDEX_SQL" "WHERE consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL" || {
  echo "D1 smoke check failed: active guest claim index does not exclude terminal challenges" >&2
  exit 1
}
for TRIGGER in trg_guest_order_claim_challenge_state trg_guest_order_claim_evidence_insert_guard; do
  GUEST_CLAIM_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$GUEST_CLAIM_TRIGGER_CHECK"
  printf '%s' "$GUEST_CLAIM_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: guest claim guard $TRIGGER is missing" >&2
    exit 1
  }
done
GUEST_CLAIM_STATE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_guest_order_claim_challenge_state';")"
contains_sql_fragment "$GUEST_CLAIM_STATE_GUARD_SQL" "OLD.attempts<5" || {
  echo "D1 smoke check failed: exhausted guest claim challenge can still be consumed" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_STATE_GUARD_SQL" "OLD.expires_at>datetime('now')" || {
  echo "D1 smoke check failed: expired guest claim challenge can still advance attempts" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_STATE_GUARD_SQL" "NEW.consumed_at<OLD.expires_at" || {
  echo "D1 smoke check failed: expired guest claim challenge can still be consumed" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_STATE_GUARD_SQL" "NEW.consumed_at<=datetime('now')" || {
  echo "D1 smoke check failed: future-dated guest claim consumption is not blocked" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_STATE_GUARD_SQL" "NEW.superseded_at>=OLD.resend_after" || {
  echo "D1 smoke check failed: guest claim supersession is not bound to resend cooldown" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_STATE_GUARD_SQL" "NEW.superseded_at<=datetime('now')" || {
  echo "D1 smoke check failed: future-dated guest claim supersession is not blocked" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_STATE_GUARD_SQL" "NEW.delivery_failed_at<=datetime('now')" || {
  echo "D1 smoke check failed: future-dated guest claim delivery failure is not blocked" >&2
  exit 1
}
GUEST_CLAIM_EVIDENCE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_guest_order_claim_evidence_insert_guard';")"
contains_sql_fragment "$GUEST_CLAIM_EVIDENCE_GUARD_SQL" "c.attempts<5" || {
  echo "D1 smoke check failed: exhausted guest claim challenge can still produce evidence" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_EVIDENCE_GUARD_SQL" "c.superseded_at IS NULL" || {
  echo "D1 smoke check failed: superseded guest claim challenge can still produce evidence" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_EVIDENCE_GUARD_SQL" "c.delivery_failed_at IS NULL" || {
  echo "D1 smoke check failed: delivery-failed guest claim challenge can still produce evidence" >&2
  exit 1
}
GUEST_CLAIM_TOKEN_TABLE_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='guest_order_claim_challenge_tokens';")"
printf '%s\n' "$GUEST_CLAIM_TOKEN_TABLE_CHECK"
printf '%s' "$GUEST_CLAIM_TOKEN_TABLE_CHECK" | grep -Fq 'guest_order_claim_challenge_tokens' || {
  echo "D1 smoke check failed: opaque guest claim request-token table is missing" >&2
  exit 1
}
GUEST_CLAIM_TOKEN_INDEX_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_guest_order_claim_challenge_tokens_challenge_created';")"
contains_sql_fragment "$GUEST_CLAIM_TOKEN_INDEX_SQL" "ON guest_order_claim_challenge_tokens(challenge_id,created_at DESC)" || {
  echo "D1 smoke check failed: opaque guest claim request-token index is missing or changed" >&2
  exit 1
}
for TRIGGER in trg_guest_order_claim_challenge_token_insert_guard trg_guest_order_claim_challenge_token_no_update trg_guest_order_claim_challenge_token_no_delete; do
  GUEST_CLAIM_TOKEN_TRIGGER_CHECK="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$GUEST_CLAIM_TOKEN_TRIGGER_CHECK"
  printf '%s' "$GUEST_CLAIM_TOKEN_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: opaque guest claim request-token guard $TRIGGER is missing" >&2
    exit 1
  }
done
GUEST_CLAIM_TOKEN_INSERT_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_guest_order_claim_challenge_token_insert_guard';")"
contains_sql_fragment "$GUEST_CLAIM_TOKEN_INSERT_GUARD_SQL" "c.delivery_failed_at IS NULL" || {
  echo "D1 smoke check failed: opaque token can be issued for a delivery-failed challenge" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_TOKEN_INSERT_GUARD_SQL" "c.requested_by_user_id=NEW.requested_by_user_id" || {
  echo "D1 smoke check failed: opaque token is not bound to its requesting customer" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_TOKEN_INSERT_GUARD_SQL" "c.expires_at>datetime('now')" || {
  echo "D1 smoke check failed: opaque token can be issued for an expired challenge" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_TOKEN_INSERT_GUARD_SQL" "c.attempts<5" || {
  echo "D1 smoke check failed: opaque token can be issued for an exhausted challenge" >&2
  exit 1
}

GUEST_CLAIM_DELIVERY_CONFIRMATION_COLUMN_COUNT="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT COUNT(*) FROM pragma_table_info('guest_order_claim_challenges') WHERE name='delivery_confirmed_at';")"
printf '%s\n' "$GUEST_CLAIM_DELIVERY_CONFIRMATION_COLUMN_COUNT"
printf '%s' "$GUEST_CLAIM_DELIVERY_CONFIRMATION_COLUMN_COUNT" | grep -Fq '1' || {
  echo "D1 smoke check failed: guest claim provider-confirmed delivery state is missing" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_TOKEN_INSERT_GUARD_SQL" "c.delivery_confirmed_at IS NOT NULL" || {
  echo "D1 smoke check failed: opaque request token is not bound to provider-confirmed delivery" >&2
  exit 1
}
GUEST_CLAIM_DELIVERY_STATE_GUARD_SQL="$(d1_execute "$DATABASE" --local --config "$CONFIG" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_guest_order_claim_challenge_state';")"
contains_sql_fragment "$GUEST_CLAIM_DELIVERY_STATE_GUARD_SQL" "NEW.delivery_confirmed_at>=OLD.created_at" || {
  echo "D1 smoke check failed: provider delivery confirmation lacks a creation-time lower bound" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_DELIVERY_STATE_GUARD_SQL" "NEW.delivery_confirmed_at<=datetime('now')" || {
  echo "D1 smoke check failed: provider delivery confirmation can be future-dated" >&2
  exit 1
}

contains_sql_fragment "$GUEST_CLAIM_DELIVERY_STATE_GUARD_SQL" "OLD.delivery_confirmed_at IS NOT NULL OR EXISTS (SELECT 1 FROM guest_order_claim_challenge_tokens" || {
  echo "D1 smoke check failed: legacy pre-0357 guest claim tokens cannot complete verification" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_DELIVERY_STATE_GUARD_SQL" "t.requested_by_user_id=OLD.requested_by_user_id" || {
  echo "D1 smoke check failed: legacy guest claim token compatibility is not requester-bound" >&2
  exit 1
}
GUEST_CLAIM_SOURCE="$(cat src/lib/api/guest-order-claim.functions.ts)"
contains_sql_fragment "$GUEST_CLAIM_SOURCE" "const GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY = false" || {
  echo "D1 smoke check failed: guest OTP delivery was enabled without a reviewed provider receipt contract" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_SOURCE" "function requestAcknowledged(requestToken?: string)" || {
  echo "D1 smoke check failed: generic guest claim acknowledgements can still mint fake request tokens" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_SOURCE" "...(requestToken ? { requestToken } : {})" || {
  echo "D1 smoke check failed: guest claim request tokens are not conditional on a persisted challenge" >&2
  exit 1
}
contains_sql_fragment "$GUEST_CLAIM_SOURCE" "'guest_claim_guard'" || {
  echo "D1 smoke check failed: guest claim verification has no transactional identity-link rollback sentinel" >&2
  exit 1
}

# Covers 0316/0329 snapshotless zero-sentinel state, 0332 closed-gate basis immutability, 0339 split activation checks, 0341 destination tie rank, 0342 exact TAHAWY cancellation gross, 0343/0344 exact TAHAWY activation gross/version enforcement, 0347/0348 guest claim exhaustion, 0349 non-allocating payer projections, 0350 challenge expiry, 0351 legacy partial-cancellation projection compatibility, and 0352 pending-vault non-allocating remainder rebuild, 0353 partial-cancellation projection bounds, and 0354 guest-claim supersession, 0355 distinct delivery-failure state, 0356 opaque request tokens, 0357 delivery-confirmation state guard (runtime provider contract remains hard-disabled), and 0358 legacy-token verification compatibility, plus 0361 database-level verified-claim fulfillment guards, 0362 origin-listing immutability during an open stockout referral episode, 0390 exact route-to-episode binding and restock lifecycle, 0392 exact-episode origin locks, and 0393 terminal-hide authorization scoped to the exact open episode with unbound legacy routes remaining fail-closed, 0394 episode provenance guards plus lifetime-per-listing route-attempt guards, 0397 open-episode restoration, 0398 canonical-identity fulfilled-sales eligibility, and active currency-version checks across route discovery, creation, and journey traversal.
echo "Running focused D1-depth migration regression tests..."
bun test \
  tests/agent-mission-cancellation-fail-closed-contract.test.ts \
  tests/agent-mission-cancellation-request-read-contract.test.ts \
  tests/agent-mission-read-model-d1-contract.test.ts \
  tests/agent-scheduled-mission-recovery-read-contract.test.ts \
  tests/agent-mission-aggregate-reconciliation-queue-migration.test.ts \
  tests/agent-mission-aggregate-reconciliation-queue.test.ts \
  tests/agent-task-read-fail-closed-contract.test.ts \
  tests/agent-approval-d1-migration-depth.test.ts \
  tests/agent-approval-full-lifetime-guards.test.ts \
  tests/d1-focused-runner-inventory.test.ts \
  tests/agent-cancellation-finalization-d1-migration.test.ts \
  tests/agent-effect-attempt-insert-guard-depth.test.ts \
  tests/agent-no-approval-authorization-d1-guards.test.ts \
  tests/no-approval-authorization-authority-snapshot-migration.test.ts \
  tests/snapshotless-order-partial-cancellation.sqlite.test.ts \
  tests/partial-cancellation-zero-sentinel-guard.test.ts \
  tests/commission-default-closed-launch-gate.sqlite.test.ts \
  tests/commission-gate-activation-floor-projection.sqlite.test.ts \
  tests/buyer-paid-commission-order-snapshot-migration.test.ts \
  tests/commission-payer-tahawy-sqlite.test.ts \
  tests/commission-payer-tahawy-adjustment-gross-arithmetic.sqlite.test.ts \
  tests/commission-payer-tahawy-activation-gross-arithmetic.sqlite.test.ts \
  tests/commission-destination-snapshot-migration.test.ts \
  tests/commission-allocation-destination-policy-snapshot.test.ts \
  tests/commission-canonical-ledger-destination-source-digest.test.ts \
  tests/commission-pending-vault-contract.test.ts \
  tests/append-only-core-ledger-replace-guard.test.ts \
  tests/append-only-legacy-referral-replace-guard.test.ts \
  tests/append-only-pending-commission-replace-guard.test.ts \
  tests/referral-v4-tahawy-pending-persistence.sqlite.test.ts \
  tests/budget-surplus-correction-reconciliation-contract.test.ts \
  tests/budget-surplus-canonical-ledger-read.test.ts \
  tests/tahawy-compensation-api-boundary.test.ts \
  tests/owner-policy-settings.test.ts \
  tests/referral-settlement-read-envelope-contract.test.ts \
  tests/inventory-restock-fail-closed-contract.test.ts \
  tests/identity-and-product-d1-envelope-contract.test.ts \
  tests/user-account-replace-guard.sqlite.test.ts \
  tests/public-platform-stats-read-envelope.test.ts \
  tests/notification-rpc-fail-closed-contract.test.ts \
  tests/server-function-same-origin-contract.test.ts \
  tests/http-rpc-transport-coverage.test.ts \
  tests/private-api-cache-contract.test.ts \
  tests/guest-order-claim-contract.test.ts \
  tests/guest-order-contact-email-contract.test.ts \
  tests/guest-order-fulfillment-claim-gate.sqlite.test.ts \
  tests/legacy-shared-payer-projection-cancellation.sqlite.test.ts \
  tests/partial-order-cancellation.test.ts \
  tests/partial-cancellation-replace-guard.sqlite.test.ts \
  tests/customer-order-cancellation-boundary.test.ts \
  tests/customer-order-history-boundary.test.ts \
  tests/merchant-dashboard-attribution.test.ts \
  tests/order-product-snapshot-replace-guard.sqlite.test.ts \
  tests/product-global-replace-guard.sqlite.test.ts \
  tests/order-placement-idempotency.test.ts \
  tests/order-fulfillment-reconciliation-contract.test.ts \
  tests/stockout-route-d1-result-envelope-contract.test.ts \
  tests/stockout-origin-listing-lock.test.ts \
  tests/stockout-origin-listing-terminal-lock.test.ts \
  tests/merchant-product-stockout-episodes-migration.test.ts \
  tests/stockout-referral-routes-migration.test.ts \
  tests/stockout-route-currency-registry-guards.test.ts \
  tests/stockout-route-creation-lease.test.ts \
  tests/stockout-route-candidate-lifetime-cap.test.ts \
  tests/pending-horizontal-eligibility-closed-episode.test.ts \
  tests/stockout-terminal-hide-episode-scope.test.ts

echo "PASS: D1 bounded execution guards, no-approval authorization grant/policy snapshots and exact-effect insert guard, exact snapshotless cancellation states, 50/10/20/20 destination weights, exact TAHAWY order/cancellation/activation arithmetic, non-allocating partial-cancellation projections, guest-claim supersession, delivery-failure, opaque request-token, and database-level verified-claim fulfillment guards, and stockout episode/restock lifecycle, route-to-episode binding, active currency-version checks, origin-listing locks, exact-episode terminal-hide isolation, migration 0395 route-eligibility/terminal-hide guards, migration 0397 open-episode restoration, migration 0398 canonical-identity fulfilled-sales eligibility, and all seven bounded migration 0396 partial-cancellation TAHAWY payer guards are installed."
