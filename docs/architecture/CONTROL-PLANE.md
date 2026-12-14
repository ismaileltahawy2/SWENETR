# SWENETR Architecture Control Plane

**Status:** Owner-governed architecture baseline; this branch contains documentation only  
**Project origin:** 2026-10-01 — ولادة الفكرة واختيار الاسم  
**Last reconciled:** 2026-12-02  
**Scope:** Product architecture, domain authority, approved policy boundaries, dependency order and release controls

**Controlling business-policy source:** [Canonical Policy Baseline](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). This Control Plane translates policy into architecture; it does not supersede or amend that baseline.

## 1. Product vision and operating model

SWENETR (Smart Trade Network) is an AI-operated commerce network connecting customers, merchants and suppliers. It coordinates a sale across eligible merchants when the first merchant cannot fulfill it, preserving the customer's choice and the full route history. The product is a commerce operating system, not merely a storefront or a conventional product catalogue.

The intended system combines a free Store OS/POS foundation, customer and merchant commerce journeys, supplier connectivity, alternative-merchant routing and bounded AI assistance. AI coordinates work; deterministic domain services own commercial facts, identity, inventory, orders, financial records and authorization.

Working identity: “Trade, intelligently connected / Every sale has a route.”

## 2. Non-negotiable principles

1. **Legal route before execution.** Technical feasibility is not legal, regulatory or contractual authorization.
2. **No custody by default.** Do not hold, pool, transfer or control customer/merchant funds without a separately approved and legally supported structure. Prefer licensed payment providers with explicit responsibilities.
3. **Regulatory firewall.** Unapproved stored value, wallet custody, lending, investment, remittance, crypto/mining and other regulated activities remain disabled.
4. **Deterministic money.** AI may explain, classify, reconcile and propose. It must not invent financial facts or directly mutate balances.
5. **Financial isolation.** Direct-sale commission, vertical registration referral, horizontal transaction referral, Merchant Association and future schemes have separate eligibility, pool, evidence, ledger, hold, reversal and settlement rules.
6. **Append-only accountability.** Corrections are new linked records. Historical order, price, currency, commission and approval snapshots are not rewritten.
7. **Fail closed.** Missing, conflicting, stale or unverified evidence blocks the affected action or enters an explicit hold state.
8. **Owner authority.** Material changes to vision, architecture, financial policy, business model, IP disposition, production activation or public release require explicit owner approval.
9. **Bounded AI autonomy.** Agents may suggest, prepare, analyze and test within scoped permissions. Sensitive or irreversible production actions require explicit authorization and verifiable controls.
10. **Free-tools-first.** Prefer free/open-source tools and existing infrastructure. Recurring spend requires necessity, alternatives and owner approval.
11. **No premature publication.** No public launch, production deployment or financial activation before build, design, legal and verification gates and an explicit owner command.
12. **Evidence-based status.** Proposed, owner-approved, documented, implemented, tested, exact-head CI-verified, environment-accepted and production-authorized are distinct states.

## 3. Actors and authority

**Human/business actors:** customer, merchant, supplier, business entity and its authorized members, SWENETR owner/developer, licensed providers and professional reviewers.

**Platform actors:**
- The central AI orchestrator routes bounded work and enforces policy; it is not the financial source of truth.
- Specialist agents support commerce, inventory, routing, support, analysis, audit, compliance research, security and operations.
- Deterministic domain services own identity/authorization, product identity, pricing snapshots, inventory, orders, fulfillment, referrals, commission, ledgers, currency snapshots and audit.
- External adapters isolate payment, messaging, identity, reference-data and other provider contracts.

Read permission does not imply write permission. Approval must bind the exact action, actor, scope, version and evidence digest. Revocation, replay and duplicate-event behavior must be explicit.

## 4. Domain architecture and dependency order

