# SWENETR — Architecture Inventory and Priority Reset
**Checkpoint date:** 2026-11-18  
**Repository:** `ismaileltahawy2/SWENETR`  
**Reviewed branch:** `fix/commission-reserve-terminal-states`  
**Reviewed HEAD:** `233cd9131101211dcacf8ba8d89cb0e5e5fac238`  
**Status:** Architecture/documentation checkpoint; not a declaration of implementation or test completion.

## 1. Purpose and evidence boundary

This checkpoint consolidates the current architecture control documents and the latest inspected source/evidence records into one dependency-ordered working view. It does not replace the Living Master Project Plan, Architecture Governance, Architecture Execution Order, Execution Register, Error Triage, or owner policy addendum. Those remain the detailed source documents.

Evidence is limited to GitHub repository metadata, branch heads, tracked documentation, and the exact source-level findings already recorded in the reviewed documents. No local Bun command, D1 replay, hosted database operation, CI rerun, production operation, or deployment was executed as part of this checkpoint. No code, migration, schema, financial record, or production setting was changed.

## 2. Repository and source-of-truth status

- The repository is private and the default branch is `main`.
- At review time, `main` pointed to `bd7f6a834b3f740dc40969461a0b5c6925824135` (2026-11-17 07:49 UTC).
- The active working branch `fix/commission-reserve-terminal-states` pointed to `233cd9131101211dcacf8ba8d89cb0e5e5fac238` (2026-11-18 11:26 UTC).
- The two heads are different. This checkpoint does not assume that `main` contains the later branch work or that either branch should be merged. All subsequent edits in this workstream must target the reviewed working branch unless an explicit branch decision changes it.
- Root `AGENTS.md` contains a SWENETR scope notice stating that the inherited scroll-scrub/Higgsfield template text is historical scaffold material, not authoritative SWENETR instructions.
- The governing document hierarchy is:
  1. `docs/SWENETR-MASTER-PLAN.md` — complete approved vision and cumulative decisions.
  2. `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` — intake, approval, boundaries and priority governance.
  3. `docs/ARCHITECTURE-EXECUTION-ORDER.md` — dependency-ordered execution queue.
  4. `docs/EXECUTION-REGISTER.md` — task, commit and evidence ledger.
  5. `docs/ERROR-TRIAGE.md` — active defect index.
  6. Domain contracts and owner addenda — detailed policy, data and lifecycle specifications.
- `docs/BRAND_TIMELINE.md` preserves 2026-10-01 as the immutable founding milestone: “ولادة الفكرة واختيار الاسم”. 2026-10-17 is explicitly not the foundation date.

## 3. Architecture domain inventory

The current documented architecture is organized into these connected domains. This is a document-level inventory, not a claim that every domain is implemented or accepted.

| Domain | Primary architecture responsibility | Current control/evidence reference |
|---|---|---|
| Product identity and governance | Canonical product identity, owner decisions, change intake, versioned policy | Master Plan; Architecture Governance; owner policy addenda |
| Identity and access | Authenticated principal resolution, roles, tenant/owner scope, least privilege, capability grants | AI Agent Platform Architecture; security and permission contracts |
| Commerce core | Shared product, merchant, inventory, order, fulfillment and stockout journey model | Commerce API Writer Ownership Map; order lifecycle contracts |
| Referral and routing | Registration ancestry, merchant-only horizontal route participation, route snapshots and eligibility | Owner Policy Reconciliation Addendum; referral V3 contracts |
| Financial architecture | Commission allocation, reserves, settlement, reversals, TAHAWY, live wallets and Budget Surplus as separate accounting domains | Commission entitlement, ledger, reserve and TAHAWY contracts |
| AI agent platform | Mission/task orchestration, workload identity, capabilities, leases, effect gateway, verification, memory and audit | AI Agent Platform Architecture and agent lifecycle contracts |
| Data and migration integrity | Ordered migrations, table/trigger ownership, immutable snapshots, foreign-key and data preservation | Architecture Execution Order; migration inventory; D1 harness contract |
| Runtime and integration | API adapters, Worker/D1 boundaries, external provider contracts, outbox/retry and recovery | Cloudflare adapter and integration status documents |
| Owner operations and audit | Owner control center, evidence review, read models, audit/reconciliation and controlled approvals | Owner Control Center; human review reconciliation |
| Experience and release | Customer/merchant journeys, Arabic/English and RTL, accessibility, responsive visual system, build/security/release gates | Master Plan; design brief; repository/release status |

## 4. Confirmed P0 architecture blockers

### P0-A — Canonical commission and referral allocation

The owner addendum records a 2.5% ordinary-sale commission on gross sale value, separately buyer-paid, with no silent increase to merchant-listed price. It also records one 20% total referral pool with customer-side and merchant-side 10% paths and a full-pool fallback only when the other path is authoritatively absent.

The older 50/20/20/10 schedule leaves 20 percentage points unreconciled against that newer direction. Current V3 source still models vertical merchant, vertical customer and horizontal merchant evidence paths, with separate vertical and horizontal pool amounts. The customer-side qualifying event and the mapping of vertical merchant ancestry versus horizontal merchant route participants into the merchant-side 10% are not settled.

