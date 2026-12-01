/**
 * Reviewed logical-family to physical-table map for the retroactive 250bp
 * read-only scan. A mapping is schema evidence, not proof that production has
 * applied the migration or that a consistent production snapshot was read.
 */
import { RETROACTIVE_DESCENDANT_FAMILIES, type RetroactiveDescendantFamilyId } from "./retroactive-descendant-family-ids";

type VerifiedTableMapping = {
  status: "verified_table";
  table: string;
  migration: string;
  allocationScope: "direct" | "parent_join_required";
  cursor: readonly string[];
  lineagePath?: readonly string[];
  discriminator?: { column: string; equals?: string; notEquals?: string; oneOf?: readonly string[] };
};

type VerifiedProjectionMapping = {
  status: "verified_projection";
  table: string;
  migration: string;
  allocationScope: "direct" | "parent_join_required";
  cursor: readonly string[];
  lineagePath?: readonly string[];
  discriminator: { column: string; equals?: string; notEquals?: string; oneOf?: readonly string[] };
};

type VerifiedViewMapping = {
  status: "verified_view";
  view: string;
  migration: string;
  allocationScope: "direct" | "parent_join_required";
  cursor: readonly string[];
  lineagePath?: readonly string[];
};

type UnverifiedMapping = {
  status: "not_verified";
  reason: "no_physical_table_in_reviewed_migrations" | "semantic_equivalence_not_proven" | "provider_evidence_not_integrated" | "allocation_lineage_not_proven";
};

export type RetroactiveDescendantFamilyMapping =
  | VerifiedTableMapping
  | VerifiedProjectionMapping
  | VerifiedViewMapping
  | UnverifiedMapping;

export const RETROACTIVE_DESCENDANT_FAMILY_MAP: Readonly<
  Record<RetroactiveDescendantFamilyId, RetroactiveDescendantFamilyMapping>
