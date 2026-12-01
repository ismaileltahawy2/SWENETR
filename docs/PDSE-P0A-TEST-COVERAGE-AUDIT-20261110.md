# PDSE P0-A — Test Coverage Audit for Currency Provenance

**Checkpoint:** 2026-11-10  
**Status:** static test inventory; no test execution claimed in this document  
**Scope:** coverage of the source-time currency tuple `(currency, currency_minor_digits, currency_definition_release_id)` from product/order through financial descendants.

## 1. Verification boundary

The latest branch head before this audit, `0d354b4822f1faf2dbd00db45e40bf4b7381c1cf`, has a successful CircleCI `ci/circleci: verify` status. This is evidence that the configured workflow passed for that exact head. It is not a substitute for the source-level coverage analysis below, and it does not prove hosted multi-isolate D1 behavior, production release governance or live financial activation.

No local Bun command was run as part of this static audit. Test names and assertions below were read from the checked-in branch files.

## 2. Existing test coverage

| Test area | Existing evidence | What it protects | P0-A coverage status |
|---|---|---|---|
| Order placement | `tests/commerce-security.test.ts`: first-primary session, safe price arithmetic, stock CAS/batch, retry payload, idempotency | Order integrity and replay safety | **Partial.** Does not assert source-time minor digits or currency-definition release ID are read, pinned, snapshotted or compared |
| Fulfillment/commission allocation | Same file: one-time allocation, component/reserve conservation, exact TAHAWY component snapshots, ambiguous batch recovery | Current commission arithmetic and guarded fulfillment | **Partial.** No full tuple equality from order into allocation, accruals or reserve |
| Association minor-unit | Same file and migration-source assertions | Eligibility, pool conservation, fail-closed gates | **Partial.** No release tuple propagation or same-code/different-release separation |
| Association TAHAWY | Fulfillment source guards and exact component amount snapshots are covered by source-contract tests | Four component values and held-state replay checks | **Partial.** No exact source tuple inheritance or beneficiary-plus-remainder conservation proof for production handler |
| Referral settlement writer | `tests/referral-settlement-writer-sqlite.test.ts`: atomic settlement, same-key replay, concurrent same-allocation attempt, rollback, lost acknowledgement, actor/ownership, vertical attribution | SQLite-adapted writer behavior and exact readback under simulated scenarios | **Partial.** Fixture and settlement assertions use currency/amount and route evidence, not source-time minor digits/release ID |
| Referral schema/evidence | `tests/commerce-security.test.ts`: FK/UNIQUE, immutable/no-delete and no-REPLACE migration source assertions | Selected evidence-table identity/immutability | **No P0-A tuple coverage.** These are schema guard checks, not provenance propagation tests |
| FX reporting conversion | `tests/commerce-security.test.ts`: order-derived source amount, fulfilled-order ownership, first-primary session, reporting purpose | Source amount and actor/rate access boundary | **Partial.** No independent source/target release ID assertion or release-aware idempotency/readback |
| TAHAWY claim | Same file: first-primary session, source entitlement lookup, claim-only idempotency replay, disabled issuance/cash settlement | Ownership, held source and replay category | **Partial.** Current test does not require source release identity; implementation derives digits through runtime Intl |
| Runtime minor-unit helper | \`tests/currency-minor-units.test.ts\`: checks runtime Intl metadata for USD/EGP/JPY/KWD and rejects malformed/unsupported codes | **Helper coverage only.** It verifies the runtime helper; it does not test an authoritative versioned registry, approved release lifecycle, product/order pinning or historical provenance |
| Partial ledger reversal | `tests/partial-ledger-reversal.test.ts`: exact BigInt arithmetic, currency/digit/release equality, decimal bounds and cumulative cap | Pure validator arithmetic and equality checks | **Partial.** Release ID is caller-supplied equality context; tests do not prove registry membership, actor/source authorization, production persistence or tuple propagation from the earning row |
| PDSE impact analyzer | `tests/pdse-impact-analyzer.test.ts`: deterministic work batches, contract/dependency gates, manifest validation | Read-only orchestration and scheduling gates | **Not applicable** to monetary tuple persistence |

## 3. Confirmed coverage gaps

The inspected tests do not currently establish these P0-A properties:

1. Product creation binds an approved release tuple rather than a hard-coded precision.
2. Product edits preserve or deliberately replace the pinned tuple under the approved listing lifecycle.
3. Order placement snapshots the exact tuple at the same serialized point as price/currency and includes it in CAS and idempotency replay.
4. Fulfillment allocation and all four component accruals inherit the exact order tuple.
5. Association minor-unit, Association TAHAWY, referral reserve, Referral Tree, Transaction Referral, reserve reclassification and both Budget Surplus families inherit and read back the exact tuple.
6. Same currency code and same exponent under two release IDs remain separate in every monetary aggregation.
7. FX conversions independently preserve and validate source and target release identities.
8. TAHAWY claims inherit source entitlement provenance even if runtime Intl metadata changes.
9. Read-model DTOs expose the complete tuple or explicit unknown provenance; formatters use pinned digits and aggregations partition by full tuple.
10. Legacy rows with unknown provenance remain unknown and are excluded from precision-dependent totals without assumed EGP/2.
11. Same-key retry with changed tuple conflicts; lost acknowledgement succeeds only after exact tuple readback.
12. Hosted first-primary D1 concurrent writes, release suspension races and lost acknowledgements are exercised independently of the SQLite adapter.

## 4. Required test additions, ordered by dependency

### T0 — Registry and product release
- Registry fixture tests: approved, pending, suspended, superseded-but-pinned, revoked, wrong-purpose and unknown release.
- Product creation rejects client-supplied digits/release state and derives the tuple from the authoritative approved registry.
- Product update preserves the current pin unless an explicitly authorized transition applies.
- Release lifecycle race test: suspension and product/order write serialize deterministically.

### T1 — Order snapshot
- Assert the complete tuple is included in product read, price/currency CAS, persisted order, prior-order replay and exact readback.
- Mutate product price or release after order creation; the existing order's complete tuple remains unchanged.
- Same idempotency key with a changed tuple is a conflict; lost acknowledgement requires exact full-tuple readback.

### T2 — Fulfillment and all descendants
- One canonical fixture creates an order under R1 and verifies R1 on allocation, four component accruals, reserve and every eligible descendant.
- Add a negative fixture that attempts a mismatched digit or release ID in each writer family and requires fail-closed rollback.
- Verify exact destination sets and tuple equality, not merely row counts or upper caps.
- Keep minor-unit and TAHAWY amount domains separately conserved.

### T3 — Referral settlement
- Extend the SQLite D1 adapter fixture with source-time tuple fields after the migration contract is frozen.
- Assert tuple equality in expected settlement snapshot, all bulk inserts, reserve reclassification, surplus, audit context, replay and exact readback.
- Preserve existing rollback, concurrent same-allocation and lost-ack scenarios.

### T4 — FX and TAHAWY
- FX: independently validate source and target releases; same currency code does not imply same release; conversion-purpose scope is mandatory.
- TAHAWY: claim reads release from the source entitlement/allocation, not runtime Intl; changed runtime metadata does not change source provenance.
- Do not activate cash settlement or issuance as part of these tests.

### T5 — Read models and legacy
- Full-tuple grouping tests across dashboards, owner ledgers, Association, referral and TAHAWY.
- Formatting tests with 0/2/3/4 minor digits and unknown provenance.
- Legacy unknown rows are visible as unknown but excluded from precision-dependent aggregate values.
- No implicit backfill or currency-code-based release inference.

### T6 — Hosted D1
- Run separately against an isolated test D1 environment: concurrent order placement, fulfillment, release suspension race, same-key replay, changed payload, lost acknowledgement and read-after-write consistency.
- Record environment, migration set, exact branch SHA and test evidence. SQLite adapter success must not be described as hosted D1 proof.

## 5. Test authoring gate

Do not add source-contract tests that merely assert a proposed field name before the canonical schema and migration contract are frozen. Once the contract is frozen, prefer tests against production predicates/writers and migrated SQLite over fragile string-only assertions. Keep static source-contract tests only for boundaries that cannot be exercised without the Worker runtime.

No local test run, hosted D1 test, migration, runtime code, schema, financial state, registry release, backfill, UI, payout, reserve release, merge or deployment is performed or authorized by this audit.


## 6. Focused TAHAWY downstream-projection test gap (2026-11-10)

The current named test suites were rechecked against the production writer boundaries:

- `association-tahawy-pool-guard.test.ts` exercises migrated SQLite guards for Association eligibility, aggregate upper caps, exact decimal arithmetic, surplus remainder caps, immutability and paired-reversal gates. It does not invoke the production fulfillment/recovery path and does not prove the all-state destination equation.
- `referral-settlement-tahawy.test.ts` exercises the pure TAHAWY planner. The production minor-unit referral settlement tests do not prove that the planner's TAHAWY rewards and remainder are atomically persisted or read back.
- `fulfillment-batch-recovery.test.ts` covers five recovery scenarios through the generic recovery helper, with supplied/mock readback outcomes. It does not query the production TAHAWY reward and surplus ledgers.
- `tahawy-aggregation-book.test.ts` and `tahawy-claim-source-context.integration.test.ts` exercise claim-source guards and compensation rules for supported source families. They do not close the missing transaction-referral source family or project-share destination.
- `owner-policy-settings.test.ts` proves policy-setting/audit guards, not project-share accrual disposition or owner-ledger same-session reads.

### Required production-path test set after contracts are frozen

1. Fulfillment exact readback for each of the four component source accruals and every defined destination, using allocation-scoped decimal-string arithmetic.
2. Association: rewards + Association surplus + explicit held residual equals the allocation Association TAHAWY share in every state; include no-beneficiary, floor remainder, one-unit short/over, duplicate/wrong allocation and commit-then-throw recovery.
3. Referral tree: invoke the approved planner from the production writer; atomically persist beneficiary rewards and remainder/held disposition; verify exact equality, idempotent replay, rollback and lost-ack recovery.
4. Transaction referral: only after beneficiary/destination/remainder/reversal/aggregation contract approval, test the writer and exact source-to-destination equation.
5. Project share: once its retained destination contract is approved, test source-to-project-ledger projection and owner readback; do not treat the policy toggle as a financial destination.
6. Owner read surface: test that identity, owner binding, policy/audit and ledger projection use one first-primary session, and test allocation-level pagination/reconciliation rather than relying on a 500-row sample.

**Disposition:** these are test coverage gaps established by source/test inspection. No test suite was executed locally in this turn; no hosted D1 run is claimed. No code, migration, ledger, UI or financial state was changed.


## 7. Owner allocation reconciliation read-model test decomposition (2026-11-10)

The owner read-model contract in API-to-writer inventory section 20 is decomposed below into independently verifiable test groups. These are acceptance requirements, not claims that the tests or implementation exist.

### OR1 — Identity and session coherence

- Resolve actor, configured owner binding, policy/audit, allocations, source accruals and destinations through one first-primary session.
- Prove a non-owner cannot read by changing allocation, account, source or pagination identifiers.
- Prove a missing owner binding, ambiguous session or failed identity lookup returns unavailable and no partial financial payload.
- Prove identity and data reads cannot split across primary/replica contexts within one response.

### OR2 — Complete and deterministic coverage

- Seed more than 500 source allocations and destination rows; traverse every page and prove no omissions or duplicates.
- Use a stable compound cursor derived from persisted ordering keys; prove equal timestamps and repeated IDs do not skip rows.
- Verify totals are computed over the same complete filtered population as the returned coverage metadata.
- Fail closed when a page is missing, repeated, reordered incompatibly or cannot be read consistently.

### OR3 — Source/destination identity and terminal state

- Reject duplicate destination rows, wrong allocation IDs, wrong source family, wrong component key and mismatched currency/provenance tuple.
- Distinguish held, reversed/compensated, unresolved, unavailable and reconciled states; never infer paid from a terminal reserve transition.
- A missing destination must remain unresolved unless a persisted held-residual record with matching allocation, component, reason and lineage accounts for it.
- Commit-then-throw and retry must return the same persisted reconciliation result without duplicate projection rows.

### OR4 — Exact TAHAWY equations

- Association: beneficiary rewards + Association TAHAWY surplus + explicit held residual equals the immutable Association component amount.
- Referral tree: beneficiary rewards + referral-tree TAHAWY surplus + explicit held residual equals the immutable referral-tree component amount.
- Compare canonical decimal strings, including values above signed 64-bit and JavaScript safe-integer limits; reject malformed, negative or noncanonical values.
- Cover zero beneficiaries, all-held, floor division remainder, one-unit short, one-unit over, missing rows, duplicates and wrong-allocation rows.
- Do not execute an equation for project share or transaction referral until their destination contracts are approved; report their disposition as unresolved.

### OR5 — Currency provenance isolation

- Partition monetary projections by currency code, minor digits and immutable definition release ID.
- Reject or mark legacy-unknown provenance as unavailable for precision-dependent totals; do not infer a release from currency code or current product settings.
- Prove source and target FX contexts cannot be conflated with settlement balances.

### OR6 — Failure atomicity and recovery

- Inject read failure between source and destination pages; return incomplete/unavailable, never a partial complete total.
- Inject concurrent append/reversal and verify the documented snapshot/session semantics prevent mixed-state reconciliation.
- Verify retry, lost acknowledgement and page replay do not double-count or mutate any financial row.

**Execution gate:** author these tests against the frozen production query/DTO and migrated SQLite fixtures; reserve hosted D1 concurrency and first-primary guarantees for a separately identified isolated D1 run. Do not add string-only tests that lock in unapproved schema names. No implementation or test execution is implied by this decomposition.


## 8. Association TAHAWY production destination and residual edge-case audit (2026-11-10)

Static inspection of the Association allocation block in `src/lib/api/commerce.functions.ts` adds the following details to the prior destination-readback gap:

1. The four `commission_component_accruals` rows are inserted with `status='held'`. The Association TAHAWY writer then computes equal floor shares with BigInt division and a modulo remainder.
2. When at least one eligible merchant receives a positive floor share, the writer attempts to insert the exact modulo remainder into `budget_surplus_tahawy_entries`, but only if the count of persisted reward rows equals the expected reward count.
3. If no eligible merchant exists, if the per-merchant floor share is zero, or if a conditional reward insert loses an eligibility race, no explicit TAHAWY residual row is written by this block. The source component accrual remains `held`; this is a source-level hold, not a separately identified residual destination record.
4. The existing database guards prove that Association reward + Association TAHAWY surplus does not exceed the immutable pool. They do not prove equality and do not require an explicit residual record for the difference.
5. The current 24-case migration-level guard suite covers pool overrun, exact floor/remainder examples, large decimal values, immutability and paired reversal gating. The inspected production fulfillment/readback path is not covered by an allocation-level exact-equality assertion for all no-beneficiary, zero-floor and eligibility-race cases.

### Additional acceptance cases

- No eligible merchants: zero beneficiary rewards, zero TAHAWY surplus, full source amount explicitly classified as held residual with allocation/component/reason lineage.
- Eligible merchants but floor share zero: full amount remains explicitly held; no zero-value reward row and no accidental surplus classification.
- Eligibility race after candidate discovery: persisted reward count mismatch prevents surplus insertion; exact residual is represented as held and the readback reports incomplete until reconciled.
- Partial reward persistence is impossible within the fulfillment batch on SQL failure; conditional zero-row outcomes must nevertheless be distinguished from successful row creation.
- For each case, prove exact equality: reward sum + surplus sum + persisted held residual = immutable Association component amount. Test one-unit-under and one-unit-over failures, duplicate/wrong-allocation rows and lost-ack recovery.

**Boundary:** this is a static code/test-coverage audit. It does not assert a production defect in atomic SQL execution, does not change the existing reserve or surplus policy, and does not implement a new held-residual ledger. Such a ledger requires an approved contract and migration. No tests were run in this audit.


## 9. Referral Tree TAHAWY writer/readback/claim boundary tests (2026-11-10)

The focused source trace identifies a testable integration seam beyond the five existing pure-planner tests:

- Schema default: a writer-created `referral_tree_rewards` row receives `amount_tahawy='0'` unless the bulk writer explicitly supplies the TAHAWY amount.
- Writer insert: the fixed `REFERRAL_SETTLEMENT_BULK_COLUMNS.referral_tree_rewards` allowlist and `makeStatements` column list currently omit `amount_tahawy`.
- Writer readback: both the `treeRewards` SELECT and the exact expected-row key list omit `amount_tahawy`, so current exact readback validates only the minor-unit projection.
- Claim boundary: `recordMyTahawyAggregationChoice` rejects non-positive/non-canonical TAHAWY source amounts, so the default-zero writer row cannot pass the positive entitlement predicate.
- Planner-only tests do not cover persistence of beneficiary amounts, per-path allocations, fractional remainder, no-ancestry unearned amount, writer idempotency, or claimability after settlement.

### Required integration tests after contract freeze

1. One, two and multiple verified merchant paths: persisted path and beneficiary sums equal the immutable source pool exactly.
2. Uneven path count and per-path depth weights: deterministic largest-remainder allocation and stable results under shuffled source ordering.
3. Empty ancestry: full source amount is explicitly classified as unearned/held or surplus only according to the approved contract; no zero-value claim row.
4. Positive minor-unit entitlement with zero TAHAWY: fail closed without committing a misleading claimable reward.
5. Writer bulk insert includes the exact positive TAHAWY value; readback compares it as canonical decimal text, including values beyond 64-bit and JS safe-integer ranges.
6. Missing, duplicate, wrong-allocation, wrong-component, wrong-beneficiary and malformed TAHAWY destination rows fail closed.
7. Commit-then-throw retry and concurrent duplicate settlement preserve exactly one source-to-destination outcome.
8. Aggregation claim accepts only the persisted positive beneficiary amount from the same allocation/order/component and rejects default-zero, stale, cross-account or mismatched-source rows.

**Evidence boundary:** static source/test inspection only. Existing pure planner tests were not executed in this audit; no new tests or production code were changed.


### Claim-source fixture limitation

The focused `tests/tahawy-claim-source-context.integration.test.ts` fixture manually inserts referral rows with a positive `amount_tahawy` value (for example `'100000'`) into its synthetic source schema. It validates the claim/reversal guards against an already-populated source row; it does not create the row through `settleHeldReferralReserve`. Therefore, those claim-source tests do not detect the production writer's omitted `amount_tahawy` INSERT column or the resulting default-zero row. Add a cross-boundary test only after the writer integration contract is approved: run the real referral settlement writer, read back the exact amount, then submit the resulting source ID to the claim handler and verify it is accepted only when the full allocation/component equation passes.

- [ ] Freeze path-level TAHAWY evidence shape: the current pure planner computes per-path amounts internally but returns beneficiary aggregates only; the current persisted path-contribution ledger stores minor units only. After approval, test path-to-beneficiary and full-pool equality across multiple merchant paths sharing a beneficiary.


## 10. Transaction Referral TAHAWY is source-only in the inspected settlement path (2026-11-10)

The transaction-referral TAHAWY component is present in the immutable commission allocation and held component-accrual ledger, but the inspected settlement path does not produce beneficiary TAHAWY destinations:

- `transaction_referral_rewards` and route participant evidence persist `amount_minor`, not TAHAWY.
- The equal-split transaction referral helper is minor-unit only. The exact TAHAWY tree planner is not a transaction-referral allocator and must not be repurposed to imply a route-recipient policy.
- The referral settlement writer's exact readback and reserve equation cover the minor-unit referral pool only.
- The TAHAWY aggregation source enum and claim endpoint support Association and Referral Tree only; transaction-referral claims are not supported.
- The generic TAHAWY surplus table permits a transaction-referral component key, but permission in a schema CHECK is not evidence of an active writer or a disposition policy.

### Required tests after owner decision

1. Explicitly reject transaction-referral TAHAWY claim attempts while the source type is unsupported.
2. Once the eligible cohort and allocation rule are approved, test zero/one/multiple participants, excluded route roles, absent route, fractional remainder, and deterministic tie behavior.
3. Verify atomic persistence of beneficiary TAHAWY rows, route evidence, approved surplus and held residual.
4. Prove exact allocation-scoped equality, immutable identities, replay and commit-then-throw recovery.
5. Verify reversal compensation and claimability against the same allocation, beneficiary, currency precision release and rule version.

**Evidence boundary:** source/test inventory only; no tests executed and no implementation changed. Do not expand the claim enum or add a writer before the policy gate is resolved.


## 11. Owner Budget Surplus projection — aggregate precision and completeness (2026-11-10)

### Source facts

- `getOwnerBudgetSurplusLedger` returns the newest 500 `budget_surplus_entries` rows and separately queries grouped `SUM(amount_minor)` plus `COUNT(*)` by currency/bucket. The row sample is therefore not a complete ledger export; the grouped totals cover all rows represented by the query.
- Migration 0081 and the rebuilt trigger in 0121 constrain each new minor-unit entry to a positive SQLite integer no greater than `9007199254740991` (JavaScript `Number.MAX_SAFE_INTEGER`). This is an individual-row constraint, not a bound on the sum of many valid rows.
- The grouped query uses SQLite `SUM(amount_minor)` without an exact-decimal string representation, and the handler declares `amount_minor:number`. No aggregate safe-integer guard, overflow handling, or exact integer serialization is present in the inspected endpoint.
- TAHAWY rows are also limited to the newest 500. The endpoint deliberately returns their amounts as decimal strings and only grouped counts by currency/component; it does not return a complete TAHAWY amount total. This avoids an unsafe SQLite numeric cast but leaves the owner projection without an aggregate amount reconciliation.
- The endpoint reads the minor-unit entries, grouped totals, TAHAWY entries/counts, project-share policy and audit history as separate queries. The policy audit is capped at 20 rows. No explicit shared read snapshot or pagination cursor is exposed by this projection.

### Risk classification

This is a **read-model precision/completeness gap**, not evidence that persisted ledger rows are corrupted. Every individual minor-unit row may satisfy the safe-integer constraint while the sum of multiple valid rows exceeds JavaScript's exact integer range. SQLite's integer `SUM` can also fail on a signed 64-bit aggregate overflow. The current API contract does not explicitly represent either condition as a typed fail-closed result. For TAHAWY, exact per-row strings are preserved, but the endpoint supplies counts rather than exact component totals, so the visible projection cannot independently reconcile the full TAHAWY surplus amount.

### Required closure before treating the owner view as a financial reconciliation surface

1. Keep exact integer aggregation in a representation that cannot silently round: use a bounded/verified aggregation strategy or exact decimal-string arithmetic outside SQLite numeric coercion; fail closed on SQLite aggregate overflow.
2. Return explicit completeness metadata and stable cursor pagination for minor-unit and TAHAWY rows; do not label a 500-row sample as the full ledger.
3. Add exact TAHAWY totals by `(currency, component_key)` using decimal-string arithmetic, not `CAST(... AS INTEGER)` or SQLite `SUM` over decimal text.
4. Bind all component totals to immutable allocation IDs and source currency/precision provenance; do not merge unlike currency contexts.
5. If the endpoint is intended to be a reconciliation surface, read all projection components from a consistent database snapshot/session and include the source allocation totals plus held/unresolved classifications.
6. Add tests with multiple individually safe entries whose aggregate crosses `Number.MAX_SAFE_INTEGER`, SQLite signed-64-bit aggregate overflow, mixed currencies, more than 500 rows, more than 20 audit events, and TAHAWY values beyond 64-bit range. Assert exact totals, pagination completeness, and explicit fail-closed behavior.

**Evidence boundary:** static inspection of migrations 0063/0081/0104/0121, `getOwnerBudgetSurplusLedger`, and `tests/budget-surplus-ledger.test.ts`; no tests were run. No runtime code, schema, migration, ledger, or policy state changed.
