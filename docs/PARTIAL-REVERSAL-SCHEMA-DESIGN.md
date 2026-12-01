# Partial ledger reversal schema design

Date: 2026-11-03  
Status: design checkpoint; no reversal persistence or activation

## Non-negotiable invariants

1. A reversal is a new append-only fact linked to exactly one original source earning. Original rows and prior reversal rows are never updated or deleted.
2. Cumulative reversals are bounded by the original earning in the source ledger's own exact unit and context.
3. Each source family has independent evidence and foreign-key lineage. A commission reserve reversal cannot compensate a referral reward; a referral reward reversal cannot compensate a TAHAWY claim.
4. Idempotency is durable and source-scoped. Same key + identical canonical payload reconciles to the existing row; same key + different payload is a conflict. A distinct key is not permission to reverse the same source twice beyond its remaining amount.
5. Validate and append under a serialized database transaction. After an ambiguous acknowledgement, read back from the authoritative D1 primary and report success only when the exact committed row is proven.
6. No status transition, payout, reserve release, refund, chargeback, live-currency transfer, or real-money movement is authorized by this design.

## Source families and current schema gaps

### Commission reserves

Source: `commission_reserves` (linked to `commission_allocations`). Existing facts include reserve amount in integer minor units, currency, bucket, reason, and status. The source row does not snapshot currency minor-digit precision. The allocation likewise records currency and minor-unit values but no precision snapshot. A reversal row must therefore not guess precision from a mutable external currency table.

Required next schema step: add an immutable source precision snapshot for newly created reserve rows and a source-specific append-only reversal table with a foreign key to `commission_reserves`. Existing rows with no trustworthy precision snapshot must remain ineligible for automated reversal until reconciled from authoritative historical evidence. The writer must check the reserve remains in an allowed held/reserved state and must not change its status.

### Registration-referral rewards

Sources: `referral_tree_rewards`. Existing rows have allocation/order/beneficiary linkage, amount in minor units, currency, rule and ancestry evidence. They do not store source currency minor digits. Add a source precision snapshot to new reward facts before a reversal writer can accept them. Use a dedicated reversal evidence table with an FK to the exact reward row.

### Transaction-referral rewards

Source: `transaction_referral_rewards`. Existing rows carry allocation/order/beneficiary/referred-to linkage, amount in minor units, currency and eligibility evidence, but no currency precision snapshot. Keep its reversal evidence separate from registration-referral rewards despite both being referral components.

### Association rewards

Minor-unit source: `association_pool_rewards`. It has source amount and currency but no precision snapshot; it needs its own source precision fact and dedicated reversal evidence.

TAHAWY source: `association_reward_tahawy`. It stores integer-string TAHAWY units and currency, but not source minor digits. Its reversal evidence must remain separate from the minor-unit Association reward. Do not infer precision from TAHAWY unit count.

### TAHAWY aggregation claims

Source: `tahawy_aggregation_book_entries` claim rows already preserve source currency, source minor digits, source amount, FX snapshot context and source-entitlement identity. However, the current book's legacy reversal model is a single exact full compensation, enforced by a unique index on `compensates_entry_id` and equality checks against the claim. It cannot represent multiple partial compensations.

Required next schema step: a distinct append-only partial-compensation table linked by FK to one claim row, storing canonical positive integer-string TAHAWY amount and an immutable copy of source currency/precision and FX context. Do not repurpose the legacy full-reversal row or weaken its trigger/index. Until a reviewed bridge is designed, partial compensation evidence must not authorize claim status changes or downstream currency/SWENETR actions.

## Atomic writer contract

- Resolve the source by exact typed source ID; never accept caller-provided original amount/context as authoritative.
- Load original source facts and all prior source-specific reversals inside the serialized transaction.
- Parse integer minor-unit ledgers only as safe bounded integers; parse TAHAWY amounts as canonical bounded decimal-free integer strings using BigInt. Never use SQLite SUM or numeric casts for arbitrary-precision TAHAWY totals.
- Check source currency, source minor digits, amount scale/representation, source status, and immutable identity.
- Enforce a unique source-scoped idempotency key. On uniqueness conflict, fetch the existing row and compare every canonical payload field; exact equality is replay, otherwise conflict.
- Insert only the compensating fact. Do not mutate the original earning or release/reverse the reserve/reward status in this phase.
- Check affected-row count and read back the inserted row from the authoritative database after uncertain acknowledgement.
- D1 concurrency and fault-injection tests must prove within-cap concurrent partial reversals, over-cap race rejection, same-key exact replay, different-payload key conflict, distinct-key boundedness, and rollback at every write boundary.

## Ordered implementation gates

1. Add source precision snapshots to new source facts, with fail-closed behavior for legacy rows lacking reliable precision. Update every source writer and its migration tests.
2. Add source-specific append-only evidence tables and SQLite guards; do not build a generic polymorphic table without enforceable source foreign keys.
3. Implement one typed source writer at a time, beginning with commission reserves, then each reward family, then TAHAWY claim partial compensation.
4. Prove atomic serialization, idempotency, readback, concurrency and rollback in disposable Worker/D1 tests.
5. Independent finance and legal review before any state transition or activation.

This document is a design contract only. It does not authorize production migration, payout, reversal execution, or money movement.

## Currency definition version requirement — 2026-11-04

Every original earning, prior reversal, and candidate reversal must carry the same immutable source currency definition version in addition to currency code and minor-digit exponent. A precision exponent match alone is insufficient: two different currency/rounding definitions may share the same exponent. The pure validator now rejects a missing, malformed, or mismatched version. The future source-specific database writer must load this value from the authoritative allocation/source snapshot, copy it into each append-only reversal fact, and compare it during idempotent replay. It must never accept the version as caller-authoritative input or reconstruct it from the current currency registry.

## Legacy TAHAWY full-reversal compatibility gate — 2026-11-04

The current database behavior makes partial TAHAWY compensation a separate compatibility problem, not merely a new table:

- Migration `0072` stores both claims and reversals in `tahawy_aggregation_book_entries`, requires a reversal to reference one claim, enforces exact source/amount/precision/FX-context equality, and creates a unique partial index on `compensates_entry_id`. Therefore one claim can have only one legacy reversal row.
- Migration `0079` blocks referral/Association TAHAWY source terminal-state changes until a matching legacy `entry_kind='reversal'` row exists for each claim. A row in a future partial-compensation table will not satisfy this guard.
- The current legacy row is a full exact compensation, not a partial amount. Reusing it for the first partial amount, dropping its unique index, or weakening its exact-equality trigger would silently change historical ledger semantics and is prohibited.

**Required bridge design before implementation:** a separately versioned source-state guard must define when a set of append-only partial-compensation facts fully extinguishes a claim, while preserving the legacy full-reversal path unchanged. It must prove that the cumulative exact TAHAWY compensation equals—not merely approaches or exceeds—the claim amount before allowing a source terminal-state transition. The bridge must use exact bounded integer-string arithmetic and a serialized transaction; SQLite numeric `SUM`/casts are not acceptable. The design must also specify how direct SQL writes are prevented from bypassing the writer's cumulative check. Until that enforcement strategy is proven with Worker/D1 tests, partial compensation must not authorize source cancellation/reversal or any downstream action.

**Test gates for the bridge:** legacy full reversal still succeeds; legacy partial reversal still fails; multiple partial rows below the full amount leave source terminal transition blocked; exact cumulative completion allows the transition once; over-compensation and concurrent over-cap attempts fail atomically; duplicate-key exact replay reconciles; duplicate-key payload conflict fails; and any failure between append and terminal transition rolls back without orphaned state.

This is an additional design gate only. No legacy index, trigger, schema, source status, or claim behavior was changed.

## Source-family ownership and non-duplicated reversal boundaries — 2026-11-04

The migration review distinguishes the authoritative entitlement/source row from accounting projections and evidence children. A partial reversal must be attached to exactly one authoritative source family; it must not create a second compensating amount against a projection of the same entitlement.

| Source family | Authoritative source row | Unit/context | Reversal treatment |
|---|---|---|---|
| Commission reserve | `commission_reserves` | Positive safe-integer minor units + allocation currency; precision release currently absent | Dedicated reserve-reversal evidence, FK to reserve; source remains reserved/held until a separately approved terminal workflow |
| Registration referral | `referral_tree_rewards` | Positive safe-integer minor units + currency; allocation/order/beneficiary and ancestry evidence; TAHAWY projection may also exist | Dedicated referral-tree reward reversal, FK to exact reward; do not reverse path-contribution children individually |
| Transaction referral | `transaction_referral_rewards` | Positive safe-integer minor units + currency; allocation/order/beneficiary/target and route-role evidence | Dedicated transaction-referral reversal, FK to exact reward; distinct from registration referral |
| Association minor-unit reward | `association_pool_rewards` | Positive safe-integer minor units + currency; exact allocation/order/merchant/product eligibility | Dedicated Association minor-unit reversal, FK to exact reward |
| Association TAHAWY reward | `association_reward_tahawy` | Canonical positive decimal integer string in TAHAWY units + allocation/order/merchant and rule evidence | Dedicated TAHAWY-unit reversal, FK to exact reward; do not confuse TAHAWY units with source minor-unit precision |
| TAHAWY aggregation claim | `tahawy_aggregation_book_entries` claim row | Canonical TAHAWY integer string plus source entitlement, source amount/currency/minor digits and FX context | Separate partial-claim compensation ledger; preserve legacy one-row exact full reversal unchanged |

### Rows that are not independent reversal sources

- `commission_allocations` is the immutable sale-level allocation snapshot and pool cap. It is not an independently reversible beneficiary entitlement; a correction to it must not be implemented by reversing individual children and then separately reversing the same allocation.
- `commission_component_accruals` is the TAHAWY projection of fixed allocation components. It must be reconciled against its allocation and component children, not treated as a second user entitlement reversal target.
- `budget_surplus_entries` and `budget_surplus_tahawy_entries` are separate owner-ledger destinations for unearned/remainder amounts, not customer/merchant earnings. They are not eligible for this beneficiary reversal writer. Any correction to surplus requires a separately authorized owner-ledger correction policy.
- `referral_tree_reward_path_contributions` are append-only attribution children whose aggregate must equal the single `referral_tree_rewards` financial destination. They are evidence, not payout destinations; reverse the aggregate entitlement once, retaining the path evidence unchanged.
- `commission_reserve_reclassifications` and referral settlement rows are reserve-allocation/settlement evidence, not additional rewards. A reversal writer must not debit both the original reserve and a reclassified destination for the same minor units.

### Cross-ledger conservation rules

1. For each allocation and bucket, original pool capacity remains conserved across reward, reserve, and surplus rows. A reversal is a compensating fact against an existing source entitlement; it does not mint new pool capacity or silently increase the remaining allocation share.
2. A reserve reversal and a reward reversal are not interchangeable. The writer must not allow a reserve reversal to compensate a reward, or a reward reversal to restore a reserve, without a separately approved reclassification event.
3. A TAHAWY entitlement reversal uses TAHAWY units as the reversed quantity. Currency code, source minor digits, currency-definition release, and FX context are provenance constraints copied from the source, not the unit in which the TAHAWY reversal amount is added.
4. A source family with no reliable precision release is blocked from automated minor-unit reversal. TAHAWY-native reversals can still use exact TAHAWY integer arithmetic, but must preserve the source currency/exponent/FX provenance and must not invent missing provenance.
5. Existing immutable source rows and their status remain unchanged during evidence-only partial compensation. Terminal-state integration is a separate, versioned bridge requiring finance/legal review and database-level enforcement against direct SQL bypass.

This matrix is a source-ownership design review based on migrations present at the cited PR head. It does not authorize reversal writes or status changes.

## Database-enforcement feasibility gate for arbitrary-precision TAHAWY totals — 2026-11-04

A critical distinction is now explicit between the minor-unit and TAHAWY writers:

- **Minor-unit source families:** each source amount is constrained to an exact safe integer (at most 9,007,199,254,740,991), and each cumulative reversal is bounded by that source amount. A SQLite integer aggregate can remain within signed 64-bit range if the writer and database guard enforce the source cap before append. This still requires D1 serialized-transaction and direct-SQL tests.
- **TAHAWY source families:** the canonical amount is an arbitrary-precision decimal integer string. TypeScript `BigInt` can validate it exactly, but SQLite's built-in `SUM`, integer casts, and arithmetic cannot safely accumulate values beyond signed 64-bit range. A writer-supplied `cumulative_after` text field is not a database proof: a direct SQL caller could forge it unless the database can independently verify the decimal addition.

**Blocking requirement:** do not create a production TAHAWY partial-compensation table or writer until one of these is demonstrated with executable D1 tests:
1. a database-enforced exact decimal addition/comparison mechanism that independently verifies every append and cannot be bypassed by direct SQL; or
2. an explicitly accepted trust boundary that technically prevents every non-writer path from issuing writes to the relevant D1 tables, with evidence for production credentials, migrations, admin tooling, and operational access.

A TypeScript-only cumulative check inside an application writer is necessary but is not sufficient evidence against direct SQL bypass. An application-provided cumulative value, a caller-supplied authorization flag, or an ordinary append-only trigger that only checks text shape is not an acceptable substitute.

If neither option is available, keep TAHAWY partial compensation design-only and disabled. Do not weaken migration 0072/0079, do not allow partial compensation to authorize a source terminal transition, and do not convert TAHAWY values to SQLite INTEGER merely to simplify the guard.

This is a hard design blocker, not an implementation task.

## Minor-unit reversal table contract — proposal only

After the currency-definition release has been added to the authoritative allocation/source snapshot, each minor-unit source family should have its own reversal table. Do not use a polymorphic `source_type/source_id` table.

Each dedicated table should contain:
- immutable primary key;
- mandatory FK to the exact source row (`commission_reserves`, `referral_tree_rewards`, `transaction_referral_rewards`, or `association_pool_rewards`);
- positive `amount_minor` with database `typeof(...)='integer'` and upper bound 9,007,199,254,740,991;
- copied `currency`, `source_minor_digits`, and `currency_definition_version`, checked against the authoritative source/allocation join by a BEFORE INSERT trigger;
- source-scoped unique `idempotency_key` (unique per source, not merely globally supplied by caller);
- immutable creation timestamp and append-only UPDATE/DELETE guards.

For each source family, the INSERT guard must independently verify:
1. the exact source row exists and its immutable allocation/order/beneficiary identity is intact;
2. the copied currency, exponent, and definition release match the authoritative source context;
3. the amount is a positive exact safe integer;
4. `SUM(prior amount_minor for this exact source) + NEW.amount_minor <= source.amount_minor`;
5. source state is in the explicitly approved reversible state; no source status change occurs in this evidence-only phase.

Because every minor-unit source amount is capped at 9,007,199,254,740,991 and the cumulative amount is rejected above that source cap, a per-source SQLite integer SUM is bounded below signed 64-bit overflow. This claim applies only to a SUM scoped to one source row, not an aggregate across all sources or currencies. The Worker/D1 tests must verify trigger enforcement under concurrent batches, exact same-key replay, conflicting replay, distinct-key over-cap rejection, rollback, and direct SQL attempts that bypass the TypeScript writer.

**Source-specific nuance:** `commission_reserves` has no currency column of its own; its currency is inherited from `commission_allocations`. The reversal trigger must join through the reserve's exact allocation and compare against that allocation's immutable currency-definition snapshot. It must not accept currency or precision supplied only by the API caller.

This contract is not executable DDL and does not authorize a migration. The currency-definition source snapshot and owner-approved reversible source-state policy remain prerequisites.

## Reversible source-state allow-list — fail closed

The evidence-only partial writer must use a closed state allow-list, not a generic "not terminal" predicate:

| Source | State accepted for a new partial reversal | Reject |
|---|---|---|
| `commission_reserves` | `reserved` only | `released`, `reversed`, unknown |
| `referral_tree_rewards` | `held` only | `eligible`, `payable`, `paid`, `cancelled`, `reversed`, unknown |
| `transaction_referral_rewards` | `held` only | `eligible`, `payable`, `paid`, `cancelled`, `reversed`, unknown |
| `association_pool_rewards` | `held` only | `eligible`, `payable`, `paid`, `cancelled`, `reversed`, unknown |
| `association_reward_tahawy` | `held` only | `eligible`, `payable`, `paid`, `reversed`, unknown |
| TAHAWY aggregation claim | `entry_kind='claim'` with no existing legacy full reversal and no existing partial-compensation set | non-claim row, any legacy full reversal, malformed/unknown state |

The reward allow-list reflects the current payout gates: payout states are intentionally blocked. A historical row found in a payout/terminal state is not automatically eligible for a compensating writer; it requires a separate reviewed recovery path. A TAHAWY claim that already has its legacy full reversal must not also accept partial compensation, and a claim with partial rows must not later receive a legacy full reversal. Mixed models would permit double compensation unless a separately approved bridge reconciles both ledgers.

These checks must be enforced at the source-specific database boundary and repeated in the TypeScript writer. They do not authorize changing source status after a partial amount. Full completion and terminal-state integration remain separate design work.

## Production D1 trust-boundary audit — 2026-11-04

Repository configuration currently sets `app.manifest.json` to `"db": true`, and `src/lib/bindings.server.ts` exposes the Worker-bound `DB` D1 binding to server-side application code. The repository's `wrangler.jsonc` explicitly documents that the platform provisions one D1 database shared by preview and production; `HF_ENV` separates code/configuration, not data. The local test configurations use separate dummy database IDs and `--local`, which is appropriate for tests but does not establish production write isolation.

The repository evidence does **not** establish a database permission model that restricts D1 writes to one audited reversal writer, nor does it prove that migrations, deployed Worker code, platform operators, admin tooling, or other server functions cannot write the same tables. A D1 binding available to the Worker is not, by itself, a per-table/per-function authorization boundary. Therefore option 2 in the arbitrary-precision gate (a technically enforced exclusive writer trust boundary) is currently **unproven**.

Decision for this branch: do not implement TAHAWY partial-compensation persistence or a writer. Do not treat application-level `BigInt` checks as database-level protection. Continue only with design and isolated test preparation until an exact database-enforced arithmetic mechanism or independently evidenced production access-control boundary is available.

## CI execution scope correction — 2026-11-04

The CircleCI workflow's Cloudflare Worker/D1 integration step is branch-allow-listed. This branch was not previously in that allow-list, so a green general `verify` job did not prove that the built Worker/RPC and local D1 fault-injection suite ran on this branch. The branch has now been added to the allow-list in `.circleci/config.yml`. The next CI run must be checked on its exact head before claiming Worker/D1 integration coverage for this branch.

## Minor-unit SQLite aggregate bound proof and remaining caveats — 2026-11-04

The existing migration set establishes a useful numeric precondition for a future minor-unit reversal guard:

- Migration 0082 constrains each inserted commission reserve amount to a positive SQLite INTEGER no greater than 9,007,199,254,740,991; 0090 applies the same bound on amount updates.
- Migration 0083 constrains allocation component amounts to exact safe integers.
- Migration 0084 constrains registration and transaction referral reward amounts to exact safe integers; 0099 repeats the bounds on updates.
- Migration 0085 constrains Association minor-unit reward inserts to exact safe integers.
- Migration 0103 enforces a shared referral-pool ceiling across tree rewards, transaction-referral rewards, referral reserves, and referral Budget Surplus, against the allocation's exact referral share.

For a **new dedicated reversal table**, if every candidate amount is a positive exact SQLite INTEGER no greater than the source amount, and a BEFORE INSERT trigger calculates the sum for exactly one source row and rejects any result above that same source amount, then every successfully committed per-source cumulative total is at most 9,007,199,254,740,991. That cap is far below SQLite's signed 64-bit integer maximum. The scoped `SUM(amount_minor)` plus candidate therefore cannot overflow for a valid history, provided the trigger is installed before any rows are admitted and all writes are subject to it.

This is a bounded-invariant argument, not a claim that SQLite SUM is generally safe. It does not justify global aggregation across sources/currencies, nor aggregation of TAHAWY decimal text. It also does not establish concurrent D1 serialization by itself.

**Required D1 proof before migration:** on a disposable local Worker/D1 database, attempt direct SQL inserts (not the TypeScript writer) for fractional REAL, TEXT, zero, negative, unsafe integer, wrong source/currency/precision release, cumulative exact-boundary, cumulative one-unit-over, same idempotency key with same payload, same key with changed payload, and distinct-key concurrent over-cap batches. Verify that the exact-boundary case commits once, all invalid cases abort, competing over-cap batches cannot both commit, and fault injection after append produces a verifiable rollback or exact readback. Exercise every source-specific trigger independently.

**Important source-state caveat:** the current source rows do not yet carry an approved currency-definition release. The existing safe-integer triggers prove representation bounds only; they do not make a legacy source's currency exponent/version authoritative. No minor-unit reversal table or writer may be added until the immutable source precision release is introduced and propagated to each eligible source family.

The current Association minor-unit source trigger reviewed here explicitly covers INSERT representation bounds. A future Association reversal trigger must independently enforce source immutability and exact allocation/currency identity rather than assuming the existing amount trigger supplies those properties.

This section records a proof obligation and test matrix only; no schema or runtime behavior changed.


## Database enforcement boundary audit — 2026-11-04

**Status:** design/source review only. No migration, table, trigger, writer, or financial state transition was created.

### Existing enforcement that must remain intact