1. **Identity and access:** authentication, contact channels, role assignments, scoped permissions, verification and consent.
2. **Business entities:** merchant/supplier profiles, legal evidence, branches, teams and delegated authority.
3. **Product identity and store:** exact canonical product/specification, merchant listing, listing state, channel identity and immutable currency/pricing snapshot.
4. **Inventory and channels:** stock ownership, reservation, availability, adjustment, Store OS/POS, online, QR/barcode and approved external channels over one product/inventory identity.
5. **Orders and cancellation:** customer/merchant parties, accepted price, quantity, currency, order idempotency, immutable snapshots, full/partial cancellation and append-only adjustment evidence.
6. **Fulfillment and alternative routing:** sequential merchant route, stockout evidence, next-hop referral, bounded reroutes, notifications, route roles and immutable route history.
7. **Commercial policy:** commission basis and payer snapshots, launch gate, destination allocation, referral eligibility, Association and policy versions.
8. **Financial records:** one canonical append-only journal, isolated entitlements, pending holds, Budget Surplus, reversal/compensation, reconciliation and settlement projections.
9. **Experience layer:** customer storefront, merchant workspace, supplier/business journeys, owner control plane, responsive design and Arabic/English localization.
10. **AI orchestration:** bounded specialist agents, persistent tasks, capability registry, approvals, observability, recovery and audit.
11. **Security and operations:** least privilege, abuse prevention, secrets, backup/restore, incident handling, monitoring and environment isolation.
12. **Evolution and expansion:** gated experiments, country-specific legal adapters and separately approved future capabilities.

Downstream layers must not redefine authoritative facts or bypass upstream invariants.

## 5. Current owner-approved commercial baseline

### 5.1 Commission basis and payer responsibility

- Ordinary-sale commission rate: **2.50%**.
- The basis is the merchant-approved product price captured at order time, after any merchant-funded discount, multiplied by the accepted quantity and calculated per order line before summing the order.
- Shipping, taxes, administrative fees and platform-funded discounts are excluded from the commission basis. Commission must not be hidden by inflating the displayed merchant price.
- The payer responsibility is **1.25% buyer + 1.25% seller**. The two payer shares are calculated exactly in TAHAWY precision; do not round the combined commission to a whole minor unit and assign an artificial odd remainder to either payer.
- The payer split and the destination split are independent policy dimensions.
- An auction-specific commission, where separately approved, replaces ordinary-sale commission; it does not stack on top.

### 5.2 Destination allocation and financial isolation

The total commission is allocated as follows:

| Destination | Share of total commission |
|---|---:|
| SWENETR project | 50% |
| Merchant Association | 10% |
| Vertical registration referrals | 20% |
| Horizontal merchant transaction referrals | 20% |

These are allocations of the commission, not extra customer charges and not percentages of gross merchandise value. A missing or ineligible beneficiary in one pool never transfers that pool's value to the other referral pool.

### 5.3 Vertical registration referral

