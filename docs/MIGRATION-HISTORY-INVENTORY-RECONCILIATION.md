# Migration History Inventory Reconciliation

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed head: `59b1ff6aae38ddcf181cc34762297d7edc516d6f`  
Status: repository-tree and harness inspection; no migration changed

## Current repository count

The recursive Git tree at the reviewed head contains **161 SQL migration files** matching `migrations/NNNN_name.sql`. This supersedes older checkpoint wording in the currency writer inventory that referred to a 155-migration source inventory; that older count must be read as a historical checkpoint, not the current branch count.

Six numeric prefixes are duplicated:

| Prefix | Files |
|---|---|
| 0116 | `0116_stockout_receiver_must_be_merchant.sql`; `0116_tahawy_aggregation_source_reservation.sql` |
| 0117 | `0117_stockout_route_notification_status_guard.sql`; `0117_tahawy_claim_requires_fulfilled_order.sql` |
| 0118 | `0118_association_tahawy_floor_remainder_surplus.sql`; `0118_stockout_notification_identity_immutable.sql`; `0118_stockout_notifications_are_append_only.sql` |
| 0119 | `0119_scope_notification_audit_guards.sql`; `0119_tahawy_aggregation_source_amount_required.sql` |
| 0122 | `0122_association_requires_three_fulfilled_sales.sql`; `0122_referral_reserve_reclassification_ledger.sql` |
| 0123 | `0123_referral_reserve_net_pool_conservation.sql`; `0123_stockout_route_requires_real_sales.sql` |

## Harness evidence

`tests/schema.test.ts`:
- discovers every migration filename matching the numeric SQL naming pattern;
- sorts the complete filename list lexicographically;
- applies all discovered SQL files in that deterministic order to a fresh in-memory SQLite database;
- asserts filenames are unique and already lexically sorted;
- explicitly asserts the six duplicate numeric prefixes listed above, including the three-file 0118 prefix.

The duplicate numeric prefixes are therefore an acknowledged migration-history condition, not evidence by themselves of a skipped migration. Do not rename or renumber historical files casually: doing so changes deterministic lexical order and can affect dependencies. Any future migration must use a new unique filename and be tested against both the full lexical harness and the actual Worker/D1 migration path.

## Boundary and follow-up

This count is based on the repository tree, and the ordering evidence is based on static inspection of `tests/schema.test.ts`; no test command was run in this audit. The test harness's in-memory SQLite application does not alone prove hosted Cloudflare D1 migration behavior.

No migration, schema, application code, financial record, deployment, merge, or money movement changed.


## Exact PR-head refresh — 2026-11-09

Rechecked the recursive Git tree at PR #72 head `62c4fe1d0b2f161f3de7537e55ca8528f7a46802`:

- Numbered SQL migration count remains **161**, highest file remains `0157_association_tahawy_reversal_requires_paired_controls.sql`.
- The same six duplicate prefixes remain: 0116, 0117, 0118 (three files), 0119, 0122 and 0123.
- No new migration file was introduced by the current documentation pass. The lexically sorted migration inventory and the schema harness ordering remain unchanged.

This is a recursive-tree refresh only; no migration was applied and no test command was run. Local/hosted D1 migration behavior is not inferred from the tree count.


## Exact PR-head refresh — 2026-11-10

Rechecked the recursive Git tree at PR #72 head `e7168abd3dbaf31fc835d72bf26492814c2fa8f6`:

- Numbered SQL migration count is now **174**; highest file is `0170_fx_timestamp_precision.sql`.
- The six duplicate prefixes remain unchanged: 0116, 0117, 0118 (three files), 0119, 0122 and 0123.
- Migration 0170 has a unique filename/prefix and is included by the existing lexically sorted migration discovery in `tests/schema.test.ts` and the SQLite conversion test harness, both of which enumerate matching migration files rather than pinning a hard-coded migration list.

This is a repository-tree and harness-source inspection only. The migration has not yet been executed in this session; hosted D1 application is not inferred from the in-memory test harness.