- Order commercial facts are protected by existing migrations 0062 and corrected replacement 0098. The narrowly permitted legacy commission_basis_minor initialization remains a specific exception; future precision/version fields must be added to both immutable comparisons and the exception's equality checks. A replacement trigger must not broaden the exception.
- Product ownership is frozen after order history by 0013, but this is not a product price/currency immutability guard. A future product precision snapshot needs its own explicit rule, with the approved future-only edit policy: changes affect new orders only; existing orders and descendants remain bound to their original snapshot.
- 0050 validates uppercase three-letter currency-code shape only. It does not validate a project-approved currency definition or exponent.
- 0018 makes FX rate snapshots and conversion rows immutable and checks conversion currency-pair identity. It does not establish a project-owned currency-definition release on either side of the rate. The settlement-purpose conversion block remains independently required.
- The legacy TAHAWY claim book and source-terminal guards have a compatibility dependency: 0072 models one exact full reversal per claim, and 0079 requires that legacy reversal evidence before a source can enter the guarded terminal state. A new partial-compensation table cannot satisfy or replace that existing contract without a separately reviewed bridge.

### Required layered guard matrix for a future precision rollout

| Boundary | Required database enforcement | Required writer/readback proof |
|---|---|---|
| Product | New rows require server-resolved EGP/2/egp-v1; snapshot fields immutable after creation under current future-only edit policy; historical NULL remains readable | Product writer never accepts client exponent/version; insert rejects missing/invalid release |
| Order | Inserted currency/exponent/version equal the selected product snapshot; all three are frozen with price/quantity/commission basis | Atomic stock decrement + order insert; concurrent listing change cannot produce a mixed snapshot |
| Allocation | Currency/exponent/version equal the exact order row | Fulfillment batch readback compares every allocation snapshot field |
| Monetary descendants | Each child matches its exact allocation for currency/exponent/version; append-only and existing conservation/cap/identity guards retained | Every writer and bulk settlement path includes fields; exact readback checks all fields and rollback is atomic |
| TAHAWY claims | Claim source joins exact allocation; legacy NULL or mismatched precision/release rejected; claim metadata immutable | Initial lookup, insert, idempotent replay and race readback compare amount + currency + exponent + release + source identity |
| FX reporting | Source precision from immutable order; target precision/version bound to the exact approved rate snapshot | Reporting conversion replay compares both releases; settlement remains rejected |
| Read models | Group minor-unit values by currency + exponent + definition release; TAHAWY by currency + source exponent + release | No mixed-context sums; legacy rows visibly flagged and excluded from precision-dependent operations |

### Critical cumulative-reversal enforcement gap

The pure validator can calculate exact cumulative TAHAWY reversals with BigInt, but SQLite does not natively provide the same bounded arbitrary-precision integer-string arithmetic. A trigger that relies on SUM(CAST(amount_tahawy AS INTEGER)) is unsafe and explicitly prohibited. A writer-only cumulative check is also insufficient if a direct SQL insert can bypass it.

Therefore, before implementing partial TAHAWY compensation, the design must prove a database-enforced append-only write boundary that cannot be bypassed by ordinary direct SQL, while preserving exact BigInt cumulative validation and serialized concurrency. Candidate enforcement mechanisms must be evaluated against actual D1 capabilities and tested with direct SQL attempts; do not assume a custom SQLite function, trigger callback, transaction lock, or privileged connection model exists unless verified in the deployed Worker/D1 environment.

The same bypass analysis is required for source-specific minor-unit reversal tables: row-level CHECK/FK/immutability guards can validate shape and source identity, but they do not by themselves prove a cumulative cap across multiple rows. Any aggregate cap must have a proven atomic enforcement mechanism.

### Implementation gate

No reversal persistence migration is ready. First document and test the D1 enforcement strategy for (1) exact cumulative arithmetic, (2) concurrent competing inserts, (3) direct SQL bypass attempts, (4) idempotent exact replay versus conflicting payload, and (5) full rollback after injected failure. Preserve the existing 0072/0079 full-reversal compatibility path unchanged until the bridge has an independently reviewed state-transition contract.


## D1 harness capability and test-boundary audit — 2026-11-04

The current repository has two materially different test layers that must not be conflated:

1. `tests/tahawy-aggregation-book.test.ts` and `tests/tahawy-aggregation-context-integrity.test.ts` apply every migration to `bun:sqlite` in-memory databases and execute direct SQL against that SQLite connection. They prove migration-trigger behavior under SQLite, but they do not exercise Cloudflare Worker/D1 request handling, D1 batch semantics, or concurrent D1 requests.
2. `scripts/test-d1-local.sh` uses Wrangler's local D1 emulator and applies migrations twice, checks the migration ledger, and asserts selected tables/views/triggers exist. It does not seed a claim/reversal source or attempt direct SQL inserts into the TAHAWY aggregation book or a partial-reversal table.
3. `scripts/test-http-rpc-security.mjs` starts a local Worker with a disposable local D1 database and already demonstrates useful patterns: direct SQL fixture setup, database-trigger fault injection, HTTP request execution, post-write SQL readback, and batch-failure atomicity. Its existing referral-settlement failure case injects a destination-row failure and verifies no partial settlement facts or reserve consumption. The inspected script contains no partial-reversal or TAHAWY cumulative-cap direct-SQL scenario.

### Correct distinction for minor-unit versus TAHAWY cumulative caps

The earlier minor-unit aggregate-bound proof in this document remains valid as a conditional design: if every reversal amount is a positive exact SQLite INTEGER within the safe-integer ceiling, each source is independently bounded by that same ceiling, and the trigger sums only rows for that exact source plus the candidate, then the scoped integer SUM cannot overflow for a valid committed history. This is not a global sum and must not be generalized to arbitrary currencies/sources. The remaining unresolved part is proving competing D1 batches cannot both pass the cap check and commit; the local Worker/D1 test must exercise two distinct-key over-cap attempts against the same source and inspect final rows.

TAHAWY amounts are canonical decimal TEXT and may exceed SQLite integer range. No corresponding SQL SUM/CAST strategy is valid. A pure BigInt validator is necessary but cannot be the only guard while arbitrary direct SQL can insert ledger rows. The design must identify a D1-enforceable write boundary or a safe schema/transaction pattern that makes the TypeScript validator authoritative for every permitted write path, then prove it with direct-SQL bypass attempts and concurrent requests.

### Next executable test design (not yet implemented)

- Extend the existing local Worker/D1 harness only after a schema/writer design is approved. Use isolated source fixtures and verify a direct SQL invalid insert is rejected by the database boundary.
- For minor-unit reversal: test exact cap, one unit over, invalid SQLite storage classes, source/allocation/currency/exponent/release mismatch, duplicate idempotency key exact replay, conflicting replay, and two distinct-key concurrent requests whose combined amount exceeds the source.
- For TAHAWY reversal: test exact decimal-string equality, cumulative partials, one unit over, huge values beyond 64-bit, malformed/noncanonical text, direct SQL bypass, competing concurrent requests, and rollback/readback after injected failure. Do not use SQLite numeric aggregation or casts for TAHAWY text.
- For both families: assert all pre-existing reward/claim/reserve state remains unchanged on rejection and that no partial ledger facts remain after injected failure.

No new D1 test, migration, table, trigger, writer, or financial transition was implemented in this audit. Existing CI Success at the current PR head is the repository's reported pipeline result; this note does not imply these newly specified scenarios ran.


## Cloudflare D1 serialization evidence and source-scoped minor-unit candidate — 2026-11-04

### Platform guarantee verified against Cloudflare D1 Worker Binding documentation

The current Cloudflare D1 Database documentation (last updated 2026-09-01) states that `D1Database.batch()` executes each statement sequentially and non-concurrently, and that the batch is a SQL transaction: if a statement fails, the entire batch aborts or rolls back. Cloudflare's D1 limits documentation additionally describes each individual D1 database as inherently single-threaded, processing queries one at a time; concurrent requests are queued and may be rejected as overloaded if the queue fills. This is stronger evidence than a generic assumption about SQLite locking, and it is specific to the deployed D1 service model.

References reviewed: Cloudflare D1 Database, https://developers.cloudflare.com/d1/worker-api/d1-database/ (batch and session methods); Cloudflare D1 Limits, https://developers.cloudflare.com/d1/platform/limits/ (single-threaded database and request queue).

### Candidate enforcement pattern for a future minor-unit reversal source

For each reversal source family, a database `BEFORE INSERT` trigger can validate a candidate row against the immutable source row and calculate the already committed reversal total scoped to that exact source identity, then reject when `existing_total + NEW.amount_minor` exceeds the source's original amount. The trigger must also reject non-INTEGER storage classes, zero/negative values, values above the safe-integer ceiling, wrong source identity, wrong allocation, and any currency/exponent/definition-release mismatch. A unique idempotency key and exact replay readback remain required; an `INSERT OR IGNORE` alone is not proof that a reused key carries the same payload.

Because D1 serializes operations against one database and each trigger check plus insert is one SQL statement, competing inserts should observe a serial order: after the first valid insert commits, the next trigger evaluates against the committed row and rejects an aggregate over-cap. This is a reasoned candidate based on documented D1 execution guarantees, **not yet an SWENETR test result**. It must be demonstrated with two distinct-key concurrent Worker requests, repeated enough to expose scheduling/race mistakes, and final exact source-scoped readback. The test must also prove that the trigger itself rejects direct SQL writes, not only the application endpoint.

The existing 0082–0085 migrations establish exact-safe-integer storage-class checks on selected source/reward tables; 0090 and 0099 extend relevant update bounds; 0103 demonstrates source/allocation-scoped shared-pool SUM caps across the existing referral ledgers. Those are useful precedent, but do not automatically enforce a future reversal table's own source identity, immutable precision provenance, or cumulative cap. A new reversal table needs independent insert and update/delete policy, and the trigger must be installed before any row is admitted.

### TAHAWY arbitrary-precision boundary remains unresolved

The D1 single-threaded and batch guarantees solve execution ordering/atomicity, not arbitrary-precision decimal addition. `amount_tahawy` is canonical decimal TEXT and may exceed signed 64-bit range. SQLite `SUM`, numeric casts, and ordinary integer arithmetic remain unsuitable. A database trigger cannot call the application's JavaScript `BigInt` validator through the normal D1 binding. Therefore D1 serialization alone does **not** make the existing application-only BigInt check safe against direct SQL inserts. A database-enforceable exact decimal accumulator/write boundary must be designed and tested before any partial TAHAWY reversal table or writer is introduced.

### Explicit test gate before implementation

1. Build an isolated Worker/D1 fixture for one bounded minor-unit source and a disposable reversal table/trigger in the test harness only; do not add a production migration yet.
2. Submit two concurrent distinct-idempotency-key requests whose combined total exceeds the source. Exactly one may commit; final sum must equal no more than the source amount.
3. Attempt equivalent direct SQL inserts through the test harness, including fractional REAL, numeric TEXT, zero, negative, unsafe integer, source mismatch, and precision-release mismatch. The database must reject them without invoking application validation.
4. Verify exact-boundary success, one-unit-over rejection, same-key/same-payload replay, same-key/different-payload conflict, and fault injection after the candidate append with atomic rollback or exact readback.
5. Repeat independently for every eligible minor-unit source family; do not generalize one source trigger to another.
6. Keep TAHAWY partial reversal blocked until a distinct exact-decimal database enforcement design passes direct SQL and concurrency tests.

No production migration, table, trigger, reversal writer, financial state transition, reserve release, payout, or FX behavior was changed by this audit. This section records a platform-backed candidate and test gate only.


## Commission-reserve source guard audit — 2026-11-04

Reviewed the exact reserve-related migrations at this PR head: 0014–0017, 0029, 0033, 0040–0041, 0047, 0082, and 0090, plus settlement conversion fail-closed migration 0052.

Verified existing reserve protections:
- New reserve rows must begin in `reserved` state (0015); terminal states are immutable (0014/0040), and unreviewed transition to `reversed` is blocked (0029).
- Allocation/bucket identity is immutable (0033); reason/bucket consistency is guarded (0041); amounts must be positive and exact safe integers on insert/update (0047/0082/0090).
- Existing allocation bucket capacity is enforced with source-scoped `SUM(amount_minor)` checks on reserve insert/update (0016). This is a pool-allocation cap, not a partial-reversal cap; it does not create reversal evidence or prove cumulative compensation against one reserve row.
- Migration 0052 blocks direct insertion of settlement-purpose FX conversions despite the broader purpose enum in 0018. Reporting/comparison conversions remain distinct from settlement.

Implications for implementation order:
1. Commission reserves remain the best first minor-unit candidate because their amounts already have positive safe-integer database guards and each reserve has immutable allocation/bucket identity. However, no source minor-digit or currency-definition release is stored on the reserve/allocation today. The source precision must be added to newly created reserve facts from the authoritative order/allocation snapshot before automated reversal eligibility; legacy rows without proven precision remain blocked.
2. A future reserve-reversal table needs its own FK to the exact reserve, append-only policy, source-scoped idempotency, and a `BEFORE INSERT` cumulative cap against that reserve's immutable original amount. Do not repurpose the existing allocation bucket SUM trigger: its grouping key and invariant are different.
3. The reversal insert trigger must independently enforce integer storage class, positive safe-integer amount, source identity and precision-release equality. Update/delete of reversal facts must be blocked. The direct SQL and concurrent Worker/D1 cases remain mandatory before a production migration.
4. Do not change reserve status as part of appending reversal evidence. The existing no-unreviewed-reversal gate remains intact; any later terminal-state workflow needs separate finance/legal approval.

This is an exact migration-source audit and design refinement only. No source precision columns, reversal table, trigger, writer, tests, payout, reserve release, or financial transition were added or executed.


## Exact order-to-reserve precision propagation audit — 2026-11-04

### Current writer path verified at PR #72 head

1. `createProduct` in `src/lib/api/commerce.functions.ts` converts the submitted major-unit price with a literal exponent `2` and inserts `currency='EGP'`. The product row stores `price_minor` and `currency`, but no `currency_minor_digits` or currency-definition release/version.
2. `placeOrder` reads product `price_minor,currency`, verifies the listing did not change in the guarded stock decrement, and inserts the immutable order facts `unit_price_minor,total_minor,commission_basis_minor,currency`. It does not copy a source exponent or currency-definition version because those fields do not exist in the current order schema/writer.
3. `updateOrderStatus(... fulfilled)` derives the commission from the order's accepted `commission_basis_minor`, then inserts `commission_allocations` with gross/commission/split/rate snapshots and TAHAWY component snapshots. It does not write currency precision/version to the allocation.
4. The same fulfillment batch inserts the referral reserve with only `id,allocation_id,bucket_key,amount_minor,reason`; the reserve has no independent precision provenance. Its currency is later inferred through the allocation join.
5. `loadVerifiedReferralSettlementAttribution` joins reserve → allocation → order and validates identity, currency, split, held state and exact reserve amount. It cannot validate exponent or currency-definition release because none is persisted on those source rows. The immutable settlement attribution snapshot records currency only.

### Schema/guard implications

- `0002_commerce_core.sql` initially defines product/order currency but no precision/version columns. `0009`, `0062`, and `0098` protect arithmetic and commercial order facts, but their immutable field lists currently have no precision/version fields to freeze.
- `0008_commission_order_consistency.sql` binds allocation gross/currency to an accepted order and blocks later order total/currency changes after allocation. It likewise has no precision provenance check.
- `0034/0035` make allocation financial facts immutable, but the guarded field lists must be extended when approved precision fields are introduced. `0083` enforces safe integer minor units only; it does not identify the currency exponent.
- `0016` reserve cap and `0122/0123` referral reclassification conservation operate on integer minor units. They conserve numeric values but cannot prove the major-unit interpretation without the source exponent and definition release.

### Required implementation sequence (not yet implemented)

A. Add the approved currency precision snapshot to the product listing contract, but keep creation EGP-only and source it from the owner-approved immutable registry release; do not call runtime Intl to mint or revise a release.
B. At order creation, copy the product's exact `currency_minor_digits` and `currency_definition_version` into the order in the same atomic batch as stock decrement/order creation. Extend order immutability triggers and idempotent retry/readback to compare both fields. Existing rows lacking them remain visible with an unverified-precision warning and fail closed for precision-dependent financial operations.
C. At fulfillment, copy the order's exact precision snapshot into `commission_allocations` and the reserve source record (or require an exact FK join to the immutable allocation snapshot). Extend allocation immutability, source guards, exact readback, and settlement attribution snapshot validation. Do not use current runtime metadata as a fallback.
D. Only after A–C and migration/Worker/D1 regressions pass should a reserve-specific partial reversal schema be considered. The reversal must reference one immutable reserve and inherit its precision context; direct SQL and concurrent over-cap tests remain required. Do not change reserve status or release funds.

### Activation gate

The user-approved registry governance exists, but no official source dataset/evidence package has been selected and no registry release has been provisioned. Therefore A cannot yet be implemented by inventing a registry row or silently assuming that current EGP/2 metadata is a production-approved release. This audit identifies the exact writer insertion points and the missing schema chain; it does not authorize registry provisioning, new currency activation, FX, financial movement, or production reversal.

Read-only source/schema audit. No code, migration, test, registry seed, reserve, claim, payout, status, or financial record was changed; no tests were run in this documentation step.


## Exact-head CI result and partial-reversal coverage boundary — 2026-11-05

The CircleCI combined status for PR #72 head `30d3d8f1fc725c0012f6651a2f4e490cb1416300` was rechecked and returned **Success**. The exact branch is present in the Worker-build allow-list in `.circleci/config.yml`. The configured verify job includes dependency installation, UI/adaptation checks, lint, typecheck, the complete `bun run test` suite, local D1 migration smoke test, Cloudflare Worker build, server-transport check, and `bun run test:http-rpc-security` for this branch. No GitHub Actions workflow run was returned for this SHA.

This CI success establishes that the configured branch pipeline completed successfully at this exact head. It does **not** establish operational partial-reversal persistence or coverage of its required database invariants:

- `partial-ledger-reversal.ts` remains a pure validator; its unit tests validate exact arithmetic and context matching only.
- The HTTP/RPC security harness creates disposable rpc_test_* tables and D1 triggers for TAHAWY decimal-string cumulative caps and Referral/Association source-lineage rejection. It does exercise direct-SQL cap and source-context guards against the local D1 emulator. It does not create production partial-reversal tables, call a production partial-reversal writer/API, or prove production schema compatibility. Its current partial-compensation fixture does not test actual-writer idempotent replay, concurrent same-key/over-cap requests, or append-plus-source-transition atomicity.
- The local D1 migration smoke test applies migrations and checks selected migration state; it does not seed partial-reversal sources or prove reversal-specific cumulative caps.
- Therefore no CI result currently proves source-specific reversal persistence, direct SQL bypass resistance, or the TAHAWY partial-compensation bridge.

**Next test-design task:** before a production reversal migration, add disposable harness-only source fixtures and prove the first bounded minor-unit source trigger (candidate: commission reserve) under direct SQL, exact-boundary/one-unit-over, same-key exact replay/conflict, distinct-key concurrent over-cap requests, and injected rollback/readback. Then repeat the proof per source family. TAHAWY remains blocked pending an exact decimal database enforcement strategy. This is a test-harness/design task, not permission to create production ledger tables.

No code, schema, migration, reversal row, status, payout, merge or deployment changed in this checkpoint.


## Pure validator unit-identity boundary — 2026-11-05

A focused source review of `partial-ledger-reversal.ts` and its unit tests identified an additional integration requirement:

- The validator compares currency code, `sourceMinorDigits`, and `currencyDefinitionVersion`, and requires every amount string to use the same decimal scale as the original. It does not identify the source ledger family or the unit represented by the amount string.
- This matters because the project has distinct amount domains: integer minor-unit reserve/reward amounts and decimal-free TAHAWY unit amounts. Currency metadata alone does not prove that two coefficients belong to the same ledger unit or source entitlement.
- The current test fixtures intentionally demonstrate both decimal major-unit strings (for example `100.00`) and large integer TAHAWY-unit strings through the same generic validator. These are useful arithmetic tests but do not establish a typed production source contract.

Before any writer is implemented, each source-specific adapter must bind the validator input to a server-resolved source family, exact source-row identity, amount representation/unit, and authoritative amount/context loaded from that source. The caller must not choose or relabel the unit. Prefer source-family-specific adapters/types (or an explicit closed unit discriminator) and reject incompatible amount representations before arithmetic. Preserve separate foreign-keyed reversal tables and source-specific database guards; do not turn the generic helper into a polymorphic persistence API.

This is a static code/test inspection and design clarification only. No code or test was changed or executed; no schema, source record, reversal, payout, reserve release, or financial state changed.


## Referral reward and reserve-reclassification source-unit audit — 2026-11-05

### Verified writer contract

- `referral-settlement-writer.ts` builds tree rewards, transaction-referral rewards, tree path contributions, route-role evidence, Budget Surplus entries, and reserve reclassification rows from the verified held reserve/allocation attribution.
- Every one of these monetary row contracts currently stores `amount_minor` and `currency`, but none stores `source_minor_digits` or `currency_definition_version`. The settlement header and attribution snapshot likewise carry currency without the immutable precision tuple.
- The settlement exact-readback projections compare these same monetary identity/value fields, but cannot compare precision release identity that is not persisted.
- `referral-settlement-sql.ts` exposes a closed server-owned bulk INSERT table/column allow-list. This is a useful identifier boundary, not a source-unit or currency-provenance guard.

