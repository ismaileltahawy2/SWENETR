# SWENETR — Knowledge Base and Source-of-Truth Index

**Current index date:** 2026-12-03  
**Active architecture integration candidate:** PR #218, branch `feat/issue-217-v4-pending-promotion-20261128`. Latest code/workflow change: `0f6e235a7d270298913acb5b57aa259ac737335e`; CircleCI `ci/circleci: verify` = **SUCCESS**. GitHub Actions push run `46996820168` is **IN_PROGRESS**: setup, checkout, Bun installation/version, dependency installation, UI contract, adaptation contract, lint and typecheck passed; complete Bun test suite is running; package suites, D1 migration/rollback/backup-restore, Worker/transport/currency/security and builds remain pending. No `pull_request` run is recorded for this commit (the active run is a push event). Latest checked documentation head before this index update: `b494c7d658f6006371b5d186de7a47935a3b813d`; CircleCI = **PENDING**.  
**Divergence control:** against PR #202 head `80e66d99168ba4454358180138f9ec7d76a92dbf`, PR #218 is **565 commits ahead / 82 behind** (common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`). Changed-path comparison from that ancestor: **42 overlap, 35 #202-only (33 documents + 2 non-documentation files), 80 #218-only**. PR #202 exact-head CircleCI = **FAILURE**. Both PRs remain separate; do not merge/rebase until the divergence and dependent acceptance gates close. Termux Issue #215 has no runner result. Hosted D1 acceptance is not established.

**Repository:** `ismaileltahawy2/SWENETR`



## 0. Active source authority

**Critical migration warning:**

The scoped path/blob audit found 158 identical shared files, 15 changed shared files, 9 Trade-only and 636 GitHub-only files across source/tests/migrations/docs. The parity register is the detailed file-level evidence.
 Trade and GitHub migration lineages diverge at `0002` content and `0005` identity. Refer to the parity register before any schema planning; numeric prefixes are not shared migration identity.


The owner-designated primary development source is **SWENETR Trade**; **SWENETR Network** is backup only. The two unpublished prototypes are outside scope. GitHub is not presumed byte-identical to Trade. See [Authoritative Source and Parity Register](./SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md) before treating code, migrations or runtime configuration as interchangeable.


## 1. Purpose

## 0B. Primary Trade capability baseline

[SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md](./SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md) records the actual primary Trade routes, 13 commerce APIs, five migrations and domain capabilities/gaps. Use it to distinguish deployed-source evidence from GitHub target-branch design.



This index defines where current product, architecture, business, legal, IP, brand, implementation and verification knowledge belongs. It prevents dated audits, historical drafts and implementation logs from being mistaken for current policy.

## 2. Authority and conflict precedence

1. Latest explicit owner decision, with its effective scope.
2. Immutable order/allocation/ledger policy-version snapshots for historical transactions.
3. Current canonical policy document reconciled to owner decisions.
4. Current source/schema guards and tests, which implement or verify policy but cannot authorize a policy change.
5. Dated audit, roadmap, execution register and historical design documents.
6. UI copy, comments and generated summaries.

When sources conflict, record the conflict and block dependent implementation. Do not silently choose the newest file by modification date, rewrite historical rows or infer owner approval from a commit.

## 3. Canonical project records
## 3A. PR #202-only documents — preserved source references, not copied

The following 33 documents exist on PR #202 at immutable source revision [80e66d99168ba4454358180138f9ec7d76a92dbf](https://github.com/ismaileltahawy2/SWENETR/tree/80e66d99168ba4454358180138f9ec7d76a92dbf), but are not files on the current #218 branch. Links intentionally target that exact revision. This preserves provenance without creating broken in-branch relative links.

