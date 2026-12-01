# PDSE Strict Commission Writer Audit — Follow-up — 2026-11-11

## Audited source checkpoint

Branch: `docs/parallel-development-engine-20261110`  
Source checkpoint: `9c51af71ad75682d00ceb17c4c911c3439a8c94b`  
Latest migration at this checkpoint: `0170_fx_timestamp_precision.sql`  
Next additive migration number, if approved after fixture remediation: `0171`.

## Confirmed production write path

The source tree contains one confirmed production `commission_allocations` INSERT statement:

- `src/lib/api/commerce.functions.ts`, in the order-status transition to fulfilled (around line 547 at the checkpoint).
- The write is a prepared `INSERT ... SELECT` inside the same D1 batch as order fulfillment and route evidence.
- The application calculates the fee through `calculateCurrentCommissionFee(order.commission_basis_minor)`, calculates fixed components through `calculateFixedCommissionComponents`, and binds the returned `rateBasisPoints`, `rateVersion`, and v2 split rule.
- The same batch inserts component accruals, reserve/reward evidence and an order event; recovery performs a read-back check.
- The referral settlement writer does not create the initial allocation; it consumes the allocation and writes downstream settlement/reclassification/reward facts.

This is strong evidence for one canonical application writer, not proof that all operational entry points, scripts, seeds or external SQL clients have been exhausted.

## Existing database protections

- `0151_commission_rate_250bp_versioned.sql` validates that the declared rate/version pair matches the fee amount, but intentionally accepts both historical 100bp/v1 and current 250bp/v2.
- `0065_versioned_commission_split_guard.sql` accepts both historical v1 50/40/10 and current v2 50/20/20/10.
- `0083_commission_allocation_exact_safe_integers.sql` rejects fractional and out-of-range monetary values.
- `0164_financial_ledgers_no_replace.sql` already blocks replacement of commission allocation identities using `INSERT OR REPLACE` semantics.
- Rate snapshot immutability is already enforced by 0151.

Therefore the remaining database gap is admission policy: new inserts can still explicitly or implicitly declare the legacy 100bp/v1 rate and legacy v1 split. The no-replace guard does not close that gap.

## Test-writer classification from direct SQL inspection

### Current-policy fixtures needing explicit current snapshots

1. `tests/commission-reserve-terminal-states.test.ts`
   - Shared `createMigratedDatabase` creates a post-all-migrations 1% allocation (gross 1,000; fee 10; 5/4/1) while omitting rate/version and split version.
   - Several downstream test cases repeat 1% / legacy values, including tests that exercise reserve terminal-state, currency/gross consistency and payout controls. Those fixtures are not all historical-migration tests; many are merely generic setup for unrelated invariants and should be converted to internally consistent current 250bp/v2 snapshots.
   - The file also contains some explicitly current 250bp/v2 fixtures (e.g. Association/TAHAWY setup), which are positive patterns to preserve.
   - Its v2-labelled allocations at gross 1,100 / fee 11 are especially important: they are mislabeled from the current rate perspective and cannot be left as v2-current data.

2. `tests/association-tahawy-pool-guard.test.ts`
   - The primary Association fixture uses gross 10,000 / fee 100 / 50-40-10 while its split rule is v2. This is a mixed historical/current snapshot and must be corrected to a coherent current allocation, including TAHAWY component values.
   - Two helper paths seed completed sales using the same legacy fee/split. These should be current 250bp/v2 fixtures because the test is validating Association eligibility, not historical commission preservation.

3. `tests/referral-settlement-writer-sqlite.test.ts`
   - Its settlement fixture is gross 100,000 / fee 1,000 / 50-40-10 amounts while the split label is v2 and TAHAWY strings encode the old total. This is a stale mixed-version fixture, not a deliberate legacy migration assertion. Convert it to 250bp/v2 and update reserve amount and TAHAWY snapshot consistently.

4. `tests/stockout-referral-routes-migration.test.ts`
   - Early helper fixtures already use 250bp values but omit the split rule version and rate columns in some places.
   - Multiple later route-evidence fixtures use gross 10,000 / fee 100 / 50-40-10 or gross 100 / fee 10 / 5-4-1. These are currently used to test route snapshot/evidence, terminal state, and no-replace behavior rather than to assert legacy commission policy. Convert them to 250bp/v2 with internally consistent components and explicit rate/split versions.
   - Preserve the migration's route-history semantics; only change the commission fixture where the test does not explicitly assert a historical financial snapshot.

