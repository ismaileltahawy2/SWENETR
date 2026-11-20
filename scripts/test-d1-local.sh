#!/usr/bin/env bash
set -euo pipefail

CONFIG="wrangler.d1-test.jsonc"
DATABASE="swenetr-d1-test-only"

# Each invocation owns a fresh local D1 persistence directory. This guarantees
# the first apply is a clean replay and prevents stale developer state leaking
# into the migration test. The trap removes only the directory created here.
D1_PERSIST_DIR="$(mktemp -d "${TMPDIR:-/tmp}/swenetr-d1-test.XXXXXX")"
trap 'rm -rf -- "$D1_PERSIST_DIR"' EXIT

wrangler_d1() {
  local group="$1"
  local command="$2"
  local database="$3"
  shift 3
  bun run wrangler d1 "$group" "$command" "$database" --local --persist-to "$D1_PERSIST_DIR" --config "$CONFIG" "$@"
}

# Fail closed if this harness is changed to point at a non-test database.
test -f "$CONFIG" || { echo "Missing local D1 test config: $CONFIG" >&2; exit 1; }
grep -Fq '"name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected Wrangler test config name" >&2; exit 1; }
grep -Fq '"database_name": "swenetr-d1-test-only"' "$CONFIG" || { echo "Unexpected D1 test database name" >&2; exit 1; }
grep -Fq '"database_id": "00000000-0000-0000-0000-000000000000"' "$CONFIG" || { echo "D1 test config must use the local-only placeholder ID" >&2; exit 1; }
grep -Fq '"migrations_dir": "migrations"' "$CONFIG" || { echo "Unexpected D1 migrations directory" >&2; exit 1; }

# This harness intentionally always uses Wrangler's local D1 emulator.
# Never remove --local, add --remote, or add a remote database identifier here.
D1_PATTERN='bun run wrangler d1 '
D1_COMMANDS="$(grep -F "$D1_PATTERN" "$0" | grep -v 'D1_PATTERN=' || true)"
test -n "$D1_COMMANDS" || { echo "No Wrangler D1 commands found to validate" >&2; exit 1; }
if printf '%s\n' "$D1_COMMANDS" | grep -Ev -- '--local'; then
  echo "Every Wrangler D1 command in this harness must include --local" >&2
  exit 1
fi
if printf '%s\n' "$D1_COMMANDS" | grep -Eq -- '--remote|--preview'; then
  echo "Unsafe remote/preview flag found in a Wrangler D1 command" >&2
  exit 1
fi
if ! printf '%s\n' "$D1_COMMANDS" | grep -Fq -- '--persist-to "$D1_PERSIST_DIR"'; then
  echo "Every Wrangler D1 command must use this run's isolated persistence directory" >&2
  exit 1
fi
if ! printf '%s\n' "$D1_COMMANDS" | grep -Fq -- '--config "$CONFIG"'; then
  echo "Every Wrangler D1 command must use the validated test-only config" >&2
  exit 1
fi

# Wrangler skips the confirmation prompt in non-interactive CI; --yes is not a supported flag.
wrangler_d1 migrations apply "$DATABASE"
# A second application must be a no-op; Wrangler's migration ledger should prevent reruns.
wrangler_d1 migrations apply "$DATABASE"
wrangler_d1 migrations list "$DATABASE"

# Verify Wrangler's actual local migration ledger contains every checked-in SQL migration.
# This catches a migration file that exists in the repository but was skipped by the runner.
MIGRATION_LEDGER="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM d1_migrations ORDER BY name;")"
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

# Smoke-check the migrated schema itself, not only Wrangler's migration ledger.
# Keep all execution local and bound to the test-only config above.
ORDER_COLUMNS="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('orders') WHERE name IN ('commission_basis_minor','customer_user_id');")"
printf '%s\n' "$ORDER_COLUMNS"
printf '%s' "$ORDER_COLUMNS" | grep -Fq 'commission_basis_minor' || {
  echo "D1 smoke check failed: orders.commission_basis_minor is missing after migrations" >&2
  exit 1
}

printf '%s' "$ORDER_COLUMNS" | grep -Fq 'customer_user_id' || {
  echo "D1 smoke check failed: orders.customer_user_id is missing after migrations" >&2
  exit 1
}

