> **Superseding implementation and owner-policy note — 2026-11-21:** No sales or completed transactions have occurred. The active rate is **2.5% (250bp) from public launch**, beginning with the first transaction, allocated **50/20/20/10**. There is no historical 1% delta, buyer/project liability, or retroactive correction. Any 1% / 100bp / 50-40-10 material in this dated inventory is historical schema/test-fixture evidence only, not a current operational path. On 2026-11-21 the deprecated 1% operational calculators were removed, current-policy tests/source guards replaced their old arithmetic tests, and migration 0171's 250bp admission trigger was added to local D1 smoke assertions. See the current commission policy and execution register for exact evidence.

# PDSE Commission Allocation Test-Writer Inventory — 2026-11-11

## Status and scope

**Status:** branch-source inspection; documentation only. No migration, production writer, fixture, ledger or financial record was changed by this inventory.

**Inspected ref:** `docs/parallel-development-engine-20261110`, source checkpoint `5308b8ebdec40af3b8ef3e2fd50ffeed12875c2c`.

This is an expanded targeted inventory of test files that directly insert into `commission_allocations`. It supplements, and does not replace, the repository-wide pre-implementation scan required by `docs/PDSE-POST-0151-NEW-ALLOCATION-RATE-GUARD-PLAN-20261111.md`.

## Confirmed post-0151 fixture risks

The following files contain direct allocation inserts that must be classified before a strict current-rate insert guard is added:

| Test file | Confirmed pattern | Required treatment |
|---|---|---|
| `tests/commission-basis-invariants.test.ts` | Generic helper omits rate/version and inserts 10 on gross 1,000; a test explicitly expects the post-migration default to be 100bp/v1. | Replace ordinary fixtures with explicit 250bp/v2; move historical 100bp proof into a populated pre-0151 upgrade fixture. |
| `tests/commission-reserve-terminal-states.test.ts` | Multiple direct inserts omit rate/version. Several fixtures use gross 1,000 / fee 10 / legacy 5-4-1 amounts; later v2-labelled rows also omit rate/version and use old totals. | Convert ordinary post-guard inserts to explicit 250bp/v2 and recalculate amount/component fields with the existing deterministic split helper. Keep terminal-state rejection tests focused on terminal-state behavior. |
| `tests/association-tahawy-pool-guard.test.ts` | Some current fixtures already provide 250bp/v2; other completed-sale fixtures insert gross 10,000 / fee 100 / legacy 50-40-10 without rate/version. | Convert current fixtures to gross 10,000 / fee 250 / project 125 / tree 50 / transaction 50 / Association 25; verify TAHAWY scaling independently. |
| `tests/referral-settlement-writer-sqlite.test.ts` | Settlement fixture inserts gross 100,000 / fee 1,000 / project 500 / referral aggregate 400 / Association 100 with v2 split metadata but omits rate/version. | Convert to 250bp/v2: fee 2,500 / project 1,250 / referral aggregate 1,000 / Association 250 / tree 500 / transaction 500; independently verify TAHAWY fixture expectations. |
| `tests/referral-reserve-reclassification-migration.test.ts` | Several direct inserts use gross 100,000 / fee 1,000 and 50-40-10 fields; one explicitly labelled legacy settlement uses `legacy-v1`. | Separate ordinary current-policy fixtures from intentionally legacy source-family fixtures. Legacy fixture must be seeded before the strict insert guard or constructed through the documented pre-guard upgrade fixture; never weaken the new guard. |
| `tests/stockout-referral-routes-migration.test.ts` | Some direct inserts provide 250bp/v2; multiple later fixtures omit rate/version and include 1% totals, including route-evidence, replacement and terminal-state scenarios. | Convert current allocations to 250bp/v2 and preserve each test's specific route/replacement/terminal invariant. |
| `tests/referral-settlement-attribution-sqlite.test.ts` | Direct allocation seed found; rate/version columns require targeted inspection before classification. | Inspect full insert and values during fixture conversion; do not assume it is historical solely because it is in an attribution test. |
| `tests/transaction-referral-target-migration.test.ts` | Direct allocation seed found; rate/version columns require targeted inspection before classification. | Inspect full insert and values during fixture conversion; preserve migration-specific source-state semantics. |

## Targeted files with no direct allocation insert found

- `tests/commission-allocation.test.ts`: no direct SQL insert into `commission_allocations` found in the inspected source.
- This finding is limited to the exact source checkpoint and the direct-insert patterns searched; it is not proof that indirect helpers or other files cannot write allocations.