- Vertical referral is registration ancestry, not transaction routing. It has separate customer-registration and merchant-registration sides.
- If both sides have verified eligible paths, allocate 10% of total commission to each side. If only one side has a verified eligible path and the other is authoritatively absent, that side receives the full 20%. If both are authoritatively absent, the full vertical pool goes to vertical Budget Surplus. If either side is unverified, hold the vertical pool; do not infer absence.
- Beneficiaries are the actual verified ancestors on the specific referred account's registration chain, at most one account per level. Siblings, peers and unrelated accounts at the same depth are not beneficiaries.
- **Approved tree weighting is child-double-parent from root to leaf:** 1 level = 1; 2 levels = 1:2; 3 levels = 1:2:4; 4 levels = 1:2:4:8; generally (1:2:4:...:2^{n-1}). Each child receives twice its parent's weight. Compute exact rational shares with integer arithmetic; floor first, then distribute indivisible units by largest fractional remainder, with ties resolved in root-to-leaf order.
- The executing account is excluded from its own registration ancestry reward.
- **Version compatibility:** `registration-tree-v1-child-double-parent` is the active child-double-parent rule (root-to-leaf 1:2:4:8); `registration-tree-v2-parent-double-child` is retained only for historical root-heavy snapshots. PR #218's order writer explicitly snapshots `REGISTRATION_TREE_RULE_V1`; its versioned weighting module retains V2 only as a historical compatibility type. Draft PR #234 carries the comment-only migration 0161 correction on top of exact PR #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3`: branch `arch/registration-tree-v1-parity-20261202` is 3 commits ahead / 0 behind that head, and its aggregate one-file diff changes only migration-header comments; SQL statements, schema, trigger logic and runtime behavior are unchanged. Latest GitHub combined status now reports `ci/circleci: verify` FAILURE for the same exact SHA `b7e8d4b8b1aadb0b83d796d3575c0d2ccca90bc1`, superseding the earlier SUCCESS record; the current target is [CircleCI job](https://app.circleci.com/workflow/c51bdd97-12d3-4243-9e3d-fb7beb71a362/job/6d597a3f-34c7-4af3-a16f-27ed5551f551). Step-level logs were not accessible in this review, so no cause is inferred. The source-comment correction remains isolated; full D1, full-suite, device and integration acceptance are open. This resolves the documented V1/V2 comment contradiction on the follow-up branch, but does not merge it into #218 or integrate #218 into `main`. Preserve historical V2 snapshots without reinterpretation. The 2026-11-07 root-heavy interpretation is superseded by the owner's explicit 2026-11-05 correction; no later owner reversal is recorded.

### 5.4 Horizontal merchant transaction referral

- Horizontal referral is merchant-only stockout/alternative-route referral. Customer product suggestions and registration codes do not create horizontal entitlements.
- A merchant must have at least three prior fulfilled sales of the exact canonical product to qualify as a referring merchant for that product.
- A qualified merchant may earn at most three horizontal entitlements in a stockout cycle. Verified restock closes that cycle; a later stockout begins a new cycle subject to the same exact-product qualification. Prior episodes and consumed entitlements remain immutable.
- Split the horizontal pool equally among eligible referring merchants on the recorded route. Exclude the merchant that executes/fulfills the order and exclude the customer.
- Preserve the exact ordered route and participant roles. Do not let the original merchant rewrite the route after referral begins. The source policy limits reroutes to three; after the final permitted referral, remove the affected product from that merchant's board and notify the relevant merchant.
- If no eligible horizontal claimant exists, route the horizontal share to horizontal Budget Surplus. It never transfers to vertical referral. Unverified evidence is held rather than treated as confirmed absence.

### 5.5 Merchant Association

- Association is a distinct merchant incentive subsystem, not a referral channel, wallet, spendable coin or substitute for TAHAWY.
- Its current pool is 10% of total commission. Eligibility requires the exact canonical product/specification, an active Association member and listing, and the required completed-sale evidence. Count distinct eligible merchants, not duplicate listings.
- Exclude the selling merchant. A buyer who independently qualifies as a merchant may remain eligible; buyer status alone is not an exclusion.
- If no entitled merchant exists, route the confirmed unallocated Association amount to its own Budget Surplus handling. Unverified eligibility remains held. Indivisible minor-unit remainders are accounted for explicitly.
- Association eligibility and value do not cross-transfer into vertical or horizontal referral pools.

### 5.6 Commission launch gate and same-order activation

- The protected launch gate defaults OFF. OFF permits ordinary order placement and merchant acceptance using the immutable commercial snapshot, but creates no commission-specific snapshot or pending commission entitlement and blocks fulfillment.
- Full and partial cancellation remain available while OFF. Partial cancellation is an append-only commercial adjustment; it does not rewrite the original accepted price/quantity snapshot and carries no commission delta while no commission snapshot exists.
- When explicitly opened by the owner, the next authorized fulfillment attempt activates the **same accepted order in place**, deriving commission from the original merchant-approved price and remaining quantity after validating the adjustment chain. Do not create a replacement order, change the order ID/idempotency key or re-reserve stock.
- Gate opening is not authorization to collect money, settle, release reserves, pay beneficiaries, deploy, or publish.
- **Schema-encoding note:** the PR #218 line includes migration 0316 because its preceding schema made `commission_basis_minor` NOT NULL. It uses `0` as a no-commission-snapshot sentinel while OFF; merchant gross remains in immutable `total_minor`. The order writer also stores baseline V1 referral versions required by the same-order activation guard; these are not commission amount/payer/rate/destination snapshots. PR #202's divergent line uses `NULL` in its order writer and launch-gate triggers. Treat these as different branch schema contracts; do not cherry-pick the sentinel implementation without reconciling schema, migrations, triggers and activation logic together.