5. `tests/referral-reserve-reclassification-migration.test.ts`
   - Several allocation fixtures use gross 100,000 / fee 1,000 / 50-40-10 while labelled v2. These support current reserve reclassification and beneficiary/immutability tests and should become current 250bp/v2 allocations.
   - One explicit `legacy-v1` fixture exists to test a historical reward crossing an allocation boundary. Keep that case historical and seed it before the strict admission guard (or construct the legacy row before applying the strict guard), then verify it survives upgrade unchanged.

### Explicit historical compatibility coverage

1. `tests/commission-basis-invariants.test.ts`
   - The helper omits rate/split fields and currently relies on 100bp/v1 defaults.
   - Tests that explicitly exercise the old 1% fee and 50/40/10 split are historical compatibility tests. They must be moved to a database stopped before the strict admission migration; the rows should be inserted there and retained while applying the new migration.
   - Current 2.5% tests already provide an explicit positive fixture.
   - Do not globally change the deprecated helper's arithmetic or erase the legacy compatibility assertions.

2. `tests/transaction-referral-target-migration.test.ts`
   - The `historical-allocation` fixture is explicitly historical (gross 100,000 / fee 1,000 / old split) and belongs before strict admission. Preserve it exactly.

3. `tests/referral-settlement-attribution-sqlite.test.ts`
   - The helper writes a current 250bp rate snapshot but allows a v1 split-rule case for historical attribution coverage. That v1 split case must be isolated as a historical row before strict admission; the v2 branch remains current positive coverage.

## Strict admission migration requirements

A future `0171_commission_allocation_current_policy_admission.sql` should reject every new allocation unless all of these are exact:

- `commission_rate_basis_points = 250`
- `commission_rate_version = 'commission-rate-v2-250bp'`
- `rule_version = 'commission-split-v2-50-20-20-10'`

Existing 0151, 0065, 0083 and 0164 guards should remain in force. The new trigger should be additive and must not rewrite or delete any existing row. The strict guard must be tested against ordinary INSERT, INSERT OR REPLACE, omitted columns/defaults, explicit 100bp/v1, mixed rate/version pairs, legacy split v1, wrong 250bp amount, wrong v2 component allocation, fractional values, MAX_SAFE_INTEGER and pre-existing historical rows.

## Work sequencing / release gate

1. Finish the repository-wide static writer/fixture search, including non-test scripts, seed files, raw SQL and dynamic SQL construction.
2. Refactor current fixtures in the files above, keeping historical migration fixtures explicitly pre-0171.
3. Add the additive 0171 strict admission migration and focused migration tests.
4. Run the entire Bun test suite and the actual Worker/D1 integration suite on this branch.
5. Require green exact-commit CI before describing the gate as active and verified.

## Status

- Confirmed canonical production allocation writer: one direct SQL statement in `commerce.functions.ts`.
- Confirmed existing no-replace protection: migration 0164.
- Confirmed admission gap: legacy rate and split versions remain accepted by 0151 and 0065.
- Identified at least six test files with current-policy fixtures that must be refactored, plus explicit historical fixtures that must be isolated.
- Strict migration: **not implemented**.
- Fixture refactor: **not implemented**.
- Local Bun/Worker tests: **not run**.
- Financial data or balances changed: **none**.

## CI observation after commit

The exact documentation commit `0eee26d7b1edac77228b1a32ba1f135458caa8fb` reports `ci/circleci: verify = failure` in the GitHub combined commit status. The available status response does not include the failing step or log output, so the failure cause is unknown and is not attributed to this documentation change. No passing CI result is claimed.


## 2026-11-11 fixture-refactor execution update

The first current-policy fixture refactor batch has now been committed. These are test-fixture changes only; no production financial records, balances, rates, or migration history were rewritten.

### Current-policy fixture files updated

1. `tests/referral-settlement-writer-sqlite.test.ts`
   - Commit: `dd1d5f3fcf924f0820861b0f197e5a7631cb5fa4`.
   - The settlement order/product fixture now uses gross 40,000 and fee 1,000, so the fee is exactly 250bp. The split remains project 500 / referral 400 / Association 100, with tree and transaction components 200 each; explicit rate and split versions are supplied. This deliberately preserves downstream reserve/reward assertions while making the fixture arithmetic current-policy correct.
   - Exact-commit CircleCI status: success.

2. `tests/commission-reserve-terminal-states.test.ts`
   - Commits: `312f466989252581021b5db039bcc65140774014` and `4c3f345929002bb33e7823a5e9f5dc89170a3055`.
   - The baseline allocation now uses gross 400 / fee 10, with 250bp, v2 split metadata, and tree/transaction subcomponents.
   - The separate Association eligibility fixture and its three qualifying fulfilled sales now explicitly carry the v2 split, component values, 250bp rate and rate version.
   - Commit `312f466...` CircleCI status: success. Latest follow-up commit `4c3f345...`: CI pending at last check.

