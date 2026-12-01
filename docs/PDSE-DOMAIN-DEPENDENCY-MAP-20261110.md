# PDSE Domain & Dependency Map — 2026-11-10

**Status:** INITIAL EVIDENCE-LINKED MAP — NOT EXHAUSTIVE  
**Source baseline:** PR #72 head branch `feat/partial-reversal-on-referral-settlement-stack-20261104` plus its current architecture/audit documents  
**Purpose:** Define where parallel work is safe, where a frozen contract is required, and where sequential financial/security gates apply.

## 1. Source documents used

- `docs/ARCHITECTURE-EXECUTION-ORDER.md` — authoritative sequential implementation queue and priority order.
- `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` — governance and approved decision ordering.
- `docs/P0-SCHEMA-TO-UI-INVENTORY.md` — initial schema → service → ledger/helper → tests/UI evidence.
- `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` — amount-bearing writers, provenance gaps, and precision dependencies.
- `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` and `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` — canonical currency tuple and registry design.
- `docs/FX_EVIDENCE_TRUST_BOUNDARY.md` and `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md` — FX trust boundary and design-only provider ingestion.
- `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`, `docs/PARTIAL-REVERSAL-FINANCIAL-WRITER-AUTHORIZATION-TRACE.md`, and `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md` — reversal source-family and authorization constraints.
- `docs/PDSE-REPOSITORY-BASELINE-20261110.md` — PR and branch topology.

These documents are evidence sources, not proof that every implementation is complete or every test has passed.

## 2. Canonical dependency layers

| Layer | Domain | Authoritative source / current evidence | Consumers | Blocking dependency |
|---|---|---|---|---|
| L0 | Owner decisions and policy versions | ADRs, architecture governance, effective-dated policy records | Every implementation lane | Decision must be approved and unambiguous |
| L1 | Identity, session, role and scoped authorization | account/session handlers, role assignments, scoped permission evaluator, security tests | All protected API functions, owner controls, merchant/customer screens | Server-derived identity and role contract must be frozen |
| L2 | Product identity, price, stock and order | product schema, order state/snapshot migrations, commerce API | commission, fulfillment, merchant/storefront UI | Immutable order commercial snapshot and stock transaction contract |
| L3 | Currency precision provenance | current product/order/allocation tuple design; P0-A writer inventory | Every amount-bearing writer, read model, export, UI formatter, FX leg | **Critical upstream blocker:** approved source artifact/release + immutable tuple |
| L4 | Commission basis and allocation | versioned 250bp rate and separate 50/20/20/10 split; order snapshots and allocation helpers | reserves, referral/Association entitlements, order UI | Order snapshot + currency tuple + frozen commission contract |
| L5 | Referral ancestry and sale attribution | verified registration edges, path contribution records, stockout route snapshots, transaction route roles | referral reward writers and held reserve accounting | Verified ancestry, route, actor/role and exact order attribution |
| L6 | Ledger, reserve, compensation and reversal | append-only component ledgers, held reserve, partial-reversal prototype/design, authorization policy | owner accounting views, audit/reconciliation, TAHAWY source claims | Source-family-specific lifecycle, conservation, idempotency, authorization |
| L7 | TAHAWY aggregation and Association | source entitlements, Association paired projections/cohort design, aggregation book | user wallet views and owner accounting views | Exact source lineage + currency tuple + paired liability/claim rules |
| L8 | FX and gold reference | immutable quote snapshots and reporting-only conversion; provider ingestion is not present | reporting/read models only until separately approved | Authenticated ingestion, quote provenance, timestamp precision and source/target tuple |
| L9 | Read models and API contracts | commerce functions and route-facing DTOs | storefront, merchant dashboard, owner/developer dashboard, exports | L2–L8 contracts; exact aggregation and currency partitioning |
| L10 | Design system, UI and UX journeys | current routes: index, dashboard, developer; route inventory in P0-A audit | Customer, merchant, owner and future user flows | Role/state/API contract; design can start on versioned mocks |
| L11 | Test, security and integration evidence | unit, migration, SQLite, Worker/D1 harnesses, CircleCI | integration gate and release decision | Exact commit, environment, test scope and independent review |
| L12 | Release/publication | deployment configuration and release governance | public platform | Build + design + legal/security acceptance + explicit owner authorization |

