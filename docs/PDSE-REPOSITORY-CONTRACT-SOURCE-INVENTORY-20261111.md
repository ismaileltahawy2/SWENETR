# PDSE Repository Contract-Source Inventory — 2026-11-11

## Status and authority

**Read-only source inventory.** This document records repository artifacts that may define, constrain, or evidence contracts. It does not approve contract-to-consumer mappings, freeze any contract, change business policy, or authorize implementation.

**Inspected branch head:** `b17b57ce7f7ff54db7e8b5999f628387117547d3`  
**Recursive Git tree:** 1,181 entries; not truncated.  
**Inventory scope:** repository paths and selected source/document contents. This is a first-pass source catalogue, not proof that every API, event, persistence, security, or UI contract has been semantically reviewed.

## 1. Confirmed PDSE contract inputs

| Artifact | Version/state | Source role | Consumer mapping |
|---|---|---|---|
| `PDSE-CHANGE-MANIFEST` | `1.0.0`, draft in the active change manifest | Change declaration / analyzer input | Not declared in manifest |
| `PDSE-UI-SURFACE-CONTRACT` | `1.1.0`, draft | Dedicated screen/journey impact input imported by analyzer | UI special-case path; exact UX/UI consumer set is not approved |
| `PDSE-CONTRACT-CONSUMER-MAP` | `1.0.0`, `inventory_pending` | Consumer registry | All 15 consumers remain `unreviewed`; all required lists empty |
| `PDSE-CHANGE-MANIFEST-SCHEMA` | Schema file, no independent contract version | Draft 2020-12 structure for the current legacy manifest | No consumer binding |

The test-only IDs `ORDER-API` and `UI-API` remain synthetic fixtures. They are not promoted to production contracts by this inventory.

## 2. Additional explicit contract/design documents discovered

These files are evidence-bearing design artifacts, not automatically frozen production contracts. Their stated status must be preserved.

| Repository artifact | Stated status / scope | Inventory treatment |
|---|---|---|
| `docs/PDSE-ARCHITECTURE-TO-UI-SYNCHRONIZATION-CONTRACT-20261111.md` | Proposed design contract; UI implementation not authorized | Candidate cross-layer architecture contract |
| `docs/PDSE-ALLOCATION-SCOPED-FINANCIAL-RECONCILIATION-CONTRACT-20261111.md` | Design contract proposal; implementation-neutral | Candidate financial reconciliation contract |
| `docs/PDSE-AUTHENTICATED-APPROVAL-EVIDENCE-CONTRACT-20261110.md` | Proposed; not approved or implemented | Candidate governance/security contract |
| `docs/PDSE-P0A-PRODUCT-ORDER-SNAPSHOT-CONTRACT-20261110.md` | Source-backed contract and acceptance criteria; implementation not authorized | Candidate product/order data contract |
| `docs/PDSE-RESOLVER-IO-CONTRACTS-20261111.md` | Proposed interface specification only | Candidate PDSE internal interface contract |
| `docs/PDSE-DIAGNOSTIC-CONTRACT-SPECIFICATION-20261111.md` | Proposed interface contract; not adopted or implemented | Candidate diagnostics contract |
| `docs/ASSOCIATION-TAHAWY-FULFILLMENT-CONSERVATION-CONTRACT.md` | Proposal; source-bound fulfillment accounting | Candidate Association/TAHAWY financial contract |
| `docs/CURRENCY-PRECISION-CONTRACT.md` | Design contract; not activation authorization | Candidate currency precision contract |
| `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` | Design contract / not implemented | Candidate product/order/allocation precision contract |
| `docs/PDSE-CONTRACT-CONSUMPTION-MODEL-PROPOSAL-20261111.md` | Design proposal; not adopted schema or execution policy | Consumer-binding model proposal, not a production dependency |
| `docs/PDSE-CONTRACT-BINDING-MIGRATION-GATE-20261111.md` | Read-only migration assessment | Compatibility constraints, not a consumer binding |

A filename containing “contract” is not itself proof of a stable contract ID, approved owner, frozen version, or consuming workstream. Where a document does not declare those fields, this inventory leaves them unresolved.

## 3. Source families requiring lineage review

### Commission pipeline trace

The database-level legacy-rate insert bypass and its affected post-migration test fixtures are mapped in `docs/PDSE-POST-0151-NEW-ALLOCATION-RATE-GUARD-PLAN-20261111.md`. This is a separate future-insert hardening task; it must not rewrite historical allocations or be conflated with the retroactive adjustment workflow.

The source-to-writer-to-ledger trace and the confirmed historical-rate divergence are documented separately in `docs/PDSE-COMMISSION-PIPELINE-LINEAGE-AND-RETROACTIVITY-GAP-20261111.md`. That audit confirms 2.5% / 50-20-20-10 for new accruals, while migration 0151 and its test preserve 1% historical snapshots. It records the required safe reconciliation path and explicitly does not authorize historical financial writes.

### 3.1 Application/API boundary — exported commerce operations

