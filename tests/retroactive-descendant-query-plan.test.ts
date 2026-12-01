import { expect, test } from "bun:test";
import {
  buildRetroactiveDescendantQueryPlan,
  buildRetroactiveDescendantQueryPlanInventory,
} from "../src/lib/commerce/retroactive-descendant-query-plan";
import { RETROACTIVE_DESCENDANT_FAMILIES } from "../src/lib/commerce/retroactive-descendant-family-ids";

test("query plan inventory has one closed result per logical family", () => {
  const plans = buildRetroactiveDescendantQueryPlanInventory();
  for (const result of plans) {
    if (result.status === "ready") expect(result.plan.executionAuthorized).toBe(false);
  }
  expect(plans).toHaveLength(RETROACTIVE_DESCENDANT_FAMILIES.length);
  expect(plans.map((result) => result.status === "ready" ? result.plan.familyId : result.familyId))
    .toEqual([...RETROACTIVE_DESCENDANT_FAMILIES]);
});

test("every ready parent-joined plan carries explicit lineage and remains non-executable", () => {
  for (const result of buildRetroactiveDescendantQueryPlanInventory()) {
    if (result.status !== "ready") continue;
    expect(result.plan.readOnly).toBe(true);
    expect(result.plan.executionAuthorized).toBe(false);
    if (result.plan.allocationScope === "parent_join_required") {
      expect(result.plan.lineagePath?.length, result.plan.familyId).toBeGreaterThan(0);
    }
  }
});

test("unverified families are blocked from query planning", () => {
  for (const familyId of [
    "gold_reference_price_snapshots",
    "gold_reference_conversion_records",
    "external_payment_liability_evidence",
  ] as const) {
    expect(buildRetroactiveDescendantQueryPlan(familyId)).toMatchObject({
      status: "blocked",
      familyId,
    });
  }
});

test("shared ledger projections preserve exact filters and immutable cursors", () => {
  expect(buildRetroactiveDescendantQueryPlan("commission_reserves")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "table", name: "commission_reserves" },
      allocationScope: "direct",
      cursor: ["id"],
      discriminator: { column: "bucket_key", oneOf: ["referral", "rounding"] },
      readOnly: true,
    },
  });
  expect(buildRetroactiveDescendantQueryPlan("other_budget_surplus_entries")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "table", name: "budget_surplus_entries" },
      discriminator: { column: "bucket_key", equals: "other" },
      readOnly: true,
    },
  });
});

test("derived reserve balance view is planned as a read-only view", () => {
  expect(buildRetroactiveDescendantQueryPlan("commission_referral_reserve_balances")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "view", name: "commission_referral_reserve_balances" },
      cursor: ["reserve_id"],
      readOnly: true,
    },
  });
});


test("order-scoped stockout intents are planned only through their allocation-bearing fulfilled evidence", () => {
  expect(buildRetroactiveDescendantQueryPlan("stockout_route_intents")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "table", name: "stockout_route_order_intents" },
      allocationScope: "parent_join_required",
      cursor: ["allocation_id", "route_intent_id"],
      readOnly: true,
    },
  });
  expect(buildRetroactiveDescendantQueryPlan("stockout_legacy_fulfilled_evidence")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "table", name: "stockout_route_fulfilled_evidence" },
      allocationScope: "direct",
      cursor: ["allocation_id"],
      readOnly: true,
    },
  });
});


test("TAHAWY aggregation plans retain the source-entitlement discriminator", () => {
  expect(buildRetroactiveDescendantQueryPlan("tahawy_aggregation_entries")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "table", name: "tahawy_aggregation_book_entries" },
      allocationScope: "parent_join_required",
      cursor: ["source_entitlement_type", "source_entitlement_id", "id"],
      discriminator: {
        column: "source_entitlement_type",
        oneOf: ["association_reward_tahawy", "referral_tree_reward"],
      },
      readOnly: true,
      executionAuthorized: false,
    },
  });
});

test("FX conversions and rate snapshots are queryable through the fulfilled order allocation", () => {
  expect(buildRetroactiveDescendantQueryPlan("fx_conversion_records")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "table", name: "currency_conversions" },
      allocationScope: "parent_join_required",
      cursor: ["id"],
      lineagePath: [
        "commission_allocations.order_id → orders.id",
        "orders.id ← currency_conversions.reference_id where reference_type='order'",
      ],
      discriminator: { column: "reference_type", equals: "order" },
      readOnly: true,
    },
  });
  expect(buildRetroactiveDescendantQueryPlan("fx_rate_snapshots")).toMatchObject({
    status: "ready",
    plan: {
      source: { kind: "table", name: "exchange_rate_snapshots" },
      allocationScope: "parent_join_required",
      cursor: ["allocation_id", "conversion_id", "id"],
      lineagePath: [
        "commission_allocations.order_id → orders.id",
        "orders.id ← currency_conversions.reference_id where reference_type='order'",
        "currency_conversions.id → conversion_id (joined-row identity)",
        "currency_conversions.rate_snapshot_id → exchange_rate_snapshots.id",
      ],
      readOnly: true,
    },
  });
});
