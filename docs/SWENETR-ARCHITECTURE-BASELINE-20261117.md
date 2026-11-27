# SWENETR — Architecture Baseline and Source-to-Domain Map

> **DATED SOURCE SNAPSHOT — POLICY CONFLICTS RESOLVED BY CURRENT BASELINE (2026-11-27).** This file records the 2026-11-17 architecture/source inspection and its then-open policy conflicts. Those conflicts are no longer current decision gates where they concern referral independence, destination allocation or tree weighting. New architecture and writes must follow [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). Retain this document as source-history evidence, not as a current policy authority.

**Snapshot date:** 2026-11-17  
**Inspected branch:** `fix/commission-reserve-terminal-states`  
**Snapshot commit:** `cf084ef6756d04b61a5241a9d024a35edee173fe`  
**Purpose:** Establish a dated, evidence-based A0 baseline for architecture planning. This is a source inventory and dependency map, not a deployment, security, legal, or end-to-end acceptance sign-off.

## 1. Executive architecture finding

The working branch is **not an empty scaffold**. It contains a substantial SWENETR commerce implementation, a large D1 migration history, regression tests, a dedicated agent-control-plane runtime, and owner/reviewer UI routes. However, the repository is **not proven production-ready**, and the current implementation is not yet one fully mapped, end-to-end product architecture.

The core architectural shape observed is:

- TanStack Start + React + TypeScript application.
- Cloudflare Worker server runtime and D1 database integration.
- Commerce server functions in `src/lib/api/commerce.functions.ts`, backed by domain helpers in `src/lib/commerce/`.
- A separate SWENETR agent-control-plane API/runtime in `src/lib/api/agent-control-plane.functions.ts` and `src/lib/agents/`.
- Route/UI surfaces in `src/routes/`.
- Numbered SQL migrations and SQLite/Worker-oriented regression tests.

**Main architectural risk:** business domains are implemented across a large commerce server-function module and a growing collection of migrations/helpers, while the agent control plane is structurally separate and its domain-command integration is not complete. The next architectural step is to define bounded-context ownership and explicit server-only command/query contracts—not to add more isolated agents or duplicate commerce rules.

## 2. Repository and branch evidence

### 2.1 Exact tree snapshot

GitHub recursive tree inspection at the snapshot commit returned a complete, non-truncated tree:

| Measure | Working branch | `main` |
|---|---:|---:|
| Total tree entries | 1,407 | 777 |
| `src/` files | 310 | 166 |
| `tests/*.test.ts` | 155 | 8 |
| Numbered SQL migrations | 234 | 4 |
| `docs/` files | 95 | 9 |
| Route files under `src/routes/` | 16 | 12 |
| Commerce helper files under `src/lib/commerce/` | 80 | — |
| Agent runtime files under `src/lib/agents/` | 61 | — |
| Agent-named test files | 27 | — |

The working branch migration directory reaches prefix `0246`; the count is 234 migration files, not 246. Prefix gaps and historical ordering must be inspected from the actual filenames and dependency graph; do not infer a missing migration merely from a numeric gap.

The current `main` tree is materially smaller than the working branch. GitHub's compare endpoint reports the refs as **diverged**. These counts are structural evidence only. They do not mean the working branch is ready to merge, and they do not authorize cherry-picking, rebasing, merging, mirroring, or deleting any branch.

**Branch rule:** continue architecture work on `fix/commission-reserve-terminal-states`. Keep `main` and all feature/backup branches intact until a separate branch-provenance and merge-base review is approved.

### 2.2 Repository instruction and readiness reconciliation

- Root `AGENTS.md` contains inherited Higgsfield scroll-scrub website-template instructions. Its opening scope notice correctly marks those instructions as legacy scaffold material, not SWENETR product, financial, security, or architecture authority. Do not apply the inherited website-only rules to SWENETR commerce.
- Root `README.md` still says the full application source migration from the current Higgsfield project is incomplete and the repository is not deployable. The working branch nevertheless contains extensive commerce source, 234 migrations and 155 tests. These statements are not necessarily mutually exclusive: source files have been imported, while completeness of the full product/source/configuration/platform migration remains unverified.
- `docs/AI-AGENT-SOURCE-INVENTORY-20261115.md` contains an initial no-agent-runtime finding. Its own post-audit delta documents later agent-runtime additions. The initial finding is historical, not the current state.
- `docs/REPOSITORY-STATUS.md`, `docs/P0-SCHEMA-TO-UI-INVENTORY.md` and other dated audits are snapshots, not current live status. Preserve them as evidence; update through dated addenda rather than silently rewriting history.

