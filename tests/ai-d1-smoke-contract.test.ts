import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { listAgentCapabilities } from "../src/lib/ai/capability-registry";

const smokeScript = readFileSync(
  join(import.meta.dir, "../scripts/test-d1-local.sh"),
  "utf8",
);
const migrationDirectory = join(import.meta.dir, "../migrations");
const aiMigrationSql = readdirSync(migrationDirectory)
  .filter((name) => /^0(18[5-9]|19\d|20[0-7])_.*\.sql$/.test(name))
  .map((name) => readFileSync(join(migrationDirectory, name), "utf8"))
  .join("\\n");

const capabilityParityMigration = readFileSync(
  join(import.meta.dir, "../migrations/0207_ai_execution_plan_capability_registry_parity.sql"),
  "utf8",
);

const registeredCapabilities = listAgentCapabilities();

const requiredTables = [
  "ai_task_runs",
  "ai_task_state_events",
  "ai_task_results",
  "ai_human_approval_records",
  "ai_human_approval_consumptions",
  "ai_action_manifests",
  "ai_task_execution_plans",
] as const;

const requiredTriggers = [
  "trg_ai_task_runs_identity_immutable",
  "trg_ai_task_runs_state_transition_guard",
  "trg_ai_task_runs_no_delete",
  "trg_ai_task_state_event_matches_current_state",
  "trg_ai_task_state_events_no_update",
  "trg_ai_task_state_events_no_delete",
  "trg_ai_task_runs_must_start_queued",
  "trg_ai_task_results_scope_guard",
  "trg_ai_task_results_persisted_window_guard",
  "trg_ai_task_results_output_guard",
  "trg_ai_task_result_requires_active_task",
  "trg_ai_completed_read_requires_output",
  "trg_ai_completed_read_requires_exact_evidence",
  "trg_ai_task_output_requires_completed_status",
  "trg_ai_read_prepare_success_requires_result",
  "trg_ai_persisted_result_allows_completion_only",
  "trg_ai_read_prepare_timeout_requires_expiry_and_no_result",
  "trg_ai_approval_consumptions_no_update",
  "trg_ai_approval_consumptions_no_delete",
  "trg_ai_approval_consumption_requires_waiting_task",
  "trg_ai_approval_consumption_advances_task",
  "trg_ai_human_approval_records_task_guard",
  "trg_ai_human_approval_records_no_update",
  "trg_ai_human_approval_records_no_delete",
  "trg_ai_approval_consumption_requires_record",
  "trg_ai_action_manifest_task_guard",
  "trg_ai_action_manifests_no_update",
  "trg_ai_action_manifests_no_delete",
  "trg_ai_approval_requires_action_manifest",
  "trg_ai_approval_consumption_requires_manifest",
  "trg_ai_execution_plan_task_guard",
  "trg_ai_execution_plan_content_guard",
  "trg_ai_execution_plans_no_update",
  "trg_ai_execution_plans_no_delete",
  "trg_ai_execution_plan_supported_task_mode",
  "trg_ai_execution_plan_resource_version_guard",
  "trg_ai_execution_plan_unique_step_ids",
  "trg_ai_execution_plan_capability_resource_guard",
  "trg_ai_execution_plan_timestamp_consistency",
  "trg_ai_execution_plan_step_shape_guard",
  "trg_ai_execution_plan_valid_timestamp_guard",
] as const;

test("local D1 smoke checks every AI control-plane ledger table", () => {
  for (const table of requiredTables) {
    expect(smokeScript).toContain(table);
  }
});

test("local D1 smoke checks critical AI task, result, approval, manifest and plan guards", () => {
  for (const trigger of requiredTriggers) {
    expect(smokeScript).toContain(trigger);
  }
});

test("smoke-check table names match the checked-in AI migration definitions", () => {
  for (const table of requiredTables) {
    expect(aiMigrationSql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
  }
});

test("smoke-check trigger names match the checked-in AI migration definitions", () => {
  for (const trigger of requiredTriggers) {
    expect(aiMigrationSql).toContain(trigger);
  }
});

test("AI D1 smoke commands remain bound to the isolated local test database", () => {
  expect(smokeScript).toContain('DATABASE="swenetr-d1-test-only"');
  expect(smokeScript).toContain('CONFIG="wrangler.d1-test.jsonc"');
  expect(smokeScript).toContain('D1_PERSIST_DIR="$(mktemp -d');
  expect(smokeScript).toContain('trap \'rm -rf -- "$D1_PERSIST_DIR"\' EXIT');
  expect(smokeScript).toContain("wrangler_d1() {");
  const d1Commands = smokeScript
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith('bun run wrangler d1 '));
  expect(d1Commands).toHaveLength(1);
  for (const command of d1Commands) {
    expect(command).toContain('--local --persist-to "$D1_PERSIST_DIR" --config "$CONFIG"');
    expect(command).not.toMatch(/--remote|--preview/);
  }
  expect(smokeScript).toContain("Every Wrangler D1 command must use this run's isolated persistence directory");
  expect(smokeScript).toContain("Every Wrangler D1 command must use the validated test-only config");
});

test("0207 SQL operation mapping stays in exact parity with the capability registry", () => {
  const contentGuard = capabilityParityMigration
    .split("CREATE TRIGGER trg_ai_execution_plan_content_guard")[1]
    ?.split("DROP TRIGGER IF EXISTS trg_ai_execution_plan_capability_resource_guard")[0] ?? "";
  const actualMappings = [...contentGuard.matchAll(/WHEN '([^']+)' THEN '(read|prepare)'/g)]
    .map((match) => [match[1], match[2]])
    .sort(([left], [right]) => left.localeCompare(right));
  const expectedMappings = registeredCapabilities
    .map((capability) => [capability.id, capability.mode])
    .sort(([left], [right]) => left.localeCompare(right));
  expect(actualMappings).toEqual(expectedMappings);
});

test("0207 SQL resource mapping stays in exact parity with the capability registry", () => {
  const resourceGuard = capabilityParityMigration
    .split("CREATE TRIGGER trg_ai_execution_plan_capability_resource_guard")[1] ?? "";
  const actualMappings = [...resourceGuard.matchAll(/WHEN '([^']+)' THEN '([^']+)'/g)]
    .map((match) => [match[1], match[2]])
    .sort(([left], [right]) => left.localeCompare(right));
  const expectedMappings = registeredCapabilities
    .flatMap((capability) => capability.resourceTypes.map((resourceType) => [capability.id, resourceType]))
    .sort(([left], [right]) => left.localeCompare(right));
  expect(actualMappings).toEqual(expectedMappings);
});

test("local D1 smoke validates exact applied capability operation/resource pairs", () => {
  for (const capability of registeredCapabilities) {
    expect(smokeScript).toContain(`WHEN '${capability.id}' THEN '${capability.mode}'`);
    for (const resourceType of capability.resourceTypes) {
      expect(smokeScript).toContain(`WHEN '${capability.id}' THEN '${resourceType}'`);
    }
  }
});
