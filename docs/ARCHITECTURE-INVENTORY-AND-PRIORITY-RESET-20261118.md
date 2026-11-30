> **HISTORICAL ARCHITECTURE INVENTORY — CURRENT POLICY RECONCILIATION (2026-11-27).** This dated inventory already carries its own historical checkpoint notice. Its old 20%-total-referral, 4:2:1 and unresolved cross-transfer gates are superseded by [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). Do not use the old open-gate statements to direct new architecture.

> **Historical architecture checkpoint — 2026-11-24:** This 2026-11-18 inventory is preserved as dated analysis, not a current task queue or current branch snapshot. Current priority order is controlled only by ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md; current repository counts and PR graph are in REPOSITORY-INVENTORY-AND-RECONCILIATION.md; current defects are in ERROR-TRIAGE.md. Do not restart completed audits or reuse its old branch/head/counts without revalidation.

---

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


## 8. Critical source-authority and parity correction — 2026-11-18

The owner-designated source hierarchy is governed by `SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md` and must be read before interpreting any GitHub architecture item as the active Trade implementation:

1. **SWENETR Trade** is the original and primary Higgsfield project/source for approved development.
2. **SWENETR Network** is the backup copy, not a co-primary source and must not overwrite Trade.
3. The two unpublished prototypes `swenetr-marketplace` and `swenetr` remain outside this work scope.
4. GitHub `ismaileltahawy2/SWENETR` is an advanced development repository/target; it is not proven to be a mirror of Trade and is not automatically authorized as a replacement source.

### 8.1 Verified divergence facts from the parity register

- The inspected Trade checkout revision was `7ae6d363287fcc5c0c81b4484eb39532dc918ba7`; the parity register records a compact Trade commerce API and five Trade migration files.
- The GitHub development branch contains a materially expanded commerce API, 234 migration files, expanded tests, agent control-plane services and additional owner/reviewer routes.
- The recorded path/blob comparison covered 182 Trade paths and 809 GitHub paths across source, tests, migrations and docs: 173 shared paths, 158 identical blobs, 15 changed shared blobs, 9 Trade-only paths and 636 GitHub-only paths.
- The 15 changed shared files include commerce API, server bindings, route/UI files, server entrypoint, stylesheet, master plan and tests.
- Migration filename identity is unsafe: Trade `0005_integrity_guards.sql` is not GitHub `0005_merchant_association_pool.sql`; the two `0005` files have different purposes. Trade `0002` and GitHub `0002` differ in content, even though the recorded semantic diff described the difference as demo seed rows.
- Trade and GitHub have separate D1 histories. GitHub migration count or local test evidence must never be treated as proof of Trade's applied schema, production data state, or runtime behavior.

### 8.2 Required interpretation of this inventory

All domain maps, API writer maps, schema ownership maps, role journeys, agent architecture and migration inventories in this GitHub branch are **GitHub-target evidence only**, unless a separate parity record explicitly proves the same artifact and behavior in Trade. The previous section's repository hierarchy is therefore refined: GitHub is the current architecture-analysis and development workstream, while Trade remains the owner-designated primary source.

### 8.3 A0 work order — do not bypass

1. Preserve all source trees and branch histories; do not sync, merge, rebase, replay or transplant migrations.
2. Complete semantic review of the 15 changed shared files and map the 9 Trade-only paths and 636 GitHub-only paths to their business purpose.
3. Complete route-to-role-journey parity: each Trade route/action must map to a verified target contract or an explicit non-parity/gap record.
4. Complete schema-object parity for tables, columns, indexes, triggers, constraints, foreign keys and migration runner semantics. Filename comparison alone is insufficient.
5. Compare the exact current Trade checkout revision and its source configuration before any later adoption decision; do not assume the 2026-11-17 snapshot remains current.
6. Obtain an explicit owner decision on whether GitHub is the future target, a parallel development line, or a source for selectively reviewed modules only. This decision is not inferred by this document.
7. Any eventual adoption plan must be forward-only, separately reviewed, synthetic-data tested and approved; no production data export or live D1 write is part of this parity pass.

**Status:** source hierarchy recorded; selected path/hash parity is documented in the parity register; complete semantic parity, schema compatibility, current live Trade revision and target-adoption decision remain OPEN. No source sync, deployment, migration or production operation was performed by this checkpoint.


## 9. Domain readiness crosswalk — source evidence versus acceptance

| Domain | GitHub source evidence | Current architectural gap | Status at this checkpoint |
|---|---|---|---|
| Identity & access | Account/session APIs, role guards, agent workload identities and capability grants | One canonical identity/role/tenant contract across Trade and GitHub is not established; Trade parity remains open | SOURCE-OBSERVED on GitHub; NOT PARITY-VERIFIED |
| Merchant/business/supplier | Merchant/product APIs and dashboard | Supplier/business onboarding, document verification and supplier lifecycle APIs are not established | PARTIAL; supplier journey PLANNED / NOT PROVEN |
| Product/catalog | Product APIs, canonical product identity helpers and migrations | Exact screen-to-command, moderation lifecycle and parity mapping remain incomplete | SOURCE-OBSERVED; journey acceptance OPEN |
| Inventory/stockout | Restock command, stockout eligibility, journey sessions/hops and recent placeOrder journey-ID guard | Focused Bun/D1 execution of latest guard is not evidenced; full user-facing recovery and Trade parity remain open | CODED / SOURCE-HARDENED; NOT TESTED at latest checkpoint |
| Orders/fulfillment | placeOrder/updateOrderStatus, immutable snapshots, idempotency, lifecycle events | updateOrderStatus remains a high-coupling orchestrator; command decomposition must preserve one atomic transaction boundary | SOURCE-OBSERVED; architecture extraction design OPEN |
| Commission | 2.5% owner direction in addendum; historical 50/20/20/10 snapshots and buyer-paid order snapshots in source | New 100% allocation arithmetic conflicts with latest 20% total referral-pool direction | BLOCKED P0 |
| Registration referral | Versioned V1/V2 tree helpers, order snapshots and settlement consumers | Confirmed 1:2:4 three-level direction conflicts with active V2 writer 4:2:1; fourth ancestor coefficient unresolved | BLOCKED P0 |
| Horizontal merchant referral | Route journey, merchant eligibility, exact product, three-sale threshold and max-three episode rules | Existing V2 and V3 financial integration differ; cross-pool transfer policy conflict remains | SOURCE-OBSERVED; FINANCIAL ACTIVATION BLOCKED |
| Merchant Association | Exact canonical-product eligibility and reward schema/helpers | Full user-facing entitlement lifecycle and current allocation-policy reconciliation remain open | PARTIAL; no full journey acceptance |
| Reserves/settlement | Reserve lifecycle, held destination guards, owner previews and V3 planner/evidence helpers | V3 planner is not wired into active commerce writer; 0246 orphan destination anti-reuse coverage remains incomplete | BLOCKED for V3; V2 historical/source path retained |
| TAHAWY | Aggregation book, hold, claim and compensation workflows | Legal/denomination/operational activation gates remain; no live-currency conversion or payout is implied | SOURCE-OBSERVED; ACTIVATION DEFERRED |
| Budget Surplus | Separate owner ledger/read path and migration guards | Must preserve exact unearned/remainder reason/source linkage; no user wallet semantics | PARTIAL; owner read surface exists |
| FX display | Read-only CBE source/parser/display helpers and currency preference API | Customer-facing quote activation and source-rights/licensing review are not proven | IMPLEMENTATION PRIMITIVES; DISPLAY ACTIVATION GATED |
| Agent control plane | Registry, grants, tasks, leases, effect intents, approvals, verification and secret quarantine | Domain-specific server-only commerce/finance command adapters are not complete; scheduler/cleanup activation gated | CONTROL PLANE SOURCE-OBSERVED; DOMAIN EFFECTS NOT ENABLED |
| Notifications | In-app notification rows, scoped stockout audit and read APIs | External email/SMS/push delivery connectors and delivery proof are absent | IN-APP PARTIAL; EXTERNAL DELIVERY NOT CONNECTED |
| Owner operations | Developer route, Budget Surplus view, policy exception and agent/reviewer screens | Unified owner control-center IA, policy conflict view, complete audit/reconciliation and release controls remain incomplete | PARTIAL |
| Release/runtime | Worker build/test scripts, D1 harness, CircleCI/GitHub configuration | Hosted D1 acceptance, production binding parity, legal/accounting review, root-key restore drill and explicit release gate remain | BLOCKED / NOT ACCEPTED |

### 9.1 Architecture interpretation

The branch contains substantial implementation, but the maturity is uneven. The highest risk is not absence of code; it is the gap between isolated source modules and a single accepted end-to-end domain contract. Therefore the next work should focus on proving cross-context invariants and source parity, not adding new product features or agents.

### 9.2 Immediate next execution slice

1. Keep the Trade↔GitHub source-parity A0 gate ahead of any source adoption or release activity.
2. Resolve commission/referral policy arithmetic and exact evidence mapping before changing writers.
3. Resolve registration-tree weighting/cardinality before changing order snapshots.
4. Close targeted tests for the stockout journey-ID guard and 0245/0246 migration fixtures; do not launch the entire broad suite until the exact CI failure is diagnosed.
5. Map the updateOrderStatus write-set into domain-owned command contracts while preserving its existing atomic D1 transaction boundary.
6. Map agent capabilities to those command contracts; keep agent execution disabled where no adapter exists.
7. Only after those gates, reconcile UI journeys and release prerequisites.


