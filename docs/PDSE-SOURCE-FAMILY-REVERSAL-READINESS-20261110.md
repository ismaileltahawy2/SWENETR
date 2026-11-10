# PDSE Source-Family Reversal Readiness Matrix — 2026-11-10

## Scope and evidence boundary

This is a static cross-document and source-contract audit of PR #72's inspected financial branch, feat/partial-reversal-on-referral-settlement-stack-20261104. It compares the partial-reversal validator, disposable SQLite prototypes, source-family persistence-gap audit, reserve boundary audit, schema design, and Association TAHAWY conservation contract.

It is not a production reversal implementation, full repository call-site proof, legal/accounting approval, or hosted Cloudflare D1 verification. No production source code, migration, ledger, reserve, reward, payout or status was changed.

## Readiness by source family

| Source family | Existing source facts / controls | Reversal evidence found | Readiness |
|---|---|---|---|
| Commission reserve (minor units) | Immutable commission_reserves source linked to allocation; currency/precision inherited from allocation; append-only referral reclassification and net-balance controls | A separate SQLite prototype demonstrates source cap against unconsumed amount, exact idempotency conflict, source context checks and rollback. It uses synthetic reserve_sources tables, has no production endpoint, actor approval or destination disposition | **Prototype only — not production-ready** |
| Referral Tree minor-unit reward | Immutable reward and append-only path contribution evidence; verified ancestry and settlement linkage; terminal transitions remain guarded | No production partial-reversal writer found. Existing reward is immutable evidence; currency precision release is missing. TAHAWY claim book's one-full-reversal path is separate | **Blocked** |
| Referral Tree TAHAWY claim | Legacy aggregation book claim stores source identity, amount, currency, digits and FX context; exact full reversal is guarded by 0072/0079 | Disposable generic TAHAWY partial prototype shows one possible append-only table and mutual exclusion with legacy full reversal, but it is not bound to production source tables or endpoint | **Legacy full reversal only; partial path blocked** |
| Transaction Referral | Aggregate reward plus route participant/role evidence, component accrual and referral-reserve reclassification; terminal transition blocked by 0156 | No production reversal writer found. Any reversal must distinguish aggregate reward from already reclassified reserve and preserve route evidence; no per-hop money may be inferred | **Blocked — multi-row contract required** |
| Association minor-unit reward | Paired with Association pool/allocation and reserve; migration 0157 requires paired controls for reversal | No production paired reversal writer found. Generic single-row reversal would break the paired minor-unit/TAHAWY invariants | **Blocked — paired writer required** |
| Association TAHAWY reward | Separate TAHAWY reward ledger with eligibility evidence; exact source link to order/allocation; 0157 paired transition guard | Legacy TAHAWY full claim reversal exists under 0072/0079, but Association requires its minor-unit paired projection. No generic partial route may bypass it | **Legacy full path with paired guard; partial blocked** |
| Commission component accruals (TAHAWY) | Four immutable accruals per allocation/component, held; 0091/0156 keep them non-payable and reversal transitions fail closed | No component-scoped compensating relation to TAHAWY surplus or destination was identified. Aggregation claim reversal is not an accrual reversal | **Blocked — separate owner-reviewed compensation contract** |
| TAHAWY Budget Surplus | Separate immutable TAHAWY surplus ledger, keyed by allocation/component/reason | No compensation relation to component accruals; must not be netted with minor-unit Budget Surplus or used as generic reserve | **Blocked — preserve distinct denomination and source** |
| Project share | Component accrual and allocation snapshot; owner's protected 50% share | No automated reallocation or reversal policy authorized. Any compensation/disposition requires direct owner authority | **Owner-reserved; no automation** |
| Minor-unit Budget Surplus | Immutable destination entries linked to source allocation/bucket/reason; written by relevant settlement paths | Not an independent source earning to reverse. Must be reconciled as a destination in the source-family compensation contract | **Destination-only in this context** |

## Cross-cutting findings

