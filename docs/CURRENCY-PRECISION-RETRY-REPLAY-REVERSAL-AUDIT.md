# Currency Precision — Retry, Replay, Lost-Acknowledgement and Reversal Audit

Date: 2026-11-10  
Reviewed baseline: `fe5e1728e21160392dc756dbba396a72c2786e58`  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Status: static source, migration and existing-test documentation audit only

## Executive result

Retry and recovery controls are materially stronger than simple duplicate suppression in the referral-settlement and FX-conversion writers. However, they currently prove exactness only over the fields that exist today. Because source-time currency-definition release identity is absent from the authoritative source rows, no current replay or recovery path can prove that the original currency precision authority is preserved.

The partial-reversal helper is a pure validator, not a persistence workflow. It compares a caller-provided release ID to the original earning's release ID, but explicitly does not authenticate registry membership. The production reversal writer/API and database persistence contract remain absent.

## Writer-by-writer findings

### 1. Referral reserve settlement

File: `src/lib/commerce/referral-settlement-writer.ts`.

- The deterministic idempotency identity is allocation-scoped.
- Before reporting a prior settlement as repeated success, the writer rebuilds expected settlement facts from server-read attribution and checks the exact header, reserve identity, reward rows, path contributions, transaction route-role rows, reclassifications, surplus entries, audit actor/action/timestamp, reserve balances, and conservation totals.
- Ambiguous batch outcomes use the same database handle for exact readback. A partial or unavailable readback is not accepted as success.
- This is a strong existing recovery pattern. It does not compare a currency-definition release because neither allocation nor descendants currently contain that source-time tuple. It compares currency code and amount only.

**Disposition:** preserve this readback contract. When precision provenance is introduced, include the allocation's immutable precision tuple in expected source facts and ensure every duplicated child currency context is compared to its allocation. Do not add redundant release fields to reserve rows if their immutable allocation FK remains the authoritative context.

### 2. TAHAWY aggregation claim replay

File: `src/lib/api/commerce.functions.ts`, `recordMyTahawyAggregationChoice`.

- Existing-key replay checks authenticated account, route choice, source family and source entitlement ID, then returns the stored claim ID, amount, currency and minor digits.
- On an insert conflict, the read-after-conflict path checks the same request identity and returns the persisted row as the canonical replay result.
- The new-claim path loads the source entitlement and exact beneficiary, checks held status and fulfilled order, and for Association joins its paired minor-unit pool projection.
- It then derives `source_minor_digits` at claim time through runtime `getCurrencyMinorDigits(source.currency)`. The source entitlement/allocation does not provide a historical precision release.

This replay design intentionally does not accept amount/currency/digits from the client, so it is not a client-payload comparison omission. The actual provenance defect is upstream: the stored digits were resolved from runtime metadata rather than copied from the original immutable source allocation. Replaying the same claim merely reuses that previously persisted runtime-derived value; it cannot establish the source-time currency definition.

**Disposition:** retain server-derived source ownership and exact request-identity checks. A future release-aware claim must join the source entitlement to its immutable allocation/order context and persist that authoritative release ID and digits. The release tuple must participate in the source/claim consistency guard and reversal equality. Existing legacy claims remain release-unverified.

### 3. Currency conversion retry and ambiguous-write recovery

Files: `src/lib/commerce/currency-conversion-writer.ts` and `src/lib/commerce/currency-conversion-idempotency.ts`.

- Logical identity is purpose + reference type + reference ID + rate snapshot ID.
- Payload equality checks source/target amounts, currency codes, minor digits, rounding rule and conversion-rule version.
- The writer loads the immutable FX snapshot, verifies pair identity and exact conversion arithmetic, uses a unique logical identity for concurrency, then reads back the created row.
- After an insert error, it reads the winning row and reuses it only if the complete currently persisted payload matches.
- Settlement-purpose conversions remain rejected by both the application writer and migration guard.

The precision fields in this exact-retry contract are still validated against runtime `Intl` metadata. The FX snapshot pins a rate pair, not the currency-definition releases of its source and target legs. Two definitions with the same code and exponent but different release IDs are indistinguishable to the current identity and payload comparison.

**Disposition:** extend future exact retry/readback equality with source and target definition-release IDs, and bind each to the matching immutable FX snapshot leg. Preserve the current duplicate rejection, arithmetic validation, immutable writes and settlement fail-closed guard. Do not replace the current insert-conflict/readback design with upsert.

### 4. TAHAWY currency-context aggregation

File: `src/lib/commerce/tahawy-aggregation.ts`.

The current grouping key is `source_currency:source_minor_digits`. Entries with the same currency code and exponent but different currency-definition releases would be merged. This is a concrete future multi-release aggregation defect, not a current finding of incorrect live-currency payout.