## 3. Domain-specific data lineage

### A. Product → order → commission

`Product (current listing + current verified currency tuple)`
→ atomic order placement / stock reservation
→ `Order (immutable commercial snapshot)`
→ `Commission allocation (rate version + split version + exact basis)`
→ commission component ledgers and reserve facts
→ role-scoped read models
→ storefront / merchant / owner views.

**Gate:** Product price/currency edits are prospective for new orders only. Existing order snapshots and their descendants are never rewritten. Currency definition provenance must be established before generalizing beyond the current EGP/two-digit path. Commission rate version and split version are independent policy dimensions.

### B. Registration referral and transaction referral

Registration:
`verified referral_tree_edges`
→ immutable ancestry/path contribution evidence
→ eligible registration-referral beneficiary set
→ held referral-tree reward facts
→ TAHAWY source claim/compensation controls
→ owner read model.

Sale/transaction referral:
`immutable order + stockout route chain + transaction participant roles`
→ verified next-hop attribution
→ held transaction-referral reward facts
→ source-family-specific reserve/reversal and reconciliation
→ owner read model.

**Gate:** These are separate 20% pools and separate evidence paths. Do not derive sale attribution from free-text referral code or merge the two pools. Existing combined held reserve and conservation guards must be reconciled atomically before any reward posting/reclassification. No payout is authorized.

### C. Association

`exact canonical product identity + confirmed completed sales + eligibility evidence`
→ allocation-scoped Association cohort
→ paired minor-unit and TAHAWY projections / explicit zero-minor disposition
→ held liability and claim source evidence
→ owner accounting and eligible user view.

**Gate:** Exact product identity only; preserve one-sided legacy rows; no synthetic counterpart or backfill. Association-specific cohort/pair/held-liability semantics remain a separate reviewed design. Currency provenance is upstream; do not create an Association-only precision registry.

### D. Currency and FX

Current source evidence:
- Product creation remains EGP-specific and uses two digits.
- Order/allocation and many descendants carry currency/amount but lack the immutable source-time `currency_minor_digits + currency_definition_release_id` tuple.
- Existing FX snapshot and reporting conversion paths do not constitute trusted quote ingestion or settlement.
- Gold-reference settlement is blocked by migration 0169; migration 0170 records FX timestamp precision.

**Gate:** source artifact authenticity/licensing → approved immutable registry release → product/order/allocation lineage → descendant/read-model/UI propagation → populated migration and authenticated Worker/D1 proof. No historical precision is inferred from runtime Intl or guessed.

## 4. Confirmed monetary UI consumers

| Surface | File | Current observed responsibility | Dependency |
|---|---|---|---|
| Storefront/customer | `src/routes/index.tsx` | Product prices, order form/total and commission disclosure | Product/order DTO with currency + precision provenance |
| Merchant dashboard | `src/routes/dashboard.tsx` | Product/order values and sales aggregate | Merchant-scoped order/read-model contract; scalar sales aggregate is not multi-currency-safe |
| Owner/developer | `src/routes/developer.tsx` | Budget Surplus entries/totals and owner controls | Owner authorization + isolated ledger/read-model contract |

Other inspected routes and selected media components did not expose commerce-money fields. This is bounded by the current route/component audit; it is not a claim that every future screen or external consumer has been mapped.

## 5. Parallelization matrix

