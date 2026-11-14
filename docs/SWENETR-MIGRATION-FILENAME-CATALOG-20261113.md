# SWENETR — Migration Filename Catalog

**Artifact:** CORE-DB-001  
**Date:** 2026-11-13  
**Branch inspected:** `docs/parallel-development-engine-20261110`  
**Evidence status:** repository directory metadata inventory only; SQL bodies and runtime application order have not been audited.

## Scope

This catalog records the migration files visible in the branch directory, their filename sequence, blob SHA and byte size. It is not proof that migrations have been applied to any database, nor a semantic review of their SQL.

## Inventory summary

- Migration files found in the 2026-11-13 base inventory: **207**; five AI integrity migrations were added on 2026-11-14, bringing the observed total to **213**.
- Numeric range after the 2026-11-14 additions: **0001–0206**
- Missing numeric prefixes within that range: **0054, 0133, 0142**
- Duplicate numeric prefixes: **0201: 0201_ai_action_manifest_ledger.sql + 0201_ai_completed_read_requires_output.sql; 0202: 0202_ai_completed_read_requires_exact_evidence.sql + 0202_stockout_route_hop_requires_three_fulfilled_sales.sql; 0116: 0116_stockout_receiver_must_be_merchant.sql + 0116_tahawy_aggregation_source_reservation.sql; 0117: 0117_stockout_route_notification_status_guard.sql + 0117_tahawy_claim_requires_fulfilled_order.sql; 0118: 0118_association_tahawy_floor_remainder_surplus.sql + 0118_stockout_notification_identity_immutable.sql + 0118_stockout_notifications_are_append_only.sql; 0119: 0119_scope_notification_audit_guards.sql + 0119_tahawy_aggregation_source_amount_required.sql; 0122: 0122_association_requires_three_fulfilled_sales.sql + 0122_referral_reserve_reclassification_ledger.sql; 0123: 0123_referral_reserve_net_pool_conservation.sql + 0123_stockout_route_requires_real_sales.sql; 0180: 0180_association_requires_in_stock_matching_product.sql + 0180_referral_tree_reward_payout_disabled.sql**
- Migration `0202_stockout_route_hop_requires_three_fulfilled_sales.sql` was added after the initial inventory to close the source-merchant eligibility gap; it has not been applied to a deployed database.
- Five AI integrity migrations were added after the base inventory: `0201_ai_completed_read_requires_output.sql`, `0202_ai_completed_read_requires_exact_evidence.sql`, `0203_ai_task_output_requires_completed_status.sql`, `0204_ai_success_requires_persisted_result.sql`, and `0205_ai_task_runs_start_queued.sql`, and `0206_ai_persisted_result_completion_only.sql`.
- The `0201` and `0202` duplicate prefixes are ordered deterministically by the complete filename under lexical migration ordering. The new AI guards do not depend on the corresponding same-prefix stockout/action-manifest migrations; confirm the configured D1 runner's lexical order before any deployment. No production database migration is claimed.

## Sequence anomalies requiring review

- `0054`: no file with this numeric prefix was returned by the branch directory listing.
- `0133`: no file with this numeric prefix was returned by the branch directory listing.
- `0142`: no file with this numeric prefix was returned by the branch directory listing.

- `0116`: `0116_stockout_receiver_must_be_merchant.sql` and `0116_tahawy_aggregation_source_reservation.sql` share the same numeric prefix. Confirm the migration runner's lexical ordering and whether this is intentional.
- `0117`: `0117_stockout_route_notification_status_guard.sql` and `0117_tahawy_claim_requires_fulfilled_order.sql` share the same numeric prefix. Confirm the migration runner's lexical ordering and whether this is intentional.
- `0118`: `0118_association_tahawy_floor_remainder_surplus.sql` and `0118_stockout_notification_identity_immutable.sql` and `0118_stockout_notifications_are_append_only.sql` share the same numeric prefix. Confirm the migration runner's lexical ordering and whether this is intentional.
- `0119`: `0119_scope_notification_audit_guards.sql` and `0119_tahawy_aggregation_source_amount_required.sql` share the same numeric prefix. Confirm the migration runner's lexical ordering and whether this is intentional.
- `0122`: `0122_association_requires_three_fulfilled_sales.sql` and `0122_referral_reserve_reclassification_ledger.sql` share the same numeric prefix. Confirm the migration runner's lexical ordering and whether this is intentional.
- `0123`: `0123_referral_reserve_net_pool_conservation.sql` and `0123_stockout_route_requires_real_sales.sql` share the same numeric prefix. Confirm the migration runner's lexical ordering and whether this is intentional.
- `0180`: `0180_association_requires_in_stock_matching_product.sql` and `0180_referral_tree_reward_payout_disabled.sql` share the same numeric prefix. Confirm the migration runner's lexical ordering and whether this is intentional.
- `0201`: `0201_ai_action_manifest_ledger.sql` and `0201_ai_completed_read_requires_output.sql` share the same numeric prefix.
- `0202`: `0202_ai_completed_read_requires_exact_evidence.sql` and `0202_stockout_route_hop_requires_three_fulfilled_sales.sql` share the same numeric prefix.

These are filename-level observations only. A missing prefix may be intentional, and duplicate prefixes may still be deterministically ordered by full filename. Neither should be changed without checking migration tooling, deployment history and database migration records.

