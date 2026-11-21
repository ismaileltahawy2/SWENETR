# PDSE Post-0151 New Allocation Rate Guard — Source and Fixture Plan — 2026-11-11

## 1. Status

**Status:** evidence-backed hardening plan; no production code, migration or test was changed.  
**Branch inspected:** `docs/parallel-development-engine-20261110` at `5308b8ebdec40af3b8ef3e2fd50ffeed12875c2c`.

The current production fulfillment writer explicitly supplies 250 basis points and `commission-rate-v2-250bp`. The remaining gap is at the database boundary: migration 0151 still permits a newly inserted row to use the historical 100-basis-point pair.

## 2. Confirmed schema behavior

Source: `migrations/0151_commission_rate_250bp_versioned.sql`, blob `cc69cebc5c3a981799372409e2f3af94bea296e7`.

- `commission_rate_basis_points` is declared `NOT NULL DEFAULT 100` and permits 100 or 250.
- `commission_rate_version` is declared `NOT NULL DEFAULT 'commission-rate-v1-100bp'` and permits the legacy v1 and current v2 values.
- The insert guard accepts either a matching 100bp/v1 pair or 250bp/v2 pair, and checks that `commission_minor` matches the selected gross-sale rate.
- Rate basis/version are immutable on update.

This protects consistency of the selected version, but it does **not** enforce that every new allocation uses the current rate. A future writer omitting the two fields inherits the 1% defaults; a direct SQL writer can also explicitly select the matching legacy pair. The current production writer does not do this, but the schema remains permissive.

## 3. Existing test fixture evidence

The current test suite applies the complete migration chain before creating many generic allocation fixtures. Those fixtures therefore create new post-0151 rows using the legacy defaults or old 1% amounts.

| Test source | Observed fixture behavior | Required treatment |
|---|---|---|
| `tests/commission-basis-invariants.test.ts`, blob `c22e0c963947386e4e254bcb2198147e5729efd4` | `insertAllocation` omits rate/version fields and defaults to commission 10 on gross 1000. The test explicitly expects a post-migration row to receive 100bp/v1. Multiple later inserts omit rate/version fields. | Split historical migration fixture from ordinary current-rate fixtures. Current fixtures must explicitly use 250bp/v2 and 25 commission minor units on gross 1000. Keep a dedicated historical row seeded before migration 0151. |
| `tests/commission-reserve-terminal-states.test.ts`, blob `e04b0816eb12658a59a8e5ef49eb95826127545c` | `createMigratedDatabase` inserts a post-migration allocation at gross 1000 / commission 10 / 5-4-1 with no rate/version. Other tests contain more allocation inserts. | Convert ordinary fixtures to 250bp/v2 (gross 1000 → commission 25; target split 13/5/5/2) and explicitly seed any truly historical row before 0151. |
| `tests/association-tahawy-pool-guard.test.ts`, blob `958d292ac1c168b094a148eb48ff96bd146e8e22` | Some fixtures already use 250bp/v2; helper paths for completed sales insert gross 10000 / commission 100 / 50-40-10 and omit rate/version. | Convert all new completed-sale fixtures to gross 10000 / commission 250 / project 125 / tree 50 / transaction 50 / Association 25, preserving their exact TAHAWY test-domain arithmetic. |
| `tests/referral-settlement-writer-sqlite.test.ts`, blob `1d19ecdb2b50aceaccbff69512fe90311c1877f1` | The settlement fixture inserts gross 100000 / commission 1000 / project 500 / referral 400 / Association 100 with a v2 split label but omits the rate snapshot columns. | Convert to 250bp/v2: commission 2500 / project 1250 / referral aggregate 1000 / Association 250 / tree 500 / transaction 500. Independently verify TAHAWY fixture amounts before changing them. |
| `tests/included-price-commission-basis-migration.test.ts`, blob `cf08b2b9504fc3eeba5158707f63ed671491ea11` | Already has a dedicated historical allocation inserted before migration 0151 and a current allocation helper that supplies explicit 250bp/v2. | Reuse this as the migration-test pattern; do not regress the populated-upgrade historical fixture. |

This is a focused source inventory, not a claim that every test file has been exhaustively scanned. Before implementation, scan the remaining allocation-writing test files and all non-test SQL writers for omitted/legacy rate fields.

## 4. Ordered migration/test strategy

