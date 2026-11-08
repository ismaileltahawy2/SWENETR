# TAHAWY partial-reversal decimal guard feasibility

Date: 2026-11-05  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Status: feasibility finding only; no reversal persistence or activation

## New evidence

Migration `0078_association_tahawy_aggregate_pool_cap.sql` already implements database-side exact decimal-string addition for `association_reward_tahawy.amount_tahawy`. It uses a recursive SQLite CTE that adds one decimal digit at a time, carries between positions, and compares canonical decimal strings by length and lexicographic order. It does not use SQLite INTEGER/REAL aggregation for the arbitrary-precision amount.

The existing `tests/association-tahawy-pool-guard.test.ts` executes the real migration set in `bun:sqlite` and verifies:
- aggregate exactly equal to the allocation cap is accepted;
- one-unit-over is rejected;
- a very large TAHAWY aggregate beyond JavaScript's safe-integer range is compared exactly;
- immutable reward facts cannot be updated or deleted;
- held-only payout restrictions remain enforced.

This is executable evidence that SQLite in this repository can enforce a bounded arbitrary-precision decimal-string aggregate for a specific source family. It corrects the earlier broad conclusion that no exact database-side decimal addition pattern exists.

## What this does and does not solve

It provides a proven implementation pattern for a future source-scoped TAHAWY partial-reversal cap:
1. Resolve the exact source entitlement through a mandatory FK.
2. Read the authoritative original TAHAWY amount and allowed source status from that row.
3. Build the recursive decimal-string sum over prior reversal rows for that one source, plus the candidate row.
4. Reject the insert if the exact cumulative amount exceeds the source amount.
5. Enforce source-scoped idempotency and immutable reversal facts in the same schema.
6. Compare copied provenance fields to the exact source row in a database trigger.

The current migration is an allocation-pool guard, not a reversal guard. Its SQL must be adapted and independently tested with a per-source FK and cumulative cap; it must not be copied verbatim and described as already protecting reversals.

The pattern does not close the other independent blockers:
- `association_reward_tahawy` and other source families still lack the complete immutable currency-definition release provenance required by the reversal design.
- TAHAWY aggregation migration `0072` intentionally permits only one legacy full reversal per claim. Migration `0079` uses that legacy full-reversal evidence to guard source terminal-state changes. A new partial-reversal table will not satisfy that existing guard.
- A separate, versioned bridge is still required before any set of partial compensation facts can authorize a terminal-state change. It must prove exact cumulative equality with the claim and prevent mixed use of legacy full reversal and partial reversals.
- The current Association TAHAWY source status/payout restrictions remain unchanged. No partial-reversal source writer exists.

## Required prototype tests before any production migration

Use disposable SQLite test schema only; do not add production tables in this phase.

| Case | Expected result |
|---|---|
| Single partial reversal below source amount | Accept |
| Multiple partial rows sum exactly to source amount | Accept evidence; source state remains unchanged |
| Candidate exceeds remaining amount by one TAHAWY unit | Reject |
| Prior rows already exceed source amount | Reject new insert |
| Canonical integer with leading zero, sign, decimal point, or non-digit | Reject |
| Same source, same idempotency key, identical payload | Exact replay only; no second row |
| Same source/key with different amount or provenance | Conflict |
| Distinct keys whose concurrent sum exceeds source amount | At most one commit; aggregate cap rejects the other |
| Direct SQL insert bypassing application writer | Same FK, provenance, status, format, and cumulative-cap guards apply |
| UPDATE or DELETE reversal row | Reject |
| Failure after insert but before audit/readback boundary | Transaction rollback; no orphaned reversal |
| Existing legacy full reversal plus attempted partial row | Reject |
| Partial rows plus attempted legacy full reversal | Reject |
| Partial cumulative amount below original followed by terminal-state attempt | Reject |
| Partial cumulative amount exactly equals original | Still reject until the separately versioned bridge is implemented and approved |

Concurrency must be exercised through the Worker/D1-compatible batch path and direct SQL attempts, not inferred from sequential `bun:sqlite` tests alone. Test same-key replay, conflicting replay, distinct-key race, rollback, and exact primary readback.