**Gate:** do not change new-order allocation, reserves, settlement, or migrations until the owner-approved 100% schedule and path mapping are explicit, versioned, and conservation-tested. Historical snapshots remain immutable.

### P0-B — Registration-tree weighting and depth

The owner-confirmed three-position direction is root-to-leaf 1:2:4. The current order writer snapshots V2, whose three-position direction is 4:2:1. The four-eligible-ancestor example establishes ordering but not the exact fourth coefficient.

**Gate:** do not silently change V1/V2 history, infer 1:2:4:8, or change only the weighting helper. A forward-only version must align order creation, immutable snapshots, fulfillment, settlement, replay validation, schema constraints and tests. The exact four-ancestor allocation requires owner clarification before activation.

### P0-C — Repository and migration evidence

The repository readiness gate remains BLOCKED / NOT ACCEPTED. The migration inventory has declaration-level coverage of 234 SQL migrations, but full semantic migration order, effective trigger lineage, data preservation and isolated D1 replay remain open. The current execution register records a populated 0245 compatibility fixture and 0246 destination-reuse regression as coded but not runtime-executed; direct orphan destination-ID cases for the two reward tables remain open.

**Gate:** no production migration or live D1 mutation. Complete the isolated local D1 replay and focused regression evidence before claiming migration integrity.

### P0-D — CI result ambiguity

The execution register records multiple status records sharing the `ci/circleci: verify` context, including failed and pending records for recent commits. Failure-report IDs are diagnostic handles only; job logs were not accessible in the recorded checkpoint.

**Gate:** retrieve the exact failed job steps/logs through an authorized CircleCI view, classify the failure, and only then decide whether a targeted rerun or code fix is warranted. Do not label CI green or infer a cause.

### P0-E — Order journey trust boundary

The latest reviewed commit records closure of a stockout-route order-placement bypass: a new routed order must carry the journey ID produced by the full journey-start/preflight path; the legacy inline one-hop fallback is rejected, while idempotent retries are resolved before the guard.

**Gate:** source-contract assertion exists, but focused Bun and D1 runtime verification are not recorded. Preserve this as coded/source-hardened, not tested/accepted.

## 5. Dependency-ordered work queue

1. **Freeze the reviewed baseline.** Keep all work on the exact reviewed branch; capture exact HEAD and status evidence before each subsequent change. Do not merge branches as a shortcut.
2. **Reconcile owner policy.** Resolve the 100% commission allocation and the two 10% referral-path definitions, including authoritative-absence versus unverified evidence behavior.
3. **Resolve registration-tree depth.** Confirm the four-ancestor coefficient or explicitly define a safe supported depth/cardinality limit; then design a new forward-only rule version.
4. **Close commerce command contracts.** Trace order placement, stockout journey start, acceptance, cancellation, fulfillment, commission accrual, reserve and settlement through the same atomic/idempotent command boundaries.
5. **Close migration semantics.** Finish effective trigger chronology, table rebuild data preservation, FK enforcement, runner order and isolated local D1 replay.
6. **Close server trust boundaries.** Verify authenticated principal, tenant/owner authorization, capability scope, CSRF/origin/session controls, rate limits, and fail-closed direct RPC behavior.
7. **Prove financial invariants.** Verify gross-sale basis, minor-unit arithmetic, precision, component conservation, eligibility, reserve lifecycle, reversals, retries and no double consumption.
8. **Complete runtime evidence.** Execute focused Bun tests and isolated Worker/D1 integration; then inspect exact-SHA CI logs/results. Keep coded, tested, CI-passed and production-accepted as separate statuses.
9. **Reconcile user journeys and UI.** Only after real contracts and authorization are stable, synchronize customer, merchant and owner journeys, bilingual RTL/English UI, and responsive design. Unconnected capabilities must be visibly unavailable, not represented as live.
10. **Release readiness.** Build, design, security, legal/accounting, backup/restore and authenticated acceptance gates must be evidenced. No public release or deployment without explicit owner authorization.

## 6. Status discipline

- **DOCUMENTED:** a requirement or architecture contract is recorded.
- **SOURCE-OBSERVED:** code/schema/configuration was inspected; runtime behavior is not implied.
- **CODED:** a source change exists at a named commit; tests may still be unrun.
- **TESTED:** the named test actually executed and passed against the named commit/environment.
- **CI-PASSED:** the exact commit has an unambiguous successful CI result and the executed job scope is known.
- **ACCEPTED:** the applicable owner, security, financial, legal and operational gates are satisfied.

Never promote a status without its evidence. This checkpoint itself is documentation-only and does not change implementation status.

## 7. Next checkpoint

Continue with a source-backed crosswalk of the master architecture domains against their authoritative contracts, schema/migrations, API writers, tests and current evidence. Prioritize the P0 policy blockers above; do not expand into unrelated feature implementation or broad test campaigns while these architecture gates remain unresolved.