1. validatePartialLedgerReversal is a pure exact-decimal/BigInt validator. It checks currency, minor digits, release-ID equality, amount scale and cumulative cap. It does not authenticate registry membership, authorize an actor, read authoritative rows, persist a reversal or settle money.
2. The generic SQLite prototype and commission-reserve prototype are disposable schema experiments. They do not establish production foreign-key lineage, Worker endpoint authorization, first-primary D1 behavior, or live multi-instance serialization.
3. Existing source families have deliberately different terminal-state contracts. Migrations 0072/0079 (legacy TAHAWY full compensation), 0156 (terminal-state fail-closed), and 0157 (Association paired controls) must not be weakened to make a generic partial-reversal prototype fit.
4. The referral reserve's gross source amount, consumed reclassifications and pending destinations are distinct facts. A reversal cannot subtract from consumed, delete/rewrite reclassification, mark the gross source reversed, or insert a negative reclassification.
5. Transaction Referral route-role rows preserve route evidence but are not independent monetary entitlements. No amount should be divided by hop count or assigned to a terminal executor without a separately approved rule.
6. TAHAWY component accruals, TAHAWY Budget Surplus, minor-unit Budget Surplus and TAHAWY aggregation claims are separate ledgers. Similar naming does not make them interchangeable.
7. Source-time currency definition release is missing upstream from product → order → allocation and many descendants. Precision-dependent reversal remains blocked until that tuple is authoritative and immutable.
8. Existing SQLite-backed tests do not prove hosted Cloudflare D1 concurrency, transaction isolation, or cross-Worker lost-ack recovery.

## Required implementation sequence

### Gate R0 — source provenance
Close P0-A currency source governance and source-time (currency, minor digits, immutable definition release) propagation. Legacy rows without trustworthy provenance remain readable but ineligible for automated precision-dependent reversal. No historical EGP/2 or release-ID backfill by assumption.

### Gate R1 — source-specific authority
For each source family, define requester, approver and executor roles; authenticated account; source ownership; permitted action; decision reference; and database enforcement. Settlement merchant authorization is not reversal authorization.

### Gate R2 — exact compensation model
Define original amount, all prior consumed/compensated destinations, remaining reversible amount, currency/precision release, source rule version, paired rows, and terminal-state bridge. Same key + exact payload must reconcile to the original persisted result; changed payload conflicts; distinct keys remain cumulatively capped.

### Gate R3 — atomic persistence
Use a typed source-specific append-only compensation table with enforceable foreign keys. Append compensation, paired projections, audit, source disposition and net read model in one primary D1 atomic operation. No generic polymorphic table without enforceable source references.

### Gate R4 — evidence and verification
Prove exact first-primary readback after ambiguous acknowledgement, rollback at every write boundary, within-cap and over-cap concurrent requests, duplicate-key replay, changed-payload conflict, and no double consumption against forward settlement. Run isolated local Worker/D1 tests first; hosted D1 concurrency remains a separate approval-gated verification step.

### Gate R5 — activation
Independent finance/legal review and explicit owner authorization are required before any reversal state transition, reserve restoration, payout, refund, conversion or real-money movement.

## Safe parallel work packages

| Package | Work | Permission |
|---|---|---|
| REV-MAP-01 | Finish exact writer/call-site inventory per source family | Read-only |
| REV-MAP-02 | Map authorization actors and ownership checks | Read-only |
| REV-MAP-03 | Map net-consumption and paired destination equations | Read-only |
| REV-MAP-04 | Design per-family DTO/API/UI states without implementation | Planning only |
| REV-QA-05 | Build a test matrix for retry, concurrency, rollback and lost acknowledgement | Test design only |
| REV-UI-06 | Map held / pending / compensated / reversed / not-payable UI states | Review only; UI contract remains gated |

## Explicit non-actions

No production reversal table, migration, endpoint, writer, source-state transition, reserve release, payout, refund, FX settlement, TAHAWY issuance, project-share reallocation, UI change, merge or deployment was performed. This matrix changes no owner policy or commission entitlement.

## Next checkpoint

Finish the repository-wide monetary writer and call-site map, with emphasis on Association paired projections and component-accrual destinations. Then reconcile the proposed source-specific authorization contract against actual authenticated API boundaries. Do not implement partial reversal until R0–R4 are evidenced and separately approved.

## 7. Owner-approved reversal authority and reserve-reduction destination — 2026-11-09 policy reconciliation

The separate `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md` establishes that the policy decision gate for requester/approver/executor/auditor roles is **closed by owner approval on 2026-11-09**. The technical implementation gate remains open; this policy does not make any source family technically reversible.

A separate owner-approved rule specifies the destination for an approved reduction of a held referral reserve:

- Destination must be a segregated, owner-controlled **referral settlement/exception liability ledger**.
- It is not project revenue/profit, Budget Surplus, a referral reward, or an available/spendable balance.
- No payout, reallocation, netting or use is allowed until a distinct disposition is separately authorized and independently audited.
- A buyer commission refund is a separate remedy only when transaction evidence and applicable policy establish that the buyer is owed it; it is not the default destination for every reduced referral entitlement.