## Complete filename and blob inventory

| Prefix | Migration file | Blob SHA | Bytes |
|---:|---|---|---:|
| 0001 | `0001_init.sql` | `16eb903716bcccadf5656e5ff20f4d454ef3cf91` | 496 |
| 0002 | `0002_commerce_core.sql` | `95a63b71fc0a104f79212d435bc4eb647e2c94d3` | 2582 |
| 0003 | `0003_rate_limits.sql` | `0a17af725b014254f8f9be5791f9c5e1cc24b837` | 371 |
| 0004 | `0004_storefront_taxonomy_feedback.sql` | `3763d140a82fcf27e62d713f79d28021e1f67dce` | 722 |
| 0005 | `0005_merchant_association_pool.sql` | `3a3cf9d914533765607a282586b62c515c69b247` | 9523 |
| 0006 | `0006_fulfillment_ledger_invariant.sql` | `bf14fa9c020cf66beeb09b45ffa0b04b35119f41` | 870 |
| 0007 | `0007_remove_manual_design_seed_products.sql` | `5940fa7981839d10995d101cb34830c7b0026968` | 817 |
| 0008 | `0008_commission_order_consistency.sql` | `15482469e2cbd8e752cdd20b92bb3624ca814c5d` | 1076 |
| 0009 | `0009_order_snapshot_integrity.sql` | `6d61a99204a3284d903a92a43790b3f495cc184b` | 1723 |
| 0010 | `0010_order_state_machine.sql` | `e0aa6aba7c29cf4eafc8558a6a4fb09e3e1f7512` | 594 |
| 0011 | `0011_order_merchant_product_consistency.sql` | `3707e466ae57a671197f04970962cfe2825301ed` | 612 |
| 0012 | `0012_allocated_order_cannot_be_cancelled.sql` | `f55997b0fba5d844dbc1c598f0da5273c73a901f` | 656 |
| 0013 | `0013_product_owner_immutable_after_orders.sql` | `35e5bbda0bce713119bb4b3b2b34922653ec28f8` | 550 |
| 0014 | `0014_commission_reserve_terminal_states.sql` | `3f03ae2c690842c8fbf7233702d35324b794c21c` | 489 |
| 0015 | `0015_commission_reserve_initial_status_guard.sql` | `3fcc5b54ec71db6133c7128d044acc5c0f2d9950` | 372 |
| 0016 | `0016_commission_reserve_split_cap.sql` | `c8738f6899a8ee56300f05ad4da8f04a6c5ebfa3` | 1571 |
| 0017 | `0017_commission_rounding_reserve_fail_closed.sql` | `36bd9e91a9553daa922d883244df8e6f8580d67a` | 813 |
| 0018 | `0018_currency_conversion_snapshots.sql` | `a639d830526f24895f334cb4490d385d63aea63d` | 3946 |
| 0019 | `0019_gold_reference_fx_fallback.sql` | `8986f95fb35aa4246d4defd9abd6f279e88fd669` | 3928 |
| 0020 | `0020_gold_reference_timestamp_instant_match.sql` | `badaadb96680fa10d8b2f863eb3c41bad3073dd0` | 1234 |
| 0021 | `0021_currency_snapshot_timestamp_integrity.sql` | `ed960c88f7ec9eaa8f7d49710dd8a040b61203af` | 1531 |
| 0022 | `0022_currency_conversion_idempotency_payload.sql` | `c62c2ddfe02bac68e0e09c45ca6b736535d6cb54` | 1514 |
| 0023 | `0023_currency_conversion_rule_version.sql` | `85438920b15ee1510d0dc3af4f550b5460de5330` | 503 |
| 0024 | `0024_gold_reference_conversion_rule_version.sql` | `b7d8dd4d1b01715614ded77be894d48f89781f80` | 481 |
| 0025 | `0025_gold_same_currency_identity.sql` | `20bd004a61984851f42cd7a27937b31d4569306f` | 965 |
| 0026 | `0026_gold_effective_instant_comparison.sql` | `2a84bba56d07dbe6616f28498220b63d04bb6c73` | 1097 |
| 0027 | `0027_gold_timestamp_precision.sql` | `4fd56be78e29ba394d8da67ac2f61973d69a5354` | 571 |
| 0028 | `0028_included_price_commission_basis.sql` | `e42252f29a9986a0cdf526eaebfa234d11dfce2a` | 2349 |
| 0029 | `0029_commission_reserve_reversal_guard.sql` | `c20252170cca1e6726e6c65f54b0c252e94d4f23` | 437 |
| 0030 | `0030_allocated_order_attribution_immutable.sql` | `26ab0699b495387aa7efc3b3af3e56992b5290bb` | 1394 |
| 0031 | `0031_association_reward_ledger_immutable.sql` | `60c1272aeaf179f39559f1188ff885bbe23af180` | 1056 |
| 0032 | `0032_association_pool_conservation.sql` | `ebbc31b3207ed13a8ca2cf217fba9c210001c3e0` | 1510 |
| 0033 | `0033_commission_reserve_identity_immutable.sql` | `ff5818a8d0dc1563dc7030263a28f8b7e0a1d8e6` | 479 |
| 0034 | `0034_commission_allocation_financial_facts_immutable.sql` | `2c4243e1f53dcecad6beda4e4369dc2b554edade` | 1354 |
| 0035 | `0035_commission_allocation_identity_immutable.sql` | `c2089c30f04bdb9db79a205eb422e2b5455e542e` | 1252 |
| 0036 | `0036_commission_reserve_id_immutable.sql` | `be77b946080994c197ec415e1ec5691fb2168df8` | 376 |
| 0037 | `0037_association_reward_id_immutable.sql` | `dbcdf8633d8463299c7abf348177d2a8b216d1d4` | 309 |
| 0038 | `0038_association_reward_terminal_status_immutable.sql` | `cd0936ea196844571d0c86680ad90bd01cd1d364` | 502 |
| 0039 | `0039_association_reward_reconciliation_guard.sql` | `7c709afc81df4209540597b7c175624be9fe9209` | 819 |
| 0040 | `0040_commission_reserve_terminal_status_immutable.sql` | `7c5ed93cc0da5e88379830b047fd0a559fcee2be` | 425 |
| 0041 | `0041_commission_reserve_reason_bucket_consistency.sql` | `eee3ad314dbafbdd20ce2f38de86bec822131ad5` | 1157 |
| 0042 | `0042_association_reward_allocation_consistency.sql` | `fefdab0d725460e79a4bb817d4dda01047cc38d0` | 1075 |
| 0043 | `0043_commission_allocation_split_rule.sql` | `eee3eea2e6bea969fb113520598d74c03c78a628` | 1012 |
| 0044 | `0044_commission_allocation_terminal_status_immutable.sql` | `3a1232b216a72467bab7f20a4fadc30f223da4c1` | 523 |
| 0045 | `0045_commission_allocation_initial_status_guard.sql` | `82b509c5254681d32bcf6b9207bf0d2024f64bfa` | 410 |
| 0046 | `0046_commission_allocation_reconciliation_guard.sql` | `5c3bb9d98330e3590cf16da8a011b9225e2b8b6c` | 655 |
| 0047 | `0047_commission_reserve_positive_amount.sql` | `94aa8c3bd099d6e99ae589190161347cf16c2962` | 767 |
| 0048 | `0048_association_reward_positive_amount.sql` | `443d9dd2d22c1e478e45a85eb4ad74704f5ca26b` | 714 |
| 0049 | `0049_association_reward_eligibility_database_guard.sql` | `73af39869f4de80f08c37d23a81346cfd661a159` | 1232 |
| 0050 | `0050_commerce_currency_code_shape.sql` | `c9d8d56f160ce14cb04bae7dd5393290175da94a` | 1452 |
| 0051 | `0051_payout_release_fail_closed.sql` | `94f28534d1e6363a78ecbffce12dc03d27cec27d` | 1111 |
| 0052 | `0052_currency_conversion_settlement_fail_closed.sql` | `92579d66494a6ee019360c083cc0c5e60b23f758` | 507 |
| 0053 | `0053_payout_status_fail_closed.sql` | `bbb529e24b36341436659447d21b71ef327e4f50` | 1467 |
| 0055 | `0055_commerce_money_safe_integer_bounds.sql` | `5182474c7f6c1187be22d67bb0b6f69d6c060c82` | 3552 |
| 0056 | `0056_inventory_safe_integer_bounds.sql` | `1b6006a686ead31a88c1f0da6cf3c603fbddedeb` | 1302 |
| 0057 | `0057_association_reserve_pool_cap_update.sql` | `633d14e4207ef0d07d5febb7c0ca35fe21613334` | 1019 |
| 0058 | `0058_legacy_payout_status_transition_guard.sql` | `cbd83ad36dc49f058ad831ca0ae583a5450d88b2` | 914 |
| 0059 | `0059_legacy_paid_ledger_status_immutable.sql` | `4c8f5be5126abcab049f304abd5efc327072b230` | 829 |
| 0060 | `0060_order_request_idempotency.sql` | `8ceeb9048fa6ab41c9a656cc5740ef5f0e757cdc` | 326 |
| 0061 | `0061_commission_basis_matches_merchant_sale_total.sql` | `14af6a103ce3e0ee80cca2640dfc64db989d0ee4` | 854 |
| 0062 | `0062_order_snapshot_immutable.sql` | `6485bee414dcafd03fd065154d116b236c9c4d63` | 1518 |
| 0063 | `0063_budget_surplus_unearned_commission.sql` | `518e638d85e2bd3b930ee522df0e076fdf538328` | 7522 |
| 0064 | `0064_fixed_commission_components_and_referral_ledgers.sql` | `067d6199aa3b631f33f0c7152da9cffbf63e38f3` | 5905 |
| 0065 | `0065_versioned_commission_split_guard.sql` | `1be396588c1db85606c7a9316aac5fac0356122d` | 3026 |
| 0066 | `0066_referral_tree_foundation_and_payout_gates.sql` | `47b3f4bce567d5f53eca4d7180b2b644b34bb6ee` | 3854 |
| 0067 | `0067_referral_component_caps.sql` | `477ee6c974d76f0470b3880504f8e4ef594d3fe5` | 1751 |
| 0068 | `0068_exact_tahawy_component_accrual_ledger.sql` | `e4494ee6dfb06f07ecafc1087ba609afd51c5c4e` | 4277 |
| 0069 | `0069_association_reward_tahawy_ledger.sql` | `b8efc18ac88135c8c8080ea5b9345f9adbd4e5ac` | 3444 |
| 0070 | `0070_order_customer_account_link.sql` | `cca4ed6df9c5025b5b62cc51a3609417a9e7013d` | 954 |
| 0071 | `0071_referral_tree_reward_tahawy.sql` | `3cf0506d8cc9f2f236014726a88122ab8165d74e` | 454 |
| 0072 | `0072_tahawy_aggregation_book.sql` | `58425779d13405e3b9361058853b63d6f1e735dc` | 5241 |
| 0073 | `0073_currency_conversion_canonical_identity.sql` | `e19df1f9ce199d4ef27268aedec7ff58649f8653` | 484 |
| 0074 | `0074_tahawy_aggregation_fx_snapshot_consistency.sql` | `b52286063f86bbfd8f9528b4cc1a48cd9084f466` | 716 |
| 0075 | `0075_tahawy_aggregation_source_owner_guard.sql` | `af9aa950d312a640e8303b5597db855218f396d1` | 1307 |
| 0076 | `0076_association_tahawy_pool_context_guard.sql` | `bc9574dfe9cb46900c5d11927cff0c36ffa6ac14` | 1632 |
| 0077 | `0077_tahawy_aggregation_active_source_guard.sql` | `4c6359382ba888f87c248f133e5a7fc673cfc518` | 900 |
| 0078 | `0078_association_tahawy_aggregate_pool_cap.sql` | `42f8f8bc983acb5684a17739a66f611b42c60a33` | 3090 |
| 0079 | `0079_tahawy_source_reversal_requires_compensation.sql` | `5dd7418ff0fcd1067b19ed8e0f9bd72485db495b` | 1803 |
| 0080 | `0080_tahawy_source_terminal_states_immutable.sql` | `57e7797a3a58fa04187354a1e4baa13c5f2e31eb` | 862 |
| 0081 | `0081_budget_surplus_exact_safe_integer.sql` | `16a2929a37f741fc1d739855d35a5b1b0ce4d5a9` | 605 |
| 0082 | `0082_commission_reserve_exact_safe_integer.sql` | `05ec4d094ef30ac214b0964595189ef85a22b05d` | 583 |
| 0083 | `0083_commission_allocation_exact_safe_integers.sql` | `2fa65e82f08a80899b6c02a82c986a8d7c8222c1` | 1424 |
| 0084 | `0084_referral_reward_exact_safe_integers.sql` | `0e8d3ef4cb3f1944d0e746d87ad193c04b265844` | 870 |
| 0085 | `0085_association_pool_reward_exact_safe_integer.sql` | `4d888d7423c49b7636f61a35c12aad7b79b5c4ef` | 594 |
| 0086 | `0086_referral_and_component_terminal_states_immutable.sql` | `263eb2d033047e452a5afa3ce63eb50d5557c030` | 880 |
| 0087 | `0087_referral_edge_reversal_immutable.sql` | `26ea23cf3b671be5ea496bb8c07c2f7a47274de0` | 464 |
| 0088 | `0088_rejected_referral_edge_immutable.sql` | `58e62261c1e81bb94461bc46154a3d846e86c88e` | 453 |
| 0089 | `0089_commission_referral_components_immutable.sql` | `66c7adc03be2c9cd8c1127ed360c3bc85c33b143` | 679 |
| 0090 | `0090_commission_reserve_update_exact_safe_integer.sql` | `48699380e7fdbf5efbb4abfdcdb727c30851831f` | 529 |
| 0091 | `0091_tahawy_component_accrual_settlement_fail_closed.sql` | `b195a4ee634225b3a835d91b0a8802ee34c88cc9` | 785 |
| 0092 | `0092_tahawy_idempotency_keys_nonblank.sql` | `74fcf43b98828506726988d81f35afce69574ea2` | 664 |
| 0093 | `0093_association_tahawy_settlement_fail_closed.sql` | `1e56817653994f68188901bec08ef1755e0bc387` | 774 |
| 0094 | `0094_tahawy_idempotency_ascii_whitespace.sql` | `bae8233704ba9930f4d45aa54ca56291bf64cc9e` | 903 |
| 0095 | `0095_referral_rewards_positive_amount.sql` | `09c2ed39a82f2631cf7d83888560b41b6e176847` | 1236 |
| 0096 | `0096_referral_tree_cycle_guard.sql` | `83fc0b56329bb28c84ed607ebe3183087ed06760` | 839 |
| 0097 | `0097_referral_reward_allocation_consistency.sql` | `717053bdc56eed5f1921a64a8a409d1b9152c137` | 1043 |
| 0098 | `0098_order_snapshot_guard_exception.sql` | `605f8010eaef493040acc4d925fb68ff474d2512` | 1575 |
| 0099 | `0099_referral_reward_update_component_caps.sql` | `557ff622249e2f2c10d3679cac1a696d28c1d06d` | 2095 |
| 0100 | `0100_referral_reward_update_allocation_consistency.sql` | `4f65354670c59203d6baac9f50d5a7c2028d82ce` | 1142 |
| 0101 | `0101_association_reward_update_pool_cap.sql` | `9312548509ca1eb1aa661be0edc0680ca0911559` | 1228 |
| 0102 | `0102_association_reward_update_pool_cap_includes_surplus.sql` | `353930a912fc32ccccafb18a7bbc67e40aa08122` | 1146 |
| 0103 | `0103_referral_rewards_share_pool_conservation.sql` | `f807a5882738d457e319cc297fe8b790379f6394` | 6157 |
| 0104 | `0104_budget_surplus_referral_share_conservation.sql` | `08c8e6058c413e39fc9c4c1d42cb794a60ab1e7f` | 1219 |
| 0105 | `0105_referral_code_collision_resistance.sql` | `e82e848d59881dcbb40cae2bf30c2f8a4c6e63a4` | 894 |
| 0106 | `0106_owner_policy_settings_audit.sql` | `eecd7151cc8b9c59a09f068e82ba48274527bafc` | 2867 |
| 0107 | `0107_owner_policy_audit_state_guard.sql` | `4ba3460f67bd775fdee6461da63999c2d52b44eb` | 623 |
| 0108 | `0108_stockout_referral_routes.sql` | `28d2269a9e87a42cb5f46a650054216fddedaff8` | 3678 |
| 0109 | `0109_stockout_route_sequence_guard.sql` | `3e26154e77bf21da03765bcef29db3895808a55a` | 608 |
| 0110 | `0110_stockout_route_verified_identity_guard.sql` | `c2578af007724b9f856c76d77bd11153a78d4f80` | 634 |
| 0111 | `0111_stockout_route_year_and_fulfilled_sales_guard.sql` | `5a3cc0effb702a30f7abe061d124c13b146dfb51` | 1048 |
| 0112 | `0112_stockout_route_hide_requires_final_notified_attempt.sql` | `1598a54e82447a5d2b84ba8bf0daa70e8f1832c0` | 519 |
| 0113 | `0113_stockout_next_attempt_requires_notification.sql` | `5c22649d35a583404c4fe7a2b4eb9e551fa5a282` | 681 |
| 0114 | `0114_stockout_referral_notifications.sql` | `469cbb164bd2f13ca36378457a9a22af14a94515` | 762 |
| 0115 | `0115_stockout_final_route_hides_origin_product.sql` | `1006f1c8dfc8f08a016f145f7c410304c16db7fe` | 690 |
| 0116 | `0116_stockout_receiver_must_be_merchant.sql` | `3d250be73189aa455d61e89a65a93fc3e61a8cb9` | 660 |
| 0116 | `0116_tahawy_aggregation_source_reservation.sql` | `1a6ff6442c9b6b2925075ed7cf17853d2f6aab9f` | 2259 |
| 0117 | `0117_stockout_route_notification_status_guard.sql` | `8a3eca27277de82b2c03dd75a2a86f4f294d7af3` | 861 |
| 0117 | `0117_tahawy_claim_requires_fulfilled_order.sql` | `7a01de38c3bbc96befa96f9b5f1d399bce819bf6` | 976 |
| 0118 | `0118_association_tahawy_floor_remainder_surplus.sql` | `528d893a40d9004ae04b762564c4511d90d54eff` | 5550 |
| 0118 | `0118_stockout_notification_identity_immutable.sql` | `c55bade0ce39a780adf79894fbd8be70b2f3f3ea` | 488 |
| 0118 | `0118_stockout_notifications_are_append_only.sql` | `edf5a2c3caf74d1b9ad85ca5f69dedc7c437ccde` | 819 |
| 0119 | `0119_scope_notification_audit_guards.sql` | `bd4bfb2db6dce9a8ff6ee84d9d6b1d96774aeb5f` | 1140 |
| 0119 | `0119_tahawy_aggregation_source_amount_required.sql` | `6a645796fcc6d65b2cf158376830eedc750d755b` | 1451 |
| 0120 | `0120_stockout_route_order_evidence.sql` | `d8e2ae5ecf671583562870a5de02c591840e7b45` | 5783 |
| 0121 | `0121_budget_surplus_referral_remainder_reason.sql` | `fe5a7f19c5885593eb81333ca70fb7e5cffd864a` | 16295 |
| 0122 | `0122_association_requires_three_fulfilled_sales.sql` | `2e533106117731a13ee6bee3197184384737f348` | 3182 |
| 0122 | `0122_referral_reserve_reclassification_ledger.sql` | `03265cc2a88f679c914d274af58a1f283a3b1621` | 10576 |
| 0123 | `0123_referral_reserve_net_pool_conservation.sql` | `818da62c53b5c96cb55900d54f536eb8700bcbc3` | 10210 |
| 0123 | `0123_stockout_route_requires_real_sales.sql` | `062677681f6143778a3585c4a0cf1299526e799d` | 1598 |
| 0124 | `0124_stockout_year_guard_uses_canonical_identity.sql` | `a894151f804f69a5841bc74c5ab2cd55eb6f9ae8` | 1054 |
| 0125 | `0125_stockout_notification_delete_guard.sql` | `09a1991aaa7500003aef85f9d0f3e504dfea427f` | 414 |
| 0126 | `0126_stockout_notification_audit_fields_immutable.sql` | `be8d1f1c0b632bb10dba4136aeac681b342b96f7` | 692 |
| 0127 | `0127_scope_stockout_notification_audit_immutability.sql` | `f126cfbfee7034f776a38465e4dbdd5a1c73c341` | 775 |
| 0128 | `0128_prevent_notification_reclassification_into_stockout_audit.sql` | `c7079ef295616d4dd9937f8151e9f971dae8cd25` | 880 |
| 0129 | `0129_stockout_intent_order_idempotency_immutable.sql` | `9b5c377be47f9a98a7e7c0e77792e32d5b9e952e` | 529 |
| 0130 | `0130_referral_reward_updates_require_reclassification.sql` | `671fbab01431d1a190e75b716f2d650e54c17fe0` | 2324 |
| 0131 | `0131_referral_reward_attribution_immutable.sql` | `19b04f7fec2a867da0f1796227a58a80fd9610f8` | 1633 |
| 0132 | `0132_referral_reward_attribution_immutable_after_settlement.sql` | `b7a1454ea4ac2f755d56c171ead94b3380592de0` | 1428 |
| 0134 | `0134_referral_settlement_canonical_commit_timestamp.sql` | `937a515ec47707cc11f26c874c55da897f2b25ae` | 713 |
| 0135 | `0135_referral_settlement_idempotency_key_canonical.sql` | `eedacecce19e8a82c59cca295aa051b6bed8af6e` | 1173 |
| 0136 | `0136_referral_settlement_attribution_snapshot_json_contract.sql` | `4e21dc321007ee67deab59167867a41463c5bed6` | 4193 |
| 0137 | `0137_referral_settlement_role_evidence_snapshot_v2.sql` | `25e1ed9732eb2d361088f8b2f943116bafafe5a4` | 11593 |
| 0138 | `0138_referral_reward_beneficiary_snapshot_guard.sql` | `5cfe8239eb0942f747c96eeed84e0f4d6fd81e6a` | 2978 |
| 0139 | `0139_referral_settlement_ancestry_snapshot_evidence_guard.sql` | `65e8d00998b3c64adc46207d0dd5e9414298151a` | 13229 |
| 0140 | `0140_referral_reward_identity_append_only.sql` | `0678678e5f0baca0bb4293b63cfcbf4e316487a5` | 989 |
| 0141 | `0141_referral_settlement_beneficiary_cohort_guard.sql` | `92dc5e1c36db268c2e5210eec96499d27fd34b4c` | 2872 |
| 0143 | `0143_referral_settlement_actor_audit_ledger.sql` | `80a395a2b3ef2f210158b903a6e346a26dcfb274` | 3233 |
| 0144 | `0144_referral_settlement_seller_ancestry_snapshot_guard.sql` | `6145832d8bd3a344defb2ea543a570843283d5ea` | 4189 |
| 0145 | `0145_referral_settlement_multi_merchant_ancestry_guard.sql` | `67089008a90309937c4c4d3a9ea249732ed74e5a` | 4687 |
| 0146 | `0146_stockout_route_chains_and_order_snapshots.sql` | `73842ea0c898e70956b0d355c861eabb9999059f` | 17474 |
| 0147 | `0147_stockout_route_product_chain_exclusivity.sql` | `8522fb9161f5966833c9e1af15a8a6e5f81e7cdd` | 1549 |
| 0148 | `0148_referral_tree_path_contributions.sql` | `245c2d3b825738ee0c36b7a832ef14262ae23784` | 12864 |
| 0149 | `0149_referral_settlement_v2_route_snapshot_guard.sql` | `d3cc835e0ae2485d3a0c5debd368564ab8c18452` | 19228 |
| 0150 | `0150_transaction_referral_target_and_route_roles.sql` | `2016aba9464a3fe6f4bf6f38bfec70882753cee0` | 38301 |
| 0151 | `0151_commission_rate_250bp_versioned.sql` | `cc69cebc5c3a981799372409e2f3af94bea296e7` | 1564 |
| 0152 | `0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql` | `56064eba38f2dfe91cacf18bd1161d443321a9f8` | 1246 |
| 0153 | `0153_customer_referral_entitlement_exclusion.sql` | `7d988c3d27d1df10ff6eabbd148b038cc94c6c52` | 1407 |
| 0154 | `0154_customer_ancestry_snapshot_guard_update.sql` | `f2a9ab01241f84843e4d03e0e9acc4efbabccaec` | 17667 |
| 0155 | `0155_transaction_referral_excludes_terminal_executor.sql` | `efbbbac280da7ec0789934233833c1a400f67f5d` | 2463 |
| 0156 | `0156_fail_closed_terminal_source_transitions.sql` | `1b25c834aef55f7017df3a8adaaa1db181e89514` | 2344 |
| 0157 | `0157_association_tahawy_reversal_requires_paired_controls.sql` | `8d9117f9e373a8facaff66c9439d5e07825e3b50` | 934 |
| 0158 | `0158_association_seller_exclusion_guards.sql` | `1b6d428c62f9e21ea5b41dc9a68cd61598009efb` | 2169 |
| 0159 | `0159_exact_association_tahawy_decimal_pool_sum.sql` | `9eed156f73f8fa93c51fd625f8b7c4ab00166ac0` | 6216 |
| 0160 | `0160_fail_closed_referral_tree_terminal_transitions.sql` | `06330fb965c5decddc870c648456fedcd81b774e` | 644 |
| 0161 | `0161_referral_tree_path_contributions_no_replace.sql` | `8e14c4142db7f28f86b5fbcfd90647598b9d545d` | 909 |
| 0162 | `0162_transaction_referral_route_participants_no_replace.sql` | `10470ff8ac07abe39569ef569a11ef932c14fa99` | 868 |
| 0163 | `0163_referral_settlement_ledger_no_replace.sql` | `74c737169e963324a4d27eb9d459285fcf3485e4` | 1260 |
| 0164 | `0164_financial_ledgers_no_replace.sql` | `58b0ad922e9f73f1682b778bb5c1528faf8e4a81` | 4305 |
| 0165 | `0165_tahawy_component_and_surplus_no_replace.sql` | `525bf4ce3428f369b7d571278601b1689449b1e1` | 1222 |
| 0166 | `0166_referral_and_stockout_evidence_no_replace.sql` | `d57c5bf3128863bcc8bc1057481b863b4672682f` | 5487 |
| 0167 | `0167_association_eligibility_evidence_no_replace.sql` | `375d5931068a637ed86646defadc340c7981550e` | 995 |
| 0168 | `0168_fx_and_owner_policy_ledgers_no_replace.sql` | `8431058be78716672fadc1ea01f443c585e57ded` | 3036 |
| 0169 | `0169_gold_reference_settlement_fail_closed.sql` | `4861557515cc85b5631b9a48cc106863472bb85e` | 591 |
| 0170 | `0170_fx_timestamp_precision.sql` | `a476e777b2e988a0a69ac42382c1efc39e69ff10` | 578 |
| 0171 | `0171_commission_allocation_current_policy_admission.sql` | `a3f17b815378f260bf9670e88d0205ca3a0529ea` | 733 |
| 0172 | `0172_product_inventory_restock_events.sql` | `2520d565a517abb9297a25d204d2ebde3b2a41c8` | 3340 |
| 0173 | `0173_stockout_route_restock_epoch_snapshot.sql` | `97365bb4241bd0cfaec996c8ef624900fd49a5d7` | 2364 |
| 0174 | `0174_stockout_horizontal_entitlement_epoch_cap.sql` | `b063208608067a0a0b2c1a6334e7cff4903f7f95` | 8965 |
| 0175 | `0175_horizontal_referral_beneficiary_cap_subset.sql` | `452c98253b4821b0e000362da5d7caba0109d4e8` | 2173 |
| 0176 | `0176_horizontal_entitlement_exact_sales_guard.sql` | `97641df259ba731274fb67c7133688363fde0279` | 6623 |
| 0177 | `0177_horizontal_beneficiary_source_subset_guard.sql` | `186e2835e9965355b00e5ac6aa51d75fe78cf41d` | 2042 |
| 0178 | `0178_horizontal_entitlement_required_for_settlement_commit.sql` | `50ea01615a6ade503668bbdbcb03d37a76ae565c` | 5970 |
| 0179 | `0179_block_unverified_referral_reward_reversals.sql` | `27e29c16d5a07f3fc1e142293991b670b9e7731d` | 2261 |
| 0180 | `0180_association_requires_in_stock_matching_product.sql` | `119d9daec1f52bc2f61d191306cbe890c62ba7a8` | 1085 |
| 0180 | `0180_referral_tree_reward_payout_disabled.sql` | `7b2791f392bcef7197888f069a2af54191c3ea39` | 1015 |
| 0181 | `0181_tahawy_association_claim_locks_paired_projection.sql` | `99d7a708657e4cc66d1489b2af1e28fd54b3d453` | 2457 |
| 0182 | `0182_tahawy_referral_claim_exact_source_snapshot.sql` | `3f7deca5ec21106c774fb6639520536d4a5a3325` | 1002 |
| 0183 | `0183_tahawy_source_currency_precision_snapshot.sql` | `a8f6da89b27e8f22ed0150906822576323449956` | 1622 |
| 0184 | `0184_product_order_currency_precision_snapshot.sql` | `4546163e1dcc6a8fa01b5e5e5c174e258128e146` | 4391 |
| 0185 | `0185_ai_human_approval_one_time_consumption.sql` | `2fa87fd0ff25747aabb2c506ec8133706b9f1ff7` | 1567 |
| 0186 | `0186_ai_task_state_ledger.sql` | `e3e0193c2e10285f030449690046daa2466f45e6` | 2626 |
| 0187 | `0187_ai_task_state_transition_guards.sql` | `92056b8366a3d5bde474b8b85e43305c3a778f8c` | 1735 |
| 0188 | `0188_ai_approval_task_lifecycle_binding.sql` | `d6bf26f74f2ac884f4d855a7541a0ad950f312a9` | 2062 |
| 0189 | `0189_ai_task_result_ledger.sql` | `04e364c4a3cfab12eda59ba63157c32db66da32b` | 1856 |
| 0190 | `0190_ai_task_result_persisted_window_guard.sql` | `1316191219f3fa5f1575ffc9e42dcaafe63ec49a` | 1180 |
| 0191 | `0191_ai_human_approval_evidence_ledger.sql` | `b8a0c1df3ac6ea31951cd1999300cd2a0ba4fd9a` | 3111 |
| 0192 | `0192_ai_task_execution_plan_ledger.sql` | `b3935c66d492d0fd15dc77bb87496b4f08b3dd6d` | 4501 |
| 0193 | `0193_ai_read_prepare_terminal_success.sql` | `2fc8138031813884a0d0df0e73001768b1c605fa` | 1078 |
| 0194 | `0194_ai_task_result_output_guard.sql` | `3e9f62e2cfebe6bc7a7e420187112f9ca0684fcc` | 751 |
| 0195 | `0195_ai_execution_plan_integrity_guards.sql` | `9a0e96ca5c5d9c847471814e4bb03c7eb182a882` | 1868 |
| 0196 | `0196_ai_execution_plan_capability_resource_guards.sql` | `936a1bfea82854f37e4c49a7ba0bcf0274ecbfa9` | 1338 |
| 0197 | `0197_ai_execution_plan_sql_shape_guards.sql` | `74c551fe3675ab1566e3c43d8180f13b9fdd1180` | 2136 |
| 0198 | `0198_ai_read_prepare_expiry_transitions.sql` | `758a88953dc6b33f6a7e46c58b9fe8c6c33e3e62` | 1460 |
| 0199 | `0199_ai_result_requires_active_task.sql` | `2be8b6b9b1bed7f87c11cb461f012112744befa0` | 621 |
| 0200 | `0200_ai_timeout_requires_expiry_and_no_result.sql` | `d1f50db771cd75a7f42c6b36318c0a09ed8d1aba` | 792 |
| 0201 | `0201_ai_action_manifest_ledger.sql` | `caabc7405719773b6ce93607dfe0820f173bd5a4` | 3755 |