3. `tests/referral-reserve-reclassification-migration.test.ts`
   - Commit: `bd2fe81931dc491f34c13e68a592956d0c482755`.
   - Four current v2 allocation fixtures were moved from gross 100,000 / fee 1,000 to gross 40,000 / fee 1,000, preserving the reserve/reward amounts while making the fee 250bp. They now include explicit rate metadata.
   - The intentional `legacy-v1` allocation fixture was left unchanged.
   - Exact-commit CircleCI status: success.

4. `tests/association-tahawy-pool-guard.test.ts`
   - Commit: `3fb19bcc99efae17808c9f061ed8e612d78e17ca`.
   - The main sale and qualifying completed-sale fixtures now use gross 4,000 / fee 100, with project 50 / referral 40 / Association 10, tree 20 / transaction 20, and explicit v2/rate metadata.
   - Exact-commit CircleCI status: success.

5. `tests/stockout-referral-routes-migration.test.ts`
   - Commits: `f5bbc41f38709c4474416a4368a8df0dfc2bd736`, `707f712259acd6bd1377a31a09b2670b303b03b2`, and `a567cefccea4fb5cf59dc436708ba707aae8c4ee`.
   - Seven route-evidence/reserve/terminal/snapshot fixtures that had v2 labels but 1% amounts were changed to gross 4,000 / fee 100 with explicit v2 split components and 250bp metadata. Their order price snapshots were aligned to gross 4,000.
   - Two existing current 250bp helper fixtures now also declare the v2 split and tree/transaction components.
   - The small legacy `allocation-intent-replace` fixture remains unchanged as route-history/no-replace test evidence.
   - Latest exact-commit CircleCI status for `a567cefc...`: success.

### Updated execution status

- Current-policy fixture refactor: **partially implemented** across the five files above.
- Historical compatibility rows: preserved where explicitly identified; full pre-0171 isolation is still outstanding.
- Remaining files requiring focused review/refactor include `tests/commission-basis-invariants.test.ts`, `tests/transaction-referral-target-migration.test.ts`, and `tests/referral-settlement-attribution-sqlite.test.ts`, plus a final repository-wide direct-writer/seed scan.
- Strict migration `0171_commission_allocation_current_policy_admission.sql`: **not implemented**.
- Local Bun and real Worker/D1 integration tests: **not run**.
- Exact CI state is commit-specific; the latest observed statuses above are recorded per commit and must not be generalized to untested or later commits.
- No production financial data or balances were changed.


## 2026-11-11 historical-fixture isolation update

A second batch has made the remaining legacy cases explicit rather than silently mixing them with current-policy fixtures:

1. `tests/commission-basis-invariants.test.ts`
   - Commit: `a8145d642cdc6dd20de4f8a9153db80631dafa13`.
   - The historical 1%/50-40-10 invariant suite now deliberately excludes the future `0171_commission_allocation_current_policy_admission.sql` migration from its setup. Its existing historical compatibility assertions remain intact; current 250bp positive cases remain present.
   - Exact-commit CircleCI status: success.

2. `tests/referral-settlement-attribution-sqlite.test.ts`
   - Commit: `2fb583d7c4327e2e66537312b311437f9f6c7b9a`.
   - Its database setup explicitly excludes the future strict admission migration so the v1 split attribution branch remains a pre-admission historical fixture. The v2 attribution branch remains current positive coverage.
   - Exact-commit CircleCI status: success.

3. `tests/transaction-referral-target-migration.test.ts`
   - Commit: `5e233bc583e9b20facdf3a4b82bd99b4f704e105`.
   - Its historical migration fixture explicitly excludes the future strict admission migration. The historical allocation and its associated reward snapshots now identify the old 50/40/10 split as `commission-split-v1-50-40-10`; no historical amounts were recalculated.
   - Exact-commit CircleCI status: pending at the last status read. Do not infer pass/fail until refreshed.

The earlier latest reserve-terminal follow-up commit `4c3f345929002bb33e7823a5e9f5dc89170a3055` subsequently reported CircleCI success. The latest stockout helper commit `a567cefc...` also reported success. These are exact-commit results only.

### Remaining release gate

- The current-policy fixture refactor is implemented across the five current fixture files listed above.
- Three historical compatibility suites now have an explicit pre-0171 setup boundary.
- The strict migration itself and its positive/negative admission tests remain unimplemented.
- The final direct-writer and fixture scan is still required before migration creation.
- No local Bun/Worker/D1 test run is claimed; no production financial data or balances were changed.