**Current release classification:** BLOCKED / NOT ACCEPTED. Repository source presence, a passing historical CI run, or local SQLite coverage does not establish production readiness.

## 3. Runtime and deployment topology

| Layer | Observed source/configuration | Current interpretation |
|---|---|---|
| Web application | `package.json`, TanStack Start, React 19, TypeScript | Application source exists; exact full-source parity with the external builder project remains unverified. |
| Server runtime | Cloudflare Vite/Workers toolchain; Worker SSR entry generated by build | Cloudflare Worker is the intended server/runtime adapter. Production binding/configuration is not proven. |
| Database | `app.manifest.json`: `db: true`; D1 migration scripts and local test harness | D1 is the declared database capability. Hosted/production D1 schema and runtime behavior are not verified by this inventory. |
| Optional storage/compute | `app.manifest.json`: `r2: false`, `kv: false`, `durableObject: null` | No R2, KV or Durable Object is currently declared. Do not design around them as provisioned infrastructure. |
| Wrangler config | `wrangler.jsonc` labels itself build/dev-only and contains placeholder app/resource identity | Not an authoritative production deployment configuration. Deploy pipeline must supply trusted metadata/bindings. |
| Secrets | Configuration comments prohibit storing secrets in repository config; agent envelope/key custody docs exist | Secret-value presence, provider bindings, production custody and recovery drills remain separate gates. |
| Tests/CI | Bun test scripts, local D1 smoke, Worker/RPC security harness, CircleCI and GitHub Actions | Multiple evidence layers exist. Each result is scoped to its exact commit and environment; no local Bun run or hosted D1 test is implied by this document. |

## 4. Bounded-context source map

This table maps observed code ownership, not a claim that every workflow is complete or exposed to users.

| Bounded context | Current source anchors | Persisted/contract anchors | Architectural status and boundary |
|---|---|---|---|
| Identity, accounts and sessions | `src/lib/api/commerce.functions.ts` account/session functions | Early commerce migrations; account/session/security tests | Existing server-side authentication and role checks. Need one canonical identity/role/tenant model and an explicit owner/delegation boundary across commerce and agents. |
| Merchant, store and product | `commerce.functions.ts`; `canonical-product-identity.ts`; `merchant-listed-price.ts`; product helpers in `src/lib/commerce/` | Commerce/product/ownership migrations; product and merchant tests | Core product/store logic exists. Canonical product identity must remain separate from merchant listing identity and stock ownership. |
| Inventory and stockout | `commerce.functions.ts`; `stockout-referral-eligibility.ts`; `horizontal-referral-eligibility.ts`; route-journey helpers | Stockout/referral route and notification migrations; eligibility/route tests | Eligibility and route evidence exist. Inventory authority stays with commerce; an agent may recommend/prepare but cannot bypass merchant stock or route guards. |
| Orders and fulfillment | `commerce.functions.ts`; order idempotency and stock/fulfillment helpers | Order snapshot/state/idempotency/fulfillment migrations and Worker/RPC tests | Important local Worker/D1 evidence exists for selected order, replay, rollback and fulfillment cases. Full hosted concurrency and production acceptance remain separate. |
| Commission policy and allocation | `commission-allocation.ts`; `commission-tahawy.ts`; buyer-paid and merchant-listed price helpers | Commission policy/snapshot/reserve/component migrations; policy documents and tests | Current documented policy is 2.5% of eligible gross sale value, buyer-borne separately from merchant-listed price, allocated 50/20/20/10. Historical 1% and 50/40/10 references are superseded. Verify all active writers and component-specific conservation before declaring the finance domain closed. |
| Referral attribution and settlement | Referral ancestry, weighting, distribution, stockout attribution, V3 settlement and source-attribution modules | Referral, route journey, reward, reserve and V3 settlement migrations | Registration-tree and transaction/merchant-route referral are distinct mechanisms. The API/runtime must preserve exact attribution snapshots and distinct ledgers; do not collapse both referral paths into a discretionary pool. |
| Merchant Association | Canonical product identity and Association eligibility/reward helpers | Association eligibility, reward and TAHAWY ledger migrations | Exact product identity and eligibility rules have schema/helper/test evidence. Full user-facing visibility and all end-to-end entitlement states still require traceability. |
| TAHAWY aggregation and compensation | `tahawy-aggregation.ts`, `tahawy-units.ts`, V3 hold/settlement/compensation modules | Aggregation book, source reservation, V3 hold, compensation and immutable-source migrations | TAHAWY accrual/claim/compensation is not a live-currency wallet or SWENETR issuance system. The wallet/denomination documents contain superseded historical proposals; use the latest controlling policy sections and keep issuance, redemption and live-currency settlement disabled. |
| Budget Surplus and owner finance | `budget-surplus-access.ts`; owner functions in `commerce.functions.ts`; `developer.tsx` | Separate Budget Surplus ledgers and owner-access guards | Owner-only read/policy controls exist in source. Budget Surplus is not a user wallet, agent float, or general fallback account. Any posting remains constrained by the exact approved reason and ledger invariants. |
| Agent identity and control plane | `src/lib/api/agent-control-plane.functions.ts`; `src/lib/agents/`; `agents.tsx`; `agent-approvals.tsx` | Agent identity/capability/mission/task/dispatch/lease/approval/effect/evidence/reconciliation and secret-quarantine migrations | A substantial platform foundation exists: workload/verifier identities, capabilities, missions/tasks, leases, approvals, effect intents, verification/reconciliation and credential quarantine. This is not proof that all specialist agents, domain adapters, external provider effects, schedules or production routes are active. |
| Audit, review and reconciliation | Agent audit/evidence/reconciliation modules plus commerce financial audit writers | Append-only audit, immutable snapshots, review and reconciliation migrations | Strong fail-closed evidence patterns exist. A common cross-domain audit vocabulary, retention policy and owner-facing evidence model still need consolidation. |
| Notifications | General notification and stockout-scoped audit paths | Migration 0245 and earlier reviewer/stockout notification migrations | Notification records and some scoped writers exist; do not assume all channels (email, push, SMS) or delivery workers are connected. |

