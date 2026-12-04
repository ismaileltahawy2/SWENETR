# SWENETR — Knowledge Base and Source-of-Truth Index

## Current #202 / #218 reconciliation checkpoint — 2026-12-04

- **Active architecture review branch:** `integration/issue-202-218-architecture-20261203`. It descends from both source heads; no additional branch was created.
- **PR #202:** `2c8f53acf67a5247a3f912f1ea1801eb987ffe22`. **PR #218:** `8a411356eb71a219decc8503e07ea137c6462369`. Both remain Draft/open/unmerged. Preserve both source histories. **PR #238** is the Draft integration review.
- **Current execution order:** use [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) as the active dependency-ordered review queue and [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) as the current policy authority.
- **Association eligibility:** Issue #209 excludes both buyer and seller transaction principals from Association and referral rewards for the same transaction. Candidate discovery, write-time SQL, TAHAWY/minor statement plans, immutable snapshots and replay validation enforce the rule; migration 0330 adds direct database-boundary guards to both Association reward ledgers.
- **Forward-only database corrections:** migrations `0329_exact_snapshotless_partial_cancellation_state.sql` and `0330_association_rewards_exclude_transaction_principals.sql` are present on the integration branch. Migration 0329 repairs the shared 0316 malformed snapshotless-state predicate without rewriting historical migrations.
- **Last exact source/test SHA with completed CircleCI verification:** `36f596165ea9e9eea36580da4bf344bf377ad251`; CircleCI `ci/circleci: verify` is SUCCESS on this exact SHA. The configured job includes the full Bun suite, FNF/FNF React/Quanta package suites, local D1 migration smoke, interrupted-migration rollback, D1 backup/restore, Worker build, transport, currency-precision runtime, HTTP/RPC security and production build. Subsequent branch commits in this checkpoint are documentation-only; the source/test tree is unchanged.
- **GitHub Actions:** run #5430 (`47386575311`) on `36f596165ea9e9eea36580da4bf344bf377ad251` was cancelled by a subsequent documentation-only push before the full suite; push run #5429 (`47386563661`) is pending on the same SHA. Earlier run #5407 failed on old SHA `121a645778a6e84431e63f79597af8f5696336f4` with 2,107/2,109 tests; both fixture defects are corrected. No cancelled run is counted as a pass.
- **Android:** DroidRunner run #505 (`47386563659`) is pending on exact source/test SHA `36f596165ea9e9eea36580da4bf344bf377ad251`; old run #498 on `78ad8bead6a72e0754af3edbf2c28060dfa001f3` is not current acceptance.
- **Remaining acceptance:** D1 migration replay/rollback/backup-restore, hosted D1 semantics, isolated D1 races, Worker, transport, currency, security, production build and Android ARM64 DroidRunner/Termux remain separate gates unless independently verified on the exact current head.
- **Safety:** no merge, deployment, production D1 mutation, commission activation/collection, entitlement funding/promotion, reserve release, settlement, payout, wallet transfer, FX or publication is authorized.

---

**Current index date:** 2026-12-04  
**Audited branch:** `integration/issue-202-218-architecture-20261203`  
**Latest completed source/test verification SHA:** `36f596165ea9e9eea36580da4bf344bf377ad251`; CircleCI is SUCCESS on this exact SHA. Subsequent integration-branch commits in this checkpoint are documentation-only; the source/test tree has not changed since that verified SHA. GitHub Actions #5429 is pending, #5430 was cancelled before the full suite, and DroidRunner #505 is pending on the same source/test SHA. Older PR #169 / PR #97 status details below are historical and do not describe the current integration branch. No rebase/retarget/merge or production D1 acceptance is claimed.  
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
2. [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) for current new-write policy, including dated owner-approved amendments.
3. Immutable order/allocation/ledger policy-version snapshots, solely to interpret historical transactions under their recorded versions.
4. Current source/schema guards and tests, which implement or verify policy but cannot authorize a policy change.
5. Dated audit, roadmap, execution register and historical design documents.
6. UI copy, comments and generated summaries.

When sources conflict, record the conflict and block dependent implementation. Do not silently choose the newest file by modification date, rewrite historical rows or infer owner approval from a commit.

## 3. Canonical project records

