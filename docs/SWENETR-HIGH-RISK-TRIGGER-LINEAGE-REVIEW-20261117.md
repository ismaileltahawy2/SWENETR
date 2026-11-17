# SWENETR — High-Risk Trigger Lineage and Effective-Definition Review
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Source baseline:** `9585faefd9e0230d84254114bbed05208d68698e`  
**Scope:** Read-only SQL source review of high-risk commission/reserve, referral, stockout-notification, TAHAWY and agent-authority trigger families. This is not a claim that all 234 trigger bodies have been semantically audited or executed.

## 1. Why this review exists

A migration can contain a valid `CREATE TRIGGER IF NOT EXISTS` statement and still fail to change the effective schema when an earlier migration has already created a trigger with the same name. Conversely, a later bare `CREATE TRIGGER` must be paired with a prior drop or a table rebuild that removes the earlier trigger. Migration filenames and trigger declarations alone do not prove that the intended trigger body is the one installed.

The first declaration inventory extracted `DROP TRIGGER IF EXISTS` but did not consistently capture bare `DROP TRIGGER` statements. This focused follow-up explicitly inspected both forms and compared the colliding trigger names with the lexical migration order and the relevant test source. The inventory must therefore distinguish trigger declarations from effective-definition transitions.

## 2. Confirmed duplicate-name / no-op cases

| Earlier migration | Later migration | Same trigger name | Effective result |
|---|---|---|---|
| 0005 | 0034 | `trg_commission_allocations_financial_facts_immutable` | 0034 uses `CREATE TRIGGER IF NOT EXISTS` without dropping the existing trigger. Its broader column list is not installed at that point. 0035 adds a separate `..._identity_and_financial_facts_immutable_v2` guard, and 0133 rebuilds the table and recreates the guards. |
| 0014 | 0040 | `trg_commission_reserves_terminal_status_immutable` | 0040's `CREATE TRIGGER IF NOT EXISTS` does not replace the 0014 body. The effective definition remains 0014's rule: both `released` and `reversed` are terminal. The later 0040 source text describes only `reversed`, but it does not become active SQL. |
| 0118a | 0118b | `trg_stockout_notification_identity_immutable` | The second 0118 file's broader `BEFORE UPDATE ON user_notifications` definition is skipped because the first same-prefix file already created that name. 0119 explicitly drops and recreates it with the intended stockout-route scope. |

### 2.1 Commission allocation immutability

- 0005 initially creates the named financial-facts trigger.
- 0034 attempts to extend the protected fields but reuses the same name with `IF NOT EXISTS`; it is a no-op on a normal ordered replay.
- 0035 deliberately introduces a non-conflicting V2 trigger name and covers identity/financial fields including `id` and `created_at`.
- 0133 rebuilds `commission_allocations`; dropping the old table removes its attached triggers, after which the migration recreates the intended set, including both the original-named guard and the V2 guard.
- The SQLite test helper has a dedicated 0133 path to detach and restore external triggers referencing the rebuilt table. That helper is not the D1 runner.

**Risk/status:** no missing protection is proven from these files alone, because 0035 supplies the non-conflicting guard and 0133 recreates the final set. However, the 0034 filename/comment overstates its effect before 0133 and should not be treated as the active replacement.

### 2.2 Commission reserve terminal-state rule

- 0014 installs a guard that prevents a reserve already in either `released` or `reversed` from changing status.
- 0040 declares the same trigger name with a narrower `OLD.status = 'reversed'` condition but does not drop the original trigger first.
- Therefore the later SQL declaration is skipped; the effective schema retains the 0014 two-terminal-state rule.
- `tests/commission-reserve-terminal-states.test.ts` explicitly expects both released and reversed rows to remain terminal. The test seeds those terminal rows by temporarily bypassing only the entry guards, then asserts both cannot reopen or switch terminal state.

**Risk/status:** effective behavior and the test contract agree that both states are terminal. The 0040 migration source is misleading/stale relative to that contract. Do not weaken the active guard or rewrite history based on 0040's comment alone.

### 2.3 Duplicate-prefix stockout notification guards

- The two 0118 files share a numeric prefix and are applied in lexical filename order, as asserted by `tests/schema.test.ts`.
- `0118_stockout_notification_identity_immutable.sql` first creates a trigger protecting recipient/kind/route identity while allowing read-state updates.
- `0118_stockout_notifications_are_append_only.sql` tries to create the same trigger name with a broader all-fields immutable rule and adds a global no-delete trigger. Its same-name create is skipped; the broader identity definition is not active yet, and its no-delete trigger initially applies to all notifications.
- 0119 explicitly drops both names and recreates them with `WHEN OLD.kind = 'stockout_referral' AND OLD.route_id IS NOT NULL`, protecting route-linked stockout audit evidence while leaving unrelated notification lifecycle intact.
- 0127 separately replaces the stockout audit-field immutability trigger with a scoped guard.
- 0245 later rebuilds the general notifications table and reinstalls the scoped stockout route guards.