**Disposition:** the grouping key and returned context must include the immutable release ID. Unknown legacy release contexts must remain separate/unknown and must not be silently assigned the active release.

### 5. Partial reversal validation and production boundary

File: `src/lib/commerce/partial-ledger-reversal.ts`.

- The helper parses canonical decimal strings into BigInt, enforces consistent amount scale, currency, minor digits and release ID, and prevents cumulative reversals from exceeding the original earning.
- Its own module comment explicitly says the release ID is caller-supplied equality context, not proof of registry membership.
- It does not persist, authorize, serialize concurrent append operations, or provide lost-ack readback.
- The current branch's reversal authorization and source-family reviews continue to identify no production partial-reversal writer/API. The legacy TAHAWY bridge is a test-local SQLite prototype only.

**Disposition:** do not expose this helper as a production reversal endpoint. A future server-only writer must resolve the original earning and release from trusted immutable storage, serialize the append/cumulative check, enforce source-family paired projections, persist authorization evidence and idempotency identity, and provide exact post-commit readback. It must not trust a release ID or actor ID supplied by the caller.

## Cross-cutting controls to preserve

1. Immutable original earnings; append-only compensating entries.
2. Exact source family, beneficiary, order/allocation lineage and source amount.
3. Existing terminal-state and paired Association guards (including 0079 and 0157); no blanket trigger changes without source-specific policy.
4. Unique idempotency identity plus exact readback after ambiguous writes.
5. No conversion settlement or live-currency payout through reporting/TAHAWY paths.
6. No arithmetic using floating-point for exact ledger amounts.
7. No historical release backfill from today's `Intl`, currency code, or hard-coded EGP exponent.

## Prioritized implementation gates

- **P0 — source tuple:** define and approve the immutable currency release catalogue, provenance evidence, release lifecycle and legacy-unknown treatment; then carry the tuple product → order → allocation.
- **P0 — descendants:** prove the allocation lineage for all financial descendants; extend only duplicated-context guards, not every table mechanically.
- **P0 — FX:** pin source and target currency releases on trusted immutable quote snapshots; extend conversion payload and exact retry equality.
- **P0 — TAHAWY:** derive claim precision from source allocation, include release identity in claim/reversal checks and aggregation grouping.
- **P1 — reversal persistence:** after source-family policy and authorization evidence are complete, design a production append-only writer with concurrency serialization, exact replay and commit-then-lost-ack recovery. Keep Association paired controls separate.
- **P1 — regression suite:** add same-code/same-digit/different-release tests across claim replay, FX retry, TAHAWY grouping, reversal equality, and historical unknown records; add populated migration-upgrade fixtures as well as clean-install migration tests.

## Verification boundary

Static inspection of the named source files, current migrations, and existing design/test documentation only. No Bun test command was run in this audit. No schema, runtime, writer, test, policy, currency release, product/order, financial row, settlement, reserve, payout, deployment or merge was changed. No live or hosted D1 behavior is claimed.


## Populated historical-migration and upgrade-fixture audit — 2026-11-10

Files reviewed: `tests/migration-historical-backfill.test.ts`, `tests/schema.test.ts`, `tests/currency-conversion-writer.test.ts`, and `tests/tahawy-currency-context-reversals.test.ts`.

### Existing historical fixture strengths

- The 0005 fixture creates users before the Association membership migration and verifies only historical merchants are backfilled, while later merchants follow the new trigger.
- The 0064 fixture creates an aggregate legacy commission allocation before the component migration and verifies that the old aggregate referral amount is preserved without inventing split subcomponents or TAHAWY amounts.
- The 0071 fixture creates a populated Referral Tree source before its compatibility TAHAWY migration, then carries that database through the remaining migration tail. It verifies the original source, order, allocation and reserve amounts/statuses remain unchanged.
- That same 0071 fixture exercises a post-migration claim/reversal contract on a newly seeded held source and verifies exact compensation, immutable claim facts and terminal-state behavior.
- The 0078 fixture creates a populated Association minor-unit and TAHAWY reward context and carries it through the migration tail, checking paired-source history and constraints.
- The schema suite applies every current migration in deterministic lexical filename order to a clean in-memory SQLite database, checks unique filenames, and records the known duplicate numeric prefixes rather than renaming historical files.
- The currency-conversion writer suite also applies the full current migration chain before its retry, conflict, lost-ack simulation, exact integer and settlement-blocking cases.

### Missing coverage for the future currency registry

These are meaningful migration tests, but none can prove compatibility for a registry migration that does not yet exist:

