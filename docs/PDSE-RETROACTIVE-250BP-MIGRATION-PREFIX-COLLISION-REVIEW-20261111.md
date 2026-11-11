# PDSE Retroactive 250bp Migration Prefix Collision Review

Date: 2026-11-11  
Branch: `docs/parallel-development-engine-20261110`  
Status: repository-tree review only; production migration history not inspected.

## Findings

The checked-in `migrations/` directory contains six numeric prefixes used by more than one distinct SQL file:

| Prefix | Files |
|---|---|
| `0116` | `0116_stockout_receiver_must_be_merchant.sql`; `0116_tahawy_aggregation_source_reservation.sql` |
| `0117` | `0117_stockout_route_notification_status_guard.sql`; `0117_tahawy_claim_requires_fulfilled_order.sql` |
| `0118` | `0118_association_tahawy_floor_remainder_surplus.sql`; `0118_stockout_notification_identity_immutable.sql`; `0118_stockout_notifications_are_append_only.sql` |
| `0119` | `0119_scope_notification_audit_guards.sql`; `0119_tahawy_aggregation_source_amount_required.sql` |
| `0122` | `0122_association_requires_three_fulfilled_sales.sql`; `0122_referral_reserve_reclassification_ledger.sql` |
| `0123` | `0123_referral_reserve_net_pool_conservation.sql`; `0123_stockout_route_requires_real_sales.sql` |

All listed filenames are distinct and are present in the reviewed branch tree. This does not establish which files have been applied to production.

## Implications for the retroactive scan

1. Never identify a migration solely by its numeric prefix. Use the full filename and file hash.
2. The production migration ceiling must be recorded as the exact applied filename set (or an authenticated schema/version manifest), not inferred from the largest numeric prefix.
3. The read-only adapter must not run against a D1 database until all required migration files—including every file sharing a prefix—are confirmed applied.
4. Any migration rebuild (for example, Budget Surplus or transaction-referral table rebuilds) must be considered when validating final columns, foreign keys, indexes, and triggers.
5. Do not reorder, rename, or consolidate these migrations as part of this read-only scan work. A migration-history repair is a separate architecture change requiring its own review.

## Scope and limitation

This is a deterministic inventory of filenames in the checked-in branch tree. It does not inspect a deployed D1 database, its `d1_migrations` history, migration hashes, or runtime schema. No production data was queried or changed.