This closes the destination-choice policy question only. The technical schema, source-specific writer, authenticated authorization enforcement, exact replay/readback, direct-SQL protection, and hosted D1 concurrency proof remain open. Existing source-family blockers remain unchanged.

**Required correction to sequencing:** do not ask the owner to re-decide requester/approver/executor/auditor roles or referral reserve reduction destination. Implement only after technical contracts and independent review; any distinct later disposition still requires separate authority.

## 8. Pure validator regression review — 2026-11-10

A test/source expectation mismatch was found in `tests/partial-ledger-reversal.test.ts`: when prior reversals equal the original amount and a new positive candidate is supplied, the validator correctly rejects the candidate at the cumulative-cap check with `Cumulative reversals cannot exceed the original earning`. The test incorrectly expected the earlier-history error `already exceed`, which applies only when the prior history itself is already over the original amount.

The assertion was corrected to expect the cumulative-cap error. No validator behavior or financial writer changed. This is a test correction; exact-head CI remains the verification gate. The validator still does not authenticate currency release membership, resolve authoritative source rows, authorize an actor, or persist compensation.

## 9. Association TAHAWY forward-projection evidence gap — 2026-11-10

The fulfillment writer inserts Association minor-unit rewards, Association TAHAWY rewards, and any confirmed TAHAWY floor remainder in the same D1 batch. However, the inspected fulfillment recovery/readback predicate verifies minor-unit Association conservation and the four component-accrual snapshots; it does not verify exact conservation of `association_reward_tahawy` plus `budget_surplus_tahawy_entries` against `association_share_tahawy`.

The database enforces an aggregate **upper cap** for Association TAHAWY rewards plus Association TAHAWY surplus (migrations 0078/0118), not an exact-equality invariant. Eligibility races can intentionally leave value held in the parent component accrual, but the precise residual needs an explicit representation and readback equation before it can be treated as a fully materialized beneficiary distribution. This is an evidence gap, not proof of loss or a claim that the batch is non-atomic.

Migration 0167 adds no-REPLACE identity guards for Association memberships and canonical product identities; it protects eligibility evidence against replacement, not monetary reversals.

Required contract: `sum(beneficiary TAHAWY awards) + confirmed fractional remainder + explicitly retained held/unassigned TAHAWY = immutable association_share_tahawy`. Keep this equation distinct from the minor-unit pool equation. Define a typed residual/hold representation, exact beneficiary-set expectations, and recovery/readback checks for no eligible merchants, zero floor share, eligibility races, duplicate replay and lost acknowledgement.

**Disposition:** read-only finding, no runtime or migration change. This gap must be closed before declaring the Association TAHAWY projection fully reconciled or designing a paired partial reversal against it.

## 9. Association and TAHAWY paired-source-family audit — 2026-11-10

### Association minor-unit and TAHAWY projections

The Association entitlement is represented by two distinct persisted projections:
- `association_pool_rewards`: the legacy minor-unit reward, with immutable financial facts and no-delete protection (foundation migration 0005 / reinforcement 0031); cancellation/reversal transitions fail closed under 0039.
- `association_reward_tahawy`: exact decimal-string TAHAWY reward, tied to the v2 allocation/order/currency and eligibility evidence (0069, 0076); aggregate pool conservation includes TAHAWY Association surplus (0078, strengthened by 0118). Payout remains disabled by 0093.

The two projections are not interchangeable and must not be reversed independently. Migration 0157 explicitly blocks a first TAHAWY Association transition to `reversed` until paired minor-unit and TAHAWY reconciliation controls exist. This is a fail-closed guard, not a paired compensation implementation. The existing test `association-tahawy-pool-guard.test.ts` proves the guard rejects the transition and leaves the TAHAWY source held; it does not prove that a paired writer exists.

The test-only `tahawy-partial-compensation-legacy-bridge.test.ts` contains a disposable bridge prototype for TAHAWY claim partial compensation and checks Association claim lineage against the matching `association_pool_rewards` projection. It does not write a minor-unit Association compensation fact, does not implement the paired Association ledger transaction, and does not override the production 0157 gate. It must not be treated as deployable or as permission to remove 0157.

**Association reversal readiness: blocked.** Required future contract: one source-scoped operation must resolve both exact original projections, validate their common allocation/order/merchant/currency and source-time precision tuple, calculate the approved paired amounts (no implicit cross-ledger conversion), append immutable compensation facts to both ledgers, preserve original eligibility/path evidence, reconcile both pool totals including TAHAWY floor remainder/surplus, enforce one idempotency namespace and exact readback, and only then permit the paired terminal transition atomically. No production paired writer or paired compensation schema is established by the inspected sources.