1. No populated pre-registry checkpoint currently creates products, orders, commission allocations, reserves, Association rewards, FX snapshots/conversions and TAHAWY claims, then upgrades them through a future registry migration while proving every legacy financial fact remains byte/value identical.
2. No test currently asserts that legacy rows receive an explicit unknown/unverified precision state rather than a fabricated active release. The current schema has no release fields or registry tables to express that state.
3. The 0071 fixture's claim uses a manually supplied `source_minor_digits: 2` after the full migration tail. That is a test fixture value for the existing claim contract; it is not a migration-derived source-time precision snapshot and does not prove provenance for the older Referral Tree reward.
4. The 0078 Association fixture similarly preserves amount/currency and paired TAHAWY facts but has no release identity. Its preservation assertions must be extended to prove both paired projections remain linked to the same source-time precision context once that context exists.
5. The FX writer fixture validates current runtime-derived precision and full-chain clean installation. It does not create a pre-registry FX snapshot/conversion before upgrade and does not test legacy unknown release handling.
6. The TAHAWY currency-context reversal tests distinguish currency code and exponent, but not same-code/same-exponent records belonging to different immutable registry releases.

### Required upgrade test design (do not implement before schema contract approval)

Use a populated checkpoint immediately before the first approved registry migration. Seed at least:
- one legacy product and a later-edited product price, with an order created before the edit;
- accepted and fulfilled orders with immutable commercial snapshots;
- commission allocations and each relevant held descendant (component accrual, reserve, Referral Tree, Transaction Referral and Association minor/TAHAWY pair);
- a legacy FX snapshot and reporting conversion;
- a legacy TAHAWY claim and its exact reversal where permitted.

After applying the registry migration and all later migrations, assert:
- all pre-existing amount, currency, rule version, idempotency key, source ID, status, timestamp, and lineage values are unchanged;
- every legacy source is represented as unknown/unverified provenance, not assigned today's release or an assumed EGP release;
- old orders remain pinned to their original commercial snapshot despite later product edits;
- Association's minor-unit and TAHAWY projections remain paired and are not independently upgraded into different precision contexts;
- reporting conversions remain reporting-only and do not create wallet, payout or settlement effects;
- immutable/append-only triggers and all existing guards remain installed;
- a newly created post-activation source can use only an explicitly active and supported release;
- same currency/exponent but different release IDs remain separate in grouping and fail exact replay/reversal equality;
- populated-upgrade behavior is tested separately from clean-install behavior.

The fixture must be built from an actual historical migration checkpoint, not by inserting rows into the latest schema and calling them legacy. Preserve a second clean-install migration test. Include failure assertions that the upgrade is atomic and leaves the database unchanged if a required backfill/guard step fails.

**Disposition:** historical migration coverage is substantial and should be extended, not replaced. The missing registry upgrade fixture is a known future implementation gate, not evidence that current historical migrations corrupt data. No test, migration or runtime change was made in this audit.


## Product price edit and order snapshot path — 2026-11-10

A bounded source trace of `src/lib/api/commerce.functions.ts`, `src/routes/dashboard.tsx`, `migrations/0002_commerce_core.sql` and `migrations/0062_order_snapshot_immutable.sql` found:

- The current merchant UI exposes product creation and deletion/pausing; no product price-edit action was found in the reviewed dashboard component.
- The reviewed commerce API exposes `createProduct`, which currently converts a major-unit price using two digits and persists currency `EGP`. Its other product update in the reviewed module is the stock decrement/restoration path; deletion changes status and `deleted_at`. No product price/currency edit handler was found in that module.
- Order creation reads the current product `price_minor` and `currency`, calculates payable totals from that captured row, then atomically compare-and-swaps stock using the same product ID, owner, price, currency and canonical identity before inserting the order with unit price, total, commission basis and currency. A concurrent price/currency change causes the stock update not to match, so the order insert's `WHERE changes()=1` does not proceed.
- Migration 0062 makes the order's commercial snapshot immutable, including product, merchant, quantity, unit price, total, currency, commission basis, canonical product and referral code (subject to its narrow legacy commission-basis initialization exception).

**What this proves:** once an order is created through the reviewed handler, later product changes cannot rewrite that order's commercial snapshot. The order path also prevents a price/currency race between product read and stock reservation.

**What it does not prove:** a prospective product-price edit workflow is currently implemented, or that product rows are protected from arbitrary direct SQL updates. The inspected product schema has a mutable price/currency row and no price-revision table in the reviewed base migration. This review did not exhaustively prove the absence of every possible trigger or writer elsewhere in the repository.

**Registry consequence:** a future approved product edit must atomically update the current listing tuple for new orders only, while existing orders remain bound to their captured tuple. The product row must carry the verified precision release used by new orders; the order insert must copy that exact tuple in the same stock compare-and-swap transaction. No historical order may be reconstructed from the product's current price or currency metadata.

**Disposition:** current EGP-only creation behavior and order snapshot guards are preserved. No product editing endpoint, migration, trigger, product/order row or runtime behavior was added or changed. Static inspection only.