GUARD_NAME="trg_commission_allocation_matches_accepted_order"
GUARD_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_commission_allocation_matches_accepted_order';")"
printf '%s\n' "$GUARD_CHECK"
printf '%s' "$GUARD_CHECK" | grep -Fq "$GUARD_NAME" || {
  echo "D1 smoke check failed: commission allocation guard is missing after migrations" >&2
  exit 1
}


# Commission-policy schema smoke checks. These run only against the local test D1.
for COLUMN in referral_tree_share_minor transaction_referral_share_minor commission_tahawy project_share_tahawy referral_tree_share_tahawy transaction_referral_share_tahawy association_share_tahawy tahawy_rule_version commission_rate_basis_points commission_rate_version; do
  COLUMN_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('commission_allocations') WHERE name='$COLUMN';")"
  printf '%s\n' "$COLUMN_CHECK"
  printf '%s' "$COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: commission_allocations.$COLUMN is missing" >&2
    exit 1
  }
done

for TABLE in referral_tree_rewards transaction_referral_rewards referral_tree_edges user_referral_codes budget_surplus_entries commission_component_accruals budget_surplus_tahawy_entries association_reward_tahawy association_pool_rewards; do
  TABLE_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$TABLE_CHECK"
  printf '%s' "$TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: required commission table $TABLE is missing" >&2
    exit 1
  }
done

# Source-time precision columns are nullable for historical compatibility; new claim
# eligibility is enforced by the source/claim triggers and application readback.
for TABLE in products orders; do
  ORDER_PRECISION_COLUMN_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('$TABLE') WHERE name='currency_minor_digits' AND notnull=0;")"
  printf '%s\n' "$ORDER_PRECISION_COLUMN_CHECK"
  printf '%s' "$ORDER_PRECISION_COLUMN_CHECK" | grep -Fq 'currency_minor_digits' || {
    echo "D1 smoke check failed: $TABLE.currency_minor_digits is missing or not nullable for unproven currencies" >&2
    exit 1
  }
done

for TRIGGER in trg_product_currency_precision_immutable trg_product_egp_precision_snapshot_on_insert trg_order_precision_matches_product_on_insert trg_order_currency_precision_immutable; do
  ORDER_PRECISION_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$ORDER_PRECISION_TRIGGER_CHECK"
  printf '%s' "$ORDER_PRECISION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: product/order precision trigger $TRIGGER is missing" >&2
    exit 1
  }
done

for TABLE in association_pool_rewards association_reward_tahawy referral_tree_rewards; do
  PRECISION_COLUMN_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('$TABLE') WHERE name='source_minor_digits' AND notnull=0;")"
  printf '%s\n' "$PRECISION_COLUMN_CHECK"
  printf '%s' "$PRECISION_COLUMN_CHECK" | grep -Fq 'source_minor_digits' || {
    echo "D1 smoke check failed: $TABLE.source_minor_digits is missing or not legacy-nullable" >&2
    exit 1
  }
done

for TRIGGER in trg_association_pool_reward_precision_immutable trg_association_reward_tahawy_precision_immutable trg_referral_tree_reward_precision_immutable; do
  PRECISION_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$PRECISION_TRIGGER_CHECK"
  printf '%s' "$PRECISION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: source precision immutability trigger $TRIGGER is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_commission_allocation_split_rule trg_referral_tree_reward_no_payout_insert trg_transaction_referral_reward_no_payout_insert trg_referral_tree_reward_component_cap trg_transaction_referral_reward_component_cap trg_commission_component_accrual_matches_snapshot trg_budget_surplus_tahawy_currency_matches trg_budget_surplus_association_cap trg_association_reward_pool_cap_update trg_association_reserve_pool_cap_update trg_association_reward_tahawy_eligibility_guard trg_association_reward_eligibility_insert trg_association_reward_tahawy_no_payout_insert trg_user_referral_code_on_user_insert trg_stockout_route_insert_verified_state trg_stockout_route_receiver_must_be_merchant trg_stockout_route_status_requires_both_notifications trg_stockout_route_verified_year_guard trg_stockout_route_chain_product_not_already_routed trg_stockout_route_hop_product_chain_exclusive trg_stockout_route_hop_requires_three_fulfilled_sales; do
  TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$TRIGGER_CHECK"
  printf '%s' "$TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: required commission guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Owner policy persistence smoke checks. The project-share exception must start disabled,
