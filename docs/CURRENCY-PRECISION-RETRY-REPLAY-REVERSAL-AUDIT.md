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