## 2026-11-11 expanded allocation-writer scan

The scan was extended beyond the initial named fixture set to adjacent commerce/ledger suites and the full recursive test tree at the active branch checkpoint. This is still a bounded source scan, not a claim that every dynamic writer in the repository has been exhaustively proven absent.

### Additional current-policy fixture conversion

- `tests/budget-surplus-ledger.test.ts`
  - Commit: `2cd34472858a62b647e1ef870676b6b5a21468c2`.
  - The main Budget Surplus allocation and the three completed Association-sale allocations now use gross 40,000 / fee 1,000 (250bp), project 500 / referral aggregate 400 / Association 100, tree 200 / transaction 200, and explicit v2 rate/split metadata.
  - Both no-replace SQL attempts now carry the full current allocation identity fields, so the assertions continue to exercise the 0164 no-replace guard rather than relying on omitted current-policy columns.
  - Exact-commit CircleCI status: success.

### Additional pre-0171 legacy lifecycle suites

- `tests/commerce-ledger-sqlite.test.ts`
  - Commit: `0b484995bea44bc6557a2d3473c1fa82b92b2e15`.
  - The suite's direct 1% allocation fixtures are explicitly retained as historical ledger/order-lifecycle evidence by excluding the future 0171 admission migration from its database setup.
  - Exact-commit CircleCI status: success.

- `tests/order-fulfillment-idempotency.test.ts`
  - Commit: `23fb3e28303eae95075024804c5167b833819d98`.
  - Its direct 1% SQL fixtures are explicitly retained as historical fulfillment/idempotency evidence by excluding future 0171 from setup. Dedicated current-policy tests remain responsible for 250bp admission.
  - Exact-commit CircleCI status: success.

### Other source classifications from the expanded scan

- `tests/included-price-commission-basis-migration.test.ts`: current allocation helpers already calculate 250bp and v2 split; its historical allocation is seeded before the relevant earlier migration boundary. No refactor was required in this pass.
- `tests/referral-tree-path-contributions-migration.test.ts`: inspected allocation fixture already uses gross 40,000 / fee 1,000 with explicit 250bp/v2 metadata.
- `tests/tahawy-aggregation-book.test.ts`: inspected allocation fixtures already carry 250bp and v2 metadata.
- `tests/migration-historical-backfill.test.ts`: allocation rows are intentionally seeded before later migration tails to test preservation of legacy backfill facts. Preserve their original historical amounts and versions; do not convert them into new post-0171 inserts.
- `tests/commerce-security.test.ts`: relevant allocation references are source assertions, not direct fixture writes.
- `tests/referral-settlement-attribution.test.ts`: inspected occurrence is a read query, not an allocation writer.
- `tests/tahawy-claim-source-context.integration.test.ts`: uses a purpose-built isolated schema fixture; it does not apply the numbered commission admission migrations.

### Current checkpoint and remaining work

- Latest verified fixture/lifecycle CI results in this batch: `2cd3447...`, `0b48499...`, and `23fb3e2...` each report `ci/circleci: verify = success`.
- The known direct production allocation writer remains the fulfilled-order SQL insert in `src/lib/api/commerce.functions.ts`; the source checkpoint audit still needs one final revalidation immediately before the migration is authored.
- The remaining work is now concentrated on: (a) a final repository-wide direct/dynamic writer scan, (b) reviewing whether any pre-0171 suite needs an explicit populated-upgrade preservation assertion, and (c) implementing/testing the additive strict admission migration.
- `0171_commission_allocation_current_policy_admission.sql` remains **not implemented**. No production financial data or balances were changed.


## 2026-11-11 strict admission implementation

The strict new-allocation gate is now implemented as an additive migration.

### Migration

- File: `migrations/0171_commission_allocation_current_policy_admission.sql`
- Commit: `4cc19a723af01ebb85a7894ec21619d3bb6dc2bf`
- New trigger: `trg_commission_allocations_current_policy_admission`
- Every new allocation must carry all three exact values:
  - `commission_rate_basis_points = 250`
  - `commission_rate_version = 'commission-rate-v2-250bp'`
  - `rule_version = 'commission-split-v2-50-20-20-10'`
- The trigger is additive and INSERT-only. It does not UPDATE, backfill, delete, or recalculate existing historical rows.
- Existing guards remain responsible for their established layers: 0151 checks rate/version arithmetic and immutability; 0065 checks split arithmetic; 0083 checks exact safe-integer minor units; 0164 blocks replacement of existing allocation identities.