### 5.7 TAHAWY and currency

- 100,000,000 TAHAWY units represent one smallest live-currency minor unit. TAHAWY is an exact precision representation for accounting calculations, not a separately spendable currency, customer wallet or tradable coin.
- Use integer/BigInt arithmetic and canonical decimal strings for exact values. No floating-point money.
- Currency definitions, precision and order snapshots are immutable and versioned. Product repricing affects future orders only.
- FX is display-only for foreign-product price presentation; it must not re-denominate commission or become a commission-reporting conversion. Use the approved reference direction and timestamp evidence.

## 6. Financial truth and ledger topology

The canonical append-only commission journal is the single financial source of truth. Pending-vault rows, V3/V4 referral plans, destination projections, dashboard groupings and reconciliation results are evidence or read models unless an explicitly approved design says otherwise.

One economic event must not be posted twice through parallel “canonical” writers. V4 reconciliation is read-only: it proves one-to-one correspondence between immutable projections and existing journal memo rows; it must not insert duplicate journal entries or fund entitlements.

Keep separate dimensions for project, Association, vertical referral, horizontal referral, agency/future schemes, Budget Surplus, and TAHAWY/source-currency evidence. Every financial writer must define atomicity, idempotency, concurrency, immutability, reversal/compensation, reconciliation and audit identity before implementation.

### 6.1 Registration-weighting version trace — source audit 2026-12-02

- Order creation in `src/lib/api/order.functions.ts` writes `REGISTRATION_TREE_RULE_V1` into the immutable `orders.referral_tree_rule_version` snapshot. Snapshotless same-order activation and fulfillment/replay in `src/lib/api/order-fulfillment.functions.ts` read that saved version; the active V4 write branch rejects anything other than V1.
- Fulfillment builds one evidence object with the saved order version and passes it to both currency destination planning and the TAHAWY planner. The pending TAHAWY vault input persists `tahawyTreeWeightingRuleVersion`.
- Migration `0290_pending_tahawy_commission_ledger.sql` directly guards the order-to-vault boundary: the order's `referral_tree_rule_version` must equal the new vault's `tahawy_tree_weighting_rule_version`; the immutable payload fields and TAHAWY plan must carry the same version. Pending TAHAWY lines and their commit are then required to match that vault version.
- V4 currency migration `0285_referral_v4_pending_currency_plans.sql` and V4 TAHAWY migration `0308_referral_v4_pending_tahawy_plans.sql` intentionally constrain new V4 plans to V1, bind them to the exact fulfilled pending vault and existing source commits, reconcile line-level pool totals, and make plans/lines/commits append-only. The vault-held event is blocked until both V4 unit-domain commits exist.
- This establishes source-level version propagation and database guard coverage on the inspected PR #218 lineage; it is **not** evidence that the full D1 migration chain or current device/integration gates pass. A dedicated negative SQLite regression was added in Draft PR #236 (`test/referral-tree-order-vault-version-guard-20261202` @ `427c58bb07e5094585ec3641f7ffe33d8ff103d1`): a V2 order cannot receive a V1 pending TAHAWY vault, and the test asserts that no vault row is inserted. The exact-head `ci/circleci: verify` check is SUCCESS; PR #236 is 1 commit ahead / 0 behind exact PR #218 head and currently reports mergeable=true. This closes the previously identified source-test gap at the branch level, but the PR remains unmerged/draft and its result must not be transferred to other heads.