### Commission component TAHAWY accruals and TAHAWY Budget Surplus

Migration 0068 records one immutable exact TAHAWY accrual per allocation/component, matched to the allocation snapshot. Its facts cannot be rewritten or deleted. Migration 0091 blocks `eligible`, `payable`, and `paid` transitions; migration 0156 blocks first `reversed` transitions and terminal insertion. Migration 0165 adds no-REPLACE protection. These are held audit projections, not a settlement or compensation workflow.

`budget_surplus_tahawy_entries` is a separate immutable destination ledger. Its component-scoped reason and idempotency constraints, currency match, immutability and 0165 no-REPLACE guard do not make it an automatic reversal sink. Association's exact aggregate pool guard (0118) counts Association TAHAWY rewards plus Association TAHAWY surplus against the fixed allocation pool. This is conservation evidence, not authority to move an accrual into surplus.

**Component accrual reversal readiness: blocked.** No production source-specific compensating relation/writer was found linking an accrual reversal to a corresponding surplus destination or other approved liability destination. Do not mark the source accrual reversed, create a surplus row, or net TAHAWY against minor-unit balances absent a separately approved source-family contract and atomic writer.

### Guard coverage versus operational capability

- 0156: blocks unreviewed terminal transitions for Transaction Referral and commission component accruals; it does not create compensating entries.
- 0157: blocks Association TAHAWY reversal until paired minor-unit and TAHAWY controls exist; it does not provide those controls.
- 0164/0165: prevent REPLACE identity attacks on the named ledgers; they do not authorize or implement compensation.
- 0079: legacy exact-full TAHAWY claim compensation guard remains distinct from the test-only partial bridge. The bridge is not production persistence.
- 0039: Association minor-unit cancellation/reversal remains fail-closed.

No migration, production writer, payout, reserve release, or ledger state was changed during this audit. The conclusion is a source/migration/test review only; no local Bun execution or hosted D1 multi-isolate proof is claimed.

## 10. Referral Tree and Transaction Referral reversal shape — 2026-11-10

### Referral Tree: one financial aggregate, multiple immutable path explanations

The settlement planner distributes the vertical merchant tree pool across active merchant ancestries, preserves each path independently, and then aggregates amounts by beneficiary. A beneficiary can appear in more than one merchant ancestry; the planner retains every contribution and produces one beneficiary aggregate. The materializer binds every contribution to the immutable schema-v2 attribution snapshot, exact ancestry edges/rule versions, beneficiary depth, and one aggregate reward ID.

The path contribution table is explanatory attribution evidence, not a second entitlement or payout ledger. Migration 0148 enforces aggregate/path consistency at settlement commit, including exact sum equality; migrations 0148/0161 protect path identity and immutability/no-REPLACE. Therefore a future partial reversal must:
- target the beneficiary's aggregate reward as the sole monetary source;
- preserve all path-contribution rows and their original amounts/edge/rule snapshots unchanged;
- append a source-scoped compensation fact against the aggregate, with amount bounded by the aggregate's remaining unreversed amount;
- never infer independent money from a path row or reverse the same aggregate once per path;
- retain the original aggregate-to-path equality as historical earning evidence, rather than rewriting path rows to make the remaining balance appear smaller.

The remaining-balance view must distinguish original aggregate, cumulative compensation, and net outstanding amount. If a later full terminal transition is required, it must be governed by a separate reviewed rule and exact readback. Existing Referral Tree TAHAWY claim handling under 0079/legacy 0072 is a separate ledger path; the test-only partial claim bridge is not a production minor-unit aggregate compensation writer.

**Referral Tree minor-unit partial reversal readiness: blocked.** Planner/materializer and immutable path evidence are present; no production aggregate compensation writer or persisted partial-reversal relation was established in this review.

### Transaction Referral: one financial reward, route roles remain evidence

Migration 0150 defines one aggregate Transaction Referral reward per `(allocation_id, beneficiary_merchant_id)`, with nullable direct target semantics for terminal beneficiaries. Route participant rows preserve hop/participant-role evidence; migrations 0150/0162 protect their identity and append-only behavior. The settlement writer creates beneficiary-level reward projections and route-role evidence in the same settlement batch.

A future reversal must target the beneficiary aggregate reward, not each route participant. Route participant rows, path identity, role, hop, source snapshot and target semantics remain immutable evidence and must not be deleted, edited, or converted into separate payable amounts. The compensation record must reference the exact source reward/allocation/order/currency and the reserve reclassification's source/destination, use one idempotency key scoped to the source entitlement, and pass exact aggregate reserve readback. Migration 0156 blocks terminal Transaction Referral status transitions pending reviewed compensation controls; it does not implement those controls.