## Migration acceptance implications

1. The new guard must reject post-migration inserts that omit the rate fields, explicitly request 100bp/v1, mismatch rate and version, or supply a non-250bp fee.
2. Existing historical 100bp rows must survive migration unchanged. Historical fixtures must be created before applying the strict guard in a populated-upgrade test.
3. Every current-policy fixture must provide the exact current rate/version and a commission amount that matches the 250bp gross basis. Component conservation and split-version checks remain independently enforced.
4. A v2 split label does not prove a v2 commission rate. Fixtures must explicitly assert both dimensions.
5. Test-only historical fixtures must not become a backdoor for production writers or direct post-migration SQL.
6. SQLite acceptance is not Worker/D1 acceptance; exact branch-head CI must cover both the full Bun suite and the Worker/D1 harness.

## Not yet established

- Exhaustive inventory of every allocation writer in every test file, migration fixture, helper and non-test SQL path.
- Full inspection of all values in the attribution and transaction-referral fixtures listed above.
- The final additive migration design, including SQLite trigger behavior for `INSERT OR REPLACE` and the D1 dialect/runtime.
- Converted fixtures, new guard tests, local test results or exact-head CI results.

**Disposition:** do not add the strict insert migration until the remaining writer inventory and fixture conversion are complete. Do not mark 1% creation paths closed.


## Execution delta — 2026-11-11

The status above is the original read-only inventory checkpoint. The following implementation work happened after that checkpoint and supersedes its "no fixture changed" statement for the paths listed here:

### Current-policy fixtures refactored

- `tests/commission-reserve-terminal-states.test.ts`: baseline and Association eligibility allocations now carry explicit 250bp rate/version and v2 split/component metadata. Commits `312f466989252581021b5db039bcc65140774014` and `4c3f345929002bb33e7823a5e9f5dc89170a3055`; both exact-commit CI checks success.
- `tests/association-tahawy-pool-guard.test.ts`: main sale and completed-sale helper allocations now use a 2.5% gross basis and explicit 50/20/20/10 component metadata. Commit `3fb19bcc99efae17808c9f061ed8e612d78e17ca`; exact-commit CI success.
- `tests/referral-settlement-writer-sqlite.test.ts`: settlement fixture gross reduced to 40,000 with 1,000 fee (2.5%), retaining dependent reserve amounts while explicitly recording v2 rate/split metadata. Commit `dd1d5f3fcf924f0820861b0f197e5a7631cb5fa4`; exact-commit CI success.
- `tests/referral-reserve-reclassification-migration.test.ts`: four current fixtures now use gross 40,000 / fee 1,000 and explicit 250bp metadata; the explicit `legacy-v1` fixture is preserved. Commit `bd2fe81931dc491f34c13e68a592956d0c482755`; exact-commit CI success.
- `tests/stockout-referral-routes-migration.test.ts`: seven mixed-version current fixtures now use a 2.5% basis and explicit v2 split metadata; two existing 250bp helper fixtures now declare the full split components. The route-history `allocation-intent-replace` fixture remains unchanged. Commits `f5bbc41f38709c4474416a4368a8df0dfc2bd736`, `707f712259acd6bd1377a31a09b2670b303b03b2`, and `a567cefccea4fb5cf59dc436708ba707aae8c4ee`; exact-commit CI success.

### Historical compatibility boundaries added

- `tests/commission-basis-invariants.test.ts` excludes the future 0171 strict admission migration so its 1%/50-40-10 historical invariants remain pre-admission. Commit `a8145d642cdc6dd20de4f8a9153db80631dafa13`; exact-commit CI success.
- `tests/referral-settlement-attribution-sqlite.test.ts` excludes the future 0171 migration so its historical v1 attribution branch remains a pre-admission fixture; the v2 branch remains current. Commit `2fb583d7c4327e2e66537312b311437f9f6c7b9a`; exact-commit CI success.
- `tests/transaction-referral-target-migration.test.ts` excludes future 0171 and labels the preserved historical 1% allocation/reward split as v1. Commit `5e233bc583e9b20facdf3a4b82bd99b4f704e105`; exact-commit CI success.

### Current status and limitations