## Decision

The arbitrary-precision TAHAWY database-arithmetic blocker is **partially resolved at the feasibility level** by an existing, tested SQL pattern. It is not resolved for partial reversals until a per-source prototype passes the matrix above. Precision-release provenance and the legacy terminal-state bridge remain independent blockers.

No application code, production migration, source row, reversal row, claim status, payout, reserve release, or money movement was changed. No tests were run in this documentation checkpoint.

## Additional cross-check — Association TAHAWY and surplus

Migration `0118_association_tahawy_floor_remainder_surplus.sql` extends the same recursive decimal-string pattern to sum both `association_reward_tahawy` and `budget_surplus_tahawy_entries` against the Association allocation pool. The existing Association pool test verifies that exact floor shares plus the one-unit remainder are accepted and a further unit is rejected. This confirms the project already uses the same arbitrary-precision technique across two destination tables in one shared pool.

This still is not a per-source reversal cap: a reversal prototype must sum only rows whose FK identifies the same source entitlement, and must not include or reverse Budget Surplus as a beneficiary reward. The Association surplus aggregate is evidence of reusable arithmetic, not permission to merge the two ledger families.


## Isolated SQLite prototype artifact added

An isolated, in-memory-only Bun SQLite test prototype was added at `tests/partial-ledger-reversal-sqlite-prototype.test.ts`. It creates disposable source and reversal tables (not production schema) and adapts the existing recursive decimal-string aggregate pattern to one `source_id` at a time. The prototype includes database triggers for source FK/context/status matching, canonical positive TAHAWY integer strings, cumulative source cap, same-key changed-payload conflict, and immutable reversal rows.

The authored test cases cover: a partial row below source value; multiple rows summing exactly to source value while source status remains unchanged; one-unit overrun rejection; arithmetic beyond JavaScript safe integer range; malformed values; currency/precision/definition-version mismatch; unknown or terminal source; same-key identical replay; same-key changed payload; direct SQL over-cap rejection; and UPDATE/DELETE rejection.

**Execution status:** the test file was not run directly in the interactive environment. However, exact PR #72 head `af972c6086653528f5c2c079b98fd827e00b0d51` reports CircleCI `ci/circleci: verify = success`, and the checked-in workflow includes the full `bun run test` suite; the prototype test is therefore covered by a passing exact-head CI run. This verifies only the isolated prototype tests. It does not prove concurrent D1/Worker transactions, production schema compatibility, immutable production source provenance, or a production writer/readback/audit boundary. No production migration or ledger table was added.


## Follow-up prototype coverage — rollback and legacy isolation

The isolated test schema was extended with additional cases:
- source-scoped cap isolation: reversals against one source do not consume another source's amount;
- transaction rollback after a reversal insert when a simulated later audit/readback step throws;
- legacy terminal-state compatibility model: even when partial rows sum exactly to the source amount, they do not satisfy the legacy full-compensation guard;
- legacy full compensation remains a separate path in the prototype and is not mixed with partial rows.

The legacy test is an explicitly minimal model of the contract in migrations `0072` and `0079`; it is **not** an integration test executing those production migrations against the new partial-reversal table. It proves the intended separation in the disposable prototype only. Production bridge design remains blocked pending a separately versioned, reviewed migration.

The updated test file was not run directly in the interactive environment, but is covered by the successful exact-head full Bun CI run recorded above. No concurrency guarantee is claimed: SQLite single-connection prototype tests cannot establish D1/Worker race behavior.


## Source provenance immutability refinement

The disposable source table now rejects updates to its original TAHAWY amount, currency, minor-digit precision, and currency-definition version while leaving source status transitions available to the separate terminal-state guard. The large-number test now seeds the large source amount before inserting any reversal instead of mutating source financial facts. This is still a prototype-only constraint; it does not add or retrofit production source-table triggers.


The disposable source schema also now enforces canonical positive integer source amounts, uppercase three-letter currency codes, a bounded minor-digit value, and a non-empty trimmed currency-definition version at source creation. This prevents malformed source values from invalidating the decimal-string length/lexical comparison assumptions in the prototype.