### Reversal design consequence

- A reversal of a tree or transaction-referral reward must bind to that exact reward row, not merely to the aggregate reserve or allocation. A reversal of a reserve reclassification must bind to the exact reclassification row and its destination/source relationship; it must not be treated as a second reversal of the reserve itself.
- The source-family/unit discriminator must be resolved by a source-specific adapter from the persisted table contract. Current reward and reclassification rows do not yet persist the approved currency precision release, so they are not eligible for precision-aware reversal until the integrated order → allocation → reserve → settlement → reward/reclassification snapshot contract is implemented.
- The existing settlement conservation checks and reserve reclassification caps remain distinct invariants. A reversal design must not subtract reward reversals from the reserve a second time or allow the same economic amount to be reversed once at reserve level and again at destination level without an explicit conservation bridge.
- The SQL bulk-insert allow-list tests validate identifier/column shape only. They do not establish database-level append-only reversal enforcement, direct-SQL bypass resistance, idempotency, or concurrency caps.

### Status

Static source/schema-contract review only. No migration or schema was changed; no tests were executed; no reward, reclassification, reserve, reversal, payout, or financial status was changed.


## Versioned TAHAWY partial-compensation bridge contract — 2026-11-05

A direct reread of migrations `0072`, `0079`, `0116`, `0117`, and `0119` resolves the shape of the legacy compatibility problem. It does not authorize implementation.

### Exact legacy behavior

- Migration `0072_tahawy_aggregation_book.sql` stores claim and reversal rows in `tahawy_aggregation_book_entries`. A reversal must match its claim across account, route, source type/id, full TAHAWY amount, nullable source amount, currency, minor digits, all FX snapshot fields, and choice-policy version.
- The partial unique index `uq_tahawy_aggregation_single_reversal` permits only one legacy reversal per claim. The reversal-match trigger requires the reversal amount to equal the entire claim amount. These are two independent protections and both must remain intact.
- Migration `0079_tahawy_source_reversal_requires_compensation.sql` currently permits a claimed referral/Association source to become terminal only when a legacy `entry_kind='reversal'` row exists for its claim. It does not inspect any separate partial-compensation ledger.
- Migrations `0116`, `0117`, and `0119` add source reservation, fulfilled-order, and source-minor-amount guards. A bridge must preserve these unrelated guards and the existing source-claim uniqueness/immutability rules.

### Required versioned bridge shape

1. Keep `tahawy_aggregation_book_entries`, its full-equality trigger, and `uq_tahawy_aggregation_single_reversal` unchanged. Do not encode a partial amount as a legacy reversal.
2. Add a separate append-only partial-compensation table with a mandatory FK to exactly one `entry_kind='claim'` row, canonical positive decimal-free TAHAWY integer text, a claim-scoped idempotency key, and immutable creation metadata. Any copied account/source/currency/precision/FX/policy fields must be checked against the referenced claim by database trigger; caller-supplied context is never authoritative.
3. Enforce mutually exclusive compensation paths at the database boundary:
   - reject a partial-compensation insert when that claim already has a legacy full reversal;
   - reject a legacy full-reversal insert when partial-compensation rows already exist for that claim;
   - retain the legacy full reversal's exact-match trigger and unique index.
4. The partial-row INSERT guard must independently compute the exact cumulative amount for that one claim using the recursive decimal-string addition/comparison pattern already present in migration `0078`. Reject malformed/noncanonical values and any cumulative amount above the claim amount. Do not use SQLite `SUM`, integer casts, REAL, or caller-supplied cumulative totals.
5. A separately versioned migration must replace the two existing `0079` terminal-state trigger definitions under their current trigger names (drop/recreate, not an additional trigger that leaves the old guard active). For each claimed source, permit terminal transition only if either:
   - one exact legacy full-reversal row exists; or
   - the partial-compensation rows for that exact claim sum to exactly the claim's `amount_tahawy` under the same exact decimal-string algorithm.
   A partial sum below the claim remains blocked. The database cap must make an over-compensated total impossible. The transition and compensation evidence must be in one atomic transaction.
6. The bridge must preserve source-family scope: referral-tree claims can only guard `referral_tree_rewards`; Association claims can only guard `association_reward_tahawy`. It must not include Association Budget Surplus, referral Budget Surplus, or any other projection as a compensation source.

### Independent blockers and mandatory acceptance tests

The current claim schema stores source currency and minor digits but does not store an immutable currency-definition release ID. The bridge therefore remains blocked until the coordinated precision-provenance contract reaches the claim row and its source entitlement. Do not invent a release ID or backfill one from runtime Intl/ICU.

Before any production migration, a disposable integration harness must execute the real migrations `0072` and `0079` plus the proposed versioned bridge and prove all of the following: legacy exact full reversal still succeeds; legacy partial reversal still fails; partial rows below the claim block terminal transition; exact cumulative partial completion permits the transition once; one-unit over-cap is rejected by direct SQL; a legacy reversal and partial rows cannot coexist for one claim in either insertion order; malformed amount and claim-context mismatch are rejected; same-key exact replay is idempotent while changed-payload replay conflicts; distinct-key concurrent attempts cannot exceed the claim; source-family guards remain separate; and injected failure rolls back both evidence and terminal transition.

The in-memory SQLite prototype is not a production-shaped bridge: its legacy guard is a minimal model and does not execute migrations `0072`/`0079`. Separately, the HTTP/RPC harness now exercises disposable D1 cap and source-lineage triggers, but those fixtures are rpc_test_* objects and do not execute a production partial-reversal writer or source terminal transition. The current CI harness therefore provides useful local D1 trigger evidence, not production writer evidence. Same-key replay/conflict at the actual API boundary, concurrent requests, exact primary readback, append-plus-terminal-transition rollback, and production trust-boundary compatibility remain unproven.

**Disposition:** design-only compatibility contract. No migration, trigger, claim, compensation row, source status, payout, or financial behavior changed.


## D1 exact-decimal trigger prototype — 2026-11-05

### Evidence obtained

The disposable Worker/D1 HTTP harness now contains a test-only schema (not a production migration) for an append-only partial-TAHAWY table, an exact decimal-string totals view, and an `AFTER INSERT` cap trigger. The totals view adds one canonical decimal string to the running total digit by digit using a recursive CTE. Each arithmetic operation is limited to one decimal digit plus a carry; it does not cast a full TAHAWY amount to SQLite INTEGER/REAL and does not use SQLite `SUM` over TAHAWY amounts.

The test seeds a 256-digit claim cap, inserts a 256-digit near-cap partial and a final one-unit partial, reads back the exact 256-digit total, then attempts one more unit through direct SQL. The D1 trigger rejects the over-cap insert and the final readback proves that only the two within-cap rows remain. The same harness commit passed the configured exact-head CircleCI verify job, which includes the Cloudflare Worker build and HTTP/RPC harness.

### What this resolves — and what remains blocked

This is executable evidence that the earlier database-enforcement blocker has at least one viable SQLite/D1 implementation path. It does not establish the production design or authorize a production table, migration, writer, or source-state transition.

Remaining mandatory gates:

1. Repeat direct-SQL tests for malformed/noncanonical values, wrong claim IDs, wrong source families, and immutable claim/source context.
2. Exercise concurrent distinct-key inserts against one claim where their combined amounts exceed the remainder; verify one durable order of execution and no over-cap state. Also test same-key races and exact replay/conflict semantics.
3. Integrate the cap trigger with the exact source-family/beneficiary/status guards and prove the partial evidence table cannot be mixed with the legacy full reversal path.
4. Prove that a source terminal-state transition is allowed only at exact cumulative completion and that the append + transition roll back atomically on any injected failure.
5. Review resource bounds and query cost for large row counts and 256-digit values on the actual Cloudflare D1 service, not only the local emulator.

The test-only table and trigger are created and destroyed with the disposable HTTP harness. No production migration, production table, source entitlement, claim, balance, payout, merge, or deployment was changed. TAHAWY partial compensation remains design/test-only until all remaining gates pass and the implementation plan is reviewed.

### D1 concurrent distinct-key cap prototype — 2026-11-05

- Extended the disposable Worker/D1 HTTP security harness to race two independent Wrangler D1 CLI processes against the same test-only claim, using distinct idempotency keys and partial amounts of 600 against a cap of 1000.
- The harness requires exactly one process to commit and the competing insert to fail specifically with the test cap-trigger error. A local SQLite busy/locked result is not accepted as proof; only that lock result is retried after both contenders settle, after which the database trigger must reject the over-cap insert.
- A final independent read must show exactly one partial row and an exact decimal total of 600. Any other result fails the harness.
- Verified by CircleCI `ci/circleci: verify` on exact head `cb55cf47a33503b35e46192a559d65c4e82844d5` (Success). The branch's CircleCI configuration explicitly runs `bun run build:cloudflare`, `bun run check:server-transport`, and `bun run test:http-rpc-security`; the latter builds the fault-test Worker and executes this harness.
- Scope limitation: this is concurrent-process coverage against Wrangler's local D1/SQLite emulator. It is not a claim of Cloudflare-hosted D1 concurrency behavior, production writer correctness, or Worker transaction atomicity under hosted load.
- Still required: hosted D1 concurrency validation when an authorized disposable remote test database is available; same-key concurrent replay/conflict behavior at the actual writer/API boundary; malformed/noncanonical and wrong-source/beneficiary direct-SQL guards; append-plus-terminal-transition rollback/fault injection for partial compensation; production resource/query-cost review.
- No production schema, migration, writer, endpoint, source status, payout, reserve release, or financial row was changed.

### D1 claim-scoped idempotency uniqueness prototype — 2026-11-05

- Extended the disposable D1 harness to reject a duplicate `(claim_id, idempotency_key)` pair for both an identical amount and a changed amount, while preserving the first committed row.
- Verified that the same key can be used on a different test claim, matching the test fixture's claim-scoped unique constraint.
- CircleCI `ci/circleci: verify` passed on exact head `65634f03334d5d22ef1007965a7b56640dc05c34`.
- Important schema distinction: the existing production `tahawy_aggregation_book_entries` migration (0072) currently declares `idempotency_key TEXT NOT NULL UNIQUE` globally. The new disposable partial-row fixture uses `UNIQUE(claim_id,idempotency_key)`. This test proves only the fixture's database constraint; it does not authorize changing production key scope. Before production schema work, the architecture must explicitly decide whether partial-row keys are globally unique, claim-scoped, or share a single namespace with legacy book entries.
- This is not API-level idempotent replay: a duplicate direct SQL insert is rejected, not answered with the original committed result. Exact replay response, changed-payload conflict response, and concurrent same-key behavior must be implemented and tested at the eventual authorized Worker writer boundary.
- No production migration, table, writer, endpoint, payout, source transition, or financial record was changed.


## 2026-11-05 — Production source-schema alignment for the bridge harness

- Corrected the disposable source fixtures to match the relevant production columns rather than inventing precision fields. Migration `0064` defines `referral_tree_rewards` with `beneficiary_user_id`, `amount_minor`, `currency`, and `status`; migration `0071` adds `amount_tahawy`. The production table does not persist `minor_digits`.
- Migration `0069` defines `association_reward_tahawy` with the TAHAWY amount, currency, merchant, allocation/order identity, and status; it does not contain `amount_minor` or `minor_digits`. The existing aggregation-choice handler obtains Association source minor units from the linked `association_pool_rewards` row by order, allocation, merchant, and currency. The test-only source guard now mirrors that linkage.
- Strengthened the test-only source guard to compare Referral claim TAHAWY amount, source minor amount, currency, beneficiary, and held status to the exact reward row. Association checks compare claim TAHAWY amount and beneficiary to the TAHAWY reward, and source minor amount/currency/status to its linked held pool reward.
- Removed false test assertions that treated source `minor_digits` as persisted production evidence. The source fixtures now explicitly assert that neither source table contains a `minor_digits` column.
- **Remaining precision blocker:** the claim still stores `source_minor_digits` resolved at choice time by runtime `Intl`; the actual source reward and pool schemas do not carry a currency-definition release ID or immutable precision snapshot. The test-only bridge therefore cannot validate precision provenance. No runtime-derived or guessed version may be written into historical claims. A coordinated registry/source snapshot design is still required before any production partial-compensation schema or writer.
- Static schema/source alignment and authored test changes only. The new exact-head CircleCI run was pending at `067514b603f3722e980d356d87d783f0fd8f4e7d` when checked; no test result is claimed here. No production migration, API writer, source transition, payout, reserve release, merge, deployment, or money movement occurred.
## Runtime integration boundary audit — 2026-11-05

The exact PR #72 source currently contains src/lib/commerce/partial-ledger-reversal.ts, which is a pure BigInt validation helper. It validates canonical decimal amounts, cumulative reversal caps, currency, minor digits, and currency-definition version. Its own contract explicitly leaves persistence, authorization, source validation, idempotency, serialization, and atomicity to a database writer.

The PR does not yet provide a production partial-ledger-reversal writer or production migration for the proposed partial-reversal evidence family. The SQLite prototype test uses an isolated fixture schema; it demonstrates intended trigger and transaction semantics but does not prove production schema compatibility or a deployed D1 writer. The separate TAHAWY bridge tests likewise use a disposable schema/guard bridge and must not be represented as production partial-reversal execution.

The production legacy aggregation book remains governed by migrations 0072/0079/0152: one legacy full reversal per claim, exact full-claim snapshot matching, and source terminal-state protection. Partial compensation rows in the prototype do not change those production constraints. The current production source tables also lack immutable source-time currency-definition release provenance, so the pure helper's currencyDefinitionVersion input cannot yet be populated authoritatively for historical or current source rewards.

**Gate before implementation:** approve a coordinated source/claim precision tuple design; define production table and key-scope semantics; implement a serialized D1 writer with exact replay/changed-payload conflict handling; enforce source identity, beneficiary, held state, currency tuple, cumulative cap, append-only evidence, and source terminal transition in one atomic operation; then validate Worker/D1 behavior and recovery on the production-shaped schema. No partial reversal, claim mutation, payout, or source terminal transition is authorized by this audit.

This section records a static implementation-boundary review only. No production code, migration, financial row, or source status changed.


## PR #72 implementation-surface verification — 2026-11-05 19:13Z

An exact-head repository tree inspection at `f2a63d27ba50fa4f804aaec4804c823ae31f27db` found only the following partial-reversal artifacts:

- `src/lib/commerce/partial-ledger-reversal.ts`: pure exact-decimal validation helper.
- `tests/partial-ledger-reversal.test.ts`: unit tests for arithmetic, scale/context checks, definition-version equality, canonical formatting, and bounded BigInt parsing.
- `tests/partial-ledger-reversal-sqlite-prototype.test.ts`: isolated SQLite prototype schema/triggers and direct-SQL guard tests.
- `docs/TAHAWY-PARTIAL-REVERSAL-DECIMAL-GUARD-PROTOTYPE.md` and this design document.

No production partial-reversal migration, production partial-reversal table, or application writer is present in the tracked tree at this head. The SQLite prototype's `reversal_sources` table is a test-owned synthetic schema; it is not a production ledger table and does not establish FK lineage to `commission_reserves`, `referral_tree_rewards`, `transaction_referral_rewards`, `association_pool_rewards`, `association_reward_tahawy`, or `tahawy_aggregation_book_entries`.

### What the existing artifacts establish

1. The pure helper validates positive canonical decimal strings, common amount scale, currency code, source minor-digit context, currency-definition version, and cumulative arithmetic using BigInt.
2. The SQLite prototype validates source-context equality, held-source state, canonical TAHAWY integer strings, cumulative cap, source-scoped idempotency conflict, and append-only rows inside its own synthetic schema.
3. Neither artifact resolves the real source row from an authenticated source-family discriminator and source ID, checks real beneficiary/account and order/allocation ancestry, or proves that source and compensation writes serialize under Cloudflare D1.
4. The helper accepts caller-supplied original/prior/candidate objects; its own module comment correctly requires the future persistence writer to load authoritative rows and atomically enforce the same constraints. It must not be exposed as an authorization endpoint or treated as persistence evidence.
5. The prototype does not prove production FK isolation between source families, real source-state transition guards, transaction rollback after D1 acknowledgement loss, or authoritative-primary readback.

### Source-family implementation gate

Before any production writer is proposed, create a separate source-family contract matrix covering each source table's primary key, beneficiary owner, original amount/unit, currency, precision/provenance tuple, eligible source states, existing reversal semantics, foreign-key parent, and downstream effects. The writer must be typed per source family (or use a rigorously discriminated dispatch whose SQL still enforces source-specific FKs); a generic `source_id` string without enforceable family lineage is insufficient.

Implementation sequence remains: (i) settle currency precision provenance for newly written source facts and mark legacy unknowns honestly; (ii) add source-specific append-only schema with immutable facts and database guards; (iii) implement one source-family writer at a time with serialized read/validate/append and idempotency; (iv) prove D1/Worker concurrency, retries, commit-then-lost-ack, and authoritative readback; (v) independent finance/legal approval before any state transition or activation.

**Verification disposition:** source-tree inspection and static reading only. The exact-head `ci/circleci: verify` status is `success` for this SHA, but that does not add production reversal persistence or production-writer D1 concurrency proof. The later exact-decimal and concurrent-insert prototypes documented below provide test-only local D1 evidence, not production writer/API semantics. No tests were executed locally in this review. No production migration, runtime writer, database, ledger, payout, reversal, reserve, or balance was changed. PR #72 remains Draft and unmerged.


## Source-family ledger and legacy TAHAWY reversal cross-check — 2026-11-05 19:16Z

A targeted static read of the current fulfillment writer and migrations 0005, 0031, 0064, 0068, 0069, 0072, and 0122 establishes the following source-family boundaries. This is a schema/source-text review, not a database replay.

| Source family | Production source facts / linkage | Existing reversal boundary | Partial-reversal readiness |
|---|---|---|---|
| Commission allocation | Unique per order; gross, commission, currency, split components, rate version and split version; linked to order | Status includes `reversed`; financial facts immutable and deletion blocked | No append-only partial-reversal child evidence or source-specific writer identified |
| Commission reserve | Allocation FK, bucket, amount, reason, status; unique by allocation/bucket/reason | Status includes `reversed`; immutable facts and deletion blocked | No partial amount / cumulative compensation evidence |
| Referral tree reward | Allocation + order + beneficiary + child + depth + amount + currency + ancestry evidence | Status includes `reversed`; immutable facts and deletion blocked | No partial-reversal child evidence |
| Transaction referral reward | Allocation + order + beneficiary merchant + referred-to merchant + amount + currency + eligibility evidence | Status includes `reversed`; immutable facts and deletion blocked | No partial-reversal child evidence |
| Association minor-unit reward | Allocation + order + merchant + matched product + amount + currency + eligibility snapshot | Status includes `reversed`; immutable facts and deletion blocked | No partial-reversal child evidence |
| Commission component TAHAWY accrual | Allocation + order + component key + canonical integer-string TAHAWY + currency + split rule version | Status includes `reversed`; immutable facts and deletion blocked | No partial-reversal child evidence; arbitrary precision stored as text |
| Association TAHAWY reward | Allocation + order + merchant + matched product + TAHAWY amount + currency + split version | Status includes `reversed`; immutable facts and deletion blocked | No partial-reversal child evidence |
| TAHAWY Budget Surplus | Allocation + component + TAHAWY amount + currency + reason + idempotency | Append-only, no delete; no generic reversal child in the inspected migration | Separate reviewed compensation semantics required |
| Minor-unit Budget Surplus | Allocation + bucket + amount + currency + reason + idempotency (writer evidence) | Existing ledger is separate from TAHAWY surplus | Must be treated as its own source family; do not infer TAHAWY equivalence |
| Referral reserve reclassification / settlement | Settlement → allocation/order/reserve; destination rows point to held reward or surplus records; commit guard reconciles exact reserve consumption | Committed settlement facts immutable; reclassification rows immutable/no-delete | Partial compensation must preserve original committed settlement and append source-specific compensating evidence |
| TAHAWY aggregation claim | Source entitlement type + source entitlement ID + account + route + amount + source amount/currency/minor digits + optional FX snapshot | Migration 0072 allows exactly one reversal per claim; reversal must match the entire original claim snapshot and amount exactly | **Full reversal only.** The unique one-reversal index and exact-amount trigger cannot express multiple partial reversals |

### Confirmed implementation consequences

- Existing `reversed` status values are terminal-state vocabulary, not proof of a partial-reversal ledger. The inspected source tables protect their financial facts and generally prohibit deletion; changing a status alone would erase the amount-level compensation history required for audit.
- Migration 0072's aggregation-book reversal is explicitly a full exact compensation. A partial TAHAWY claim compensation cannot be introduced by relaxing its equality trigger or dropping the single-reversal uniqueness rule in isolation; that would alter legacy behavior and require a separately versioned, source-compatible design.
- The fulfillment path in `src/lib/api/commerce.functions.ts` currently calls `calculateCurrentCommissionFee` (250bp), `calculateFixedCommissionComponents` (50/20/20/10), and `calculateCurrentCommissionTahawy` (2.5% in exact TAHAWY), then persists the rate/split snapshots and four component accruals in the fulfillment batch.
- The old `calculateCommissionAllocation` (1%, 50/40/10) and `calculateCommissionTahawy` (1%) helpers remain in source for historical compatibility tests. A repository-wide exact-symbol scan of the 572 TypeScript/TSX/JavaScript/MJS code files at parent commit `c6bb881d` found no production call site for either helper; the live fulfillment call site uses the current 250bp fee and fixed 50/20/20/10 helpers. Preserve legacy historical snapshots and compatibility tests, but never call the old helpers for new orders. Their deprecation boundary must remain explicit.
- The current aggregation book stores `source_minor_digits` at claim time, while the source reward rows do not persist a source-time currency-definition release and exponent. That is still a hard blocker for precision-safe partial compensation, including on otherwise eligible held rewards.