> = {
  commission_reserves: {
    status: "verified_projection",
    cursor: ["id"], table: "commission_reserves",
    migration: "migrations/0005_merchant_association_pool.sql", allocationScope: "direct",
    discriminator: { column: "bucket_key", oneOf: ["referral", "rounding"] },
  },
  commission_referral_reserve_balances: {
    status: "verified_view",
    view: "commission_referral_reserve_balances",
    migration: "migrations/0150_transaction_referral_target_and_route_roles.sql",
    allocationScope: "direct",
    cursor: ["reserve_id"],
  },
  commission_reserve_reclassifications: {
    status: "verified_table",
    cursor: ["id"], table: "commission_reserve_reclassifications",
    migration: "migrations/0122_referral_reserve_reclassification_ledger.sql", allocationScope: "direct",
  },
  referral_settlement_headers: {
    status: "verified_table",
    cursor: ["id"], table: "commission_referral_settlements",
    migration: "migrations/0122_referral_reserve_reclassification_ledger.sql", allocationScope: "direct",
  },
  referral_settlement_audit_events: {
    status: "verified_table",
    cursor: ["id"], table: "commission_referral_settlement_audit_events",
    migration: "migrations/0143_referral_settlement_actor_audit_ledger.sql", allocationScope: "direct",
  },
  referral_tree_rewards: {
    status: "verified_table",
    cursor: ["id"], table: "referral_tree_rewards",
    migration: "migrations/0064_fixed_commission_components_and_referral_ledgers.sql", allocationScope: "direct",
  },
  referral_tree_path_contributions: {
    status: "verified_table",
    cursor: ["id"], table: "referral_tree_reward_path_contributions",
    migration: "migrations/0148_referral_tree_path_contributions.sql", allocationScope: "direct",
  },
  transaction_referral_rewards: {
    status: "verified_table",
    cursor: ["id"], table: "transaction_referral_rewards",
    migration: "migrations/0064_fixed_commission_components_and_referral_ledgers.sql", allocationScope: "direct",
  },
  transaction_referral_route_participants: {
    status: "verified_table",
    cursor: ["id"], table: "transaction_referral_reward_route_participants",
    migration: "migrations/0150_transaction_referral_target_and_route_roles.sql", allocationScope: "direct",
  },
  stockout_route_intents: {
    status: "verified_table",
    cursor: ["allocation_id", "route_intent_id"],
    lineagePath: ["commission_allocations → stockout_route_fulfilled_evidence (allocation_id)", "stockout_route_fulfilled_evidence.route_intent_id → stockout_route_order_intents.id"], table: "stockout_route_order_intents",
    migration: "migrations/0120_stockout_route_order_evidence.sql", allocationScope: "parent_join_required",
  },
  stockout_legacy_fulfilled_evidence: {
    status: "verified_table",
    cursor: ["allocation_id"], table: "stockout_route_fulfilled_evidence",
    migration: "migrations/0120_stockout_route_order_evidence.sql", allocationScope: "direct",
  },
  stockout_route_chains: {
    status: "verified_table",
    cursor: ["allocation_id", "chain_id"],
    lineagePath: ["commission_allocations → stockout_route_order_fulfillment_evidence (allocation_id)", "stockout_route_order_fulfillment_evidence.snapshot_id → stockout_route_order_snapshots.id", "stockout_route_order_snapshots.chain_id → stockout_route_chains.id"], table: "stockout_route_chains",
    migration: "migrations/0146_stockout_route_chains_and_order_snapshots.sql", allocationScope: "parent_join_required",
  },
  stockout_route_hops: {
    status: "verified_table",
    cursor: ["allocation_id", "chain_id", "sequence_no"],
    lineagePath: ["commission_allocations → stockout_route_order_fulfillment_evidence (allocation_id)", "fulfillment.snapshot_id → stockout_route_order_snapshots.id", "snapshot/order/chain → stockout_route_order_snapshot_hops", "snapshot_hops.chain_id + hop_id → stockout_route_hops"], table: "stockout_route_hops",
    migration: "migrations/0146_stockout_route_chains_and_order_snapshots.sql", allocationScope: "parent_join_required",
  },
  stockout_route_legacy_hop_links: {
    status: "verified_table",
    cursor: ["allocation_id", "route_id"],
    lineagePath: ["commission_allocations → stockout_route_order_fulfillment_evidence", "fulfillment.snapshot_id → stockout_route_order_snapshots", "snapshot_hops.chain_id + hop_id → stockout_route_hops", "stockout_route_hops.chain_id + id → stockout_route_legacy_hop_links.chain_id + hop_id"], table: "stockout_route_legacy_hop_links",
    migration: "migrations/0146_stockout_route_chains_and_order_snapshots.sql", allocationScope: "parent_join_required",
  },
  stockout_restock_events: {
    status: "verified_table",
    cursor: ["merchant_id", "canonical_product_id", "restock_epoch", "id"],
    lineagePath: [
      "commission_allocations → stockout_route_order_fulfillment_evidence (allocation_id)",
      "fulfillment.snapshot_id + order_id → stockout_route_order_snapshots",
      "snapshot_hops.chain_id + hop_id → stockout_route_hops",
      "hop.source_merchant_id + canonical_product_id + source_restock_epoch → product_inventory_restock_events.merchant_id + canonical_product_id + restock_epoch",
    ],
    table: "product_inventory_restock_events",
    migration: "migrations/0172_product_inventory_restock_events.sql",
    allocationScope: "parent_join_required",
  },
  stockout_horizontal_entitlements: {
    status: "verified_table",
    cursor: ["allocation_id", "id"],
    table: "stockout_horizontal_entitlements",
    migration: "migrations/0174_stockout_horizontal_entitlement_epoch_cap.sql",
    allocationScope: "direct",
  },
  stockout_order_snapshots: {
    status: "verified_table",
    cursor: ["allocation_id", "snapshot_id"],
    lineagePath: ["commission_allocations → stockout_route_order_fulfillment_evidence (allocation_id)", "fulfillment.snapshot_id + order_id + chain_id → stockout_route_order_snapshots"], table: "stockout_route_order_snapshots",
    migration: "migrations/0146_stockout_route_chains_and_order_snapshots.sql", allocationScope: "parent_join_required",
  },
  stockout_order_snapshot_hops: {
    status: "verified_table",
    cursor: ["allocation_id", "sequence_no"],
    lineagePath: ["commission_allocations → stockout_route_order_fulfillment_evidence (allocation_id)", "fulfillment.snapshot_id + order_id + chain_id → stockout_route_order_snapshots", "snapshot.id + order_id + chain_id → stockout_route_order_snapshot_hops"], table: "stockout_route_order_snapshot_hops",
    migration: "migrations/0146_stockout_route_chains_and_order_snapshots.sql", allocationScope: "parent_join_required",
  },
  stockout_fulfillment_evidence: {
    status: "verified_table",
    cursor: ["allocation_id"], table: "stockout_route_order_fulfillment_evidence",
    migration: "migrations/0146_stockout_route_chains_and_order_snapshots.sql", allocationScope: "direct",
  },
  association_pool_rewards: {
    status: "verified_table",
    cursor: ["id"], table: "association_pool_rewards",
    migration: "migrations/0005_merchant_association_pool.sql", allocationScope: "direct",
  },
  association_reserves: {
    status: "verified_projection",
    cursor: ["id"], table: "commission_reserves",
    migration: "migrations/0005_merchant_association_pool.sql", allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "association" },
  },
  association_surplus_entries: {
    status: "verified_projection",
    cursor: ["id"], table: "budget_surplus_entries",
    migration: "migrations/0063_budget_surplus_unearned_commission.sql", allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "association" },
  },
  association_tahawy_rewards: {
    status: "verified_table",
    cursor: ["id"], table: "association_reward_tahawy",
    migration: "migrations/0069_association_reward_tahawy_ledger.sql", allocationScope: "direct",
  },
  tahawy_aggregation_entries: {
    status: "verified_table",
    cursor: ["source_entitlement_type", "source_entitlement_id", "id"],
    lineagePath: ["commission_allocations ← association_reward_tahawy.allocation_id OR referral_tree_rewards.allocation_id", "source_entitlement_type + source_entitlement_id → tahawy_aggregation_book_entries"],
    discriminator: { column: "source_entitlement_type", oneOf: ["association_reward_tahawy", "referral_tree_reward"] },
    table: "tahawy_aggregation_book_entries",
    migration: "migrations/0072_tahawy_aggregation_book.sql", allocationScope: "parent_join_required",
  },
  tahawy_component_accruals: {
    status: "verified_table",
    cursor: ["id"], table: "commission_component_accruals",
    migration: "migrations/0068_exact_tahawy_component_accrual_ledger.sql", allocationScope: "direct",
  },
  tahawy_budget_surplus_entries: {
    status: "verified_table",
    cursor: ["id"], table: "budget_surplus_tahawy_entries",
    migration: "migrations/0068_exact_tahawy_component_accrual_ledger.sql", allocationScope: "direct",
  },
  referral_budget_surplus_entries: {
    status: "verified_projection",
    cursor: ["id"], table: "budget_surplus_entries",
    migration: "migrations/0063_budget_surplus_unearned_commission.sql", allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "referral" },
  },
  other_budget_surplus_entries: {
    status: "verified_projection",
    cursor: ["id"], table: "budget_surplus_entries",
    migration: "migrations/0063_budget_surplus_unearned_commission.sql", allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "other" },
  },
  fx_rate_snapshots: {
    status: "verified_table",
    table: "exchange_rate_snapshots",
    migration: "migrations/0018_currency_conversion_snapshots.sql",
    allocationScope: "parent_join_required",
    cursor: ["allocation_id", "conversion_id", "id"],
    lineagePath: ["commission_allocations.order_id → orders.id", "orders.id ← currency_conversions.reference_id where reference_type='order'", "currency_conversions.id → conversion_id (joined-row identity)", "currency_conversions.rate_snapshot_id → exchange_rate_snapshots.id"],
  },
  fx_conversion_records: {
    status: "verified_table",
    table: "currency_conversions",
    migration: "migrations/0018_currency_conversion_snapshots.sql",
    allocationScope: "parent_join_required",
    cursor: ["id"],
    lineagePath: ["commission_allocations.order_id → orders.id", "orders.id ← currency_conversions.reference_id where reference_type='order'"],
    discriminator: { column: "reference_type", equals: "order" },
  },
  gold_reference_price_snapshots: {
    status: "not_verified", reason: "allocation_lineage_not_proven",
  },
  gold_reference_conversion_records: {
    status: "not_verified", reason: "allocation_lineage_not_proven",
  },
  external_payment_liability_evidence: {
    status: "not_verified", reason: "provider_evidence_not_integrated",
  },
};

export function getRetroactiveDescendantFamilyMapping(
  familyId: RetroactiveDescendantFamilyId,
): RetroactiveDescendantFamilyMapping {
  return RETROACTIVE_DESCENDANT_FAMILY_MAP[familyId];
}

export function listUnverifiedRetroactiveDescendantFamilies(): RetroactiveDescendantFamilyId[] {
  return RETROACTIVE_DESCENDANT_FAMILIES.filter(
    (familyId) => RETROACTIVE_DESCENDANT_FAMILY_MAP[familyId].status === "not_verified",
  );
}