## 7. Cross-artifact propagation

Every material owner-approved decision is propagated in one bounded work package, using the [Canonical Policy Baseline](../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) as the sole current business-policy authority and the [Policy-to-Architecture Traceability](../SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md) as its implementation mapping, to:
1. Knowledge Base index and decision record;
2. architecture and domain contracts;
3. Master Plan and dependency graph;
4. roadmap and release gates;
5. business model and financial flows;
6. IP ownership/licensing register;
7. append-only changelog and supersession links;
8. customer, merchant, supplier, business and owner UI journeys;
9. APIs, events, schemas and migration contracts;
10. tests, runbooks and exact verification evidence.

Until automated synchronization is implemented and verified, the work package must carry a human-checked impact matrix. Historical/superseded records remain preserved and clearly marked; they are not active policy.

## 8. Change lifecycle and approval boundary

Idea → impact analysis → proposed decision → explicit owner approval → versioned decision record → cross-artifact propagation → dependency-ordered implementation → source tests → exact-head CI/device/hosted verification → separate release authorization.

Only the owner approves material architecture, business model, financial policy, IP or release changes. A design decision is not implementation; a passing test is not legal approval; a merged PR is not deployment or public launch.

## 9. Evidence vocabulary

| State | Required evidence |
|---|---|
| Proposed | Described only; no approval claimed |
| Owner-approved | Explicit owner decision with date and scope |
| Documented | Present in the canonical record |
| Implemented | Source/schema/UI change on an exact commit |
| Tested | Relevant test actually executed with result |
| CI-verified | Named CI check successful on that exact commit |
| Device/environment-accepted | Required real device or isolated environment run verified |
| Production-authorized | Separate legal, operational and explicit owner release gates passed |

Never infer a later state from an earlier one. Green CI on one branch does not certify another branch.

## 10. Current exclusions and open boundaries

- The repository README states that full application source migration from the current Higgsfield project is incomplete. This repository is not declared deployable.
- No production migration, real-money collection, custody, payout, reserve release, settlement, production deployment or public launch is authorized by this document.
- The gate remains closed unless separately changed by the owner through protected configuration and approved operating procedure.
- AI Evolution, customer AI purchasing, Buy Anywhere, C2C, digital-currency/mining concepts, regulated products and country expansion remain gated future capabilities.
- Legal research is a prerequisite for design/activation, not legal advice or regulatory approval.

## 11. Official chronology

The official first event remains **2026-10-01 — ولادة الفكرة واختيار الاسم**. Later milestones do not replace this origin.

## 12. Architecture closeout queue

1. Preserve this control plane as the cross-domain authority and keep owner decisions linked from the Knowledge Base.
2. Reconcile all active source and migration contracts against the domain map; maintain a separate implementation/evidence state per branch and commit. The Knowledge Base index is the evidence ledger; never copy stale PR-body summaries over exact-head repository evidence.
3. Preserve active V1 child-double-parent weighting and historical V2 snapshots exactly; verify order → allocation → reward/settlement version equality without rewriting historical records. PR #234 provides a comment-only migration 0161 correction on a branch based exactly on PR #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3` (3 ahead / 0 behind). The correction is committed as `b7e8d4b8b1aadb0b83d796d3575c0d2ccca90bc1`; latest `ci/circleci: verify` status for that exact head is FAILURE; keep the PR #234 follow-up separate until its failure is diagnosed and checks/review pass, then reconcile the #218/#202 dependency graph and verify the full order → allocation → reward/settlement chain before integration.
4. Finish source migration and platform binding parity before any deployability claim.
5. Close Worker/D1, security, privacy, backup/restore, legal/provider and device acceptance gates.
6. Map the approved domain contracts to customer, merchant, supplier/business and owner experiences before design sign-off.
7. Keep all financial execution and public release disabled until separate owner authorization.