### Required source-family contract fields

Before a production writer is implemented for any row above, its contract must identify: exact table and primary key; parent FK chain; authenticated beneficiary/account; amount representation and scale; source currency and immutable precision-release tuple; eligible source state; prior compensation query; cumulative cap; idempotency scope; terminal-state transition; and every downstream projection/claim/FX effect. Each family must have its own enforceable source FK and DB guard. A generic polymorphic source identifier is not sufficient.

**Disposition:** static source and migration review only. No runtime helper, migration, source status, TAHAWY claim, financial amount, payout, merge, or deployment changed. No tests were run in this pass.


## 2026-11-05 exact-head CI and helper-reference follow-up

- Repository code inventory at parent commit `c6bb881d` contained 572 TypeScript/TSX/JavaScript/MJS files: 273 outside `packages/` and 299 under `packages/`. Exact-symbol scans covered both sets for `calculateCommissionAllocation`, `calculateCommissionTahawy`, their 1% basis constants, and legacy rule-version identifiers. The only remaining legacy helper usage is its own compatibility implementation and historical test coverage; the production fulfillment call site uses `calculateCurrentCommissionFee`, `calculateFixedCommissionComponents`, and `calculateCurrentCommissionTahawy`.
- The scan exposed a stale static assertion in `tests/commerce-security.test.ts`: it required the current fulfillment handler to contain `calculateCommissionAllocation(order.commission_basis_minor)`, despite the handler already using the approved 250bp path. Commit `3db5ed1abf0bb71d1197dd528cb2c45827ed7629` corrected the test to assert the current fee, fixed component split, and current TAHAWY calculation instead. No production accounting logic was changed by this correction.
- GitHub's exact-commit status for `3db5ed1abf0bb71d1197dd528cb2c45827ed7629` reports `ci/circleci: verify = success`. The branch is in the CircleCI Worker/D1 allow-list; the checked-in config declares the full `bun run test`, local D1 migration smoke test, Cloudflare Worker build, server-transport check, and `test:http-rpc-security` step. The job's private detailed log page still requires CircleCI authentication, so this checkpoint records the status API result and checked-in workflow contract, not an independently inspected step-by-step log.
- The existing Worker/D1 integration script includes both referral-settlement writer tests and separate disposable `rpc_test_*` partial-compensation prototypes. The latter cover exact 256-digit decimal-string accumulation, direct-SQL over-cap rejection, Referral/Association source-lineage guards, a concurrent distinct-key over-cap race (one accepted row and one cap-trigger rejection), claim-scoped idempotency uniqueness, and a separate product→order→allocation currency-tuple prototype. These are local D1/SQLite test fixtures, not production ledger tables or a production partial-reversal writer.
- Partial reversal remains design/prototype only: `validatePartialLedgerReversal` is a pure BigInt validator; `tests/partial-ledger-reversal-sqlite-prototype.test.ts` uses a synthetic SQLite schema; and `scripts/test-http-rpc-security.mjs` contains the disposable D1 prototypes described above. No production partial-reversal table or writer exists. The D1 prototypes do **not** establish API-level exact replay responses or changed-payload conflict handling, same-key concurrent API replay, commit-then-lost-ack recovery, source terminal-state transition/rollback, hosted D1 concurrency, or production source-time currency-definition provenance. The source-time currency precision-definition release is still missing from eligible source rows.

**Disposition:** the stale commission test contract is corrected and exact-head CI status is green. Do not infer production partial-reversal readiness from the existing referral-settlement D1 tests. Continue with source-family precision provenance and a D1-enforceable partial-reversal write boundary before proposing any production migration or writer.


## Cloudflare D1 write-boundary capability check — 2026-11-05

Official platform documentation was checked before choosing a persistence design:

- Cloudflare D1 `batch()` executes the statements in one batch sequentially and non-concurrently; the batch is transactional, and a failed statement aborts/rolls back the sequence: https://developers.cloudflare.com/d1/worker-api/d1-database/ (retrieved 2026-11-05; page last updated 2026-06-22).
- D1 `withSession("first-primary")` directs the first query to the primary and maintains sequential consistency for subsequent queries in that session: https://developers.cloudflare.com/d1/best-practices/read-replication/.
- SQLite triggers are row-level; `BEFORE`/ `AFTER` triggers can validate and maintain source-specific guard rows, while `RAISE(ABORT,...)` can reject a write. SQLite does not support statement-level triggers: https://www.sqlite.org/lang_createtrigger.html.
- The documented D1 Worker binding API exposes prepared statements, batches, sessions, and execution methods; it does not document a Worker-side API for registering arbitrary SQLite application-defined functions. Do not design the production guard around a custom BigInt SQL function unless Cloudflare explicitly documents and supports such a capability.

**Design consequence:** a future source-specific reversal writer can be structured around a `first-primary` session and one atomic D1 batch containing source identity/context checks, append-only reversal evidence, source-scoped cumulative-cap state, audit evidence, and a final commit guard. The existing referral-settlement writer demonstrates this general D1 session/batch/readback pattern, but its implementation and tests do not automatically prove a new reversal writer safe.

**Still mandatory before implementation:** prove that competing requests for the same source cannot both pass the cumulative-cap check; direct SQL inserts must be rejected by source-specific database guards; exact same-key replay must read back the original committed row; changed-payload replay must conflict; commit-then-lost-ack must be resolved by exact primary readback; and every source family must preserve its immutable currency-definition tuple. A D1 batch's documented sequential execution applies within that batch and is not, by itself, evidence that a read performed before a separate batch is protected against a concurrent request.

No custom function, trigger, migration, production writer, or financial operation was created in this capability review. The design remains gated on executable local Worker/D1 tests and the missing source-time precision provenance.


## 2026-11-06 — release-version mismatch test status

The existing pure-validator and isolated SQLite-prototype tests both reject a same-currency/same-exponent but different-definition-version reversal (`EGP / 2 / egp-v2` against `EGP / 2 / egp-v1`). CircleCI reports success for exact PR #72 head `af972c6086653528f5c2c079b98fd827e00b0d51`, and the configured full Bun suite includes both test files. This is CI evidence for the validator and synthetic prototype only. The production aggregation/source schema still lacks the immutable source-time currency-definition release ID, and the PR still has no production partial-reversal table or writer. Do not count the test-only schema as production persistence or enable partial compensation.

## 2026-11-08 — reconcile historical D1 partial-compensation coverage statements

The current branch's `scripts/test-http-rpc-security.mjs` was reread directly. It contains disposable `rpc_test_*` D1 fixtures for:

- exact decimal-string accumulation up to a 256-digit TAHAWY claim cap, with direct-SQL one-unit-over rejection and post-rejection readback;
- Referral and Association source-lineage validation against test-only source tables;
- two independent Wrangler/D1 processes racing distinct keys against one claim, with exactly one 600-unit insert accepted under a 1,000-unit cap and the competing insert rejected by the exact-decimal trigger;
- claim-scoped idempotency uniqueness (duplicate direct-SQL inserts are rejected; the same key remains available on another claim); and
- a separate immutable currency-definition/product/order/allocation tuple propagation prototype.

These tests are meaningful **local D1 trigger prototypes** and supersede earlier statements in this document that said no D1 partial-compensation concurrency or direct-SQL cap scenario existed. They do not create production ledger tables or a production reversal writer. The database uniqueness test is not an API replay contract: the eventual writer must return the original committed row for exact replay and conflict on changed payload. Hosted D1 behavior, production source-family FK/guard integration, commit-then-lost-ack recovery, terminal-state bridge/rollback, and authoritative source-time precision provenance remain unproven.

Exact branch head before this documentation correction: `d0e89adf34655af43d5c3da8377d96028d4246eb`; CircleCI `ci/circleci: verify` = **Success** on that exact SHA. The checked-in workflow includes the Worker/D1 harness. This documentation update itself requires a new exact-head status check. No production code, migration, table, source status, claim, ledger, payout, reserve, deployment, or merge changed.

## 2026-11-08 — test-only D1 source guard hardening and deterministic idempotency checks

- The disposable D1 source guard now rejects a partial row when **no claim-source context exists**, not only when an existing context is mismatched. A dedicated direct-SQL negative case proves the missing-context path is rejected.
- Added test-only immutable update/delete triggers for the original claim cap, appended partial-compensation rows, and claim-source context. Direct-SQL tests attempt to mutate/delete each protected fact and require the specific trigger rejection.
- Positive 256-digit-cap, concurrent-race, and idempotency fixtures now seed matching held Referral source rows and immutable claim-source context. The missing-context negative fixture deliberately has no context.
- The distinct-key race reads back the actual winning idempotency key instead of assuming which concurrent process wins. Claim-scoped idempotency uniqueness is tested on a separate below-cap claim: exact-payload and changed-payload duplicate inserts are rejected while still below the cumulative cap, and the same key is accepted for a different claim. This prevents a cap-trigger rejection from masquerading as an idempotency result.
- Exact code/test head: `88560474e16351149c93eb991cb4b2f81b357167`; CircleCI `ci/circleci: verify` = **Success** for that exact SHA. The test changes are in the disposable local D1 harness only.
- These checks strengthen the local prototype; they do not establish production source-family FK integration, API-level exact replay response, changed-payload conflict response, same-key concurrent API replay, hosted D1 behavior, commit-then-lost-ack recovery, source terminal-state transition/rollback, or immutable source-time currency-definition provenance. No production partial-reversal table or writer exists.
- No production schema, source row, claim, ledger, payout, reserve, currency registry, deployment, or merge changed.

## 2026-11-08 — source-context fail-closed and fixture immutability follow-up

- Tightened the D1 test-only `BEFORE INSERT` source guard so a partial row is rejected if no valid Referral or Association source/context join exists. The explicit missing-context test now proves the absent-context case fails closed.
- The positive 256-digit cap, distinct-key race, and idempotency fixtures seed valid held Referral sources and matching immutable source-context snapshots; the missing-context case remains deliberately unseeded.
- Added direct-SQL update/delete guards and negative assertions for the claim cap, partial-compensation facts, claim-source context, Referral source facts, Association TAHAWY source facts, and Association pool source facts. The wrong Association pool-link case is now represented by mismatched immutable source/pool rows instead of mutating a source after seeding.
- The idempotency uniqueness test is isolated on a separate below-cap claim. It verifies exact-payload and changed-payload duplicate inserts are rejected while the cumulative total remains far below the cap, and that the same key is accepted on another claim. The distinct-key race's actual winning key is read back dynamically.
- Exact code/test head: `403078fa924f28f00b0dfb7b35c52f7100cb202c`; CircleCI `ci/circleci: verify` = **Success** for that exact SHA.
- Scope remains disposable local D1 only. This does not create production tables/writers, API replay semantics, hosted D1 proof, commit-then-lost-ack recovery, source terminal-state transition/rollback, or authoritative source-time precision provenance. No production or financial data changed.

## 2026-11-08 — direct SQL REPLACE conflict-path hardening

SQLite's `INSERT OR REPLACE` conflict mode can otherwise turn an apparent append-only table into a delete-and-insert path. The disposable D1 prototype now adds duplicate-detecting `BEFORE INSERT` guards and direct SQL rejection cases for replacement attempts against the claim cap, partial-compensation rows, claim-source context, Referral source facts, Association TAHAWY source facts, and Association pool source facts. The existing update/delete guards remain in place. The partial-row guard checks both primary-key reuse and reuse of the same `(claim_id,idempotency_key)` pair.

Exact code/test head: `3fb53b417c48b26d83fc1b157c67334ca7cd8c82`; CircleCI `ci/circleci: verify` = **Success** for that exact SHA. This is local D1 prototype evidence only; it does not create production schema or establish hosted D1/production writer behavior.


## 2026-11-08 — writer contract and status-transition boundary refinement

### Reuse of existing D1 settlement primitives

The referral settlement implementation was inspected as a pattern. It demonstrates a useful sequence: derive expected facts from authoritative rows; use a deterministic allocation-scoped identity; execute an ordered atomic batch through a `first-primary` session; read back the complete committed result; and resolve a lost batch acknowledgement only when exact persisted facts prove the commit. Its SQLite adapter tests rollback when the final audit insert fails and recovery when the batch commits but its acknowledgement is lost.

This is not a drop-in reversal writer. `executeD1BatchWithReadback` is only an acknowledgement/readback wrapper; it does not provide a primary session, source serialization, idempotency semantics, or proof that a caller's readback is complete. `executeReferralSettlementAtomicBatch` is settlement-specific and trusts its caller-provided readback callback. A reversal writer must own its own typed source contract and full persisted-identity comparison.

### Required writer phases for a future source-specific implementation

1. Open one `first-primary` session and resolve the exact typed source row, its immutable amount/context, its allowed state, and all prior compensation facts.
2. Canonicalize the candidate payload. Resolve same-key exact replay to the existing row; reject same-key changed payload. Never use caller-supplied source amount, currency, precision, or release ID as authority.
3. Enforce remaining-capacity under a database-enforced serialized write boundary. A distinct key is not a separate entitlement or additional cap.
4. Append one immutable compensation fact and its audit evidence in one D1 atomic batch. Partial completion leaves source status unchanged.
5. Only if the cumulative compensation equals the source amount exactly, and a separately authorized policy permits it, may the same atomic batch perform the corresponding source terminal transition. Over-compensation, incomplete compensation, missing context, wrong source family, or unknown status must abort.
6. After a successful acknowledgement, read back source identity/state, every compensation row, exact cumulative amount, idempotency identity, and audit fact. After an ambiguous acknowledgement, perform the same complete readback on the same primary-backed session; report success only if the exact committed operation is proven.

The exact-decimal TAHAWY prototype proves that a test-only D1 trigger can enforce cumulative string arithmetic and a distinct-key cap race in a disposable schema. It does not yet prove production table integration, application-writer replay responses, same-key concurrent API behavior, hosted D1 semantics, or the final source-transition batch contract. Do not replace this gap with an application-only BigInt check.

### Existing component-accrual status gap

Migration 0068 defines `commission_component_accruals.status` as `held | eligible | payable | paid | reversed`, freezes financial identity columns, and blocks deletion. Migration 0086 makes `reversed` terminal after entry. Migration 0091 blocks transitions into `eligible`, `payable`, and `paid` while payout remains disabled. None of these migrations requires compensation evidence before the first transition to `reversed`. The gap is limited to the status guard for this projection ledger; `commission_component_accruals` is not an independent beneficiary earning and must not be added as a second reversal source. Any future guard must reconcile the accrual against its immutable allocation component and the authoritative beneficiary/source reversal, avoiding double compensation.

Migration 0079's existing full-compensation requirement protects only claimed `referral_tree_rewards` (cancelled/reversed) and `association_reward_tahawy` (reversed). It does not cover component accruals. Migration 0152's exact-held-beneficiary claim guard is a separate concern and does not extend 0079 to component accruals.

### Actor audit boundary

Migration 0143 requires a settlement audit fact tied to the settlement/order/allocation while the settlement is preparing, requires matching actor/action evidence at commit, and freezes audit rows. Application-level authorization currently checks merchant role and ownership. The trigger-level relationship does not independently prove that the actor is the owning merchant. This remains defense-in-depth hardening only; no trigger is proposed until the actual actor-role and ownership schema is mapped and migration ordering is reviewed.

### Precision provenance remains a hard block

The legacy 0072 claim row stores source currency and minor digits, but the authoritative Referral and Association source rows do not provide the approved immutable currency-definition release tuple needed for a source-time proof. The test-only bridge source guard compares available source amount/currency and beneficiary context; test fixtures must not be treated as proof that production source precision/release identity exists. The source definition version cannot be inferred from current Intl/ICU or supplied by the reversal request. Keep legacy unknown provenance unknown and block automated production reversal where the required tuple cannot be proven.

**Disposition:** design refinement and static source/migration review only. No production schema, migration, writer, source status, claim, compensation, payout, reserve, balance, deployment, or merge changed. Existing prototype/test definitions were inspected; no local test execution is claimed. All terminal-state bridge activation remains separately gated by exact D1 integration tests and finance/legal approval.


## 2026-11-08 — financial status-transition inventory (migration-level)

This inventory distinguishes status vocabulary from permitted transitions. A status enum containing `reversed` or `cancelled` does not mean that the transition is currently authorized.

| Ledger/source | Terminal vocabulary | Direct SQL transition protection found | Current disposition / gap |
|---|---|---|---|
| `commission_allocations` | cancelled, reversed | 0044 freezes terminal rows; 0045 blocks terminal initial insert; 0046 blocks first cancellation/reversal transition. 0053/0058 block payable/paid. | Fail-closed for cancellation/reversal and payout. No approved allocation reversal workflow. |
| `commission_reserves` | released, reversed | 0014/0040 freeze terminal states; 0029 blocks first reversal; 0051 blocks first release. | Fail-closed; reclassification in 0122 is a separate controlled reserve-to-held-destination workflow, not a reserve reversal or release. |
| `association_pool_rewards` | cancelled, reversed, released, payable, paid | 0038 freezes cancelled/reversed; 0039 blocks first cancelled/reversed transition and terminal insert; 0051 blocks release and direct released insert; 0053/0058 block payable/paid. | Fail-closed. No approved cancellation/reversal/payout writer. |
| `referral_tree_rewards` | cancelled, reversed, eligible, payable, paid | 0066 blocks eligible/payable/paid insert and update; 0079 requires exact legacy TAHAWY full-compensation claim reversal before first cancelled/reversed update; 0080 freezes terminal states; 0130/0132 constrain financial reclassification/identity. | Update path to cancelled/reversed is guarded when a matching claim exists. Review still required for direct terminal-state INSERT: payout insert guard does not itself reject cancelled/reversed, and 0079 is UPDATE-only. |
| `transaction_referral_rewards` | cancelled, reversed, eligible, payable, paid | 0066 blocks eligible/payable/paid insert/update; 0086 freezes cancelled/reversed after entry; 0130/0132 constrain reclassification/identity. | No equivalent 0079 compensation-before-terminal trigger was found for this source. Direct transition/terminal INSERT must remain blocked until a dedicated reviewed workflow exists; verify actual status-writer call sites before any change. |
| `association_reward_tahawy` | reversed, eligible, payable, paid | 0069 blocks eligible/payable/paid insert/update; 0079 requires exact legacy TAHAWY full-compensation claim before first reversed UPDATE; 0080 freezes reversed. | Update reversal has legacy full-compensation gate. Review direct reversed INSERT separately: payout insert guard does not reject reversed, and 0079 is UPDATE-only. |
| `commission_component_accruals` | reversed, eligible, payable, paid | 0068 freezes financial facts/no-delete; 0086 freezes status only after reversed; 0091 blocks eligible/payable/paid insert/update. | **Open guard gap:** no compensation-evidence requirement before first reversed UPDATE, and no terminal-insert guard for reversed was identified. It is an allocation-component projection, not an independent beneficiary reversal source. |
| `tahawy_aggregation_book_entries` | claim / full reversal entry kinds | 0072 enforces one exact full reversal per claim, unique compensation target, immutable book facts and full context equality; 0079 checks this legacy row before source status changes. | Full compensation only. Partial claim compensation cannot weaken or replace this path; the production partial table/writer and bridge do not exist. |
| `commission_referral_settlements` | preparing, committed | 0122 validates source reserve and destinations; commit guard proves complete conserved held destinations; post-commit facts immutable/no-delete. | Settlement commit is not an earning reversal. A correction requires separate source-specific compensation evidence; do not mutate committed settlement facts. |
| `commission_reserve_reclassifications` | append-only facts | 0122 validates each row against preparing settlement, source reserve, component caps and destination identity; UPDATE/DELETE blocked. | Evidence of reclassification only; never a second reversal source or a reason to debit both reserve and destination. |
| `referral_tree_edges` | held, verified, rejected, reversed | 0066 makes ancestry facts immutable/no-delete; no financial compensation ledger is defined here. | Referral relationship/verification state is not an earning; do not include in financial reversal scope without separate policy. |
| Budget Surplus ledgers | append-only entries | 0063 and 0068 freeze entries and block deletion; caps/conservation triggers constrain inserts. | Owner-ledger destinations, not beneficiary earnings. Any correction needs a separate owner-ledger policy, not beneficiary reversal. |

### Additional direct-insert and writer inventory findings

