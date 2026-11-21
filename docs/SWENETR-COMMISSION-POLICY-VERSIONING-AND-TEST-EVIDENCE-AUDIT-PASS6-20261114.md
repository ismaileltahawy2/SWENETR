> **Superseding implementation and owner-policy note — 2026-11-21:** No sales or completed transactions have occurred. The active rate is **2.5% (250bp) from public launch**, beginning with the first transaction, allocated **50/20/20/10**. There is no historical 1% delta, buyer/project liability, or retroactive correction. Any 1% / 100bp / 50-40-10 material in this dated inventory is historical schema/test-fixture evidence only, not a current operational path. On 2026-11-21 the deprecated 1% operational calculators were removed, current-policy tests/source guards replaced their old arithmetic tests, and migration 0171's 250bp admission trigger was added to local D1 smoke assertions. See the current commission policy and execution register for exact evidence.

# SWENETR Commission Policy Versioning and Test Evidence Audit — Pass 6
Date: 2026-11-14

## 1. Purpose and evidence boundary

This pass resolves a potentially misleading overlap between retained historical 1% / 50-40-10 compatibility code and the current 2.5% / 50-20-20-10 production policy. It also maps the principal source-level test evidence for commission admission, fulfillment, settlement, stockout routing, replenishment and AI task-state guards.

Snapshot: branch `docs/core-architecture-boundary-map-20261114`, HEAD before this pass `1c8e21eb9d378a666c3163c3978708f0b42a3859`. Source evidence was read directly from the current branch. Test files were inspected as source only; **no test command was run in this pass**. A test's presence and assertions do not prove that it currently passes in CI or against production D1.

## 2. Current production commission path

The production fulfillment handler in `src/lib/api/commerce.functions.ts` was inspected at its allocation construction and D1 batch:

1. Fee: `calculateCurrentCommissionFee(order.commission_basis_minor)`.
2. Split: `calculateFixedCommissionComponents(commissionFee.commissionMinor)`.
3. TAHAWY: `calculateCurrentCommissionTahawy(BigInt(order.commission_basis_minor))`, followed by the separate TAHAWY component split.
4. Allocation insert persists the current fee rate basis points/version, current fixed-split rule version, four component values, and TAHAWY rule version.
5. The allocation insert is conditional on the exact accepted order snapshot and the absence of an existing allocation.
6. Four component accrual rows are inserted as held entries in the same ordered D1 batch as allocation/fulfillment. Fulfillment requires the allocation to exist; route fulfillment evidence is tied to the exact fulfilled order and allocation.

The production handler contains no call to the deprecated `calculateCommissionAllocation` legacy helper. Its current helper call sites are the explicit current-rate/current-split functions above.

## 3. Rate and split version boundaries

| Concern | Historical compatibility | Current admission |
|---|---|---|
| Gross-sale fee | 100 basis points / 1%, version `commission-rate-v1-100bp` | 250 basis points / 2.5%, version `commission-rate-v2-250bp` |
| Allocation split | Historical `commission-split-v1-50-40-10` | `commission-split-v2-50-20-20-10` |
| TAHAWY rate | Deprecated 1% helper | 2.5%, `commission-tahawy-v2-250bp` |
| TAHAWY component split | Not a live settlement instruction | Independent rule version `commission-tahawy-v1-50-20-20-10` |

Migration 0151 adds rate snapshot columns with historical defaults of 100bp and `commission-rate-v1-100bp`, so pre-existing rows retain their recorded policy. It also validates the arithmetic against the rate version and prevents later changes to the rate snapshot. Those defaults are a historical data-preservation mechanism, not authorization for new allocations at 1%.

Migration 0171 adds a BEFORE INSERT admission trigger. A new allocation must have rate 250bp, rate version `commission-rate-v2-250bp`, and split version `commission-split-v2-50-20-20-10`. Missing, mixed-version, old-rate or old-split insertions are rejected. Migration 0164's no-replace identity guard remains relevant; the 0171 test explicitly checks INSERT OR REPLACE cannot bypass it.

The current fixed split is 50% project, 20% referral tree, 20% transaction referral, 10% Association. The two referral components are distinct and combined only where the legacy aggregate referral column requires their sum. The TAHAWY rule version is independent from the live-currency commission rate version; do not conflate the strings merely because the TAHAWY split version includes the 50/20/20/10 proportions.

## 4. Why legacy 1% tests still exist

The following source facts are intentional compatibility boundaries:

- `commission-allocation.ts` retains `COMMISSION_RATE_BASIS_POINTS = 100`, `COMMISSION_RULE_VERSION = commission-split-v1-50-40-10`, and `calculateCommissionAllocation` as deprecated historical compatibility. The same module exposes current 250bp and fixed v2 helpers.
- `commission-tahawy.ts` retains the old 1% calculation as deprecated historical compatibility while the current accrual path uses 2.5%.
- `tests/commission-basis-invariants.test.ts` constructs its legacy schema fixture by applying migrations in lexical filename order while explicitly excluding 0171. It tests the legacy 1%/50-40-10 guards and historical row preservation, and also tests the v2 split behavior in the pre-0171 compatibility schema.
- `tests/order-fulfillment-idempotency.test.ts` also excludes 0171 and labels its direct 1% SQL writers as legacy lifecycle/idempotency fixtures; its comments point to dedicated 250bp tests for current admission.
- `tests/commission-allocation-current-policy-admission.test.ts` is the strict 0171 test suite. It applies the full migration sequence including 0171 and checks historical row preservation plus acceptance of only the current 250bp/v2 split on new inserts.