## 10. Agent-to-domain authority boundary — 2026-11-18

The source-backed control-plane and effect-authority review is recorded in [AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md](./AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md).

The inspected agent control-plane API writes agent registry/capability/grant/approval/reviewer/audit/notification tables only; no direct commerce or finance write target was found in that file. Effect preparation and one-shot execution claim do not invoke a provider. The reconciliation path injects a read-only verifier and commits observed evidence; it is not a mutating provider adapter.

**Architecture status:** governed task/effect preparation and verification infrastructure is source-observed; domain-specific commerce/finance adapters and command bridges are not established in the inspected agent source inventory. Keep unsupported effect capabilities disabled. This finding is scoped to the inspected source files and does not certify the entire repository or runtime.


### 10.1 Agent task-delivery runtime clarification — 2026-11-18

A follow-up source trace of `dispatchAgentTask`, `claimAgentTask`, `startAgentTask`, `completeAgentTask`, `dispatchReadyMissionTasks` and `src/server.ts` found durable dispatch/lease/state primitives but no complete task-delivery/runtime path in the inspected application entrypoint. The scheduled handler invokes opt-in mission recovery and secret-quarantine cleanup only; it does not dispatch or execute ready tasks. The inspected file-based route inventory contains no explicit workload task-poll/claim/heartbeat/complete transport route.

This does not exclude a separately deployed external worker. Its identity, transport, handler registry, deployment and operational ownership are not established by this repository review. Until documented and verified, agent task runtime readiness remains **NOT ESTABLISHED**; do not describe the platform as autonomously executing tasks.


### 10.2 Agent RPC security-test coverage clarification — 2026-11-18

Agent-focused unit/source-contract test files exist, but the inspected `scripts/test-http-rpc-security.mjs` call-site inventory and `scripts/verify-server-function-transport.mjs` target list do not include agent control-plane RPCs. This is a test-coverage gap, not a demonstrated vulnerability. Add isolated local Worker/D1 HTTP-RPC tests for owner/reviewer authorization, exact grant scope, cross-origin sensitive operations, one-time secret response handling and replay/concurrency before enabling operational agent workflows. No tests were run in this review.


## 11. Role-to-UI journey discrepancy checkpoint — 2026-11-18

The follow-up route-to-command review is recorded in [SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md](./SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md), Section 7.

Source-observed GitHub-target gaps:
- Supplier registration is selectable and accepted by `registerAccount`, but no supplier onboarding/verification/workspace journey is established; supplier login returns to the public root.
- Customer account navigation exposes a link to the internal `/agent-approvals` reviewer surface. Server-side reviewer grants remain authoritative, but the customer navigation is incorrect.
- `restockMerchantProduct` exists as a merchant-scoped, idempotent server command, but the inspected merchant dashboard does not import or expose it.
- Customer account remains account/display-currency preferences only; order history/detail and return/dispute/refund remain absent.

Priority: correct role navigation and supplier availability messaging; then expose the existing restock command through a policy-aligned merchant journey; then specify customer order history and post-order lifecycle. These are GitHub branch findings, not proof of Trade parity. No application code was changed.


### 11.1 Checkout disclosure and currency gate — 2026-11-18

The GitHub public order modal source-previews EGP merchant subtotal, 2.5% buyer-paid commission and buyer payable total before the explicit unpaid-order request; it states that no online payment is collected. The server independently recalculates the fee and rejects non-EGP order placement before stock reservation. Therefore EGP disclosure is source-observed but not runtime-accepted, while non-EGP product display must not be mistaken for non-EGP checkout or commission support. Transaction-currency commission remains an unimplemented activation gate for additional currencies. See Section 7.6 of the role journey document.


### 11.2 Restock command acceptance gap — 2026-11-18

The restock command updates merchant-owned stock and appends its immutable restock event in one D1 batch; migration 0162 closes the matching open stockout episode via an AFTER INSERT trigger. The inspected migration test covers schema/episode constraints, not the full server command. The inspected test inventory did not show a service-level invocation of `restockMerchantProduct`. Require focused owner-denial, payload mismatch, same-key replay, concurrent identical request, batch failure, event/episode close and next-episode tests before exposing the action in the dashboard. See Section 7.7 of the role journey document.


### 11.3 Financial policy stop condition — referral pool denominator mismatch

A critical source-to-owner-policy mismatch is now documented in Section 7.8 of the role journey architecture. The fixed commission source allocates 20% to registration-tree referrals plus 20% to transaction referrals (40% combined). The later owner clarification describes a 20% total referral pool split into customer and merchant paths, with no horizontal customer referrals. V3's sole-available-mechanism logic only transfers its input pools; fulfillment currently supplies the old 20% + 20% source pools. Therefore V3 does not resolve the denominator conflict. Financial writers, migrations, reserve reclassification and V3 activation are blocked until the owner clarifies whether the newer 20% total replaces the old referral components and how the full commission remains conserved. No financial code was changed.


### 11.4 Registration tree weighting conflict

The current source labels V2 (4:2:1 root-to-leaf) as the owner-approved rule and V1 (1:2:4) as historical. The latest owner correction recorded for this project requires 1:2:4 and rejects 4:2:1. Both versions are accepted by V3 enrollment and historical snapshots are versioned, so do not rewrite old records. Inventory all order snapshot writers and settlement/replay readers, then design a new activation path for future orders only. Resolve together with Section 11.3 before any referral financial writer changes. See Section 7.9 of the role journey architecture.


### 11.5 Owner confirmation — independent horizontal and vertical referral pools — 2026-11-18

The owner clarified that referral allocation is 40% total, not 20%: horizontal transaction-route merchant referral receives 20%, and vertical account-tree referral receives 20%, split into 10% for each transaction party's account tree. Horizontal shares are equal among eligible merchant referrers/participants. Vertical shares use root-to-nearest-executor weights 1:2:4:8 (nearest ancestor weight 8; root weight 1). Neither transaction party (merchant or customer) may receive horizontal or vertical referral commission on that transaction. There are no horizontal customer referrals. This resolves the earlier denominator mismatch against the fixed 50/20/20/10 commission split.

The source still needs a distinct version for 1:2:4:8 and a full inventory of snapshot writers/readers/replay consumers. Preserve all historical versions and settled records. Before financial code changes, define short-tree/party-overlap/no-eligible-recipient behavior, no-recipient pool disposition, minor-unit rounding and residual assignment, then add conservation and D1 integration tests. Do not move unallocated shares between horizontal and vertical pools by assumption. No financial code, migrations, ledger or reserves were changed.


### 11.6 Referral source-to-policy implementation gaps — 2026-11-18

Follow-up source inspection after the owner's clarification identified concrete differences between the confirmed policy and current V3 code:

- The current vertical allocator is geometric V1: (2^{depth}). It gives 1:2:4:8 only when exactly four eligible ancestors are present; it extends to 1:2:4:8:16 at five levels. V2 reverses the weights. Migration 0166/enrollment writer accept only V1/V2. Owner must define whether the chain is capped at four or the doubling sequence continues.
- Current V3 vertical behavior gives half to each party's ancestry when both are present, the full vertical pool to the sole present path when the other is absent, Budget Surplus when both are absent, and holds when either is unverified.
- Current V3 also transfers between the broad vertical and horizontal pools when one mechanism is authoritatively absent. The owner's two independent 20% pools are confirmed, but cross-pool transfer disposition was not explicitly reconfirmed.
- Current recipient validation excludes only each subpath's own principal; it does not establish that both merchant and customer transaction parties are excluded from every vertical and horizontal beneficiary set.
- Current V3 horizontal allocation floors equal shares and sends residual minor units to Budget Surplus; the legacy compatibility splitter returns the remainder as undistributed. A single explicit residual rule is required.

No financial code, migrations, reserves, ledger or payout changed. Treat these as blockers for financial activation, not as evidence that existing historical records are invalid.


### 11.7 Confirmed new-order snapshot mismatch — 2026-11-18

Target-branch source confirms `commerce.functions.ts` writes `REGISTRATION_TREE_RULE_V2` on new orders. Migration 0161 defaults omitted versions to historical V1; fulfillment copies the order version into allocation; legacy evidence/replay checks equality; explicit legacy planners dispatch on the persisted version. The V3 enrollment writer/migration 0166 and V3 planner accept only V1/V2. V1 gives 1:2:4:8 only at exactly four ancestors; V2 is 4:2:1. Thus new orders currently snapshot a rule that conflicts with the owner-confirmed 1:2:4:8. Do not switch to V1 by guess or rewrite historical V2 snapshots. Define chain depth semantics, add a distinct future version, and update every writer, guard, enrollment, planner, replay and test consumer together.


### 11.8 Owner resolves ancestry depth — unbounded geometric weights — 2026-11-18

The owner confirmed that the vertical weighting sequence continues doubling for every additional ancestor without a policy depth cap: root-to-nearest-executor weights are (1,2,4,8,16,32,64,…), equivalently (2^{depthFromRoot}). The executor is excluded. This applies independently to each 10% vertical party pool. Current code's MAX_REGISTRATION_ANCESTRY_DEPTH=64 and both loader MAX_DEPTH=64 are implementation guards, not the approved policy; they must be replaced/reconciled so no chain is silently truncated. Implement exact BigInt arithmetic and fail closed on cycle, corrupt or incomplete ancestry. A distinct immutable rule version is required; preserve all historical V1/V2 records. Other gates remain: exclude both transaction parties from every beneficiary set, decide cross-pool absent-path disposition, settle horizontal residual policy, and complete populated migration/replay/D1 tests. No code or financial data changed.


