# Currency Release Provenance — FX and TAHAWY Implementation Gap

Date: 2026-11-09
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`

## Scope and evidence

Static inspection of:
- `src/lib/commerce/tahawy-aggregation.ts`
- `src/lib/commerce/currency-conversion-writer.ts`
- `src/lib/commerce/currency-conversion-idempotency.ts`
- `tests/tahawy-aggregation-book.test.ts`
- `tests/currency-conversion-writer.test.ts`

This is source inspection only. No Bun tests were executed and no schema, runtime behavior, or financial state was changed.

## Confirmed implementation gaps

### TAHAWY aggregation context

`TahawyCurrencyContextEntry` currently carries only `source_currency` and `source_minor_digits`. `summarizeTahawyAggregationByCurrencyContext` groups by `${source_currency}:${source_minor_digits}`. It therefore merges two entries whose code and exponent match even if their immutable currency-definition releases differ.

Required future context key:
`(source_currency, source_minor_digits, source_currency_definition_release_id)`.

The pure helper should require a non-empty canonical release ID once the registry contract exists. It must not infer or fetch a release itself; the ledger/read-model caller must supply a release ID resolved from trusted persisted source evidence. Output should retain the release ID so downstream callers cannot accidentally collapse the contexts again.

### FX conversion writer

`persistCurrencyConversion` reads the immutable rate snapshot's ID, currency pair, and scaled rate. It resolves both minor-unit exponents through runtime `getCurrencyMinorDigits()`, compares them with request digits, and persists source/target digits without source/target definition-release IDs.

The conversion idempotency identity is currently `(purpose, reference_type, reference_id, rate_snapshot_id)`. Payload equality compares amounts, currency codes, minor digits, rounding rule, and conversion-rule version. It cannot detect a changed source or target definition release when the currency code and exponent remain unchanged.

Required future contract:
- Persist source and target definition-release IDs on the conversion, or reference immutable release-bound source/target definition evidence with equivalent guarantees.
- Resolve both IDs server-side from trusted immutable rate/source evidence; never trust client-supplied release IDs.
- Include both release IDs in exact retry equality and post-write readback.
- Ensure the rate snapshot itself pins the release identity for each currency leg, or establish an equally strong immutable FK ancestry.
- Preserve the existing reporting/comparison-only scope and settlement fail-closed behavior.

### Existing test coverage boundary

The FX writer tests already cover exact retry, concurrent exact retries, conflicting payloads, ambiguous/lost acknowledgement reconciliation, int64 bounds, runtime precision mismatch, rate-snapshot pair mismatch, and settlement rejection. These are useful foundations but do not cover release identity.

The TAHAWY book tests exercise source ownership, exact beneficiary/amount, held-source constraints, reservation and compensation, but fixtures do not carry a currency-definition release ID. They cannot detect cross-release aggregation.

## Required regression cases after registry schema is approved

1. Same code + same exponent + different release IDs produce separate TAHAWY aggregation contexts.
2. Same logical FX identity + identical source/target release IDs reuses the original row.
3. Same logical FX identity + changed source release ID conflicts and leaves the original row unchanged.
4. Same logical FX identity + changed target release ID conflicts and leaves the original row unchanged.
5. Release IDs are resolved from trusted persisted source/rate snapshot evidence; forged caller values cannot select them.
6. Existing reporting conversions and historical TAHAWY claims remain readable after a release is superseded or suspended for new transactions.
7. Settlement remains rejected in both application and database boundaries.

## Gate

This finding belongs after the approved immutable currency-release governance and source-time tuple design, and before FX/TAHAWY production writer changes. It does not authorize a migration, currency activation, historical backfill, conversion writer change, TAHAWY claim/reversal, settlement, payout, or money movement.

Verification classification: **static source review only; tests not run; no implementation change**.


## 2026-11-09 — exact FX/gold/TAHAWY migration-chain cross-check

Additional static inspection of the actual checked-in migrations on this branch:

- `0018_currency_conversion_snapshots.sql` creates immutable `exchange_rate_snapshots` and `currency_conversions`. The rate snapshot binds currency codes, scaled rate, source reference and effective/capture timestamps. The conversion binds amount, source/target currency, minor digits, rounding and conversion-rule version. Neither row contains a currency-definition release ID.
- `0019_gold_reference_fx_fallback.sql` creates immutable gold price snapshots with currency + minor digits, and gold conversion rows linked to source/target price snapshot IDs. Neither gold price snapshot carries a currency-definition release ID.
- `0020_gold_reference_timestamp_instant_match.sql` and `0026_gold_effective_instant_comparison.sql` replace the gold-conversion guard so it compares valid effective instants using `julianday()`, rather than timestamp text. `0021_currency_snapshot_timestamp_integrity.sql` requires valid FX/gold timestamps and capture time at or after effective time. `0027_gold_timestamp_precision.sql` rejects gold timestamp precision finer than milliseconds because SQLite instant comparison is millisecond-limited.
- `0022_currency_conversion_idempotency_payload.sql` rejects any second row with the same logical conversion identity at the database boundary. Exact retry reuse is therefore an application read/reconcile behavior, not a database upsert. It checks duplicate identity but cannot compare a missing release tuple.
- `0023_currency_conversion_rule_version.sql` pins `fx-minor-units-v1`; `0024_gold_reference_conversion_rule_version.sql` pins `fx-gold-reference-v1`; `0025_gold_same_currency_identity.sql` enforces identity for same-currency gold conversion.
- `0052_currency_conversion_settlement_fail_closed.sql` rejects `purpose='settlement'` directly in SQLite. This must remain intact in any future additive migration.
- `0073_currency_conversion_canonical_identity.sql` rejects surrounding whitespace in conversion reference identity.
- `0074_tahawy_aggregation_fx_snapshot_consistency.sql` checks a TAHAWY claim's FX snapshot against source currency, rate source and exact `effective_at` text. It does not check currency-definition release identity. Its exact-text timestamp equality is stricter than the gold instant-equivalence rule; preserve this historical predicate unless a separately reviewed compatibility decision explicitly changes it.
- `0072_tahawy_aggregation_book.sql` stores source currency and digits plus optional FX snapshot metadata; `0079_tahawy_source_reversal_requires_compensation.sql` requires exact claim compensation before terminal source reversal. Future release identity must join the immutable claim and reversal equality tuple; legacy rows remain unknown rather than being backfilled by inference.

### Migration design consequences

1. Add release references only to new FX/gold snapshot and conversion evidence through a coordinated additive schema contract. Do not update old snapshots or conversions to point at the current release.
2. Enforce each new snapshot's currency, digits and release ID against the exact immutable release-scoped definition. A rate snapshot has two currency legs; a gold price snapshot has one. A gold conversion should derive each leg's release identity through its respective price snapshot and verify the full tuple.
3. Preserve current uniqueness/idempotency identities and extend payload equality/readback with source and target release IDs. Do not replace the current duplicate rejection with an upsert.
4. Keep both arithmetic rule-version guards, all timestamp integrity/precision guards, canonical reference identity, same-currency identity, immutable update/delete guards, and settlement fail-closed trigger.
5. Extend TAHAWY claim/reversal matching to include source release identity and ensure any FX evidence remains tied to the exact source definition. Historical claim rows with no release remain readable but cannot be treated as release-proven.
6. Add regression coverage for offset-equivalent gold timestamps, malformed/capture-before-effective timestamps, sub-millisecond rejection, exact FX retry vs changed-release conflict, gold source/target release mismatch, TAHAWY source release mismatch, and settlement rejection at application + database boundaries.

**Disposition:** migration-source review only. No migration, writer, test, snapshot, conversion, TAHAWY claim, registry release, or financial state changed. No Bun tests were run.

## 2026-11-09 — TAHAWY source-claim and terminal-state migration cross-check

Static inspection of the actual migration filenames and test sources corrected the expected sequence: migrations 0075–0078 are source-owner, Association pool-context, active-source, and aggregate-pool guards; 0080 is `0080_tahawy_source_terminal_states_immutable.sql`; 0152 is `0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql`; 0156 and 0157 are the fail-closed terminal and paired Association controls; 0159 is the exact decimal pool-sum correction.

### Confirmed guard chain

- 0075 requires a claim to match an existing source entitlement, exact beneficiary/account, TAHAWY amount, source currency, and (for Referral Tree) source minor amount.
- 0077 rejects cancelled/reversed source rows for new claims. 0117 requires the source order to be fulfilled. 0119 requires exact source minor amount and currency. 0152 replaces 0116's permissive held-source predicate with exact source-family + beneficiary + `status='held'`.
- 0116 reserves a claimed source against legacy eligible/payable/paid release. 0079 requires an exact compensating TAHAWY book reversal before a claimed Referral Tree cancellation/reversal or claimed Association reversal. 0080 prevents reopening Referral Tree cancelled/reversed and Association reversed rows.
- Association TAHAWY has two projections. 0038 makes the minor-unit Association reward terminal status immutable; 0157 blocks every new first transition of the TAHAWY Association projection to reversed until paired minor-unit + TAHAWY controls exist. Existing historical divergence is intentionally preserved, not backfilled.
- 0156 blocks direct terminal inserts for Referral Tree and Transaction Referral, direct reversed Association TAHAWY and component-accrual inserts, and first unreviewed terminal updates for Transaction Referral and component accrual. Its comment explicitly preserves the claim-scoped 0079 Referral/Association contract.
- 0159 replaces the TAHAWY Association arbitrary-precision pool guard and adds the matching Budget Surplus pool guard, summing both projections as canonical decimal strings without SQLite INTEGER/REAL aggregation.

### Remaining Referral Tree first-terminal transition gap

The checked-in 0156 guard blocks direct terminal inserts for Referral Tree, but does not block an unclaimed held Referral Tree row's first update to `cancelled` or `reversed`. Migration 0079 only requires compensation when a matching TAHAWY claim exists; 0080 prevents reopening after a row is already terminal. The integration test `tests/tahawy-claim-source-context.integration.test.ts` checks 0156's Referral Tree terminal insert and tests first terminal updates for Transaction Referral/component accrual, but does not assert the equivalent Referral Tree first-update rejection. Existing `tests/tahawy-aggregation-context-integrity.test.ts` intentionally exercises unclaimed cancellation and claimed cancellation/compensation. This is a known, bounded source-family policy gap, not evidence that a blanket trigger should be added.

Required next decision/design: define permitted Referral Tree first-terminal transitions for unclaimed sources, including actor authorization, reason/evidence, and whether cancellation differs from reversal. Then add full-chain SQLite regressions for held→cancelled and held→reversed with and without claims, exact compensation, unchanged row on rejection, and compatibility with 0079/0080/0152/0156. Do not add a blanket trigger before that source-family policy is approved.

### Verification boundary

The test sources use full numeric-order migration application in `tahawy-aggregation-book.test.ts` and focused real-migration subsets in `tahawy-claim-source-context.integration.test.ts`; Association pool tests cover exact sum, over-cap, large decimal values, and Budget Surplus remainder. These are test definitions only: no Bun command was executed in this review.

### Referral Tree authorization dependency reconciliation — 2026-11-09

The general request/approval/execution/audit role separation has since been explicitly owner-approved in `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md`; it is not an unresolved generic role decision. The remaining Referral Tree first-terminal gate still needs source-specific requester eligibility, cancellation-versus-reversal reason/evidence semantics, and immutable linkage to the aggregate reward, path children, order/allocation and reserve reclassification. This policy clarification does not authorize a trigger, migration or writer and does not supersede P0-A currency-release provenance.

## 2026-11-09 — first-primary session alignment for currency-dependent endpoints

A fresh call-path inspection found three related endpoints that previously resolved the authenticated user through the default database handle and then performed currency-dependent source reads/writes through a separately acquired default handle:

- `createOrderReportingConversion`: authenticated merchant, fulfilled order, exchange-rate snapshot, conversion write and readback.
- `getMyTahawyAggregationLedgerStatus`: authenticated account and TAHAWY ledger projection.
- `recordMyTahawyAggregationChoice`: authenticated account, existing idempotency row, source entitlement/order, and TAHAWY claim insert/retry readback.

These endpoints now acquire `requireDb().withSession("first-primary")` first and call `currentUser(db)` on that same session. All subsequent queries and writes in each handler use that same `db` handle. Added source-contract regression assertions in `tests/commerce-security.test.ts` for the order of session creation, session-bound authentication, source reads and claim/conversion writes.

This is a bounded session-consistency correction. It does **not** repair the underlying currency provenance gaps: reporting conversion still resolves digits from runtime Intl/ICU rather than an immutable source-time release; TAHAWY claim still derives digits at claim time and does not join the exact commission allocation precision snapshot; same-code/same-digit TAHAWY contexts still lack a release ID. Those remain fail-closed design gates before any registry migration or production currency-writer expansion.

**Verification:** source and test edits are committed; tests were not executed in this review. No migration, registry seed/activation, currency enablement, conversion/claim balance change, payout, live-currency settlement or money movement occurred.

## 2026-11-09 — allocation-to-reserve currency provenance inventory (source and schema trace)

### Current source-of-truth facts

The current commerce path is materially narrower than a general multi-currency ledger:

- `createProduct` validates the entered major-unit price using a hard-coded precision of 2 and inserts product currency as literal `EGP`. The order/commission path therefore currently originates from an EGP-only product-price path, not a selectable per-product currency registry.
- Order financial snapshots preserve integer `unit_price_minor`, `total_minor`, `currency` and the accepted commission basis. Migration 0008 requires a new allocation to match an accepted order's gross amount and currency; later order/allocation guards make those facts immutable.
- `commission_allocations` preserves `currency`, gross/commission/component amounts, split/rate versions and TAHAWY component strings. It has no `minor_digits`, currency-definition ID, registry release ID, effective interval, or precision-policy version.
- `commission_reserves` inherits its denomination only indirectly through `allocation_id`; its row stores amount/bucket/reason/status but no currency, digits or release provenance. This indirection is safe only while the allocation's currency identity remains immutable and every reader joins the exact allocation.
- Minor-unit reward projections (`referral_tree_rewards`, `transaction_referral_rewards`, `association_pool_rewards`, component accruals and referral reserve reclassification rows) carry currency and source/allocation IDs but do not independently store precision/release provenance. Their guards mostly enforce currency equality with the allocation.
- TAHAWY component accrual and Association TAHAWY rows preserve arbitrary-precision TAHAWY amounts and currency, but not source currency precision/release. The aggregation book adds `source_amount_minor`, `source_currency`, `source_minor_digits`; however digits are derived at claim time by `getCurrencyMinorDigits(source.currency)`, not read from the historical order/allocation. It also has no currency registry release identifier.
- Reporting/comparison `currency_conversions` store source/target minor digits and rule version; they do not bind those digits to a versioned currency-definition release. `persistCurrencyConversion` recomputes both digits from runtime Intl/ICU and rejects caller mismatch. Exchange-rate snapshots are immutable and versioned by snapshot ID, but that is FX-rate provenance, not currency-definition/precision provenance.

### Exact boundary implications

1. Existing EGP-only product entry currently fixes 2 decimal places in application code; it does not yet constitute a general currency-definition release system.
2. An order's amount and currency snapshot is immutable, but the historical precision/definition is not independently snapshotted. A future currency expansion cannot safely infer the order-time exponent from today's runtime Intl data.
3. A commission reserve can inherit denomination from its immutable allocation only if all reversal/settlement reads join and verify the exact allocation ID, currency and immutable source chain. The reserve row itself cannot prove a precision release.
4. A future currency registry migration must be additive and forward-only. Existing EGP rows can be backfilled only with a documented, owner-approved historical EGP definition and provenance marker; other historical/unknown currency rows must remain explicitly unknown rather than be guessed from current ICU.
5. New order creation must resolve a supported active currency-definition release before accepting price input, persist currency code + minor digits + release ID/policy version on the order snapshot, and copy/validate the exact tuple into the commission allocation (or an immutable allocation-denomination child row). All reward/reserve/TAHAWY descendants must resolve through that exact allocation provenance.
6. Runtime Intl may remain a display/validation cross-check, but must not be the historical accounting source of truth. FX rate snapshot identity remains separate from denomination precision release identity.

### Implementation decision

No schema or source migration is authorized from this inventory alone. Before drafting the registry migration, first define the owner-approved currency catalogue, release/version semantics, historical EGP backfill evidence, treatment of unknown legacy currencies, and exact order/allocation provenance fields. Then produce a migration compatibility plan and populated legacy-fixture tests. Until those decisions exist, keep the multi-currency reversal/settlement path blocked and preserve all existing financial snapshots unchanged.

**Evidence level:** static inspection of current source and migrations on the reviewed PR head. No runtime test was executed. This inventory does not claim that hosted D1 or historical production data was inspected.

### Follow-up database-boundary audit — 2026-11-09

The migration review confirms there is no existing persisted currency-definition registry or release history in the reviewed schema:

- Migration 0050 enforces only the shape of currency codes on products, orders and commission allocations (three uppercase letters). Its own comment delegates supported-currency/precision validation to the runtime registry; it does not create that registry.
- Migration 0018 persists FX quote snapshots and conversion records. Conversion rows preserve explicit source/target minor digits and an FX rule version, but neither the conversion nor the FX snapshot references a currency-definition release.
- Migration 0072 stores `source_currency` and `source_minor_digits` on TAHAWY aggregation entries. Migration 0075 binds a claim to source entitlement currency and TAHAWY amount; 0119 additionally binds the source minor-unit amount and currency; 0117 binds the source to a fulfilled order; 0152 requires the exact held beneficiary source. These strengthen entitlement/source integrity but do not prove that `source_minor_digits` came from the order-time currency definition.
- Migration 0074 validates FX snapshot ID/source currency/rate source/effective timestamp. It does not validate currency exponent or registry release.
- Migration 0122/0123 reserve reclassification is denominated by allocation currency and validates exact currency equality. The reserve itself remains linked indirectly through the allocation; no precision-release tuple is stored on the reserve or reclassification.
- `getCurrencyMinorDigits` resolves metadata through runtime `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat`. This is a runtime metadata source, not a versioned project-owned registry. The claim writer calls it when constructing the aggregation entry, which means it cannot independently establish historical source-time precision.

**Boundary conclusion:** currency-code shape, supported-code membership, precision, FX quote identity, and historical denomination release are five separate facts. The current schema validates some of the first four in different places but has no immutable project-owned currency release identity. A future release design must not conflate the FX snapshot with the denomination release, or treat a runtime ICU lookup as historical evidence.

**No migration is justified yet.** Before implementation, obtain an owner-approved supported-currency catalogue and release governance; define a stable release ID and effective-time semantics; specify how EGP historical rows are evidenced; define explicit unknown/unverifiable status for legacy rows without source evidence; and define exact source-to-order-to-allocation-to-reserve descendant joins. The first migration should only follow a populated legacy-upgrade fixture that proves historical rows are preserved and unknown rows are not silently assigned a current precision.


### Migration harness and historical-fixture boundary — 2026-11-09

A direct review of the current branch test sources clarifies the migration evidence boundary:

- `tests/schema.test.ts` constructs a fresh in-memory SQLite database and applies every numbered migration in lexical filename order in `beforeEach`. It verifies unique filenames/order and selected schema/trigger contracts. It does not seed a populated pre-migration financial database, enumerate and snapshot every installed trigger, or assert a complete trigger inventory after the final migration.
- `tests/migration-historical-backfill.test.ts` contains three bounded historical fixtures: Association membership backfill at 0005, legacy commission allocation compatibility at 0064, and legacy Referral Tree TAHAWY-field compatibility at 0071. It does not exercise a populated legacy database through the complete migration tail to the current schema.
- Therefore, the repository has clean-install full-chain test infrastructure and selected historical backfill regressions, but not yet a full populated-upgrade fixture or exhaustive post-migration trigger inventory. These are separate acceptance requirements and must not be represented as already satisfied.

Required next test-only work, after a safe representative legacy fixture is specified: build a populated pre-migration database with immutable order/allocation/reward/reserve/TAHAWY facts; apply the remaining migrations in canonical order; compare preserved values, identities, statuses and denomination fields; enumerate all final `sqlite_master` triggers (name, table, timing/event and SQL) and assert critical source-family guards are present. Include legacy rows with unknown precision and assert they remain explicitly unverified rather than inferred. Do not alter production schema or financial writers to make the fixture pass.

**Evidence level:** static review of test source only. No Bun tests were executed and no complete-chain populated upgrade or trigger enumeration is claimed.


### Referral Tree terminal-transition test-contract clarification — 2026-11-09

A targeted read of the existing tests refines the earlier transition-gap finding:

- `tests/tahawy-aggregation-context-integrity.test.ts` explicitly allows an unclaimed Referral Tree source to transition to `cancelled`, and separately allows a claimed source to transition to `cancelled` only after an exact TAHAWY book reversal. It also verifies that a terminal row cannot be reopened.
- `tests/tahawy-claim-source-context.integration.test.ts` verifies the 0156 terminal-insert rejection for Referral Tree and the 0079 claimed-source reversal rejection, but its 0156 first-terminal UPDATE assertions cover Transaction Referral and component accrual—not Referral Tree.
- The current test suite therefore appears to encode unclaimed Referral Tree cancellation as an intentional supported path, rather than an unconditional fail-closed transition. It does not equivalently characterize unclaimed `held → reversed` behavior.

This means the issue is not accurately described as “all first-terminal transitions are unprotected and must be rejected.” The unresolved source-family contract is narrower: confirm whether unclaimed `cancelled` is an approved administrative lifecycle action; decide whether unclaimed `reversed` is permitted or must require reviewed compensation; define the actor/reason/evidence for each. Preserve the already-tested exact compensation requirement for claimed cancellation/reversal and the terminal immutability rule. Do not change the existing cancellation test or add a blanket trigger before the source-specific policy is explicitly settled.

**Evidence:** static inspection of the complete relevant test sections and migration definitions. No Bun tests were executed in this pass.

## 2026-11-12 implementation delta — TAHAWY precision snapshot is partial, not release provenance

The later branch work has closed one narrow gap identified above, but does not close the canonical release-provenance contract:

- Migration `0183_tahawy_source_currency_precision_snapshot.sql` adds nullable `source_minor_digits` to `association_pool_rewards`, `association_reward_tahawy`, and `referral_tree_rewards`.
- Association fulfillment writes the same resolved exponent to both the minor-unit and TAHAWY projections. Referral Tree settlement writes the resolved exponent with each source reward.
- TAHAWY claim initial validation, idempotent replay, and ambiguous-write retry now read the stored source exponent rather than recomputing it from current `Intl` metadata. Migration 0181 compares the claim exponent with both Association projections; migration 0182 compares it with the Referral Tree source.
- The source exponent is immutable after insertion. Existing rows remain NULL and cannot be newly claimed through the precision-dependent path. No historical value is inferred or backfilled.
- CI verify passed for the 0183 schema/writer/API/test changes and the subsequent paired-Association precision regression. The latest branch head at this checkpoint is `5a30e771ad19cc2498b695df9d68ce758bb78a30`; its CircleCI verify status is success.

This is a **numeric precision snapshot only**. It is not proof of which SIX/ISO List One publication, project registry release, parser, or approved policy produced the exponent. The writer still resolves the number from runtime `Intl`/ICU when creating a new reward. Consequently:
- `currency_definition_release_id` is still absent from the source reward and aggregation claim lineage.
- The original product/order/allocation precision tuple is still not independently represented across the full transaction chain.
- A same-code/same-exponent row from two different future definition releases cannot yet be distinguished in TAHAWY aggregation context.
- The project-owned immutable registry, release lifecycle, raw-source artifact hash, licensing review, EGP row evidence, and activation remain unimplemented/unapproved.
- The 0183 field's 0–4 CHECK validates storage shape only; it does not establish canonical ISO precision.

### Corrected acceptance boundary

The completed 0183 work may be described as preserving the exponent observed at reward creation and preventing later mutation/recalculation during claim replay. It must **not** be described as source currency-definition provenance, ISO release verification, or full end-to-end source-time tuple completion.

Next safe work remains: obtain the original SIX List One and List Three bytes through a byte-preserving path; preserve response metadata and SHA-256; parse and validate the source artifact without treating extracted text as byte evidence; complete the legal/reuse review; then prepare a separately reviewed initial registry-release proposal. No registry seed, activation, product/order writer retrofit, FX release binding, historical backfill, or financial activation is implied.

### 2026-11-12 TAHAWY aggregation context partitioning

The pure helper `summarizeTahawyAggregationByCurrencyContext` has been tightened to require a non-empty, trimmed `source_currency_definition_release_id` supplied by its caller. Its grouping key is now the full tuple `(source_currency, source_minor_digits, source_currency_definition_release_id)`; the output preserves the release ID, and deterministic sorting includes it. Missing/malformed release identity fails closed. Tests cover same currency + same exponent under two distinct releases, same-release accumulation, and absent/blank identity.

This closes the **pure aggregation helper's grouping collision**. It does not create or resolve release IDs, and it is not yet connected to persisted source rows: migration 0183 stores only the exponent, not `currency_definition_release_id`. Therefore no current database-backed read model can truthfully populate this new field from the current schema. Do not pass a guessed or caller-selected ID to this helper; the release-bound read model remains blocked until immutable registry/source lineage is implemented.

## 2026-11-21 — direct official-source byte acquisition retry

The exact SIX List One XML URL was retried through the current container environment. The direct download failed, and a separate `curl -L` request exited with code 6 (`Could not resolve host: www.six-group.com`). No response metadata or raw bytes were received; no SHA-256 or byte-length evidence exists from this attempt.

This confirms only that the current execution environment cannot resolve the official host. It does not close or weaken the source-rights gate. Keep `currency_definition_release_id` unimplemented and unknown for legacy sources; do not infer a release from `Intl`, extracted text, or current product/order values. The registry remains blocked pending both official byte-preserving capture and written dataset-specific rights clarification.

## 2026-11-21 — user-supplied List One artifact inspected

The project conversation supplied `list-one.xml`. The exact uploaded bytes were parsed successfully as XML (root `ISO_4217`, UTF-8 declaration), with embedded publication date `2026-09-17`. Size: 47,491 bytes. SHA-256: `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`. Parsing found 280 country/territory rows, 277 currency-bearing rows, 178 distinct currency codes, and 3 rows without a currency code. EGP is present with numeric code 818 and exponent 2.

This closes the narrow gap of having no locally available XML artifact to inspect. It does **not** establish that the uploaded file is byte-identical to the SIX-hosted List One, since no independently authenticated official response, checksum, or chain-of-custody evidence accompanied it. Provenance must be recorded as user-supplied. The failed direct DNS retrieval remains true for the earlier environment attempt.

No rights are inferred from possession of the file. Written dataset-specific permission for redistribution, commercial embedding and digital integration remains outstanding. Keep the currency-definition release gate closed; do not create a production registry seed or claim verified official-source provenance. No schema, code, runtime precision, financial record, or deployment changed.


## 2026-11-21 — owner authorization and exact raw artifact committed

The project owner explicitly instructed repository inclusion of the raw List One XML, accepted legal responsibility, and stated that the file was downloaded from the specialist official site, was freely available, and may be republished and commercially integrated under applicable intellectual-property law. Record this as the owner's authorization and responsibility statement, not as an independent legal conclusion.

Committed exact source bytes at `data/reference/iso-4217/list-one.xml` (47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; Git blob SHA-1 `1b8df1bec436592b955286d4e39c72518be9e444`; embedded publication date `2026-09-17`). The Git blob SHA-1 matches a recomputation over the original uploaded bytes, confirming byte-for-byte preservation. This closes the project artifact-availability and exact-byte-preservation gaps for the supplied snapshot. It does not independently authenticate the acquisition channel; the official-site provenance is recorded as owner-attested.

The previous project-level no-vendoring disposition is superseded by this explicit owner authorization. Registry release, seed, migration, and runtime activation remain separate technical gates; no production registry or financial behavior changed in this commit.


## 2026-11-21 — owner-authorized raw artifact inclusion

The project owner explicitly authorized and accepted legal responsibility for adding the supplied raw List One XML to the SWENETR repository, stating that it was downloaded from the specialist official site, freely available, and may be republished, used and commercially integrated under applicable intellectual-property law. The exact source bytes are now committed at `data/reference/iso-4217/list-one.xml`; see `data/reference/iso-4217/README.md` for the owner's statement and integrity identifiers.

This supersedes earlier project-level no-vendoring dispositions. Historical licensing-risk analysis remains as dated evidence, not as a continuing project prohibition. This records the owner's authorization and is not an independent legal opinion or a representation that SIX separately licensed SWENETR. No further repetitive licensing inquiry is a prerequisite to retaining or using this owner-authorized artifact within the project unless contradictory new evidence appears.

The technical release gate remains: deterministic XML parsing, classification/exclusion, canonical normalization, immutable release schema, complete source-time tuple propagation, read-model adoption, migration compatibility, and explicit owner activation. No registry release, production seed, currency enablement, or runtime behavior is implied by raw-file inclusion.
