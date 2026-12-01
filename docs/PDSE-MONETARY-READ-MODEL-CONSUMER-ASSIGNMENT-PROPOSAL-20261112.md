# PDSE Monetary Read-Model — Candidate Consumer Assignment Review

**Date:** 2026-11-12  
**Branch:** `docs/parallel-development-engine-20261110`  
**Status:** Evidence-backed proposal only; not a consumer-registry update or implementation authorization  
**Candidate contract:** `PDSE-MONETARY-READ-MODEL@1.0.0`  
**Source:** `docs/PDSE-MONETARY-READ-MODEL-CONTRACT-DRAFT-20261112.md`

## 1. Purpose

Translate the owner-approved D4 semantic baseline into candidate PDSE workstream-consumer relationships. This proposal deliberately does not edit `schemas/pdse-contract-consumer-map.json`: the registry's contract bindings are policy inputs and must not be promoted from source sightings alone.

The contract ID/version above is a stable proposed identity for review. It represents the approved semantic baseline, not a complete schema/API implementation contract. The manifest contract state must remain `draft` until the detailed DTO, SQL, API, UI, and acceptance specification is complete and separately reviewed.

## 2. Candidate workstream assessment

| Workstream | Candidate relationship | Source evidence | Evidence limitation / decision needed |
|---|---|---|---|
| FIN | Direct required consumer candidate | Monetary read-model contract, financial lineage matrix, commission/TAHAWY/Budget Surplus read-model audits | Finance is the owning domain; confirm this contract is the exact prerequisite for finance implementation packages |
| BE | Direct required consumer candidate | `src/lib/api/commerce.functions.ts`; merchant KPI, catalogue, stockout-candidate and owner-ledger query findings | Backend has multiple writers and readers; this contract governs read-model projections only, not financial writers |
| API | Direct required consumer candidate | Server-function projections in `src/lib/api/commerce.functions.ts`; public product, merchant dashboard and owner ledger API outputs | No complete versioned API contract catalogue exists; define exact DTO API surface before binding |
| UI | Direct required consumer candidate | `src/routes/index.tsx`, `src/routes/dashboard.tsx`, `src/routes/developer.tsx` | UI surface contract remains draft; bind only after exact affected route/formatter contract is specified |
| DB | Conditional/indirect candidate | Migrations 0183/0184 and existing precision snapshots; read-query SQL grouping/overflow requirements | D4 does not itself authorize schema changes; some read-model work can use existing fields, while release identity requires a separately approved registry schema |
| QA | Verification consumer candidate | Existing currency/order/TAHAWY/FX tests and the new acceptance matrix in the monetary contract | QA may consume the acceptance contract, but the consumer map should distinguish verification reference from a hard prerequisite if its binding model supports that distinction |
| UX | Impacted design-review lane, not yet a required-contract assignment | Five API journey mappings in UI surface contract v1.2.0; journey routes in `src/routes/index.tsx`, `dashboard.tsx`, `developer.tsx` | Journey mapping establishes impact, not exact contract prerequisite semantics |
| DSN | Impacted design-review lane, not yet a required-contract assignment | Shared money formatter and existing design-token/RTL constraints | No source evidence establishes a separate DSN prerequisite binding |
| GOV | Governance record reference only | Owner decision packet and approved semantic baseline | No evidence that GOV implementation consumes the monetary DTO contract |
| ARC | Architecture reference only | Monetary contract and architecture-to-UI synchronization contract | ARC owns reconciliation, but no exact consumer prerequisite assignment is proven |
| SEC | No direct dependency established | Existing server-side owner/merchant authorization checks | Preserve authorization; monetary DTO contract does not define authorization semantics |
| EXT | No direct dependency established | Existing adapter inventory | No evidence that external adapters consume these read models |
| DOC | Documentation reference only | Execution register and contract docs | Documentation records the contract but is not thereby a runtime consumer |
| REL | Release-gate reference only | P0A readiness and release governance audit | No release workflow consumes this DTO directly |
| INT | Test-environment reference only | Local Worker/D1 plan and hosted-D1 gap inventory | Integration verification must respect the contract but no registry prerequisite is yet proven |

## 3. Recommended eventual binding set

Subject to detailed contract completion and owner review, the strongest direct-consumer candidates are:

- `FIN`
- `BE`
- `API`
- `UI`

`DB` and `QA` should be assessed separately because their relationship may be conditional or verification-oriented rather than a single universal prerequisite. `UX` and `DSN` are affected design lanes, but current source evidence establishes impact rather than required-contract semantics.

Do not assign `reviewed_none` to any other consumer based on this bounded analysis. The evidence does not prove absence of other contract dependencies.

## 4. Evidence required before registry promotion

For each direct candidate:
1. Pin the exact contract ID/version and final contract state.
2. Identify the exact package/workstream scope that consumes it.
3. Cite the source-to-read-model-to-API-to-UI path and the tests that verify the contract.
4. Separate direct required dependency from reference-only or design-review impact.
5. Record reviewer, timestamp and this evidence document as review reference.
6. Confirm the consumer registry schema/resolver can express the intended semantics without treating empty requirements as exemption.

## 5. Non-authorization

This proposal does not change the consumer map, manifest, analyzer, resolver, schema, API, route, database, test suite, financial writer, or deployment. No consumer is marked reviewed. `execution_authorized=false` and `write_operations=false` remain binding.


## 6. Exact source-path evidence update — 2026-11-12

The candidate FIN/BE/API/UI relationships above are supported by the following concrete read boundaries:
- `src/lib/api/commerce.functions.ts`: `listProducts` projection; `getMerchantDashboard` inventory/orders/KPI projections; `listStockoutReferralCandidates`; `getOwnerBudgetSurplusLedger`.
- `src/routes/index.tsx`: public product type/formatter and catalogue price rendering.
- `src/routes/dashboard.tsx`: merchant product/order/stockout price rendering and KPI presentation.
- `src/routes/developer.tsx`: owner Budget Surplus totals/details and runtime-Intl minor-unit formatter.
- `migrations/0063_budget_surplus_unearned_commission.sql`: Budget Surplus append-only immutable entry facts.
- `migrations/0184_product_order_currency_precision_snapshot.sql`: nullable product/order source precision snapshots and immutable source precision rules.

A critical additional constraint is now explicit: minor-unit integers must be cast to decimal text in SQL before the Worker driver boundary. The current owner ledger and merchant/order models use JavaScript `number` fields, and owner totals use SQLite `SUM`; both can lose exactness or overflow. Merchant KPI also needs a consistent snapshot because fulfillment status is mutable. These details strengthen the direct consumer candidates but do not yet justify consumer-registry promotion.