### 11.9 V3 ancestry batch-guard depth and party-exclusion follow-up — 2026-11-18

The V3 ancestry batch guard also hard-rejects paths longer than 64 edges. This confirms the 64 cap is enforced at multiple stages, not only in the loader and weighting primitive. Its role-principal map validates role consistency for ancestry identities but does not, from the inspected guard conditions, prove the owner's stronger requirement that both transaction-party IDs be removed from every merchant/customer vertical and horizontal beneficiary list. Add explicit cross-party exclusion invariants and tests. No source changed.


### 11.10 Superseding implementation direction — one consolidated vertical-referral path — 2026-11-18

The owner directed that the existing referral path be corrected and consolidated rather than creating another independent route. This supersedes the earlier proposed separate weighting-path rollout, but does not authorize rewriting historical snapshots.

The final vertical rule is geometric doubling from root to nearest executor: 1,2,4,8,16,..., with no policy maximum and with the executor excluded. The 20% vertical pool is split into 10% merchant ancestry and 10% customer ancestry. If one role path is authoritatively absent, its 10% is added to the other present vertical path; if both are absent, the unassigned vertical pool goes to SWENETR Budget Surplus; if either is unverified, hold the vertical pool. The horizontal merchant-only 20% is an independent pool; neither pool may transfer to the other. Both transaction principals must be excluded from every vertical and horizontal beneficiary set.

The shared weighting primitive and ancestry safety guards have been updated: arithmetic is BigInt and no longer imposes a 64-depth cap; the loaders/resolver/batch guard share a 1024-edge operational budget, require a terminal query and fail closed if complete ancestry cannot be established. This operational ceiling is not a policy depth limit.

The active order writer still snapshots tree V2 and the legacy settlement planner still accepts only one ancestry chain. Do not change the new-order version field alone. The next implementation step is to fold the already-existing merchant/customer vertical evidence and subpath distribution into the current fulfillment/allocation/settlement/replay lifecycle, preserving the existing ledgers and historical version snapshots. Keep broad vertical↔horizontal transfer out of the consolidated policy path. No financial writer, migration, reserve, or historical ledger was changed in the current code slice. Tests have been updated but not run; CI is failing and requires diagnosis before acceptance.


### 11.11 Consolidation implementation slice — 2026-11-18

The owner’s instruction is to refactor the existing path and consolidate the vertical commission policy, not create another independent settlement route. This implementation slice did **not** activate the new policy or change financial snapshots.

Source changes now in the working branch:
- The common registration weighting primitive remains the single BigInt arithmetic source for the legacy compatibility facade and V3 planner. V1 computes root-to-nearest weights 1,2,4,8,... for every finite chain; V2 remains available only to honor persisted historical V2 snapshots.
- New-order snapshot selection intentionally remains V2 for now. It must not be switched to V1 until both merchant-side and customer-side vertical ancestry are loaded, evidenced, allocated, written, and replayed atomically through the existing lifecycle.
- Both the legacy attribution planner and the existing V3 settlement planner now reject either order principal if that identity appears in any available vertical or horizontal beneficiary list. The legacy API passes the executing merchant and purchasing customer as the exclusion pair.
- The old pure ancestry resolver now enforces the same 1024-edge operational budget as the loaders and V3 batch guard. It fails closed beyond the budget; this remains an operational limit, not a policy limit.
- Focused tests were added/updated for deep finite-chain arithmetic, complete-chain budget rejection, and cross-principal exclusion. Tests have **not** been executed; no test result is claimed.

Still open: the active legacy settlement path loads only one vertical ancestry chain. The existing V3 planner already models merchant and customer subpaths, but is not yet consolidated into the legacy fulfillment/allocation/settlement/replay writer. Do not enable V3 or switch the order snapshot until this integration and read-back proof are complete. No migrations, financial writers, reserves, reward ledgers, or historical rows were changed in this slice.


### 11.12 Additional integration blockers found in the existing path — 2026-11-18

A deeper source/schema pass identified three further blockers before the dual vertical path can be consolidated:

1. The active legacy order-channel loader and settlement preview currently load only the customer ancestry. The merchant ancestry is not yet part of the legacy allocation/settlement evidence.
2. Migration 0165 introduced immutable role-at-creation columns, but the legacy loader does not verify them. Older edges with NULL role snapshots cannot safely be promoted into a merchant/customer role-bound path; the integrated loader must fail closed on such edges.
3. Migration 0167_referral_v3_settlement_plan_ledger.sql constrains commission_referral_v3_settlement_lines.depth_from_root to 0..64. The new 1024-edge loader budget and unbounded BigInt arithmetic therefore do not make the V3 persistence schema deep-chain capable. A forward-only schema migration and populated upgrade test would be needed before any V3 line deeper than 64 can persist. Do not edit old migrations or bypass this constraint.

These are source/schema blockers, not owner-policy questions. Keep the active order snapshot and financial writers unchanged until both role-bound paths, path provenance, persistence constraints, replay, and read-back validation are integrated in the existing lifecycle.


### 11.13 Vertical-policy alignment and source audit — 2026-11-18

The existing shared arithmetic remains the final vertical rule: V1 is root-to-nearest 1,2,4,8,... using BigInt; historical V2 remains reverse-weighted only for orders that already carry that immutable snapshot. This work did not change any order snapshot, migration, financial writer, ledger, reserve, settlement, or historical record.

Changes committed to `fix/commission-reserve-terminal-states`:
- Removed an unused V2 weighting import from the active commerce API module; it did not control the order snapshot.
- Updated the V3 mechanism-matrix tests to pass the final V1 vertical rule instead of historical V2. Existing expected values in that matrix use one recipient per vertical path, so the change aligns the tested policy identifier without changing those one-recipient amounts.
- Added a pure-arithmetic assertion that V1 computes the weight at depth 1024 exactly as `1n << 1024n`. This proves the weighting primitive itself has no 64/1024 policy-depth cap; it does not prove that a 1025-edge ancestry can be loaded or settled.

Current boundary:
- The two ancestry loaders still enforce a 1024-edge operational resource budget and fail closed beyond it after requiring a terminal completeness query. This is deliberately distinct from the unbounded geometric weighting policy. Removing the service guard without a bounded-query/continuation and resource-control design would risk unbounded database work; do not remove it as a cosmetic change.
- The active order writer and dual-role V3 evidence/settlement integration remain separate from this test-alignment slice. Do not activate a new order policy version or modify financial writes until both merchant and customer vertical paths are proven end-to-end through allocation, persistence, settlement, replay, and read-back.
- The existing V3 planner's broad mechanism-pool transfer helper must not be used to transfer value between the final independent vertical and horizontal pools. The final policy only reallocates the two 10% subpaths within the vertical 20% pool.

Verification: three source/test commits are present on the branch. No test command was run in this environment and no passing CI result was established. Status is CODED / NOT TESTED. No financial data changed.


### 11.14 Settlement ancestry dispatch must follow the immutable distribution snapshot — 2026-11-18

A source audit of `loadReferralSettlementPreviewEvidence` found that it loaded role-bound merchant and customer ancestry for every order, even though migration 0247 explicitly backfills historical orders to `referral-distribution-v1-customer-tree-channel-fallback` and reserves `referral-distribution-v2-dual-vertical-independent-channels` for orders that snapshot the dual-role policy. This could cause historical V1 orders whose legacy edges lack role-at-creation snapshots to become un-settleable under the new role-bound loader. The query also referenced `source.order_referral_distribution_policy_version` without selecting that field or declaring it in the typed result.

Correction committed on the existing branch:
- Select `orders.referral_distribution_policy_version` as `order_referral_distribution_policy_version` and include it in the typed source row.
- For immutable V1 orders, load the historical customer ancestry through `loadVerifiedReferralAncestry`; do not require a merchant-role ancestry or promote legacy NULL role snapshots.
- For immutable V2 orders, load both merchant and customer role-bound ancestries and require the existing fail-closed verification path.
- Reject unknown policy versions rather than guessing a loader or reinterpreting a snapshot.

Commit: `4331d4b4488f80b57811ab51ca8e6c6a602485b0`.

Verification boundary: source diff and branch head were re-read after commit. CI is pending; no test suite was run locally and no passing result is claimed. This change only dispatches evidence loading according to the persisted policy snapshot. It does not change any commission amount, financial writer, migration, settlement, reserve, ledger, or historical row. Next acceptance work: add an integration fixture covering a populated V1 legacy edge with NULL role-at-creation fields and a V2 dual-role order, then run the targeted tests and full verification workflow.


### 11.15 Regression coverage for the V1/V2 ancestry boundary — 2026-11-18

Added `tests/referral-settlement-ancestry-policy-dispatch.test.ts` to pin the key compatibility boundary:
- The legacy customer ancestry reader accepts a verified historical edge whose role-at-creation columns are NULL, preserving the V1 migration contract.
- The role-bound V2 reader rejects that same edge as unverified and returns no beneficiaries; it does not infer a historical role from current role data.

Commits:
- `f8fe19c4b7f20c3b4e8b8f26b71cbd3ab844da05` — initial regression fixture.
- `b2de4be1cc36c66273852aee1b80e0353fc739ed` — complete the role-reader mock interface.