## 2026-11-06 — exact-head CI status correction

The isolated SQLite prototype test file is included in the repository's full Bun test suite. CircleCI `ci/circleci: verify` reports success for exact PR #72 head `af972c6086653528f5c2c079b98fd827e00b0d51`; the configured workflow includes `bun run test`. The prototype tests are therefore CI-verified on that SHA, although no direct local Bun execution is claimed. This does not change their scope: the schema is synthetic, not a production migration, and it does not prove production Worker/D1 concurrency, production writer idempotency/readback, or source terminal-transition atomicity.


## 2026-11-08 — source-scoped idempotency provenance cases

Extended the isolated prototype with two explicit database-level cases:
- Reusing one source/idempotency key with a changed currency, minor-digit precision, or currency-definition version is rejected as a payload conflict; the original fact remains the only row for that key.
- The same textual idempotency key may be used independently for a different source entitlement, confirming that uniqueness is source-scoped rather than global.

The test-only change is commit `dfa79a3eaea6d02c67c23d65ced0c2b06344f20f`; exact-head CircleCI `ci/circleci: verify` reports success. This remains synthetic SQLite prototype coverage, not production persistence, Worker/D1 concurrency, or a production writer contract. No production schema, source state, payout, reserve release, deployment, or merge changed.


## 2026-11-08 — idempotency-key input bounds

The disposable reversal table now rejects idempotency keys that are empty, contain surrounding spaces, or exceed 200 characters. A focused test checks all three invalid inputs and confirms that none inserts a row. This is a prototype input-integrity constraint only; it does not establish the production API's key format, retention policy, or storage contract. Test commit `d4fd8743295c663a20f3f7729f7a55b77987d037` reports exact-head CircleCI `ci/circleci: verify = success`.


The same-key identical-replay case was tightened to retry with a *different reversal row ID*. The assertion now proves that the `(source_id, idempotency_key)` uniqueness constraint—not merely the primary-key constraint—suppresses the duplicate while preserving the original row. Exact-head CircleCI reports success for test commit `5a3294851f810e03f7e3d0f7298b3f048269c376`. This verifies uniqueness behavior in the synthetic SQLite table only; it does not establish that a future production API returns the original result payload.


The prototype key constraint was aligned more closely with the repository's existing TAHAWY idempotency hygiene: it rejects ASCII-whitespace-only keys (space, tab, LF, VT, FF, CR), not just empty strings, and rejects leading/trailing ASCII whitespace. Tests now use actual tab and newline characters. Existing migrations 0092/0094 establish the whitespace-only rejection precedent for TAHAWY ledgers; the prototype's stricter no-padding rule and 200-character ceiling remain test-fixture choices, not an approved production key contract. Exact-head CI is pending for test commit `80574d56217300714580b1f387c4d7076b5daf1b`.


## 2026-11-08 — idempotent replay at a fully consumed source cap

A boundary review found that the prototype's cumulative-cap trigger could count an identical replay as a second candidate before the composite unique constraint ignored it. That made a legitimate retry fail after prior reversal rows had already consumed the full source amount. The cap guard now skips cap re-addition whenever the same source/key already exists; the separate idempotency trigger still rejects a changed payload, while an identical `INSERT OR IGNORE` replay is left to the unique constraint. Two regressions cover both outcomes at a fully consumed source cap: exact replay remains one row, and changed currency returns an idempotency payload conflict rather than a misleading cap error.

Test commit `24b75a5d57cfd162777744c3317f457c55fc84dc` reports exact-head CircleCI `ci/circleci: verify = success`. This is synthetic SQLite behavior only. Repository review also confirms `src/lib/commerce/partial-ledger-reversal.ts` is a pure BigInt validation helper: its own module contract explicitly excludes persistence, authorization, and settlement. It is not a production writer. No production migration, ledger, source status, payout, reserve release, deployment, or merge changed.


## 2026-11-08 — replay remains valid after terminal source transition

