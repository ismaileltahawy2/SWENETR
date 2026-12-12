# Archived historical canonical-policy snapshot — PR #202

> **Historical source only — not active policy authority.** This is the exact baseline document content from the PR #202 source branch `fix/termux-issue-200-full-suite-20261127` at its preserved head. It is retained to prevent loss of the original review decisions and source-routing evidence. It contains clauses later superseded by the PR #218 baseline, the 2026-11-28 shared-payer/gate amendments, Issue #209, and the 2026-12-04 integration reconciliation. For all current new-write behavior, use `../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md` and the active owner decisions it incorporates.

Do not copy old payer, Association eligibility, gate-state, or referral-pool rules from this archive into active code. Historical transactions remain governed by their immutable stored snapshots and version identifiers.

---
# SWENETR — Canonical Current Policy Baseline
**Effective policy review:** 2026-11-27  
**Authority:** Latest explicit owner clarifications, reconciled against the current V4 source contracts  
**Applies to:** New policy decisions, new architecture, new writes, new tests, UI journeys and future implementation  
**Status:** Current canonical policy register. Implementation status is stated separately and is not implied by policy approval.

> **Controlling rule:** This document is the sole current business-policy reference for the domains listed below. Earlier policy drafts, superseded amendments, dated audits and implementation checkpoints are historical evidence only. They must not be used as authority for new architecture, new writes, new UI behavior or new acceptance criteria. Historical database rows and versioned snapshots remain immutable and are interpreted only under their own recorded versions.

## 1. Authority and versioning

Precedence for new work:
1. Latest explicit owner decision recorded in this document or a newer dated owner-approved amendment.
2. This canonical policy baseline.
3. Versioned implementation contracts and tests, which may verify policy but cannot change it.
4. Historical policy documents and dated technical audits, for provenance and compatibility analysis only.

A source-code constant, migration label, old test fixture, commit message, assistant-authored summary or document modification date does not independently establish owner approval. When an implementation artifact conflicts with this baseline, block the affected new-write path and reconcile it; do not silently choose one side.

Policy versions are immutable. A new policy requires a new version identifier and coordinated updates to source, database constraints, snapshots, tests, UI and read models. Do not rename or reinterpret historical version identifiers, migrations, orders, allocations, reserves, evidence or ledger rows.

## 2. Ordinary-sale commission and payer responsibility

- Ordinary-sale commission rate: **2.50% of immutable merchant gross sale value**, not profit.
- The former 1.00% policy is superseded for current/new qualifying business. No 1.00% calculation, approval, UI rule or new-write path is authoritative.
- For new ordinary-sale orders under the active shared-payer policy, buyer responsibility is **1.25% of gross** and seller responsibility is **1.25% of gross**. Neither party bears the other's share.
- Merchant-listed gross remains unchanged. Buyer payable is gross plus the buyer's own commission share; seller net is gross less the seller's own commission share. The commission is separately disclosed and is not silently embedded in the merchant-listed price.
- Calculate payer amounts using exact TAHAWY integer arithmetic and immutable order snapshots. Do not round a payer's share up to a whole piastre/cent or treat a whole minor currency unit as a gift from either payer.
- Historical buyer-pays-full-2.50% snapshots remain historical and immutable. They are not the payer rule for new orders.
- Auction commission replaces ordinary-sale commission; it is not added on top of it.


## 2A. Protected commission launch gate — default closed