# and every setting update must be paired with an append-only audit event.
for TABLE in owner_policy_settings owner_policy_audit_events; do
  OWNER_POLICY_TABLE_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$OWNER_POLICY_TABLE_CHECK"
  printf '%s' "$OWNER_POLICY_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: owner policy table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_owner_policy_audit_no_update trg_owner_policy_audit_no_delete trg_owner_policy_setting_requires_audit trg_owner_policy_audit_matches_current_state; do
  OWNER_POLICY_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$OWNER_POLICY_TRIGGER_CHECK"
  printf '%s' "$OWNER_POLICY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: owner policy guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Referral settlement schema smoke checks: verify the actual local D1 migration result,
# including the conservation view and all append-only/commit guards. This does not
# claim that a settlement writer or payout path exists.
for TABLE in stockout_route_chains stockout_route_hops stockout_route_order_snapshots stockout_route_order_snapshot_hops stockout_route_order_fulfillment_evidence commission_referral_settlements commission_reserve_reclassifications referral_tree_reward_path_contributions transaction_referral_reward_route_participants; do
  SETTLEMENT_TABLE_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$SETTLEMENT_TABLE_CHECK"
  printf '%s' "$SETTLEMENT_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: referral settlement table $TABLE is missing" >&2
    exit 1
  }
done

# Verify the append-only tree-path evidence schema exposes every persisted attribution fact.
for COLUMN in settlement_id allocation_id order_id aggregate_reward_id beneficiary_user_id path_kind subject_merchant_id subject_path_key child_user_id depth_from_root weight_numerator amount_minor currency rule_version ordered_edge_ids_json ordered_rule_versions_json path_snapshot_json path_identity idempotency_key; do
  PATH_COLUMN_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('referral_tree_reward_path_contributions') WHERE name='$COLUMN';")"
  printf '%s\n' "$PATH_COLUMN_CHECK"
  printf '%s' "$PATH_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: referral_tree_reward_path_contributions.$COLUMN is missing" >&2
    exit 1
  }
done

SETTLEMENT_VIEW="commission_referral_reserve_balances"
SETTLEMENT_VIEW_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='view' AND name='$SETTLEMENT_VIEW';")"
printf '%s\n' "$SETTLEMENT_VIEW_CHECK"
printf '%s' "$SETTLEMENT_VIEW_CHECK" | grep -Fq "$SETTLEMENT_VIEW" || {
  echo "D1 smoke check failed: referral reserve conservation view is missing" >&2
  exit 1
}

for TRIGGER in trg_commission_allocation_rate_snapshot_matches_fee trg_commission_allocation_rate_snapshot_immutable trg_tahawy_aggregation_claim_requires_held_source trg_commission_referral_settlement_excludes_customer_ancestry trg_referral_tree_rewards_merchant_ancestry_only trg_referral_tree_path_contributions_reject_customer_paths trg_commission_referral_settlement_horizontal_source_beneficiaries_only trg_transaction_referral_reward_target_projection_guard trg_transaction_referral_route_participant_source_guard trg_transaction_referral_route_participants_immutable trg_transaction_referral_route_participants_no_delete trg_transaction_referral_route_participants_commit_guard trg_commission_referral_settlement_source_guard trg_commission_referral_settlement_attribution_snapshot_valid trg_referral_tree_path_contribution_source_guard trg_referral_tree_path_contributions_immutable trg_referral_tree_path_contributions_no_delete trg_commission_referral_settlement_path_contributions_commit_guard trg_commission_reserve_reclassification_valid_insert trg_commission_reserve_reclassifications_immutable trg_commission_reserve_reclassifications_no_delete trg_commission_referral_settlement_commit_guard trg_commission_referral_settlement_facts_immutable trg_commission_referral_settlements_no_delete trg_referral_tree_reward_requires_reclassification trg_transaction_referral_reward_requires_reclassification trg_budget_surplus_referral_requires_reclassification trg_referral_tree_reward_aggregate_share_cap_insert trg_transaction_referral_reward_aggregate_share_cap_insert trg_referral_tree_reward_aggregate_share_cap_update trg_transaction_referral_reward_aggregate_share_cap_update trg_budget_surplus_referral_cap trg_referral_tree_reward_update_requires_reclassification trg_transaction_referral_reward_update_requires_reclassification trg_referral_tree_reward_identity_immutable trg_transaction_referral_reward_identity_immutable trg_commission_referral_settlement_commit_timestamp_canonical trg_commission_referral_settlement_idempotency_key_canonical trg_commission_reserve_reclassification_idempotency_key_canonical; do
  SETTLEMENT_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$SETTLEMENT_TRIGGER_CHECK"
  printf '%s' "$SETTLEMENT_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: referral settlement guard $TRIGGER is missing" >&2
    exit 1
  }
