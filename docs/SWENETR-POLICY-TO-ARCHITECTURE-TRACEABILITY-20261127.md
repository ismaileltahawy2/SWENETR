# SWENETR — Canonical Policy to Architecture Traceability
**Date:** 2026-11-27  
**Status:** Architecture synchronization specification; policy authority remains the canonical policy baseline.  
**Scope:** Domain boundaries, application commands, persistence contracts, read models, role journeys, agent permissions, tests and release gates.

> **Authority:** [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) is the sole current business-policy authority. This document translates it into architecture obligations; it does not create or amend policy. Historical records and versioned snapshots remain immutable and replayable only under their recorded versions.

## 1. Architecture-wide enforcement rules

1. Policy selection is server-owned and versioned. A client, UI route, agent, fixture, source constant name or historical document cannot select or reinterpret a financial policy.
2. Every new order captures immutable gross amount, quantity, currency code, approved currency-definition version, minor-unit precision, commission basis, payer split, destination policy version, referral policy version and relevant eligibility/evidence snapshots.
3. Payer responsibility and commission destination are independent axes. Their calculations must conserve the same commission source without duplicate debit, credit or destination posting.
4. Horizontal and vertical referral are separate source pools. There is no transfer in either direction. Verified absence is resolved only within the same mechanism; incomplete or unverified evidence is held.
5. Budget Surplus is a separate destination and append-only journal context. It receives only policy-authorized unearned amounts and genuine indivisible allocation remainders. It is not the project share, a wallet, a reserve, or a rounding sink for either payer.
6. TAHAWY is exact calculation precision attached to a live-currency context, not an independent spendable currency or parallel commission ledger. Persist exact source currency, precision and definition version.
7. All money mutations are server-side, atomic, idempotent, concurrency-safe and append-only. Corrections use compensating entries; original order and financial snapshots are never rewritten.
8. UI and agents are projections/orchestrators of authoritative domain results. They cannot calculate competing amounts, infer eligibility, move balances or convert held evidence into absence.
9. Historical V1/V2/V3 behavior is selected only by explicit historical record/version routing. New writes must fail closed if the current policy version cannot be resolved or validated.

## 2A. Protected launch-gate invariant


10. Protected commission launch gate: the commission preview and commission/payer snapshot path are conditional on the exact protected server setting. Missing/invalid/unavailable means OFF. While OFF, keep ordinary order creation and commercial/currency snapshots working, hide the preview, set `commission_snapshot_required=0`, and persist no commission policy/rate/payer/split/amount or TAHAWY snapshot fields. When explicitly ON, use the canonical 2.50% / 1.25% / 1.25% exact TAHAWY policy. Reject stale-page new submissions when client-observed state differs from protected server state, but reconcile committed idempotent retries first. Snapshotless pre-launch orders remain blocked from fulfillment by the existing guard.

**Schema-encoding note (implementation, not policy):** the PR #218 migration line includes migration 0316 because its earlier schema made `orders.commission_basis_minor` NOT NULL. That line therefore stores `0` as the explicit no-commission-snapshot sentinel while the gate is OFF; immutable merchant gross remains in `total_minor`. It also retains baseline `REGISTRATION_TREE_RULE_V1` and `REFERRAL_DISTRIBUTION_POLICY_V1` values needed by the one-way same-order activation guard. These baseline referral versions are not a commission amount, payer, rate or destination snapshot. PR #202's divergent branch uses a nullable `NULL` representation and does not contain migration 0316. Do not copy either representation across branches without reconciling the exact schema, triggers, order writer, activation writer and migration chain together. The owner policy remains unchanged: OFF creates no commission-specific snapshot and blocks fulfillment.

## 2. Policy-to-domain ownership matrix