A direct source scan of `src/lib/api/commerce.functions.ts` at blob `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c` found **26 exported TanStack server functions**. This establishes a concrete API boundary inventory; it does not by itself establish complete request/response contracts or consumer ownership.

| Capability family | Exported operations |
|---|---|
| Authentication/session | `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount` |
| Product/catalog | `listProducts`, `createProduct`, `deleteMerchantProduct`, `listPublicMerchants` |
| Order/fulfillment | `placeOrder`, `getMerchantDashboard`, `updateOrderStatus` |
| Commission/currency/TAHAWY | `createOrderReportingConversion`, `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`, `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `settleMyFulfilledReferralReserve` |
| Stockout/referral routing | `listPublicStockoutRouteOptions`, `createStockoutReferral`, `listStockoutReferralCandidates`, `listMyStockoutReferrals` |
| Canonical identity | `reviewCanonicalProductIdentity` |
| Public communication/metrics | `submitPublicMessage`, `getPublicStats` |
| Notifications | `listMyNotifications`, `markMyNotificationRead` |

The file imports dedicated commerce modules for commission allocation, TAHAWY commission, referral distribution, Budget Surplus access, canonical product identity, currency minor units, merchant-listed pricing, order idempotency, currency-conversion writing/arithmetic, TAHAWY aggregation, D1 batch readback, referral settlement writing, and fulfillment-batch recovery. These are candidate contract/writer boundaries to trace separately. A function name or imported helper does not prove a workstream binding.

Input-boundary inspection also found 15 operations with explicit Zod `.validator(...)` input validation and 11 operations without an input validator (read-only/no-input operations or session-derived commands). The validated operations are:

- Account: `registerAccount`, `loginAccount`.
- Product/order: `createProduct`, `deleteMerchantProduct`, `placeOrder`, `updateOrderStatus`.
- Finance/currency: `createOrderReportingConversion`, `updateOwnerProjectShareException`, `recordMyTahawyAggregationChoice`, `settleMyFulfilledReferralReserve`.
- Identity/public communication: `reviewCanonicalProductIdentity`, `submitPublicMessage`.
- Stockout/referral/notifications: `createStockoutReferral`, `listStockoutReferralCandidates`, `markMyNotificationRead`.

The 11 operations without an explicit input validator are `logoutAccount`, `getAccount`, `listProducts`, `listPublicStockoutRouteOptions`, `listPublicMerchants`, `getMerchantDashboard`, `getPublicStats`, `getOwnerBudgetSurplusLedger`, `getMyTahawyAggregationLedgerStatus`, `listMyStockoutReferrals`, and `listMyNotifications`. This classification describes the visible server-function declaration only; it is not an authorization audit.

### 3.2 Persistence and database invariants

The inspected tree contains **174** numbered SQL migration files under `migrations/`, through `0170_fx_timestamp_precision.sql`. Their names cover, among other areas:

- order lifecycle, order snapshots, idempotency, and merchant/product consistency;
- commission allocation, reserve, split, rounding, reversal, and payout controls;
- Association eligibility, pool conservation, reward allocation, and TAHAWY accounting;
- referral-tree, transaction-referral, stockout route, participant, and notification evidence;
- currency conversion, FX snapshots, currency identity, and timestamp precision;
- Budget Surplus, owner-policy audit, and append-only ledger protections.

These SQL files are persistence constraints and migration history. They must not be counted as 174 independently versioned business contracts. The migration harness in `tests/schema.test.ts` discovers all numbered files, sorts lexically, and applies them to in-memory SQLite for tests. The existing migration-history reconciliation documents six duplicate numeric prefixes (0116, 0117, 0118, 0119, 0122, 0123) and explicitly warns against casual renumbering. This inventory does not alter migration names or infer hosted D1 application.

### 3.3 Other package/API schema sources

- `packages/app-landing/src/schema.ts` defines Zod schemas for landing content. This is a UI/content package schema, not evidence of a commerce or financial contract.
- `packages/fnf/src/define-job.ts`, `packages/fnf/src/spec.ts`, `packages/fnf/src/errors.ts`, and `packages/fnf/ai/AGENTS.md` define SDK job, wire, error, and consumer conventions. These belong to a separate package/API contract family and should be mapped only where a PDSE change actually touches that package.
- `schemas/change-manifest.schema.json` and `scripts/pdse-impact-analyzer.mjs` remain paired structural/semantic validation sources. The existing conformance audit records that current tests do not run a standards-compliant Draft 2020-12 validator.

### 3.4 Existing currency and pricing evidence packages

The branch also contains prior bounded audits and design contracts that should be reused rather than recreated:
- `docs/PDSE-P0A-PRODUCT-ORDER-SNAPSHOT-CONTRACT-20261110.md`;
- `docs/CURRENCY-PRECISION-PRODUCT-ORDER-ALLOCATION-TRACE.md`;
- `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`;
- `docs/CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md`;
- `docs/CURRENCY-PRECISION-RETRY-REPLAY-REVERSAL-AUDIT.md`;
- `docs/CURRENCY-CONVERSION-WRITE-BOUNDARY.md`;
- `docs/PDSE-COMMISSION-PIPELINE-LINEAGE-AND-RETROACTIVITY-GAP-20261111.md`.
- `docs/PDSE-RETROACTIVE-250BP-COMMISSION-ADJUSTMENT-CONTRACT-20261111.md`.

Several currency audits record earlier branch/head baselines in their own headers. Treat them as historical evidence until their paths and claims are revalidated against the active PDSE branch; do not silently transfer their source-branch assertions to this branch.

The current pricing/commission policy is `docs/commerce/universal-pricing-multi-currency-policy.md`. Its earlier 1% / 50-40-10 and gold-fallback wording was superseded on this branch. The current document states 2.5%, 50/20/20/10, buyer-paid separate commission, retroactive reconciliation requirements, and USD↔EGP display-only conversion constraints.

### 3.5 UI and journey boundary
- `schemas/pdse-ui-surface-contract.json` declares screen routes, roles, evidence labels, domain-to-surface mappings, and journey mappings.
- The analyzer consumes this file independently of ordinary manifest contracts.
- Route implementations, UI journeys, shared styling, and test contracts must be traced from the declared paths; no additional surface/journey relationship is inferred from a domain name.

## 4. Consumer mapping status

The canonical workstream IDs remain the 15 IDs declared by the analyzer: `GOV`, `ARC`, `FIN`, `DB`, `BE`, `API`, `DSN`, `UX`, `UI`, `SEC`, `EXT`, `QA`, `DOC`, `REL`, and `INT`.

**No production consumer mapping is approved by this inventory.** The following are evidence-backed investigation priorities, not assignments:

| Consumer area | Candidate source families to inspect | Current mapping state |
|---|---|---|
| GOV / SEC | authenticated approval evidence, owner-policy audit, authorization handlers | Unreviewed |
| ARC | PDSE architecture and cross-layer contracts, shared domain dependencies | Unreviewed |
| FIN | commission policy, allocation/reconciliation, currency precision, referral and Association ledgers | Unreviewed |
| DB | numbered migrations, schema tests, persistence constraints, migration history | Unreviewed |
| BE | server-function writers, transaction/session boundaries, ledger and order persistence | Unreviewed |
| API | Zod request schemas, server-function outputs, read models, event/wire contracts | Unreviewed |
| DSN / UX / UI | UI surface contract, routes, journeys, design tokens, accessibility and visual tests | Unreviewed |
| EXT | external provider adapters and integration-specific request/response contracts | Unreviewed |
| QA / INT | schema, migration, resolver, integration and exact-head CI evidence | Unreviewed |
| DOC / REL | decision records, release gates, reproducible verification and evidence registers | Unreviewed |

These groupings identify where to continue source inspection; they do not authorize changing the registry's empty `required_contracts` arrays.

## 5. Known integrity and evidence boundaries

1. A named design document is not automatically a frozen contract.
2. A SQL trigger or migration proves a persistence invariant exists in source; it does not by itself prove the complete writer, API, UI, or consumer lineage.
3. A server-function Zod schema proves only the validation shape at that boundary until outputs, database writes, read models, authorization, and tests are traced.
4. A UI surface mapping is not a functional API/financial contract and cannot replace one.
5. Test fixtures are not production contract catalogue entries unless separately defined and approved.
6. The 174-migration count and file classifications are repository-tree observations. They do not prove migrations were applied to hosted D1.
7. The active consumer registry remains `inventory_pending`. Resolver diagnostics remain non-authoritative; the legacy contract gate remains active.
8. `execution_authorized` and `write_operations` remain hard false. No financial, commerce, security, migration, UI runtime, merge, or deployment behavior is changed here.

## 6. Next source-review sequence

1. Extract stable contract identities and declared versions from the explicit PDSE and domain contract documents; record status and source commit, not filename-derived guesses.
2. Trace financial source → writer → ledger/destination → read model/API → UI surface → tests for each of the four commission components independently.
3. Trace order/product snapshot and currency precision from schema/migration through product/order writers, replay/idempotency, and read models.
4. Trace role/authorization and owner approval evidence from authentication middleware through server functions and audit persistence.
5. Trace external adapters and package SDK contracts separately from SWENETR commerce contracts.
6. For every candidate relationship, record exact source path/hash and whether the evidence proves direct consumption, indirect dependency, or only adjacent context.
7. Only after each workstream has complete reviewed evidence should its registry entry be promoted to `reviewed_none` or `reviewed_requirements`. Until then, retain `unreviewed`.

## 7. Verification record

- Recursive tree inspected at commit `b17b57ce7f7ff54db7e8b5999f628387117547d3`; 1,181 entries; tree response not truncated.
- Numbered migration files counted from that tree: 174.
- Selected source documents, schemas, analyzer, API boundary, and migration test harness fetched from branch `docs/parallel-development-engine-20261110`.
- No test command was run locally as part of this inventory.
- No contract was frozen, no consumer mapping approved, no registry entry promoted, and no runtime behavior changed.