- Commission preview and commission/payer snapshot creation are disabled by default. A missing, invalid, unavailable or non-exact protected server setting is OFF; only the exact owner-authorized protected Worker value `SWENETR_COMMISSION_LAUNCH_ENABLED=true` opens the gate.
- While OFF, ordinary order placement and its commercial/currency snapshots remain available, but the buyer-facing commission preview is hidden and no commission policy/rate/payer/split/amount snapshot is persisted. Set `commission_snapshot_required=0`; store `commission_basis_minor=0` only as the database sentinel required by migration 0028's NOT NULL column (it is not a commission basis or snapshot), and retain the V1 referral-tree/distribution identifiers solely as same-order activation provenance; commission destination/policy/rate/payer/split/amount and TAHAWY payer snapshot fields remain NULL.
- The server/API is authoritative. The client-observed launch state is only a stale-page signal and must match the protected server state for a new submission. Resolve an already-committed idempotent retry before comparing that state.
- When ON by explicit owner-authorized protected configuration, use the current 2.50% gross commission and exact 1.25% buyer / 1.25% seller TAHAWY payer snapshots. Do not restore the superseded 1.00% rate or integer-minor 13/12 payer approximation.
- Snapshotless pre-launch orders remain blocked from fulfillment by the existing fulfillment guard. Do not weaken that guard or add a bypass. Implementation must ship with the gate OFF; documentation or code changes do not authorize enabling it, collection, settlement, payout or deployment.

## 3. Destination allocation of the total commission

The following percentages are percentages of the **total 2.50% commission amount**, not percentages of gross sale value:

| Destination | Share of total commission | Equivalent share of gross sale |
|---|---:|---:|
| SWENETR project | 50% | 1.25% |
| Merchant Association | 10% | 0.25% |
| Horizontal merchant transaction referral | 20% | 0.50% |
| Vertical registration-referral trees of the two transaction sides | 20% | 0.50% |
| **Total** | **100%** | **2.50%** |

Payer responsibility (buyer 1.25% / seller 1.25%) and destination allocation (50/10/20/20) are separate accounting axes. They must reconcile to one commission source without duplicate charging or duplicate crediting. The project's 50% share is controlled by the project owner/developer, who may use, convert or replace that project share independently; TAHAWY and SWENETR denomination restrictions do not constrain the owner's project-share allocation. This does not authorize conversion of customer/merchant balances or TAHAWY.

## 4. Vertical registration-referral mechanism — 20%

- The vertical mechanism has an independent **20%** commission pool.
- Divide it initially into two equal transaction-side paths: **10% for the merchant side and 10% for the customer side**.
- The two vertical sides may resolve availability only within the vertical mechanism. If one side is authoritatively verified absent and the other side has eligible verified recipients, the remaining eligible vertical side may receive the full vertical 20%. If both sides are verified absent, the vertical pool goes to Budget Surplus.
- Unverified or incomplete evidence is not absence. Hold the affected vertical pool for review; do not transfer it to another mechanism or call it surplus merely because evidence is incomplete.
- Use only the actual, verified registration ancestry of the relevant transaction-side account. The executing account/principal is excluded. At most one direct ancestor on the actual chain participates at each depth; siblings, cousins and unrelated accounts do not.
- New-order weighting is **root-to-leaf 1:2:4:8:...**: each next ancestor closer to the referred account has twice the preceding ancestor's weight. Normalize across the complete verified eligible chain and apportion deterministically with exact integer arithmetic.
- The vertical tree is not a horizontal transaction route. Do not apply tree weighting to horizontal merchants.
- Customer participation in the vertical registration ancestry does not create a customer horizontal entitlement. Customers do not earn horizontal commission for sharing product links, recommending products or suggesting items.

## 5. Horizontal merchant transaction-referral mechanism — 20%

- The horizontal mechanism has its own independent **20%** commission pool. It is merchant-only and tied to the actual order-bound stockout/reroute journey.
- Eligible prior/referring merchants on the verified route share equally. The final merchant executing/fulfilling the sale is excluded. The buyer/customer is not a horizontal beneficiary.
- Preserve the full ordered route, hop/participant roles and order-bound fulfillment evidence. Do not infer a route from product similarity, attempt counters, timestamps, referral codes or unrelated route rows.
- The established eligibility rules remain: at least three qualifying completed sales of the exact same canonical product before a merchant earns horizontal referral entitlement; after stockout, a merchant may consume at most three further horizontal entitlements for that product/stockout episode until restock restores eligibility. Enforce the approved maximum reroute count and restock notifications.
- **If no eligible horizontal merchant exists, the entire unearned horizontal amount goes to the separate Budget Surplus ledger. It must never be transferred to the vertical pool.**
- Unverified route/eligibility evidence is held; it is not treated as verified absence.