| Canonical policy capability | Owning bounded context | Required command/query boundary | Required invariant |
|---|---|---|---|
| Product gross price, stock, canonical identity | Catalog & Inventory | Product commands; stock availability/reservation queries | Price and canonical product identity are snapshotted into the order; later edits do not rewrite orders |
| Order creation and immutable snapshots | Order Management | Place/accept/cancel/fulfill commands | Snapshot includes currency-definition and policy versions; state transitions are atomic/idempotent |
| 2.50% gross commission and 1.25%/1.25% payer split | Commission Policy & Calculation | Server-only quote/snapshot command | Buyer and seller shares reconcile exactly to commission; no whole minor-unit gift by rounding |
| 50/10/20/20 destination plan | Commission Allocation | Pure deterministic planner + immutable destination-plan writer | 100% destination conservation; payer split is not conflated with destination percentages |
| Vertical registration ancestry (20%, initially 10% per side) | Registration Referral | Verified ancestry resolver and versioned contribution planner | Executor/principal excluded; root-to-leaf 1:2:4:8...; redistribution stays within vertical sides |
| Horizontal merchant route (20%) | Transaction Routing & Merchant Referral | Order-bound route evidence and merchant entitlement resolver | Merchant-only; final executor excluded; exact product, three-sale threshold, stockout/restock episode and reroute cap enforced |
| Association (10%) | Merchant Association | Exact canonical product eligibility query and allocation command | Exact identity/spec match, three confirmed sales, stockout exclusion, no duplicate merchant beneficiary |
| Budget Surplus | Financial Journal / Budget Surplus | Owner-authorized, source-attributed append-only posting | Only verified unearned components or valid allocation dust; never cross-pool transfers or payer rounding gifts |
| TAHAWY precision | Financial Arithmetic / Commission Journal | Exact BigInt arithmetic and decimal-string persistence | 100,000,000 TAHAWY = one minor currency unit; currency contexts never mix |
| Currency definition and indicative FX | Currency Registry / Product Presentation | Approved registry lookup; presentation-only quote query | EGP 818 precision 2; FX never enters accounting, commission, reserves or settlement |
| Partial cancellation and reversals | Order Management + Commission Journal | Role-authorized cancellation delta and compensating financial command | Append-only, atomic, idempotent; original order and commission snapshots immutable |
| Agent explanation, audit and reconciliation | Agent Control Plane | Read-only domain queries; narrowly authorized task/effect commands | Agents cannot select policy, calculate competing payables or post financial facts directly |

## 3. Cross-context transaction choreography

A new ordinary-sale order must follow this dependency sequence:

1. Catalog/Inventory validates the canonical product, current merchant gross price and stock state.
2. Order Management resolves the authenticated buyer/merchant principals and creates a versioned immutable commercial/currency order snapshot. Currency must reference an approved active registry definition; display metadata alone is insufficient.
3. The protected commission launch gate is evaluated server-side. If OFF/missing/invalid, skip commission preview and commission/payer/rate/split/amount snapshots while preserving ordinary order placement; the order remains blocked from fulfillment by the existing guard. If ON, calculate 2.50% of gross and equal 1.25% buyer / 1.25% seller responsibilities using exact TAHAWY arithmetic.
4. Only when the gate is ON, Commission Allocation constructs the independent destination envelope: project 50%, Association 10%, horizontal 20%, vertical 20%. This is a destination split of the commission, not a second fee.
5. Association, horizontal-route and vertical-ancestry contexts provide versioned, order-bound evidence. Each mechanism resolves only its own eligibility and absence.
6. A verified-absent component is routed to Budget Surplus only under that component's rule. Unverified evidence remains held. Horizontal never transfers to vertical; vertical may resolve only between its two transaction-side paths.
7. Pending destination and referral evidence are persisted atomically with the order/fulfillment gate as unfunded entitlements. A pending entitlement is not collected cash, a funded balance or a payout.
8. Settlement promotion, funded journal posting, reserve release and payout remain separate gated operations requiring their own idempotency, reconciliation, Worker/D1 and authorization evidence.

No later step may silently repair missing evidence by changing the original order snapshot or by choosing a historical transfer policy.

## 4. Canonical state and evidence contracts

### Order and policy snapshot
- Immutable: gross/unit price, quantity, currency, precision, currency-definition version, commission rate/basis, payer rule/version, destination rule/version and referral rule/version.
- Mutable lifecycle state is represented by explicit append-only events or controlled state transitions, never by rewriting the financial facts.
- Product price/currency changes apply only to subsequent orders.