| Work package | Can run now? | Required contract / dependency | Execution mode |
|---|---|---|---|
| Branch/PR metadata and duplicate inventory | Yes | Repository snapshot | Parallel read-only investigation |
| Domain/source/consumer inventory | Yes | Existing schema and source evidence | Parallel read-only investigation; reconcile centrally |
| Design-system inventory and visual exploration | Yes | Current brand constraints; no invented business states | Parallel, non-production |
| UX journey inventory | Yes | Existing role/state evidence; mark unknown states | Parallel mapping only |
| Accessibility, RTL/LTR and responsive audit | Yes | Existing screens and approved design tokens | Parallel static review |
| Test impact matrix | Yes | Existing contracts and risk map | Parallel planning; test execution remains environment-dependent |
| Change manifest and dependency graph tooling | Yes | Approved PDSE schema | Sequential contract definition, then read-only implementation |
| UI implementation against mock API | Conditional | Frozen role/state/API mock contract | Parallel only after contract freeze |
| Backend service changes | Conditional | Frozen API/schema/event contract and file ownership | Separate branches after contract freeze |
| Currency registry / precision writer | No | Source authenticity, approved release, complete writer inventory | Sequential P0-A; owner-gated |
| Commission / reserve / referral settlement | No | Exact attribution, source-family, conservation, reversal and authorization contracts | Sequential and owner-gated |
| Shared financial migrations | No | Full parent-child lineage, migration order, populated fixtures and explicit approval | One serial migration owner |
| Authentication / authorization changes | No | Threat model, role/tenant contract, explicit approval | Sequential security review |
| Production data, payout, reserve release, deployment | No | Legal, accounting, security, independent review and explicit owner approval | Prohibited by PDSE automation |

## 6. File ownership and conflict controls

Initial ownership rules:
- A migration sequence has one designated writer/owner at a time; no parallel edits to the same migration or shared trigger contract.
- A shared service file such as `commerce.functions.ts`, `referral-settlement-attribution.ts`, or `referral-settlement-snapshot.ts` must have one active integration owner per contract version.
- UI files may be split by route only after DTO and role/state contracts are frozen.
- Tests may be authored in parallel against frozen contracts, but fixtures that mutate shared schema semantics must wait for the migration owner.
- Documentation can be parallelized by bounded file ownership; `EXECUTION-REGISTER.md` and master-plan edits must be serialized to avoid lost updates.
- PR stack order must be preserved until exact base/head and unique-content comparisons prove a safe alternative.

## 7. First dependency graph (high-level)

```text
Owner decision / policy version
        |
        v
Identity + authorization contract --------------------+
        |                                              |
        v                                              v
Product + order snapshot contract              UI role/state mock contract
        |                                              |
        v                                              +--> Design / UX / accessibility (parallel)
Currency precision source + release contract            |
        |                                                +--> UI implementation (after API freeze)
        v
Commission basis + allocation contract
        |
        +--> Registration referral ancestry
        |
        +--> Stockout / transaction route attribution
        |
        +--> Association exact-product cohort
        |
        v
Source-family ledger + reserve + reversal controls
        |
        v
TAHAWY / FX / read-model contracts
        |
        v
API + UI consumers + exports
        |
        v
Tests + security + reconciliation evidence
        |
        v
Integration / release gate (sequential; owner authorization)
```

The graph is deliberately conservative: some UI design and test planning can happen before financial runtime completion, but user-facing monetary behavior cannot claim operational readiness until upstream source and read-model contracts are verified.

## 8. Evidence gaps / next actions

1. Complete per-PR changed-file and patch-semantic comparison beyond the referral core.
2. Reconcile all 70 branch tips, including branches without PRs, with commit SHAs and ahead/behind comparisons.
3. Convert the high-level graph into machine-readable dependency nodes/edges with evidence refs and confidence.
4. Build the source→writer→ledger→read-model→API/UI→test matrix for each financial source family.
5. Freeze the first UI role/state mock contract; then assign design/UX/accessibility work as the first genuinely parallel slice.
6. Add JSON Schema conformance fixtures and deterministic DAG cycle/conflict tests before any task executor.
7. Do not change the Phase 0/P0-A financial order or any business/financial rule as a side effect of PDSE.

## 9. Completion status

