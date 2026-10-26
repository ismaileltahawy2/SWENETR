import assert from "node:assert/strict";
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const harness = await readFile(join(root, "scripts/test-d1-local.sh"), "utf8");
const sourceConfig = JSON.parse(await readFile(join(root, "wrangler.d1-test.jsonc"), "utf8"));
const temp = await mkdtemp(join(tmpdir(), "swenetr-d1-contract-"));
const configPath = join(temp, "wrangler.d1-test.jsonc");
const bin = join(temp, "bin");
const callLog = join(temp, "wrangler-calls.log");
const fakeBunx = join(bin, "bunx");

try {
  await mkdir(bin);
  await writeFile(join(temp, "scripts-test-d1-local.sh"), harness);
  await chmod(join(temp, "scripts-test-d1-local.sh"), 0o755);
  await writeFile(fakeBunx, '#!/usr/bin/env sh\nprintf "%s\\n" "$*" >> "$D1_TEST_CALL_LOG"\ncase " $* " in *" --local "*) exit 0 ;; *) echo "D1 command missing --local" >&2; exit 42 ;; esac\n');
  await chmod(fakeBunx, 0o755);

  const runHarness = (testMode = "1") => {
    const env = {
      ...process.env,
      PATH: bin + ":" + process.env.PATH,
      D1_TEST_CALL_LOG: callLog,
    };
    if (testMode === null) Reflect.deleteProperty(env, "SWENETR_D1_TEST_MODE");
    else env.SWENETR_D1_TEST_MODE = testMode;
    return spawnSync("bash", [join(temp, "scripts-test-d1-local.sh")], {
      cwd: temp,
      encoding: "utf8",
      env,
    });
  };

  const writeConfig = async (config) => writeFile(configPath, JSON.stringify(config, null, 2) + "\n");
  const writeRawConfig = async (contents) => writeFile(configPath, contents);
  await rm(callLog, { force: true });
  await writeConfig(sourceConfig);
  const missingMode = runHarness(null);
  assert.equal(missingMode.error, undefined, "test harness process should start");
  assert.notEqual(missingMode.status, 0, "missing explicit test mode must be rejected");
  assert.equal(await readFile(callLog).catch(() => ""), "", "Wrangler must not run without explicit test mode");
  console.log("PASS refuses to run without explicit D1 test mode");

  await rm(callLog, { force: true });
  await writeRawConfig("{ invalid json");
  const malformed = runHarness();
  assert.equal(malformed.error, undefined, "test harness process should start");
  assert.notEqual(malformed.status, 0, "malformed JSON config must be rejected");
  assert.equal(await readFile(callLog).catch(() => ""), "", "Wrangler must not run with malformed config");
  console.log("PASS rejects malformed config before any Wrangler command");

  const unsafeHarnessCases = [
    ["remote D1 command", harness.replace(
      'migrations apply "$DATABASE" --local --config "$CONFIG" --yes',
      'migrations apply "$DATABASE" --remote --config "$CONFIG" --yes',
    )],
    ["missing --local", harness.replace(
      'migrations apply "$DATABASE" --local --config "$CONFIG" --yes',
      'migrations apply "$DATABASE" --config "$CONFIG" --yes',
    )],
    ["preview D1 command", harness.replace(
      'migrations apply "$DATABASE" --local --config "$CONFIG" --yes',
      'migrations apply "$DATABASE" --local --preview --config "$CONFIG" --yes',
    )],
  ];
  for (const [label, unsafeHarness] of unsafeHarnessCases) {
    await rm(callLog, { force: true });
    assert.notEqual(unsafeHarness, harness, label + ": mutation fixture must change the harness");
    await writeFile(join(temp, "scripts-test-d1-local.sh"), unsafeHarness);
    const result = runHarness();
    assert.equal(result.error, undefined, label + ": test harness process should start");
    assert.notEqual(result.status, 0, label + ": harness must reject unsafe command");
    assert.equal(await readFile(callLog).catch(() => ""), "", label + ": unsafe command must be rejected before Wrangler runs");
    console.log("PASS rejects a modified harness containing " + label);
  }
  await writeFile(join(temp, "scripts-test-d1-local.sh"), harness);

  const cases = [
    ["unknown top-level key", { ...sourceConfig, unexpected_remote: true }],
    ["unknown database key", { ...sourceConfig, d1_databases: [{ ...sourceConfig.d1_databases[0], remote: true }] }],
    ["non-placeholder database id", { ...sourceConfig, d1_databases: [{ ...sourceConfig.d1_databases[0], database_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }] }],
    ["wrong database name", { ...sourceConfig, d1_databases: [{ ...sourceConfig.d1_databases[0], database_name: "production" }] }],
    ["unexpected application entry point", { ...sourceConfig, main: "src/production.ts" }],
    ["unexpected compatibility flag", { ...sourceConfig, compatibility_flags: ["nodejs_compat", "nodejs_als"] }],
    ["multiple database bindings", { ...sourceConfig, d1_databases: [...sourceConfig.d1_databases, { ...sourceConfig.d1_databases[0], binding: "DB2" }] }],
    ["unexpected migrations directory", { ...sourceConfig, d1_databases: [{ ...sourceConfig.d1_databases[0], migrations_dir: "../migrations" }] }],
    ["unexpected config schema", { ...sourceConfig, "$schema": "https://example.invalid/wrangler-schema.json" }],
    ["unexpected compatibility date", { ...sourceConfig, compatibility_date: "2027-01-01" }],
    ["disabled observability contract", { ...sourceConfig, observability: { enabled: false } }],
  ];

  for (const [label, invalidConfig] of cases) {
    await rm(callLog, { force: true });
    await writeConfig(invalidConfig);
    const result = runHarness();
    assert.equal(result.error, undefined, label + ": test harness process should start");
    assert.notEqual(result.status, 0, label + ": harness should reject config");
    assert.equal(await readFile(callLog).catch(() => ""), "", label + ": Wrangler must not run before rejection");
    console.log("PASS rejects " + label + " before any Wrangler command");
  }

  await rm(callLog, { force: true });
  await writeConfig(sourceConfig);
  const valid = runHarness();
  assert.equal(valid.status, 0, "known-good config should proceed: " + valid.stderr + valid.stdout);
  const calls = (await readFile(callLog, "utf8")).trim().split("\n");
  assert.equal(calls.length, 3, "expected exactly three local migration/list commands");
  assert.match(calls[0], /^wrangler d1 migrations apply swenetr-d1-test-only --local --config wrangler\.d1-test\.jsonc --yes$/, "first command must apply migrations to the local test database only");
  assert.match(calls[1], /^wrangler d1 migrations apply swenetr-d1-test-only --local --config wrangler\.d1-test\.jsonc --yes$/, "second command must verify migration idempotency locally");
  assert.match(calls[2], /^wrangler d1 migrations list swenetr-d1-test-only --local --config wrangler\.d1-test\.jsonc$/, "third command must list local migration state only");
  for (const call of calls) {
    assert.match(call, /(^| )--local( |$)/, "every Wrangler D1 command must use --local: " + call);
    assert.doesNotMatch(call, /--remote|--preview/, "remote/preview flags must never be used");
  }
  console.log("PASS known-good config runs only three --local Wrangler D1 commands");
} finally {
  await rm(temp, { recursive: true, force: true });
}
