import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0353_non_allocating_partial_cancellation_projection_constraints.sql", import.meta.url),
  "utf8",
);
const triggerBlocks = [...migration.matchAll(
  /CREATE\s+TRIGGER\s+([A-Za-z0-9_]+)([\s\S]*?)END;/gi,
)];
const triggerNames = triggerBlocks.map((match) => match[1]);
const triggerByName = new Map(triggerBlocks.map((match) => [match[1], match[2]]));
const trigger = (name: string) => {
  const body = triggerByName.get(name);
  if (!body) throw new Error(`missing migration 0353 trigger: ${name}`);
  return body;
};

const expectedTriggerNames = [
  "trg_order_quantity_adjustment_no_update",
  "trg_order_quantity_adjustment_no_delete",
  "trg_order_quantity_adjustment_exact_tahawy_payer_guard",
  "trg_order_quantity_adjustment_exact_tahawy_required_fields",
  "trg_order_quantity_adjustment_exact_tahawy_canonical_group_1",
  "trg_order_quantity_adjustment_exact_tahawy_canonical_group_2",
  "trg_order_quantity_adjustment_exact_tahawy_canonical_group_3",
  "trg_order_quantity_adjustment_exact_tahawy_sequence_guard",
  "trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard",
  "trg_order_quantity_adjustment_exact_tahawy_conservation",
  "trg_order_quantity_adjustment_parent_identity_guard",
  "trg_order_quantity_adjustment_sequence_quantity_guard",
  "trg_order_quantity_adjustment_commission_snapshot_required_guard_01",
  "trg_order_quantity_adjustment_snapshotless_state_guard_01",
  "trg_order_quantity_adjustment_snapshotless_state_guard_02",
  "trg_order_quantity_adjustment_snapshotless_state_guard_03",
  "trg_order_quantity_adjustment_snapshotless_state_guard_04",
  "trg_order_quantity_adjustment_snapshotless_state_guard_05",
  "trg_order_quantity_adjustment_snapshotless_state_guard_06",
  "trg_order_quantity_adjustment_snapshotless_state_guard_07",
  "trg_order_quantity_adjustment_commission_math_required_guard_01",
  "trg_order_quantity_adjustment_commission_math_required_guard_02",
  "trg_order_quantity_adjustment_commission_math_zero_guard_01",
  "trg_order_quantity_adjustment_commission_math_zero_guard_02",
  "trg_order_quantity_adjustment_exact_tahawy_gross_arithmetic",
] as const;

test("migration 0353 installs the complete, unique 25-trigger guard set", () => {
  expect(triggerNames).toEqual(expectedTriggerNames);
  expect(new Set(triggerNames).size).toBe(25);
});

test("migration 0353 copies every adjustment column in identical source and destination order", () => {
  const copy = migration.match(
    /INSERT INTO order_quantity_adjustments_rebuild \(([\s\S]*?)\)\s*SELECT([\s\S]*?)\nFROM order_quantity_adjustments;/,
  );
  expect(copy).not.toBeNull();
  const destination = copy![1]!.split(",").map((column) => column.trim());
  const source = copy![2]!.split(",").map((column) => column.trim());
  expect(destination).toHaveLength(52);
  expect(source).toEqual(destination);
});

test("migration 0353 makes quantity-adjustment history append-only", () => {
  expect(trigger("trg_order_quantity_adjustment_no_update"))
    .toContain("RAISE(ABORT,'order quantity adjustments are append-only')");
  expect(trigger("trg_order_quantity_adjustment_no_delete"))
    .toContain("RAISE(ABORT,'order quantity adjustments are append-only')");
});

