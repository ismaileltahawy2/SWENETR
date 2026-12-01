# Association TAHAWY Fulfillment Conservation Contract

Date: 2026-11-09
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`
Design status: proposal for source-bound fulfillment accounting; no production schema or writer authorization
Reviewed exact head before this document: `e0fa2b9d97f7f9957a3208d7e0d2a33ea2eabeb0`

## 1. Problem statement

The fulfillment writer creates positive `association_reward_tahawy` rows using a floor share derived from the in-memory eligible merchant cohort. Each INSERT re-checks eligibility in SQL. The fractional remainder is written to `budget_surplus_tahawy_entries` only if the persisted reward-row count equals the expected count.

A conditional INSERT can affect zero rows without aborting the D1 batch. If eligibility changes between cohort calculation and the guarded INSERT, one or more beneficiary rows can be omitted. The remainder INSERT then fails its row-count predicate. The omitted floor shares and the fractional remainder have no explicit persisted TAHAWY held-liability destination. If the floor share is zero, no beneficiary reward is inserted and the fractional-remainder path is skipped entirely.

The current fulfillment guard and acknowledgement-recovery readback reconcile the minor-unit Association pool and the four component-accrual snapshots. They do not reconcile the TAHAWY Association pool to beneficiary rewards plus TAHAWY surplus/held destinations, nor verify each conditional TAHAWY INSERT's affected-row count.

This is a confirmed static persistence-contract gap, not evidence of an observed production discrepancy.

## 2. Immutable source and arithmetic

For one commission allocation, define:

- `A`: the exact non-negative TAHAWY Association pool from the immutable allocation snapshot, represented as a canonical decimal integer string and parsed with BigInt in application code.
- `E`: the durable, immutable eligible-merchant cohort captured for this fulfillment attempt, including each merchant ID and its exact matched product ID / canonical product identity evidence.
- `n`: the number of members in `E`.
- When `n > 0`, `q = A / n` using integer floor division and `r = A % n`.
- When `n = 0`, no beneficiary share is computed; the entire positive pool remains held for explicit classification.

No SQLite INTEGER, REAL, CAST-to-number, JavaScript Number, or floating-point arithmetic may be used for TAHAWY pool sums or comparisons. Canonical decimal-string / BigInt semantics must be preserved.

The cohort must be frozen and replay-stable. A retry must not silently recalculate a different cohort from current membership/product state. Current eligibility may still be checked at write time as a safety guard, but a failed guard must produce an explicit held outcome for that frozen cohort member rather than silently deleting their expected share.

## 3. Required destination model

Every positive TAHAWY unit in `A` must be accounted for exactly once in one of these mutually exclusive destinations:

1. **Beneficiary reward** — one immutable `association_reward_tahawy` row for a frozen cohort member when `q > 0` and the write-time eligibility guard succeeds.
2. **Fractional remainder surplus** — `budget_surplus_tahawy_entries` with component `association`, only for the mathematically confirmed remainder `r` after every expected positive floor reward has been persisted.
3. **Held/review liability** — a dedicated positive, append-only, source-bound TAHAWY holding/exception projection for any amount not safely awarded or classified as surplus. This includes zero-floor pools, empty cohorts, and shares suppressed by a conditional eligibility race.

The held/review projection is a design requirement, not an existing table or approved production migration. Its ownership, release/reclassification permissions, read model, and exact schema must be reviewed before implementation. Do not substitute the minor-unit `commission_reserves` table: it stores integer minor units and is not a TAHAWY denomination ledger. Do not silently place unresolved race amounts in Budget Surplus; unresolved liability is not the same as a confirmed surplus entitlement.

## 4. Conservation postcondition

The same exact source-bound postcondition must be enforced by the normal fulfillment path, duplicate/replay path, and commit-then-lost-ack recovery readback:

`sum(beneficiary_reward_tahawy) + sum(association_fractional_surplus_tahawy) + sum(association_held_review_tahawy) = A`

All sums are exact arbitrary-precision decimal integers. The postcondition must additionally prove:

- Every beneficiary reward belongs to the same allocation/order/currency/rule version and a member of the frozen cohort with the exact matched product evidence.
- No beneficiary receives more than the frozen floor share `q`; no duplicate beneficiary destination exists for the same allocation.
- The surplus destination is exactly `r` only when every expected positive floor reward was persisted. If even one frozen-cohort reward is suppressed, do not emit the fractional-remainder surplus row: hold `r` together with each suppressed member's `q` share in the held/review projection. Successfully persisted beneficiary floor shares remain their own destinations. It must not be emitted for an empty cohort or zero-floor pool.
- Every frozen cohort member without a persisted reward has an explicit held amount of `q` when `q > 0`; a conditional eligibility failure must not make that amount disappear.
- For `q = 0`, the full positive `A` remains held/reviewed; no zero-value reward row is created.
- For `n = 0`, the full positive `A` remains held/reviewed pending an independently approved no-eligible-beneficiary classification.
- The sum of all destinations never exceeds `A`; no source amount can be represented in two destinations.
- The Association minor-unit projection remains separately conserved and paired by the same allocation/order/merchant identity where applicable. TAHAWY equality does not replace the migration 0039/0157 paired-control requirement.

## 5. Atomic execution and replay requirements

Before enabling a writer:

1. Persist the immutable cohort evidence and a stable fulfillment/allocation-scoped operation identity.
2. Prepare beneficiary, surplus, held-liability, audit, and fulfillment transition statements as one atomic primary D1 batch.
3. Check the affected-row result of every conditional beneficiary and destination insert. A zero-row result must either be represented by the matching held-liability row or abort the batch; it cannot be accepted as a complete distribution.
4. Add a final SQL guard/sentinel whose predicate evaluates the complete TAHAWY conservation equation and cohort outcome matrix, not merely the component accrual snapshot.
5. Make exact same-key/same-payload replay return the original persisted result. Same-key/different-payload must conflict. The replay result must run the same complete readback predicate.
6. On ambiguous acknowledgement, read back all source, beneficiary, surplus, held, audit, and paired minor-unit rows from the primary session. Accept success only when the exact postcondition holds; otherwise fail closed.
7. Preserve append-only source facts and historical terminal rows. No direct status reversal or generic partial-reversal writer may bypass migrations 0079, 0156, or 0157.

## 6. Required regression matrix

Use exact decimal strings and cover at least:

- Empty eligible cohort with positive `A`.
- One eligible merchant; exact full award.
- Multiple eligible merchants where `A` divides evenly.
- Multiple eligible merchants with a positive fractional remainder.
- Positive pool smaller than cohort size (`q = 0`).
- A conditional eligibility INSERT suppressed for one frozen cohort member.
- Multiple conditional INSERTs suppressed in one batch.
- Missing fractional-remainder destination.
- Missing held destination for a suppressed share.
- Duplicate reward / duplicate held / duplicate surplus attempts.
- Same-key exact replay and same-key changed-payload conflict.
- Commit succeeds but acknowledgement is lost; recovery readback proves every destination.
- Deliberately corrupted or incomplete destination rows cause the fulfillment guard to reject success.
- Very large TAHAWY values beyond SQLite signed 64-bit range.
- Paired minor-unit Association projection mismatch remains fail-closed.

Run these against the migration-backed local D1/Worker harness first. Hosted Cloudflare D1 concurrency and exact-head CI remain separate evidence gates.

## 7. Explicit non-actions and release gates

This contract does not authorize or implement a production table, migration, Worker writer, payout, entitlement release, surplus transfer, historical backfill, currency registry activation, merge, or deployment.

Before implementation, review and approve the held-liability destination semantics and source-owner authorization; complete source-time currency-definition provenance; preserve the paired Association projection controls; then implement and test the coordinated writer/readback. Keep Association TAHAWY held and payout-disabled until all gates pass.


## 8. Race outcome arithmetic and migration 0159 regression gap

The destination rule is deliberately all-or-held for the fractional remainder:

- If every frozen cohort member receives its expected positive floor reward, record the exact remainder `r` as Association TAHAWY Budget Surplus.
- If any positive floor reward is suppressed, keep every successfully inserted reward as-is, create held/review liabilities for each suppressed member's exact `q`, and hold the entire `r` as well. Do not emit a fractional-surplus row for that attempt.
- If `q = 0`, hold the entire positive `A`; if `n = 0`, hold the entire positive `A`.
- If `A = 0`, there is no positive monetary destination to create; the source snapshot and audit outcome still need a deterministic zero-pool completion state.

Example: `A=1000`, `n=3`, so `q=333`, `r=1`. If all three beneficiary writes succeed, destinations are rewards 333+333+333 and surplus 1. If one beneficiary write is suppressed, destinations are rewards 333+333 and held liabilities 333+1; surplus is absent. Both outcomes conserve exactly 1000.

### Exact decimal trigger test coverage

Migration `0159_exact_association_tahawy_decimal_pool_sum.sql` corrects digit lookup when adding operands of different lengths, avoiding SQLite negative-`substr` indexing from counting a shorter operand's trailing digits again during carry propagation. The current `tests/association-tahawy-pool-guard.test.ts` cases inspected at this head exercise equal-length three-digit floor shares and large same-length 19-digit values, but do not visibly exercise a mixed-length sum where carry propagates across the shorter operand boundary.

This is a test-coverage gap only; it is not evidence that migration 0159 is incorrect. Before modifying the trigger or adding production logic, add isolated migration-backed regression cases for:
- mixed-length operands without carry;
- mixed-length operands with carry crossing the shorter operand's most significant digit;
- exact equality with the pool and one-unit overage for mixed-length operands;
- mixed-length beneficiary rewards plus a mixed-length TAHAWY surplus row;
- a very large operand plus a one-digit amount.

Use the actual migrations in lexical order and assert both the accepted exact-total case and rejected over-cap case. Keep the test-only fixture isolated; no payout or release path is implied.


## 8. Exact implementation trace confirmed — 2026-11-09

A second static trace of `updateOrderStatus` confirms the following implementation details:

- The source amount `A` is stored on `commission_allocations.association_share_tahawy`; a matching `commission_component_accruals` row is also inserted with the full component amount and `status='held'`.
- The component-accrual row is a source/component snapshot, not a residual destination. It must not be added to beneficiary rewards and surplus as though it were the remaining held amount: doing so would count the same source pool twice.
- The eligible candidate cohort is queried from current membership/product state before the batch. Each beneficiary TAHAWY INSERT independently re-checks that state at write time. A failed conditional INSERT can therefore affect zero rows without creating a per-member held destination.
- The fractional-remainder INSERT is conditional on the persisted reward-row count matching the expected count. When a reward is suppressed, that remainder row is not inserted; no explicit TAHAWY held-liability row is currently written for the suppressed floor share or remainder.
- Both the fulfillment sentinel and the fulfilled-order replay readback validate the four component-accrual snapshots and the Association **minor-unit** pool. Neither performs the required exact-decimal equality over TAHAWY beneficiary rewards, TAHAWY surplus, and a held/review destination.

This trace narrows the unresolved requirement; it does not establish an observed loss or authorize a production writer/schema change. The successful migration-backed CI tests validate the decimal pool-cap triggers under the tested permutations, not this separate fulfillment-destination contract.


## 9. Exact-head reconciliation — mixed-length arithmetic coverage and live fulfillment gap

### 9.1 Migration 0159 test-coverage status

The previously stated mixed-length arithmetic test gap is closed in the current branch test source `tests/association-tahawy-pool-guard.test.ts`. The migration-backed suite includes:
- `999 + 1` with carry crossing the shorter operand boundary;
- `1 + 999` where the accumulated sum is the shorter operand;
- mixed-length addition without carry and an exact pool total;
- a one-unit over-cap rejection;
- a mixed-length reward plus exact Association TAHAWY surplus;
- a mixed-length reward plus one-unit-over-cap surplus; and
- a 19-digit reward plus a one-digit amount.

CircleCI `ci/circleci: verify` reports success for exact branch head `a8361a5f7389d4b52d6a9ada33dcf5d9ebbd8a06`. Therefore the earlier subsection titled “Exact decimal trigger test coverage” is historical and must not be treated as an outstanding test task. This verifies the configured branch CI suite, not hosted production D1 behavior.

### 9.2 Current fulfillment writer and guard boundary

Direct source trace of `src/lib/api/commerce.functions.ts` confirms:
- Candidate merchants are queried before the D1 batch and their IDs/products are held in an in-memory distribution/map; no immutable allocation-scoped cohort is persisted.
- Each positive TAHAWY beneficiary insert is a conditional `INSERT ... SELECT`. A changed membership/product/identity condition can suppress an individual insert without raising a SQL error.
- The floor remainder is inserted only when the persisted `association_reward_tahawy` row count equals the expected count. This prevents an unearned remainder from being placed in Budget Surplus, but does not create a held-liability destination for suppressed floor shares or the remainder.
- `commission_component_accruals` stores the full Association component snapshot in `held`; it is not a residual-liability destination and must not be added to reward/surplus totals as another destination.
- The fulfillment sentinel and commit-then-lost-ack readback reconcile the Association minor-unit projection (`association_pool_rewards + commission_reserves + budget_surplus_entries`) and verify the four component-accrual snapshots. They do not reconcile the TAHAWY Association source pool against TAHAWY beneficiary rewards plus TAHAWY surplus plus a held/review destination.
- The current tests in `tests/order-fulfillment-idempotency.test.ts` do not include `association_reward_tahawy`, `budget_surplus_tahawy_entries`, or `association_share_tahawy` in their fulfillment guard fixtures/assertions. Existing `association-tahawy-pool-guard.test.ts` validates pool-cap triggers, not the complete fulfillment transaction/readback equation.

### 9.3 Classification and next implementation gate

This is a confirmed source-level conservation/readback gap, not evidence of an observed lost balance. The parent component-accrual snapshot is source evidence only. Do not label a suppressed amount as Budget Surplus or as a beneficiary entitlement. Before any writer change, the design must persist a frozen eligible cohort and a positive append-only TAHAWY held/review destination; define actor/owner authorization and release/reclassification rules; and make the primary batch, replay path, and lost-ack readback prove the exact BigInt equation over mutually exclusive destinations. Keep all Association TAHAWY rewards held and payout-disabled until those gates are implemented and verified.

Evidence boundary: static source and test inventory only in this reconciliation. No production writer, migration, schema, payout state, reserve, entitlement, hosted D1, deployment, merge, or money movement changed.

## 9. Exact writer branch trace and deterministic uncovered outcomes — 2026-11-10

The current src/lib/api/commerce.functions.ts writer was re-read against the destination equation above. The trace narrows the defect to two deterministic cases:

1. **Zero floor share (q = 0)**: the writer skips every association_reward_tahawy insert when associationBaseTahawy <= 0n. It also sets expectedTahawyRewardCount to zero and does not insert the fractional remainder because the remainder insert is gated by expectedTahawyRewardCount > 0. Example: A=2, n=3, q=0, r=2. The Association component accrual snapshot records 2, but there is no beneficiary reward, TAHAWY surplus, or Association held/review liability row representing those two units.
2. **Suppressed positive floor insert**: example A=10, n=3, q=3, r=1. If one of the three conditional beneficiary inserts is suppressed at its write-time eligibility predicate, only two 3 rewards persist. The fractional remainder insert requires the actual reward count to equal three, so it is suppressed too. No held row is written for the suppressed 3 or the 1 remainder. The component accrual snapshot remains 10, but it is not a destination liability.

The primary fulfillment sentinel and fulfilled-order replay readback currently reconcile the Association minor-unit projection and the four component-accrual snapshots. They do not test SUM(association_reward_tahawy) + SUM(association Budget Surplus TAHAWY) + SUM(Association held/review TAHAWY) against commission_allocations.association_share_tahawy, nor do they persist/read back a frozen eligible cohort. The existing Association pool guard test validates per-reward and aggregate upper bounds, not the fulfillment writer outcome matrix.

This confirms a source-level incomplete TAHAWY destination path, not evidence that production balances have already been lost or paid. It is not safe to patch with a generic reserve or by counting the component accrual as a destination. The repair remains gated on: (a) immutable source-time currency precision/release provenance through order and allocation; (b) reviewed immutable cohort/member evidence; (c) a dedicated positive append-only Association held/review liability and disposition evidence; and (d) one coordinated atomic writer, replay, and lost-ack readback equation. Until then, do not enable Association TAHAWY aggregation claims, payout, or reclassification for affected outcomes. No runtime code or schema changed in this trace.

## 9. Exact-head writer/readback cross-check — 2026-11-10

A fresh read of the fulfillment writer in `src/lib/api/commerce.functions.ts` confirms the previously described destination gap at the actual SQL boundary:

- The writer persists the four `commission_component_accruals` snapshots, including the Association TAHAWY amount, before preparing Association reward destinations. These rows preserve component source amounts; their `held` status is not a separate destination liability.
- The Association TAHAWY beneficiary INSERT is conditional on the allocation and a repeated live eligibility predicate. Its individual affected-row result is not captured or checked by the application.
- The floor/remainder calculation uses the in-memory `distribution.eligibleMerchantIds` count and matched-product map. The expected reward count is derived from that same pre-batch cohort, not from an immutable allocation-scoped cohort record.
- The fractional TAHAWY remainder INSERT is conditional on the persisted reward count matching that expected count. A suppressed beneficiary INSERT therefore also suppresses the remainder write, without creating a dedicated TAHAWY held-liability destination.
- The final fulfillment sentinel and its ambiguous-acknowledgement readback explicitly reconcile the Association **minor-unit** projection (`association_pool_rewards` + minor-unit `commission_reserves` + `budget_surplus_entries`) to `association_pool_minor`. They check the four component accrual snapshots, but do not evaluate the Association TAHAWY destination equation against `association_share_tahawy`.
- Consequently, a successful fulfillment guard can prove the TAHAWY component snapshot exists while not proving that the corresponding TAHAWY units have been awarded, classified as earned fractional surplus, or represented by a dedicated held liability.

This is a source-level contract gap confirmed by the inspected SQL predicates. It is not evidence that a particular production allocation is currently short or that funds were moved. The existing readback must not be described as Association TAHAWY conservation proof.

**Implementation boundary:** do not patch only the final sentinel or simply compare reward count with the current in-memory cohort. The required fix remains coordinated: immutable allocation-scoped cohort/member evidence; source-time currency-definition provenance; dedicated positive held-liability evidence; paired projection evidence; atomic conditional-write outcomes; and the same arbitrary-precision conservation verifier on normal success, exact replay, and commit-then-lost-ack recovery. No runtime, schema, test, or financial behavior changed in this audit.


## 10. Database guard and regression coverage cross-check — 2026-11-10

The current migration/test boundary was inspected independently from the fulfillment handler:

- `migrations/0158_association_seller_exclusion_guards.sql` checks each inserted projection against a fulfilled order, allocation/order/currency identity, active membership, beneficiary-owned active product, verified canonical identity, seller exclusion, and (for the TAHAWY projection) allocation rule version. The predicate is evaluated against current rows at INSERT time; it does not persist or prove an allocation-scoped frozen cohort.
- `migrations/0159_exact_association_tahawy_decimal_pool_sum.sql` uses decimal-string arithmetic to reject a cumulative sum of beneficiary TAHAWY rewards plus Association TAHAWY surplus that **exceeds** the immutable allocation pool. It is an upper-bound guard, not a destination-equality/conservation guard. It has no held-liability term because no Association TAHAWY held-liability table exists.
- The pool guard regression test covers exact cap, over-cap, duplicate beneficiary allocation, zero-value reward rejection, canonical amount syntax, immutability, and values beyond JavaScript safe integers. It does not exercise the production fulfillment writer, a q=0 pool distribution, a conditionally suppressed INSERT inside the D1 batch, missing remainder after suppression, or the final fulfillment/readback conservation equation.
- The context guard and three-sale eligibility trigger therefore protect the validity of a row that is inserted; they do not guarantee that every frozen expected beneficiary receives a row or that the missing amount is persisted elsewhere.
- Migration 0157 is a reversal transition guard. It prevents unpaired Association TAHAWY reversal; it does not repair the forward fulfillment destination gap.

This distinction is important: the current DB controls prevent invalid context and over-allocation, but they do not prove complete allocation-to-destination conservation. The existing pool-cap test suite must be retained; new tests belong with a future coordinated schema/writer design and should be distinct from these guard tests.

No runtime, schema, migration, test, or financial behavior changed in this cross-check.


## 11. Aggregation claim API replay-path audit — 2026-11-10

The active `recordMyTahawyAggregationChoice` handler was inspected together with migrations 0072, 0116, 0117, 0119, and 0152 and the two aggregation-book test suites.

### Controls confirmed

- The API derives beneficiary, TAHAWY amount, source minor amount, currency, and order status from persisted source rows; the client cannot submit those financial values.
- New claims require the authenticated beneficiary, positive canonical TAHAWY integer text, canonical non-negative source minor amount, uppercase currency, fulfilled order, and source status exactly `held`.
- The Association source query joins the TAHAWY reward to the minor-unit reward on allocation, order, merchant, and currency. Migration 0119 independently requires the source minor amount/currency to match that exact minor reward; migration 0152 independently requires the exact beneficiary and held TAHAWY source.
- Migration 0072 enforces one claim per source entitlement across route choices, unique idempotency keys, immutable append-only entries, and exact compensating reversal identity. Migration 0116 prevents a claimed source from later being released through the legacy eligible/payable/paid path.
- `direct_live_currency` is explicitly rejected by the handler. Aggregation records do not issue SWENETR or settle live currency.

### Newly identified API replay ambiguity

Both the handler's initial idempotency lookup and its post-insert-failure readback query `tahawy_aggregation_book_entries` by `idempotency_key` but do not constrain `entry_kind='claim'`. The replay comparison checks account, route, source family, and source ID, but not the entry kind.

Because the same append-only table stores both `claim` and `reversal` rows and the idempotency key is unique across the table, a caller who supplies an existing reversal row's key with matching account/route/source identity can receive a `repeated: true` claim-shaped response for that reversal row. This does not move money or issue units, but it misstates the recorded event and weakens API replay semantics. The post-failure recovery lookup has the same ambiguity.

**Narrow remediation applied:** commit `8dddcbd6f27b88d4c3c5c787a2b4db0f1ba80e6e` constrains both idempotency lookups (initial lookup and post-insert-failure readback) to `entry_kind='claim'`. Commit `c566253e97aaee1ba9959861120b06429c734e3f` adds a source-level regression assertion that both lookups are claim-scoped and that an unfiltered lookup is absent. A reversal-key collision therefore cannot be returned as claim replay success; it falls through to the insert conflict path and fails closed. The added assertion is static source coverage, not a server-handler integration test. Claim replay, reversal-key collision, conflicting key, and commit-then-lost-ack still require executable handler-level tests. Preserve the unique key and append-only ledger constraints.

### Verification boundary

`tests/tahawy-aggregation-book.test.ts` exercises real migration guards in Bun SQLite. `tests/tahawy-claim-source-context.integration.test.ts` applies a focused set of real claim/reversal migrations against a deliberately minimal fixture schema. Neither invokes the production server-function handler; therefore neither proves the API's idempotency readback behavior or Cloudflare D1 concurrency semantics.

A separate known provenance gap remains: the handler obtains `source_minor_digits` through current runtime currency metadata at claim time. This is not proof of source-time currency-definition release/digits; do not treat this audit as closing the previously documented currency-precision snapshot gap.

No runtime code, test, schema, migration, claim, payout, settlement, or financial state changed in this audit.


## 12. Cross-projection claim reservation gap — 2026-11-10

A separate review of the Association minor-unit and TAHAWY status controls found an unclosed cross-projection reservation path:

- Migration 0031 makes Association minor-unit financial facts immutable but explicitly leaves status transitions available to the controlled payout workflow.
- Migration 0039 blocks only `cancelled` and `reversed` status transitions/inserts for `association_pool_rewards`. It does not block `eligible`, `payable`, or `paid`.
- Migration 0116 reserves a claimed source against later release only on `association_reward_tahawy`. Its paired minor-unit table, `association_pool_rewards`, has no equivalent claim-reservation trigger.
- Migration 0093 disables payout transitions for the TAHAWY Association row, but does not disable or reserve the minor-unit projection.
- The `recordMyTahawyAggregationChoice` Association source query joins the matching minor-unit row by allocation/order/merchant/currency and reads its amount, but does not require `p.status='held'`. Migration 0119 checks the paired minor amount/currency but also does not require the minor row to remain held.

Therefore, the current database can accept a TAHAWY claim while its matching minor-unit Association reward is already in a non-held status; and after a claim is recorded, the current minor-unit status guards do not themselves prevent a transition to eligible/payable/paid. This is a control gap in the paired source reservation contract, not evidence that any production reward has actually been paid or that a payout endpoint currently exists. Importantly, the broader payout state remains fail-closed today: migrations 0051, 0053, and 0058 block Association minor-unit `released`, `payable`, and `paid` transitions; migration 0093 blocks TAHAWY Association `eligible`, `payable`, and `paid` states. Therefore this audit does **not** establish a currently executable duplicate-payout path. The paired reservation defect becomes operationally relevant if/when payout gates are deliberately redesigned or enabled, and should be closed before that authorization.

### Required coordinated remediation (design proposal only)

1. Require the exact paired minor-unit Association reward to be `held` when a new TAHAWY claim is inserted, in both the server source read and a database trigger. Keep the existing allocation/order/merchant/currency identity match.
2. Add a database transition guard on `association_pool_rewards` that blocks `eligible`, `payable`, or `paid` while a matching TAHAWY source has an aggregation claim. Do not infer that a reversal row alone releases the minor projection; paired reversal remains blocked pending reviewed reconciliation.
3. Add migration-backed tests for: non-held minor row claim rejection; claim followed by attempted minor-unit release rejection; unrelated allocation/beneficiary not blocked; and exact source identity mismatch rejection.
4. Keep all money movement and payout disabled. Any future release after a claim reversal must be a separately reviewed paired reconciliation workflow.

This requires a new forward-only migration and coordinated writer/test changes. It is not implemented or authorized by this audit. Do not alter historical status rows, auto-reclassify rewards, create compensating rows, or activate payout.
