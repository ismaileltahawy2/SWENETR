# SWENETR — Knowledge Base and Source-of-Truth Index

## Current full-repository audit checkpoint — 2026-12-09

- **Active review branch:** `integration/issue-202-218-architecture-20261203`. Latest source implementation checkpoint before this index refresh: `3665b9b1a1b156543ff25adc67657c9c3fca8b66`. Latest authored regression checkpoint: `8a7d8d6a090d20aef8ddcdf9ad0e2da10b8731dc`. Latest PR head before this index refresh: `02902d8f44f1b9981cd2a28d902d7dcb31dd4ad8`. No new branch was created.
- **PR #238:** remains the existing Draft/open/unmerged integration review; current metadata reports it open and mergeable. PR #202 and #218 remain preserved as separate Draft/open histories; do not merge, rebase, retarget or force-push them.
- **Source corrections since the 2026-12-07 inventory:** forward-only migrations 0341–0344 correct destination-pool tie priority and exact TAHAWY cancellation/activation arithmetic. Focused regressions cover valid/forged values, invalid rule versions, legacy cancellation compatibility and the integrated default-closed gate activation trigger chain. The stockout-route HTTP/RPC fixtures cover guest and authenticated merchant rejection before writes, including a merchant request that attempts to spoof the customer ID. The default-closed gate test now isolates the actual 0316 basis-default trigger and verifies both modern zero-sentinel retention and legacy non-idempotent basis initialization. `commission-launch-gate.test.ts` also asserts the protected Worker-binding source, uncached public status endpoint and storefront preview gate.
- **Verification hold:** all nine GitHub Actions verification jobs remain guarded with `if: false`. The latest test-source pushes `bae75ea...`, `6028954...`, `23d4a76...` and `c2c1e7d...` produced Verify SWENETR and DroidRunner invocations, all **skipped**. The checked-in `.circleci/config.yml` excludes this integration branch from `build-and-test`; its green `ci/circleci: verify` status context has no accessible job evidence and is not counted. No Bun, D1, Worker/HTTP-RPC, production-build or Android acceptance result is claimed.
- **Inventory authority:** use [REPOSITORY-INVENTORY-AND-RECONCILIATION.md](./REPOSITORY-INVENTORY-AND-RECONCILIATION.md) for exact repository counts and branch graph, this index for source authority, and [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) as the only active dependency-ordered work queue. The numeric tree counts below are the last full inventory snapshot from 2026-12-07 and have not been recomputed in this source-review pass.
- **Last full inventory snapshot (2026-12-07):** 1,757 paths / 1,619 files / 138 directories; 321 numbered SQL migrations through active prefix 0336; 246 `.test.ts` files; 177 docs Markdown files including 30 full historical archive copies; 817 files across `src/` and `packages/`; 18 scripts; 3 GitHub workflows; 125 branches and 62 open PRs (61 Draft). Do not treat these counts as a 2026-12-09 tree count.
- **Default branch warning:** `main` is a historical/incomplete baseline and is not the active integration target. Do not use it to overwrite or reset the integration line.
- **Guest-order claim implementation:** guest checkout remains enabled; immutable contact snapshots are destinations, not proof. Migration 0347, server issuance/verification handlers and a static contract test now exist. The flow uses HMAC digests including rate-limit keys, eight-digit CSPRNG codes, rate limits, resend invalidation, a unique active-challenge guard, append-only evidence and a narrowly guarded one-way identity update. The optional delivery service binding and pepper secret are not configured; no real provider acceptance or runtime behavior is claimed. Guest fulfillment still rejects NULL identity. Tracked as `TRIAGE-2026-06`; D1/HTTP-RPC/provider acceptance remains open.
- **Release boundary:** no production migration, deployment, commission activation/collection, funding, promotion, reserve release, settlement, payout, wallet transfer, FX write or publication is authorized.

---