### Referral evidence
- Vertical: actual verified registration ancestry for each transaction-side principal, one ancestor per depth, exact ordered edge IDs and rule versions, principal/executor exclusion, root-to-leaf weights.
- Horizontal: actual order-bound merchant route, ordered hops, route participants/roles, stockout episode, exact canonical product, completed-sale eligibility, restock epoch and reroute count.
- Missing or invalid evidence is not equivalent to verified absence. Hold or reject the affected component according to its state; do not redirect it to the other mechanism.

### Association evidence
- Exact canonical product/specification identity and qualifying completed-sale evidence.
- Selling merchant and duplicate listings of the same merchant excluded.
- Stockout or unresolved product identity cannot produce a reward.

### Financial journal and surplus
- One canonical append-only commission journal; do not create a parallel TAHAWY commission ledger.
- Each destination posting carries source allocation, component, amount, currency context, policy version, evidence reference and idempotency identity.
- Surplus disposition must reconcile to a verified unearned source component or an allowed fractional remainder.
- Payer-split residuals are conserved in TAHAWY; do not assign a whole piastre/cent to surplus as a donation from either party.

### Cancellation and reversal
- Customer and merchant cancellation permissions/limits are distinct.
- Each partial cancellation is an append-only delta, atomically coupled to remaining quantity, inventory and commission effects.
- Cumulative cancellation cannot exceed the original order; duplicate/concurrent requests cannot apply the same delta twice.
- Refund/return/reversal uses compensating evidence and journal entries; never delete the original entry.

## 5. Role journeys and UI contracts

| Role / surface | Must display or request | Must not do |
|---|---|---|
| Customer checkout/order history | Merchant gross price; buyer's own 1.25% commission separately; currency and indicative FX clearly labeled; order/cancellation status | Hide seller share inside price; offer horizontal referral rewards; use FX for payable totals |
| Merchant store/order desk | Gross listed price; seller's own 1.25% responsibility; stock/route eligibility; buyer and seller cancellation actions under distinct permissions | Change the buyer's share; claim an entitlement without verified evidence; alter historical order snapshots |
| Referring merchant route view | Exact order-bound route, next merchant, stockout/restock state, three-sale eligibility and remaining reroute allowance | Treat customer product links as referrals; count final executor as beneficiary; exceed approved reroute cap |
| Association view | Exact product/specification match, confirmed-sale count, in-stock state, eligible share and held/rejected reason | Use fuzzy similarity or reward stockout/ineligible products |
| Owner financial console | Project 50% share, Association, horizontal, vertical and Budget Surplus as separate components; pending vs funded vs settled states; audit evidence | Conflate project share with surplus, treat pending as cash, or trigger payout from a display action |
| Agent/reviewer console | Policy version, source evidence, discrepancy and permitted review action | Select a policy version, override server-calculated amounts, or post/transfer money outside authorized commands |

All financial screens must distinguish estimated, pending/held, funded, settled, reversed and unavailable states. UI visibility is not authorization; every mutation is revalidated by the server.

## 6. Agent architecture constraints

- Policy explanation agents read the canonical policy and authoritative calculation outputs.
- Reconciliation agents compare immutable snapshots, pending plans and journal facts; they produce discrepancy cases, not silent repairs.
- Audit/re-audit agents read evidence and append audit findings through authorized commands; they cannot mutate the original evidence or financial rows.
- Owner-control agents may invoke only explicit owner-authorized commands. Project-owner control of the project's 50% share does not grant access to customer/merchant balances, TAHAWY conversion or other destinations.
- An agent must fail closed when policy version, currency context, entitlement evidence or authorization is missing/inconsistent.

## 7. Implementation trace and known acceptance gaps

The following are source-level routing notes, not a claim of full implementation:

- The reviewed order creation path snapshots destination/referral policy identifiers in `src/lib/api/order.functions.ts`. On corrective source branch PR #202 @ `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`, the exact TAHAWY 1.25%/1.25% payer snapshot is wired into order placement and idempotent replay; migrations 0296/0297 add immutable order/vault and append-only cancellation fields/guards; the pending-vault writer validates original/effective payer snapshots; fulfillment verifies and persists them; and customer/merchant read models expose exact amounts while suppressing rounded v5 projections. Migration 0296 also adds exact payer memo/hold entries to the existing canonical commission journal, not a parallel payer ledger. This is source-level evidence on PR #202, not proof of successful device/full-suite execution or production D1 activation.
- The destination V2 planner is `commission-destination-allocation-v2.ts`; the fulfillment path is `src/lib/api/order-fulfillment.functions.ts`; the independent referral planner is `referral-v4-settlement-plan.ts`.
- The canonical baseline records V3 enrollment/replay readers as historical compatibility. V3 evidence loaders may be reused only as evidence adapters; they must not activate V3 transfer semantics for new allocations.
- `referral-channel-allocation.ts` contains legacy V1/V3 transfer helpers. A complete exact-branch call-site proof that no unguarded new-write path can invoke them remains an open source-audit item. Do not claim they are unreachable solely from the current fulfillment handler's imports.
- The V4 planner is wired into the new accepted-order fulfillment path through `commission-pending-referral-v4-writer.ts`: PR #202 @ `78676ad8df7c482c28b3b10356ffc28fcb71c8d8` builds the V4 plan from verified order evidence and appends the plan, evidence, line rows, pending Budget Surplus projections and commit marker to the same atomic pending-vault/fulfillment batch. The fulfilled-order replay path uses V1/V2/V3 versioned readers only to verify historical snapshots; it does not invoke V3 transfer planning for new writes. This is source-level persistence evidence, not funded settlement. Canonical funded-journal promotion of V4 entitlements, authoritative funded Budget Surplus posting, exactly-once promotion/reversal/reconciliation, payout, and populated/hosted D1 acceptance remain open gates.
- **Unit-domain limitation — Issue #209:** migration 0285 and `commission-pending-referral-v4-writer.ts` persist V4 referral lines only in `currency_minor`. The pure `buildReferralV4SettlementPlanTahawy` exists, but there is no corresponding V4 TAHAWY persistence writer/schema or atomic fulfillment integration; migration 0285 explicitly deferred TAHAWY until immutable source pools are added to the pending-vault snapshot. Do not describe V4 TAHAWY persistence as implemented. Exact TAHAWY source-pool binding, decimal-text plan/line/surplus persistence, same-batch commit and replay reconciliation remain open.
- Historical v5 integer-minor snapshots can yield a 13/12 split on a 25-minor-unit commission; they remain immutable compatibility facts and are not authoritative payer shares for the new TAHAWY rule. PR #202 introduces payer rule `commission-payer-v3-equal-125bp-tahawy` with forward-only migrations 0296/0297 and integration across order, cancellation, pending vault, journal and principal read models. Termux Issue #203 completed on the earlier SHA `0f707a9ee2a77f81ca0b6e468627402a981b45e3` with exit 1 (1,663 passed / 364 failed). Issue #206 was rejected by the runner before tests ran (malformed job body; exit 2), so it is not a test result. Issue #208 is the clean exact-head retry for `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`; no device success or live D1 migration is claimed.
- The policy baseline's source snapshot is PR #169 at `d2c9534158b256efd161d23aa84d41c05bc02a0c`. Corrective source work is separately tracked in PR #202 at `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`; do not imply that a docs-only branch has been tested as runtime source.
- Termux Issue #200's 360 failures on `d2c9534` remain immutable historical evidence. PR #202 CircleCI success on `78676ad` is a separate hosted environment result; Termux Issue #203 failed on `0f707a9`; Issue #206 was a runner-format rejection before execution; Issue #208 is the exact-current-SHA device verification gate.

## 8. Dependency-ordered architecture synchronization