## 5. Application surface and user-journey map

Current route files observed:

- Public/product: `/`, `/about`, `/contact`, `/policies`, `/suggestions`.
- Account: `/account`, `/login`.
- Merchant/general operations: `/dashboard`; `/app` is a template route that redirects rather than representing the finished Store OS.
- Owner/developer: `/developer`, `/agents`.
- Human review: `/agent-approvals`.
- Utility/SEO: root layout, sitemap and robots routes.

The existence of a route does not prove a complete user journey. In particular, the dated TAHAWY source-to-UI inventory reports no user-facing consumer for the aggregation status/choice API in the inspected routes; the owner Budget Surplus display is not an account wallet.

**Required journey traceability:** every visible action must map to (1) authenticated principal and tenant scope, (2) query or domain command, (3) owning bounded context, (4) schema and immutable snapshot, (5) audit/evidence, and (6) success/failure/rollback UX. No screen may imply that a planned or disabled capability is live.

## 6. Cross-context dependency graph

```text
Identity / Session / Tenant
          |
          v
Merchant + Canonical Product + Store + Inventory
          |
          v
Customer Intent -> Order + Immutable Price/Commission Snapshot
          |
          v
Fulfillment + Transaction Route / Stockout Journey
          |
          +------------------------------+
          |                              |
          v                              v
Commission Allocation             Referral Attribution
          |                              |
          +---------------+--------------+
                          |
                          v
                Isolated Entitlement Ledgers
          /          |          |          \
     Project       Tree      Transaction  Association
          \          |          |          /
                          v
               Reserve / Hold / Audit
                          |
              +-----------+-----------+
              |                       |
              v                       v
       TAHAWY Claim/Return       Budget Surplus
              |
              v
     Future wallet/settlement boundary
       (not active; separate approval)

Agent Control Plane
  -> authenticated identity/capability
  -> mission/task/dispatch/lease
  -> approved domain command adapter
  -> effect intent / approval / execution
  -> independent verification / reconciliation
  -> domain-owned audit and human escalation

Agent control plane must orchestrate domain commands; it must not become a second commerce or financial source of truth.
```

## 7. Priority gaps revealed by the source map

### P0 — Resolve before additional feature expansion

1. **Authoritative source and branch provenance:** reconcile README, Master Plan, current working branch, default branch and any external builder/source version. Keep all branches intact while provenance and merge-base evidence is assembled.
2. **Bounded-context ownership:** define canonical writers, entities, commands, read models, state machines and forbidden direct writes for each context in Section 4.
3. **Commerce command boundary:** `commerce.functions.ts` is 4,545 lines at this snapshot. Define server-only domain commands/queries and gradually route server functions through them. Do not perform a risky wholesale rewrite or duplicate business rules in the agent runtime.
4. **Financial invariant catalogue:** reconcile the current 2.5% / 50-20-20-10 policy with every active writer, reserve, V3 settlement, Association and TAHAWY compensation path. Record unresolved component conservation and reversal gates explicitly.
5. **Migration provenance:** map all 234 migration files to bounded contexts, dependency order, duplicate prefixes/gaps, local test fixtures and hosted D1 requirements. Never renumber or mutate historical migrations merely to make numbering appear contiguous.
6. **Schema-to-UI traceability:** update the existing P0 schema-to-UI inventory for the current branch; mark missing user journeys and API consumers rather than treating route presence as completion.

