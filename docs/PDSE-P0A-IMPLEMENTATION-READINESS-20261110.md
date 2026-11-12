# PDSE — P0-A Currency Precision Implementation Readiness
**Checkpoint:** 2026-11-10  
**Status:** dependency and acceptance contract only; no implementation authorization  
**Owning workstream:** P0-A — immutable currency-definition provenance  
**Canonical tuple:** `(currency, currency_minor_digits, currency_definition_release_id)`

## 1. Purpose and decision boundary

This document consolidates the existing currency registry plan, migration contract, writer inventory, read-model audit and PDSE financial-lineage matrix into one ordered readiness gate. It is an execution index, not a second registry schema or an alternative policy source.

The architecture direction is approved: future monetary roots must carry an immutable, verifiable precision tuple, and descendants must inherit it from their authoritative parent. The following are **not** approved or complete merely because that architecture is approved:

- importing or seeding an operational registry release;
- assigning a release ID to current EGP rows by assumption;
- widening product currency support beyond the current EGP-only write path;
- changing FX, gold, TAHAWY, claim, settlement, payout or wallet behavior;
- backfilling unknown historical provenance;
- authoring or applying a production migration.

Canonical design sources remain:
- `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md`
- `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md`
- `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`
- `docs/CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md`
- `docs/PDSE-FINANCIAL-LINEAGE-MATRIX-20261110.md`

If this index conflicts with one of those detailed contracts, stop and reconcile the source documents; do not silently choose a new schema or policy.

## 2. Closed decisions versus open gates

| Topic | Status | Binding interpretation |
|---|---|---|
| External factual authority | Owner-selected | SIX Group / ISO 4217 is the selected evidence authority for code and ISO minor-unit facts. This does not make runtime SIX data the operational source of truth. |
| Operational authority | Architecture approved; release not approved | Only an immutable, internally reviewed SWENETR release may be used by financial writers. No release has been provisioned or activated by this work. |
| Existing verified listing after supersession | Owner-approved | It remains eligible on its exact pinned release unless an explicit owner-controlled suspension applies. Supersession alone is not suspension. |
| New product / prospective product edit | Owner-approved lifecycle rule | It must use the then-approved active release for the transaction purpose. A prospective edit affects future orders only. |
| Unknown legacy listing | Owner-approved fail-closed rule | Readable/auditable, but cannot create a new precision-dependent order until prospectively revalidated with verified provenance. |
| Historical order and descendants | Owner-approved | Preserve the exact historical facts; no inferred release assignment or rewrite. |
| Source-use / redistribution rights | OPEN | The supplied XML is a parser/schema fixture with corroborated mirror lineage, not proof of direct SIX retrieval, latestness, signature or commercial reuse permission. |
| Initial internal release approval | OPEN | Requires exact source evidence, legal/use review, a narrowly scoped release proposal and explicit owner approval. |
| Persisted legacy state label | OPEN | `legacy_unknown` and `legacy_unverified` currently describe the same condition. Select one canonical persisted/API value before migration. |
| Registry key and artifact storage | OPEN design review | Canonical proposed tables are `currency_definition_releases`, `currency_definitions`, and `currency_definition_release_events`. Final PK representation and whether artifact metadata is separate or embedded remain review items. |
| Release effective-date and suspension semantics | Partly designed | Source publication date, source effective dates, and SWENETR activation time are distinct. Exact reviewed event/query contract must be frozen before implementation. |

**Do not reopen** the owner-approved supersession/listing-pinned policy as if it were undecided. The remaining legal, artifact, schema and activation gates are separate.

## 3. Ordered implementation dependencies

### Gate A — evidence and legal source clearance

Required evidence:
1. Preserve the exact candidate List One bytes and their integrity fingerprint.
2. Obtain a byte-preserving official-origin capture, with retrieval URL/time and available response metadata, or explicitly document why it cannot be obtained.
3. Verify currentness/publication context and parser output against the original bytes.
4. Obtain written review of the exact intended factual fields, supported-currency subset, internal storage, display and redistribution/use scope.
5. Prepare a narrowly scoped initial release proposal and EGP row evidence; do not create or activate it until the owner explicitly approves the exact release and purpose.

Exit condition: legal/source-use review and exact release proposal are evidenced and the owner has approved that release. A parser fixture or matching mirror hash alone does not pass this gate.

### Gate B — canonical registry and trusted lookup contract