1. **P0 — Policy authority parity:** ensure the policy registry, order snapshot builders, destination planner and all new-write guards select the same current immutable versions.
2. **P0 — Financial conservation:** verify PR #202's exact 1.25%/1.25% TAHAWY payer snapshot end-to-end (order, migrations 0296/0297, pending vault, journal, idempotency, cancellation and read models); then prove payer split and 50/10/20/20 destination envelope independently and prove combined source-to-destination conservation. Integer-minor 13/12 payer allocation is historical compatibility only and is not acceptable for new orders.
3. **P0 — Referral isolation:** prove vertical and horizontal evidence, verified-absence/held behavior, no cross-pool transfer and explicit historical replay isolation.
4. **P0 — Journal completeness:** prove Association, project, referral and Budget Surplus pending/funded/settled journal behavior with idempotency and concurrency.
5. **P0 — Currency/snapshot integrity:** approved registry definition and precision must flow from product to order, commission, pending plan and journal without implicit defaults or FX contamination.
6. **P0 — Cancellation/reversal integrity:** prove customer and merchant role limits, append-only deltas, inventory atomicity and compensating commission entries.
7. **P1 — Role-journey parity:** map every visible control and displayed amount to an authorized server command/query and a canonical policy rule.
8. **P1 — Agent parity:** map every agent capability to read-only queries or explicitly authorized domain commands; remove any competing policy arithmetic.
9. **P1 — Documentation closure:** reconcile bounded-context matrix, cross-domain invariants, role journeys, financial architecture, business model, execution register and changelog to this traceability map.
10. **P2 — Release acceptance:** complete legal/accounting/security/accessibility, full E2E and explicit owner release approval. No public deployment or financial activation is implied.

## 9. Acceptance criteria

- Every canonical policy clause maps to one owning context, one server-side command/query contract, one persisted evidence/snapshot requirement, one or more acceptance tests, and the affected UI/agent journeys.
- No current document instructs a new write to use 1%, buyer-pays-full, 4:2:1, customer horizontal referral, or V2/V3 cross-mechanism transfer.
- Every historical behavior is explicitly version-gated and replay-only.
- Payer shares sum exactly to the commission source in TAHAWY precision with no whole-minor-unit payer remainder; destination shares sum exactly to the commission amount; all final dispositions conserve the source. Exact payer integration source is present in PR #202 @ `0f707a9`; Termux Issue #203 and production D1 acceptance remain separate.
- Unverified evidence is held, verified absence is handled only within its own mechanism, and no whole payer minor-unit is gifted through rounding.
- All order snapshots and original journal facts remain immutable under product edits, currency changes, cancellations and reversals.
- Source presence, unit tests, CI, Termux, Worker/D1, funded settlement and production acceptance are reported as separate evidence levels.


## 16. Exact source-branch verification refresh — 2026-11-27

The source references in Section 7 and the dependency queue in Section 8 above identify the original PR #169 policy baseline and must not be mistaken for the latest corrective source head. The following exact-head evidence supersedes earlier source-head/status references for the named branches only:

- **PR #202 — full-suite corrective source:** branch `fix/termux-issue-200-full-suite-20261127`, exact head `78676ad8df7c482c28b3b10356ffc28fcb71c8d8`. GitHub reports `ci/circleci: verify = success` on this exact SHA: https://app.circleci.com/workflow/50739665-b0ef-481b-a5a5-b535266f3815/job/3cc86cdb-94c4-46ab-a563-9727c0afb82d. This is hosted CI evidence only; it is not a Termux Issue #203 device-run result and does not establish production D1 acceptance.
- **PR #204 — storefront exact payer display:** branch `fix/tahawy-payer-ui-exact-display-20261127`, exact head `e14beeb98911c1ad6f4c9db848be0711d0024eb4`. GitHub reports `ci/circleci: verify = success` on this exact SHA: https://app.circleci.com/workflow/a7e61dce-1036-4b36-90af-1c22e581ed1e/job/d77cf13d-7c44-4830-bd06-db0557309813. This does not prove browser/Worker/D1 production acceptance.
- **PR #201 — this documentation branch:** current head at this refresh `dd45623b9e0e02394386c6e9b1d790dd77da2bed` passed CircleCI `ci/circleci: verify` on that exact SHA: https://app.circleci.com/workflow/70cdb4ca-97ac-4d18-a545-f4426155e250/job/dacf07f0-a0b5-4f1f-bf23-af6b8abbe7fd. Any later documentation commit requires its own exact-head CI result.
- **Termux Issue #200:** preserve the original result (exit 1; 1,667 passed / 360 failed) on original source SHA `d2c9534158b256efd161d23aa84d41c05bc02a0c`. PR #202 CircleCI success must not overwrite or be described as a successful rerun of that device suite. Termux Issue #203 remains a separate exact-SHA device acceptance gate until its actual runner result is inspected.