**Risk/status:** the final intended scope is represented by explicit replacement migrations and a schema test for the final stockout audit trigger. The intermediate 0118 state is broader and depends on 0119 to restore unrelated notification behavior.

## 3. Explicit trigger replacement chains inspected

The following are intentional replacements, not duplicate-name no-ops, because the migration explicitly drops the existing trigger before recreating it or the owning table is rebuilt:

| Chain | Trigger family | Purpose recorded from SQL |
|---|---|---|
| 0065 | commission allocation split rule | Replace the initial split guard with versioned rule enforcement. |
| 0104 → 0123 | Budget Surplus referral cap | Replace the simple cap with aggregate referral-pool conservation. |
| 0118 → 0119 → 0127 → 0245 | Stockout notification audit | Move from broad append-only behavior to route-scoped immutable evidence; rebuild general notifications later. |
| 0123 | referral tree / transaction reward aggregate caps | Replace insert/update aggregate-cap guards to include reserve reclassification accounting. |
| 0131 → 0132 | referral reward attribution identity | Recreate identity guard to preserve attribution after settlement. |
| 0133 | commission allocations rebuild | Recreate all allocation guards after table replacement. |
| 0167 → 0168 | V3 legacy writer fences | Tighten legacy settlement/reward/reserve write fences after enrollment evidence is added. |
| 0171 → 0180 | TAHAWY aggregation book rebuild | Recreate aggregation and claim guards around successive source/claim schema changes. |
| 0176 | V3 settlement commit | Replace commit guard with TAHAWY conservation evidence. |
| 0178 → 0180 | TAHAWY hold and cashless V3 | Bind mixed settlements to a held TAHAWY source, then add TAHAWY-only settlement and claim guards. |
| 0179 → 0180 | TAHAWY reserve conservation/locks | Replace conservation guard and add explicit referral-reserve lock triggers. |
| 0203 → 0205 | verifier credentials | Rebuild the credential table and replace insert/update/delete guards for credential versioning. |
| 0218 → 0219 → 0221 | no-approval authorization | Replace effect-intent update and authorization guards to add audit atomicity and authority binding. |
| 0222 | cancellation revision | Remove unreachable cancellation source-reparenting/deletion triggers. |
| 0246 | referral reserve reclassification | Replace insert validation with an existing-held-destination requirement. |

## 4. Migration ordering and test evidence

- `tests/schema.test.ts` sorts migration filenames lexically, asserts unique full filenames, and records duplicate numeric prefixes without renaming history.
- The test source checks the final stockout audit-field trigger's scoped conditions.
- `tests/commission-reserve-terminal-states.test.ts` contains an explicit released/reversed terminal-state contract.
- `tests/schema.test.ts` contains a populated legacy-row 0133 rebuild test that checks required triggers, retained pre-existing trigger names, indexes, and `PRAGMA foreign_key_check`.
- These are source-observed test contracts only. None was executed in this review.
- `scripts/test-d1-local.sh` is the separate Wrangler local D1 replay gate. It has not been run.

## 5. Required follow-up

1. Add a machine-generated trigger-name chronology that parses both `DROP TRIGGER [IF EXISTS]` and `CREATE TRIGGER [IF NOT EXISTS]`, retaining file order and statement order. It must flag same-name creates without a preceding drop or owning-table rebuild.
2. Assert the final `sqlite_master.sql` body for every high-risk trigger, not only trigger-name presence.
3. Add explicit regression assertions for the effective reserve terminal guard and for stockout notification scope after the full migration chain.
4. Run the complete Bun schema/ledger suite and the isolated Wrangler D1 replay; compare final trigger definitions between the two engines.
5. Review all remaining trigger families (particularly agent cancellation, credential allocator/quarantine and notification rebuild) for table rebuild effects, external-trigger references, and replacement completeness.

## 6. Status

- **SOURCE-REVIEWED:** focused high-risk trigger families listed above.
- **CONFIRMED:** three same-name `IF NOT EXISTS` collisions/no-op cases.
- **NOT COMPLETE:** full 234-file trigger-body chronology and every effective trigger definition.
- **NOT RUN:** Bun tests, SQLite suite, D1 replay, Worker integration, or browser tests.
- **NO MUTATION:** no migration, source code, database, deployment, financial record, Trade or Network source changed.
