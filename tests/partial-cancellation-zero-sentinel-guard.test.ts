import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0329_exact_snapshotless_partial_cancellation_state.sql", import.meta.url),
  "utf8",
);

test("snapshotless partial-cancellation guard accepts only the exact legacy NULL state or current zero sentinel", () => {
  expect(migration).toContain("DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_insert_guard");
  expect(migration).toContain("CREATE TRIGGER trg_order_quantity_adjustment_insert_guard");

  const stateClause = migration.match(
    /AND \(\s*\(o\.commission_basis_minor IS NULL\s+AND o\.referral_tree_rule_version IS NULL\s+AND o\.referral_distribution_policy_version IS NULL\)\s+OR\s+\(o\.commission_basis_minor IS 0\s+AND o\.referral_tree_rule_version IS 'registration-tree-v1-child-double-parent'\s+AND o\.referral_distribution_policy_version IS 'referral-distribution-v1-customer-tree-channel-fallback'\)\s*\)/,
  );
  expect(stateClause).not.toBeNull();

  const condition = stateClause![0].replace(/^AND\s*/, "").replaceAll("o.", "x.");
  const db = new Database(":memory:");
  try {
    const evaluate = db.query(
      `SELECT CASE WHEN ${condition} THEN 1 ELSE 0 END AS accepted
       FROM (SELECT ? AS commission_basis_minor, ? AS referral_tree_rule_version,
                    ? AS referral_distribution_policy_version) AS x`,
    );
    const cases = [
      { label: "current zero sentinel", values: [0, "registration-tree-v1-child-double-parent", "referral-distribution-v1-customer-tree-channel-fallback"], expected: 1 },
      { label: "legacy all-NULL snapshot", values: [null, null, null], expected: 1 },
      { label: "arbitrary non-null values", values: [99, "unrecognized-tree", "unrecognized-distribution"], expected: 0 },
      { label: "mixed legacy and current values", values: [null, "registration-tree-v1-child-double-parent", "referral-distribution-v1-customer-tree-channel-fallback"], expected: 0 },
      { label: "zero sentinel with missing provenance", values: [0, null, null], expected: 0 },
      { label: "nonzero basis with NULL provenance", values: [99, null, null], expected: 0 },
    ] as const;

    for (const item of cases) {
      const row = evaluate.get(...item.values) as { accepted: number };
      expect(row.accepted, item.label).toBe(item.expected);
    }
  } finally {
    db.close();
  }
});

const activationMigration = readFileSync(
  new URL("../migrations/0339_split_commission_snapshot_activation_guard.sql", import.meta.url),
  "utf8",
);

test("commission snapshot activation accepts only the current zero-basis sentinel", () => {
  const oldStateGuard = activationMigration.match(
    /OLD\\.commission_basis_minor IS NOT 0/,
  );
  expect(oldStateGuard).not.toBeNull();
  expect(activationMigration).not.toContain("OLD.commission_basis_minor IS NOT NULL");
});