Verification boundary: the test source and commit were re-read from the branch. The test has not been executed locally; CI remains the acceptance gate. This is loader-level regression coverage, not yet an end-to-end test of the API settlement-preview dispatcher or a financial settlement writer. The next step is to extend the populated SQLite integration coverage to exercise both persisted order policy snapshots through the same preview path.


### 11.16 Settlement materialization must persist the immutable distribution-policy snapshot — 2026-11-18

A second source/schema audit found a concrete V2 settlement blocker: migration 0247 adds `commission_referral_settlements.referral_distribution_policy_version`, defaults historical rows to V1, and enforces that every new settlement header matches both its order and allocation snapshots. The active materializer omitted this column from its INSERT. Consequently, a V2 order would attempt to create a settlement header defaulted to V1 and be rejected by the database trigger. The materializer's read-back also did not compare the settlement distribution-policy snapshot, and its source query did not compare the allocation policy snapshot with the order snapshot.

Correction committed on the existing branch:
- Load the allocation's distribution-policy snapshot and fail closed unless it exactly matches the immutable order snapshot and the order policy is a known V1 or V2 value.
- Persist the exact order policy version when inserting the settlement header; do not rely on the migration's historical V1 default for new rows.
- Include the policy version in existing-settlement lookup and materialization read-back verification, so retry cannot silently accept a header from another policy version.
- Add a populated SQLite migration regression test proving a V2 settlement cannot fall back to the V1 default, succeeds only when it explicitly carries V2, and cannot later mutate that snapshot.

Commits:
- `8e8bd37b5713c1b2790c8583bba9146c423c7c90` — settlement source/header policy binding and read-back.
- `35b9faf392681141129688ea5e596ab3f3ec2b29` — explicit known-policy validation.
- `4198f6e0cc6856be760f8386ff575ff10f949e33` — SQLite migration regression fixture.
- `57d41af511d2c53d9b8b565573c4cf6225ea7db4` — migration filename matcher correction.

Verification boundary: source and test files were re-read from the branch. The SQLite test has not been executed locally. CircleCI for the latest commit is pending. No order/allocation/settlement records, balances, reserve amounts, reward destinations, or historical snapshots were changed. This is a code/schema compatibility correction, not evidence that full V1/V2 settlement integration is accepted. Next: run the targeted migration and ancestry tests, then full Bun test, typecheck, lint, and adapted-check workflows; inspect any failures before further implementation.


### 11.17 Settlement audit endpoint exposes and verifies the policy snapshot — 2026-11-18

Extended the owner read-only settlement audit to load the settlement header's `referral_distribution_policy_version`, compare it with the immutable order policy snapshot before reconciliation, and return the persisted policy version in its settlement summary. This closes the remaining audit-surface gap after 11.16: a settlement can no longer pass the owner audit while its header's distribution policy differs from the order/allocation policy, and the audit result explicitly identifies the version it checked.

Commit: `2e9ccd978f74e2a7ea2c447cd2625e4929593ba5`.

Verification: source diff reviewed from the branch. No local tests run; exact-head CI not yet confirmed. No financial records or balances changed.


### 11.18 Distribution-policy migration guard coverage — 2026-11-18

Expanded the populated SQLite regression fixture for migration 0247. It now also proves:
- A persisted V2 order cannot be rewritten to the historical V1 distribution policy.
- A commission allocation carrying V1 cannot be inserted against that V2 order.
- The valid V2 allocation remains insertable and the V2 settlement header must explicitly persist V2.

This tests the database-level chain of immutable policy identity across order → allocation → settlement, not merely the settlement's final header. It does not exercise the API preview dispatcher or materializer end-to-end, and it has not been executed locally.

Commit: `54e39d210f60a4d7ddfeac0f4e282f1606acd95c`.


### 11.19 Legacy V1 snapshot preservation fixture — 2026-11-18

Extended the migration 0247 SQLite fixture with a second, pre-policy-version order path. It omits the new distribution-policy column at insert time and verifies the migration default remains V1 on the order, allocation, and settlement header. The V2 fixture remains separate and explicitly supplies V2, so the test now covers both historical-default and current-explicit paths in the same migration run.

Verification status: the exact-head GitHub Actions run `44344039611` completed with failure, while CircleCI status remained pending at the last status query. The GitHub job response exposed no step details, so the failure cause is not yet attributable to this test. No local Bun execution is available in this pass. Treat all added tests as unverified until a readable failing log or a passing run is obtained.

Commit: `18afcb911e6a99b345b48799150e15f4a90895d1`; fixture canonicalization: `50f5a2405cab60df7668e32159e84497aca64bfb`.


Follow-up fixture review found and corrected a non-canonical historical channel-rule literal in the new legacy V1 allocation seed. It now uses the source-defined `referral-channel-v1-fixed-10-10`. This was a test-fixture correction only; exact-head GitHub Actions run `44344234285` also concluded failure without exposing step details, and CircleCI remained pending. Do not infer that the corrected fixture passes until the run logs or a green run are available.


### 11.20 Fulfillment replay binds allocation policy to order policy — 2026-11-18

A source review of the fulfilled-order idempotent replay predicate found it compared the allocation's commission, shares, channel rule, and tree rule to the expected snapshot, but did not explicitly compare `commission_allocations.referral_distribution_policy_version` with `orders.referral_distribution_policy_version`. Migration 0247 already enforces this relationship at allocation insertion and makes both snapshots immutable; the replay predicate now independently asserts the same equality. This closes the read-back/replay evidence chain instead of relying solely on the insert-time trigger.

Commit: `90ff6314ba76db19a8d58de9b918a082e1a42466`.

Verification: source change committed; no local tests run. GitHub Actions rerun of run `44344234285` attempt 2 also failed, but the job-log endpoint returned BlobNotFound, so the failure cause remains unavailable. CircleCI status must be rechecked against the latest code SHA.


### 11.21 Explicit regression coverage for V2 channel independence — 2026-11-18

Added a policy-level truth-table regression test for `REFERRAL_DISTRIBUTION_POLICY_V2`. It exercises all combinations of tree availability, transaction availability, and evidence verification, asserting that the two persisted source pools remain unchanged and are never cross-transferred. The same matrix is applied to TAHAWY bigint pools. An unsafe combined minor-unit total is also rejected.

This protects the defining V2 invariant independently from the historical V1 fallback tests and from the opt-in V3 transfer planner.

Commit: `0e80f7b334a158765067d6e78edbb50234d5ec4f`.

Verification: test added but not executed locally; CI remains the required execution evidence.


### 11.22 CI state after V2 regression-test commit — 2026-11-18

The V2 independent-pool regression tests were committed in source commit `0e80f7b334a158765067d6e78edbb50234d5ec4f`. GitHub Actions run `44345093018` completed with failure. The latest combined commit status on branch HEAD `145bd313f8df97c2c32cad364d84a68fde8a1d95` reports CircleCI `ci/circleci: verify = failure`, job `d60fc721-9951-4931-bc99-0ebdd3c2e474`.

The GitHub job-log endpoint returned `BlobNotFound`; the CircleCI browser inspection could not start because the connected browser automation wallet had insufficient balance. Therefore the failing step and root cause remain unknown. Do not attribute the failures to the new tests or change code speculatively. The next safe step is to obtain the CircleCI job step output or run the exact verification commands in a working checkout, then fix only the evidenced failure.

No local test execution is claimed.



### 11.23 Integrated V2 referral-settlement source audit — 2026-11-18

A focused source audit traced the current V2 policy from order placement through settlement planning:

- New orders explicitly snapshot `referral-distribution-v2-dual-vertical-independent-channels`.
- Fulfillment and settlement evidence dispatch V2 to both merchant-role and customer-role ancestry loaders. V1 remains on the historical customer-only loader; legacy NULL role-at-creation edges are not promoted into V2 evidence.
- The V2 channel resolver preserves the vertical registration-tree source pool and horizontal transaction-referral source pool independently. The settlement attribution planner receives both vertical ancestry paths, excludes both order principals from all reward channels, and derives horizontal merchant recipients only from the persisted stockout journey plus its eligibility snapshot.
- The consolidated vertical planner divides its vertical source pool between the verified merchant and customer ancestry paths, sends the whole vertical pool to a sole present path, and sends it to surplus only when both paths are authoritatively absent. Unverified ancestry fails closed. The horizontal source pool remains separately accounted and is not transferred into or out of the vertical pool.
- Existing focused tests cover the V2 channel truth table, dual-role planner arithmetic, sole-present vertical path, and V1/V2 role-snapshot compatibility. Migration 0247 tests separately cover immutable order → allocation → settlement policy identity.

Acceptance gap retained: no single populated-database integration test currently exercises an actual V2 order snapshot through the API settlement-preview dispatcher, materializer, idempotent replay, and owner read-back as one lifecycle. The existing tests are component-level and the SQLite migration fixture is schema/trigger-level; neither proves that complete API lifecycle end-to-end. Add that integration fixture before treating V2 settlement as fully accepted.