| PR #202 source file | Current disposition on #218 |
|---|---|
| [AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md) | Agent authority boundaries map to current agent control-plane lifecycle and capability-to-domain maps. |
| [ARCHITECTURE-EXECUTION-ORDER.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/ARCHITECTURE-EXECUTION-ORDER.md) | Historical queue only; active queue is ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md. |
| [ARCHITECTURE-INVENTORY-AND-PRIORITY-RESET-20261118.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/ARCHITECTURE-INVENTORY-AND-PRIORITY-RESET-20261118.md) | Dated inventory; current branch/PR status is tracked in repository inventory and governance. |
| [BUDGET-SURPLUS-CORRECTION-POLICY.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/BUDGET-SURPLUS-CORRECTION-POLICY.md) | Correction workflow and authority are mapped in the 2026-12-03 traceability; source commands are in budget-surplus.functions.ts. |
| [BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md) | Current payer and exact TAHAWY source contract is canonical policy plus traceability. |
| [CHANGELOG.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/CHANGELOG.md) | Historical dated change notes; not a current #218 changelog. Use governance and execution register for current status. |
| [COMMISSION-ENGINE-FULL-INVENTORY-20261126.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/COMMISSION-ENGINE-FULL-INVENTORY-20261126.md) | Dated inventory; current central engine/source routing is mapped by traceability and commission design. |
| [COMMISSION-PAYER-TAHAWY-EQUAL-SPLIT-CORRECTION-20261127.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/COMMISSION-PAYER-TAHAWY-EQUAL-SPLIT-CORRECTION-20261127.md) | Exact equal-share rule is recorded in canonical policy and traceability; retain as decision provenance. |
| [COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md) | Explicitly withdrawn historical proposal; no retroactive restatement or synthetic receivable is authorized. |
| [CURRENCY-PRECISION-CONTRACT.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/CURRENCY-PRECISION-CONTRACT.md) | Precision provenance/registry design; not activation authorization. Current accepted snapshots and precision boundaries are mapped in canonical policy and traceability. |
| [CURRENCY-PRECISION-REGISTRY-PLAN.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/CURRENCY-PRECISION-REGISTRY-PLAN.md) | Dated proposal; registry seeding or broader currency enablement remains gated by source-rights and migration acceptance. |
| [FX-DISPLAY-ONLY-OWNER-DECISION.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/FX-DISPLAY-ONLY-OWNER-DECISION.md) | Current boundary is in canonical policy: indicative display only; no FX in order/commission/TAHAWY/ledger writes. |
| [HORIZONTAL-MERCHANT-REFERRAL-ELIGIBILITY-OWNER-DECISION.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/HORIZONTAL-MERCHANT-REFERRAL-ELIGIBILITY-OWNER-DECISION.md) | Eligibility summary is in canonical policy; retain for detailed stockout/restock episode rules and provenance. |
| [MERCHANT-ASSOCIATION-POOL.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/MERCHANT-ASSOCIATION-POOL.md) | Current 10% rule and candidate conditions are now in canonical policy. Source loader enforces active Association membership, exact verified canonical identity, active non-deleted in-stock listing, at least three fulfilled sales of the same canonical product, seller exclusion and one result per merchant. Regression assertions are authored; exact-head CI remains pending. |
| [MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md) | Current merchandise-gross commission basis is consolidated in canonical policy and traceability. |
| [P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md) | Dated audit, not current acceptance; stockout-episode history must be checked against current source. |
| [P1-HORIZONTAL-REFERRAL-STOCKOUT-ENTITLEMENT-DESIGN.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/P1-HORIZONTAL-REFERRAL-STOCKOUT-ENTITLEMENT-DESIGN.md) | Detailed stockout/restock design; V3 and hosted-D1 claims remain date-bound. |
| [P1-REFERRAL-SETTLEMENT-DESIGN.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/P1-REFERRAL-SETTLEMENT-DESIGN.md) | V2/V3 historical settlement/replay only; new-policy planning uses V4 independent pools. |
| [P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/P1-REFERRAL-V3-PERSISTENCE-AND-SETTLEMENT-SCHEMA.md) | V3 historical persistence and replay semantics; no cross-pool transfer for new writes. |
| [P1-V2-HELD-COMPONENT-RESOLUTION-DESIGN.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/P1-V2-HELD-COMPONENT-RESOLUTION-DESIGN.md) | Historical V2 held-component evidence; no resolver or release authorization implied. |
| [P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md) | Historical migration-family inventory for V3 replay and schema lineage. |
| [REFERRAL-END-TO-END-AUDIT-2026-10-27.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/REFERRAL-END-TO-END-AUDIT-2026-10-27.md) | Historical source audit at its stated commit; not current test or runtime evidence. |
| [REFERRAL-SETTLEMENT-EVIDENCE-INTEGRITY-GAP-20261118.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/REFERRAL-SETTLEMENT-EVIDENCE-INTEGRITY-GAP-20261118.md) | Dated V2 first-settlement evidence-drift risk; preserve as historical defect evidence, not current V4 acceptance. |
| [REFERRAL-TREE-WEIGHTING-AND-STOCKOUT-COMPENSATION-AUDIT.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/REFERRAL-TREE-WEIGHTING-AND-STOCKOUT-COMPENSATION-AUDIT.md) | Historical 4:2:1 audit; current V1 1:2:4:8... rule is controlled by canonical policy. |
| [REFERRAL-V4-PENDING-PERSISTENCE-DESIGN-20261125.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/REFERRAL-V4-PENDING-PERSISTENCE-DESIGN-20261125.md) | V4 staged-pending design reference; inspect current writer/test state independently; no funded posting/promotion authorized. |
| [REGISTRATION-REFERRAL-VERSIONED-ROLLOUT-DESIGN.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/REGISTRATION-REFERRAL-VERSIONED-ROLLOUT-DESIGN.md) | Historical versioned rollout design; new orders snapshot V1, while V2 remains compatibility only. |
| [SWENETR-ARCHITECTURE-BASELINE-20261117.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/SWENETR-ARCHITECTURE-BASELINE-20261117.md) | Dated source snapshot; use current repository inventory and 2026-12-03 traceability for live branch state. |
| [SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md) | Dated draft; current policy-to-context routing is represented by 2026-12-03 traceability. |
| [SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md) | Dated invariant catalogue; current enforceable clauses are tracked in canonical policy and traceability. |
| [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md) | Superseded by #218's in-branch 2026-12-03 traceability map. |
| [SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md) | Dated role-journey specification; current lifecycle boundaries are in the current order-boundary review. |
| [TAHAWY-SOURCE-TO-UI-INVENTORY.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/TAHAWY-SOURCE-TO-UI-INVENTORY.md) | Dated source/consumer inventory; exact TAHAWY arithmetic and no-wallet boundary are consolidated in current policy and traceability. |
| [TAHAWY-SWENETR-WALLET-CORE.md](https://github.com/ismaileltahawy2/SWENETR/blob/80e66d99168ba4454358180138f9ec7d76a92dbf/docs/TAHAWY-SWENETR-WALLET-CORE.md) | Historical/deferred wallet design; no TAHAWY-to-SWENETR conversion, FX, issuance or cash settlement is active. |

Non-documentation dispositions are recorded in [Architecture Governance](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md): migration 0161's stale V2 header was corrected on #218 without executable SQL change; the #202 referral-evidence broadening was not transplanted because it conflicts with #218 migration 0313; and the extra legacy cash-table fixture columns are unnecessary for the test's actual assertions.


| Knowledge area | Canonical location | Use |
|---|---|---|
| Canonical current business policy | [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) | Sole current authority for commission, payer split, destination pools, referral eligibility, TAHAWY, currency, launch gate, order snapshots and cancellation policy |
| Policy-to-architecture traceability | [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md) | Current mapping from policy clauses to bounded contexts, source routing, evidence, tests and dependency-ordered acceptance gates |
| Historical policy archive | [archive/POLICY-ARCHIVE-REGISTER-20261127.md](./archive/POLICY-ARCHIVE-REGISTER-20261127.md) | Classifies superseded policy drafts and dated technical records as historical/compatibility-only; never use as current policy authority |
| Product vision / master plan | [SWENETR-MASTER-PLAN.md](./SWENETR-MASTER-PLAN.md) | Approved product concept, roles and business scope; reconcile any dated updates against explicit owner decisions |
| Architecture execution order / roadmap | [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) | **Only active dependency-ordered execution queue**; `ARCHITECTURE-EXECUTION-ORDER.md` is retained as historical evidence, not a current priority authority |
| Current source and reconciliation baseline | [REPOSITORY-INVENTORY-AND-RECONCILIATION.md](./REPOSITORY-INVENTORY-AND-RECONCILIATION.md), [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md) | Current repository/PR graph, exact-head evidence, source routing and implementation-status boundaries. The dated 2026-11-17 architecture baseline remains on PR #202 at its immutable source revision (see §3A), not as a file on this branch |
| Order lifecycle transaction boundary review | [SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md](./SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md) | Source-based map of placement, acceptance, cancellation, fulfillment atomicity, domain ownership and financial policy gates |
| Agent control-plane lifecycle review | [SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md](./SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md) | Agent authority, effect execution, cancellation fencing, secret quarantine and migration-chain test gaps |
| High-risk trigger lineage review | [SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md](./SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md) | Focused source audit of duplicate trigger names, no-op IF NOT EXISTS creates, and explicit replacement chains |
| Historical Termux full-suite acceptance | [TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127.md](./TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127.md) | Immutable failure evidence for exact Issue #200 SHA only; not current branch acceptance and not a substitute for pending Issue #215 |
| Test inventory and evidence matrix | [SWENETR-TEST-INVENTORY-AND-EVIDENCE-MATRIX-20261117.md](./SWENETR-TEST-INVENTORY-AND-EVIDENCE-MATRIX-20261117.md) | 201 current test files classified by structural inventory; 155-file family classification is historical; distinguishes source presence, unit/SQLite/D1/Worker/browser/hosted evidence |
| Core schema object ownership map | [SWENETR-CORE-SCHEMA-OBJECT-OWNERSHIP-20261117.md](./SWENETR-CORE-SCHEMA-OBJECT-OWNERSHIP-20261117.md) | Core table families mapped to migration anchors, API writers, context owners and critical dependency gates |
| Commerce API writer ownership map | [SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md](./SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md) | 40 server-function writer/read inventory, bounded-context responsibilities and updateOrderStatus orchestration hotspot |
| Active architecture queue | [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) | Sole active dependency-ordered queue. The older ARCHITECTURE-EXECUTION-ORDER.md remains on PR #202 as historical evidence (see §3A) |
| D1 migration recovery rehearsals | [P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md](./P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md) | Exact-head CI-verified local interrupted-migration rollback and export/import restore rehearsals; no remote/production backup or restore claimed |
| Semantic parity review of 15 changed paths | [SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md](./SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md) | File-by-file behavior review, P0 policy/code mismatches, P1 journey gaps and verification gates |
| Migration ownership and dependency map | [SWENETR-MIGRATION-OWNERSHIP-AND-DEPENDENCY-MAP-20261117.md](./SWENETR-MIGRATION-OWNERSHIP-AND-DEPENDENCY-MAP-20261117.md) | 268-file GitHub migration-family classification (259 unique prefixes; duplicate prefixes and gaps recorded), direct SQL anchors, dependency constraints, collisions/gaps and remaining full-audit work |
| Commerce API export inventory | [SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md](./SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md) | 40 current commerce exports, authority boundaries and incremental decomposition plan |
| Bounded contexts and ownership | [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md), [SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md](./SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md) | Current context/source/evidence map and API writer ownership. The 2026-11-17 bounded-context draft remains on PR #202 at its immutable source revision (see §3A) |
| Invariants / state machines | [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md), [SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md](./SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md) | Current policy invariants, lifecycle transitions and acceptance gates. The dated cross-domain catalogue remains on PR #202 at its immutable source revision (see §3A) |
| Owner policy reconciliation history | [SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md](./SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md) | Dated provenance only; any superseded arithmetic or unresolved wording is subordinate to the canonical baseline |
| Financial model / ledgers | [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md), [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md), [COMMISSION-ENTITLEMENT-CORE.md](./COMMISSION-ENTITLEMENT-CORE.md) | Canonical 250bp / 125bp+125bp payer policy, independent 50/10/20/20 destinations, TAHAWY precision, launch gate and domain mapping. Older cumulative designs are historical/subordinate; verify source and acceptance gates independently |
| Current commission rate / payer policy | [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md) | Sole current policy authority: 250bp gross commission, 125bp buyer + 125bp seller; 50/10/20/20 independent destinations; default-closed snapshot gate. The zero-basis sentinel is storage-only. No financial activation is implied |
| Role journeys / UI traceability | [SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md](./SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md), [SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md](./SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md) | Current order lifecycle and agent-to-domain journeys. The consolidated dated role-journey architecture remains on PR #202 (see §3A) |
| AI platform and capabilities | [SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md](./SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md), [SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md](./SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md) | Existing lifecycle and capability-to-domain contracts. The broader AI-agent platform specification remains on PR #202 (see §3A) |
| Integrations / deployment | [SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md](./SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md) | Worker/D1 topology, connector register, trust boundaries, deployment and recovery gates |
| Security/legal/release | [SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md](./SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md) | Legal/accounting review, security, assurance evidence ladder and release checklist |
| Current repository and PR inventory | [REPOSITORY-INVENTORY-AND-RECONCILIATION.md](./REPOSITORY-INVENTORY-AND-RECONCILIATION.md) | Current exact-HEAD counts, branch/PR graph, base-SHA drift, migration inventory, and CI evidence; no mass cleanup is authorized |
| Commission pending vault / gate lifecycle | [COMMISSION-PENDING-VAULT-DESIGN-20261124.md](./COMMISSION-PENDING-VAULT-DESIGN-20261124.md), [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md), [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md) | V5/exact-TAHAWY snapshots and vault fulfillment are integrated. Currency-minor and TAHAWY V4 pending plans plus their separate pending Budget Surplus projections are written in the same atomic fulfillment batch. Exact-head CI and hosted D1 remain separate gates; funded journal posting, promotion, reserve release, settlement and payout remain blocked |
| Implementation / tested vs untested | [EXECUTION-REGISTER.md](./EXECUTION-REGISTER.md), [FINANCIAL-LEDGER-ACCEPTANCE-MATRIX-2026-11-08.md](./FINANCIAL-LEDGER-ACCEPTANCE-MATRIX-2026-11-08.md) | Exact commit/test environment evidence; retain failures and unverified boundaries |
| Brand timeline | [BRAND_TIMELINE.md](./BRAND_TIMELINE.md) | Immutable brand origin and dated brand decisions |
| IP registry | [IP-REGISTRY.md](./IP-REGISTRY.md) | Candidate assets, chain-of-title and filing evidence |
| Architecture decision records | Individual dated ADRs under `docs/` | Specific technical decisions and their rationale/evidence |

## 4. Current architecture priorities

1. A0 — authoritative source and branch provenance; reconcile documents and code.
2. A1 — bounded contexts and domain ownership.
3. A2 — cross-domain invariants and state machines.
4. A3 — financial flow and ledger conservation.
5. A4 — agent capability-to-domain command contracts.
6. A5 — role journeys and UI-to-domain traceability.
7. A6 — integrations, data, deployment and recovery.
8. A7 — legal, security, assurance and release gates.

The first source-backed architecture artifacts exist, but several are first-pass inventories, not completed acceptance gates. See the execution order for exact open items.

## 5. Resolved owner decisions and remaining implementation gates

- Registration-tree weighting: the 2026-11-18 owner clarification selects root-to-leaf geometric weights 1:2:4:8:... for verified ancestors; current order writer snapshots V1. V2 (4:2:1) is historical compatibility only. Preserve all existing versioned rows.
- Destination allocation: RESOLVED on 2026-11-24 at 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical. The vertical 20% is split 10% per transaction side and redistributes only between those two vertical trees. The horizontal 20% remains independent. Any unclaimable amount goes immediately to Budget Surplus. V4 currency-minor and exact-TAHAWY pending-plan persistence are now integrated into fulfillment's atomic vault batch with shared evidence digest and both commit markers; migration 0308 and populated-SQLite regression coverage are present. Pending Budget Surplus rows are persisted in their own subledger. Funded canonical-journal posting, exactly-once promotion, reserve release, settlement and payout remain open and unauthorized.
- Customer accounts receive no horizontal commission for links/product suggestions. The customer-side vertical path is the purchasing customer's verified registration ancestry; the customer principal itself is excluded.
- Broad vertical↔horizontal transfer: legacy V3 settlement policy contains cross-mechanism transfer and remains historical only. New V4 pure planners prohibit such transfers; currency-minor and TAHAWY pending-plan persistence is integrated into fulfillment, while funded promotion/settlement remains open.

No funded referral allocation, V4 promotion or reserve-settlement change may proceed until the pending-plan source and database guards pass exact-head CI, Termux/local-D1/hosted-D1 acceptance, followed by separately authorized canonical-journal posting and exactly-once promotion gates.

## 6. Tested vs untested rule

Every implementation statement must be labeled:
- IMPLEMENTED — source exists at the named commit.
- TESTED — exact test and environment are identified.
- CI PASS/FAIL/PENDING — exact commit and workflow status are identified.
- UNTESTED — no evidence at the required layer.
- PLANNED/DESIGN ONLY — no runtime implementation.
- NOT ENABLED — intentionally default-off or not authorized.
- BLOCKED — unresolved dependency or human decision.

Do not use a generic “done” label across these categories. A local SQLite test is not hosted D1; CI pass is not production acceptance; source presence is not a live provider integration.

## 7. Historical record preservation

Dated source inventories, audits, failed CI iterations, ADRs and execution logs remain historical evidence. Add dated corrections or superseding decisions; do not delete failures, rewrite old status snapshots or change the official 2026-10-01 brand origin milestone.


## 8. Changelog and evidence history

No standalone `CHANGELOG.md` is present on this branch. Use [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) for dated architecture corrections and active sequencing, and [EXECUTION-REGISTER.md](./EXECUTION-REGISTER.md) for detailed implementation, commit, test and CI evidence. Preserve original dated documents on their source revisions; do not infer that a referenced PR #202 file exists on this branch.


## 9. External source identity

The owner-designated original Higgsfield project is **SWENETR trad**; **SWENETR network** is the backup. The current GitHub repository still requires exact-revision source-parity comparison against SWENETR trad. Do not reverse the original/backup designation or include unpublished variants without a documented missing-approved-asset reason. This source identity is separate from Git branch names.