- Evidence-linked source documents located: **DONE**.
- Initial domain layers and lineage: **DOCUMENTED / PARTIAL**.
- Monetary route consumer map: **DOCUMENTED / bounded to inspected routes**.
- Parallel vs sequential gates: **DOCUMENTED / initial**.
- Complete branch-tip SHA and patch-overlap matrix: **NOT COMPLETE**.
- Machine-readable DAG and tested impact analyzer: **NOT IMPLEMENTED**.
- Autonomous orchestrator / UI-UX synchronizer / test impact engine: **NOT IMPLEMENTED**.
- Production or financial side effects: **NONE**.


## 10. Newly confirmed PR conflict examples

The expanded patch audit confirms:
- PRs #39 and #40 independently modify the same migration 0122 and test file; their migration guard patch is identical, and #40 includes the #39 test plus an additional failed-transition assertion. #38 adds complementary identity immutability assertions to the same test file.
- PRs #29 and #30 both modify the same pricing helper/test path, but implement legacy 1% uplift/separate-commission behavior. They must not be treated as current policy implementation; the current approved commission is 2.5% separate from merchant-listed price, represented by the later #50–#52 stack.
- PRs #21 and #35 are broad main-based foundational drafts with overlapping commerce/API/migration/UI/CI surfaces and require a single migration-history reconciliation.
- PRs #49 and #52 both touch the commerce API; the role/session and commission/order stack is intentionally dependent and must not be split into concurrent edits to the same file.
- The referral timestamp sequence #42/#44 and siblings #39/#40/#38 share the same migration/test ownership boundaries.

See the patch-level findings in `docs/PDSE-REPOSITORY-BASELINE-20261110.md`. This confirms that parallel execution must be based on file/schema ownership and frozen contracts, not merely on different PR numbers.


### Scheduler enforcement update (2026-11-13)

The impact analyzer no longer maintains a separate hand-authored list of applied domain-to-workstream constraints. It derives them from the dependency graph and workstream crosswalk at plan-build time, and applies a constraint only when all of the following hold:

1. The source graph edge is explicitly `confirmed`.
2. Both endpoint layers have `confirmed` workstream mappings.
3. The source and target workstreams are present in the selected plan.
4. The target workstream already declares the source workstream as a dependency.

Partial graph edges and unresolved ownership mappings remain visible as evidence but cannot create scheduler constraints. Each applied constraint carries the graph edge's exact layer IDs, kind, confidence and evidence references. The plan projection includes the source edge set, and the plan verifier checks each applied constraint against that edge set, confirmed crosswalk ownership, and the actual `parallel_batches` dependencies.

This is still planning-only: it does not infer ownership for L3, L5, L6, L7 or L8, and it does not authorize implementation, writes, financial activity, merge, release or publication.


### Audited source-file projection (2026-11-13)

Added `schemas/pdse-domain-source-evidence-map.json` as a separate, explicitly partial index of 23 source, migration, UI-consumer, test and CI files. Each file is pinned to its Git blob SHA and linked to one or more domain layers with a bounded evidence scope and source-audit reference.

The map distinguishes:
- implementation sources from pure validators, migration guards, legacy precision helpers, UI consumers, tests and CI configuration;
- partial file evidence from a complete repository call-site inventory;
- source-file association from workstream ownership or implementation authorization.

The impact analyzer now projects candidate file paths and audited blob identities for the layers selected by a change manifest. The plan verifier reconstructs that projection from the canonical map and impacted domains, while the map verifier rejects missing files, symlink/path escapes, stale Git blob SHAs, inconsistent layer/file links and any attempt to grant ownership or execution authority.

Coverage remains explicitly partial: L0 has no verified runtime source in this slice; L3 retains the P0-A precision/provenance gap; L6's reversal module is a pure validator; L7's paired-reversal migration is a guard rather than a compensation writer; L8 has no verified gold quote provider. These absences remain visible rather than being filled with inferred paths.

CircleCI runs `bun run pdse:verify-source-map` as a required verification step. Exact-head CI success confirms this validation path for the tested commit; it does not make the inventory complete or authorize implementation.