The source changes remain on separate PRs. This documentation refresh does not merge them, apply migrations to shared/production D1, activate commission collection or settlement, release reserves, pay beneficiaries, deploy, or publish the platform.

## 10. Launch-gate source acceptance — exact-head correction 2026-11-28

Issue #79 remains the controlling policy constraint. The earlier source finding was against historical PR #202 head `78676ad8df7c482c28b3b10356ffc28fcb71c8d8` and PR #204's separate UI branch; it is not the current integrated source state. The default-closed gate correction is included in merged PR #213 and forward-only migrations 0302–0303. CircleCI on child source/test SHA `d3df93915559d00d66a6c3234142fbe4cba6d1cd` recorded FAILURE; a later exact-head run on PR #216 head `473154f40cf7f726ef2380616557a21420015285` passed the full configured verification job on the same source tree (PR #216 changes documentation only). Termux Issue #215 still targets `d3df939...` and remains pending without runner output. PR #204 was closed after its missing UI contract test was restored on the integrated branch. Do not call the gate invariant fully accepted until Termux and required hosted/Worker/D1 acceptance evidence are complete. Keep the gate OFF; no production migration or launch activation is authorized.


## 11. Current integrated source checkpoint — 2026-11-28 (supersedes stale source-gap notes in Sections 7 and 10)

The policy mapping and acceptance requirements above remain current. The older PR #202 @ `78676ad` and Issue #209 source-gap notes in Sections 7 and 10 are historical checkpoints, not the current integrated implementation status.

- PR #213 merged at exact commit `2f249625f9f23fef60143716ea4b9be3fcd91db4`; CircleCI `ci/circleci: verify` passed on that exact merge SHA: https://app.circleci.com/workflow/59e8d49a-5c48-4c31-8a98-447df01453bf/job/620a519d-92b3-47f1-82e0-f3783a86fe6d.
- Source integration in that merge includes default-closed preview/snapshot gate (migrations 0302/0303), same-order in-place activation and snapshotless partial-cancellation handling (0305/0307), plus V4 exact TAHAWY pending plan/line/commit and Budget Surplus projection guards (0308). The TAHAWY V4 source-persistence gap described in Issue #209 is therefore source-integrated on this merge commit; it is not a claim of funded journal promotion, production D1 acceptance, payout or settlement.
- The merged V4 plan keeps vertical and horizontal source pools independent, limits vertical side resolution to the two vertical paths, holds unverified evidence, excludes transaction principals from referral rewards, and conserves equal-split remainders in Budget Surplus. Horizontal eligibility remains merchant-only; customer vertical ancestry is separate.
- The earlier CircleCI FAILURE on child source/test SHA `d3df93915559d00d66a6c3234142fbe4cba6d1cd` remains recorded for that exact run. The later PR #216 head `473154f40cf7f726ef2380616557a21420015285` passed `ci/circleci: verify`: https://app.circleci.com/workflow/733310c3-5310-4274-b99a-d36844a88f99/job/06e09952-2b2e-4394-ae7b-0118540c7a0a. PR #216 contains documentation-only changes on top of the same source tree; its configured verification includes the full `bun run test` step and the other checks listed in `.circleci/config.yml`. Therefore the integrated source tree has a later green hosted-CI run, while the earlier failure's root cause remains unconfirmed. This is not Termux/device acceptance or hosted production D1 acceptance.
- Termux Issue #215 still targets `d3df939...` and has no runner output. The historical failures on Issues #200 and #203 remain tied to their exact older SHAs.
- Remaining acceptance gates: obtain the pending Termux full-suite result; prove populated/hosted D1 migration and replay behavior; and separately implement/verify funded canonical-journal promotion, authoritative funded Budget Surplus posting, exactly-once settlement/reversal, and payout controls. None is implied by pending-entitlement persistence.
- PR #201 was closed unmerged; PR #216 is the active documentation reconciliation branch. No PR merge, production migration, gate activation, financial posting, collection, reserve release, settlement, payout, deployment or public release is authorized by this traceability update.