done

OWNER_POLICY_DEFAULT="$(wrangler_d1 execute "$DATABASE" --command "SELECT policy_key||'|'||enabled||'|'||version FROM owner_policy_settings WHERE policy_key='project_share_exception';")"
printf '%s\n' "$OWNER_POLICY_DEFAULT"
printf '%s' "$OWNER_POLICY_DEFAULT" | grep -Fq 'project_share_exception|0|0' || {
  echo "D1 smoke check failed: project-share exception must default to disabled at version zero" >&2
  exit 1
}

# Horizontal referral cap and restock-epoch smoke checks. These checks intentionally
# inspect Wrangler's local D1 emulator after applying the full migration chain;
# they do not contact a remote/production database or claim concurrent-writer behavior.
for TABLE in product_inventory_restock_events stockout_horizontal_entitlements; do
  EPOCH_TABLE_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$EPOCH_TABLE_CHECK"
  printf '%s' "$EPOCH_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: restock/entitlement table $TABLE is missing" >&2
    exit 1
  }
done

for COLUMN in product_id merchant_id actor_user_id canonical_product_id previous_stock quantity_added resulting_stock event_kind restock_epoch idempotency_key; do
  RESTOCK_COLUMN_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('product_inventory_restock_events') WHERE name='$COLUMN';")"
  printf '%s\n' "$RESTOCK_COLUMN_CHECK"
  printf '%s' "$RESTOCK_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: product_inventory_restock_events.$COLUMN is missing" >&2
    exit 1
  }
done

for COLUMN in reward_id allocation_id order_id beneficiary_merchant_id source_product_id canonical_product_id restock_epoch route_id chain_id hop_id order_snapshot_id fulfillment_evidence_id; do
  ENTITLEMENT_COLUMN_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('stockout_horizontal_entitlements') WHERE name='$COLUMN';")"
  printf '%s\n' "$ENTITLEMENT_COLUMN_CHECK"
  printf '%s' "$ENTITLEMENT_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: stockout_horizontal_entitlements.$COLUMN is missing" >&2
    exit 1
  }
done