| Knowledge area | Canonical location | Use |
|---|---|---|
| Product vision / master plan | [SWENETR-MASTER-PLAN.md](./SWENETR-MASTER-PLAN.md) | Approved product concept, roles and business scope; reconcile any dated updates against explicit owner decisions |
| Architecture execution order / roadmap | [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) | **Only active dependency-ordered execution queue**; `ARCHITECTURE-EXECUTION-ORDER.md` is retained as historical evidence, not a current priority authority |
| Current source baseline | [SWENETR-ARCHITECTURE-BASELINE-20261117.md](./SWENETR-ARCHITECTURE-BASELINE-20261117.md) | Exact branch snapshot, source-to-domain map, repository discrepancy and current implementation status |
| Order lifecycle transaction boundary review | [SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md](./SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md) | Source-based map of placement, acceptance, cancellation, fulfillment atomicity, domain ownership and financial policy gates |
| Agent control-plane lifecycle review | [SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md](./SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md) | Agent authority, effect execution, cancellation fencing, secret quarantine and migration-chain test gaps |
| High-risk trigger lineage review | [SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md](./SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md) | Focused source audit of duplicate trigger names, no-op IF NOT EXISTS creates, and explicit replacement chains |
| Test inventory and evidence matrix | [SWENETR-TEST-INVENTORY-AND-EVIDENCE-MATRIX-20261117.md](./SWENETR-TEST-INVENTORY-AND-EVIDENCE-MATRIX-20261117.md) | 201 current test files classified by structural inventory; 155-file family classification is historical; distinguishes source presence, unit/SQLite/D1/Worker/browser/hosted evidence |
| Core schema object ownership map | [SWENETR-CORE-SCHEMA-OBJECT-OWNERSHIP-20261117.md](./SWENETR-CORE-SCHEMA-OBJECT-OWNERSHIP-20261117.md) | Core table families mapped to migration anchors, API writers, context owners and critical dependency gates |
| Commerce API writer ownership map | [SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md](./SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md) | 40 server-function writer/read inventory, bounded-context responsibilities and updateOrderStatus orchestration hotspot |
| Historical architecture execution detail | [ARCHITECTURE-EXECUTION-ORDER.md](./ARCHITECTURE-EXECUTION-ORDER.md) | Dated P0 technical analysis and historical evidence; not the controlling task order. Use ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md for the active queue |
| D1 migration recovery rehearsals | [P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md](./P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md) | Exact-head CI-verified local interrupted-migration rollback and export/import restore rehearsals; no remote/production backup or restore claimed |
| Semantic parity review of 15 changed paths | [SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md](./SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md) | File-by-file behavior review, P0 policy/code mismatches, P1 journey gaps and verification gates |
| Migration ownership and dependency map | [SWENETR-MIGRATION-OWNERSHIP-AND-DEPENDENCY-MAP-20261117.md](./SWENETR-MIGRATION-OWNERSHIP-AND-DEPENDENCY-MAP-20261117.md) | 268-file GitHub migration-family classification (259 unique prefixes; duplicate prefixes and gaps recorded), direct SQL anchors, dependency constraints, collisions/gaps and remaining full-audit work |
| Commerce API export inventory | [SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md](./SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md) | 40 current commerce exports, authority boundaries and incremental decomposition plan |
| Bounded contexts and ownership | [SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md](./SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md) | Authoritative domain ownership draft, API anchors, migration anchors and cross-context boundaries |
| Invariants / state machines | [SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md](./SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md) | Cross-domain invariants, transition rules and acceptance gates |
| Historical owner-policy reconciliation chronology | [SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md](./SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md) | Preserves dated owner decisions and superseded wording for provenance; the canonical policy baseline controls current new-write behavior and resolves the 50/10/20/20 allocation and independent V4 pools |
| Financial model / ledgers | [COMMISSION-ENTITLEMENT-CORE.md](./COMMISSION-ENTITLEMENT-CORE.md), [P1-REFERRAL-SETTLEMENT-DESIGN.md](./P1-REFERRAL-SETTLEMENT-DESIGN.md), [SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md](./SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md) | Financial and ledger design evidence; historical compatibility clauses remain versioned, while the canonical policy baseline controls current new-write commission and referral semantics |
| Current policy authority | [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) | Sole current policy reference for commission/payer responsibility, 50/10/20/20 destinations, independent V4 vertical/horizontal pools, Association principal exclusions, TAHAWY precision, currency/FX and cancellation rules. Newer explicit owner amendments supersede older dated clauses. |
| Policy-to-architecture traceability | [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md) | Current bounded-context, source-routing, gate, cancellation, Association and acceptance mapping; translates but does not amend policy |
| Historical PR #202 policy baseline | [archive/SWENETR-CANONICAL-POLICY-BASELINE-20261127-PR202-HISTORICAL.md](./archive/SWENETR-CANONICAL-POLICY-BASELINE-20261127-PR202-HISTORICAL.md) | Exact PR #202 source-branch snapshot preserved for audit; contains superseded clauses and must not control current new writes. |
| Policy archive register | [archive/POLICY-ARCHIVE-REGISTER-20261127.md](./archive/POLICY-ARCHIVE-REGISTER-20261127.md) | Historical classification and replay-only handling; not active policy authority |
| Current commission rate / payer policy | [MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md](./MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md), [COMMISSION-ENTITLEMENT-CORE.md](./COMMISSION-ENTITLEMENT-CORE.md), [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md), [COMMISSION-PENDING-VAULT-DESIGN-20261124.md](./COMMISSION-PENDING-VAULT-DESIGN-20261124.md) | 2.50% gross-sale commission: new v5 buyer 1.25% + seller 1.25%; destination split is 50% project / 10% Association / 20% horizontal / 20% vertical. V4 pending evidence/planning is integrated on the current review branch; promotion, funded posting, settlement and payout remain separate disabled acceptance gates. |
| Historical PR #202 traceability snapshot | [archive/SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127-PR202-HISTORICAL.md](./archive/SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127-PR202-HISTORICAL.md) | Preserved source-specific architecture decisions; superseded by the current 2026-12-03 traceability map |
| Role journeys / UI traceability | [SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md](./SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md) | Current route inventory and target customer/merchant/supplier/owner/reviewer/agent journeys |
| AI platform and capabilities | [AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md](./AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md), [SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md](./SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md) | Agent roles, autonomy tiers, capabilities, control plane and domain command boundaries |
| Integrations / deployment | [SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md](./SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md) | Worker/D1 topology, connector register, trust boundaries, deployment and recovery gates |
| Security/legal/release | [SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md](./SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md) | Legal/accounting review, security, assurance evidence ladder and release checklist |
| Termux Issue #200 historical acceptance evidence | [archive/TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127-HISTORICAL.md](./archive/TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127-HISTORICAL.md) | Immutable failure result for the exact 2026-11-27 SHA only; not current runner acceptance |
| Current repository and PR inventory | [REPOSITORY-INVENTORY-AND-RECONCILIATION.md](./REPOSITORY-INVENTORY-AND-RECONCILIATION.md) | Current exact-HEAD counts, branch/PR graph, base-SHA drift, migration inventory, and CI evidence; no mass cleanup is authorized |
| Commission pending vault / gate lifecycle | [COMMISSION-PENDING-VAULT-DESIGN-20261124.md](./COMMISSION-PENDING-VAULT-DESIGN-20261124.md), [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md) | Gate defaults OFF; accepted orders activate in place after opening; V4 evidence-bound pending plans are integrated. Collection, funded posting, promotion, settlement, payout and production activation remain separately disabled |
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
- Destination allocation: RESOLVED on 2026-11-24 at 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical. The vertical 20% is split 10% per transaction side and redistributes only between those two vertical trees. The horizontal 20% remains independent. Any unclaimable amount goes immediately to Budget Surplus. V4 minor-unit and TAHAWY planners/tests are committed; migration 0280 and new order/pending-vault destination-plan snapshots are implemented in source. V4 enrollment/settlement persistence and atomic Budget Surplus writer integration remain open.
- Customer accounts receive no horizontal commission for links/product suggestions. The customer-side vertical path is the purchasing customer's verified registration ancestry; the customer principal itself is excluded.
- Broad vertical↔horizontal transfer: legacy V3 settlement policy contains cross-mechanism transfer and remains historical only. New V4 pure planners prohibit such transfers; V4 persistence/fulfillment integration remains open.

No dependent referral allocation, V4 activation or reserve settlement change may proceed until the approved V4 snapshots, evidence-bound writers, migration and ledger integration are accepted.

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


## 8. Changelog

Use [CHANGELOG.md](./CHANGELOG.md) for concise, dated architecture/product decision summaries. Use [EXECUTION-REGISTER.md](./EXECUTION-REGISTER.md) for detailed implementation, commit, test and CI evidence. Never replace the detailed evidence register with a narrative changelog.


## 9. External source identity

The owner-designated original Higgsfield project is **SWENETR trad**; **SWENETR network** is the backup. The current GitHub repository still requires exact-revision source-parity comparison against SWENETR trad. Do not reverse the original/backup designation or include unpublished variants without a documented missing-approved-asset reason. This source identity is separate from Git branch names.