Therefore, reading the legacy test names or deprecated helper constants in isolation can create a false impression that new transactions still use 1%. The production handler and strict migration admission trigger provide the current-policy boundary. The legacy helper remains a maintenance risk if a future caller imports it; source-level caller closure for every symbol and test remains a required gate before extraction.

## 5. Test evidence topology

| Domain invariant | Inspected test evidence | Source-level coverage observed | Execution status |
|---|---|---|---|
| Current commission admission | `tests/commission-allocation-current-policy-admission.test.ts` (375 lines) | Historical rows preserved; only 250bp + v2 split admitted; missing/legacy/mixed values rejected; safe integer and rounding boundaries; INSERT OR REPLACE guard | Not run in this pass |
| Rate/split arithmetic and gross basis | `tests/commission-allocation.test.ts` (367 lines), `tests/commission-fixed-split-v2.test.ts` (90 lines), `tests/commission-basis-invariants.test.ts` (646 lines) | Integer arithmetic, half-up rounding, largest remainder, gross-sale basis, exact four-way conservation, snapshot immutability, DB v2 split admission | Not run in this pass |
| Fulfillment atomicity/idempotency | `tests/order-fulfillment-idempotency.test.ts` (557 lines) | Retry duplication, rollback, stale snapshot/referral rejection, allocation/fulfillment/audit event coupling | Not run in this pass |
| Held referral settlement | `tests/referral-settlement-writer-sqlite.test.ts` (514 lines) | Same-key replay, confirmed pre-commit retry, concurrent settlement, rollback on final audit/reward failure, lost acknowledgement readback, merchant ancestry only, 53-depth bound | Not run in this pass |
| Stockout route lifecycle | `tests/stockout-referral-routes-migration.test.ts` (2,910 lines) | Durable epoch snapshot, both notifications, sequential attempts, three real fulfilled sales, exact canonical identity, third-attempt hide, order intent and fulfillment evidence, immutable route facts | Not run in this pass |
| Inventory restock/stock quantity | `tests/product-inventory-restock-events.test.ts` (331 lines) | Zero-to-positive epoch, no epoch for positive stock, append-only event, idempotency, cancellation/restock distinction, concurrent last-unit reservation, ordered batch rollback | Not run in this pass |
| AI task state | `tests/ai-task-state-ledger.test.ts` (476 lines) | Queued initial state, immutable events, optimistic version, legal transitions, result-before-success, SQL bypass guards, invalid metadata rejection | Not run in this pass |
| AI task results | `tests/ai-task-result-ledger.test.ts` (262 lines) | Result ledger source inspected; full assertion mapping not completed in this pass | Not run in this pass |
| Financial terminal states and payout blocks | `tests/commission-reserve-terminal-states.test.ts` (3,217 lines) | Source includes terminal-state immutability, payout fail-closed controls, conservation and exact split coverage | Not run in this pass |

## 6. Test harness and proof limitations

- Several SQLite migration tests load every migration by sorting filenames lexically. The test harness behavior is source-observed, but it is not proof of the migration order applied in the production D1 database.
- Some suites deliberately omit 0171 to isolate historical schema compatibility. They must not be interpreted as current-policy admission proof.
- The 0171 strict-admission test is separate and must remain in the required test set.
- The long terminal-state and route migration suites include many invariants but source inspection does not establish that every case is executed in the current CI workflow.
- No tests, build, generated route-tree step, transport verification or production D1 query were executed in this pass.
- A complete test-to-production-writer mapping and exact-head CI artifact review remain open.

## 7. Architecture consequences

1. Keep historical 1% snapshots immutable; do not retroactively rewrite already persisted commission allocations merely to make them look like the current rate.
2. Keep new allocation admission fail-closed at 250bp + v2 50/20/20/10. Do not remove 0171 or weaken its no-replace protection.
3. Keep legacy helper exports clearly deprecated and prove no production caller exists before deleting or relocating them.
4. Preserve independent versioning for live-currency rate, fixed split and TAHAWY component arithmetic.
5. Do not split commission calculation, allocation persistence, held component accrual and order fulfillment into separately committed adapter operations. Their current ordered batch and database guards are one atomic business boundary.
6. Keep historical compatibility tests and current admission tests separate but both required; label their intent so future maintainers do not misread 1% test fixtures as current policy.

## 8. Change and verification record

- Documentation/source inspection only.
- No runtime code, SQL migration, commission rate, split, TAHAWY rule, financial ledger or deployment changed.
- No test/build/CI command was initiated by this pass.
- This is a source-evidence map, not a test pass or production readiness declaration.