- The above changes are test-only and preserve financial-history fixtures; no production financial rows or balances changed.
- This is not yet an exhaustive repository-wide allocation-writer inventory. Direct SQL, helper-mediated writes, seed scripts, dynamic SQL, migration fixtures and Worker/D1-specific writers still require a final scan.
- Strict migration `0171_commission_allocation_current_policy_admission.sql` has not been created.
- No local Bun or real Worker/D1 test execution is claimed.
- The audit follow-up document `docs/PDSE-STRICT-COMMISSION-WRITER-AUDIT-FOLLOWUP-20261111.md` is the current consolidated execution record.


## Expanded scan delta — 2026-11-11

Additional adjacent test suites were inspected after the initial inventory update:

- `tests/budget-surplus-ledger.test.ts`: converted to 250bp/v2 current-policy allocations; no-replace tests now select and resubmit all required current allocation fields. Commit `2cd34472858a62b647e1ef870676b6b5a21468c2`; exact-commit CI success.
- `tests/commerce-ledger-sqlite.test.ts`: direct 1% fixtures retained as legacy order/ledger lifecycle evidence; setup excludes future 0171. Commit `0b484995bea44bc6557a2d3473c1fa82b92b2e15`; exact-commit CI success.
- `tests/order-fulfillment-idempotency.test.ts`: direct 1% fixtures retained as legacy fulfillment/idempotency evidence; setup excludes future 0171. Commit `23fb3e28303eae95075024804c5167b833819d98`; exact-commit CI success.
- `tests/included-price-commission-basis-migration.test.ts`: current writer helper already uses the current 250bp calculator and explicit v2 metadata; historical row is seeded before the relevant migration boundary.
- `tests/referral-tree-path-contributions-migration.test.ts` and `tests/tahawy-aggregation-book.test.ts`: inspected allocations already use explicit 250bp/v2 metadata.
- `tests/migration-historical-backfill.test.ts`: allocations are deliberately seeded before later migration tails; preserve their historical source amounts and versions.
- `tests/commerce-security.test.ts` contains source assertions, not direct allocation fixture writes; `tests/referral-settlement-attribution.test.ts` contains a read query; `tests/tahawy-claim-source-context.integration.test.ts` uses a purpose-built isolated schema rather than the numbered migration chain.

The scan covered selected financial/order/referral/stockout test families and the recursive repository tree checkpoint. It is not yet a proof that all dynamic SQL, indirect helper writes, non-test scripts, or all repository paths are exhausted. The consolidated audit remains `docs/PDSE-STRICT-COMMISSION-WRITER-AUDIT-FOLLOWUP-20261111.md`.

**Current disposition:** strict 0171 admission migration remains unimplemented; do not mark legacy 1% insertion paths closed.


## Strict admission gate delivery — 2026-11-11

The previously proposed strict gate has been implemented:

- `migrations/0171_commission_allocation_current_policy_admission.sql`, commit `4cc19a723af01ebb85a7894ec21619d3bb6dc2bf`, adds an INSERT-only trigger requiring 250bp, `commission-rate-v2-250bp`, and `commission-split-v2-50-20-20-10`.
- Existing historical allocations are not rewritten. The dedicated migration test inserts a 100bp/v1 row before 0171, applies the migration, and verifies its original fields remain unchanged.
- `tests/commission-allocation-current-policy-admission.test.ts`, commit `17c8a65c448d2b5208a74e7018b0da9f2c4f67f3`, covers positive current admission, legacy/default/mixed versions, legacy split, wrong fee, wrong component split, fractional amount, maximum safe gross, INSERT OR REPLACE, and historical preservation.
- Exact-commit CI status for `17c8a65...`: `ci/circleci: verify = success`.

**Disposition:** the strict 0171 admission migration is implemented in this branch and its dedicated exact-commit CI check is green. Local Bun and a separately observed hosted Worker/D1 migration run were not performed. No production financial records or balances were changed.


## Final test status refresh — 2026-11-11

- Strict migration implementation: commit `4cc19a723af01ebb85a7894ec21619d3bb6dc2bf`.
- Dedicated test suite with rounding-boundary coverage: commit `c6916159b7ce74089467da177061c3253b94d63e`, exact-commit CI success.
- Dedicated test suite with pre-0151 historical-row upgrade preservation: commit `3dba1155db8605e4d0c8942ae22bf2f2009d5bd2`, exact-commit CI success.
- Current branch head at this read: `fe32ee5fa9a282ca3e6bbe486998df731e201831` (documentation-only follow-up; CI pending at read time).
- No local Bun or separately observed Worker/D1 execution is claimed.