- The payout guards in 0066/0069/0091 reject payout-oriented statuses on INSERT, but those conditions do not reject every terminal state. For Referral Tree, Association TAHAWY, and component accruals, the inspected terminal compensation guards are UPDATE-only or absent. A future hardening migration must close both initial terminal INSERT and first terminal UPDATE paths without breaking historical backfills; first establish whether any migration/backfill intentionally inserts terminal facts.
- Migration 0039 is stronger for minor-unit Association rewards: it rejects both direct terminal INSERT and first terminal UPDATE. Migration 0045 similarly blocks terminal allocation INSERT, while 0046 blocks terminal allocation UPDATE.
- The source reward rows' no-delete/financial-fact immutability and allocation caps do not by themselves establish compensation proof. Conversely, an UPDATE-only status trigger cannot prevent a terminal row being inserted in that state unless a separate INSERT guard exists.
- No production reversal writer or payout/release workflow is authorized by this inventory. Search results and migration inspection must be reconciled against all application status-update call sites and test fixtures before a migration is proposed.

**Disposition:** migration/source-level static inventory only. No local tests were run for this pass. No source status, ledger row, compensation fact, payout, reserve release, balance, production migration, deployment, or merge changed.


## 2026-11-08 — application writer cross-check

The primary commerce server function `updateOrderStatus` was inspected at this branch head:

- Order cancellation is accepted only from `pending` or `accepted`, through a `first-primary` session and one atomic batch that changes the order status, restores stock once, writes the cancellation event, and inserts a fail-closed sentinel if the exact cancellation event is absent. It also sets the legacy `orders.commission_status='cancelled'` only when a referral code exists. That legacy order field is not a commission allocation/reward/reserve reversal row.
- Migration 0012 prevents cancellation of an order that already has a commission allocation. The fulfillment path creates the commission allocation while the order is still accepted, then fulfills the order in the same batch. Therefore the inspected application cancellation path does not reverse a fulfilled order's financial allocation.
- Fulfillment creates the commission component accruals in `held` state and routes referral reserve settlement through `settleHeldReferralReserve`; settlement commits reserve reclassification to held destinations and explicitly does not pay out. The settlement writer's only observed status mutation in this path is its own `preparing -> committed` header transition.
- The inspected commerce API contains no production call path that updates the financial source ledgers to `reversed` or `cancelled`. This is a bounded inspection of the primary commerce server function and settlement writer, not a proof that no other module, admin tool, migration, or future caller can do so. The SQL guards remain the direct-SQL authority.

**Disposition:** application call-site cross-check only; no tests executed locally. No order, allocation, reward, reserve, accrual, claim, payout, balance, schema, or runtime code changed.


## 2026-11-08 — repository API surface and regression-test matrix

### Bounded application write-surface result

The recursive source tree exposes only two files under `src/lib/api`: `commerce.functions.ts` and `example.functions.ts`. The financial writer modules reviewed (`commission-allocation.ts`, `tahawy-aggregation.ts`, `referral-settlement-writer.ts`, and `referral-settlement-sql.ts`) contain no direct `reversed/cancelled/released/paid/payable/eligible` status assignment or direct UPDATE of the audited financial source tables. The commerce API's relevant financial writes create allocation in `pending`, component accruals in `held`, reserves in held-for-review state, Association reward rows in `held`, and TAHAWY aggregation `claim` entries. Its cancellation endpoint changes the order's separate legacy `commission_status` field only when referral_code exists; it does not update the commission allocation/reward/reserve ledgers.

This narrows the current production application surface: no source-ledger reversal writer was found in the exposed API modules reviewed. It does not certify every script, migration, external operator, direct SQL client, or future API. Database triggers remain the enforcement boundary.

### Regression tests required before a guard-hardening migration

For every source table with a terminal state, add a disposable-D1 test pair for direct INSERT and first UPDATE into each terminal state. Include valid initial states, unknown statuses, no-op same-status updates, and attempts to mutate terminal financial facts. Then test the relevant proof relation:

- Referral Tree: no terminal insert/update without a source-scoped exact compensation fact; same-source full compensation accepted once; partial compensation cannot terminalize; duplicate compensation and wrong-family/wrong-beneficiary facts rejected.
- Transaction Referral: identical proof requirements, with terminal executor/receiver role and source merchant path preserved; do not infer a Referral Tree proof from a transaction referral allocation.
- Association TAHAWY: exact source allocation/pool/beneficiary match, claim family and full amount; partial rows remain non-terminal; legacy full reversal remains mutually exclusive with any new partial bridge.
- Component accrual: terminal transition must reference the authoritative allocation component/source reversal rather than create a second beneficiary compensation. Reject direct terminal INSERT and UPDATE absent that proof; ensure one source reversal cannot be consumed by multiple accrual rows.
- Association minor-unit pool: preserve the existing stronger 0039 insert/update reconciliation guards and verify no regression.
- Commission allocation/reserve: retain current fail-closed terminal guards; reserve reclassification evidence must not be accepted as reversal or payout evidence.
- Cross-cutting: direct SQL and API attempts, exact idempotent replay, same key/different payload conflict, distinct-key cumulative cap race, concurrent first-primary writers, commit-then-lost-ack recovery, audit actor/owner attribution, batch rollback on every statement failure, and full readback of source + compensation + totals.

Test fixture review is also required before adding terminal-INSERT guards: identify historical migrations/backfills that intentionally insert terminal facts and preserve those migration semantics without opening runtime insertion paths. Run the complete Bun suite, lint, adapted checks, disposable Wrangler/D1 tests, and hosted D1 integration suite where available; record exact commit SHA and CI result separately.

**Disposition:** source-tree/API-surface review and test-plan design only. No new migration or writer was implemented; no tests were run locally in this pass. No financial state, ledger, payout, reserve, balance, deployment, or merge changed.


## 2026-11-08 — historical terminal-row compatibility audit

### Migration and fixture evidence

- `0064` creates `referral_tree_rewards` and `transaction_referral_rewards` with terminal values permitted by their CHECK constraints; initial default is held. `0066` blocks payout-state INSERT/UPDATE only, not cancelled/reversed INSERT.
- `0068` creates `commission_component_accruals` with held/eligible/payable/paid/reversed in the CHECK constraint; `0091` blocks eligible/payable/paid INSERT/UPDATE, but not reversed INSERT. `0086` only makes an already-reversed row immutable and does not prove compensation on first reversal.
- `0069` creates Association TAHAWY rows with held/eligible/payable/paid/reversed; `0093` blocks payout-state INSERT/UPDATE, but not reversed INSERT. `0079` is an UPDATE-only claim-compensation guard for Association and Referral Tree.
- `0079` requires a matching legacy full reversal before a claimed Referral Tree source can be cancelled/reversed, and before a claimed Association TAHAWY source can be reversed. It does not protect terminal INSERT. `0080` prevents reopening Referral Tree cancelled/reversed and Association reversed rows. `0086` prevents reopening Transaction Referral cancelled/reversed and component accrual reversed rows.
- `0150` rebuilds `transaction_referral_rewards` to make target nullable and copies each historical row's status and facts verbatim with `INSERT ... SELECT`; its comment explicitly says preserve every historical scalar value and do not synthesize backfill. It reinstalls the terminal UPDATE guard, but does not add terminal INSERT or compensation-before-terminal enforcement.
- `0152` only permits a new aggregation claim against an exact beneficiary source in status held. It does not stop terminal source rows being inserted; it prevents those rows from being newly claimed.

### Historical-row and test-fixture implications

The repository tests intentionally seed already-reversed/cancelled Referral Tree and Association TAHAWY rows in a disposable SQLite fixture to verify that new aggregation claims reject terminal sources. These are test fixtures, not evidence of a production historical backfill. `0150` is the concrete production migration preserving existing Transaction Referral statuses during table rebuild. No reviewed migration performs a production backfill that newly manufactures a terminal Referral Tree, Association TAHAWY, or component-accrual row. This remains a bounded review of the named migrations, not an exhaustive proof across every historical SQL script or operator procedure.

The current partial-compensation test suites also remain prototypes: the legacy bridge suite installs test-only bridge triggers after applying selected real migrations; the SQLite prototype uses generic test source tables. Neither proves the production ledgers are protected by the proposed partial-reversal contract. The source-context integration suite applies real migrations and seeds terminal source fixtures, but tests claim rejection rather than terminal INSERT authorization.

### Safe migration sequencing constraint

Do not add a terminal-INSERT guard to an old migration that runs before `0150`'s historical `INSERT ... SELECT`; doing so could reject legitimate preserved rows and break upgrade compatibility. If a later additive guard is approved, it must be introduced after all existing table rebuild/backfill migrations, tested against an upgrade fixture containing each legitimate historical status, and distinguish trusted migration copy from ordinary runtime inserts without relying on a caller-controlled flag. The same source-family compensation proof must apply to both first UPDATE and direct INSERT; a generic status-only guard is insufficient.

**Disposition:** static review only. No production migration changed and no tests run locally in this pass. The exact-head CircleCI success is separate evidence and does not validate this new design note or a production reversal implementation.


### Follow-up test change — historical terminal status preservation

Extended `tests/transaction-referral-target-migration.test.ts` so the `0150` table-rebuild fixture seeds three Transaction Referral rows before applying the rebuild: one held row, one cancelled row, and one reversed row. The test now asserts that the rebuild preserves the terminal status and exact eligibility snapshot for both historical terminal rows, while retaining the existing scalar target assertion and foreign-key check. This directly exercises the migration compatibility constraint identified above; it does not authorize new runtime terminal inserts or change any production guard.

The test change is committed but has not been executed locally in this pass. CircleCI for the resulting exact head is the required verification.


### Association minor-unit control is stronger than the TAHAWY projection

A targeted review of `0038` and `0039` refines the source-family matrix: `association_pool_rewards` already has both an immutable terminal-state UPDATE guard (`0038`) and a fail-closed guard rejecting direct INSERT and first UPDATE into `cancelled` or `reversed` until reviewed reconciliation controls exist (`0039`). This differs from the TAHAWY projection table `association_reward_tahawy`, whose `0079` compensation guard is claim-dependent and UPDATE-only. The minor-unit Association guard must be preserved and integrated with any future paired TAHAWY reversal; it is not safe to reverse one projection independently.

Added a regression in `tests/commission-reserve-terminal-states.test.ts` that checks direct terminal INSERT for both states, first UPDATE for both states, and unchanged held readback after rejection. The test uses the real full migration replay and a verified eligible merchant fixture. It is committed but awaits exact-head CI; no production migration changed.


## 2026-11-08 — test-only bridge is not a production schema template

The test-only `tahawy_claim_partial_compensations` prototype (in `tests/tahawy-partial-compensation-legacy-bridge.test.ts`) is intentionally narrow. It stores only `claim_entry_id`, a positive canonical `amount_tahawy`, idempotency key, and timestamp. Its source-family validation is implemented in test-only triggers joining the claim to Referral or Association source fixtures. It does not persist:

- source entitlement family and source ID as first-class immutable columns;
- the original source amount, source currency, minor digits, or currency-definition release tuple on each compensation fact;
- the exact beneficiary/merchant and order/allocation identity as immutable compensation columns;
- an authorized actor, role/ownership proof, review state, or audit correlation;
- source-ledger reversal linkage for Transaction Referral, component accrual, Association minor-unit pool, reserve, or allocation sources;
- the application writer's first-primary source read, serialized cumulative cap, atomic terminal transition, or complete lost-ack readback contract.

The prototype's exact BigInt helper and SQLite decimal-string cap tests are useful arithmetic evidence only. The test bridge's recursive decimal-sum view is not a substitute for a production D1 writer contract or hosted-D1 concurrency proof. Do not copy this test schema verbatim into a production migration. A production proposal must decide whether compensation is claim-scoped or source-scoped, preserve exact source-time currency provenance (including unknown legacy NULL), link paired precision projections, and authorize the actor before any terminal source transition.

**Disposition:** contract gap documented; no production schema/writer change. The Association minor-unit terminal guard regression and historical Transaction Referral rebuild regression are separate test changes and are verified only by their exact-head CircleCI status.


### Association paired-ledger divergence found in existing test fixture

A focused read of `tests/tahawy-aggregation-book.test.ts` shows `seedAssociationEntitlement` creates both a held `association_pool_rewards` minor-unit row and a held `association_reward_tahawy` precision row for the same allocation/order/merchant/currency. The test cases then update only the TAHAWY row to `reversed` (including the claimed-source compensation case) and assert that row's status; they do not assert or transition the paired minor-unit row. In production SQL, `0079` guards only `association_reward_tahawy`, while `0039` independently blocks `association_pool_rewards` cancellation/reversal pending reviewed reconciliation. Therefore the two projections can currently disagree in a fixture-valid path.

This is not evidence that a public API currently performs the divergence; the application writer creates both rows as held and no production reversal writer was found in the reviewed API surface. It is a DB/test contract gap. Any future Association reversal must treat the minor-unit reward and TAHAWY projection as one paired source entitlement: exact allocation/order/merchant/product/currency lineage, both source amounts, and both terminal transitions/compensation facts must be committed atomically. Do not weaken `0039` to make the TAHAWY transition pass. Extend the integration harness to assert both rows and reject one-sided reversal before implementing the production writer.


## 0156 fail-closed terminal source guards — implemented

Added `migrations/0156_fail_closed_terminal_source_transitions.sql` after all existing copy/backfill migrations, including `0150`:

- `referral_tree_rewards`: rejects new `cancelled` or `reversed` rows; historical rows remain unchanged. Existing 0079 claim-dependent first-UPDATE compensation requirement remains unchanged.
- `transaction_referral_rewards`: rejects new `cancelled` or `reversed` rows and blocks first UPDATE into either terminal state until reviewed compensation controls exist. Existing terminal immutability remains.
- `association_reward_tahawy`: rejects direct initial `reversed` rows. Existing 0079 claim-dependent update contract remains; the paired minor-unit/TAHAWY update gap is still open and must not be mistaken for solved.
- `commission_component_accruals`: rejects direct initial `reversed` rows and blocks first UPDATE into `reversed` until reviewed compensation controls exist.
- `association_pool_rewards`, reserves, and allocations retain their existing 0039 / reserve / allocation fail-closed controls; no duplicate trigger was added.

### Compatibility and test coverage

- `tests/tahawy-claim-source-context.integration.test.ts` applies 0156 after the real claim/reversal migrations and verifies terminal INSERT rejection, transaction/component first-UPDATE rejection, and preservation of historical terminal rows that predate 0156.
- `tests/transaction-referral-target-migration.test.ts` explicitly excludes 0150 and 0156 from the pre-rebuild migration pass, applies 0150 first, then 0156, and verifies historical held/cancelled/reversed facts survive the rebuild while new transaction-referral terminal UPDATEs fail closed.
- `tests/commission-reserve-terminal-states.test.ts` uses the full migration replay and a valid 250bp v2 allocation/component snapshot to verify component-accrual reversed INSERT and first UPDATE are rejected.
- Exact-head CircleCI verify succeeded on `d8d563f8b9dfd674ed13270d4b65e738ca976748`. This is configured CI evidence, not hosted production D1 or deployment evidence. No local tests were run.

**Remaining gaps:** Association TAHAWY source reversal can still diverge from its minor-unit pool projection when unclaimed; Transaction Referral and component accrual reversal remain blocked pending their source-family compensation contracts; no production partial-reversal writer or currency-definition provenance has been implemented. No payout, reserve release, live-money transfer, deployment, or merge occurred.


## 2026-11-08 — Association paired-projection reversal is now fail-closed

A new additive migration, `0157_association_tahawy_reversal_requires_paired_controls.sql`, blocks every first UPDATE of an `association_reward_tahawy` row to `reversed`. This deliberately applies whether the source is claimed or unclaimed. The earlier 0079 guard only required a compensating TAHAWY aggregation-book entry for claimed rows; it did not prove that the paired `association_pool_rewards` minor-unit projection was reversed in the same transaction. Migration 0039 independently blocks that minor-unit projection until reviewed reconciliation controls exist.

The new guard preserves existing historical terminal rows and does not change the 0039 pool guard, 0079 immutable claim/reversal facts, or any source amounts. It closes the one-sided first-transition path rather than pretending a paired reversal writer exists. A compensating TAHAWY book entry alone is no longer sufficient to transition the source row.

Regression coverage in `tests/tahawy-aggregation-book.test.ts` now verifies:
- an unclaimed Association TAHAWY reversal is rejected and both projections remain held;
- a claimed source remains held even after an exact candidate claim-reversal is attempted;
- the attempted reversal fact and source-state change are wrapped in one SQLite transaction and both roll back when the paired-source guard rejects the transition;
- the existing claim/reversal source-context tests remain separate and continue to exercise the 0079 contract without 0157.

**Boundary:** this is a fail-closed guard, not a paired compensation implementation. Association reversal remains unavailable until one source-scoped writer can validate both projections, serialize cumulative caps, authorize/audit the actor, append both compensation facts, transition both source rows atomically, and perform complete first-primary readback. No production partial-reversal writer, currency provenance migration, payout, reserve release, deployment, or merge was added. Exact-head CircleCI is required; no local tests were run in this pass.


## 2026-11-08 — terminal-state guard matrix and legacy-claim bridge review

This pass read the live migration bodies for 0038, 0039, 0079, 0080, 0086, 0156 and 0157 against the current partial-reversal design and the isolated SQLite prototype tests. This is static review only; no local test command or Worker/D1 execution was performed.

### Effective database guard behavior at this branch head

| Source/projection | Current terminal behavior | Consequence for partial-reversal work |
|---|---|---|
| `association_pool_rewards` | Migration 0039 rejects new cancelled/reversed inserts and first transitions to cancelled/reversed; 0038 prevents reopening a terminal row | Keep the existing fail-closed state. A future writer must compensate this minor-unit projection under its own exact source FK and must not update the row in evidence-only phase |
| `association_reward_tahawy` | 0079 requires legacy exact claim reversal where a claim exists; 0156 rejects reversed inserts; 0157 now rejects every new first transition to reversed, including the previously claim-free path; 0080 prevents reopening reversed rows | The older claim-scoped guard is not a complete paired control. Preserve legacy rows/indexes and do not use the legacy full-reversal row to represent partial TAHAWY compensation |
| `referral_tree_rewards` | 0156 rejects cancelled/reversed inserts; 0079 requires one exact legacy full reversal only when a TAHAWY aggregation claim exists; 0080 prevents reopening terminal rows | The existing claim-scoped exception remains. It is not a partial-compensation bridge. A new writer must not transition source status until the separately reviewed cumulative-claim bridge exists |
| `transaction_referral_rewards` | 0156 rejects terminal inserts and first transitions to cancelled/reversed; 0086 prevents reopening terminal rows | Fully fail-closed for new terminal transitions; no transaction-referral reversal writer is authorized |
| `commission_component_accruals` | 0156 rejects reversed inserts and first transitions to reversed; 0086 prevents reopening reversed rows | This is a TAHAWY accounting projection, not a second beneficiary earning. It must be reconciled with allocation/component children, not independently reversed |
| `commission_reserves` | Existing reserve terminal guards remain separate from beneficiary reward guards | A reserve reversal must remain tied to the exact reserve and cannot be used as a reward reversal or to silently restore reserve capacity |

### Critical legacy/full-versus-partial distinction

Migration 0072's legacy TAHAWY aggregation book permits one exact full reversal per claim (unique `compensates_entry_id` plus exact context/amount equality). Migration 0079 accepts that legacy reversal as the source-terminal prerequisite. The isolated prototype correctly demonstrates that two partial rows summing to the claim do **not** satisfy the production legacy trigger. Its prototype terminal guard is a simplified test fixture, not a production bridge. Do not weaken 0072/0079 or claim that the prototype proves production transition safety.

### Review disposition

- The new 0157 guard closes the claim-free Association TAHAWY first-transition path that would otherwise leave the minor-unit Association projection unreconciled.
- The remaining registration-referral exception is intentionally still claim-scoped under 0079. This is a compatibility contract, not permission for a partial reversal; the source-family writer and cumulative exact-claim bridge remain unimplemented.
- No direct terminal-state transition should be added as part of an evidence-only partial-reversal writer. The current source statuses and all historical rows remain unchanged.
- The next implementation gate is not a status-trigger relaxation. It is a source-family-specific append-only evidence writer with exact source provenance, bounded cumulative amounts, durable idempotency, direct SQL enforcement and Worker/D1 concurrency/rollback proof. Only after that should a separately versioned bridge define whether and when the complete compensation set can authorize a terminal source transition.

No schema, runtime code, tests, source status, reversal row, payout, reserve release, deployment or merge changed in this review.


## 2026-11-08 — legacy bridge test now retains production Association pair guard

A focused read of `tests/tahawy-partial-compensation-legacy-bridge.test.ts` found that its test-only bridge replaced the real 0079 claim guards but loaded only migrations 0072 and 0079. Its Association test therefore allowed an exact TAHAWY partial-compensation total to reverse `association_reward_tahawy` while leaving the paired `association_pool_rewards` row held. That test setup did not model the production 0157 paired-projection freeze and could be misread as evidence that the Association bridge was complete.

Corrected the harness to load real migration 0157 after the isolated bridge SQL and changed the Association test to assert that even an exactly compensated TAHAWY claim remains held while paired minor-unit reconciliation controls are absent; it also asserts the minor-unit projection remains held. This is a test-only correction; no production bridge or writer was added. Commit: `ef7a882ef449cb5472c4830b4a8a5ec6712f3f0d`.

The exact-head CircleCI `ci/circleci: verify` status for that commit reports success. This verifies the configured pipeline's result only; the job log was not retrieved here. The test continues to use isolated test-only bridge SQL and must not be treated as production persistence evidence.


## 2026-11-08 — replay-at-cap behavior and production-writer boundary