A second idempotency boundary was added to the prototype. Once a full-source reversal fact exists and the source is moved to its terminal `reversed` state by the prototype's separate transition model, an identical retry with the same source/key is still treated as a no-op. A changed-payload retry with that key still raises the idempotency conflict, while a new key cannot append against the terminal source. The source-context trigger therefore permits an existing source/key to reach the immutable idempotency/unique-key checks, without opening new-key writes against a terminal source. Exact-head CircleCI passed on test commit `db7b7100684aa80333e9833d0421ec35546e813d`.

This is a prototype replay contract only. It does not authorize or implement production terminal transitions; migrations 0079, 0156, and 0157 remain unchanged, and the production bridge/writer remains absent.


## 2026-11-08 — legacy full/partial evidence mutual exclusion

The isolated SQLite prototype now rejects both directions of mixed evidence for the same source:
- inserting a partial reversal when a legacy full-reversal fact already exists for one of that source's claims;
- inserting legacy full-reversal evidence after any partial reversal exists for that source.

Two direct-SQL trigger regressions assert that each rejected insert leaves the opposite evidence table unchanged. This closes a missing case in the prototype test matrix; it does not change the production migrations or make the prototype's simplified legacy model equivalent to migrations 0072/0079. Production still requires a versioned, reviewed bridge and source-family-specific atomic writer. Test commit: `c11cd4112a2c9130b227460a90f543aef9e7428f`. Exact-head CI status was not yet available when this note was written.


## 2026-11-08 — REPLACE cannot rewrite append-only partial evidence

A SQLite-specific integrity edge was added to the prototype: `INSERT OR REPLACE` can delete a conflicting row as part of conflict resolution, so ordinary UPDATE/DELETE rejection alone is not a complete append-only test. The prototype now enables `PRAGMA recursive_triggers = ON` and verifies that a same-source/same-key replacement using a different row ID is rejected by the immutable-delete trigger, leaving the original row and amount intact.

This is synthetic SQLite trigger coverage only. Production D1 schema must independently prove its supported conflict semantics and must not rely on this prototype pragma as a substitute for D1/Worker integration tests. No production schema, writer, or financial state changed. Test commit: `c3d3154f51bf8101fba4902cadb2f368e4a858ea`; exact-head CI pending.


## 2026-11-08 — D1 REPLACE collisions by key and row identity

The disposable D1/SQLite integration fixture now rejects both replacement routes independently: a conflicting `(claim_id, idempotency_key)` with a new row ID, and a conflicting primary row ID with a different idempotency key. Each case reads the claim rows back and asserts that the original winner's ID, amount, and key remain intact. Test commit `46a7b6c672491367470de44e9dc96d41dbf205b8`; exact-head CI pending. This is test-fixture evidence only and does not add a production no-replace trigger or writer.

## Release gates still open

The partial-reversal work is not production-ready. The following evidence is still required before any production schema/writer implementation or source-state transition:

1. A production source-family contract mapping actual source rows, currency-definition provenance, actor/ownership authorization, and paired ledger projections.
2. A versioned migration/bridge reviewed against migrations 0039, 0072, 0079, 0086, 0143, 0156, and 0157, preserving all existing terminal and legacy guards.
3. A source-scoped Worker writer using one atomic D1 batch and first-primary authoritative reads; exact same-key replay must return the persisted original result, changed payload must conflict, and distinct keys must remain under the cumulative source cap.
4. Fault injection after commit but before acknowledgement, followed by primary-session readback that proves either the complete commit or a safe retry; audit/readback failure must roll back the complete batch.
5. A hosted Cloudflare D1/Worker concurrency run or an explicitly documented platform-supported equivalent. Local Wrangler/SQLite process races are not hosted-D1 proof.
6. Exact-head CI success and independent review of the resulting production migration/writer diff.

No hosted Cloudflare credentials or deployment authorization are available in this workflow. Therefore gates 3–5 cannot honestly be marked complete by extending the synthetic fixture, and no production implementation, migration, payout, reserve release, source status change, deployment, or merge is authorized by these prototype commits.
