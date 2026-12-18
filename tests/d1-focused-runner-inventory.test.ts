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
  const path = runnerLines[index].trim().replace(/\\$/, "");
  if (path) focusedTestPaths.add(path);
}

const requiredDatabaseRegressionTests = [
  "tests/agent-approval-full-lifetime-guards.test.ts",
  "tests/commission-gate-activation-floor-projection.sqlite.test.ts",
  "tests/guest-order-contact-email-contract.test.ts",
  "tests/commission-canonical-ledger-destination-source-digest.test.ts",
  "tests/append-only-pending-commission-replace-guard.test.ts",
  "tests/append-only-legacy-referral-replace-guard.test.ts",
  "tests/append-only-core-ledger-replace-guard.test.ts",
  "tests/order-product-snapshot-replace-guard.sqlite.test.ts",
  "tests/product-global-replace-guard.sqlite.test.ts",
  "tests/stockout-origin-listing-terminal-lock.test.ts",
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