The isolated SQLite prototype now exercises idempotency at the cumulative-cap boundary: after a source is fully consumed, an identical same-key retry remains a no-op, while a changed-provenance retry returns a payload conflict. The cap trigger excludes an already-seen source/key from candidate aggregation; the immutable unique key and payload-conflict trigger remain the authoritative replay boundary. Exact-head CI passed on test commit `24b75a5d57cfd162777744c3317f457c55fc84dc`.

A source inventory also reconfirmed that `src/lib/commerce/partial-ledger-reversal.ts` is only a pure BigInt validator. It explicitly does not persist, authorize, or settle reversals. There is still no production partial-reversal persistence writer, source-family FK schema, atomic D1 batch, or complete first-primary readback contract. The new tests remain synthetic SQLite prototype evidence and do not establish D1 concurrency. No production migration or financial transition changed.


### Terminal-source idempotent replay — prototype evidence only (2026-11-08)

The isolated SQLite prototype now verifies that an identical source-scoped retry remains a no-op even after the source has reached its terminal state, while a changed-payload retry with that key still conflicts and a new key remains blocked by the source-status guard. This addresses retry semantics after an ambiguous successful finalization at the prototype level. Test commit `db7b7100684aa80333e9833d0421ec35546e813d` has exact-head CircleCI success. This does not authorize a production terminal transition or establish D1 behavior. A production writer must perform source/key lookup on a first-primary session before status-based rejection, validate the full stored payload, and use one atomic write/readback contract; database triggers must preserve the same distinction. Existing terminal guards and the separate bridge approval gate remain unchanged.


## 2026-11-08 — preserve pre-existing Association terminal divergence

Added a migration-level regression in `tests/tahawy-aggregation-book.test.ts` that models an Association TAHAWY source already marked `reversed` before migration 0157 while its paired minor-unit `association_pool_rewards` row remains `held`. The test reinstalls 0157 and verifies the migration preserves both historical statuses, does not silently backfill or rewrite the paired row, and does not permit reopening the terminal TAHAWY row under 0080. This is a compatibility regression for historical data; it does not endorse the divergent state as a valid new outcome or implement paired reversal controls. Test commit `00a6e5eccdf52f6038f87f025c97acee00d8bb5e`; included in exact branch head `5f48495a43c272180b5008f111f1a8c9a1c5ddf8`, whose `ci/circleci: verify` status is **success**. This is configured CI evidence; no local test execution is claimed.


### Worker-level post-commit acknowledgement fault harness inventory — 2026-11-08

A focused static trace of the existing test-only Worker binding and HTTP/RPC harness narrows one production gate:

- `src/lib/bindings.worker-fault-test.ts` wraps the D1 binding only in the test build. When both the local-only Wrangler variable and explicit request header are present, it awaits the real D1 `batch()` and then throws once, simulating a lost acknowledgement after commit.
- `scripts/test-http-rpc-security.mjs` invokes the built Worker over the actual server-function RPC boundary, verifies that the injected fault was observed, reads the committed fulfillment/allocation/component/referral-settlement facts from local D1, retries the fulfillment request, and asserts that replay does not duplicate the recovered ledger.
- This is stronger than the pure `executeD1BatchWithReadback` unit test: it exercises the Worker binding and a real local D1 batch. It is nevertheless **fulfillment/referral-settlement coverage only**. The partial-reversal prototype has no production Worker endpoint/writer and is not invoked by this fault case.
- The test configuration remains local-only with a placeholder D1 ID and disposable persistence. It is not hosted Cloudflare D1 evidence.

**Settlement-writer recovery extension — verified 2026-11-08:** the test-only seam now also wraps `withSession("first-primary")` results and supports a request-scoped second-batch fault. The HTTP/RPC test commits fulfillment as batch one, commits `settleHeldReferralReserve` as batch two, then injects the acknowledgement loss after that second commit. It verifies full reserve/destination conservation and same-order replay without duplicate settlement/audit evidence. Exact head `912b2905b3fc5be02060375e0925e3c44072f2c9` passed CircleCI `ci/circleci: verify`, including the branch-specific `bun run test:http-rpc-security` step. This is local Wrangler D1 + Worker RPC evidence for the existing referral-settlement writer only; it is not hosted Cloudflare D1 concurrency proof and does not exercise a partial-reversal writer.

**Implementation implication:** once a reviewed source-scoped partial-reversal writer exists, extend this existing test-only fault seam to invoke that actual writer through its Worker RPC/action boundary. Assert full primary readback of source identity/status, all append-only reversal rows, exact cumulative amount, audit facts and any paired projection; then retry the identical key and prove the original persisted result is returned without a second append. A changed payload with that key must conflict. Do not count the existing fulfillment fault case as reversal acceptance evidence.

Static inspection only; no code or runtime behavior changed in this checkpoint.


### Actual production source-family boundary map — 2026-11-08

Static inspection of migrations 0039, 0068, 0069, 0071, 0072, 0079, 0143, 0150, 0156 and 0157 establishes that a single generic reversal row cannot safely cover every financial source family.

| Source family | Actual financial source / projection | Current terminal or compensation boundary | Partial-reversal implication |
|---|---|---|---|
| Referral-tree TAHAWY | `referral_tree_rewards` (minor-unit reward plus TAHAWY amount added in 0071); aggregation claim identifies it as `referral_tree_reward`. | 0079 requires an exact legacy aggregation-book reversal before a claimed source can become cancelled/reversed. 0156 blocks direct terminal insertion, but explicitly leaves the 0079 claim contract intact. | Candidate first source family only if the writer binds the reward row, its immutable minor/currency/TAHAWY facts, the aggregation claim (when present), actor authorization and exact currency-definition provenance. The existing one-full-reversal index/trigger in 0072 must be bridged, not weakened. |
| Association TAHAWY | `association_reward_tahawy`, paired with `association_pool_rewards` (minor-unit projection); both point back to allocation/order/merchant/product. | 0039 blocks pool reward reconciliation; 0079 protects claimed TAHAWY reversals; 0156 blocks terminal insertion; 0157 blocks every new first TAHAWY transition to reversed until paired controls exist. | Must remain excluded until one atomic source-scoped writer compensates and transitions both projections, proves exact pair identity and amounts, and handles any aggregation claim without violating 0072/0079. A TAHAWY-only partial row is insufficient. |
| Transaction-referral reward | `transaction_referral_rewards` stores minor units, beneficiary, route target and immutable role evidence; commission component TAHAWY is separately represented in `commission_component_accruals`. | 0150 rebuilds/guards route-role and settlement evidence; 0156 blocks terminal insert/update for this reward and reversed insertion for component accruals. | This is not one source row: reversal scope must map the minor-unit reward, its commission component accrual, reserve reclassification/settlement and route-role evidence. No current generic TAHAWY source-claim contract covers it. |
| Other commission component accruals | `commission_component_accruals` for project, referral-tree, transaction-referral and Association components; amount is exact TAHAWY text tied to allocation snapshot. | 0068 makes financial facts immutable; 0156 blocks reversed insertion and first reversed transition. | Requires an allocation/component-scoped contract, including its underlying reward/reserve destinations. Do not infer that a component accrual alone is the payable/reward source. |

Additional constraints confirmed from the inspected SQL:

1. Migration 0072 permits only one legacy full reversal per claim via `uq_tahawy_aggregation_single_reversal`; the reversal must exactly repeat the claim's account, route, source identity, amount, currency, minor digits, FX context and policy version. This is not a partial-row model.
2. Migration 0079 checks for that exact compensating book entry before changing claimed Referral/Association source status. Merely inserting one or more new partial facts will not satisfy this trigger.
3. Migration 0143's settlement audit binds actor/action to the exact preparing settlement, allocation, order and idempotency key. It does not establish that the actor owns the source merchant account or has the required merchant role; that authorization must be derived and enforced by the application writer.
4. Migration 0157 is intentionally broader than the 0079 claim guard: every new Association TAHAWY transition to `reversed` is blocked, because the paired minor-unit projection has no matching transition controls.
5. Currency-definition release provenance is not present in these source-family facts as a complete immutable registry-version contract. A prototype field such as `currencyDefinitionVersion` cannot be populated from runtime Intl metadata and represented as historical truth.

**Sequencing decision (engineering scope, not a business-policy change):** keep the generic partial-reversal validator and disposable prototype isolated. Do not add a production generic table or writer yet. The next implementable design unit is a source-family contract for Referral-tree only, because its source identity is explicit in 0072 and its terminal guard is defined in 0079. Association and Transaction Referral remain separate follow-on contracts with paired/multi-row requirements. Even Referral-tree production work remains blocked until currency-definition provenance and authorization/atomic-writer contracts are closed.

Static migration review only; no production schema, status, ledger, payout, reserve, deployment, or money movement changed.


## Source-family sequencing reconciliation — 2026-11-08

The earlier generic implementation-order sentence naming commission reserves first and the later source-family audit naming Referral Tree as the narrowest reward candidate describe different scopes and must not be read as competing authorization:

- **First bounded minor-unit prototype candidate:** `commission_reserves` remains the preferred first Worker/D1 harness exercise. Its source amount already has safe-integer guards and immutable allocation/bucket identity. This is a test-only candidate, not a production reversal schema or writer.
- **Referral Tree:** it remains the narrowest beneficiary-reward family for a later source-specific design, but is not currently the first executable candidate: its rows lack immutable currency-definition provenance and its TAHAWY claim descendants intersect the legacy `0072/0079` full-reversal contract. Do not describe it as ready for production implementation.
- **Current hard stop for both:** the product → order → allocation → reserve chain does not yet persist an owner-approved immutable currency-definition release. Therefore no production reserve or reward reversal table/writer can be added. The prototype must use isolated synthetic fixtures and cannot imply eligibility of historical production rows.
- **Immediate next proof:** extend only the disposable Worker/local-D1 harness for a reserve-shaped source fixture; verify direct-SQL source/context/storage-class guards, exact cap and one-unit-over, same-key exact replay versus changed-payload conflict, distinct-key concurrent over-cap behavior, and injected commit/ack-loss readback. Do not add a production migration or source status transition.

This reconciliation resolves sequencing language only. It does not activate a currency release, approve source eligibility, alter commission policy, or authorize any financial operation.


## Reserve-shaped source candidate — schema/test boundary audit (2026-11-08)

A focused read of `tests/commission-reserve-terminal-states.test.ts` and migration `0122_referral_reserve_reclassification_ledger.sql` narrows the next prototype candidate but also exposes a critical boundary:

- The existing reserve regression fixture creates an in-memory SQLite database, applies every numbered migration in lexical filename order, and seeds a disposable user/product/order/allocation chain. It is a real migration-backed SQLite fixture, not a bare hand-written schema; it still does not exercise an authenticated Worker RPC or hosted D1.
- The existing reserve tests already cover positive/integer/safe-minor-unit amounts, allocation bucket caps, immutable reserve identity/amount, terminal-state protection, and reserve/reward double-consumption in both insertion orders. Repeating those cases in a separate partial-reversal fixture would add little evidence.
- Migration 0122 makes referral reserve reclassification a distinct append-only settlement protocol: one settlement per allocation/order/reserve, a unique idempotency key, component-specific caps, complete destination evidence, and commit-time conservation across referral-tree rewards, transaction-referral rewards, and referral Budget Surplus. Its settlement and reclassification rows are immutable after commit.
- Therefore the next reserve prototype must **not** reuse the already-committed referral reserve as though it were a free-standing reversible source. It must use a separate synthetic reserve-shaped source fixture and explicitly test interaction boundaries with an existing committed settlement: partial evidence must not rewrite/delete settlement or reclassification facts, consume the reserve twice, or imply that the original held reserve can be released/reopened.
- The existing `commission_reserves` row derives currency from its allocation and does not, by itself, establish a historical currency-definition release identifier. Thus the reserve-shaped fixture is suitable only for testing local minor-unit append-only mechanics; it cannot close the production source-provenance gate.

**Next bounded test increment:** first inspect the actual reserve creation migration and current D1 fixture constraints, then add only missing cases to the migration-backed disposable test: source-scoped cumulative cap, same-key exact replay vs changed payload, append-only/REPLACE collision behavior, and rollback after a later simulated audit failure. Do not claim lost-ack recovery or Worker concurrency unless a real Worker adapter and deterministic fault-injection seam are exercised. No production schema, reserve status, settlement, payout, deployment, or money movement changed in this audit.


## Commission reserve source and net-consumption audit — 2026-11-08

The authoritative `commission_reserves` table is created by migration `0005_merchant_association_pool.sql`. Its source identity is `(id, allocation_id, bucket_key, reason)`; its amount is positive integer minor units, and its currency is inherited from the linked `commission_allocations` row. The reserve and allocation schemas do not carry the immutable source-time minor-digit exponent or currency-definition release ID. This is a hard production reversal blocker, not a value that may be inferred from the current currency registry.

The effective reserve guards in 0014/0015/0016/0029/0033/0036/0040/0041/0047/0082/0090 enforce initial reserved status, terminal-state protection, per-allocation bucket caps, no unreviewed reversal, immutable identity/facts, reason/bucket consistency, and exact positive safe-integer minor units. Existing migration-backed tests in `tests/commission-reserve-terminal-states.test.ts` already cover these behaviors and referral-share double-consumption; duplicating them would add no meaningful proof.

Migration 0123 defines `commission_referral_reserve_balances`: gross reserve amount, consumed reclassification amount, and pending reclassification amount. A fully committed referral settlement leaves the original reserve row `reserved` and reports gross=400, consumed=400, pending=0. The reserve row is the immutable gross source fact; the net available amount is determined by reclassification and destination evidence. A reserve that has been fully reclassified cannot be reversed again as though its gross amount remained unconsumed. Doing so would double-compensate reward or Budget Surplus destinations.

Consequently, the first disposable reserve-shaped prototype must model source consumption/net balance explicitly and must not be presented as a production reserve reversal. Production work remains blocked until source-time currency-definition provenance, exact net-consumption semantics, source-scoped idempotency/replay, actor authorization, and an atomic primary-readback writer are designed and proven. No production source status or balance may be changed by this design.


## Disposable reserve-shaped minor-unit prototype — 2026-11-08

A separate SQLite test fixture now exercises the proposed minor-unit mechanics against a synthetic reserve-shaped source: exact per-source cumulative cap, source-local idempotency namespace, currency/exponent/definition-version matching, reserved-state allow-list, safe-integer boundaries, duplicate-key suppression versus changed-payload conflict, both `INSERT OR REPLACE` collision dimensions, append-only facts, and rollback after a later audit failure.

This is not a migration-backed test of production `commission_reserves`. The real table remains blocked by missing source-time currency-definition provenance and by the need to subtract total reclassification consumption (committed plus pending; pending is a subset, not an additional amount) before considering any reversal. Exact API replay result reconciliation, commit-then-lost-ack recovery, authenticated Worker execution, and hosted D1 concurrency are not demonstrated by this synthetic SQLite fixture. No production schema, writer, status, balance, settlement, payout, release, or money movement changed.


## Net-consumption enforcement in disposable reserve fixture — 2026-11-08

The synthetic reserve-shaped test source now records gross, consumed and pending minor-unit amounts separately. The partial-reversal cap is applied to the remaining net amount only: gross minus total reclassification consumption. In alignment with migration 0123, the consumed total includes pending reclassification rows, while pending is a reported subset. Regression cases cover exact net remainder, one unit beyond it, fully committed and fully pending sources, and invalid pending-greater-than-total states. This specifically prevents the gross-only cap from authorizing a second compensation after the original reserve has already been reclassified.

This is still a test-only in-memory SQLite model. It does not alter production migration 0123, create a production reserve balance writer, or prove consistency against hosted D1.


The disposable fixture also makes the gross/consumed/pending source snapshot immutable, so a test caller cannot mutate the net-consumption basis to manufacture new reversal capacity.


### Migration 0123 pending/consumed semantics clarification

The 0123 view sums all reclassification rows into `consumed_minor`; `pending_minor` is the subset without a materialized destination. Consequently, pending is already included in consumed and must not be subtracted twice. The synthetic fixture now models that exact relationship and caps reversals at gross minus consumed total.


The synthetic SQL source is explicitly constrained to the `referral` reserve bucket. Its net-consumption model follows migration 0123 and must not be generalized to Association or rounding reserve buckets, which have different source/destination contracts and require separate analysis.


## 2026-11-09 — refresh of disposable TAHAWY D1 harness coverage

A fresh read of `scripts/test-http-rpc-security.mjs` (the `rpc_test_*` section, approximately lines 2100–2736 at this branch head) found that the earlier harness-capability summary understated the scenarios already encoded in the local Worker/D1 security script. The script defines disposable claim/source/context/partial-row tables and triggers; it does not add production migration objects.

### Harness scenarios present in source

- Exact decimal-string accumulation via a recursive SQL digit/carry CTE, including a 256-digit claim boundary; no SQLite numeric SUM/CAST is used for the TAHAWY coefficient.
- Direct SQL over-cap insert rejection with post-rejection count/total readback, plus direct UPDATE, DELETE, and INSERT OR REPLACE rejection for partial rows, claim caps, and source-context snapshots.
- Source-lineage checks for Referral Tree and Association TAHAWY, including missing context, wrong beneficiary/source linkage, amount/currency mismatch, and non-eligible source state.
- Disposable currency-definition/product/order/allocation precision tuple propagation and immutability checks, including legacy-unknown and mismatch rejection.
- Two distinct-key concurrent local D1 CLI inserts whose combined amount exceeds one claim cap; the script expects exactly one accepted row and one trigger rejection, then reads back the final total.
- Same-key concurrent inserts; the script expects one persisted row and one uniqueness conflict, verifies exact durable readback, rejects changed-payload reuse, and rejects INSERT OR REPLACE attempts against both the idempotency key and row ID.

### What this evidence does not establish

1. These are synthetic `rpc_test_*` objects on the local Wrangler D1 emulator. They are not production partial-compensation tables, triggers, or migrations and do not prove the production schema is wired to the same guards.
2. Same-key SQL duplicates are rejected by uniqueness/immutability. This is not the production API's exact-replay behavior; an API writer must read back the existing row, compare the full canonical payload and authenticated/source identity, and return an idempotent replay only on exact match.
3. The concurrency cases are local-emulator CLI invocations. They do not establish hosted Cloudflare D1 behavior under deployed Worker requests or production access paths.
4. The harness does not implement the versioned `0072/0079` partial-compensation-to-terminal-state bridge, nor atomically append compensation plus perform a production source transition.
5. Currency precision tuple prototype checks do not provision an approved SIX-backed registry release or backfill immutable provenance into production rows.

### Corrected next gate

The harness-only decimal arithmetic, direct-SQL rejection, lineage, local concurrency, and immutable-row scenarios are present in source. Do not duplicate those tests merely to restate them. The remaining implementation gate is to exercise the actual source-specific production writer and migration contract in a disposable integration harness once the precision-release and actor/authorization decisions are approved; separately prove hosted D1 behavior where an authorized deployment/test environment exists. Keep production TAHAWY partial compensation and all source terminal transitions disabled until the versioned legacy bridge, API exact-replay semantics, source-family lineage, and atomic transition tests exist.

This section is a source-level coverage inventory, not a claim that these scenarios were run during this review. The exact-head CI status is tracked separately in `docs/EXECUTION-REGISTER.md`. No code, migration, production table, trigger, writer, claim, reversal, reserve, payout, or financial state was changed by this review.


## 2026-11-09 — amount denomination boundary in the pure validator

A focused comparison of `src/lib/commerce/partial-ledger-reversal.ts` with `tests/partial-ledger-reversal.test.ts` confirms that the validator deliberately keeps two independent precision dimensions:

- `sourceMinorDigits` is the source currency's minor-unit exponent (0–4) and must match across the original earning and every reversal.
- `amountScale` is the decimal scale of the canonical `amount` string. The helper requires all entries in one reversal family to use the same scale, but does not require that scale to equal `sourceMinorDigits`.

That distinction is necessary for the existing TAHAWY test: a TAHAWY-native integer amount can have `sourceMinorDigits=2` while its own amount string has scale 0. Therefore it would be incorrect to “fix” the helper by globally forcing decimal scale to equal currency minor digits.

**Remaining contract gap:** the input type has no explicit denomination/unit discriminator. A caller could supply a decimal major-currency amount, a minor-unit integer, or a TAHAWY-native integer under the same structural shape; the helper can prove canonical arithmetic and same-context equality, but cannot prove that the amount is expressed in the correct unit for its source family. This is not a demonstrated arithmetic defect in the current helper; it is a missing semantic contract at the generic API boundary.

Before any production writer reuses this helper, the source-family contract must explicitly bind amount denomination (for example, `currency_major_decimal`, `currency_minor_integer`, `tahawy_integer`) to the exact source table and amount field. The writer must derive this discriminator from server-owned source metadata, never accept it as an unchecked client assertion, and include it in persisted reversal evidence, exact replay identity, and database guards. Currency exponent/release provenance remains separate from TAHAWY denomination and must be preserved even for TAHAWY-native integer amounts.

No helper, test, schema, API, ledger or financial behavior was changed in this review. Static source/test inspection only; tests were not executed.


## 2026-11-09 — TAHAWY aggregation claim is a full-compensation protocol, not a partial ledger