## 12. HISTORICAL / SUPERSEDED — V4 pending-to-canonical promotion proposal (2026-11-28)

- **Issue #217** tracks the missing current-policy promotion command. This is downstream of PR #213's completed V4 pending currency-minor and exact TAHAWY projections; it does not reopen Issue #209's source-persistence scope.
- Direct source finding: `materializeOwnerReferralEntitlements` in `src/lib/api/referral-settlement.functions.ts` returns `commission_vault_promotion_not_implemented` when a `commission_pending_vault` row exists. The legacy V2/V3 settlement endpoint therefore cannot promote the current V4 pending-vault path.
- Migration 0308 describes V4 TAHAWY referral rows as unfunded evidence projections. `budget-surplus.functions.ts` keeps pending projections separate from collected/funded Budget Surplus and states that the owner read model does not promote or post funds.
- Required architecture: a separate versioned, owner-gated promotion command; complete source binding to immutable order/destination/V4 currency-minor/V4 TAHAWY commits; one-to-one canonical journal projection; atomic D1 batch with append-only commit marker; exact affected-row counts; compare-and-set transitions; idempotent retry/concurrency; authoritative readback; and failure-injection/replay coverage in both unit domains.
- Held/unverified evidence remains held. Verified absence is resolved only within its own component. Vertical and horizontal pools remain independent. TAHAWY uses canonical decimal text/BigInt; never SQLite REAL or JavaScript Number for TAHAWY totals.
- The commission preview/snapshot gate, pending-to-funded promotion gate, reserve release, settlement/reversal and payout are separate. No production migration, collection, live-currency movement, reserve release, payout or deployment is authorized by this issue.

## 13. Current verification checkpoint — 2026-11-28

- PR #216 latest exact head `10c281120da5ce8f87cabb1d49071ca1d891e227` passed `ci/circleci: verify`: https://app.circleci.com/workflow/737be847-2bda-40c9-aa51-c2519fe31490/job/7621041e-0620-49dd-bcb1-98ad9e525cb3. Its PR delta is documentation-only and its configured verification runs the full Bun suite unconditionally plus UI/adaptation, lint, typecheck, local D1 migration/rollback/backup-restore, Worker/security/currency runtime and build checks.
- The earlier CircleCI failure on child source SHA `d3df939...` remains historical for that run; the later green run is on the same integrated source tree and does not explain the earlier failure.
- Termux Issue #215 remains open against `d3df939...` with no runner comment/result. No Termux exit 0 is claimed.
- PR #216 remains Draft/open/mergeable; PR #201 remains closed unmerged. No merge or production/financial activation is authorized.


## 14. Issue #217 implementation correction and exact-head checkpoint — 2026-11-29

The earlier Section 12 describes Issue #217 as a pending-to-canonical promotion writer. That framing is superseded by the source-level finding recorded in Issue #217: migrations 0286/0290 already capture canonical pending destination and TAHAWY source lines as memo entries in the single append-only `commission_ledger_entries` journal. V4 rows are projections of those source rows. Writing a second set of journal entitlements would duplicate economic entries.

The implemented Issue #217 scope is a **read-only, owner-gated reconciliation audit**, not a promotion/posting command. PR #218 previously passed CircleCI on `dfd19b6...`; the current head `c8de83423a4f359eba8f579f46161e43a5b6947e` adds non-referral source-identity exclusions under damaged table/classifier fields and focused regressions. Its exact-head CircleCI run is pending: https://app.circleci.com/workflow/3af04fd4-8ee7-46a4-b219-7b1399ea9200/job/3a715816-c563-4a39-9105-8d1171243dda. Migration 0309 is a forward-only trigger repair to supply the immutable source digest; it does not rewrite historical journal rows.

PR #218 remains Draft/open/unmerged. Termux Issue #215 remains pending with no runner output. Populated/hosted D1 acceptance, any future funded posting/promotion, reserve release, settlement/reversal and payout are separate gates. No financial activation, production migration, deployment or public release is authorized.