Before schema work is authorized for implementation, freeze:
- immutable release identity and immutable release-scoped currency definitions;
- append-only, purpose-scoped review/approval/activation/suspension/supersession events;
- trusted server-side lookup returning the complete verified tuple and eligibility state;
- exact actor/capability/reason/evidence/idempotency requirements for governance events;
- one persisted legacy-unknown vocabulary;
- effective-time ordering and deterministic suspension evaluation;
- FK/trigger/immutability and no-REPLACE behavior;
- source-artifact metadata representation and integrity checks.

The lookup must never accept client-supplied exponent, release ID, approval state or actor identity as trusted facts. Runtime Intl/ICU may localize display symbols/grouping or provide diagnostics; it cannot establish historical accounting precision.

### Gate C — monetary roots and order atomicity

The first operational propagation slice must cover:
1. Product listing state: current price, currency, exponent and release ID. Product edits are prospective, not historical rewrites.
2. Product create/edit validation: trusted active release for transaction purpose; preserve EGP-only scope until separately approved.
3. Order placement: load the product tuple and effective suspension state on the same first-primary session; compare all tuple fields in the stock CAS; copy the exact tuple into the immutable order snapshot in the same atomic batch.
4. Idempotency: replay must compare the complete original tuple and return the original order only on exact equality.
5. Unknown legacy product: fail closed for a new precision-dependent order; do not backfill it automatically.

The owner-approved pinned-listing behavior is mandatory: a listing on release A remains orderable after release B is activated, unless A is explicitly suspended. Suspension blocks future orders only; it does not cancel or rewrite historical orders.

### Gate D — descendants and financial lineage

Only after Gate C is proven, extend the same tuple through each amount-bearing descendant by authoritative parent linkage. The scope includes, at minimum:
- commission allocation and component accruals;
- referral reserve, settlement, reclassification, Referral Tree and Transaction Referral rewards;
- Association minor-unit pool and its separate TAHAWY projection;
- minor-unit Budget Surplus and separate TAHAWY Budget Surplus;
- partial-reversal source and destination evidence.

Do not add precision columns to amount-free audit or route-participant evidence. Those records need immutable linkage to their exact settlement/allocation/order/reward identities. Do not net TAHAWY and minor-unit ledgers, infer monetary value per route hop, or treat a parent accrual as an additional destination.

For every amount-bearing descendant, prove exact tuple equality with its authoritative source allocation/order and include the tuple in retry equality and readback. Preserve all existing caps, paired Association controls, immutable evidence and reserve gross/consumed/pending semantics.

### Gate E — FX, gold and TAHAWY

- FX rate snapshots: pin independent source and target release identities.
- Currency conversions: persist both release IDs and include them in immutable payload, idempotency and readback; keep `settlement` rejected in both application and DB.
- Gold price snapshots: pin the release that defines their currency/exponent; gold conversions must preserve both quote legs and their independent release identities.
- TAHAWY claims: obtain source-time tuple from the source order/allocation lineage, not from claim-time Intl; include source release in claim replay, grouping and reversal equality.
- TAHAWY aggregation grouping: use `(source_currency, source_minor_digits, source_currency_definition_release_id)`; same code and exponent under distinct releases remain separate.

### Gate F — read models, aggregation and UI

Every monetary DTO must return either a complete verified tuple or an explicit unknown-provenance state. No UI or API may silently substitute EGP, divide by 100, infer digits from runtime Intl, or aggregate unlike contexts.

- Merchant sales KPIs return one exact total per complete tuple, not one scalar across currencies/releases.
- Owner Budget Surplus totals and row identities include the full tuple and bucket.
- TAHAWY status grouping includes release identity.
- Storefront, merchant dashboard and owner views format the source record using server-provided precision; locale libraries may handle symbols and grouping only.
- Aggregation uses exact integer text/BigInt or a rigorously bounded contract. Never silently coerce an out-of-safe-range aggregate to Number.

## 4. Minimum acceptance matrix