A focused migration-chain read of 0069, 0072, 0075, 0077, 0079, 0156 and 0157 establishes a separate constraint that must not be conflated with the generic partial-ledger validator:

- `tahawy_aggregation_book_entries` stores claim/reversal entries as append-only facts. Its partial unique index permits at most one reversal for each `compensates_entry_id`; the reversal trigger requires exact equality with the claim for account, route choice, source entitlement type/ID, TAHAWY amount, optional source minor amount, source currency, source minor digits, FX snapshot/context and policy version.
- Migration 0075 binds a claim to an existing entitlement owned by the same account, with exact TAHAWY amount and currency; Referral Tree also checks the optional source minor amount against the source row. Migration 0077 blocks claims against cancelled/reversed source entitlements.
- Migration 0079 requires that exact claim reversal before a claimed Referral Tree reward can transition to cancelled/reversed or a claimed Association TAHAWY reward can transition to reversed.
- Migration 0156 blocks unreviewed first terminal transitions for Transaction Referral and component accruals, while preserving the 0079 legacy Referral/Association claim contract. Migration 0157 separately blocks every new Association TAHAWY first transition to reversed until paired minor-unit and TAHAWY controls exist.

### Consequences for a future partial-compensation protocol

1. Do not insert multiple partial rows into `tahawy_aggregation_book_entries` or weaken its exact-equality trigger/unique index to simulate partial reversals. That would change a legacy full-compensation contract and could allow a source terminal transition while part of the claim remains outstanding.
2. A new partial ledger must have its own source-scoped append-only rows and cumulative BigInt conservation, with an explicit relationship to the original claim. It must also define how multiple partial rows eventually satisfy the legacy terminal-state guard. The existing one-reversal index cannot represent a series of partial rows without a separately reviewed bridge.
3. For Referral Tree, the bridge must reconcile the claimed amount against all partial compensation rows and only permit the source's terminal transition when the total is exactly compensated. A partial compensation must leave the source non-terminal and the uncompensated claim balance explicit.
4. For Association TAHAWY, the bridge must atomically reconcile both the TAHAWY claim and the paired `association_pool_rewards` minor-unit projection, while satisfying 0157. A claim-only reversal remains prohibited.
5. For Transaction Referral and component accruals, the existing 0156 fail-closed guards remain authoritative until source-specific multi-row evidence, beneficiary/route lineage and atomic compensation are implemented. Do not infer that 0079 covers these families.
6. Preserve the account-holder route choice, source ownership, currency precision/release provenance and FX snapshot exactly as source-time facts. The claim-time `source_minor_digits` value is not proof of immutable source-time currency-definition provenance.

**Disposition:** the current TAHAWY aggregation book supports an exact one-time full compensation of a claim; it does not implement partial claim reversal. The pure partial-ledger helper is not a drop-in replacement for this migration contract. No legacy trigger, unique index, source status, API or financial behavior was changed. Static migration review only; no tests executed.


## TAHAWY decimal-aggregation resource-bound gate — 2026-11-09

The disposable D1 prototype demonstrates exact decimal-string addition at a 256-digit claim boundary, but **256 digits is a tested fixture size, not a declared production maximum**. The test-only claim/source/partial-row checks validate canonical positive digit strings without establishing a maximum supported digit count or a maximum number of partial rows per claim.

The recursive totals view processes every partial row and performs digit-wise addition. Its resource cost therefore grows with both the number of rows and the digit length of the values. Exact arithmetic alone does not establish that the query will remain within Cloudflare D1 execution, recursion, CPU, or storage limits for arbitrarily large claims or histories.

Before any production TAHAWY partial-compensation design is approved, specify and prove all of the following:

1. A documented maximum digit length for the original claim and every partial amount, with an explicit policy for legacy claims outside that bound. Do not silently truncate or round.
2. A maximum number of partial facts per claim, or a proven bounded aggregation strategy that does not require rescanning an unbounded history on every insert.
3. Worst-case resource measurements on the actual hosted Cloudflare D1 service using the maximum permitted digit length and row count; local SQLite/Wrangler results are not hosted-service evidence.
4. A fail-closed outcome when either bound is exceeded, preserving the legacy exact full-reversal path and leaving source status unchanged.
5. Tests for the exact maximum, one digit above the maximum, maximum row count, one row above the maximum, and rollback when the resource-bound guard rejects an append.

The current 256-digit/two-row fixture is useful proof of arithmetic correctness for that tested case only. It must not be interpreted as proof of unbounded exactness, acceptable worst-case performance, or a production-safe limit. No production limit is selected by this note; that remains a policy/design decision.

This is a documentation-only gate. No test fixture, production schema, writer, claim, ledger, source status, payout, or financial behavior changed.


## TAHAWY cumulative-total query complexity — 2026-11-09

A focused read of the disposable D1 fixture shows that `rpc_test_tahawy_partial_totals` is a recursive view. For each claim it orders and numbers **all** partial rows, then performs digit-wise addition across those rows. The AFTER INSERT cap trigger joins this view to the claim cap, so each append recomputes the claim's cumulative total from its append-only history; it is not an incrementally maintained bounded accumulator.

Consequences:

- The 256-digit boundary test proves exactness for the fixture's tested values and row count, not a constant-cost append.
- Per-append work grows with the number of prior rows and the digit lengths being added. Repeated appends can therefore cause cumulative work to grow superlinearly over the lifetime of a claim.
- The fixture has no maximum partial-row count, and the recursive view is not a production implementation or hosted-D1 performance result.
- An append-only evidence table is still appropriate for immutable facts, but it need not be the read/aggregation mechanism for every write.

Before selecting a production strategy, compare at least these designs without changing production schema:

1. **Full-history recomputation:** simplest audit/readback model; requires a strict row-count bound and measured worst-case query cost.
2. **Atomic per-claim accumulator projection:** keep immutable partial facts plus a mutable, versioned aggregate projection updated in the same transaction as each append. The update must use a conditional cumulative-cap check, serialize competing appends, and be independently reconcilable from immutable facts. The projection is derived state, never the sole audit evidence.
3. **Bounded chunk/checkpoint aggregation:** preserve immutable facts and immutable checkpoints, with a strictly bounded tail per claim; define checkpoint creation, recovery, and full-history reconciliation before use.

Any candidate must prove exact decimal arithmetic without SQLite numeric casts on TAHAWY values, atomic rejection above the source cap, same-key replay behavior, competing distinct-key serialization, rollback on injected failure, and reconciliation of the mutable projection/checkpoints against immutable rows. Do not select a strategy based only on theoretical complexity; measure the maximum permitted workload on hosted D1.

This is static source inspection and design analysis only. No test was executed and no production schema, writer, migration, claim, ledger, source status, reserve, payout, or financial behavior changed.


## 2026-11-09 — atomic append, concurrent cap enforcement, and ambiguous-ack recovery

A focused comparison of the partial-ledger prototype, the existing referral-settlement writer, its lost-ack test seam, and the current Cloudflare D1 contract establishes the following boundary.

### D1 transaction semantics

Cloudflare documents that `D1Database.batch()` executes its statements sequentially and non-concurrently as one SQL transaction; a failing statement aborts/rolls back the batch. D1 also documents that each individual database is single-threaded and processes queries one at a time. These properties are useful for a future multi-row compensation write, but they do **not** make a pre-batch read/compute/write sequence atomic: another request can commit between a writer's initial read and its later batch.

The existing settlement writer's `first-primary` session gives the writer a primary-first, sequentially consistent read/write session. That is a read-consistency property, not a reservation/lock held across independent requests. A partial writer must therefore enforce the source cap and idempotency inside the write transaction itself, rather than trusting an amount computed only from an earlier read.

Sources: Cloudflare D1 Database API (`batch()` and `withSession()`): https://developers.cloudflare.com/d1/worker-api/d1-database/ ; D1 FAQ (single-threaded per-database execution and queueing): https://developers.cloudflare.com/d1/reference/faq/

### Required write-transaction shape

For any future accumulator or checkpoint design, all source-scoped state changes must commit in one D1 batch: immutable partial fact, cumulative projection/checkpoint update, append-only authorization/audit evidence, and any paired source-family projection. A partial write to only one of these records is not an acceptable outcome.

The write-side database guard must enforce all of the following against the state current when the batch executes:

1. The source is still eligible and its immutable identity, denomination, currency precision/release tuple, and source-family discriminator match.
2. The same source + idempotency key is either an exact canonical-payload replay or a conflict. Exact replay is resolved before testing the remaining cap, so a previously committed request still replays when the source has since reached its cap or terminal state.
3. A new key can append only when the new cumulative amount is no greater than the source's remaining amount. Competing distinct keys must serialize against the same current cumulative state; at most one may consume the last available amount.
4. The immutable fact and the aggregate projection/checkpoint are updated together. Any failed invariant must cause the transaction to abort, not merely produce a zero-row conditional update followed by later successful inserts.
5. Every paired projection and its audit identity is either fully committed in the same transaction or not committed at all.

A conditional compare-and-set can detect that a pre-read version became stale, but a zero-row update alone is not a transaction failure in D1. If a batch uses this pattern, the SQL/database design must make a failed compare-and-set prevent all later writes and force rollback. Do not assume D1 batch automatically aborts merely because a statement reports `changes = 0`; the documented rollback condition is a statement failure.

The single-threaded D1 execution model helps serialize database operations, but it does not replace these in-transaction guards, nor does it prove the acceptable worst-case cost of a recursive decimal aggregation.

### Lost acknowledgement is distinct from rollback

The existing `executeD1BatchWithReadback` helper catches a rejected batch promise and performs a caller-supplied readback. The referral-settlement writer supplies a detailed `exactReadback` that compares the expected settlement header, reclassification rows, reward aggregates, path/route child evidence, surplus destinations, audit identity, reserve conservation, and aggregate totals. The test-only Worker binding can commit a local Wrangler D1 batch and then throw; a separate SQLite adapter test covers the settlement writer's own batch. Those are settlement precedents only, not reversal coverage.

A future reversal writer must inject the acknowledgement fault on the reversal writer's **own** batch and perform exact readback through the same first-primary session. Its readback identity must include the canonical full request payload and idempotency key, original source identity/status, all immutable partial facts, cumulative amount/remaining amount, accumulator/checkpoint version, authorization snapshot, audit rows, and every paired ledger projection. A matching subset or aggregate total alone is insufficient.

The required outcomes are:

- Exact same-key/same-payload retry: return the original persisted result without another append, including after the source reaches its fully compensated terminal state.
- Same-key/changed-payload retry: conflict, with no mutation.
- Different-key append that exceeds the current remainder: reject atomically, with no partial facts or projection changes.
- Batch statement failure: prove all writes in that batch rolled back.
- Commit followed by lost acknowledgement: exact first-primary readback proves the entire batch committed; return the persisted result as a replay.
- Incomplete or unavailable readback: fail closed and report an indeterminate/unverified outcome. A subsequent request must reuse the same idempotency key and resolve persisted state before attempting a new append.

These are two different fault tests: a mid-batch statement failure proves rollback; a post-commit synthetic throw proves recovery from acknowledgement loss. One does not substitute for the other.

### Current disposition

No production accumulator, checkpoint, append writer, reversal endpoint, or source-family compensation transaction is selected or implemented. The existing generic helper is pure validation only; the disposable recursive SQL fixture recomputes full history and is not a production strategy. Keep the existing legacy full-reversal guards intact. The next design decision is still the bounded aggregation strategy and its enforceable row/digit/resource limits, followed by source-family authorization and immutable currency-release provenance.

Static source and official D1-documentation review only. No tests were executed in this pass. No code, schema, migration, API, claim, ledger, source status, reserve, payout, deployment, merge, or financial state changed.


## 2026-11-09 — legacy TAHAWY full-reversal bridge and bounded-aggregation design comparison

A further exact migration-chain review confirms that the legacy aggregation book cannot itself become a multi-row partial ledger without changing established financial invariants.

### Preserve the existing one-full-reversal contract

Migration 0072 defines an append-only claim/reversal book. It enforces one claim per source entitlement and one reversal per claim through partial unique indexes. Its reversal trigger requires the reversal to match the original claim exactly across account, route choice, source family and entitlement, TAHAWY amount, optional source minor amount, currency, minor digits, FX snapshot/context, and policy version. The book entries are immutable and undeletable.

Migrations 0075 and 0077 require a claim to match a real beneficiary-owned source entitlement and reject claims against terminal source rows. Migration 0079 requires an exact compensating reversal to be present before a claimed Referral Tree reward can transition to cancelled/reversed or a claimed Association TAHAWY reward can transition to reversed. Migration 0080 makes those terminal source states immutable.

**Consequently, do not insert one reversal row per partial amount into the legacy TAHAWY aggregation book, and do not weaken its unique index or exact-match trigger.** The legacy book remains the final full-compensation marker, not the partial-fact store.

A compatible future bridge for the Referral Tree claim family can be evaluated as follows:

1. Keep the original claim row unchanged.
2. Append each authorized partial-compensation fact to a new source-scoped partial table. Each fact identifies the original claim, canonical idempotency payload, actor/authorization snapshot, denomination, TAHAWY amount, optional source-minor amount, currency-definition release, and audit correlation. Facts are immutable.
3. While cumulative partial compensation is below the exact claim amount, leave the legacy claim without a reversal row and leave the source entitlement non-terminal. Expose the uncompensated remainder explicitly.
4. Only when the final append makes the cumulative partial amount exactly equal to the original claim amount, insert **one** legacy reversal row that reproduces the original claim's full exact values, then transition the source entitlement in the same transaction. The legacy unique index and exact-match trigger remain intact.
5. If the total is above the claim, reject the whole transaction. If the partial sum and optional source-minor sum do not both reconcile exactly, do not write the legacy full-reversal marker and do not transition the source.

This is a design candidate, not an implemented protocol. The final full-reversal row is a compatibility marker proving that the claim is fully compensated; it must not be mistaken for a second payment or a duplicate partial amount. The partial facts must separately define the actual economic destination and paired ledger entries so that adding the legacy marker does not double-book compensation.

**Association is not covered by that candidate.** Migration 0157 currently blocks every new first transition of association_reward_tahawy to reversed, including a claim that has an exact legacy reversal, because the minor-unit association_pool_rewards projection and TAHAWY projection must be compensated together. A future Association protocol needs an explicit source-pair identity, exact paired amount/precision mapping, one atomic append/update path for both projections, and an independently reconcilable paired audit record. Do not remove or bypass 0157 until that paired writer and its guards exist and are tested. Transaction Referral and component accruals remain separate source families under their existing fail-closed terminal guards.

### Bounded aggregation strategies — comparison

| Candidate | Append-time work | Exactness/concurrency requirements | Audit/recovery characteristics | Current assessment |
|---|---|---|---|---|
| Recompute full history on every append | Grows with all prior facts and digit lengths | Full canonical scan and exact BigInt/string arithmetic on every append; hard row and digit bounds required | Straightforward derivation from immutable facts; expensive as history grows | Not suitable without a strict low row cap and hosted worst-case evidence |
| Versioned per-claim accumulator projection | Constant-size projection read/update per append, plus fixed-width exact decimal comparison | Application computes with BigInt from a versioned primary read; one atomic D1 batch performs a compare-and-set on both version and prior total, then inserts the immutable fact; a database guard on the insert must abort if the expected new projection version was not installed | Fast normal writes; projection is derived and must be periodically rebuilt/reconciled from immutable facts; exact readback includes projection version and fact identity | Strongest candidate for bounded online work, but CAS-failure-to-rollback behavior and concurrent retries require an executable D1 proof |
| Immutable chunk/checkpoint summaries | Bounded tail work per append, plus checkpoint creation at chunk boundary | Each checkpoint must represent a precisely closed immutable prefix; exact arithmetic and checkpoint advancement must be atomic with the final fact in a chunk | Better bounded tail; more states and recovery paths; checkpoint corruption/replay requires deterministic rebuild from immutable facts | Viable alternative if projection-only recovery or reconciliation cost is unacceptable; higher protocol complexity |

For the versioned accumulator candidate, the intended concurrency protocol is specific: a writer reads (version, cumulative_decimal) from the primary, computes the exact next decimal with JavaScript BigInt, then submits a batch that conditionally updates the projection only where both old version and old cumulative string still match. The batch next inserts the immutable fact with the expected new version. A BEFORE INSERT guard must raise an abort if the projection is not at that expected version or does not contain the exact candidate total. Therefore a stale compare-and-set that changes zero rows cannot silently allow the later fact insert. Same-key requests that race are resolved by unique idempotency plus exact readback; different-key requests that race on the same version cause one transaction to abort and must retry with the same key after re-reading. This protocol must be tested against the actual D1 service before approval; it is not established merely by reasoning about SQLite.

The projection must never be the only financial evidence. Reconciliation must recompute from immutable partial facts using bounded pages/chunks and exact BigInt arithmetic, compare the result with the stored projection, and fail closed on a mismatch. If a bounded reconciliation scan is not possible under the declared maximum history, a chunk/checkpoint scheme needs a separately specified proof and rebuild procedure.

### Resource and release gates that remain open

No production digit limit, maximum partial-row count, checkpoint size, reconciliation cadence, or hosted-D1 performance budget is selected. The 256-digit fixture is not a policy maximum. Any approved design still requires explicit source-family amount denomination, immutable source-time currency-definition release provenance, actor/capability and source-owner authorization, canonical request identity, paired-ledger rules, bounded storage/query behavior, and actual hosted-D1 tests for maximum workload, same-key retry, distinct-key concurrency, over-cap rejection, injected mid-batch rollback, post-commit lost acknowledgement, and projection/checkpoint reconciliation.

No migration, trigger, index, source status, claim, ledger, writer, API, reserve, payout, or financial behavior was changed. Static migration/source review and design comparison only; no tests were executed.


## Association paired-ledger identity gap — 2026-11-09

An additional schema-level review of migrations 0005, 0031, 0032, 0039, 0042, 0069, 0076, 0078, 0085, and 0157 makes the Association blocker more specific:

- The minor-unit Association ledger is association_pool_rewards. Its immutable facts include allocation, order, merchant, matched product, amount_minor, currency, and eligibility snapshot. Its uniqueness is (order_id, merchant_id).
- The TAHAWY projection is association_reward_tahawy. Its immutable facts include allocation, order, merchant, matched product, amount_tahawy, currency, rule version, and eligibility snapshot. Its uniqueness is (allocation_id, merchant_id).
- Both rows are associated with the same allocation/order and merchant by their fields and insertion guards, but there is no explicit shared paired-reward identifier or foreign key tying one row to its counterpart. The TAHAWY row also does not snapshot the exact minor-unit amount; that value must currently be recovered by joining the other ledger.
- The minor-unit pool has its own finite-pool conservation guard (0032) and exact safe-integer boundary (0085). TAHAWY has separate digit-wise arbitrary-precision pool guards (0076/0078). They are separate amount domains and must not be collapsed into one numeric field or summed together.
- Migration 0039 blocks first terminal transitions in association_pool_rewards. Migration 0157 independently blocks first reversal in association_reward_tahawy. Both protections must remain fail-closed until one reviewed transaction protocol handles both rows and both amount domains.

Before an Association partial-compensation writer can be designed, the schema contract must define a deterministic pair identity (or a rigorously guarded composite key), prove exactly one counterpart exists on each side for the same allocation/order/merchant/product/currency, and snapshot the exact source minor-unit amount and TAHAWY amount independently. Each partial compensation must state which amount domains it compensates and how the two amounts reconcile to their original respective ledger facts; do not assume a current FX rate or recompute one. The final full-compensation bridge must satisfy both original source caps independently and create the legacy TAHAWY full-reversal marker only after the TAHAWY claim is fully compensated. A paired minor-unit compensation marker and reviewed transition path must also satisfy the 0039 guard. Until those controls are defined, Association partial reversal is unavailable even if the generic BigInt validator passes.

No paired identifier, amount snapshot, migration, trigger, writer, or financial behavior was added. Static migration review only; no tests executed.


## Source-family authorization and immutable lineage review — 2026-11-09

A focused review of migrations 0066, 0071, 0131, 0137, 0148, 0149, 0150, 0155, and 0156 clarifies which evidence can authorize a future reversal and which evidence only explains attribution.

### Referral Tree

The aggregate `referral_tree_rewards` row is the financial entitlement. Its immutable child rows in `referral_tree_reward_path_contributions` explain the independent customer/merchant ancestry paths and their amounts; they are not separate financial destinations. The path facts carry allocation/order/aggregate identity, beneficiary, path kind and subject, child/depth/weight, amount/currency/rule, ordered edge/rule-version arrays, canonical path snapshot, path identity, and idempotency key. Migration 0148 enforces exact source linkage and the settlement commit guard requires child amounts to sum exactly to the aggregate.

Migration 0066 establishes the referral ancestry edges and protects their attribution facts. Migration 0071 adds the aggregate's exact TAHAWY amount and makes it immutable. Migrations 0131 and 0140 protect the aggregate identity and its relationship to the immutable reserve destination. These facts provide strong source/attribution lineage, but they do not identify an authorized human actor for a compensation, do not record a compensation-specific reason/case, and do not grant the original beneficiary or merchant owner permission to reverse the entitlement.