## 6. Non-transfer boundary between mechanisms

Vertical and horizontal are independent mechanisms and independent source pools. There is **no cross-mechanism transfer in either direction**.

- Missing horizontal entitlement → horizontal amount to Budget Surplus, never to vertical.
- Missing vertical entitlement → resolve only within the two vertical transaction-side paths; if neither side has eligible verified recipients, vertical amount to Budget Surplus, never to horizontal.
- Unverified evidence → held under the relevant mechanism, not reallocated and not mislabeled as absent.
- V4 is the current policy model for new independent-pool planning. V3/V2 transfer behavior is historical compatibility only and must not be invoked for new-policy allocations.

## 7. Merchant Association — 10%

- Association receives 10% of the total commission.
- Eligibility requires exact verified canonical product identity/specification matching and the existing qualifying merchant rules, including at least three confirmed completed sales of that exact product/specification.
- Exclude the selling merchant and duplicate listings belonging to the same merchant. Stockout/ineligible/unverified product identity does not create an Association reward.
- If no eligible Association beneficiary exists, its unearned amount goes to Budget Surplus. Equal-share indivisible minor-unit remainder is separately identified and conserved; it is not silently assigned to a selected merchant.

## 8. Budget Surplus

- Budget Surplus is a distinct, owner-controlled accounting destination, separate from the project's 50% commission share, user wallets, TAHAWY balances and operating budget.
- It receives amounts proven unearned because the relevant mechanism has no eligible beneficiary, and genuine indivisible allocation remainders under the applicable policy.
- Record each disposition atomically, idempotently and append-only with source allocation, component/mechanism, amount, transaction currency/precision, reason, policy version and evidence reference.
- Do not move an amount between vertical and horizontal pools to avoid a surplus disposition.
- Do not treat missing/unverified evidence as proof of non-entitlement.
- Payer-split arithmetic is exact in TAHAWY; neither buyer nor seller donates a whole minor currency unit through rounding. Do not confuse that payer rule with legitimate unearned component amounts or fractional allocation remainders that belong to Budget Surplus.

## 9. TAHAWY and financial precision

- **100,000,000 TAHAWY = one smallest unit of the relevant live transaction currency** (for example, one piastre or one cent).
- TAHAWY is the exact internal precision unit for calculations and allocation; it is not a separate spendable currency, not a parallel commission ledger and not directly payable.
- Preserve source currency, currency-definition version and precision with every TAHAWY amount. Never add unlike currency contexts or use FX to value TAHAWY as a standalone currency.
- Use BigInt in application arithmetic and exact decimal-string persistence where SQLite integer limits require it. Do not use floating-point arithmetic for money.
- The canonical financial journal remains the existing append-only commission ledger; do not create a parallel commission ledger.
- Any future SWENETR denomination/mining or live-currency conversion remains deferred and disabled pending separate explicit policy, legal and technical approval.

## 10. Currency and FX boundaries

- EGP is ISO 4217 numeric code **818**, with **two minor-unit decimal places**. This owner-approved definition does not itself activate a production currency-registry row or foreign-currency commerce.
- Current order/commission financial writes remain restricted to currencies with an approved, active, versioned registry definition and matching precision. Do not infer accounting precision from display formatting metadata.
- The initial free/public-data source selected for indicative USD↔EGP product-display conversion is the Central Bank of Egypt; any source replacement must be evidence-backed, free/appropriately licensed and versioned. This is not an approval for FX settlement or reporting conversion.
- FX is for indicative foreign-product price display only. It is not used in commission calculation, commission reporting, TAHAWY, reserves, Budget Surplus, settlement or payout.
- Display conversion must be clearly indicative and source/freshness-bound; it must never mutate the merchant's listed currency or order snapshot.

## 11. Orders, snapshots, cancellation and reversals