**Transaction Referral partial reversal readiness: blocked.** Existing reward/route evidence and settlement writer do not amount to a production partial compensation writer.

### Cross-family non-netting

Referral Tree minor-unit aggregates, Transaction Referral minor-unit aggregates, TAHAWY claims, Association minor-unit rewards, Association TAHAWY rewards, and commission-component TAHAWY accruals remain separate source families. Do not combine balances merely because they share an allocation or beneficiary. Every compensation must retain the source currency/precision provenance and source family, and preserve the gross source facts and prior reserve classifications.


## 11. Association TAHAWY exact-projection acceptance contract — 2026-11-10

This section converts the identified readback gap into a reviewable acceptance contract. It is a test/design specification, not a decision to create a new ledger table or change the fulfillment writer.

### Conservation equation and non-double-counting rule

For one immutable allocation component, define:

- `P`: the exact `association_share_tahawy` source amount from the allocation snapshot.
- `A`: the sum of all persisted beneficiary `association_reward_tahawy.amount_tahawy` rows belonging to that allocation.
- `F`: the exact, confirmed fractional/floor remainder already persisted to its approved Association-scoped destination, if any.
- `H`: the explicitly represented held/unassigned residual that remains attributable to this Association component and is not already represented by `A` or `F`.

The required invariant is `A + F + H = P`, using exact decimal/integer arithmetic and the source's immutable scale. All terms must be non-negative and source/allocation scoped. The parent component accrual is the source control total, not another additive destination; never count `P` again inside `A + F + H`. The existing TAHAWY surplus ledger is not automatically the correct destination for every residual: its row must have a supported reason, component identity, currency context and idempotency evidence. If the current schema cannot represent `H) without inventing a new financial meaning, keep fulfillment recovery unverified and leave the source held; do not silently manufacture a surplus row.

The minor-unit Association equation remains separate. Link the two projections by immutable allocation/order/beneficiary identity, not by assuming numeric equivalence or an implicit FX conversion.

### Required recovery/readback evidence

A successful first attempt and a recovered lost-acknowledgement attempt must read back the same canonical beneficiary set and exact amounts, the same approved remainder destination, and the same explicit held residual. A count-only check or aggregate upper-cap check is insufficient. The recovery predicate must reject missing, extra, duplicated, or mismatched beneficiary rows even when their total remains below the cap.

### Regression scenario matrix

| Scenario | Required assertion |
|---|---|
| No eligible merchants | `A = 0`; no invented beneficiary; `F) is only what an explicit approved rule permits; the remaining amount is represented as `H) or fulfillment remains unverified. |
| Eligible merchants but zero floor share | No zero-value reward rows are treated as paid/earned; exact remainder handling is explicit; conservation still equals `P`. |
| Eligibility changes during fulfillment | The persisted recipient set is derived from one authoritative snapshot; any eligibility race leaves a traceable residual/hold or causes rollback/unverified recovery. |
| Partial beneficiary insert / mid-batch failure | Atomic rollback leaves no partial projection; if acknowledgement is ambiguous, readback must prove the complete equation before success. |
| Duplicate retry, same idempotency key and same payload | Return/reconcile the original exact result; no duplicate reward or remainder rows. |
| Same idempotency key, changed payload | Reject as conflict; do not mutate prior beneficiary rows or the source snapshot. |
| Commit followed by lost acknowledgement | Recovery reconstructs the exact same `A`, `F), `H) and beneficiary set; a second execution does not add value. |
| Aggregate above source component | Reject before terminal success; the database upper cap remains defense-in-depth, not the sole readback invariant. |
| Aggregate below source component with no explicit residual | Treat as incomplete/unverified, not as successful conservation. |

### Test boundary and activation gate

The existing SQL guard tests cover selected eligibility, upper-cap, floor-remainder and fail-closed reversal cases. The generic fulfillment recovery tests use synthetic evidence and do not prove this Association-specific equation. A future test must exercise the production fulfillment recovery/readback predicate against real migrated SQLite fixtures and assert the entire source-to-projection equation. After that, separately test first-primary hosted D1 concurrency and ambiguous acknowledgement; local SQLite is not a substitute.

Do not remove or weaken migrations 0039/0157, do not implement a one-sided Association reversal, and do not change the four component accruals, TAHAWY surplus, or minor-unit Association ledger as part of this specification. The paired Association compensation gate remains blocked.