**Current index date:** 2026-12-09  
**Audited branch:** `integration/issue-202-218-architecture-20261203`  
**Last source/test SHA:** `33e48665cf2e30dfaac1f4be60f2e5b640ff4024`  
**Current documentation SHA before this index update:** `da69f728e56269cc638f2cc22765d2edda7345f5`  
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
| Architecture execution order / roadmap | [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) | **Only active dependency-ordered execution queue**; the former `ARCHITECTURE-EXECUTION-ORDER.md` path now points to its archived copy |
| Current source baseline | [SWENETR-ARCHITECTURE-BASELINE-20261117.md](./SWENETR-ARCHITECTURE-BASELINE-20261117.md) | Exact branch snapshot, source-to-domain map, repository discrepancy and current implementation status |
| Order lifecycle transaction boundary review | [SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md](./SWENETR-ORDER-LIFECYCLE-TRANSACTION-BOUNDARY-REVIEW-20261117.md) | Source-based map of placement, acceptance, cancellation, fulfillment atomicity, domain ownership and financial policy gates |
| Agent control-plane lifecycle review | [SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md](./SWENETR-AGENT-CONTROL-PLANE-LIFECYCLE-REVIEW-20261117.md) | Agent authority, effect execution, cancellation fencing, secret quarantine and migration-chain test gaps |
| High-risk trigger lineage review | [SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md](./SWENETR-HIGH-RISK-TRIGGER-LINEAGE-REVIEW-20261117.md) | Focused source audit of duplicate trigger names, no-op IF NOT EXISTS creates, and explicit replacement chains |
| Test inventory and evidence matrix | [SWENETR-TEST-INVENTORY-AND-EVIDENCE-MATRIX-20261117.md](./SWENETR-TEST-INVENTORY-AND-EVIDENCE-MATRIX-20261117.md) | 201 current test files classified by structural inventory; 155-file family classification is historical; distinguishes source presence, unit/SQLite/D1/Worker/browser/hosted evidence |
| Core schema object ownership map | [SWENETR-CORE-SCHEMA-OBJECT-OWNERSHIP-20261117.md](./SWENETR-CORE-SCHEMA-OBJECT-OWNERSHIP-20261117.md) | Core table families mapped to migration anchors, API writers, context owners and critical dependency gates |
| Commerce API writer ownership map | [SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md](./SWENETR-COMMERCE-API-WRITER-OWNERSHIP-MAP-20261117.md) | 40 server-function writer/read inventory, bounded-context responsibilities and updateOrderStatus orchestration hotspot |
| Historical architecture execution detail | [Archived execution-order record](./archive/historical/ARCHITECTURE-EXECUTION-ORDER.md) | Dated technical analysis and historical evidence; not the controlling task order |
| D1 migration recovery rehearsals | [P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md](./P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md) | Exact-head CI-verified local interrupted-migration rollback and export/import restore rehearsals; no remote/production backup or restore claimed |
| Semantic parity review of 15 changed paths | [SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md](./SWENETR-SEMANTIC-PARITY-REVIEW-15-FILES-20261117.md) | File-by-file behavior review, P0 policy/code mismatches, P1 journey gaps and verification gates |
| Migration ownership and dependency map | [SWENETR-MIGRATION-OWNERSHIP-AND-DEPENDENCY-MAP-20261117.md](./SWENETR-MIGRATION-OWNERSHIP-AND-DEPENDENCY-MAP-20261117.md) | 268-file GitHub migration-family classification (259 unique prefixes; duplicate prefixes and gaps recorded), direct SQL anchors, dependency constraints, collisions/gaps and remaining full-audit work |
| Commerce API export inventory | [SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md](./SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md) | 40 current commerce exports, authority boundaries and incremental decomposition plan |
| Bounded contexts and ownership | [SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md](./SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md) | Authoritative domain ownership draft, API anchors, migration anchors and cross-context boundaries |
| Invariants / state machines | [SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md](./SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md) | Cross-domain invariants, transition rules and acceptance gates |
| Historical owner-policy reconciliation chronology | [Archived owner-policy drafts](./archive/historical/SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md) | Preserves dated owner decisions and superseded wording for provenance; the canonical policy baseline controls current new-write behavior |
| Financial model / ledgers | [Commission launch gate](./COMMISSION-LAUNCH-GATE.md), [Pending vault design](./COMMISSION-PENDING-VAULT-DESIGN-20261124.md), [Merchant Association pool](./MERCHANT-ASSOCIATION-POOL.md), [TAHAWY wallet core](./TAHAWY-SWENETR-WALLET-CORE.md) | Current implementation/acceptance contracts. Superseded commission and V2/V3 settlement drafts are preserved in the archive and do not control new writes |
| Current policy authority | [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) | Sole current policy reference for commission/payer responsibility, 50/10/20/20 destinations, independent V4 vertical/horizontal pools, Association principal exclusions, TAHAWY precision, currency/FX and cancellation rules. Newer explicit owner amendments supersede older dated clauses. |
| Policy-to-architecture traceability | [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md) | Current bounded-context, source-routing, gate, cancellation, Association and acceptance mapping; translates but does not amend policy |
| Historical PR #202 policy baseline | [archive/SWENETR-CANONICAL-POLICY-BASELINE-20261127-PR202-HISTORICAL.md](./archive/SWENETR-CANONICAL-POLICY-BASELINE-20261127-PR202-HISTORICAL.md) | Exact PR #202 source-branch snapshot preserved for audit; contains superseded clauses and must not control current new writes. |
| Policy archive register | [archive/POLICY-ARCHIVE-REGISTER-20261127.md](./archive/POLICY-ARCHIVE-REGISTER-20261127.md) | Historical classification and replay-only handling; not active policy authority |
| Current commission rate / payer policy | [Merchant-listed price commission policy](./MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md), [Commission launch gate](./COMMISSION-LAUNCH-GATE.md), [Pending vault design](./COMMISSION-PENDING-VAULT-DESIGN-20261124.md) | 2.50% gross-sale commission: buyer 1.25% + seller 1.25%; destination split is 50% project / 10% Association / 20% horizontal / 20% vertical. Promotion, funded posting, settlement and payout remain separate disabled acceptance gates. |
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

## 8. Archive and historical material

- [Archive navigation and rules](./archive/README.md) explains what was moved, why historical records remain, and why archived material cannot authorize new behavior.
- [Policy archive register](./archive/POLICY-ARCHIVE-REGISTER-20261127.md) classifies superseded owner decisions and historical policy variants.
- Full historical reports, old priority queues, V2/V3 design records and dated audit snapshots are under [`archive/historical/`](./archive/historical/). Former top-level paths are compatibility pointers only.
- The active [Daily Progress Dashboard](./DAILY-PROGRESS-REPORT.md) is intentionally concise. The complete prior daily narrative is preserved in the archive; new evidence belongs in the Execution Register and Changelog rather than another parallel log.
- Do not delete or rewrite migrations, tests needed for legacy replay, immutable snapshots, financial ledgers or append-only evidence as part of document cleanup.