1. **Freeze the production insert contract:** every new allocation must explicitly provide 250bp, `commission-rate-v2-250bp`, and `commission-split-v2-50-20-20-10`. The application writer already does this in the inspected fulfillment path.
2. **Add a new additive database guard:** replace or supersede the current insert-time policy trigger so every new `commission_allocations` row must be 250bp/v2 and its exact gross-basis amount must equal the current 250bp calculation. Reject omitted/default legacy values and explicit 100bp/v1 inserts. Preserve the existing immutable update guard.
3. **Preserve historical rows:** existing 100bp/v1 rows are not rewritten, deleted, relabeled or reinserted. The new insert guard applies to future inserts only. Historical population must be demonstrated by a populated-upgrade fixture that creates the legacy allocation before applying migration 0151 and the new guard migration.
4. **Do not rely on a default:** even if SQLite column metadata retains the old 100bp default for compatibility, the database trigger must reject a post-guard insert that omits the rate fields. A later table rebuild to change the physical default is a separate schema-risk decision and is not required to close the enforcement bypass if the trigger is proven for ordinary INSERT and INSERT OR REPLACE.
5. **Refactor tests atomically with the migration:** update all post-migration fixtures to explicit 250bp/v2 values. Move genuine historical fixtures into a pre-0151 populated-upgrade setup. Do not weaken triggers or disable production guards merely to seed old rows.
6. **Database-boundary regression tests:** cover omitted fields/default pair, explicit legacy pair, wrong rate/version pair, incorrect 250bp amount, missing split version, correct 250bp/v2, historical row preservation across upgrade, update immutability, INSERT OR REPLACE, direct SQL, and exact idempotent replay behavior.
7. **Full integration proof:** run the complete Bun suite and Worker/D1 harness in CI. SQLite migration tests do not by themselves prove hosted D1 multi-isolate behavior. Exact branch-head CI must be green before marking the schema guard implemented.

## 5. Required acceptance matrix

| Case | Expected result |
|---|---|
| New insert omits rate/version and inherits legacy defaults | Reject |
| New insert explicitly sets 100bp/v1 with matching 1% amount | Reject |
| New insert sets 100bp/v2 or 250bp/v1 | Reject |
| New insert sets 250bp/v2 but commission amount is not exact | Reject |
| New insert sets 250bp/v2 with exact amount and valid current split | Accept |
| Existing 100bp/v1 row is present before the new guard migration | Preserve unchanged |
| Existing historical allocation rate/version update attempted | Reject |
| INSERT OR REPLACE attempts legacy pair | Reject |
| Duplicate order/idempotency replay with exact same current payload | Follow the existing idempotency contract; no duplicate allocation |
| Duplicate key with changed rate/version/amount payload | Reject |
| Migration applied to populated historical database | No historical amount, rate, split, status or identity changes |

## 6. Dependency on retroactive 2.5% reconciliation

The new-allocation guard and retroactive historical adjustment are separate workstreams:

- The guard prevents **future** 1% allocations from being inserted.
- The retroactive adjustment contract evaluates **historical** eligible allocations against the 2.5% target through a read-only reconciliation first.
- The new guard must not convert or update historical 1% rows.
- The retroactive contract must not use a new allocation insert as a substitute for a linked, approved historical adjustment.
- No buyer receivable, merchant/referrer clawback, reserve release, payout or ledger write is authorized by this schema-hardening plan.

## 7. Current disposition

**Confirmed:** current application fulfillment explicitly supplies 250bp/v2; migration 0151 still accepts new legacy 100bp/v1 rows through defaults or explicit SQL; the named tests above contain post-migration fixture patterns that must be refactored.

**Not implemented:** new database-only 250bp guard; complete remaining test fixture inventory; migration; test refactor; local test run; Worker/D1 acceptance.

**Do not claim:** all new 1% paths are eliminated, historical rows have been reconciled to 2.5%, or financial records have been changed.


## 8. Implementation result — 2026-11-21

The owner clarified that no pre-launch sales or completed transactions exist and that 2.5% is the sole rate to apply from the first public-launch transaction. Therefore, no retroactive adjustment, receivable, liability, reserve correction, backdated adjustment or financial write is needed or authorized.

A reinspection of the complete migration chain found that the database-level current-policy guard already exists in migration \`0171_commission_allocation_current_policy_admission.sql\`. It rejects every new allocation that does not explicitly carry 250bp, \`commission-rate-v2-250bp\`, and \`commission-split-v2-50-20-20-10\`. Migration 0151's 100bp/v1 defaults remain only to preserve historical rows; the 0171 INSERT trigger blocks new rows from using those defaults. Migration 0151 independently enforces exact gross-basis arithmetic and matching rate/version pairs.

The apparent bypass was in \`tests/commission-basis-invariants.test.ts\`: its helper excluded migration 0171, so the test database was not modeling the current schema. That exclusion is removed. The old synthetic post-migration 1% allocation fixture was removed from the current-policy suite. Added \`tests/commission-current-policy-guard.test.ts\`, which creates a historical 100bp row before 0171, applies 0171 and the full remaining migration tail, verifies the historical row remains unchanged, and tests omitted/default legacy inserts, explicit legacy pairs, mismatched rate/version, wrong 250bp amount, legacy split version, INSERT OR REPLACE, valid 250bp insert and immutable rate snapshots.

No new production migration was required; the temporary duplicate 0235 migration was removed. Exact code commit \`3a9209f75c1cc391d1b40a6aec06fc037f9e00bd\` restored the complete migration chain in the invariant helper, and test commit \`32d2d76b73175cdcb40ec4251c552d4e477ca331\` added the 0171 regression. The combined branch head `3ca058298d413465ba32eb36febdc2af36c0f721` passed CircleCI `ci/circleci: verify` at 2026-11-21T05:30:41Z.

**Disposition:** the production schema already enforces the sole 2.5% rate for new allocations. The work here corrects test coverage and proves the existing guard; it does not change production schema, allocation behavior, order lifecycle, or financial state. No merge or deployment.
