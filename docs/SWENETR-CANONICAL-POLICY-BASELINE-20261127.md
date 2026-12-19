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
- Calculate payer amounts using exact TAHAWY integer arithmetic and immutable order snapshots: each side's ordinary-sale share is gross minor units × 1,250,000 TAHAWY; total commission is gross minor units × 2,500,000 TAHAWY. The exact TAHAWY split is the financial source of truth. Any whole-minor-unit payable/net values retained for historical compatibility or deterministic projection must not reassign a rounded remainder to either payer, replace the equal TAHAWY liabilities, or feed new entitlement or payer-debit calculations. Do not round a payer's share up to a whole piastre/cent or treat a whole minor currency unit as a gift from either payer.
- Historical buyer-pays-full-2.50% snapshots remain historical and immutable. They are not the payer rule for new orders.
- Auction commission replaces ordinary-sale commission; it is not added on top of it.


## 2A. Protected commission launch gate — default closed

- Commission preview and commission/payer snapshot creation are disabled by default. A missing, invalid, unavailable or non-exact protected server setting is OFF; only the exact owner-authorized protected Worker value `SWENETR_COMMISSION_LAUNCH_ENABLED=true` opens the gate.
- While OFF, ordinary order placement and merchant acceptance plus their commercial/currency snapshots remain available, but the buyer-facing commission preview is hidden and no commission policy/rate/payer/split/amount snapshot is persisted. Set `commission_snapshot_required=0`. The current database guard uses `commission_basis_minor=0` as a storage sentinel only—not merchant gross, a commission basis, fee or entitlement—and requires the exact V1 registration-tree/V1 referral-distribution identifiers as the closed-state pre-activation condition. The in-place activation compare-and-set verifies those values, retains registration-tree V1 and advances referral distribution plus destination policy to V2. Commission destination/policy/rate/payer/split/amount and TAHAWY payer snapshot fields remain NULL. Snapshotless orders cannot be fulfilled while the gate remains OFF.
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
- Eligibility requires an exact verified canonical product identity/specification and an active Association membership for the candidate merchant. The qualifying listing must be active, non-deleted and in stock; the merchant must have at least three fulfilled sales of that exact canonical product/specification.
- Exclude both transaction principals from rewards for the same order: the executing seller/merchant and the authenticated buyer/customer. A buyer who independently qualifies as an Association merchant remains excluded for that transaction, but may qualify on a different transaction where they are not a principal. This Issue #209 rule supersedes the older buyer-eligibility exception in historical text. Collapse duplicate listings to one candidate per merchant. Missing/unverified canonical identity is held; no canonical product, no qualifying candidate after principal exclusion, inactive membership, inactive/deleted listing, zero stock or unmet fulfilled-sales threshold produces no Association beneficiary. Verified absence routes only the Association's own 10% component to Budget Surplus.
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

## 11A. Guest checkout and later account linking — owner decision 2026-12-09

- Guest checkout remains available; creating a guest order does not require the buyer to create an account first.
- A guest order may be linked to a customer account later only after the account holder proves ownership of the phone number or email address recorded immutably on that exact order.
- The proof must use a secure, one-time verification challenge delivered to the recorded contact method. The user must be authenticated as a customer account when requesting and completing the link. Merely knowing an order ID, entering a contact value, signing up with a matching name, or contacting the merchant is not proof of ownership.
- The challenge is bound to one order, one customer account, one recorded contact type/digest and a short expiry; it is single-use, rate-limited and attempt-bounded. A consumed/expired/exhausted challenge cannot be reused or support another link.
- Successful linking is a one-way `customer_user_id: NULL -> authenticated customer ID` transition backed by immutable append-only verification evidence. Existing customer identity cannot be replaced, and order price, quantity, contact snapshots, commission snapshots and financial evidence are not rewritten.
- If the protected delivery provider or HMAC secret is unavailable, issuance/verification fails closed and no identity link is made. Do not reveal whether an order is eligible through public responses or logs.
- This decision authorizes the guest checkout + verified later-linking path only. It does not authorize production OTP delivery, deployment, financial activation or any change to the immutable order/commission rules above.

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

## 13. Current new-order architecture routing — integration review 2026-12-03

The business rules in Sections 1–12 remain the policy authority. The current integration branch is PR #218, not the older PR #169 or #202 snapshots. The following is a source-routing map, not an assertion that all downstream financial operations are accepted.

