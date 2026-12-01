# PDSE Workstream Source-Review Evidence Matrix — 2026-11-12

**Status:** Partial source review; no consumer mapping approved  
**Source checkpoint:** `d5f0237d9996e6d15240d239d1ec22737e02d536`  
**Branch:** `docs/parallel-development-engine-20261110`  
**Purpose:** Record concrete source evidence for P0A-4 without promoting registry review states or inventing required-contract assignments.

## Review rules

- A workstream source slice can be reviewed while its consumer-to-contract assignment remains unresolved.
- Source presence, imports, routes, or tests are not by themselves proof that a named contract is a required prerequisite.
- Proposed documents are not frozen contracts. A draft UI surface map is not an authorization.
- The registry `schemas/pdse-contract-consumer-map.json` remains `inventory_pending`; all 15 entries remain `unreviewed` with empty `required_contracts`.
- This matrix is evidence for owner review, not an automated policy input.

## Partial source review

| ID | Source evidence inspected | What the evidence establishes | What remains unresolved | Disposition |
|---|---|---|---|---|
| GOV | `docs/PDSE-AUTHENTICATED-APPROVAL-EVIDENCE-CONTRACT-20261110.md`; `scripts/pdse-impact-analyzer.mjs` | Approval evidence is explicitly proposed only; analyzer hard-codes `execution_authorized=false` and `write_operations=false`. | No implemented signed approval verifier or owner-approved execution authorization contract is evidenced here. | Source slice reviewed; no required-contract assignment |
| SEC | `src/lib/api/commerce.functions.ts` lines 1028–1038, 1094–1097, 1154–1157; `src/lib/commerce/budget-surplus-access.ts`; `tests/pdse-ui-journey-navigation.test.ts` lines 77–85 | Admin and owner operations use server-side configured identity checks; Budget Surplus access helper fails closed when actor/configured owner IDs are absent or unequal; UI test asserts these server checks. | This is bounded evidence for inspected handlers, not a repository-wide authorization inventory or proof of all writer coverage. Approval-evidence proposal remains separate from request authentication and business authorization. | Partial source slice reviewed; broader SEC inventory remains open |
| DSN | `src/styles.css` lines 323–355, 408–418, 487–490, 533, 561; `packages/quanta/src/css/theme/index.css`; `packages/quanta/src/css/tailwind/index.css`; `docs/PDSE-DESIGN-SYSTEM-AND-UI-SYNCHRONIZATION-AUDIT-20261110.md` | Shared styles contain responsive breakpoints, reduced-motion handling, focus-visible rules and explicit RTL/LTR typography. Quanta theme and Tailwind bridge are distinct layers; the design audit documents separate Quanta and SWENETR token vocabularies. | Active runtime dependency/use of every Quanta token/component and exact precedence must be established from build configuration and compiled output before assigning a binding. Shared CSS remains a serialized integration surface. | Partial source slice reviewed; no required-contract assignment |
| UX | `schemas/pdse-ui-surface-contract.json` v1.5.0; `docs/PDSE-ARCHITECTURE-TO-UI-SYNCHRONIZATION-CONTRACT-20261111.md`; `tests/pdse-ui-journey-navigation.test.ts` lines 14–50 | Nine journey IDs have source references and review checks; contract maps UX journeys to storefront, merchant, owner and public-information sources. The architecture-to-UI synchronization document specifies impact-resolution and review principles. | UI surface contract status is `draft`; no owner approval/freeze is evidenced. The mapping has known gaps for some domains and cannot authorize UI changes. | Partial source slice reviewed; mapping remains non-authoritative |
| UI | `src/routes/index.tsx`, `src/routes/dashboard.tsx`, `src/routes/developer.tsx`, `src/routes/login.tsx`; `src/components/public-page.tsx`; `tests/pdse-ui-journey-navigation.test.ts`; `schemas/pdse-ui-surface-contract.json` | The named route components exist; the navigation test checks nine journey mappings, role entry points, server-side merchant ownership and owner-only ledger access. The current surface contract identifies monetary screens and role scopes. | Existing monetary formatting/projection gaps are separately recorded in `PDSE-CURRENT-HEAD-MONETARY-READ-MODEL-UI-GAP-AUDIT-20261112.md`. The surface contract is draft and must not be treated as frozen UI/API semantics. | Partial source slice reviewed; no required-contract assignment |

## Evidence limitations and follow-up