| Gate | Required regression evidence | Failure behavior |
|---|---|---|
| Registry import | Invalid XML, missing EGP row, duplicate normalized code conflict, nonnumeric `N.A.`, fund/metal/test classification, changed source hash | Reject import; no release or active pointer mutation |
| Governance | Unauthorized actor, wrong purpose, conflicting replay, duplicate activation, suspension and reinstatement event order | Fail closed; immutable event history |
| Product | Supported tuple, unsupported code, currency/digits mismatch, unknown legacy tuple, prospective edit | Reject invalid write; do not rewrite existing orders |
| Order CAS | Product price/code/digits/release changes between read and stock CAS; release A superseded by B; A explicitly suspended | No stock decrement/order/event on stale or suspended tuple; supersession alone remains allowed |
| Order replay | Same request and tuple; changed exponent; changed release ID; lost acknowledgement | Exact replay only; conflict otherwise; no duplicate order |
| Allocation/descendants | Exact tuple propagation, wrong parent release, missing tuple, mixed-release destination, same-key retry | Atomic rollback or deterministic conflict; no partial ledger effects |
| Association | Exact minor-unit and TAHAWY paired controls, exact beneficiary set, approved remainder, explicit residual, zero eligible merchants and eligibility race | No one-sided reversal; no unexplained residual routed to surplus |
| FX/gold | Distinct source/target releases, changed release on retry, quote snapshot mismatch, legacy unknown quote | Reject mismatched write/replay; preserve reporting-only purpose |
| TAHAWY | Source release inherited from order/allocation, same-code/same-digit distinct releases, legacy unknown claim | Unknown cannot be promoted; no issuance or cash settlement |
| Read models | EGP+JPY separate totals; same code/digits but distinct releases; unknown legacy row; aggregate > MAX_SAFE_INTEGER and SQLite int64 overflow | Separate exact totals or explicit deterministic error; never mislabel or silently round |
| Migration | Clean install; populated legacy upgrade through full migration tail; old order/commission/ledger facts unchanged; unknown stays unknown | Migration aborts on violated invariant; no assumed backfill |
| Runtime verification | Unit, type, lint/build, migration suite, exact-head CircleCI; later hosted first-primary D1 concurrency/lost-ack checks | No activation on missing or ambiguous evidence |

The test matrix is additive to the exact file-specific cases in `CURRENCY-PRECISION-WRITER-INVENTORY.md`; it does not replace those source-level references.

## 5. Explicit non-goals and stop conditions

This workstream does not authorize:
- multi-currency product activation;
- replacing current EGP-only creation behavior;
- new currency seeds/releases or a global active pointer used as the sole eligibility predicate;
- historical order, allocation, claim, FX or gold backfill;
- FX settlement, payment, wallet transfer, TAHAWY issuance/redemption or payout;
- reserve release, compensation activation or financial policy change;
- UI implementation before the shared UI/API surface contracts are frozen;
- merge, deployment or public publication.

Stop the affected slice if its source tuple cannot be proven, a registry release is ambiguous/suspended, an old row lacks evidence, a retry payload differs, a readback is incomplete, or the database cannot establish atomicity. Record the finding and preserve existing financial state.

## 6. Current evidence status at this checkpoint

- **Architecture direction:** approved.
- **Existing listing supersession behavior:** owner-approved.
- **Candidate List One parser fixture:** parsed and fingerprinted; byte-level mirror corroboration recorded.
- **SIX direct byte capture/latestness and reuse/legal position:** not closed.
- **Operational registry release:** none approved or activated.
- **Canonical schema and legacy enum:** not frozen.
- **Product/order tuple persistence:** not implemented.
- **Descendant/FX/gold/TAHAWY propagation:** not implemented.
- **DTO/aggregation/UI tuple consumption:** not implemented.
- **Full populated migration-tail and exact-head verification:** required for any future implementation slice.
- **Hosted Worker/D1 concurrency:** not proven by SQLite or CI.

## 7. PDSE execution disposition

This document is a documentation-only dependency/acceptance artifact. It may be used to sequence future work packages and identify blocked versus planning-only tasks. It does not set `execution_authorized` or `write_operations` to true.

No application source, migration, schema, test, product/order/financial row, registry release, balance, claim, payout, reserve, UI, deployment or merge was changed by this readiness contract.


## 8. Official source-use review update — 2026-11-10

The public-source check now distinguishes three separate propositions:
1. SIX is the ISO 4217 Maintenance Agency and publishes List One online free of charge.
2. SIX's general website terms restrict reuse/commercial use of website content, but do not expressly resolve the scope of the downloadable List One XML.
3. ISO permits free-of-charge use of ISO currency-code facts, but that statement is not an unambiguous blanket licence for the complete SIX XML or a derived full-table redistribution.

The detailed source references and conservative interpretation are recorded in `CURRENCY-PRECISION-MIGRATION-CONTRACT.md` and summarized in `CURRENCY-PRECISION-REGISTRY-PLAN.md`. The candidate XML remains a private internal parser/schema fixture. P0-A1 remains open; no legal opinion or release permission is inferred from public availability.