- Order placement and immutable order snapshots: `src/lib/api/order.functions.ts`. The current integration uses the default-closed commission gate and same-order activation contract. While the gate is OFF, ordinary order placement/merchant acceptance remain possible without commission/payer/TAHAWY snapshots; the stored `commission_basis_minor=0` is a closed-gate storage sentinel only, not a charge, merchant gross, commission basis or entitlement. The other commission and destination/payer snapshot fields remain absent.
- Commission calculation and source conservation: `src/lib/commerce/commission-engine.ts` and the order/fulfillment command boundary. The policy rate is 250bp of seller-accepted displayed merchandise value; shipping, tax, administrative fees and platform discounts are excluded. The payer split is 125bp buyer / 125bp seller. Line-level calculation and partial-cancellation deltas must preserve immutable original snapshots and update effects atomically/idempotently.
- Destination policy: the versioned destination planner produces the independent project 50%, Association 10%, horizontal 20%, vertical 20% components. The horizontal and vertical pools are not transferable between one another. Verified absence is resolved only within its own component; unverified evidence remains held; unearned components and genuine indivisible remainders are directed to Budget Surplus.
- Referral evidence: `referral-v4-settlement-plan.ts` and its evidence adapters implement V4 independent-pool planning. Historical V2/V3 readers/helpers remain compatibility-only and cannot authorize new allocation semantics.
- Commission launch gate: `docs/COMMISSION-LAUNCH-GATE.md` and forward migration `0316_closed_commission_gate_uses_zero_basis_sentinel.sql` describe the zero-sentinel correction. The sentinel does not create a commission snapshot. Activation is an in-place, compare-and-set transition on the same accepted order; it is not permission to collect, settle, pay or deploy.
- Agent approval D1 guard repair is separate from commerce policy: migration `0326_split_agent_approval_owner_authority_guards.sql` decomposes the oversized 0195 authorization guard into six forward-only guards. Its source predicate audit is documented in the architecture governance record; hosted D1 execution remains unverified.

## 14. Implementation and activation status — exact integration checkpoint 2026-12-03

- PR #218 branch: `feat/issue-217-v4-pending-promotion-20261128`. At the preceding exact-head check, commit `7288a1676115a196e51c174e400c15faf2d9d17b` reported CircleCI `ci/circleci: verify = SUCCESS`. GitHub Actions `pull_request` runs for that SHA: none recorded. This is configured hosted CI evidence, not Termux/device acceptance or hosted/production D1 acceptance.
- The source/test-bearing predecessor `bc72cc129c33a625cdc000933c9d8aa93b5628f8` contains migration 0326, the six-guard regression test and passed CircleCI at its exact head. Subsequent commits are documentation-only; each later exact head still requires its own status check.
- Migration 0326 was reviewed against the complete original 0195 owner-approval authorization predicate. The six replacement guards retain the authority/shape, pending effect, lease/dispatch, workload/agent, grant/capability and policy-decision predicates. The test checks all six trigger names, critical predicates, absence of the oversized trigger and preservation of the AFTER INSERT transition trigger. This is source-level review plus CI evidence; no hosted D1 execution is claimed.
- Migration 0316 and the zero-sentinel contract are forward-only corrections. Historical migrations and historical snapshots are not rewritten.
- Termux Issue #215 has no runner result or device exit code 0. Earlier full-suite failures remain bound to their exact tested SHAs and are not overwritten by CircleCI.
- PR #202 and PR #218 diverge from common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`. The reconciliation review selected #218 for the reviewed current implementation overlaps; #202's remaining unique policy documents are being reconciled individually, not copied as an alternate active source.
- This remains a pre-launch build. The commission gate remains OFF. No production/shared D1 migration, collection, funded posting, reserve release, settlement, reversal, payout, deployment or public release is authorized or claimed.

## 15. Required change-control rule

Any owner-approved policy change must update this baseline (or a newer successor), its policy/version registry, source/schema contracts, migration tests, domain/API writers, read models, UI journeys, business model and roadmap together. Old versions move to the historical archive and remain available only for compatibility/audit. A conflicting historical document must never outrank this baseline merely because source code or a test still references it.



## 16. Exact integration and policy reconciliation checkpoint — 2026-12-04 (supersedes Sections 13–14 status claims)

This dated checkpoint supersedes older source-routing and implementation-status statements above wherever they conflict. The business rules in Sections 1–12 remain controlling, as amended here.

### Current policy clarifications