1. The exact source hashes and line anchors above are tied to the source checkpoint; re-fetch before using them after any source change.
2. `PDSE-UI-SURFACE-CONTRACT@1.5.0` is the current checked-in value at this checkpoint and remains `draft`. Older documents referring to earlier versions are historical evidence, not the current version.
3. The UI journey test is a source assertion test. It is not a browser-level accessibility, responsive, visual-regression, or end-to-end authorization test.
4. The existence of a draft architecture-to-UI synchronization contract does not establish an approved runtime synchronizer.
5. GOV/SEC/DSN/UX/UI are not promoted in the consumer registry by this matrix. Owner review and explicit consumer-to-contract decisions are still required.
6. The remaining IDs ARC, FIN, DB, BE, API, EXT, QA, DOC, REL and INT remain outside this partial review and must be reviewed against their own exact source, writers/readers, tests and governance evidence.

## Verification boundary

Documentation-only. No consumer-map/schema/resolver/analyzer changes; no source/runtime/UI/CSS/migration changes; no tests run as part of this matrix; no authorization, execution, merge or deployment is granted.

## Additional bounded source slices — 2026-11-12

| ID | Source evidence inspected | What the evidence establishes | What remains unresolved | Disposition |
|---|---|---|---|---|
| ARC | `scripts/pdse-contract-consumer-resolver.mjs`; `tests/pdse-contract-consumer-resolver.test.ts`; `docs/PDSE-RESOLVER-ARCHITECTURE-20261111.md`; `docs/PDSE-RESOLVER-IO-CONTRACTS-20261111.md` | A consumer-scoped diagnostic resolver and tests exist. The architecture and IO contracts explicitly remain proposals; resolver outputs retain `implementation_authorized=false`. | Resolver is not the manifest-v2 binding resolver; manifest/schema migration and owner adoption remain unapproved. | Partial source slice reviewed; no prerequisite assignment |
| FIN | `docs/PDSE-MONETARY-READ-MODEL-CONTRACT-DRAFT-20261112.md`; `migrations/0183_tahawy_source_currency_precision_snapshot.sql`; `migrations/0184_product_order_currency_precision_snapshot.sql`; `src/lib/commerce/referral-settlement-writer.ts` | Source precision snapshots and selected descendant writer persistence are implemented; read-model audit records unresolved projections/grouping and TAHAWY release-context mismatch. The shared DTO contract remains a draft. | No owner approval for the shared monetary DTO/release provenance semantics; no permission for API/UI implementation or historical backfill. | Partial source slice reviewed; contract remains draft |
| DB | `migrations/0184_product_order_currency_precision_snapshot.sql`; `migrations/0183_tahawy_source_currency_precision_snapshot.sql`; `tests/order-placement-idempotency.test.ts`; `tests/referral-settlement-writer-sqlite.test.ts` | Product/order precision fields and immutability constraints exist; order replay and referral settlement tests include precision-related evidence. | These tests do not establish every hosted-D1 migration path or every descendant/read-model lineage; hosted D1 T0–T6 gate remains open. | Partial source slice reviewed; migration/consumer coverage not closed |
| BE | `src/lib/api/commerce.functions.ts`; `src/lib/commerce/referral-settlement-writer.ts`; `src/lib/commerce/referral-settlement-sql.ts`; migrations 0064, 0068, 0122, 0184 | Production server-function and settlement writer source contains exact order/allocation-linked financial persistence and fail-closed readback paths; prior audits record the precise writer defects/fixes and parent-chain rules. | This is not a complete writer-family inventory; no global claim of all financial writer coverage is made. | Partial source slice reviewed; remaining writer families open |
| API | `src/lib/api/commerce.functions.ts`; `schemas/pdse-ui-surface-contract.json` v1.5.0; `tests/pdse-ui-journey-navigation.test.ts` | The server-function module defines the observed request/output and authorization boundary; the surface map lists the current route/journey targets. | Surface contract remains draft; no complete versioned API contract catalogue or consumer-to-contract assignments are evidenced. | Partial source slice reviewed; no prerequisite assignment |
| QA | `tests/pdse-impact-analyzer.test.ts`; `tests/pdse-contract-consumer-resolver.test.ts`; `tests/pdse-ui-journey-navigation.test.ts`; exact-head CircleCI status for `6695160be23828c43ec22beac1f849db804f3131` | Analyzer, resolver, and UI journey source tests exist; CircleCI verify reports success for the exact documentation commit. | A successful verify job does not by itself prove hosted D1 execution, browser accessibility/visual regression, or completion of T0–T6. | Partial source slice reviewed; QA closure remains open |

### Review coverage after this update

Bounded source slices are now recorded for GOV, ARC, FIN, DB, BE, API, DSN, UX, UI, SEC and QA. This is not the same as marking those consumer registry entries reviewed. EXT, DOC, REL and INT remain outside this matrix's substantive source review. The registry remains unchanged and all entries remain `unreviewed`.