## Required next verification

1. Inspect the configured migration runner and its ordering semantics.
2. Compare this repository inventory with the authoritative migration history for each deployed D1 environment; do not infer applied state from filenames.
3. Review the three missing prefixes and duplicate `0180` pair against commit history and deployment records.
4. Only then map each migration's tables, indexes, triggers and constraints to aggregate ownership.
5. Do not renumber, squash, delete, or replay migrations as part of this review.

## Explicit non-claims

- No SQL migration body was semantically certified by this filename inventory.
- No production or preview D1 migration status was queried.
- No migration was executed.
- No schema compatibility or rollback guarantee is asserted.


## Migration runner and duplicate-prefix investigation

The branch's `package.json` exposes `test:d1:local` as `bash scripts/test-d1-local.sh`. That script invokes Wrangler's D1 migration runner against the explicitly named `swenetr-d1-test-only` database with `--local`, applies migrations twice, lists the ledger, and checks that every checked-in migration filename appears in `d1_migrations`. Its config `wrangler.d1-test.jsonc` uses a zero UUID placeholder and `migrations_dir: "migrations"`. This is source evidence of the intended local test procedure, **not evidence that this procedure was run during this review**.

The migration tests also load files using a full-filename lexical sort, so duplicate numeric prefixes are not inherently ambiguous in that test harness. However, exact trigger-name collisions still require SQL-level review.