for INDEX in idx_product_inventory_restock_epoch idx_stockout_horizontal_entitlement_cap; do
  EPOCH_INDEX_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='index' AND name='$INDEX';")"
  printf '%s\n' "$EPOCH_INDEX_CHECK"
  printf '%s' "$EPOCH_INDEX_CHECK" | grep -Fq "$INDEX" || {
    echo "D1 smoke check failed: required restock/entitlement index $INDEX is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_product_inventory_restock_event_valid trg_product_inventory_restock_event_apply trg_product_inventory_restock_event_immutable trg_product_inventory_restock_event_no_delete trg_stockout_route_hop_restock_epoch_valid trg_stockout_route_legacy_restock_epoch_valid trg_stockout_horizontal_entitlement_cap trg_stockout_horizontal_entitlement_immutable trg_stockout_horizontal_entitlement_no_delete trg_transaction_referral_reward_requires_horizontal_entitlement trg_transaction_referral_reward_record_horizontal_entitlement trg_stockout_horizontal_entitlements_no_replace trg_commission_referral_settlement_beneficiary_cohort_valid; do
  EPOCH_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$EPOCH_TRIGGER_CHECK"
  printf '%s' "$EPOCH_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: restock/entitlement guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Verify the route and legacy compatibility records both carry the nullable
# epoch snapshot. NULL is retained for historical, non-attributable records.
for TABLE in stockout_route_hops stockout_referral_routes; do
  ROUTE_EPOCH_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('$TABLE') WHERE name='source_restock_epoch';")"
  printf '%s\n' "$ROUTE_EPOCH_CHECK"
  printf '%s' "$ROUTE_EPOCH_CHECK" | grep -Fq 'source_restock_epoch' || {
    echo "D1 smoke check failed: $TABLE.source_restock_epoch is missing" >&2
    exit 1
  }
done


# AI control-plane D1 smoke checks. These assert the complete local migration
# result contains the task, result, approval, consumption, manifest and plan
# ledgers plus the database guards that keep execution fail-closed.
# This section is intentionally local-only and does not inspect or mutate production.
for TABLE in ai_task_runs ai_task_state_events ai_task_results ai_human_approval_records ai_human_approval_consumptions ai_action_manifests ai_task_execution_plans; do
  AI_TABLE_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$AI_TABLE_CHECK"
  printf '%s' "$AI_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: AI control-plane table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_ai_task_runs_identity_immutable trg_ai_task_runs_state_transition_guard trg_ai_task_runs_no_delete trg_ai_task_state_event_matches_current_state trg_ai_task_state_events_no_update trg_ai_task_state_events_no_delete trg_ai_task_runs_must_start_queued trg_ai_task_results_scope_guard trg_ai_task_results_persisted_window_guard trg_ai_task_results_output_guard trg_ai_task_result_requires_active_task trg_ai_completed_read_requires_output trg_ai_completed_read_requires_exact_evidence trg_ai_task_output_requires_completed_status trg_ai_read_prepare_success_requires_result trg_ai_persisted_result_allows_completion_only trg_ai_read_prepare_timeout_requires_expiry_and_no_result trg_ai_approval_consumptions_no_update trg_ai_approval_consumptions_no_delete trg_ai_approval_consumption_requires_waiting_task trg_ai_approval_consumption_advances_task trg_ai_human_approval_records_task_guard trg_ai_human_approval_records_no_update trg_ai_human_approval_records_no_delete trg_ai_approval_consumption_requires_record trg_ai_action_manifest_task_guard trg_ai_action_manifests_no_update trg_ai_action_manifests_no_delete trg_ai_approval_requires_action_manifest trg_ai_approval_consumption_requires_manifest trg_ai_execution_plan_task_guard trg_ai_execution_plan_content_guard trg_ai_execution_plans_no_update trg_ai_execution_plans_no_delete trg_ai_execution_plan_supported_task_mode trg_ai_execution_plan_resource_version_guard trg_ai_execution_plan_unique_step_ids trg_ai_execution_plan_capability_resource_guard trg_ai_execution_plan_timestamp_consistency trg_ai_execution_plan_step_shape_guard trg_ai_execution_plan_valid_timestamp_guard; do
  AI_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$AI_TRIGGER_CHECK"
  printf '%s' "$AI_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: AI control-plane guard $TRIGGER is missing" >&2
    exit 1
  }
done

# Assert the final 0208 trigger SQL contains every current capability mapping.
# Presence-only checks above are insufficient: an older trigger body could survive
# while retaining the same trigger name.
AI_CAPABILITY_SQL_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_ai_execution_plan_content_guard';")"
for EXPECTED_MAPPING in \
  "WHEN 'catalog.public.read' THEN 'read'" \
  "WHEN 'merchants.public.directory.read' THEN 'read'" \
  "WHEN 'platform.public.stats.read' THEN 'read'" \
  "WHEN 'orders.customer.timeline.read-own' THEN 'read'" \
  "WHEN 'orders.customer.read-own' THEN 'read'" \
  "WHEN 'orders.merchant.timeline.read-own' THEN 'read'" \
  "WHEN 'orders.merchant.read-own' THEN 'read'" \
  "WHEN 'inventory.merchant.read-own' THEN 'read'" \
  "WHEN 'supplier.workspace.prepare' THEN 'prepare'"; do
  printf '%s\n' "$AI_CAPABILITY_SQL_CHECK"
  printf '%s' "$AI_CAPABILITY_SQL_CHECK" | grep -Fq "$EXPECTED_MAPPING" || {
    echo "D1 smoke check failed: 0208 content guard is missing exact capability/operation mapping $EXPECTED_MAPPING" >&2
    exit 1
  }
done