### P1 — After A0/P0 contracts

7. **Agent-to-domain adapter contract:** map every agent capability to an authenticated server-only command/query in its owning domain. No agent may call commerce through fabricated client sessions or direct SQL.
8. **Role-based journeys:** map customer, merchant, supplier/business, owner/admin and authorized reviewer flows end-to-end, including failure, cancellation, return and dispute paths.
9. **Integration and deployment:** establish trusted staging resources, backup/restore, secrets custody, observability, cost ceilings and provider capability/permission matrix.
10. **Knowledge/IP/brand governance:** create or reconcile one Knowledge Base index, IP registry and brand timeline. The inspected tree contains no path named `BRAND_TIMELINE`, `IP_REGISTRY`, `KNOWLEDGE_BASE` or `ROADMAP`; their authoritative contents may be elsewhere, so absence from this repository tree is not evidence that the records do not exist. Preserve the official first milestone: 2026-10-01 — «ولادة الفكرة واختيار الاسم».

## 8. Current status and evidence boundaries

| Workstream | Snapshot status |
|---|---|
| Source/tree inventory | **OBSERVED** at exact branch commit above |
| Commerce domain source | **PRESENT; integration/acceptance partial** |
| Agent control-plane foundation | **PRESENT; domain-adapter and production activation incomplete** |
| Route/UI source | **PRESENT; complete journey traceability incomplete** |
| Migration files | **PRESENT (234); hosted D1 state unverified** |
| Automated tests | **PRESENT (155 test files); per-commit CI evidence required** |
| External provider integrations | **NOT ESTABLISHED by this inventory** |
| Production deploy/configuration | **NOT VERIFIED / NOT AUTHORIZED** |
| Public release | **BLOCKED / NOT ACCEPTED** |
| Financial settlement/payout/live-currency movement | **NOT AUTHORIZED by this document** |

## 9. Immediate next sequence

1. Build the bounded-context ownership matrix from the source anchors in Section 4.
2. Inventory every migration and assign exactly one primary owning context plus cross-context dependencies.
3. Inventory commerce and agent API exports; classify each as public query, authenticated command, owner-only command, agent-internal command or legacy compatibility.
4. Reconcile the 2.5% financial policy, referral path contracts, Association, TAHAWY and Budget Surplus into one invariant/state-machine catalogue.
5. Trace each current route to its data contract and role journey.
6. Produce the agent capability-to-domain command map.
7. Consolidate knowledge, IP, brand timeline and roadmap references without inventing missing history.

**No production migration, deployment, public exposure, scheduled activation, external side effect, payout or financial movement was performed or authorized by this baseline.**


## 10. Critical policy conflicts discovered during A1 review

These conflicts are deliberately recorded as **OPEN OWNER DECISION GATES**. No code or financial data has been changed to resolve them.

### 10.1 Registration-tree weighting

- `COMMISSION-ENTITLEMENT-CORE.md` retains root-to-leaf 1:2:4, with each lower level receiving twice its parent.
- `REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md` records a later owner-approved v2 root-to-leaf 2:1 / 4:2:1 rule and documents versioned v1/v2 implementation.
- The latest prior owner direction available in this work context says root-to-leaf 1:2:4 and rejects the inverse rule.

The persisted versioning is the correct historical-compatibility mechanism, but the controlling rule for **new orders** is unresolved across the current evidence. Do not change the v2 default or reinterpret any historical order until the owner confirms the active new-order rule and the policy documents are reconciled.

### 10.2 Referral pool/subpath model

- The fixed split documents 20% vertical registration referral plus 20% horizontal transaction referral (40% total referral component), alongside 50% project and 10% Association.
- The 2026-11-05 clarification defines merchant/customer 10% subpaths inside each mechanism.
- The 2026-11-06 clarification removes the horizontal customer subpath, leaving horizontal merchant-only.
- The latest prior owner shorthand available to this work context describes a 20% referral pool split 10% merchant / 10% customer.