### Dedicated migration acceptance tests

- File: `tests/commission-allocation-current-policy-admission.test.ts`
- Commit: `17c8a65c448d2b5208a74e7018b0da9f2c4f67f3`
- Coverage includes:
  - populated historical 1%/v1 row inserted before 0171 and verified unchanged after applying it;
  - successful current 250bp/v2 allocation;
  - omitted rate fields/default legacy version;
  - explicit legacy rate/version;
  - mixed rate/version pair;
  - legacy split with current rate;
  - wrong 250bp fee;
  - wrong v2 component allocation;
  - fractional gross amount;
  - `Number.MAX_SAFE_INTEGER` gross arithmetic;
  - `INSERT OR REPLACE` rejection for legacy admission and continued 0164 identity protection for an existing current allocation.

### Exact verification

- Latest branch head at this checkpoint: `17c8a65c448d2b5208a74e7018b0da9f2c4f67f3`.
- GitHub combined commit status for that exact commit: `ci/circleci: verify = success`.
- The exact CI result also follows the fixture isolation/refactor commits for the reserve-reclassification, stockout route, schema, legacy commerce ledger, and fulfillment idempotency suites.
- Local Bun execution and a separately observed hosted Worker/D1 migration run were not performed in this session. The verified claim is the exact-commit CircleCI check only.

### Current disposition

- Strict 0171 admission migration: **implemented**.
- Current-policy fixture refactor: **implemented for the inspected direct-writer fixtures**.
- Historical 1% fixtures: **preserved and explicitly pre-admission or seeded before migration tails**, as documented per test suite.
- Production financial records/balances: **unchanged**.
- Remaining caution: keep the direct-writer inventory attached to future changes; any newly added allocation writer must use the exact current rate/split contract and be covered by the admission test.


## 2026-11-11 final fixture-boundary refinements

The final pre-admission review found and closed three additional boundary cases:

- `tests/referral-reserve-reclassification-migration.test.ts`: the one test that deliberately inserts a historical `legacy-v1` allocation after its normal setup now opts into a database without 0171. Other current-policy tests in that file retain the strict migration. Commit `cd0797ac12126c03b7f56dd3433cecb91c6dba00`.
- `tests/stockout-referral-routes-migration.test.ts`: the old route-evidence/no-replace fixture was not a historical commission entitlement; it is now a valid 250bp allocation (gross 400 / fee 10) with explicit v2 split/rate metadata. Commit `4bc26ab14948707c84efe4c4e632fc94fb0309eb`; exact-commit CI success.
- `tests/schema.test.ts`: the broad historical schema suite retains the full migration filename/order inventory but excludes 0171 from its generic 1% fixture setup; the dedicated admission test owns direct 0171 application. Commit `4aeefeb19ffbca1969d338542d6a42b25e036ae8`.
- `tests/commerce-ledger-sqlite.test.ts` and `tests/order-fulfillment-idempotency.test.ts`: legacy 1% lifecycle fixtures explicitly exclude future/current 0171 admission, with current-policy admission covered separately. Their exact-commit CircleCI checks are green.
- `tests/budget-surplus-ledger.test.ts`: converted to current 250bp/v2 values and full replacement-field payloads. Commit `2cd34472858a62b647e1ef870676b6b5a21468c2`; exact-commit CI success.

The dedicated admission suite was then strengthened:
- Commit `c6916159b7ce74089467da177061c3253b94d63e` adds SQL-vs-BigInt half-unit rounding boundary checks at gross minor units 20, 21, 60, and 61.
- Commit `3dba1155db8605e4d0c8942ae22bf2f2009d5bd2` changes the historical preservation case to seed a 1% allocation before migration 0151, apply migrations 0151–0170 in order, then apply 0171 and assert the original 1% row remains unchanged. Its combined CI status was not yet available at the last read.

The last confirmed green exact-head CI remains `17c8a65c...`; the latest follow-up commits `c691615...` and `3dba115...` require refreshed CI status before claiming the strengthened tests are green.


## CI refresh — 2026-11-11

The strengthened acceptance tests are now verified:
- `c6916159b7ce74089467da177061c3253b94d63e` (half-unit rounding boundaries): `ci/circleci: verify = success`.
- `3dba1155db8605e4d0c8942ae22bf2f2009d5bd2` (pre-0151 historical row preservation): `ci/circleci: verify = success`.
- The later documentation-only commits are independently progressing; latest branch head at this read is `fe32ee5fa9a282ca3e6bbe486998df731e201831`, whose CI status was pending. This does not change the successful exact-code-commit results above.