## Remaining workstream source slices — 2026-11-12

| ID | Source evidence inspected | What the evidence establishes | What remains unresolved | Disposition |
|---|---|---|---|---|
| EXT | `packages/fnf/src/workflow-platform/workflow-platform-adapter.ts`; `packages/fnf-react/src/provider.ts`; `docs/CLOUDFLARE-ADAPTER-STATUS.md` | The repository contains a typed Workflow Platform adapter and a React provider for FNF, plus a Cloudflare adapter verification record. | These sources do not establish that the FNF provider is a SWENETR commerce integration or that its contracts are required by a PDSE consumer. The Cloudflare note is on a separate historical branch and explicitly withholds deployment/remote-D1 claims. | Source slice reviewed; SWENETR consumer applicability unresolved |
| INT | `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md`; `tests/pdse-impact-analyzer.test.ts`; `tests/pdse-contract-consumer-resolver.test.ts`; `scripts/pdse-contract-consumer-resolver.mjs` | There is a documented local built-Worker/D1 RPC integration path, alongside analyzer/resolver tests and migration-parity evaluation. | The integration plan's own status is bounded to local built-Worker RPC cases; remote/production D1 is unverified. Current exact-head hosted D1/T0–T6 evidence is not closed by these sources alone. | Partial source slice reviewed; integration gate open |
| DOC | `docs/EXECUTION-REGISTER.md`; `docs/PDSE-CONTRACT-CONSUMER-INVENTORY-20261111.md`; `docs/PDSE-WORKSTREAM-SOURCE-REVIEW-MATRIX-20261112.md` | The execution-register file is empty at this checkpoint; the consumer inventory and evidence matrix are the substantive current review records. | No populated canonical execution register is evidenced in the inspected file. Do not infer durable completion status from the empty file or scattered notes. | Source slice reviewed; documentation-control gap open |
| REL | `docs/PDSE-P0A-IMPLEMENTATION-READINESS-20261110.md`; `docs/PDSE-REPOSITORY-BRANCH-PR-INVENTORY-20261110.md`; exact-head CI status | The readiness document enumerates gates and explicitly separates approved architecture from unapproved operational release/migration actions. The branch inventory is a dated snapshot that warns it does not prove current mergeability or CI for every PR. | No repository-wide release approval, hosted deployment readiness, or complete current PR/branch reconciliation is established by these historical documents. | Partial source slice reviewed; release gate remains open |

### Review coverage after this update

Bounded source slices are now recorded for all 15 analyzer workstream IDs: GOV, ARC, FIN, DB, BE, API, DSN, UX, UI, SEC, EXT, QA, DOC, REL and INT. **This does not mean all 15 consumer entries are reviewed or ready.** For each ID, the matrix deliberately distinguishes source inspection from approved contract applicability. EXT applicability is unresolved; DOC and REL have explicit evidence gaps; INT's hosted/remote verification remains open. The consumer registry remains `inventory_pending`, and every entry remains `unreviewed` with an empty `required_contracts` list.


## Finance source-review addendum — TAHAWY source-to-book lineage — 2026-11-12

This addendum extends the bounded FIN evidence slice; it does not promote the FIN consumer-registry entry or assign required contracts.

| Source | Verified source behavior | Remaining limitation |
|---|---|---|
| `src/lib/api/commerce.functions.ts` lines 770, 792 | Association minor-unit and TAHAWY reward writers copy the fulfilled order's `currency_minor_digits` into their respective immutable source rows. | The source order has no currency-definition release ID, so the descendant writer cannot persist one. |
| `migrations/0075_tahawy_aggregation_source_owner_guard.sql`; `0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql` | Claim guards bind source family, beneficiary, TAHAWY amount/currency and held state. | They do not resolve or compare a currency-definition release ID. |
| `migrations/0181_tahawy_association_claim_locks_paired_projection.sql` | Association claims require the exact held paired minor-unit row, matching allocation/order/merchant/currency, amount and source precision; the paired row is reserved while the claim remains active. | The pair is exact only for the currently persisted tuple; release identity is absent. |
| `migrations/0182_tahawy_referral_claim_exact_source_snapshot.sql`; `0183_tahawy_source_currency_precision_snapshot.sql` | Referral Tree claim guard compares beneficiary, held status, TAHAWY/minor amounts, currency and precision; source precision is nullable for historical rows and immutable when present. | No currency-definition release identity exists on the source or claim. |
| `migrations/0072_tahawy_aggregation_book.sql` | Claim uniqueness, append-only facts and exact reversal equality cover every currently stored source field, including currency and precision. | Reversal equality cannot compare a release ID absent from the book schema. |
| `src/lib/api/commerce.functions.ts` lines 1229–1245, 1278–1465 | Account reads fail closed for non-empty books; claim creation rejects missing precision; idempotent replay, concurrent recovery and post-write readback compare source fields that are currently persisted. | None of these read/write/replay paths resolves or compares release identity. |
| `tests/tahawy-aggregation-book.test.ts` | Applies migrations in numeric order and exercises held-source claims, paired Association conditions, exact reversals, immutable book facts and source amount/currency constraints. | Explicitly skips migration `0160_fail_closed_referral_tree_terminal_transitions.sql`; the schema has no release-ID field, so the suite cannot test release-aware claim/reversal equality. Test definitions are not a test run or hosted-D1 proof. |