test("migration 0353 binds exact TAHAWY payer rows to the immutable order snapshot", () => {
  const body = trigger("trg_order_quantity_adjustment_exact_tahawy_payer_guard");
  for (const clause of [
    "commission_payer_tahawy_rule_version<>'commission-payer-v3-equal-125bp-tahawy'",
    "NEW.payer_rule_version IS NOT o.commission_payer_tahawy_rule_version",
    "NEW.original_payer_commission_total_tahawy IS NOT o.commission_total_tahawy",
    "NEW.original_payer_buyer_commission_tahawy IS NOT o.buyer_commission_tahawy",
    "NEW.original_payer_seller_commission_tahawy IS NOT o.seller_commission_tahawy",
    "NEW.original_payer_buyer_commission_tahawy IS NOT NEW.original_payer_seller_commission_tahawy",
    "NEW.remaining_payer_buyer_commission_tahawy IS NOT NEW.remaining_payer_seller_commission_tahawy",
    "NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NOT NEW.adjustment_cancelled_payer_seller_commission_tahawy",
  ]) expect(body).toContain(clause);

  const absenceGuard = trigger("trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard");
  expect(absenceGuard).toContain("commission_payer_tahawy_rule_version IS NULL");
  for (const column of [
    "payer_rule_version",
    "original_payer_commission_total_tahawy",
    "original_payer_buyer_commission_tahawy",
    "original_payer_seller_commission_tahawy",
    "previous_remaining_payer_commission_total_tahawy",
    "previous_remaining_payer_buyer_commission_tahawy",
    "previous_remaining_payer_seller_commission_tahawy",
    "remaining_payer_commission_total_tahawy",
    "remaining_payer_buyer_commission_tahawy",
    "remaining_payer_seller_commission_tahawy",
    "adjustment_cancelled_payer_commission_total_tahawy",
    "adjustment_cancelled_payer_buyer_commission_tahawy",
    "adjustment_cancelled_payer_seller_commission_tahawy",
    "cancelled_payer_commission_total_tahawy",
    "cancelled_payer_buyer_commission_tahawy",
    "cancelled_payer_seller_commission_tahawy",
  ]) expect(absenceGuard).toContain(`NEW.${column} IS NOT NULL`);
});

test("migration 0353 conserves exact payer balances across every cancellation sequence", () => {
  const body = trigger("trg_order_quantity_adjustment_exact_tahawy_conservation");
  for (const clause of [
    "NEW.previous_remaining_payer_buyer_commission_tahawy IS NOT",
    "NEW.original_payer_buyer_commission_tahawy IS NOT",
    "NEW.cancelled_payer_buyer_commission_tahawy IS NOT",
    "prior.cancelled_payer_buyer_commission_tahawy",
    "NEW.adjustment_cancelled_payer_buyer_commission_tahawy",
    "partial cancellation TAHAWY payer balances do not conserve across the adjustment sequence",
  ]) expect(body).toContain(clause);
});

test("migration 0353 enforces actor, order, merchant, currency, and pre-vault identity", () => {
  const body = trigger("trg_order_quantity_adjustment_parent_identity_guard");
  for (const clause of [
    "JOIN products p ON p.id=o.product_id AND p.owner_id=o.merchant_id",
    "JOIN users actor ON actor.id=NEW.actor_user_id",
    "o.status IN ('pending','accepted')",
    "NEW.currency=o.currency",
    "NEW.currency_minor_unit_precision=o.currency_minor_unit_precision",
    "NEW.currency_definition_version_id=o.currency_definition_version_id",
    "actor.role='customer'",
    "actor.role='merchant'",
    "NOT EXISTS(SELECT 1 FROM commission_pending_vault",
    "NOT EXISTS(SELECT 1 FROM commission_allocations",
  ]) expect(body).toContain(clause);
});

test("migration 0353 enforces ordered quantity and remaining-gross arithmetic", () => {
  const body = trigger("trg_order_quantity_adjustment_sequence_quantity_guard");
  for (const clause of [
    "NEW.sequence_number=COALESCE",
    "NEW.original_quantity=o.quantity",
    "o.total_minor=o.unit_price_minor*o.quantity",
    "NEW.accepted_quantity=NEW.requested_quantity",
    "NEW.remaining_quantity>0",
    "NEW.accepted_quantity<=o.quantity",
    "NEW.remaining_gross_minor=o.unit_price_minor*NEW.remaining_quantity",
  ]) expect(body).toContain(clause);
});

test("migration 0353 requires exact commission snapshots when commission is enabled", () => {
  const body = trigger("trg_order_quantity_adjustment_commission_snapshot_required_guard_01");
  for (const clause of [
    "o.commission_snapshot_required=1",
    "NEW.original_gross_minor=o.commission_basis_minor",
    "NEW.original_commission_minor=o.commission_total_minor",
    "NEW.original_buyer_commission_minor=o.buyer_commission_minor",
    "NEW.original_seller_commission_minor=o.seller_commission_minor",
  ]) expect(body).toContain(clause);
});

