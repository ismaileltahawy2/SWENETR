import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const legacy = readFileSync(new URL("../migrations/0305_existing_order_commission_snapshot_activation.sql", import.meta.url), "utf8");
const sentinelGuard = readFileSync(new URL("../migrations/0316_closed_commission_gate_uses_zero_basis_sentinel.sql", import.meta.url), "utf8");
const splitGuards = readFileSync(new URL("../migrations/0339_split_commission_snapshot_activation_guard.sql", import.meta.url), "utf8");
const projection = readFileSync(new URL("../migrations/0364_align_existing_order_activation_with_v5_floor_projection.sql", import.meta.url), "utf8");
const repair = readFileSync(new URL("../migrations/0365_align_legacy_activation_guard_with_floor_projection.sql", import.meta.url), "utf8");

test("0365 replaces the still-active 0305 ceil/floor guard with the same floor/floor projection as 0364", () => {
  expect(legacy).toContain("CAST((NEW.commission_total_minor+1)/2 AS INTEGER)");
  expect(sentinelGuard).toContain("OLD.commission_basis_minor IS NOT 0");
  expect(sentinelGuard).toContain("OLD.referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'");
  expect(sentinelGuard).toContain("OLD.referral_distribution_policy_version IS NOT 'referral-distribution-v1-customer-tree-channel-fallback'");
  expect(splitGuards).toContain("CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_01");
  expect(splitGuards).toContain("CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_02");
  expect(splitGuards).toContain("OLD.commission_basis_minor IS NOT 0");
  expect(splitGuards).toContain("OLD.referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'");
  expect(splitGuards).toContain("OLD.referral_distribution_policy_version IS NOT 'referral-distribution-v1-customer-tree-channel-fallback'");
  expect(splitGuards).toContain("CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_03");
  expect(splitGuards).toContain("CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_04");
  expect(splitGuards).toContain("CAST((NEW.commission_total_minor+1)/2 AS INTEGER)");
  expect(projection).toContain("DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_03");
  expect(projection).toContain("CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_03");
  expect(projection).toContain("CAST(NEW.commission_total_minor/2 AS INTEGER)");
  expect(projection).not.toContain("DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_01");
  expect(projection).not.toContain("DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_02");
  expect(projection).not.toContain("DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_04");
  expect(repair).toContain("DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_03");
  expect(repair).toContain("CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_03");
  expect(repair).toContain("CAST(NEW.commission_total_minor/2 AS INTEGER)");
  expect(repair).not.toContain("CAST((NEW.commission_total_minor+1)/2 AS INTEGER)");
  expect(repair).toContain("NEW.commission_basis_minor IS NOT NEW.total_minor");
  expect(repair).toContain("NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-v3-equal-125bp-tahawy'");
  expect(repair).toContain("NEW.commission_payer_tahawy_snapshot_json IS NULL");
  expect(repair).toContain("NEW.commission_payer_tahawy_snapshot_sha256 IS NULL");
  expect(repair).not.toContain("CREATE TRIGGER trg_orders_validate_commission_snapshot_activation\n");
});