AI_RESOURCE_SQL_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_ai_execution_plan_capability_resource_guard';")"
for EXPECTED_RESOURCE_MAPPING in \
  "WHEN 'catalog.public.read' THEN 'public_catalog_product'" \
  "WHEN 'merchants.public.directory.read' THEN 'public_merchant_summary'" \
  "WHEN 'platform.public.stats.read' THEN 'public_platform_stats'" \
  "WHEN 'orders.customer.timeline.read-own' THEN 'customer_order'" \
  "WHEN 'orders.customer.read-own' THEN 'customer_order'" \
  "WHEN 'orders.merchant.timeline.read-own' THEN 'merchant_order'" \
  "WHEN 'orders.merchant.read-own' THEN 'merchant_order'" \
  "WHEN 'inventory.merchant.read-own' THEN 'merchant_inventory'" \
  "WHEN 'supplier.workspace.prepare' THEN 'supplier_workspace'"; do
  printf '%s\n' "$AI_RESOURCE_SQL_CHECK"
  printf '%s' "$AI_RESOURCE_SQL_CHECK" | grep -Fq "$EXPECTED_RESOURCE_MAPPING" || {
    echo "D1 smoke check failed: 0208 resource guard is missing exact capability/resource mapping $EXPECTED_RESOURCE_MAPPING" >&2
    exit 1
  }
done

# Confirm the final 0208 content guard retains the corrected visited-path cycle detector.
printf '%s\n' "$AI_CAPABILITY_SQL_CHECK"
printf '%s' "$AI_CAPABILITY_SQL_CHECK" | grep -Fq "json_insert(walk.path,'\$[#]',dependency.value)" || {
  echo "D1 smoke check failed: final 0208 dependency-cycle guard is missing visited-path tracking" >&2
  exit 1
}
printf '%s' "$AI_CAPABILITY_SQL_CHECK" | grep -Fq "SELECT 1 FROM dependency_walk WHERE cycle=1" || {
  echo "D1 smoke check failed: final 0208 dependency-cycle guard is missing cycle rejection" >&2
  exit 1
}

# Budget Surplus correction protocol smoke checks. The correction ledger must be
# present after a clean local migration replay, with append-only guards and the
# verified-only balance projection. These checks never touch remote D1.
for TABLE in budget_surplus_correction_requests budget_surplus_correction_approvals budget_surplus_correction_entries budget_surplus_correction_audits; do
  CORRECTION_TABLE_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\n' "$CORRECTION_TABLE_CHECK"
  printf '%s' "$CORRECTION_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: Budget Surplus correction table $TABLE is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_budget_surplus_correction_request_matches_source trg_budget_surplus_correction_request_no_replace trg_budget_surplus_correction_request_update trg_budget_surplus_correction_request_no_delete trg_budget_surplus_correction_approval_guards trg_budget_surplus_correction_approval_no_update trg_budget_surplus_correction_approval_no_delete trg_budget_surplus_correction_entry_guards trg_budget_surplus_correction_entry_no_update trg_budget_surplus_correction_entry_no_delete trg_budget_surplus_correction_audit_guards trg_budget_surplus_correction_audit_no_update trg_budget_surplus_correction_audit_no_delete; do
  CORRECTION_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\n' "$CORRECTION_TRIGGER_CHECK"
  printf '%s' "$CORRECTION_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: Budget Surplus correction guard $TRIGGER is missing" >&2
    exit 1
  }
done

CORRECTION_VIEW="budget_surplus_effective_entries"
CORRECTION_VIEW_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='view' AND name='$CORRECTION_VIEW';")"
printf '%s\n' "$CORRECTION_VIEW_CHECK"
printf '%s' "$CORRECTION_VIEW_CHECK" | grep -Fq "$CORRECTION_VIEW" || {
  echo "D1 smoke check failed: verified-only Budget Surplus correction view is missing" >&2
  exit 1
}

CORRECTION_VIEW_SQL="$(wrangler_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='view' AND name='$CORRECTION_VIEW';")"
printf '%s\n' "$CORRECTION_VIEW_SQL"
printf '%s' "$CORRECTION_VIEW_SQL" | grep -Fq "a.decision='verified'" || {
  echo "D1 smoke check failed: unverified correction entries must not affect the effective balance" >&2
  exit 1
}
printf '%s' "$CORRECTION_VIEW_SQL" | grep -Fq "MAX(latest.audit_sequence)" || {
  echo "D1 smoke check failed: effective balance must use only the latest audit decision" >&2
  exit 1
}
# Narrow AI workload identity and delegation schema checks. These assert
# persistence/guard presence only; they do not enable credential authentication
# or dispatch any agent task.
for TABLE in ai_service_principals ai_service_principal_status_events ai_service_principal_credentials ai_service_credential_revocations ai_delegation_grants ai_delegation_grant_revocations; do
  IDENTITY_TABLE_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='table' AND name='$TABLE';")"
  printf '%s\\n' "$IDENTITY_TABLE_CHECK"
  printf '%s' "$IDENTITY_TABLE_CHECK" | grep -Fq "$TABLE" || {
    echo "D1 smoke check failed: AI identity table $TABLE is missing" >&2
    exit 1
  }