### Reviewed collision: prefix 0118

Two files share prefix `0118` and both attempt to create `trg_stockout_notification_identity_immutable`:

- `0118_stockout_notification_identity_immutable.sql` creates a narrower update-of-identity-columns trigger.
- `0118_stockout_notifications_are_append_only.sql` attempts to create a broader trigger under the same name and also creates a delete guard.

Because the first trigger name already exists when the second file is processed in lexical order, the second `CREATE TRIGGER IF NOT EXISTS` cannot replace it. This is a real intermediate migration-definition collision.

The subsequent `0119_scope_notification_audit_guards.sql` explicitly drops both notification triggers and recreates the intended stockout-only policy. It makes identity/content fields immutable while allowing `read_at` changes, and scopes delete protection to stockout notifications. The existing `tests/stockout-referral-routes-migration.test.ts` contains assertions that notification route/user/content cannot be rewritten, read state can change, and stockout audit evidence cannot be deleted.

**Assessment:** the inspected later migration and tests appear to repair the 0118 trigger-name collision in the final schema produced by the full migration sequence. Do not add a duplicate corrective migration without evidence of a remaining final-schema defect. This is source/test inspection only; the local D1 harness has not been executed in this review.

### Remaining duplicate prefixes

Prefixes `0116`, `0117`, `0119`, `0122`, `0123`, and `0180` also have multiple filenames. The reviewed 0116 and 0117 pairs create distinct named guards. The remaining pairs are not fully semantically audited here and stay on the review list; duplicate prefixes alone are not grounds for renumbering.
| 0202 | `0202_stockout_route_hop_requires_three_fulfilled_sales.sql` | `d28244e6f013fd593b0bf53c4c59b62f07266a7f` | 818 |

## Review status

- Filename inventory: complete for the directory response inspected.
- Runner configuration and local-only test procedure: source-inspected.
- 0118 notification trigger collision: traced through 0119 and corresponding tests; no new migration authorized or needed based on current evidence.
- All other migration SQL semantics, applied environment ledgers, and deployed schema state: **not yet verified**.
