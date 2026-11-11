/** Canonical logical family inventory for the retroactive commission scan. */
export const RETROACTIVE_DESCENDANT_FAMILIES = [
  "commission_reserves",
  "commission_reserve_reclassifications",
  "referral_settlement_headers",
  "referral_settlement_audit_events",
  "referral_tree_rewards",
  "referral_tree_path_contributions",
  "transaction_referral_rewards",
  "transaction_referral_route_participants",
  "stockout_route_intents",
  "stockout_route_chains",
  "stockout_route_hops",
  "stockout_route_legacy_hop_links",
  "stockout_order_snapshots",
  "stockout_order_snapshot_hops",
  "stockout_fulfillment_evidence",
  "association_pool_rewards",
  "association_reserves",
  "association_surplus_entries",
  "association_tahawy_rewards",
  "tahawy_aggregation_entries",
  "tahawy_component_accruals",
  "referral_budget_surplus_entries",
  "fx_conversion_evidence",
  "external_payment_liability_evidence",
] as const;

export type RetroactiveDescendantFamilyId = typeof RETROACTIVE_DESCENDANT_FAMILIES[number];
