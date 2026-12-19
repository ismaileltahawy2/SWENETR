import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const runner = readFileSync(join(import.meta.dir, "../scripts/test-d1-local.sh"), "utf8");
const runnerLines = runner.split("\n");
const commandStart = runnerLines.findIndex((line) => line.trim() === "bun test \\");

if (commandStart < 0) {
  throw new Error("Focused D1 test command could not be identified.");
}

const focusedTestPaths = new Set<string>();
for (let index = commandStart + 1; index < runnerLines.length && runnerLines[index].trim(); index += 1) {
  const path = runnerLines[index].replace(/\\$/, "").trim();
  if (path) focusedTestPaths.add(path);
}

const requiredDatabaseRegressionTests = [
  "tests/agent-mission-cancellation-fail-closed-contract.test.ts",
  "tests/agent-mission-cancellation-request-read-contract.test.ts",
  "tests/agent-mission-read-model-d1-contract.test.ts",
  "tests/agent-scheduled-mission-recovery-read-contract.test.ts",
  "tests/agent-mission-aggregate-reconciliation-queue-migration.test.ts",
  "tests/agent-mission-aggregate-reconciliation-queue.test.ts",
  "tests/agent-task-read-fail-closed-contract.test.ts",
  "tests/agent-approval-full-lifetime-guards.test.ts",
  "tests/no-approval-authorization-authority-snapshot-migration.test.ts",
  "tests/server-function-same-origin-contract.test.ts",
  "tests/http-rpc-transport-coverage.test.ts",
  "tests/private-api-cache-contract.test.ts",
  "tests/commission-gate-activation-floor-projection.sqlite.test.ts",
  "tests/guest-order-contact-email-contract.test.ts",
  "tests/commission-canonical-ledger-destination-source-digest.test.ts",
  "tests/append-only-pending-commission-replace-guard.test.ts",
  "tests/append-only-legacy-referral-replace-guard.test.ts",
  "tests/append-only-core-ledger-replace-guard.test.ts",
  "tests/order-product-snapshot-replace-guard.sqlite.test.ts",
  "tests/product-global-replace-guard.sqlite.test.ts",
  "tests/stockout-origin-listing-terminal-lock.test.ts",
  "tests/stockout-origin-listing-lock.test.ts",
  "tests/partial-cancellation-replace-guard.sqlite.test.ts",
  "tests/referral-v4-tahawy-pending-persistence.sqlite.test.ts",
  "tests/user-account-replace-guard.sqlite.test.ts",
  "tests/stockout-route-creation-lease.test.ts",
  "tests/stockout-route-candidate-lifetime-cap.test.ts",
  "tests/pending-horizontal-eligibility-closed-episode.test.ts",
  "tests/d1-focused-runner-inventory.test.ts",
] as const;

test("focused D1 runner includes critical SQLite migration and lifecycle regressions", () => {
  for (const path of requiredDatabaseRegressionTests) {
    expect(focusedTestPaths.has(path), path).toBe(true);
  }
});


test("D1 harness trigger-presence loops do not repeat guard names", () => {
  const duplicates: string[] = [];
  for (let index = 0; index < runnerLines.length; index += 1) {
    if (runnerLines[index].trim() !== "for TRIGGER in \\") continue;
    const names = new Set<string>();
    for (let cursor = index + 1; cursor < runnerLines.length; cursor += 1) {
      const row = runnerLines[cursor].trim();
      const terminal = row.endsWith("; do");
      const name = row.replace(/; do$/, "").replace(/\\$/, "").trim();
      if (name.startsWith("trg_")) {
        if (names.has(name)) duplicates.push(name);
        names.add(name);
      }
      if (terminal) break;
    }
  }
  expect(duplicates).toEqual([]);
});