The policy vocabulary does not currently provide one reconciled statement of the total referral pool and its independent paths. Preserve existing immutable 50/20/20/10 order snapshots and ledger identities. Do not move value between vertical and horizontal mechanisms or create a new referral writer until the owner confirms the controlling pool/subpath model.

**These two conflicts block new referral-policy implementation and settlement changes, but do not block non-financial architecture inventory, domain ownership mapping, user-journey mapping or documentation reconciliation.**


### 10.3 Broad vertical/horizontal referral-pool transfer

The current V2 channel helper can move the full referral source pool to the only available broad mechanism. The V3 design records an explicit source-attributed transfer while preserving original source pools. The 2026-11-05 owner clarification says vertical and horizontal mechanisms never transfer value to one another; reallocation is confined to subpaths within one mechanism.

This is a third material conflict between policy text and implementation/design. It blocks changes to the V2/V3 channel allocator and V3 activation until the owner confirms whether broad-mechanism transfer is permitted.



### A0 source parity result — 2026-11-17

**Expanded comparison:**

Scoped blob parity is now complete

Semantic spot review confirmed that Trade/GitHub `0002` differs only in three demo-product seed inserts, while GitHub's `0005_merchant_association_pool.sql` is a distinct bootstrap migration with historical 1% / 50-40-10 allocation semantics. The GitHub Worker also adds separately gated scheduled agent recovery/secret cleanup and protected owner/admin/root-key bindings not evidenced in Trade. These are not safe-to-copy deltas; full semantic review remains open.
 for Trade `app/src`, `app/tests`, `app/migrations`, `app/docs` against GitHub `src`, `tests`, `migrations`, `docs`: 182 Trade paths vs 809 GitHub paths; 173 shared, 158 identical blobs, 15 changed shared files, 9 Trade-only and 636 GitHub-only. The 15 changed paths and all one-sided paths are enumerated in the authoritative parity register. This closes the file-name/blob inventory portion of A0, not semantic equivalence or schema compatibility.
 Trade has 165 source files, 5 tests, 5 migrations, 7 docs and 11 route files; GitHub has 310 source files, 157 tests, 234 migrations, 108 docs and 15 route files. GitHub adds account, agent approvals, agents and developer route files. Migration hashes confirm `0001`, `0003`, `0004` match, `0002_commerce_core.sql` differs, and Trade's `0005_integrity_guards.sql` has no same-name GitHub file (GitHub `0005` is `0005_merchant_association_pool.sql`). This is a P0 migration-lineage incompatibility; see the parity register for hashes and caveats.


The exact source-to-target comparison is now recorded in [SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md](./SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md).

Trade checkout inspected: commit `7ae6d363287fcc5c0c81b4484eb39532dc918ba7`, clean `main`, 654 tracked files. Its commerce API module is 187 lines / 18,371 bytes with 13 exports; it has five migrations. GitHub working branch HEAD at the same inspection: `18d4b8fecae0fe5c7c4685ee7f3e4f4a93b113b9`; its API module is 4,545 lines with 40 exports and the earlier source inventory recorded 234 migrations.

One file (`app.manifest.json`) has an identical Git blob in both sources. The API module, dashboard route and master plan differ. Therefore **the two sources are materially divergent, not a mirror**. The complete file/route/schema map remains open. Do not sync, merge, replay migrations or redeploy Trade as a shortcut.

### Owner-supplied external source identity

The project owner has identified **SWENETR trad** as the original Higgsfield project and **SWENETR network** as its backup. Unpublished project variants are not required for the current source migration scope.

This designation is distinct from Git branches `main` and `fix/commission-reserve-terminal-states`. The current GitHub repository `ismaileltahawy2/SWENETR` still requires a direct source-parity comparison against the original SWENETR trad project at an exact source revision. Do not promote the backup SWENETR network project as the authoritative source, and do not import unpublished variants, unless a documented difference review identifies a specific missing approved asset. The parity comparison has not been completed in this snapshot.


## Policy reconciliation — 2026-11-27

The policy conflicts listed in Section 10 are historical findings, not open owner-decision gates for new policy. The owner has confirmed V4 independent vertical/horizontal pools: the horizontal pool never transfers to vertical and a verified-absent horizontal path is routed to Budget Surplus; the vertical pool is 20%, split initially 10% per transaction side, and resolves only within those two vertical sides. New registration-tree weighting is root-to-leaf 1:2:4:8...; the 4:2:1 proposal is historical. Current 2.50% gross commission, shared 1.25% buyer / 1.25% seller payer responsibility, destination allocation and other financial rules are defined in the canonical policy baseline. Preserve this 2026-11-17 conflict inventory as audit evidence only.