CI evidence rechecked against exact branch HEAD `50f87d465ccf4d725141ce4dc169e2eb8fcba34b`:
- GitHub Actions run `44345093018` failed on source SHA `0e80f7b334a158765067d6e78edbb50234d5ec4f`. Its job metadata reports zero steps and runner_id `0`; the run lasted approximately three seconds and the logs endpoint returned no readable content. This does not identify a source-code failure or prove that any test executed.
- CircleCI `ci/circleci: verify` remains `pending` on exact branch HEAD `50f87d4`; do not reuse the failure reported for the separate intermediate SHA `145bd31` as the current-head result.
- No local Bun test, typecheck, lint, D1 migration test, or build is claimed. Status remains CODED / NOT TESTED pending readable CI execution evidence.

No commission rates, pool amounts, financial rows, balances, historical policy snapshots, or feature flags were changed.


### 11.24 Combined dual-vertical and horizontal destination-projection regression — 2026-11-18

Added a composition-level regression in `tests/referral-settlement-destinations.test.ts` that passes both verified role-bound vertical ancestries and the persisted horizontal route through the versioned attribution planner and destination projection together.

The fixture verifies:
- The vertical pool remains 70 minor units and is split between merchant and customer ancestry paths; each path then applies the persisted geometric tree weighting independently.
- The horizontal pool remains 30 minor units and is divided equally between the two eligible prior route merchants.
- Merchant and customer order principals are excluded from all beneficiary channels.
- Destination projection preserves the separate 70/30 source components and accounts for the full 100-unit referral envelope.

Commit: `023afdfebdf3ebae66e51a5507bd620e6c42d6d9`.

Verification boundary: test source was re-read from the branch. It has not been executed locally; exact-head CI is the execution gate. This is a pure planner-to-destination composition test, not the missing populated-database API preview → materializer → replay → owner-read-back lifecycle test. No migration, financial writer, reserve, ledger, policy snapshot, commission rate, or historical record was changed.


### 11.25 V2 independent-pool absence regression — 2026-11-18

Added a second composition-level regression in `tests/referral-settlement-destinations.test.ts` for the asymmetric case where both vertical role paths are authoritatively absent while the horizontal stockout route has two eligible prior merchants.

The test asserts that V2 does not transfer the 70-unit vertical pool into the 30-unit horizontal pool: the vertical component is fully assigned to the correctly reasoned referral Budget Surplus destination, the horizontal component is paid only as held reward destinations to the two prior merchants, the executing merchant and customer remain excluded, and the aggregate remains conserved at 100 units.

This specifically protects the V2 `dual-vertical-independent-channels` policy from accidental V3-style broad-mechanism fallback. It does not change V1 historical fallback or enable V3.

Commit: `3357814c979b1e820071a7bbea9a8043eca08c68`.

Verification: source was re-read after commit; no local Bun execution is claimed. Exact-head CI remains pending.


### 11.26 Historical V1 destination compatibility regression — 2026-11-18

Added a compatibility regression in `tests/referral-settlement-destinations.test.ts` proving that a historical customer-only referral plan continues to emit customer-path ancestry snapshots even when a verified merchant ancestry is also available to the current process. This protects the order-bound V1 distribution policy from accidentally consuming V2 merchant-path evidence during a replay or read-back.

The test verifies that both reward rows retain `treePath: "customer"` in ancestry and attribution snapshots and that the historical referral amount remains conserved. No historical policy snapshot is rewritten; no migration or financial writer changed.

Commit: `04b4ed53ea20f9fd14f7d1cb743f7f855be8596e`.

Verification boundary: committed test source was re-read; not executed locally. CI remains the required execution gate.


### 11.27 Byte-stable V1 destination projection with additional merchant evidence — 2026-11-18

Strengthened the historical V1 compatibility regression so it compares the complete destination payload produced with customer ancestry alone against the payload produced when merchant ancestry is additionally available. Tree rewards (including serialized ancestry and attribution snapshots), horizontal rewards, Budget Surplus destinations, and total reclassified amount must remain exactly equal.

This closes a narrower gap in the prior assertion: preserving only `treePath: "customer"` would not prove the rest of the historical destination evidence remained unchanged. The test now verifies byte-stable destination objects for the legacy V1 plan while leaving the current V2 dual-path planner behavior separate.

Test commit: `0a4fe0d3b55c92a9ed2503f444b7ddc3548196d0`.

Verification boundary: source was updated and re-read; no local Bun execution is claimed. Exact-head CI remains the execution gate. No production code, migration, policy snapshot, reserve, ledger, or financial balance changed.


### 11.28 Shared production writer and atomic rollback regression — 2026-11-18

Extracted the exact SQL batch used by `materializeOwnerReferralEntitlements` into `src/lib/commerce/referral-settlement-writer.ts`; the owner API now calls this shared production writer rather than assembling its own inline statement array. The helper receives only server-derived allocation/order/reserve/currency/policy context and the already-built materialization; it does not accept beneficiary IDs from the client.

Extended `tests/referral-reserve-reclassification-migration.test.ts` to call this same production writer through a SQLite-backed D1 adapter. The test deliberately attempts a referral-tree reclassification above that component's 500-minor-unit cap (501). The trigger rejects the late statement; the batch transaction must roll back the earlier preparing header as well, leave no reclassification row, and preserve the source reserve as `reserved` at 1,000 minor units. The test now exercises the production writer's actual statement construction and ordering, rather than a hand-written SQL analogue.

This is writer-level integration coverage for both success and failure paths. A successful batch writes two component reclassifications into one Budget Surplus destination, commits the settlement header, and proves the full 400-minor-unit reserve is accounted for while remaining reserved. A failing batch proves rollback. A repeated invocation of the same production writer is also rejected by immutable settlement identity, and the test confirms that the header, reclassification rows, surplus destination, and reserve-balance view remain unchanged after the duplicate attempt. The authenticated API handler, populated evidence loader, idempotent replay, and owner audit/read-back are still not exercised end-to-end. Bun execution remains unverified in this session; CI is required. No migration, commission policy, reserve balance, payout state, or historical snapshot was changed.

Relevant commits: `8788bec`, `e57e6cc`, `72b55fb`, `f10bcac`, `fe68d4d`, `823b2f8`, `31db3f8`.


### 11.29 Replay and owner-audit contract regression — 2026-11-18

Added focused security-contract tests in `tests/commerce-security.test.ts` for the actual owner API source paths. The replay test locks down owner authorization, rejection of an incomplete `preparing` settlement, reuse of the full materialization read-back verifier for committed repeats, and the held-only financial boundary. The audit test locks down owner authorization, evidence reload, full destination verification, reserve conservation, reserved status, and the absence of write/batch operations in the audit handler.

These are source-contract tests around the server-function orchestration; they do not invoke authenticated server functions against a live D1 binding. Combined with the populated SQLite production-writer success/failure/duplicate tests, they cover writer behavior and API orchestration contracts separately, not as one end-to-end server invocation.

Test commit: `15b84da8afd49fdfba5df0c27f60a2e53d4766b0`.
Status: CODED / NOT TESTED locally; CircleCI remains the execution gate.


### 11.30 Fail-closed held-settlement audit reconciliation — 2026-11-18

Extracted the owner audit's aggregate conservation check into `src/lib/commerce/referral-settlement-audit.ts`. The helper independently validates safe-integer expected/reserve/reclassification amounts, reserve amount equality, reserved reserve state, held reward states, known component identities, overflow-safe component sums, and exact aggregate conservation. It returns component subtotals without transferring value between the tree and transaction components. The API still performs the full immutable materialization read-back comparison before calling this helper; the helper is not a replacement for destination/snapshot verification.

Added unit coverage for valid independent component totals and rejection of reserve mismatch, under/over reclassification, released reserve, non-held rewards, unsafe totals, overflow, and unknown component identities. Updated the API source-contract test to require the extracted helper.

Relevant commits: `37daf61`, `bd0e737`, `6f2d8fd`, `40d02c6`, `3684df8`.
Status: CODED / NOT TESTED locally; CI execution remains required.



### 11.31 Explicit order-principal exclusion in settlement evidence — 2026-11-18

Strengthened `validateReferralSettlementEvidence` so the evidence contract itself requires an exact, ordered exclusion list containing the executing merchant and, when present, the customer. The validator now rejects a missing, incomplete, duplicated, or altered principal-exclusion list before building the entitlement plan. It also rejects verified ancestry that is malformed, repeats beneficiary/edge identities, or contains either excluded order principal.

Added focused tests for omitted/partial principal exclusions, customer re-entry into a vertical beneficiary chain, and duplicate ancestry identities. Production evidence loading already supplies the exact order principals; this change makes that invariant explicit at the validation boundary instead of relying only on downstream planner checks.

Relevant commits: `6f45128` (validator), `7d8f238` (tests), `68f181f` (type-safe missing-evidence fixture).
Status: CODED / NOT TESTED locally. Exact-head CI remains pending; no live D1/API end-to-end result is claimed. No policy, rate, reserve, ledger, payout, migration, or historical snapshot changed.


### 11.32 V2 vertical ancestry is rebuilt from live edges instead of fulfillment-time evidence — 2026-11-18

A focused review of `loadReferralSettlementPreviewEvidence`, `loadVerifiedReferralV3RoleAncestry`, migrations 0066/0087/0088/0165/0166 and the horizontal evidence loader found a remaining attribution-integrity gap:

- The active V2 preview reloads merchant and customer vertical ancestry from current `referral_tree_edges` rows each time. It does not read a V2 order-bound vertical evidence snapshot captured in the fulfillment transaction.
- The immutable `commission_referral_v3_evidence_snapshots` table is explicitly V3-enrollment-only and is not read by V2 preview; it cannot be treated as a V2 snapshot.
- Edge identity and role-at-creation facts are immutable, and malformed/current-role-mismatched paths fail closed. However, the inspected edge triggers make only already-rejected/reversed statuses terminal. A held edge can be verified after fulfillment, and the V2 loader will then include it in a newly built path.
- Therefore, the first settlement preview/materialization can use a beneficiary path that differs from the graph state at fulfillment. The later replay/read-back comparison protects an already materialized settlement from changed destinations, but it does not pin the first materialization to fulfillment-time ancestry.
- Horizontal route and eligibility evidence already have persisted fulfillment-time snapshots; this finding is specifically about the two vertical registration ancestry paths.

Canonical finding and required correction: [Referral Settlement Evidence Integrity Gap](./REFERRAL-SETTLEMENT-EVIDENCE-INTEGRITY-GAP-20261118.md).

Required next implementation: persist a general immutable V2 order/allocation-bound snapshot for both vertical paths inside the existing atomic fulfillment write-set; bind it to order/allocation/principals/policy/tree rule; make preview, materializer, replay and owner audit verify that same snapshot rather than reconstructing recipients from current edges. Preserve V1 history and do not reuse or activate the V3-only table. Add a populated DB regression for held-at-fulfillment → verified-before-preview and the full API lifecycle.

Status: SOURCE-OBSERVED / IMPLEMENTATION GATE / NOT TESTED. No code, migration, order, allocation, reward, settlement, reserve, balance, payout or feature flag changed. Exact-head CircleCI remains pending; no GitHub Actions run is associated with the reviewed HEAD.


### 11.33 V2 fulfillment preflight order-state mismatch — 2026-11-18

The fulfillment call to `loadOrderReferralChannelAvailability(..., "order_pending")` occurs while the order row is `accepted`. The helper previously mapped the journey-session state to order status `pending`, causing the role-bound loader to reject valid V2 merchant/customer ancestry. The source now maps this preflight to `accepted`, and a source-contract regression requires that mapping and both role-loader calls.

Commits: `14407ab` (source correction), `cc361e1` (regression test).

This fixes the order-state mismatch only. The missing immutable V2 fulfillment-time vertical snapshot remains open; settlement must not reconstruct the first entitlement path from current edges.

Status: CODED / NOT TESTED. No local Bun run or exact-head passing CI is claimed. No migration or financial state changed.


### 11.34 V2 vertical fulfillment evidence snapshot — implementation added, validation pending — 2026-11-18

Implemented a separate V2 evidence path without reusing the V3 enrollment or snapshot tables:

- Added migration `0248_referral_v2_vertical_fulfillment_evidence.sql` with a unique order/allocation snapshot table, exact V2 policy/tree-rule/principal binding, insert guards requiring the order to be fulfilled, and append-only update/delete guards.
- Added `src/lib/commerce/referral-v2-vertical-evidence.ts`. The insert-plan builder accepts only authoritative-complete merchant and customer role-bound preflights, binds both paths to the exact order/allocation/principals and policy/tree rule, and hashes canonical snapshot JSON. The loader verifies the row identity, bindings, canonical JSON and SHA-256 before returning the stored paths.
- Wired the standard V2 fulfillment path to capture both role paths and append the snapshot INSERT plus ancestry recheck guard to the same existing D1 batch that fulfills the order. The existing V3 opt-in path remains separate and unchanged.
- Changed V2 settlement preview to load the immutable fulfillment snapshot instead of reconstructing merchant/customer beneficiaries from current `referral_tree_edges`. Missing or invalid snapshots fail closed. V1 still uses its historical customer-only loader.
- Added unit coverage for both paths, authoritative absence, wrong principal, unverified evidence, digest mismatch and duplicate snapshot rows; added API source-contract checks and migration invariant checks.

Relevant commits: `b3e3e51` (snapshot plan/loader), `ef5d597` and `1a6d60d` (migration and strengthened guards), `511dc33` (atomic fulfillment capture), `3b93ea5` (settlement reads snapshot), `6163bff` and `4039958` (tests), `e32c1b0` (API contract tests).

Important compatibility boundary: pre-existing V2 fulfilled orders created before migration 0248 have no trustworthy fulfillment-time snapshot. They are intentionally not backfilled from today's referral graph and will fail closed for new V2 settlement preview until a separately approved historical-evidence resolution exists. No historical order, allocation, reward, settlement, reserve or balance was rewritten.

Status: CODED / NOT TESTED. No Bun execution, populated SQLite/D1 migration run, full authenticated API lifecycle test, or passing exact-HEAD CI is claimed. The held-at-fulfillment → verified-before-preview regression and post-materialization graph mutation cases remain to be exercised against a populated database. V3 remains unchanged and not activated.


#### 11.34 follow-up hardening

- Snapshot capture now applies to every standard V2 fulfillment, including orders whose referral pool rounds to zero, so a later preview does not encounter a missing snapshot solely because of a zero-valued allocation.
- Both path validators enforce unique identities and a continuous root-to-leaf chain. They preserve edge-provenance rule versions separately from the order-bound registration weighting rule: these are distinct version namespaces, so the captured ruleVersions list must match the edge facts, while the snapshot header binds the order's weighting rule.
- Migration 0248 additionally checks role-at-creation facts and non-empty edge-provenance rule versions inside each serialized edge object. The settlement loader validates the V2 snapshot without querying live `referral_tree_edges`.
- The separately enrolled V3 preview branch remains separate; no V3 feature flag or enrollment was enabled.
- Additional commits: `011cb90` (DB reader typing), `7d90b64` (path validation), `92135cc` (tree-rule binding), `282b091` (SQL edge guards), `590074d` (rule mismatch test), `ca457c1` (no-live-graph loader test), `f948d4f` (capture all standard V2 fulfillments), `53deb6d` (preserve separately enrolled V3 preview branch).
- A minimal SQLite/JSON1 fixture accepted the table/trigger shape, a valid absent-path insert, and the immutable/no-delete guards. This is not a full migration run against the project's populated schema.


#### 11.34 correction — distinguish two referral rule namespaces

A follow-up source review of migration 0066 and `registration-referral-weighting.ts` confirmed that `referral_tree_edges.rule_version` records edge-creation provenance (for example `referral-tree-v1-parent-half-child`), while `orders.referral_tree_rule_version` records the weighting algorithm (for example `registration-tree-v1-child-double-parent`). They are not interchangeable and must not be required to have equal values. The snapshot now preserves the edge provenance list and independently binds the order weighting rule. The application validator and migration guard were corrected accordingly.

Correction commits: `fcebb19` (application validation), `caeee43` (SQL guard), `cd9f40f` (regression tests). The earlier equality constraint was removed; no order policy or edge provenance was rewritten.


#### 11.34 migration-chain regression added

Added a Bun SQLite test that applies the complete ordered migration chain, verifies the V2 snapshot table and all three insert/immutability/delete guards are installed, and asserts the migration leaves the new table empty (no historical backfill). This test is authored but has not yet been executed. Commits: `5d248a0`, `902d3b7`, `02f203e`.


#### 11.34 ancestry cycle rejection and final typing/test cleanup

- The V2 snapshot validator now rejects a repeated user identity anywhere in a root-to-leaf path, including a cycle that otherwise has individually well-formed edges.
- Added a cycle regression test; corrected the migration test helper to use the numbered SQL filename pattern and reused the static file reader.
- Commits: `67aec92`, `8e7d4c6`, `33f0d22`, `74e0643`.
- All added Bun tests remain authored but unexecuted pending CI/local runtime.


#### 11.34 exact-HEAD CI status refresh

Reviewed HEAD `a264c875dd72d4cd27b2c073ab2b9e41a2039c44`: CircleCI `ci/circleci: verify` reports `failure` at its linked workflow/job; GitHub Actions has no run for this commit and GitHub check-runs returns zero entries. The connected GitHub status API exposes no failure summary or job log, so the failing step/root cause is unknown. This failure is not attributed to migration 0248 or the new tests without logs. No Bun runtime is installed in the current execution environment, so the suite could not be run locally. Implementation acceptance remains blocked pending CircleCI log access or a successful exact-HEAD run.

### 11.35 Migration 0248 edge-provenance guard correction — 2026-11-18

A targeted review found that the customer-edge trigger predicate still compared each captured `referral_tree_edges.rule_version` to the order's `tree_rule_version`. That contradicted the separately recorded version namespaces: edge `rule_version` is creation provenance, while the order field selects the registration weighting algorithm. The predicate now requires a non-empty text provenance value, matching the merchant-edge guard, without equating the two namespaces. A migration regression asserts the old equality predicate is absent and the non-empty provenance check is present.

Added a focused in-memory SQLite fixture that applies migration 0248 and inserts a customer path whose edge-provenance version differs from the order weighting version; the fixture is authored but not executed.

Commits: `25c2185` (migration guard), `5b34167` (static regression), `43d3238` (SQLite trigger fixture), `e5fa5f8` (binding typing).

Status: CODED / NOT TESTED. The full migration-chain test, Bun suite and exact-HEAD CI remain unexecuted or unaccepted; this correction is not a CI pass. No historical rows, order policy, edge provenance, commission allocation or financial balance changed.

### 11.36 V2 fulfillment behavior when a vertical edge is held — 2026-11-18