## 9. Component-by-component TAHAWY destination readiness — 2026-11-10

This matrix consolidates the latest source-backed writer/claim audits. It distinguishes an immutable component source accrual from a complete beneficiary/surplus/held destination projection.

| Commission component | Source accrual | Destination evidence in inspected path | Claim route | Readiness |
|---|---|---|---|---|
| Project (50%) | Immutable `commission_component_accruals` row, initially held and matched to allocation | No project-share TAHAWY beneficiary/destination writer identified; owner policy setting is metadata/governance, not a monetary destination writer. Owner ledger read projection does not provide a complete allocation-level source/destination equation. | Not present in aggregation source enum | Held source; owner disposition contract and writer/readback required |
| Referral Tree (10% of referral 20% path split) | Immutable allocation component accrual | Pure TAHAWY planner exists; settlement writer omits `amount_tahawy` from insert and exact readback; default-zero rows are not positive claim sources. Fractional/unearned plan outputs are not persisted by this writer path. | Enum exists, but writer-created zero-default row cannot pass positive-source guard | Blocked: writer integration, path evidence, surplus/held residual and source-to-claim proof required |
| Transaction Referral (remaining 10% of referral 20% path split) | Immutable allocation component accrual | Minor-unit beneficiary/route evidence only; no TAHAWY beneficiary allocator or destination writer found. Generic surplus schema allowance is not a writer. | Not present in aggregation source enum | Held source; owner must decide cohort, role exclusions, no-route/remainder and claim/reversal rules |
| Association (10%) | Immutable allocation component accrual | Fulfillment writer creates TAHAWY beneficiary awards and fractional surplus, but readback does not prove exact award + surplus + held residual equality. No-beneficiary/zero-floor/eligibility-race residual is not separately identified by this writer block. | Enum and positive-source guard exist | Partial destination writer with unresolved exact conservation/readback |

### Cross-component rule

No component is considered fully reconciled merely because its source accrual exists, its minor-unit counterpart settled, or its destination table has an eligible CHECK value. For each allocation and component, the future exact proof is:

`SUM(verified beneficiary TAHAWY destinations) + SUM(approved component TAHAWY surplus) + explicit held residual = immutable component accrual amount_tahawy`

Every term must be allocation/component scoped, canonical non-negative decimal text, tied to the same currency-definition provenance tuple and immutable rule version, and verified on the same first-primary session as its source. A source accrual in `held` status must not be counted again as an additive destination; if the contract chooses source-only holding, the residual classification must state that explicitly without double-counting.

### Sequencing consequence

1. Freeze P0-A source currency-definition provenance and the shared held-residual/destination identity contract.
2. Freeze owner decisions for project share and Transaction Referral TAHAWY; do not infer recipients or dispositions.
3. Integrate Referral Tree planner with writer, path-level persistence, exact readback and claim-source test.
4. Strengthen Association destination readback and explicitly classify no-beneficiary, zero-floor and eligibility-race residuals.
5. Only after all four source families have exact, allocation-scoped equations may unified owner/user read models be treated as reconciled. Keep cash settlement, payout and SWENETR issuance disabled unless separately approved.

**Evidence boundary:** static source/schema/test audit at PR head; no tests executed and no production/runtime/schema/ledger/financial state changed. This is a readiness matrix, not implementation authorization.


## 7. Evidence checkpoint — 2026-11-12

This checkpoint extends the existing readiness index; it does not approve a registry release, schema, migration, runtime writer, read model, UI, or financial operation.

### P0-A source and descendant lineage
- Product creation is currently EGP-only and writes the runtime-resolved EGP numeric precision. Product/order migration 0184 preserves EGP/2 precision where the historical writer contract proves it, leaves unsupported/unknown precision NULL, and enforces product→order tuple matching/immutability. Neither root persists a currency-definition release ID.
- Commission allocation is immutably bound to the accepted order's amount/currency and exact order ID. It does not store precision or release ID; the immutable order is the only valid precision parent for descendants that do not carry a direct source precision field.
- TAHAWY component accruals and TAHAWY Budget Surplus store exact TAHAWY strings and exact allocation/order/currency/rule linkage. They are a distinct unit domain, not live-currency minor-unit amounts.
- Minor-unit Budget Surplus, Transaction Referral and Referral Tree path contribution records lack direct precision columns but have exact allocation/order/reward parent links. A read model may recover numeric precision only through a fully validated immutable parent chain; no release identity can be recovered.
- Association and Referral Tree source entitlements have immutable nullable source precision from migration 0183. A valid non-NULL value is source-time numeric precision evidence; historical NULL remains unknown. Association claims also preserve exact held paired-projection amount/currency/precision equality.
- TAHAWY aggregation claim, replay, concurrent recovery, readback, reversal and account reader do not carry currency-definition release identity. Non-empty legacy account books explicitly fail closed; do not synthesize release IDs.
- Reporting/comparison FX conversion validates source amount/currency/precision against the fulfilled order and uses an immutable FX rate snapshot. Target precision is runtime Intl-derived; neither FX nor conversion records store source/target currency-definition release IDs. Settlement remains rejected by the current writer.