- Order gross, unit price, quantity, currency, currency precision/version and applicable policy versions are immutable snapshots. Commission basis, payer split and commission/TAHAWY fields are snapshotted only when the protected commission launch gate is explicitly ON; while OFF, preserve ordinary commercial/currency snapshots and persist no commission snapshot. Later product-price, currency or policy changes apply only to new orders.
- Partial cancellation is available to both merchant and customer under distinct role permissions and limits. Record each cancellation as a separate append-only event/delta; never rewrite the original order, price, quantity, commission or payer snapshots.
- Update remaining quantity, inventory, commission effect and cancellation evidence atomically and idempotently. Cumulative cancellation cannot exceed the original quantity/amount; repeated or concurrent requests cannot apply the same delta twice.
- Refunds, returns and reversals use append-only compensating evidence/ledger entries. Never delete or rewrite the original financial fact.

## 12. Historical archive and compatibility

The following are historical-only for new policy and architecture. Preserve them for audit, migration replay and interpretation of records carrying their original version; do not use them to derive new behavior:

- Former 1.00% commission rate and 1% approval/calculation paths.
- Former buyer-pays-full-2.50% payer policy (historical v4 snapshots only).
- Legacy identifiers such as `commission-split-v2-50-20-20-10` are not semantic authority by name alone. Interpret historical rows from their immutable component columns and recorded policy versions. New orders use the explicit destination version `commission-destination-v2-project50-association10-horizontal20-vertical20` and the 50% project / 10% Association / 20% horizontal / 20% vertical semantics above.
- V2/V3 broad-mechanism or sole-available-mechanism transfer behavior between vertical and horizontal.
- Former 4:2:1 registration-tree weighting. New-order weighting is 1:2:4:8:... root-to-leaf.
- Old draft customer horizontal/link/product-suggestion reward concepts.
- Old SWENETR fixed-denomination proposals and any TAHAWY↔SWENETR/live-currency conversion proposals not separately approved.

Do not delete historical migrations or rewrite historical rows to make them look current. Archive documentation by marking it HISTORICAL / NOT POLICY AUTHORITY and linking it to this baseline. New architecture, source writers, UI and tests must consume only the current policy version.

## 13. Current new-order architecture routing

At the reviewed source snapshot, the new-order path is versioned separately from historical replay:

- `src/lib/api/order.functions.ts` snapshots `REFERRAL_DISTRIBUTION_POLICY_V2`, `COMMISSION_DESTINATION_POLICY_V2` and `REGISTRATION_TREE_RULE_V1` for new orders.
- `commission-destination-allocation-v2.ts` builds the 50/10/20/20 all-destination plan, with independent vertical and horizontal source pools.
- `order-fulfillment.functions.ts` builds and validates the pending destination plan, then calls `buildCommissionReferralV4PendingPlan` for the V4 independent referral evidence plan.
- `referral-v4-settlement-plan.ts` is the current new-policy referral planner. Its `poolTransfers` is empty by contract; it sends a verified-absent mechanism's own amount to Budget Surplus and holds unverified evidence.
- The V3 enrollment/replay readers and V3 settlement planner remain in the repository for exact historical V3 records. They must not be selected for new allocations. V3 evidence types/loaders may still be used as source-bound evidence adapters for V4; that reuse does not activate V3 transfer policy.
- `referral-channel-allocation.ts` contains legacy V1/V3 cross-mechanism transfer helpers. Those helpers and their labels are compatibility artifacts, not authority for new writes. The independent V2 distribution path and V4 destination/referral planners govern new orders.

This routing description is source inspection, not a claim that funded settlement, TAHAWY V4 persistence, payout or production activation is complete.

## 14. Implementation and activation status at the reviewed source snapshot


Reviewed source snapshot: `d2c9534158b256efd161d23aa84d41c05bc02a0c` on PR #169.