A follow-up control-flow review confirms that the role-bound ancestry loader treats any non-verified edge encountered on the subject-to-root chain (including `held`) as `unverified`. The V2 snapshot builder rejects unverified paths, and the fulfillment handler returns before creating financial statements when either path cannot produce a complete snapshot. Therefore a held edge cannot become a newly eligible recipient between fulfillment and first settlement preview: the order is not fulfilled through this V2 path while that ancestry is unresolved.

This is a fail-closed availability consequence, not a change to eligibility policy. The current code does not snapshot a held edge as an excluded boundary and continue fulfillment. Whether pending/held ancestry should block sale completion or be recorded as an immutable non-eligible boundary is a product/policy decision; no behavior was changed pending that decision. Existing verified-only eligibility and all financial rules remain untouched.

Evidence reviewed: `src/lib/commerce/referral-v3-role-ancestry-loader.ts` (held/non-verified edge returns unverified), `src/lib/commerce/referral-v2-vertical-evidence.ts` (rejects unverified path), and `src/lib/api/commerce.functions.ts` (aborts fulfillment if snapshot plan is null).

Status: VERIFIED BY SOURCE REVIEW / NOT RUNTIME TESTED. This note records a known operational trade-off and a decision gate; it is not a code change.

Follow-up test coverage now attempts actual UPDATE and DELETE operations after inserting a valid SQLite snapshot, asserting that both append-only triggers abort the mutation. Test authored; not executed. Commit: `824d864`.

### 11.37 Fulfilled V2 retry replay now consumes the fulfillment-time vertical snapshot — 2026-11-18

A control-flow audit found that the fulfilled-order retry branch still called `loadOrderReferralChannelAvailability` without an evidence override. For standard V2 allocations this rebuilt merchant/customer vertical ancestry from live `referral_tree_edges`, even though first settlement preview already used migration-0248's immutable snapshot. A changed or newly verified edge could therefore make the retry path disagree with the original fulfillment evidence.

Correction: `loadOrderReferralChannelAvailability` now accepts an optional, already-verified vertical snapshot. The fulfilled-order retry branch first resolves whether the allocation belongs to the separately gated V3 enrollment path; standard V2 retries load and validate the V2 snapshot bound to the exact order/allocation/principals/policy/tree rule and pass it into the channel-availability calculation. Missing/invalid V2 snapshot fails closed. V3 retains its distinct evidence path; V1 is unchanged. Horizontal route and eligibility validation remain independently evaluated.

Added a source-contract regression proving the standard V2 retry path loads the immutable snapshot and passes it to channel availability. Commits: `c63aa08` (source), `51dd72f` (test).

Status: CODED / SOURCE-CONTRACT ADDED / NOT TESTED. No Bun execution or passing CI is claimed. No policy, historical row, ledger, reserve, payout or balance changed.

### 11.38 V3 replay enrollment read-back is fail-closed — 2026-11-18

A second replay audit found a narrow race/integrity gap: the retry branch first counted the V3 enrollment row, then loaded its full policy fields in a separate query. If the second read returned no row after the first read found exactly one, the code could fall through to the standard allocation branch instead of rejecting the inconsistent evidence state. The V2 snapshot override was intentionally absent for V3, so this fallback could also allow the V2-aware channel helper to consult its live role-ancestry loader.

Correction: when the identity query finds exactly one V3 enrollment but the full policy-row read cannot retrieve it, replay now stops fail-closed before selecting expected shares or accepting channel evidence. Added a source-contract regression for that missing-read condition. V1/V2/V3 policy semantics and financial records are unchanged.

Commits: `a7a7097` (source), `7c545ea` (test). Status: CODED / SOURCE-CONTRACT ADDED / NOT TESTED.

### 11.39 Settlement read-back now binds destination rows to the exact settlement, reserve and order — 2026-11-18

The owner audit already rebuilt the expected materialization from validated evidence and compared destination contents, but the read-back projection omitted linkage columns on reclassification rows (`settlement_id`, `allocation_id`, `reserve_id`) and order identity on reward rows. That meant a row with matching amounts/beneficiary/snapshot fields but altered linkage could evade the exact JSON read-back comparison, even though aggregate conservation still passed.

Correction: `verifyReferralSettlementMaterialization` now reads and compares those linkage columns against the expected settlement ID, allocation ID, reserve ID and order ID for every reclassification and both reward types. This applies to owner materialization replay and owner audit because both use the same verifier. Added a source-contract regression. No schema, policy, eligibility, ledger amount, reserve state or payout behavior changed.

Commits: `7cd9027` (source), `d7878cf` (test). Status: CODED / SOURCE-CONTRACT ADDED / NOT TESTED.

### 11.40 Exact allocation identity is now part of every settlement destination read-back — 2026-11-18

A follow-up integrity pass found that the verifier filtered reward and referral-surplus rows by allocation ID but did not include the allocation ID in the selected/expected row shape. Filtering already detects a moved expected row as missing, but explicitly comparing the identity closes the projection gap and makes the persisted relationship auditable for all destination types rather than relying on the WHERE clause alone.

Correction: tree rewards, horizontal rewards and referral budget-surplus rows now include `allocation_id` in both the database projection and exact expected materialization comparison. Reclassification rows already compare settlement/allocation/reserve identities. Added source-contract assertions for all three destination families. Status: CODED / SOURCE-CONTRACT ADDED / NOT TESTED. No policy, schema, historical or financial state changed.

Commits: `e47f97e` (source), `01ae3cb` (test).

### 11.41 V2 settlement attribution is regression-tested against post-fulfillment graph mutation — 2026-11-18

The V2 settlement loader was already source-bound to the immutable migration-0248 snapshot and did not query live `referral_tree_edges`. A database-backed regression now exercises the important timing boundary: create a fulfilled V2 order/allocation, persist the fulfillment-time snapshot, reverse the live merchant referral edge before the first settlement read, and load the settlement evidence through the real SQLite-backed loader adapter. The test applies the existing reversed-edge terminal-status migration and asserts that the original fulfillment-time beneficiary remains the loaded beneficiary even though the live edge is no longer verified. It also asserts that the customer path's authoritative absence remains unchanged.

This closes the specific post-fulfillment graph-mutation regression at the snapshot-loader/database boundary. It does not yet constitute an end-to-end materialization/replay/owner-audit test, and the new test has been authored but not executed. Status: CODED / DB-LEVEL REGRESSION ADDED / NOT TESTED. No production schema, policy, historical record, ledger, reserve, payout or balance changed. Commits: `f7915f7` (initial DB regression), `4dac532` (reversal-state refinement).

### 11.42 V3 fulfilled replay no longer performs an unrelated live V2 ancestry read — 2026-11-18

A deeper replay-path audit found that a V3-enrolled allocation could still pass through the shared V2 channel-availability helper. The V3 enrollment and immutable V3 evidence were correctly selected for financial share reconstruction, and the live V2 ancestry result did not determine V3 payout recipients; however, the helper still read current role-bound ancestry unnecessarily while validating the route. This introduced a misleading live-graph dependency into the V3 replay path and could affect ancillary evidence flags.

Correction: the shared helper now supports an explicit vertical-evidence skip for this narrow V3 replay case. The V3 enrollment identity determines that skip; the V2 snapshot remains mandatory for standard V2 replay; initial pre-fulfillment evaluation continues to use the current accepted ancestry evidence. Horizontal route/eligibility validation remains active. Added source-contract assertions for the V3 skip and standard V2 snapshot handoff.

Commits: `c10cd8a` (source), `e488df5` (test). Status: CODED / SOURCE-CONTRACT ADDED / NOT TESTED. No allocation, policy, schema, financial or historical state changed.

### 11.43 Owner audit regression enforces exact destination read-back before conservation reconciliation — 2026-11-18

Extended the owner-audit source-contract test to assert execution ordering: the audit must rebuild the expected materialization, complete the shared exact read-back verifier, and only then call the aggregate held-reserve conservation reconciler. This prevents a future refactor from treating aggregate conservation as a substitute for destination identity and linkage verification.

Commit: `e5734eb` (test). Status: TEST AUTHORED / NOT EXECUTED. No runtime, schema or financial-state change.
### 11.44 Current consolidated referral lifecycle — source-state correction (2026-11-18)

Current source review supersedes earlier inventory statements that the active order writer selects geometric V2 or that the standard legacy settlement path contains only customer ancestry.

- `placeOrder` writes `REGISTRATION_TREE_RULE_V1` and `REFERRAL_DISTRIBUTION_POLICY_V2`. The former is the geometric weighting algorithm (1:2:4:8:...); the latter selects independent vertical/horizontal pools. They are different namespaces. Edge provenance `referral_tree_edges.rule_version` is a third namespace.
- Standard V2 fulfillment loads merchant-role and customer-role ancestry, creates one immutable V2 vertical evidence snapshot bound to the order/allocation/principals/tree rule/distribution policy, and adds the in-batch ancestry guard. An incomplete/unverified path prevents the standard V2 fulfillment batch from committing.
- Standard V2 settlement preview and fulfilled-order replay read the immutable two-path snapshot. The current legacy versioned attribution planner consumes both paths, passes both order principals as excluded identities, and uses the shared geometric BigInt weighting primitive for each path.
- Destination construction preserves the role path in ancestry and attribution evidence. The materializer writes both role-path tree rewards and horizontal merchant-route rewards; the latter remain equal-share and separate. Exact materialization read-back checks the settlement/allocation/reserve/order linkage.
- Commission components remain 50% project / 20% vertical / 20% horizontal / 10% Association. The vertical pool is split 10%/10% between role paths, with sole-present-role fallback only inside the vertical pool; both absent goes to Budget Surplus; any unverified role path holds the vertical pool. Horizontal and vertical pools never transfer value between each other.
- The 1024-edge ancestry budget is operational, not policy. Loaders require a terminal query and fail closed beyond the budget; they do not truncate a chain. Geometric V2 reverse weights remain historical-only. V3 enrollment/replay remains a separate gated compatibility path, not the consolidated live writer.