- **Association principal exclusion (Issue #209):** both the executing seller and authenticated buyer are excluded from Association rewards for the same order. This applies even if the buyer independently qualifies as a merchant. Candidate discovery, write-time statements, immutable eligibility snapshots, replay validation and migration 0330 must all enforce the rule. Association remains a distinct merchant-incentive component, not a referral path or a spendable TAHAWY wallet.
- **Gate-OFF storage shape:** ordinary order placement and merchant acceptance remain available. Commission preview and all commission/payer/destination/TAHAWY snapshots remain absent. `commission_snapshot_required=0`; `commission_basis_minor=0` is a storage sentinel only; the exact V1 registration-tree/V1 referral-distribution identifiers are required in the closed state; in-place activation verifies them, retains registration-tree V1 and advances referral distribution/destination policy to V2. Snapshotless orders cannot be fulfilled while OFF.
- **Partial cancellation before activation:** preserve the immutable original commercial snapshot and append quantity adjustments with zero commission deltas. The forward-only migration 0329 accepts only the exact historical all-NULL state or the current zero-sentinel plus exact V1 provenance state; arbitrary or mixed non-NULL tuples are rejected.
- **Referral pools:** V4 vertical 20% and horizontal 20% mechanisms remain independent. Horizontal is merchant-only. An absent/unearned horizontal share goes to Budget Surplus and never to vertical; vertical absence is resolved only within the two vertical sides, and if neither side has a verified eligible path its share goes to Budget Surplus. Unverified evidence remains held.
- **Payer precision:** total commission is 2.50% of seller-accepted merchant merchandise gross, excluding shipping, taxes, administrative fees and platform discounts. Buyer and seller each bear 1.25%. Exact TAHAWY arithmetic is authoritative; integer-minor compatibility projections must not change payer liabilities or new entitlement calculations.

### Current source routing

- Existing integration branch: `integration/issue-202-218-architecture-20261203`; it descends from both preserved PR source heads #202 and #218. PR #202 and PR #218 remain Draft/open/unmerged; PR #238 is the Draft integration review.
- Unified commission calculation is owned by `src/lib/commerce/commission-engine.ts`; order placement/gate handling is in `src/lib/api/order.functions.ts`.
- V4 referral planning is owned by `src/lib/commerce/referral-v4-settlement-plan.ts`; its cross-mechanism transfer set is empty.
- Association candidate discovery and write-time statement plans exclude both transaction principals. Migration `0330_association_rewards_exclude_transaction_principals.sql` adds INSERT and identity-changing UPDATE guards to both Association reward ledgers.
- Migration `0329_exact_snapshotless_partial_cancellation_state.sql` forward-corrects the malformed legacy predicate in 0316 without rewriting historical migrations.
- Migrations 0325–0328 preserve the ordered forward-only decomposition and exact-effect binding of the agent approval guard chain.

### Exact-head verification and remaining gates

- Current integration branch head: `b53ada6214ffe2ecaecb61f6b354d478e95f2d2a`.
- Comparing the integration head against PR #202 head `2c8f53acf67a5247a3f912f1ea1801eb987ffe22` reports 718 commits ahead / 0 behind. Comparing against PR #218 head `8a411356eb71a219decc8503e07ea137c6462369` reports 192 ahead / 0 behind. Both source histories remain ancestors; no merge/rebase/retarget of #202 or #218 was performed.
- CircleCI `ci/circleci: verify` reports SUCCESS on the exact current integration head `b53ada6214ffe2ecaecb61f6b354d478e95f2d2a`. This is hosted CI evidence only.
- GitHub Actions run `47382295759` (#5407) failed on the earlier SHA `121a645778a6e84431e63f79597af8f5696336f4` after 2,107/2,109 tests passed. Two test-fixture defects were corrected: the agent-lease fixture now uses the persisted acquisition timestamp, and the Association buyer-boundary test now uses the authenticated customer principal. No GitHub Actions rerun on the current head is recorded.
- Clean and populated D1 migration replay, rollback, backup/restore, hosted D1 semantics, isolated D1 fulfillment/cancellation/Association races, Worker, transport, currency, security, production build and Android ARM64 DroidRunner/Termux verification remain separate acceptance gates unless independently evidenced on the exact current head.
- This remains a pre-launch build. The commission gate remains OFF. No production/shared D1 migration, collection, funded posting, reserve release, settlement, reversal, payout, deployment or public release is authorized or claimed.


## 17. Exact verification refresh — 2026-12-04 (supersedes Section 16 head/status details)

- Last exact source/test head with completed CircleCI verification: `36f596165ea9e9eea36580da4bf344bf377ad251`; CircleCI `ci/circleci: verify` reports SUCCESS on that exact SHA. Subsequent commits in this checkpoint are documentation-only; the source/test tree is unchanged.
- The configured CircleCI job includes the full Bun suite, FNF/FNF React/Quanta package suites, local D1 migration smoke, interrupted-migration rollback, D1 backup/restore, Worker build, server transport, currency-precision runtime, HTTP/RPC security and production build. These configured hosted checks completed successfully on the exact current head.
- GitHub Actions run #5430 (`47386575311`) on source/test SHA `36f596165ea9e9eea36580da4bf344bf377ad251` was cancelled by a subsequent documentation-only push before the full suite; push run #5429 (`47386563661`) remains pending. Neither is counted as a pass.
- DroidRunner run #505 (`47386563659`) is pending on source/test SHA `36f596165ea9e9eea36580da4bf344bf377ad251`; older run #498 (`47381749077`) is still in progress on SHA `78ad8bead6a72e0754af3edbf2c28060dfa001f3` and is not current-head Android acceptance.
- The two fixture corrections are present in the current integration source tree; no production guard was weakened. Hosted/production D1 semantics and concurrency acceptance remain distinct from local D1 rehearsals.
- PR #202 and #218 remain Draft/open/unmerged; PR #238 remains Draft. The protected commission gate remains OFF. No production migration, collection, funded posting, reserve release, settlement, payout, deployment or public release is authorized.