**FIN disposition:** source precision and source pairing controls are materially present and should be preserved. The unresolved gap is specifically immutable currency-definition release provenance across product/order/allocation/source entitlement/claim/reversal/readback. The monetary read-model contract remains a draft; no consumer prerequisite assignment is made. This is static source evidence only.

**Registry boundary:** `schemas/pdse-contract-consumer-map.json` remains unchanged; all consumer entries remain `unreviewed` and `required_contracts` remains empty pending explicit owner review.


### FIN follow-up — immutable monetary parent-chain classification — 2026-11-12

The additional review distinguishes direct source snapshots from descendants that must recover precision through an immutable parent:

- Product→order: `createProduct` in `src/lib/api/commerce.functions.ts` is EGP-only and writes the runtime-resolved EGP precision; `placeOrder` copies the exact product precision and rejects unknown/out-of-range values. Migration `0184_product_order_currency_precision_snapshot.sql` enforces matching and immutability. No release ID is captured.
- Allocation: `0008_commission_order_consistency.sql` binds the allocation to accepted order amount/currency; `0034_commission_allocation_financial_facts_immutable.sql` protects allocation facts. Allocation has no direct precision or release ID, so its exact `order_id` is the precision parent.
- TAHAWY component accruals and TAHAWY Budget Surplus: migration `0068_exact_tahawy_component_accrual_ledger.sql` binds exact TAHAWY amounts to allocation/order/currency/rule. These are TAHAWY-domain strings, not minor-unit display amounts; they must not be passed to a live-currency formatter.
- Minor-unit Budget Surplus and transaction referral: migrations `0063` and `0064` persist allocation/order linkage and currency guards, but no direct precision. A read model must validate the exact allocation→order parent chain.
- Referral Tree and Association source entitlements: `0183_tahawy_source_currency_precision_snapshot.sql` adds immutable nullable source precision. Non-NULL valid values are direct source-time precision evidence; historical NULL stays unknown. Release identity remains absent.
- Referral Tree path contributions: `0148_referral_tree_path_contributions.sql` guards exact reward/allocation/order/settlement ancestry and stores currency, but no direct precision; resolve only through the immutable order parent.

**FIN status remains source-reviewed, not consumer-approved.** No required contracts were assigned and the consumer map remains unchanged. Read-model implementation still awaits owner approval of the shared monetary contract.


### FIN follow-up — FX conversion provenance — 2026-11-12

Additional bounded source slice: `src/lib/commerce/currency-conversion-writer.ts`; migrations `0018_currency_conversion_snapshots.sql`, `0021_currency_snapshot_timestamp_integrity.sql`, `0022_currency_conversion_idempotency_payload.sql`, `0023_currency_conversion_rule_version.sql`, and `0073_currency_conversion_canonical_identity.sql`.

The writer validates the source amount/currency/precision against the exact fulfilled order and uses an immutable exchange-rate snapshot for the source/target pair. The conversion record persists source/target numeric precision, rounding rule and conversion-rule version. Target precision is still runtime Intl/ICU-derived. Neither the FX snapshot nor conversion stores source/target currency-definition release IDs. Database guards cover pair identity, timestamps, immutability, idempotency and arithmetic rule version, not currency-definition release provenance. The writer explicitly rejects settlement purpose; no settlement capability is inferred from the table enum.

**FIN disposition:** FX source numeric precision has an immutable order parent; target numeric precision is captured at conversion time but lacks an immutable registry-release parent. Both release IDs are absent. No finance consumer prerequisite assignment is made.


### QA follow-up — historical Worker/D1 commission expectations — 2026-11-12

`docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md` contains dated historical checkpoints that still mention 1% and 50/40/10. A documentation-only supersession notice has now been appended: those values are historical and are superseded by the current owner-approved 2.5% gross-sale commission and 50/20/20/10 component split. Future integration fixtures must derive expected values from the current versioned policy; historical CI evidence proves only the code/policy at its exact commit.