Regression coverage added in this work: four-ancestor 1:2:4:8 parity across both vertical role paths in the legacy and V3 planners; V3 minor-unit and TAHAWY conservation; source-contract assertion that new orders snapshot geometric V1; and clearer explicit V2 migration compatibility fixture. Tests are authored, not executed. CircleCI statuses for code commits are pending; GitHub Actions has no run.

Remaining assurance gates: (1) a populated D1 end-to-end test spanning fulfillment snapshot, post-capture graph mutation, preview, materialization, retry replay and owner audit; (2) owner decision on whether held ancestry blocks sale completion or is captured as an immutable non-eligible boundary; (3) owner confirmation of horizontal indivisible residual handling; (4) complete cross-version/worker writer inventory before considering a V1-only database insert guard; (5) successful exact-head CI. Migration 0161 accepts both V1 and V2 on insert and has no V1-only insert trigger; current visible `placeOrder` is source-tested for V1. No financial writer, schema, migration, historical row, reserve, reward, settlement, balance or payout changed in this audit slice.
### 11.45 Local D1 smoke coverage now asserts the standard V2 two-role snapshot contract — 2026-11-19

The existing local-only D1 migration harness now inspects migration 0248's `commission_referral_v2_vertical_evidence_snapshots` table and its effective insert/update/delete trigger bodies. It checks the order/allocation/principal/policy snapshot columns, uniqueness and JSON validity, fulfilled-order linkage, both role-path payloads and authoritative-completeness fields, and append-only guards. The script continues to enforce the test-only placeholder database ID and `--local` on every Wrangler D1 command.

This closes a schema-level visibility gap in the D1 smoke harness; it does **not** prove that the API fulfillment batch creates the snapshot, nor does it exercise preview, materialization, retry replay or owner audit end-to-end. Those remain a separate populated lifecycle-test gate. The script was edited but not executed; Bun/Wrangler availability and local D1 execution remain unverified. No hosted D1, production data, financial record, reserve, reward, settlement or payout was changed.

Commits: `938477f` (D1 schema/guard assertions), `bfa7ea5` (output formatting correction), `7f167ac` (scope comment correction).

Status: CODED / LOCAL-D1-SMOKE-ASSERTIONS-AUTHORED / NOT EXECUTED.
### 11.46 Branch-scoped registration-tree snapshot writer inventory — 2026-11-19

Read-only cross-file inspection of the current branch's API entrypoints and referral persistence helpers found one tracked order-row writer: `src/lib/api/commerce.functions.ts` (`placeOrder`). It binds `REGISTRATION_TREE_RULE_V1` and `REFERRAL_DISTRIBUTION_POLICY_V2` on the new order INSERT. The same module's fulfillment allocation INSERT copies `order.referral_tree_rule_version`; the V3 enrollment writer reads the allocation's stored tree version and persists it into the separately gated enrollment; settlement writers persist the planner's supplied snapshot version. The tracked agent-control-plane and example API modules contain no order INSERT.

Migration 0161 permits both geometric V1 and historical V2 on insert, and makes each persisted version immutable with exact order→allocation→reward and order+allocation→settlement equality guards. It does not impose a V1-only insert guard. The local D1 harness now checks the standard V2 evidence snapshot contract (Section 11.45), but remains a schema smoke test, not a worker-version parity proof.

**Decision:** do not add a database V1-only insert trigger in this slice. The audit is limited to the current GitHub branch's tracked source; it does not prove that an older deployed Worker, the Trade primary source, or another branch cannot still create V2 orders. A database guard before those writers are identified and reconciled could break valid historical/compatibility traffic. Keep V1 selection enforced by the current `placeOrder` source-contract regression and preserve V2 replay support. Revisit a DB guard only after Trade↔GitHub parity and deployed-worker inventory are evidenced.

Status: SOURCE REVIEW COMPLETE FOR TRACKED GITHUB API ENTRYPOINTS / EXTERNAL-WORKER AND TRADE PARITY NOT VERIFIED / NO DATABASE GUARD ADDED.
### 11.47 V2 fulfillment snapshot now feeds the consolidated settlement planner in the DB regression — 2026-11-19

Extended the existing SQLite regression that reverses a live merchant referral edge after fulfillment. After loading the original immutable V2 snapshot, the test now passes its merchant/customer role paths into `buildVersionedVerifiedReferralAttributionPlan` and asserts that the original merchant ancestor remains the sole merchant-path beneficiary, receives the full verified merchant vertical pool, the customer path remains authoritatively absent, and the planner conserves the referral amount.

This advances the regression beyond snapshot-loader verification into the actual shared settlement planner, without rebuilding ancestry from the reversed live edge. It remains a component-level SQLite integration test: it does not invoke the private API preview loader, D1 atomic materialization writer, retry endpoint or owner audit as one end-to-end transaction. Test authored, not executed.

Commit: `a8435f1`. No production code, schema, migration, historical financial state, reserve, reward, settlement or payout changed.

Status: SQLITE SNAPSHOT→PLANNER REGRESSION CODED / NOT EXECUTED.
### 11.48 V2 snapshot regression now verifies immutable reward destination mapping — 2026-11-19

Extended Section 11.47's post-fulfillment live-edge reversal test one layer further. The same snapshot-derived dual-role attribution plan is now passed to `buildReferralSettlementDestinations`; the test checks the exact beneficiary, child principal, depth, persisted tree-rule version, amount, merchant path, root-to-leaf identities and edge IDs. It also checks that destination construction conserves the complete referral pool.

This exercises the actual destination mapper used by owner materialization, but still does not call the private API materialization builder or execute the D1 atomic write/readback/replay/audit cycle. Test authored, not executed.

Commit: `f05ae2d`. No production code, schema, migration or financial state changed.

Status: SQLITE SNAPSHOT→PLANNER→DESTINATION MAPPING REGRESSION CODED / NOT EXECUTED.
### 11.49 V2 snapshot-to-held-writer SQLite contract regression — 2026-11-19

Extended the same post-fulfillment edge-reversal regression through the production `writeReferralSettlementMaterialization` function using an in-memory SQLite database with the actual ledger/evidence migrations `0087`, `0122`, `0123`, `0155`, `0161`, `0246`, `0247` and `0248`. It persists a committed settlement header, exact reserve reclassification and held tree reward derived from the snapshot-backed destination; reads the persisted identities and confirms the reserve remains reserved; runs `reconcileHeldReferralSettlement` against persisted reclassification/reward rows; then uses a second valid order/allocation/reserve to inject a failure at the reward INSERT after the header and reclassification have executed and asserts both earlier writes roll back; it also submits a duplicate batch and asserts the committed header/reward counts and reserve remain unchanged.

**Scope limitation:** the test applies the relevant real migration subset, not the entire migration chain, and invokes the production writer directly rather than the private API preview/materialization/readback/replay/owner-audit handlers. It is not proof of the full deployed D1 lifecycle. Test authored, not executed.

Commits: `7f266fa` (writer path), `f44c488` (mid-batch failure injection), `716fe40` (actual migration subset), `4865fb1` (independent valid rollback fixture), `833a8ff` (rollback reserve unchanged assertion). No production code, schema, migration or financial state changed.

Status: SQLITE SNAPSHOT→PLANNER→DESTINATIONS→ATOMIC WRITER→HELD-RESERVE RECONCILIATION REGRESSION CODED / NOT EXECUTED.
### 11.50 V2 reward beneficiary and evidence facts are now immutable — 2026-11-19

An audit of migrations 0130–0132 and the later referral-ledger migrations found that existing guards protected reward allocation/order/currency identity, tree-weighting version and controlled amount changes, but did not freeze the beneficiary IDs, parent/executor linkage, depth, commission rule label or the ancestry/eligibility evidence payloads. A direct row update could therefore rewrite who a held V2 reward appeared to belong to without changing the reserve reclassification ledger.

Added migration `0249_referral_reward_attribution_facts_immutable.sql` with separate V2-scoped guards:
- Vertical tree rewards: immutable row ID, beneficiary, child principal, depth, commission rule label, ancestry snapshot and attribution evidence.
- Horizontal transaction rewards: immutable row ID, beneficiary merchant, referred-to/executing merchant, commission rule label and eligibility snapshot.
- Existing amount/reclassification controls and reward status lifecycle remain outside these identity guards; no payout/status transition is blocked.

Added SQLite regression coverage for each vertical and horizontal identity/evidence field, plus an explicit assertion that a horizontal reward can still transition from `held` to `paid`. Added both trigger names to the local D1 smoke harness. No existing reward row was updated; no reserve, settlement, balance or payout was changed.

Commits: `9aa2f90` (migration), `bc725bc` (SQLite tests), `1e0b9a9` (D1 smoke guard checks).

Status: MIGRATION AND REGRESSION AUTHORED / NOT EXECUTED / DEPLOYMENT NOT APPLIED.