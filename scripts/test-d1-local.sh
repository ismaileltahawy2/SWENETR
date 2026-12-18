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
    "$WRANGLER" d1 execute "$database" "${args[@]}" --persist-to "$PERSIST"
    return $?
  fi
  "$WRANGLER" d1 execute "$database" "${args[@]}" --persist-to "$PERSIST"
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
WRANGLER="$PROJECT_ROOT/node_modules/.bin/wrangler"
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
[[ -x "$WRANGLER" ]] || { echo "Pinned project Wrangler executable is missing: $WRANGLER" >&2; exit 1; }

# Fail closed if this harness is changed to point at a non-test database.
test -f "$CONFIG" || { echo "Missing local D1 test config: $CONFIG" >&2; exit 1; }
grep -Fq '"name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected Wrangler test config name" >&2; exit 1; }
grep -Fq '"database_name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected D1 test database name" >&2; exit 1; }
grep -Fq '"database_id": "00000000-0000-0000-0000-000000000000"' "$CONFIG" || { echo "D1 test config must use the local-only placeholder ID" >&2; exit 1; }
grep -Fq '"migrations_dir": "migrations"' "$CONFIG" || { echo "Unexpected D1 migrations directory" >&2; exit 1; }

# This harness intentionally always uses Wrangler's local D1 emulator.
# Never remove --local, add --remote, or add a remote database identifier here.
WRANGLER_COMMAND='"$WRANGLER" d1 '
if grep -F "$WRANGLER_COMMAND" "$0" | grep -v "WRANGLER_COMMAND=" | grep -Fv 'd1 execute "$database"' | grep -Ev -- '--local'; then
  echo "Every Wrangler D1 command in this harness must include --local" >&2
  exit 1
fi
if grep -F "$WRANGLER_COMMAND" "$0" | grep -v "WRANGLER_COMMAND=" | grep -Eq -- '--remote|--preview'; then
  echo "Unsafe remote/preview flag found in a Wrangler D1 command" >&2
  exit 1
fi

# Wrangler skips the confirmation prompt in non-interactive CI; --yes is not a supported flag.
"$WRANGLER" d1 migrations apply "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST"
# A second application must be a no-op; Wrangler's migration ledger should prevent reruns.
"$WRANGLER" d1 migrations apply "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST"
MIGRATION_STATUS="$("$WRANGLER" d1 migrations list "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST")"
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
  raw_snapshot="$("$WRANGLER" d1 execute "$DATABASE" --local --config "$CONFIG" --persist-to "$PERSIST" --command "SELECT json_group_array(json_object('type',type,'name',name,'sql',sql)) AS schema_objects_json FROM sqlite_master WHERE name IS NOT NULL AND type IN ('table','view','trigger','index');")"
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
  trg_commission_pending_vault_quantity_adjustment_snapshot_guard \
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

# Verify the effective SQL body of every split 0396 guard, not just its name.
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
  tests/agent-approval-d1-migration-depth.test.ts \
  tests/agent-cancellation-finalization-d1-migration.test.ts \
  tests/agent-effect-attempt-insert-guard-depth.test.ts \
  tests/agent-no-approval-authorization-d1-guards.test.ts \
  tests/snapshotless-order-partial-cancellation.sqlite.test.ts \
  tests/partial-cancellation-zero-sentinel-guard.test.ts \
  tests/commission-default-closed-launch-gate.sqlite.test.ts \
  tests/buyer-paid-commission-order-snapshot-migration.test.ts \
  tests/commission-payer-tahawy-sqlite.test.ts \
  tests/commission-payer-tahawy-adjustment-gross-arithmetic.sqlite.test.ts \
  tests/commission-payer-tahawy-activation-gross-arithmetic.sqlite.test.ts \
  tests/commission-destination-snapshot-migration.test.ts \
  tests/commission-allocation-destination-policy-snapshot.test.ts \
  tests/commission-pending-vault-contract.test.ts \
  tests/budget-surplus-correction-reconciliation-contract.test.ts \
  tests/budget-surplus-canonical-ledger-read.test.ts \
  tests/tahawy-compensation-api-boundary.test.ts \
  tests/owner-policy-settings.test.ts \
  tests/referral-settlement-read-envelope-contract.test.ts \
  tests/inventory-restock-fail-closed-contract.test.ts \
  tests/identity-and-product-d1-envelope-contract.test.ts \
  tests/public-platform-stats-read-envelope.test.ts \
  tests/notification-rpc-fail-closed-contract.test.ts \
  tests/guest-order-claim-contract.test.ts \
  tests/guest-order-fulfillment-claim-gate.sqlite.test.ts \
  tests/legacy-shared-payer-projection-cancellation.sqlite.test.ts \
  tests/partial-order-cancellation.test.ts \
  tests/customer-order-cancellation-boundary.test.ts \
  tests/customer-order-history-boundary.test.ts \
  tests/merchant-dashboard-attribution.test.ts \
  tests/order-placement-idempotency.test.ts \
  tests/order-fulfillment-reconciliation-contract.test.ts \
  tests/stockout-route-d1-result-envelope-contract.test.ts \
  tests/stockout-origin-listing-lock.test.ts \
  tests/merchant-product-stockout-episodes-migration.test.ts \
  tests/stockout-referral-routes-migration.test.ts \
  tests/stockout-route-currency-registry-guards.test.ts \
  tests/stockout-terminal-hide-episode-scope.test.ts

echo "PASS: D1 bounded execution guards, exact snapshotless cancellation states, 50/10/20/20 destination weights, exact TAHAWY order/cancellation/activation arithmetic, non-allocating partial-cancellation projections, guest-claim supersession, delivery-failure, opaque request-token, and database-level verified-claim fulfillment guards, and stockout episode/restock lifecycle, route-to-episode binding, active currency-version checks, origin-listing locks, exact-episode terminal-hide isolation, migration 0395 route-eligibility/terminal-hide guards, migration 0397 open-episode restoration, migration 0398 canonical-identity fulfilled-sales eligibility, and all seven bounded migration 0396 partial-cancellation TAHAWY payer guards are installed."