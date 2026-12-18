import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const runner = readFileSync(join(import.meta.dir, "../scripts/test-d1-local.sh"), "utf8");
const command = runner.match(/(?:^|\\n)bun test \\\\?\\n([\\s\\S]*?)\\n\\n/);

if (!command) {
  throw new Error("Focused D1 test command could not be identified.");
}

const focusedTestPaths = new Set(
  command[1]
    .split("\\n")
    .map((line) => line.trim().replace(/\\\\$/, ""))
    .filter(Boolean),
);

const requiredDatabaseRegressionTests = [
  "tests/agent-approval-full-lifetime-guards.test.ts",
  "tests/commission-gate-activation-floor-projection.sqlite.test.ts",
  "tests/order-product-snapshot-replace-guard.sqlite.test.ts",
  "tests/partial-cancellation-replace-guard.sqlite.test.ts",
  "tests/referral-v4-tahawy-pending-persistence.sqlite.test.ts",
  "tests/user-account-replace-guard.sqlite.test.ts",
  "tests/stockout-route-creation-lease.test.ts",
  "tests/stockout-route-candidate-lifetime-cap.test.ts",
  "tests/pending-horizontal-eligibility-closed-episode.test.ts",
] as const;

test("focused D1 runner includes critical SQLite migration and lifecycle regressions", () => {
  for (const path of requiredDatabaseRegressionTests) {
    expect(focusedTestPaths.has(path), path).toBe(true);
  }
});