### P0-A official source evidence
The official SIX page was rechecked and confirms the Maintenance Agency role, current List One XLS/XML links and free online availability. The XML response could not be captured as bytes in this pass, so no official-origin SHA-256 or byte-level parser verification is claimed. General availability does not settle redistribution/commercial-use rights. Artifact capture and legal/use review remain open; no registry release or seed is authorized.

### P0-A test evidence boundary
Existing tests cover runtime Intl precision, order precision replay, currency conversion arithmetic/writer idempotency, and TAHAWY source tuple/claim/reversal controls. They do not test release-aware roots, descendants, FX endpoints, claims, reversals or read models because the persisted release fields do not yet exist. Local SQLite fixtures and exact-head CircleCI are not hosted D1 proof. The detailed additive release-aware regression matrix is in `PDSE-MONETARY-READ-MODEL-CONTRACT-DRAFT-20261112.md` section 29.

### P0-A current exit gates
1. Complete exact-byte official SIX artifact capture and source/use-rights review; obtain explicit owner approval of the exact initial release proposal.
2. Freeze the canonical immutable registry/release/event schema and trusted server lookup, including one persisted unknown-legacy state and lifecycle/suspension semantics.
3. Obtain owner approval of the shared monetary DTO/aggregation/formatting contract before implementation.
4. Only then plan a coordinated root→order→allocation→descendant→FX/TAHAWY→read-model→API/UI rollout with complete tuple equality, replay/readback and migration tests.

**No operational changes:** this checkpoint changes documentation only. It does not authorize currency widening, registry seeding/activation, historical backfill, FX/TAHAWY behavior, settlement, payout, reserve release, production D1 writes, merge or deployment.


### Owner intervention packet
`docs/PDSE-P0A-OWNER-DECISION-PACKET-20261112.md` consolidates the remaining owner decisions: canonical legacy state label, registry artifact metadata storage, release lifecycle event semantics, shared monetary read contract approval, and authorization to obtain source-use legal review plus a fresh official SIX byte capture. It is a recommendation packet only; no choice or approval is assumed. Implementation remains blocked until the applicable decisions and evidence gates are explicitly closed.


## Owner decision checkpoint — 2026-11-12 16:28 UTC

The owner approved the five P0-A recommendations recorded in `PDSE-P0A-OWNER-DECISION-PACKET-20261112.md`.

- **D1 closed as a design decision:** `legacy_unknown` is the sole canonical persisted/API state; reason metadata remains separate.
- **D2 closed as a design decision:** use a separate immutable `currency_source_artifacts` evidence record referenced by each release.
- **D3 closed as a design decision:** append-only lifecycle events use the approved vocabulary and retain listing-pinned/supersession/suspension semantics.
- **D4 closed as a contract-baseline decision:** the shared monetary read contract is approved semantically. Detailed implementation design may proceed; runtime DTO/API/UI implementation still requires a separately reviewed and explicitly authorized implementation slice.
- **D5 work authorized:** pursue written legal/use review and fresh official SIX byte capture/hash/parser evidence. Legal clearance itself is not granted by the owner decision.

**Still blocked:** registry schema/migrations, seed/import, trusted runtime lookup, release creation/activation, product/order and descendant writer changes, production read-model/UI changes, historical backfill, FX/TAHAWY/settlement behavior, production D1 writes, merge and deployment. A first currency release requires its own later explicit owner approval.

**Execution order remains:** close source/legal evidence; finish canonical registry/lookup technical design; then prepare a separately reviewable root/order implementation slice; prove it before descendants; then read models/UI and hosted D1 acceptance. Do not skip dependency gates or represent documentation approval as runtime completion.


## P0A-5 — verification-layer evidence reconciliation — 2026-11-12