A future Referral Tree compensation must therefore bind to the exact aggregate reward ID and original claim ID (if claimed), and independently enumerate/reconcile all path-contribution children. It must not reverse or delete child evidence, mutate the aggregate amount, or treat each child as a separate cash/TAHAWY debit. It needs a separate append-only compensation fact with authenticated actor, capability/policy version, source-owner/beneficiary authorization decision, reason/case reference, source denomination and immutable currency-release provenance, canonical idempotency payload, and exact aggregate/child reconciliation snapshot.

### Transaction Referral

Migration 0150 establishes one aggregate financial reward per allocation/beneficiary and a separate immutable route-role evidence table. Each route role identifies the exact order snapshot, chain, fulfillment evidence, hop, sequence, participant role, source and receiving merchant, rule version, evidence snapshot, path identity, and idempotency key. Migration 0155 limits the horizontal beneficiary cohort to source merchants and excludes the terminal executor; route evidence still preserves both source and receiver roles. Migration 0156 blocks terminal status transitions until a dedicated source-family compensation workflow exists.

The route-role rows are evidence children, not additional financial destinations. A future Transaction Referral reversal must reconcile the aggregate reward to its complete exact source/receiver role set and order snapshot; it cannot infer an equal split among route roles or issue one financial reversal per role. Its source-family writer needs its own policy for which beneficiary/actor may request compensation, the exact partial amount domain, and how a final terminal marker relates to the aggregate. It must not reuse Referral Tree's vertical ancestry contract or Association's paired-amount contract.

### Authorization must be explicit, not inferred from ownership

The reviewed migrations establish immutable attribution and source integrity, not a complete compensation authorization model. The original merchant, beneficiary, order customer, referral parent, settlement service, and platform owner are different principals. A valid attribution edge does not automatically authorize any of them to initiate or approve a reversal.

Before a production writer is approved, the authorization matrix must explicitly identify:
- permitted initiator(s) for each source family and claim state;
- whether beneficiary, source merchant, order owner, or platform operator approval is required, and whether a second approver is required for high-value or disputed cases;
- service capability and policy version checked server-side (never accepted as a client assertion);
- immutable actor identity, role/capability snapshot, authorization decision, and reason/case evidence captured with the append;
- prohibition on self-approval where the initiator benefits from the destination or can alter the source;
- revocation/suspension behavior between request creation and commit;
- exact replay behavior when authorization state later changes, so an already committed same-key request returns its persisted result without reauthorizing or appending again.

No user-specific owner/beneficiary authorization policy is inferred or selected here. This is a required policy gate, not a decision to grant reversal rights to any role.

### Cross-family boundary

Referral Tree, Transaction Referral, Association, and TAHAWY component accruals remain distinct source families. Their evidence structures and amount domains are not interchangeable. A shared low-level idempotency/readback helper may be reusable, but source eligibility, actor authorization, partial amount representation, terminal marker, paired-ledger requirements, and reconciliation contract must be source-family-specific. Until each contract is independently approved and tested, the safest supported behavior remains fail-closed with no reversal writer.


## TAHAWY component accrual and surplus boundary review — 2026-11-09

Reviewed migrations 0064, 0068, 0091, 0156 and the exact-branch fulfillment writer in `src/lib/api/commerce.functions.ts`, plus `commission-tahawy.ts`, `referral-settlement-tahawy.ts`, and `partial-ledger-reversal.ts`.

### Component accruals are allocation-level snapshots, not beneficiary entitlements

At fulfillment, the writer creates exactly four `commission_component_accruals` rows in the same D1 batch as the commission allocation and fulfillment transition: project, referral_tree, transaction_referral, and association. Each row is keyed by allocation/component, references the order, snapshots an exact decimal-string TAHAWY amount, currency, and commission rule version, and is checked against the corresponding immutable amount on `commission_allocations`. The fulfillment guard and readback require all four component rows and exact amount equality.

These rows represent the component pools for one allocation. They do not identify the individual beneficiary, the beneficiary's exact reward row, the minor-unit paired amount, the Association matched merchant, or a specific child path/route role. A component accrual therefore cannot be treated as the direct source entitlement for a user-level partial reversal. At most it is a parent allocation/component conservation ceiling and reconciliation anchor. The actual reversal source must be a specific beneficiary reward (or a separately defined source-family entitlement), then reconcile back through its aggregate component and reserve/destination totals.

The schema permits canonical decimal text including zero, which is required because the writer inserts all four component rows even when a component pool is zero. Do not impose a positive-only constraint on these allocation-level snapshots without changing the writer's all-components invariant.

### Settlement and terminal controls are deliberately disabled

Migration 0091 blocks component accrual transitions to `eligible`, `payable`, or `paid`. Migration 0156 blocks insertion of a component accrual already marked `reversed` and blocks a first transition to `reversed`. These are fail-closed controls, not an implemented compensation protocol. No reviewed production writer provides a partial component-accrual reversal, beneficiary settlement, payout, or reserve release.

### Budget Surplus TAHAWY is a separate owner destination

`budget_surplus_tahawy_entries` is a separate immutable ledger with allocation/component/currency/reason/idempotency identity. It is not part of the beneficiary reward ledger and has no reviewed paired reversal protocol or actor/capability snapshot. The current fulfillment writer sends only the mathematically confirmed Association floor-division remainder to this ledger; no eligible Association recipients and other ambiguous cases remain governed by their own held/review paths.

A surplus row must not be reclassified as a beneficiary entitlement, used to increase a beneficiary's partial-reversal cap, or silently netted against a reward reversal. Any future correction to a surplus destination needs its own owner-authorized, append-only correction contract and conservation proof. It must not reuse a beneficiary compensation endpoint.

### Gap between the pure helper and production persistence

`partial-ledger-reversal.ts` is explicitly a pure validator: its own module contract says it does not persist, authorize, or settle. It requires a `currencyDefinitionVersion` in its input context, while the reviewed component accrual schema stores only currency and rule version and has no immutable currency-definition release identifier. No production caller or writer was found in the exact branch review. Consequently, the helper cannot be promoted as a production financial control merely because it performs exact BigInt arithmetic.

### Required production contract before implementation

For any beneficiary-level TAHAWY reversal, the design must bind the original immutable beneficiary entitlement, its exact source-family identity and amount, its associated minor-unit amount where applicable, source currency precision and immutable registry release, allocation/component parent, all child evidence, and the relevant reserve/destination entries. The transaction must append an actor-authorized compensation fact, enforce the cumulative cap under serialization, and reconcile the post-write state across both TAHAWY and minor-unit domains where they are paired. A component-pool snapshot is a ceiling, not a substitute for that beneficiary-level source contract.

No production code, migration, payout, terminal transition, or financial row was changed by this review.


### Clarification from the legacy-bridge SQLite prototype tests

The exact-branch test `tests/tahawy-partial-compensation-legacy-bridge.test.ts` applies the real 0072, 0079, and 0157 migrations to an in-memory fixture, then adds test-only bridge SQL. It is not a production migration or writer.

The prototype demonstrates that a claimed Referral Tree reward can remain held through partial compensation rows and that only an exact cumulative total equal to the claim can satisfy the prototype's replacement 0079 terminal guard. It also tests that legacy full reversal and partial rows cannot be mixed, over-cap appends fail, and same-key exact replay does not consume capacity twice.

Critically, the Association test deliberately keeps the real 0157 paired-projection freeze active. Even after the Association TAHAWY claim's partial rows sum to its exact full amount, the Association TAHAWY reward remains held because no paired minor-unit/TAHAWY compensation writer exists. This is affirmative evidence that the bridge does not complete Association reversal and must not be described as doing so.

The prototype still omits authenticated actor/capability authorization, immutable currency-definition release provenance from the real source reward, production API/readback integration, and a production migration. Its SQLite fixtures do not add missing production columns or prove hosted D1 concurrency/performance. Its results are test-design evidence only and do not authorize rollout.


### Additional schema-level limits confirmed in the accrual and surplus ledgers

The migration 0068 schema makes component accrual identity unique by `(allocation_id, component_key)` and by `idempotency_key`; the accrual's amount, currency, component, allocation/order links, and rule version are immutable. Its insert trigger requires exact equality with the corresponding allocation snapshot. These controls establish one original component snapshot per allocation, not a sequence of partial compensation facts.

The same migration makes Budget Surplus TAHAWY entries unique by `(allocation_id, component_key, reason)` and idempotency key, immutable, non-deletable, and currency-matched to the allocation. It does not itself bind the surplus amount to an explicit remaining-unearned balance, a specific beneficiary reversal, or a source-family compensation case. The fulfillment writer supplies a separate conservation check for the current Association remainder path, but that path-specific writer check must not be generalized into a database-wide surplus reversal contract.

This distinction matters for retries and future corrections: the current unique key prevents a second entry with the same allocation/component/reason, but it does not define how a reviewed correction is paired to a prior surplus entry, how an actor is authorized, or how the corrected destination is conserved. A correction design must define its own append-only correction identity and exact before/after balance proof; it must not update or delete the original surplus row.

The component accrual schema also has no beneficiary identifier, actor identifier, authorization snapshot, case/reason evidence, immutable currency-definition release identifier, or paired minor-unit entitlement reference. Those omissions are expected for an allocation-level component snapshot, but they make it unsuitable as a standalone partial-reversal source. The source of any beneficiary reversal must be a more specific immutable reward record with its own complete provenance.


### Transaction Referral has no reviewed beneficiary-level TAHAWY reward projection

The exact-branch fulfillment writer references `transactionReferralTahawy` only when it snapshots the allocation and inserts the single `commission_component_accruals` row for component `transaction_referral`. The reviewed API path does not create a per-beneficiary Transaction Referral TAHAWY reward row. The existing `transaction_referral_rewards` and `transaction_referral_reward_route_participants` are minor-unit financial/evidence structures; the route participant rows are not TAHAWY reward destinations.

Therefore, the current evidence supports an allocation-level TAHAWY component pool snapshot, but not an individually claimable Transaction Referral TAHAWY entitlement. No user-level TAHAWY partial reversal can be designed for this family until an approved beneficiary allocation rule and immutable per-beneficiary TAHAWY source ledger exist, and those rows reconcile to the component pool and exact route-role evidence. Do not infer that the minor-unit reward amounts can simply be converted at reversal time: currency definition, rounding/remainder policy, and immutable source-time conversion context must be established at accrual.

This is a source-model gap, not an invitation to create a new entitlement or change the existing 20% distribution policy.


## Transaction Referral beneficiary-to-route cardinality review — 2026-11-09

A deeper review of `transaction-referral-target.ts`, `transaction-referral-route-roles.ts`, `referral-distribution.ts`, migration 0150, and migration 0143 resolves an important ambiguity in the horizontal route model.

### One aggregate beneficiary reward can have multiple route-role evidence rows

The transaction-referral pool is split equally across the distinct server-verified eligible source merchants. The terminal executor is excluded from that eligible cohort. The reward table has one aggregate row per `(allocation_id, beneficiary_merchant_id)`; the reward amount is the beneficiary's complete entitlement for that allocation.

The route-role builder independently walks every hop and records a `source` role when the beneficiary is the hop's original merchant and a `receiver` role when the beneficiary is the hop's receiving merchant. Therefore, an intermediate merchant in a chain can have both roles (receiver on one hop and source on the next), and a merchant may have multiple evidence rows while still having exactly one aggregate financial reward. Role-row count is not a reward multiplier, payout count, or valid partial-reversal allocation key.

### Route evidence has bounded, contiguous topology

The shared validator requires one to three hops, sequence numbers exactly 1..N, attempt number equal to sequence, distinct hop/evidence identities, one order snapshot and chain, matching order/allocation identity, and each next hop's source equal to the previous hop's receiver. The SQL child table repeats the role/beneficiary constraints, binds each row to the exact fulfilled order snapshot and preparing settlement, and uses a canonical path identity over reward, snapshot, hop, role, and beneficiary. The settlement commit guard requires the complete exact role set and rejects missing or extra evidence.

A future partial reversal must bind to the aggregate reward ID and its beneficiary, not to an individual hop or role row. It must preserve the complete immutable route-role evidence set and reconcile it as attribution evidence only. It must not assume each source/receiver appearance earned an equal separate amount, nor infer a new beneficiary from route adjacency.

### Existing actor audit is a settlement-commit audit, not a compensation authorization record

Migration 0143 records the actor user ID for the single `preparing` → `committed` settlement action. Its guard binds that audit event to the settlement, allocation, order, idempotency key, action, and canonical timestamp. It does not record a compensation request, permission/capability snapshot, approval chain, reason/case, or source-owner consent. It must not be cited as evidence that a settlement actor or any route merchant is authorized to reverse a reward.

### Transaction Referral partial-reversal contract still requires a separate source policy

Before implementation, define whether a partial amount is denominated in the reward's minor-unit currency, TAHAWY, or both; how cumulative partials are capped against the aggregate reward; how any TAHAWY conversion is linked to the same immutable currency-definition release; and how the corresponding referral reserve reclassification and final terminal marker are represented without treating route-role evidence as money. The policy must also define who may initiate/approve compensation and whether a source/receiver merchant has any standing independent of being the aggregate reward beneficiary.

No route-role rows, reward rows, reserve balances, or financial statuses were modified. This was a static source/migration review only.


## Transaction Referral monetary source and reserve bridge — 2026-11-09

A further review of the exact-branch settlement planner/writer and migration 0150 establishes the present amount-domain boundary.

### The beneficiary reward is currently a minor-unit entitlement

The settlement planner receives the aggregate transaction-referral share in integer minor units, distributes it equally across the distinct verified eligible merchants, and stores one `transaction_referral_rewards.amount_minor` row per beneficiary. The writer snapshots the order currency and commission rule version, creates one exact reserve reclassification to that reward, and inserts all rows in the same D1 batch as the held settlement and route-role evidence. The schema requires the reward currency/order/allocation to match, limits the aggregate to the transaction-referral component and overall referral reserve, and requires the matching held-reserve reclassification.

This establishes the source candidate for a minor-unit partial compensation: the immutable aggregate reward row, identified by reward ID, allocation ID, beneficiary merchant ID, currency, and rule version. The source amount is the reward's original `amount_minor`, not the sum of route-role rows and not the entire transaction-referral pool. The current writer has no partial-reversal amount or cumulative compensation counter, so no partial amount can safely be accepted yet.

### The reserve reclassification is a one-time held-destination bridge

The original reclassification moves the exact reward amount from the referral reserve's held balance into an immutable reward destination as part of settlement commit. It is not itself a payment or a beneficiary payout. The writer verifies that the reserve remains in `reserved` state, gross equals the referral share, consumed equals that referral share, and pending is zero after the complete held settlement. This is the initial allocation/reclassification conservation proof; it is not a reverse-flow protocol.

A future partial compensation cannot simply append another negative or positive reclassification against the original destination, mutate the old row, or mark the reward reversed after the first partial. It needs a new immutable compensation ledger and a defined destination for recovered value (for example, restore a specifically identified reserve balance or another approved destination), with exact before/after conservation and terminal handling only when cumulative compensation equals the full source amount. No such destination or reverse reserve operation is currently defined in the reviewed code.

### TAHAWY has no beneficiary-level pair to this minor-unit reward

The transaction-referral reward row stores `amount_minor` and currency only. The four `commission_component_accruals` rows are allocation-level TAHAWY component snapshots; they do not allocate the transaction-referral TAHAWY pool to the same merchant beneficiaries or to the minor-unit reward IDs. The route-role evidence also contains no TAHAWY amount. Therefore, the current schema does not prove a one-to-one or proportional pair between a beneficiary's transaction-referral minor-unit reward and any TAHAWY entitlement.

Do not calculate a beneficiary TAHAWY reversal by applying the reward's minor-unit percentage to the component-level TAHAWY pool: equal merchant distribution, integer remainder, component-level rounding, and beneficiary identity are not captured as a paired immutable fact. If the product policy requires TAHAWY to follow each beneficiary reward, a separate immutable beneficiary-level TAHAWY allocation and deterministic pair identity must be designed first. If TAHAWY is not part of this source family's compensation, the policy must explicitly say so rather than infer it from the aggregate component accrual.

### Source eligibility and terminal status

The current Transaction Referral reward is created as `held`; the payout transition is blocked, and terminal `cancelled`/`reversed` states are immutable. Existing cancellation/reversal guards require exact compensating evidence from the older compensation contract; they do not implement cumulative partial compensation. A partial design must keep the source non-terminal while a positive remainder exists, prohibit over-compensation, and permit a single exact full-compensation terminal transition only when the cumulative amount equals the immutable source amount and all required destination, audit, and paired-domain proofs pass.

No source row, reserve balance, reward status, TAHAWY amount, or financial destination was changed. Static review only; this section defines constraints, not an approved financial destination or production writer.


### TAHAWY aggregation claim coverage is explicitly narrower than Transaction Referral

Migration 0072 restricts `source_entitlement_type` to `association_reward_tahawy` and `referral_tree_reward`; Transaction Referral reward IDs are not accepted as claim sources. Migration 0079 likewise installs claim-compensation guards for Referral Tree and Association only. This confirms that no beneficiary-level Transaction Referral TAHAWY claim/reversal contract currently exists; it is not merely a missing join in the current read model.

For the two supported source families, the aggregation book permits only one claim per source entitlement and one reversal per claim. Its reversal trigger requires exact equality with the original claim across account, route choice, source identity, full TAHAWY amount, optional source minor amount, currency, precision, FX snapshot/context, and policy version. That is a full exact claim compensation contract, not a partial reversal facility. The partial-reversal architecture must not weaken the unique index or exact-match trigger to accommodate incremental compensation. If partial source compensation must coexist with a claimed TAHAWY amount, a separate append-only partial-compensation ledger and a carefully specified bridge to the final single exact claim reversal are required.

This does not authorize adding Transaction Referral to the TAHAWY claim enum. Doing so would require a separately approved beneficiary-level TAHAWY allocation source, source-time currency provenance, paired amount policy, account ownership semantics, and claim/reversal writer coverage.


## Referral Tree partial-compensation compatibility with immutable path evidence — 2026-11-09

The Referral Tree aggregate reward is the monetary source; its path-contribution rows are immutable attribution evidence. Migration 0148 requires the sum of all path contribution amounts for an aggregate to equal the aggregate reward amount at settlement commit, and independently makes every path row append-only. It also binds each contribution to the exact held reward, its reserve reclassification, allocation/order, beneficiary, and ancestry snapshot.

Consequently, partial compensation must not reduce `referral_tree_rewards.amount_minor`, rewrite a path contribution amount, delete a path row, or reinterpret a path role as an independent compensation target. The original path rows must remain a faithful record of how the original aggregate entitlement was earned. The compensating facts need their own append-only rows keyed to the aggregate reward ID and beneficiary, with a positive amount, currency/precision and currency-definition provenance, policy version, idempotency identity, actor authorization reference, reason/case reference, and an explicit destination ledger reference. Cumulative compensation must be computed exactly against the immutable original reward amount; any excess must abort atomically.

Migrations 0122/0123 make the reserve reclassification append-only and use it as the original held-reserve-to-destination conservation bridge. Migration 0130 requires exact reclassification evidence for changes to reward allocation/order/amount/currency while a matching held v2 reserve exists. Migration 0140 protects reward identity. These controls mean that the existing reward and its original reclassification cannot serve as a mutable running balance or as the reverse-flow journal. A separate compensation/destination ledger pair and a new conservation guard are required.

### Full-compensation terminal gate when TAHAWY was claimed

Migration 0152 permits a TAHAWY aggregation claim only against the exact held Referral Tree beneficiary source. Migration 0079 blocks the source's first transition to `cancelled` or `reversed` while a claim exists unless the exact compensating TAHAWY reversal row already exists. Migration 0072 allows only one exact full reversal per claim and checks all original claim context. Thus, the full-compensation transaction must coordinate (atomically) the complete minor-unit compensation, its approved destination entry, the exact full TAHAWY claim reversal where applicable, and the source's single terminal transition. A partial minor-unit compensation must leave the source held and must not create a partial row in the legacy TAHAWY aggregation book.

This establishes a compatibility constraint, not a complete approved implementation. The exact reserve-restoration destination, whether Referral Tree partial compensation also has a beneficiary-level TAHAWY mirror, authorization roles/thresholds, and currency-definition release provenance remain unresolved. No production writer, schema, source reward, reserve, or ledger was changed.


## Referral reserve request evidence — proposal boundary — 2026-11-09

Before any source-specific reversal persistence is implemented, the request schema must separate request lifecycle, approver decision, execution lifecycle, and source lifecycle. A request withdrawal before approval is an append-only request event, not a reserve status transition. The existing reserve status contract remains reserved/released/reversed, and migration 0029 continues to block reversed until a reviewed workflow is implemented.

Candidate reason taxonomy for owner/finance/legal review (not yet approved): duplicate entitlement; incorrect referral attribution; eligibility failure discovered after hold; source transaction correction/cancellation; administrative/data-integrity correction. The request must reference exact reserve/allocation/order/component identities, immutable source/attribution/eligibility evidence, exact positive minor-unit amount, currency and source-time currency-definition release, authenticated requester, reason/narrative, evidence references, and durable idempotency. The server must resolve source facts, amount, beneficiary and authority; none may be accepted as caller-authoritative.

Do not implement a catch-all reason, do not equate buyer refund with referral reserve reduction, and do not infer requester eligibility from the settlement merchant actor check. The requester class and accepted evidence for each reason remain source-policy decisions. This section is a design proposal only and adds no schema or writer authorization.