- The pure V4 referral planner and regression tests model independent vertical/horizontal pools, within-vertical side resolution, Budget Surplus dispositions, unverified holds, principal exclusion and root-to-leaf 1:2:4:8:... weighting.
- The destination-allocation V2 pure planner models the 50/10/20/20 destinations.
- Pending-vault and V4 persistence work is staged as unfunded evidence/planning. The V4 writer builds a deterministic statement batch; this does not establish completed funded settlement/promotion or payout.
- TAHAWY destination persistence, all-destination posting/reconciliation, exactly-once promotion and owner-only funded Budget Surplus operations remain separate implementation/acceptance gates.
- This remains a pre-launch build with no actual completed business transactions. Do not manufacture historical orders, receivables or restatement entries; the superseded 1% policy is corrected in design/source for the 2.50% launch policy.
- No production/shared D1 migration, live collection, payout, reserve release, funded settlement or public deployment is authorized or claimed by this policy document.
- Test status must always be reported against the exact SHA, command and environment. A policy document is not test evidence.

## 15. Required change-control rule

Any owner-approved policy change must update this baseline (or a newer successor), its policy/version registry, source/schema contracts, migration tests, domain/API writers, read models, UI journeys, business model and roadmap together. Old versions move to the historical archive and remain available only for compatibility/audit. A conflicting historical document must never outrank this baseline merely because source code or a test still references it.


## 16. Exact source-branch verification refresh — 2026-11-27

The source references in Sections 13–14 above identify the original PR #169 policy baseline and must not be mistaken for the latest corrective source head. The following exact-head evidence supersedes earlier source-head/status references for the named branches only:

- **PR #202 — full-suite corrective source:** branch `fix/termux-issue-200-full-suite-20261127`, exact head `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`. GitHub reports `ci/circleci: verify = success` on this exact SHA: https://app.circleci.com/workflow/50739665-b0ef-481b-a5a5-b535266f3815/job/3cc86cdb-94c4-46ab-a563-9727c0afb82d. This is hosted CI evidence only; it is not a Termux device-run result and does not establish production D1 acceptance.
- **PR #204 — storefront exact payer display:** branch `fix/tahawy-payer-ui-exact-display-20261127`, exact head `e14beeb98911c1ad6f4c9db848be0711d0024eb4`. GitHub reports `ci/circleci: verify = success` on this exact SHA: https://app.circleci.com/workflow/a7e61dce-1036-4b36-90af-1c22e581ed1e/job/d77cf13d-7c44-4830-bd06-db0557309813. This does not prove browser/Worker/D1 production acceptance.
- **PR #201 — this documentation branch:** current head at this refresh `dd45623b9e0e02394386c6e9b1d790dd77da2bed` passed CircleCI `ci/circleci: verify` on that exact SHA: https://app.circleci.com/workflow/70cdb4ca-97ac-4d18-a545-f4426155e250/job/dacf07f0-a0b5-4f1f-bf23-af6b8abbe7fd. Any later documentation commit requires its own exact-head verification.
- **Termux Issue #200:** preserve the original result (exit 1; 1,667 passed / 360 failed) on original source SHA `d2c9534158b256efd161d23aa84d41c05bc02a0c`. PR #202 CircleCI success must not overwrite or be described as a successful rerun of that device suite.
- **Termux Issue #203:** completed on PR #202 SHA `0f707a9ee2a77f81ca0b6e468627402a981b45e3` with exit 1 (1,663 passed / 364 failed). This result is immutable for that SHA.
- **Termux Issue #206:** open exact-SHA rerun targeting PR #202 head `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`. No device result is present yet; acceptance remains blocked until its runner reports exit 0 and complete output.

The source changes remain on separate PRs. This documentation refresh does not merge them, apply migrations to shared/production D1, activate commission collection or settlement, release reserves, pay beneficiaries, deploy, or publish the platform.

## 17. Protected commission launch-gate reconciliation — 2026-11-28

Issue #79 remains the controlling owner-approved launch-timing decision. It requires the commission preview and all commission/payer snapshots to remain absent while the protected server gate is missing, invalid or OFF, while ordinary order placement and commercial/currency snapshots remain available. Snapshotless pre-launch orders remain unfulfillable under the existing guard.