test("migration 0353 requires every snapshotless legacy field to remain in its exact zero/null state", () => {
  const expectedColumns = [
    ["commission_basis_minor", "referral_tree_rule_version", "referral_distribution_policy_version", "commission_destination_policy_version", "commission_policy_version", "commission_transaction_kind", "commission_rate_rule_version"],
    ["commission_rate_basis_points", "commission_payer_rule_version", "commission_payer", "commission_split_rule_version", "commission_total_minor", "buyer_commission_minor"],
    ["seller_commission_minor", "buyer_payable_total_minor", "seller_net_minor", "commission_payer_tahawy_rule_version", "commission_total_tahawy", "buyer_commission_tahawy"],
    ["seller_commission_tahawy", "budget_surplus_remainder_tahawy", "commission_payer_tahawy_snapshot_json", "commission_payer_tahawy_snapshot_sha256", "NEW.original_gross_minor=o.total_minor", "NEW.original_commission_minor=0"],
    ["NEW.original_buyer_commission_minor=0", "NEW.original_seller_commission_minor=0", "NEW.payer_rule_version IS NULL", "NEW.original_payer_seller_commission_tahawy IS NULL"],
    ["NEW.previous_remaining_payer_commission_total_tahawy IS NULL", "NEW.previous_remaining_payer_buyer_commission_tahawy IS NULL", "NEW.previous_remaining_payer_seller_commission_tahawy IS NULL", "NEW.remaining_payer_commission_total_tahawy IS NULL", "NEW.remaining_payer_buyer_commission_tahawy IS NULL", "NEW.remaining_payer_seller_commission_tahawy IS NULL"],
    ["NEW.adjustment_cancelled_payer_commission_total_tahawy IS NULL", "NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NULL", "NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NULL", "NEW.cancelled_payer_commission_total_tahawy IS NULL", "NEW.cancelled_payer_buyer_commission_tahawy IS NULL", "NEW.cancelled_payer_seller_commission_tahawy IS NULL"],
  ];
  for (let index = 1; index <= 7; index += 1) {
    const suffix = String(index).padStart(2, "0");
    const body = trigger(`trg_order_quantity_adjustment_snapshotless_state_guard_${suffix}`);
    expect(body).toContain("o.commission_snapshot_required=0");
    expect(body).toContain("RAISE(ABORT");
    for (const column of expectedColumns[index - 1]!) expect(body).toContain(column);
  }
});

test("migration 0353 preserves both approved snapshotless order states", () => {
  const body = trigger("trg_order_quantity_adjustment_snapshotless_state_guard_01");
  expect(body).toContain("o.commission_basis_minor IS NULL");
  expect(body).toContain("o.referral_tree_rule_version IS NULL");
  expect(body).toContain("o.referral_distribution_policy_version IS NULL");
  expect(body).toContain("o.commission_basis_minor IS 0");
  expect(body).toContain("o.referral_tree_rule_version IS 'registration-tree-v1-child-double-parent'");
  expect(body).toContain("o.referral_distribution_policy_version IS 'referral-distribution-v1-customer-tree-channel-fallback'");
});

test("migration 0353 preserves 250bp commission arithmetic for enabled snapshots", () => {
  const first = trigger("trg_order_quantity_adjustment_commission_math_required_guard_01");
  const second = trigger("trg_order_quantity_adjustment_commission_math_required_guard_02");
  for (const body of [first, second]) {
    expect(body).toContain("o.commission_snapshot_required=1");
    expect(body).toContain("commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'");
    expect(body).toContain("NEW.remaining_commission_minor");
  }
  expect(first).toContain("*250+5000)/10000");
  expect(second).toContain("NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor");
  expect(second).toContain("NEW.cancelled_buyer_commission_minor");
  expect(second).toContain("NEW.cancelled_seller_commission_minor");
});

test("migration 0353 forces all snapshotless commission amounts to zero", () => {
  const first = trigger("trg_order_quantity_adjustment_commission_math_zero_guard_01");
  const second = trigger("trg_order_quantity_adjustment_commission_math_zero_guard_02");
  for (const body of [first, second]) {
    expect(body).toContain("o.commission_snapshot_required=0");
    expect(body).toContain("RAISE(ABORT");
  }
  expect(first).toContain("NEW.adjustment_cancelled_commission_minor=0");
  expect(first).toContain("NEW.remaining_commission_minor=0");
  expect(second).toContain("NEW.remaining_buyer_commission_minor=0");
  expect(second).toContain("NEW.cancelled_seller_commission_minor=0");
});

test("migration 0353 enforces exact 1.25% TAHAWY shares against both remaining and cancelled gross", () => {
  const body = trigger("trg_order_quantity_adjustment_exact_tahawy_gross_arithmetic");
  expect(body).toContain("NEW.remaining_gross_minor");
  expect(body).toContain("NEW.adjustment_cancelled_gross_minor");
  expect(body).toContain("commission-payer-v3-equal-125bp-tahawy");
  expect(body).toContain("1250000");
  expect(body).toContain("CAST(substr(value,pos,1) AS INTEGER)*1250000+carry");
  expect(body).toContain("partial cancellation TAHAWY payer shares must equal exact 1.25% of remaining and cancelled gross");
});