A source review of `package.json`, `.circleci/config.yml`, `.github/workflows/verify.yml`, `scripts/test-d1-local.sh`, `scripts/test-http-rpc-security.mjs`, and the focused money tests establishes the following current verification boundaries.

| Layer | Current mechanism / evidence | What it can establish | What remains unproven |
|---|---|---|---|
| Pure/unit | `bun run test`; examples include `currency-minor-units.test.ts`, `currency-conversion.test.ts`, `tahawy-currency-context-reversals.test.ts` | Arithmetic, input validation, runtime precision discovery, exact TAHAWY context isolation | Registry release identity and licensing; read-model/UI propagation |
| Writer/API regression | Focused order, referral settlement, Association and conversion writer tests | Selected write/replay/readback and source-precision invariants exercised by each fixture | End-to-end completeness across all monetary writers and release-aware behavior absent from schema |
| Migrated SQLite | Focused tests including `tahawy-aggregation-book.test.ts` and `currency-conversion-writer.test.ts` | Selected migration-backed schema/trigger behavior and SQLite persistence | Full hosted D1 semantics; the TAHAWY book harness skips migration 0160 as documented |
| Local D1 migration smoke | `bun run test:d1:local` → `scripts/test-d1-local.sh` | Applies the full migration directory to Wrangler's local emulator, checks migration ledger, selected columns and triggers; commands are guarded to `--local` and a dummy database ID | Hosted/remote D1 behavior; this is intentionally not a remote test |
| Built Worker local RPC | `bun run build:cloudflare`, `bun run check:server-transport`, `bun run test:http-rpc-security` → `scripts/test-http-rpc-security.mjs` | Actual built Worker server-function transport against a disposable local D1, selected request/auth/ledger/idempotency/race/fault paths and durable local readback | Cloudflare-hosted D1 concurrency/ack-loss behavior; browser-level UI behavior |
| Hosted D1 | No authorized hosted-D1 test path/evidence is present in the inspected workflow | Nothing is claimed | Isolated hosted test database, controlled credentials, migration parity, first-primary concurrency and true commit-to-response loss recovery |
| Browser/UI | Existing source/navigation assertions and build checks | Static route/journey mapping and compile/build integrity | Real browser rendering, money-formatting behavior, accessibility, responsive/RTL visual regression and end-to-end user journeys |

### CI orchestration facts

- CircleCI `.circleci/config.yml` runs adaptation/UI checks, lint, typecheck, automated tests, the complete `bun run test` suite, local D1 migration smoke, PDSE source inventory, and (for this branch) Cloudflare Worker build, server-transport check and local Worker/RPC security suite, followed by the production bundle build.
- GitHub Actions `.github/workflows/verify.yml` has a narrower branch/path trigger set; documentation-only pushes are ignored, and this current PDSE branch is not in its explicit push branch list. Do not infer that a docs-only commit triggered GitHub Actions.
- A successful CircleCI run remains necessary for the exact final commit, but it cannot substitute for hosted D1 or browser/UI evidence.

### P0A-specific uncovered tests

The approved D4 contract still needs new tests, after a separately authorized implementation slice, for:
1. DTO state validation: verified requires a complete tuple; `legacy_unknown` preserves proven partial fields and a reason; invalid/conflicting context fails closed.
2. Grouping: exact complete tuple plus ledger bucket; same currency/precision but different release IDs remain separate; unknown rows never join verified totals and are not summed absent a proven homogeneous parent.
3. API projection: public catalogue, merchant inventory, stockout candidates, order history, merchant grouped KPI, owner Budget Surplus detail/total and TAHAWY context.
4. Exact serialization: amounts beyond `Number.MAX_SAFE_INTEGER`, negative/zero edge cases where permitted, SQLite signed-64-bit SUM overflow, deterministic error and no REAL fallback.
5. UI behavior: source-time precision display, unknown-state label, exact large values, grouped totals, RTL/LTR and responsive/accessibility checks.
6. Release-aware lineage: product/order/allocation/descendant/claim/reversal/FX source and target identity, idempotent replay, concurrency and immutable history. These tests cannot be implemented meaningfully until the registry/release contract and schema are separately authorized.
7. Hosted D1: isolated test database, full migration parity, first-primary race serialization and true commit/acknowledgement-loss behavior. No remote test should use production or preview databases.

**P0A-5 disposition:** test architecture and gaps are now source-reconciled; execution evidence is still open. No test was run in this documentation pass and no hosted-D1 success is claimed.