This correction does not rewrite historical run evidence or change commission behavior. No consumer-map status or required-contract assignment is made.


## FIN / BE / API / UI — exact monetary read-boundary evidence — 2026-11-12

The following source paths were rechecked after D4 approval. This is source evidence for the design and consumer proposal; it does not change the consumer map or authorize implementation.

| Surface | Exact source evidence | Concrete defect / contract requirement |
|---|---|---|
| Public catalogue | `src/lib/api/commerce.functions.ts` `listProducts` selects `price_minor,currency` but not `currency_minor_digits`; `Product.price_minor` is typed `number`. | Project exact amount as decimal text and preserve source precision/provenance. |
| Merchant inventory | `getMerchantDashboard` product projection selects `p.price_minor,p.currency` but omits `p.currency_minor_digits`. | Same shared DTO as catalogue; no route-specific scaling. |
| Merchant order history | Query selects `orders.*`; Order model exposes `currency_minor_digits?: number | null`, but minor amounts remain `number`. | Cast amount fields to text at SQL boundary and consume immutable order precision. |
| Stockout referral candidates | `listStockoutReferralCandidates` projects price and currency but omits precision; dashboard formatter assumes two digits. | Include the same source context as inventory/catalogue. |
| Merchant KPI | `getMerchantDashboard` uses a single `SUM(CASE WHEN status='fulfilled' THEN total_minor END)` across products/currencies. | Replace scalar with context-partitioned exact totals only after a consistent-snapshot/overflow-safe aggregation strategy is approved. |
| Owner Budget Surplus detail | `getOwnerBudgetSurplusLedger` selects `amount_minor` into JS `number`, limited to 500 rows. | `CAST(amount_minor AS TEXT)` before driver boundary; include precision/release/provenance derived only from validated immutable parent chain. |
| Owner Budget Surplus totals | Same function runs unbounded `SUM(amount_minor)` grouped only by currency/bucket, typed as number. | SQLite SUM can overflow signed 64-bit; cast after SUM does not fix it. No REAL fallback. Use exact BigInt aggregation only with a proven consistency/resource bound. |
| Owner UI | `src/routes/developer.tsx` `formatMinor` derives digits from current Intl and divides JS number by `10 ** digits`. | Consume MoneyAmountDTO; use persisted source precision and exact string formatting. |
| TAHAWY owner details/counts | Details retain exact `amount_tahawy` strings; count query groups currency/component only and omits source precision/release context. | Preserve text amounts; carry source context into summary; never cast to SQLite numeric or JS Number. |

### Important SQL/driver boundary finding

A later `BigInt(number)` conversion is not a repair if the database driver already materialized a signed 64-bit SQLite integer as an unsafe JavaScript number. Every minor-unit amount must be cast to text in SQL before it crosses the Worker API boundary. The owner Budget Surplus aggregate additionally requires a different design because `SUM` can overflow inside SQLite before JavaScript receives a value.

### Aggregation design gate

- Budget Surplus entries are append-only/immutable under migration `0063_budget_surplus_unearned_commission.sql`; a stable high-water scan of immutable rows is a candidate exact aggregation strategy, subject to D1 limits and validation.
- Fulfilled-order KPI rows have immutable financial facts but mutable lifecycle status. A multi-page scan can observe different fulfillment states across pages; a stable snapshot mechanism or separately authorized atomic rollup is required before returning an all-time total.
- Until the above is proven, fail closed with a deterministic unavailable/too-large result rather than emit a mixed, truncated, floating-point or stale scalar.

No runtime source, migration, test, or consumer-map record was changed by this review.


## UI scenario calculator boundary — 2026-11-12

A final route scan found an additional merchant dashboard formatting call site: the inventory/order/stockout amounts are persisted monetary records, while the scenario calculator at `src/routes/dashboard.tsx` (scenario price/cost/stock/demand state) is a non-persisted user-entered simulation. The latter is not a ledger or order DTO and must remain a separately typed scenario domain with explicit currency/precision. It must not be used as evidence of persisted source provenance or mixed into financial totals.

Exact route call sites identified:
- `src/routes/index.tsx`: shared public catalogue and selected-product checkout prices.
- `src/routes/dashboard.tsx`: KPI scalar, inventory price, order total, stockout candidate price, and separate scenario calculator outputs.
- `src/routes/developer.tsx`: owner Budget Surplus grouped totals and detail rows.

The file-level blueprint and exclusion list are in §32 of the monetary read-model contract. No runtime route or formatter changes were made.