A source check of PR #202 exact head `78676ad8df7c482c28b3b10356ffc28fcb71c8d8` found `commissionSnapshotRequired = 1` in `src/lib/api/order.functions.ts`; migration `0296_exact_tahawy_payer_order_snapshots.sql` also requires a complete exact payer snapshot for every new idempotent insert. Therefore PR #202's exact TAHAWY integration is not yet compliant with Issue #79's default-closed gate, notwithstanding its CircleCI success. PR #204 repeats/extends this conflict in the storefront/API and is explicitly blocked by Issue #207. The code and migration conflict must be corrected on a forward-only basis; do not edit historical migrations or infer that CI success establishes policy compliance.

No gate enablement, production migration, collection, funded settlement, payout, deployment or public release is authorized.


## 18. Current integrated source and acceptance checkpoint — 2026-11-28 (supersedes Sections 14, 16 and 17 source-status claims)

The policy clauses above remain authoritative. This section supersedes the older implementation/source-status statements in Sections 14, 16 and 17; those entries are retained as historical evidence and must not be read as the current source state.

- PR #213 was merged on 2026-11-28. Exact merge commit: `2f249625f9f23fef60143716ea4b9be3fcd91db4`. CircleCI `ci/circleci: verify` is SUCCESS on that exact merge commit: https://app.circleci.com/workflow/59e8d49a-5c48-4c31-8a98-447df01453bf/job/620a519d-92b3-47f1-82e0-f3783a86fe6d.
- The merged source includes the default-OFF commission preview/snapshot gate; forward-only migrations 0302/0303; same-order in-place activation with migrations 0305/0307; V4 currency-minor and exact TAHAWY referral pending persistence with migration 0308; independent 20% vertical and 20% horizontal pools; buyer/seller principal exclusion; and replay/partial-cancellation evidence guards. While the gate is OFF, ordinary order placement/merchant acceptance continue without commission/payer/TAHAWY snapshots, and snapshotless orders cannot be fulfilled. This is source integration plus hosted CI evidence, not production D1 acceptance or funded settlement.
- The branch `fix/termux-issue-200-full-suite-20261127` currently points to `d3df93915559d00d66a6c3234142fbe4cba6d1cd`, whose parent is the PR #213 merge commit. The restored TAHAWY payer UI contract test is present in the child commit.
- The earlier CircleCI run on source/test head `d3df93915559d00d66a6c3234142fbe4cba6d1cd` recorded FAILURE (run ID `6017a4de-6401-4f6f-8979-fc49e84645ed`); the accessible status did not expose a verified root cause. Preserve that result as historical evidence for that exact SHA.
- PR #216 (`docs/launch-gate-reconciled-on-20261128`) carries the 47 documentation-path reconciliation changes on top of the same source tree. Its latest exact head `473154f40cf7f726ef2380616557a21420015285` has CircleCI SUCCESS: https://app.circleci.com/workflow/733310c3-5310-4274-b99a-d36844a88f99/job/06e09952-2b2e-4394-ae7b-0118540c7a0a. The PR changes documentation paths only; the configured `verify` job runs `bun run test` unconditionally plus UI/adaptation checks, lint, typecheck, local D1 migration/rollback/backup-restore checks, Worker/security/currency runtime checks and production build. This later exact-head run is green on the integrated source tree; it does not explain the earlier failure or constitute Termux/device or hosted-production-D1 acceptance.
- Termux Issue #215 remains open against exact SHA `d3df939...` and has no runner comment/result. No Termux exit code 0 is claimed. Historical Issue #200 (1,667 passed / 360 failed on `d2c953...`) and Issue #203 (1,663 passed / 364 failed on `0f707a9...`) remain immutable results for their respective SHAs.
- Issue #207's default-closed gate source correction and Issue #209's V4 TAHAWY persistence gap are represented in merged PR #213 source. Keep their acceptance status distinct from source integration; verify their remaining exact-head/device and hosted-D1 requirements before closing either issue.
- PR #201 was closed unmerged. Its documentation work was transplanted onto the current source branch through PR #216; do not report PR #201 as merged.
- Keep the protected gate OFF. No production migration, live collection, funded posting, reserve release, settlement, payout, deployment or public release is authorized or claimed.
