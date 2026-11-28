# SWENETR — Knowledge Base and Source-of-Truth Index

**Current index date:** 2026-11-29  
**Policy documentation branch:** `docs/launch-gate-reconciled-on-20261128` (PR #216, Draft/open). Current source integration is PR #213 merge commit `2f249625f9f23fef60143716ea4b9be3fcd91db4`, followed by source/test child `d3df93915559d00d66a6c3234142fbe4cba6d1cd`. PR #169 remains the historical parent branch with its separate failed Issue #200 evidence.  
**Latest exact-head verification snapshot (2026-11-28):** the earlier CircleCI run on `d3df939...` recorded FAILURE; the latest PR #216 head `473154f40cf7f726ef2380616557a21420015285` passed `ci/circleci: verify` (https://app.circleci.com/workflow/733310c3-5310-4274-b99a-d36844a88f99/job/06e09952-2b2e-4394-ae7b-0118540c7a0a). PR #216 changes documentation paths only, so this is a later green hosted verification of the same integrated source tree, not an explanation of the earlier failure and not a Termux/device result. Termux Issue #215 still targets `d3df939...` and has no runner response/result. Historical Termux #200 remains exit 1 (1,667 passed / 360 failed) on `d2c9534158b256efd161d23aa84d41c05bc02a0c`; historical Termux #203 remains failed on `0f707a9ee2a77f81ca0b6e468627402a981b45e3` (1,663 passed / 364 failed). Do not conflate these failure sets or treat hosted CI as device acceptance. PR #204 was closed after its missing UI contract test was restored on the integrated branch; closure is not a test pass. PR #201 was closed unmerged; its documentation reconciliation was transplanted to PR #216. Issue #79 remains controlling: while the protected gate is OFF, ordinary order creation/merchant acceptance continue without commission/payer/TAHAWY snapshots, and snapshotless orders cannot be fulfilled. The current source contract is documented in `COMMISSION-LAUNCH-GATE.md`; pending-vault promotion, funded posting, reserve release, settlement and payout remain independent gates. No hosted/production D1 application or production acceptance is claimed.  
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
2. [Canonical current policy baseline](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) for all new architecture, writes, tests and UI behavior.
3. Immutable order/allocation/ledger policy-version snapshots, solely to interpret historical records under their original versions.
4. Current source/schema guards and tests, which implement or verify policy but cannot authorize a policy change.
5. Dated audit, roadmap, execution register and historical design documents, for evidence only.
6. UI copy, comments and generated summaries.

When sources conflict, record the conflict and block dependent implementation. Do not silently choose the newest file by modification date, rewrite historical rows or infer owner approval from a commit.

## 3. Canonical project records

| Knowledge area | Canonical location | Use |
|---|---|---|
| Historical policy archive | [archive/POLICY-ARCHIVE-REGISTER-20261127.md](./archive/POLICY-ARCHIVE-REGISTER-20261127.md) | Catalog of superseded policy drafts and compatibility-only artifacts; never a source for new behavior |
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
| Termux full-suite acceptance review | [TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127.md](./TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127.md) | Exact Issue #200 runner result, confirmed currency fixture/schema mismatch, failure-domain inventory, V1/V3 compatibility boundary and explicit acceptance gate; 360 failures remain unresolved |
| **Current policy authority** | [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) | Sole current reference for commission, payer split, 50/10/20/20 destinations, independent V4 vertical/horizontal pools, 1:2:4:8:... weighting, TAHAWY, Budget Surplus, currency, FX and cancellation rules |
| **Policy-to-architecture traceability** | [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md) | Normative architecture translation: bounded-context ownership, commands/queries, transaction choreography, immutable evidence, UI/agent boundaries, dependency gates and acceptance criteria |
| Financial implementation evidence | [SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md](./SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md), [P1-REFERRAL-SETTLEMENT-DESIGN.md](./P1-REFERRAL-SETTLEMENT-DESIGN.md), [COMMISSION-ENTITLEMENT-CORE.md](./COMMISSION-ENTITLEMENT-CORE.md) | Dated technical and compatibility history only; policy conflicts in these documents are superseded by the canonical baseline |
| Current commission / payer / destination policy | [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md), [COMMISSION-PAYER-TAHAWY-EQUAL-SPLIT-CORRECTION-20261127.md](./COMMISSION-PAYER-TAHAWY-EQUAL-SPLIT-CORRECTION-20261127.md) | 2.50% gross commission; buyer/seller 1.25% each; destination 50% project / 10% Association / 20% horizontal / 20% vertical; V4 pools independent. Implementation and funded promotion remain separate acceptance gates. |
| Role journeys / UI traceability | [SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md](./SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md) | Current route inventory and target customer/merchant/supplier/owner/reviewer/agent journeys |
| AI platform and capabilities | [AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md](./AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md), [SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md](./SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md) | Agent roles, autonomy tiers, capabilities, control plane and domain command boundaries |
| Integrations / deployment | [SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md](./SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md) | Worker/D1 topology, connector register, trust boundaries, deployment and recovery gates |
| Security/legal/release | [SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md](./SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md) | Legal/accounting review, security, assurance evidence ladder and release checklist |
| Current repository and PR inventory | [REPOSITORY-INVENTORY-AND-RECONCILIATION.md](./REPOSITORY-INVENTORY-AND-RECONCILIATION.md) | Current exact-HEAD counts, branch/PR graph, base-SHA drift, migration inventory, and CI evidence; no mass cleanup is authorized |
| Commission pending vault / gate lifecycle | [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md), [COMMISSION-PENDING-VAULT-DESIGN-20261124.md](./COMMISSION-PENDING-VAULT-DESIGN-20261124.md), [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) | Issue #79's default-closed preview/snapshot gate controls new commission/payer snapshots: OFF preserves ordinary commercial/currency order creation but persists no commission/TAHAWY snapshot and blocks fulfillment. The 2026-11-24 pending-vault design is historical/superseded for gate-OFF fulfillment; use it only for dated implementation provenance. PR #202 head `d3df939...` has CircleCI failure; a later documentation-only PR #216 run passed on the same source tree, without explaining that earlier failure. Termux #215 is pending. Funded journal posting, reserve release, settlement and payout remain separate unaccepted gates. |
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
- Destination allocation: RESOLVED on 2026-11-24 at 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical. The vertical 20% is split 10% per transaction side and redistributes only between those two vertical trees. The horizontal 20% remains independent. Authoritatively verified absence of an eligible beneficiary goes to Budget Surplus; unverified evidence remains held and is never treated as absence. **Currency-minor V4 pending persistence only** is wired into fulfillment: PR #202 @ `78676ad8df7c482c28b3b10356ffc28fcb71c8d8` persists currency-minor plan/evidence/lines/pending-surplus projections and a commit marker in the atomic fulfillment batch. Although a pure TAHAWY V4 planner exists, migration 0285 explicitly excludes TAHAWY persistence and no V4 TAHAWY writer/schema is integrated; see Issue #209. This is pending-entitlement persistence only; TAHAWY V4 persistence, canonical funded-journal promotion, authoritative funded Budget Surplus posting, exactly-once settlement/reversal and hosted D1 acceptance remain open.
- Customer accounts receive no horizontal commission for links/product suggestions. The customer-side vertical path is the purchasing customer's verified registration ancestry; the customer principal itself is excluded.
- Broad vertical↔horizontal transfer: legacy V3 settlement policy contains cross-mechanism transfer and remains historical only. New V4 pure planners prohibit such transfers; currency-minor V4 pending persistence is integrated, while TAHAWY V4 persistence and funded settlement remain open.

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


## 10. Current engineering checkpoint — 2026-11-28

- **Merged source baseline:** PR #213 merged at `2f249625f9f23fef60143716ea4b9be3fcd91db4`; CircleCI verify passed on that exact merge commit. It includes the default-closed launch gate, same-order activation, V4 currency-minor + exact TAHAWY pending referral persistence and the related append-only guards.
- **Source branch head:** `fix/termux-issue-200-full-suite-20261127` currently points to `d3df93915559d00d66a6c3234142fbe4cba6d1cd`, a child of the PR #213 merge commit. CircleCI currently reports FAILURE on this exact child SHA; root cause is not confirmed from accessible logs.
- **Documentation reconciliation:** PR #201 was closed unmerged. PR #216 transplants its 47 documentation-path changes onto the current source branch; latest exact head `473154f40cf7f726ef2380616557a21420015285` has CircleCI verify SUCCESS. Its verification runs the full configured Bun suite; this later green run is on the same source tree as `d3df939...`, with documentation-only changes.
- **Termux:** Issue #215 remains open for exact SHA `d3df939...`, with no runner result/comment. Do not claim exit code 0. Historical Issues #200 and #203 remain failures on their original SHAs.
- **Policy:** commission is 2.50% gross, buyer 1.25% + seller 1.25%; destinations 50/10/20/20; vertical customer + merchant registration ancestry and horizontal merchant-only transaction route are separate pools; gate remains OFF unless explicitly authorized.
- **Still open:** Termux/device acceptance; populated/hosted D1 migration and replay acceptance; funded Budget Surplus posting; exactly-once settlement/reversal; and payout controls. The earlier `d3df939...` CircleCI failure remains historical and unexplained; later hosted green runs on the same source tree do not explain that failure. V4 duplicate promotion is not required; the journal already contains memo projections and PR #218 is reconciling them.
- No production migration, financial activation, collection, reserve release, settlement, payout, deployment or public release has occurred or is authorized.


## 11. Current engineering checkpoint — 2026-11-29

- **V4 canonical journal reconciliation:** Issue #217 is a read-only, owner-gated one-to-one audit, not a second posting/promotion writer. PR #218 current head `c8de83423a4f359eba8f579f46161e43a5b6947e` adds protection against misclassifying known project/Association source rows when journal source-table and classifier fields are corrupted. Exact-head CircleCI is pending: https://app.circleci.com/workflow/3af04fd4-8ee7-46a4-b219-7b1399ea9200/job/3a715816-c563-4a39-9105-8d1171243dda; previous `dfd19b6...` passed, but does not verify this new commit.
- The audit compares currency-minor V4 lines -> canonical destination lines -> existing journal memos and TAHAWY V4 lines -> canonical pending TAHAWY lines -> existing journal memos. It checks exact journal identities/idempotency, source provenance, held dispositions, plan/commit pool totals and separate vertical/horizontal conservation. It creates no journal entries and changes no financial state.
- PR #218 remains Draft/open/unmerged. The held-line runtime defect was fixed in `dfd19b6...`; subsequent non-referral identity hardening is pending exact-head CI on `c8de834...`.
- **Termux:** Issue #215 remains open against `d3df93915559d00d66a6c3234142fbe4cba6d1cd` with no runner result/comment. Do not claim device exit code 0. Earlier Termux failures remain bound to their own exact SHAs.
- **Other acceptance gates:** populated/hosted D1 migration/replay and any future funded posting, reserve release, settlement, reversal and payout remain separate, unaccepted work. PR #216 remains Draft/open; no merge, production migration, gate activation, collection, settlement, payout, deployment or public release is authorized.
- The earlier 2026-11-28 text describing Issue #217 as a missing pending-to-canonical promotion writer is superseded. The canonical journal already contains memo projections; the safe P0 capability is reconciliation proof, not duplicate economic journal rows.