done

for VIEW in ai_active_service_principals ai_active_service_credentials ai_active_delegation_grants; do
  IDENTITY_VIEW_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='view' AND name='$VIEW';")"
  printf '%s\\n' "$IDENTITY_VIEW_CHECK"
  printf '%s' "$IDENTITY_VIEW_CHECK" | grep -Fq "$VIEW" || {
    echo "D1 smoke check failed: AI identity view $VIEW is missing" >&2
    exit 1
  }
done

for TRIGGER in trg_ai_service_principal_no_update trg_ai_service_principal_no_delete trg_ai_service_principal_status_sequence trg_ai_service_principal_revoked_is_terminal trg_ai_service_principal_status_no_update trg_ai_service_principal_status_no_delete trg_ai_service_credential_requires_active_principal trg_ai_service_credential_no_update trg_ai_service_credential_no_delete trg_ai_service_credential_revocation_no_update trg_ai_service_credential_revocation_no_delete trg_ai_delegation_grant_v2_task_binding trg_ai_delegation_grant_v2_child_scope trg_ai_delegation_grant_v2_parent_chain trg_ai_delegation_grants_no_update trg_ai_delegation_grants_no_delete trg_ai_delegation_revocation_binding trg_ai_delegation_revocation_no_update trg_ai_delegation_revocation_no_delete; do
  IDENTITY_TRIGGER_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM sqlite_master WHERE type='trigger' AND name='$TRIGGER';")"
  printf '%s\\n' "$IDENTITY_TRIGGER_CHECK"
  printf '%s' "$IDENTITY_TRIGGER_CHECK" | grep -Fq "$TRIGGER" || {
    echo "D1 smoke check failed: AI identity guard $TRIGGER is missing" >&2
    exit 1
  }
done

DELEGATION_VIEW_SQL="$(wrangler_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='view' AND name='ai_active_delegation_grants';")"
printf '%s\\n' "$DELEGATION_VIEW_SQL"
printf '%s' "$DELEGATION_VIEW_SQL" | grep -Fq 'ai_delegation_grant_revocations' || {
  echo "D1 smoke check failed: active delegation view must exclude revoked grants" >&2
  exit 1
}
for COLUMN in schema_version mission_id parent_task_id child_task_id delegated_by_agent_id delegate_agent_id delegated_by_principal_id delegate_principal_id requester_kind requester_id tenant_id resources_json capability_ids_json mode_ceiling risk_ceiling policy_version parent_task_version correlation_id nonce issued_at expires_at revocation_ref grant_digest; do
  DELEGATION_COLUMN_CHECK="$(wrangler_d1 execute "$DATABASE" --command "SELECT name FROM pragma_table_info('ai_delegation_grants') WHERE name='$COLUMN';")"
  printf '%s\\n' "$DELEGATION_COLUMN_CHECK"
  printf '%s' "$DELEGATION_COLUMN_CHECK" | grep -Fq "$COLUMN" || {
    echo "D1 smoke check failed: V2 delegation field $COLUMN is missing" >&2
    exit 1
  }
done

printf '%s' "$DELEGATION_VIEW_SQL" | grep -Fq 'parent_task_version' || {
  echo "D1 smoke check failed: active delegation view must bind the current parent task version" >&2
  exit 1
}
printf '%s' "$DELEGATION_VIEW_SQL" | grep -Fq 'ai_active_service_principals' || {
  echo "D1 smoke check failed: active delegation view must require active workload identities" >&2
  exit 1
}
DELEGATION_TASK_GUARD_SQL="$(wrangler_d1 execute "$DATABASE" --command "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_ai_delegation_grant_v2_task_binding';")"
printf '%s\\n' "$DELEGATION_TASK_GUARD_SQL"
printf '%s' "$DELEGATION_TASK_GUARD_SQL" | grep -Fq 'task_ancestors' || {
  echo "D1 smoke check failed: delegation task guard must reject cyclic parent chains" >&2
  exit 1
}
