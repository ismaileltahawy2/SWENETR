


> **CONTROLLING CURRENT RULE — DEFAULT-CLOSED PRE-LAUNCH SNAPSHOT GATE (2026-11-28).** This document's 2026-11-24 amendment below that says the gate controls posting only and requires snapshots regardless of gate state is superseded and is not current policy authority. Issue #79 and [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) control: missing/invalid/unavailable protected setting means OFF; hide the commission preview; preserve ordinary order creation and commercial/currency snapshots; set `commission_snapshot_required=0`; because migration 0028 makes `commission_basis_minor` NOT NULL, persist `commission_basis_minor=0` only as the database's no-snapshot sentinel (never as a commission basis or fee), together with the V1 referral provenance required for same-order activation; keep commission destination/policy/rate/payer/split/amount and TAHAWY snapshot fields NULL. Only explicit protected owner configuration may enable the exact 2.50% / 1.25%-per-side TAHAWY snapshot path. Snapshotless pre-launch orders remain blocked from fulfillment by the existing guard. Separate pending-vault promotion, funded journal posting, reserve release and payout gates remain independent and are not activated by opening the preview/snapshot gate.


## 0. Current-policy clarification — verified absence versus unverified evidence

The phrase “amount without an eligible beneficiary” in the dated checkpoints means **authoritatively verified absence under the relevant component's own evidence contract**, not missing, incomplete, ambiguous, stale or untrusted evidence. Verified absence may route only that component's amount to Budget Surplus under its approved rule. Unverified evidence remains held in `policy_review`; it must never be transferred to another component or classified as surplus. Equal-share indivisible remainders follow the canonical remainder rule and are recorded separately. The launch gate does not override these dispositions and cannot itself activate funded posting, promotion, payout, reserve release or deployment.

> **ACTIVE PRE-LAUNCH SNAPSHOT GATE — CURRENT POLICY BOUNDARY (2026-11-28).** The commission launch gate controls preview and commission snapshot creation. It is default-closed. Pending-vault promotion, funded journal posting, reserve release and payout remain separate downstream gates. Current policy: [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). A pending vault record is not a collection, settlement or payout.

# Commission launch gate — default closed

## Superseded owner amendment — 2026-11-24 (historical record)

**HISTORICAL / SUPERSEDED:** this 2026-11-24 statement is not current policy. The commission launch gate controls preview and commission/payer snapshot creation as specified in Issue #79. OFF does not block ordinary order creation, but it suppresses commission snapshots and leaves the resulting pre-launch order blocked from fulfillment by the existing guard.

- **HISTORICAL / SUPERSEDED:** the 2026-11-24 unconditional-snapshot requirement is not current policy. While the gate is OFF, no commission/payer/TAHAWY snapshot is persisted. When explicitly ON, the exact v3 TAHAWY payer snapshot (buyer 1.25% / seller 1.25%) is required; legacy v5 integer-minor fields are not authoritative.
- **HISTORICAL / SUPERSEDED:** this paragraph described fulfillment and pending-vault writes while the gate was OFF. Under Issue #79, a new snapshotless pre-launch order cannot be fulfilled and must not create a commission pending-vault row.
- **HISTORICAL IMPLEMENTATION NOTE:** opening the preview/snapshot gate does not itself authorize funded journal posting or promotion. Those operations require separate owner-approved policy, evidence-bound writers, exactly-once promotion and independent acceptance gates; no direct posting follows merely from setting the switch to true.
- The vault is an accounting hold. It is not a payment rail and does not collect fees, pay beneficiaries, release reserves or settle balances.
- Historical v4 buyer-paid-full-fee snapshots remain immutable.
- The owner-approved new destination schedule remains 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical (10% per transaction side). The vertical pool resolves only within the two vertical trees; horizontal remains independent. Any verified-unearned amount goes to Budget Surplus; unverified evidence remains held. The 2026-11-24 statement about migration 0280 and gate-closed fulfillment is historical source context, not current behavior for new snapshotless OFF orders. V4 funded settlement and atomic Budget Surplus writer integration remain incomplete.
- Snapshot existence does not itself authorize buyer-facing fee display, collection, payout or public launch.
- Detailed vault contract: COMMISSION-PENDING-VAULT-DESIGN-20261124.md.


**Historical implementation evidence (2026-11-21):** the earlier default-off/snapshotless behavior passed configured CI on source/test head `41b78f895b9b7fb03cdca7f2d207c3cdca3e45a3`. Issue #79 reaffirms this default-closed snapshot behavior as the controlling pre-launch policy. The 2026-11-24 unconditional-snapshot amendment below is superseded; its CI/source evidence does not override the current policy.
**Decision date:** 2026-11-21.

## Purpose

The approved 2.50% ordinary-sale commission rate and exact v3 TAHAWY payer snapshot apply only when the protected preview/snapshot gate is explicitly ON; legacy v5 integer-minor fields are compatibility projections only. When OFF, ordinary order creation and acceptance remain available without commission snapshots, while fulfillment remains blocked by the existing snapshot guard. Independent funded posting/promotion, reserve release and payout controls remain separate. This gate does not authorize deployment, public release, collection, payout or settlement.

## Authoritative switch

The server reads the protected Worker variable `SWENETR_COMMISSION_LAUNCH_ENABLED`. The gate opens only when its value is exactly the string `true`. Missing, empty, malformed, differently-cased, or otherwise unexpected values are treated as OFF. The value is never accepted from browser input. The variable must remain unset/false until the project owner explicitly orders launch.

## OFF behavior

- The protected server-side switch remains default-off and is never accepted from browser input.
- Storefront commission preview visibility follows the same protected default-closed gate as commission snapshot creation. While OFF, hide the preview and omit all commission/payer/TAHAWY snapshots; ordinary commercial/currency snapshots remain.
- New order placement does not calculate or persist commission/payer/TAHAWY snapshot fields while the gate is OFF. It sets `commission_snapshot_required=0` and preserves ordinary commercial/currency snapshots. The legacy v5 integer-minor projection is not populated as a substitute.
- Order creation and merchant acceptance continue normally, subject to their ordinary validation and stock/idempotency guards.
- Snapshotless pre-launch orders cannot be fulfilled. Preserve the existing server and database fulfillment guard; do not create a pending-vault row or bypass that guard for a snapshotless order. Already snapshot-backed historical/authorized orders follow their explicit versioned lifecycle and separate downstream posting gates.
- For an already snapshot-backed order created under an explicitly enabled or historical version, preserve any unresolved destination evidence in `policy_review`; do not invent component amounts. This does not apply to a new snapshotless order created while OFF.
- A retry for an already fulfilled snapshot-backed order verifies its exact existing vault row, order snapshot digest and fulfillment evidence. It must not recalculate or duplicate the held entitlement; this is not a path to fulfill a snapshotless pre-launch order.
- No commission is collected, no beneficiary is paid, and no reserve is released by writing the vault record.

## ON behavior after explicit owner authorization

- The protected server switch must be exactly true.
- When ON, new orders may create the exact commission/payer snapshots and show the approved preview. Fulfillment still requires the complete immutable snapshot and all order guards; funded journal posting, reserve release, settlement and payout remain independently gated and cannot be inferred from this switch.
- Pending vault rows are promoted in bounded batches using compare-and-set claims and deterministic idempotency keys. Reconstruct destination rows only from the immutable vault envelope; never recalculate using mutable product/referral/eligibility state.
- Verify all destination totals and row identities before marking a vault entry promoted. Replays must reconcile existing rows, not duplicate them. Partial/conflicting outcomes move to a review state and fail closed.
- Reopening the gate does not itself authorize collection, payout, reserve release, live settlement or deployment.

## Historical implementation checkpoint — 2026-11-24 (source evidence only)

- **HISTORICAL / SUPERSEDED 2026-11-24 source checkpoint:** this implementation statement required unconditional exact TAHAWY snapshots. It conflicts with Issue #79's default-closed snapshot gate and must not be used as current acceptance evidence. When OFF, new orders must remain snapshotless; when ON, the exact TAHAWY snapshot applies.
- Migration 0279 adds the append-only commission_pending_vault, permits a matching vault row as the fulfillment anchor, removes the previous EGP-only snapshot restriction, and adds a separate stockout-route vault evidence path.
- **Historical source observation:** the then-reviewed fulfillment handler stored the immutable snapshot/attribution envelope, transitioned the order, wrote route evidence when needed, and wrote a terminal no-posting guard in one D1 batch. This does not override the current Issue #79 requirement that new OFF orders remain snapshotless and unfulfillable.
- **Historical source observation:** current v5 orders in that checkpoint were held in `policy_review`; no V4 settlement writer, atomic Budget Surplus posting or promotion worker/API was complete. Reassess exact current source before treating this as present implementation status.
- Source implementation and focused regression assertions are committed on PR #169. Latest exact PR head `1ea644d725afa1b4905e7b4555e3ceee14035465` passed CircleCI verify: https://app.circleci.com/workflow/fe8cf07d-af3c-42c0-b374-0ecb4b9329ca/job/cbd67341-96ca-4169-a3e6-e65685090ae7. Its source/test tree is unchanged from `d82ad5f...`, which had one earlier failed run. That earlier failure is unresolved; raw logs require authentication. The branch contains typecheck, lint, automated tests, local D1 migration smoke/rollback/backup-restore checks, Worker build/security checks, and production bundle build in its configured pipeline. The later exact-head run passed these configured steps; the earlier failed run on the same source/test tree remains unexplained. Merchant ancestry evidence is also preserved for guest orders. This does not establish populated remote/production D1 acceptance. Base PR #97 remains failed. No local Termux run or separate manual D1 replay is claimed.
- No production migration, gate activation, collection, payout, settlement, merge or deployment occurred.

## Verification requirements

Run the focused commission-gate and order-snapshot tests, then typecheck, UI checks, lint, and the relevant full test suite. Record exact commands and results. A code commit or a CI run without executed steps is not evidence of passing tests. Keep the branch unmerged and do not deploy until separately authorized.


## Historical static lifecycle audit — 2026-11-21 (superseded by owner amendment 2026-11-24)

This section records source inspection only; it is not a runtime or database test result.

- **Order creation:** `placeOrder` is defined in `src/lib/api/order.functions.ts` and re-exported by `commerce.functions.ts`. The storefront is the inspected UI caller and supplies the status observed from `getCommissionLaunchStatus`; the server independently reads the protected Worker binding and compares the observed state for new requests. The branch's route inventory found no second direct order-insert writer in the inspected API and route modules. This does not certify uninspected external workers, dynamically constructed SQL, or future writers.
- **Merchant acceptance:** `updateOrderStatus` delegates acceptance to `acceptMerchantOrderAtomically`. That helper changes only the order state and appends an actor-bound acceptance event. It does not create commission allocation, accrual, reserve, or snapshot rows. Thus a snapshotless pre-launch order may be accepted, but acceptance does not authorize financial completion.
- **Merchant cancellation:** cancellation delegates to `cancelMerchantOrderAtomically`, which atomically cancels pending/accepted orders, restores inventory, and appends the actor-bound event; route journey cancellation is also recorded where applicable. No commission snapshot or payout is created by this helper.
- **Fulfillment:** the `fulfilled` branch in `order-fulfillment.functions.ts` loads the complete commission snapshot and calls `hasValidBuyerPaidCommissionOrderSnapshot` before allocation planning. Missing or invalid snapshots return a fail-closed response before financial allocation. The existing database guard remains an independent invariant.
- **Customer order history:** `getMyOrders` and `getMyOrderDetails` return commission fields as nullable snapshot data. `src/routes/account.tsx` renders the commission and buyer-payable lines only when `commission_snapshot_required === 1`; it does not display a zero or estimated commission for snapshotless pre-launch orders.
- **Merchant dashboard:** `orderAmount` uses the commission snapshot display path only when `commission_snapshot_required === 1`; otherwise it displays the merchant-listed amount with the existing historical-precision caveat.
- **Public launch status:** `getCommissionLaunchStatus` returns only the boolean `enabled` and sets `Cache-Control: private, no-store`. The protected environment variable itself is not returned.

### Historical lifecycle conclusion — superseded

The inspected state transitions are internally consistent with the default-closed gate: pre-launch orders can be placed and accepted without a commission snapshot; cancellation remains available with inventory restoration; fulfillment is blocked until a valid immutable snapshot exists. This is intentionally not changed by this audit. Before any real pre-launch order is accepted as an operational business workflow, the owner must approve a reconciliation procedure for snapshotless orders; do not synthesize a historical 2.5% snapshot or bypass the fulfillment guard. The project currently has no confirmed transactions, and this audit creates none.

### Evidence status

- **SOURCE-OBSERVED:** API exports, the order/acceptance/cancellation/fulfillment helpers, customer account rendering, and the merchant dashboard rendering were inspected on this branch.
- **NOT EXECUTED:** no Bun test, typecheck, lint, build, D1 migration test, or end-to-end transaction was run. Hosted CI remains unavailable when GitHub assigns no runner and reports no executed steps.
- **NO RUNTIME CHANGE:** this entry documents the audit only. No policy, code, migration, order, inventory, commission, reserve, reward, TAHAWY, or production state was changed.


## Agent effect-boundary cross-check — 2026-11-21

This is a bounded source inspection of the agent execution/evidence path, not a runtime test.

- `agent-control-plane.functions.ts` writes only agent control-plane tables: `agent_audit_events`, `agent_registry`, `agent_capability_definitions`, `agent_capability_grants`, `agent_approval_records`, `agent_approval_events`, `agent_reviewer_grants`, `agent_reviewer_grant_events`, and `agent_review_notifications`.
- `begin-agent-effect-execution.server.ts`, `commit-verified-agent-effect.server.ts`, and `recover-agent-effect-execution.server.ts` write only agent effect/attempt and audit tables. Their observed write targets do not include orders, commission allocations, reserves, referral ledgers, TAHAWY, or Budget Surplus.
- `prepare-agent-effect.server.ts` records a bounded proposal; `authorize-no-approval-agent-effect.server.ts` records scoped authorization; `read-authorized-agent-effect.server.ts` releases the approved payload to its exact workload; and `record-agent-effect-verification-evidence.server.ts` records read-only verifier evidence. These are not domain-owned commerce or financial commit commands.
- The inspected source does not establish a registered mutating provider adapter or a domain command bridge from agent effects into commerce/finance. The existing architecture contract explicitly requires such a bridge to be separately implemented, scoped, and tested before activation.

**Conclusion:** no agent-side direct commerce/financial writer was found in the inspected files. This supports the default-closed commission gate but is not proof that no external worker, separately deployed service, dynamically constructed SQL path, or future adapter exists. Keep agent-driven commerce/finance effects disabled until the domain-owned command boundary and its tests exist.

**Evidence status:** source inspection only; no worker, provider, order, ledger, test, migration, merge, or deployment was executed by this cross-check.


## Financial API surface cross-check — 2026-11-21

A further bounded inspection covered `commission.functions.ts`, `referral-settlement.functions.ts`, `budget-surplus.functions.ts`, and `tahawy.functions.ts`, plus the referral settlement writer and V3 fulfillment-settlement coordinator.

- `commission.functions.ts` exposes historical-rate restatement preview/readback and preview-recording only. Its write targets are the preview and preview-component tables; its response explicitly reports no receivable, cash collection, beneficiary payable, or settlement enabled.
- The owner referral materialization endpoint validates a fulfilled order, its single matching commission allocation, four held component accruals, reserve identity/amount, immutable policy versions, and route/referral evidence before writing held reward/reclassification records. The writer does not release the source reserve, change accrual payout states, move money, or enable payouts.
- The V3 referral endpoint prepares evidence and a settlement plan for a fulfilled enrolled order; its explicit boundary keeps referral reserve release, reward payout, SWENETR issuance, and live-currency movement disabled.
- The inspected TAHAWY account-choice path records a claim/route-choice book entry only; direct live-currency choice is rejected, and issuance/live-currency settlement remain disabled. The compensation endpoints operate on controlled compensation cases/return entries, not an enabled cash-transfer rail.
- Budget-surplus correction endpoints are owner/reviewer correction workflow records. No enabled cash collection or payout operation was identified in these inspected API surfaces.

**Conclusion:** the inspected owner settlement APIs can materialize held accounting entitlements from already fulfilled, snapshot-backed orders, but they do not establish a live cash collection or payout path. They cannot manufacture a qualifying fulfilled order from a snapshotless pre-launch order. This is source inspection only; it does not certify every external integration or future code path.

## CI verification checkpoint — 2026-11-22

- CircleCI `ci/circleci: verify` completed successfully on PR #97 head `41b78f895b9b7fb03cdca7f2d207c3cdca3e45a3`: https://app.circleci.com/workflow/6c9b4918-389a-4382-acc7-1e2f9904beeb/job/fabdb64d-c5bb-47a2-a23c-c5afdfb451d4.
- The configured verify workflow runs the repository's `bun run test`, typecheck, lint, UI/adaptation checks, Worker build, server transport, currency precision runtime, HTTP/RPC security, local D1 migration/rollback/backup-restore rehearsals, and production bundle build. The focused `tests/commission-launch-gate.test.ts` is included by the repository test glob.
- This is CI verification of the code on the stated PR head, not a production launch or a Worker deployment. The protected setting remains unset/false by default; no real order, commission snapshot, reserve, reward, or payout was created.
- The detailed per-test CircleCI log is not currently available through the connected GitHub interface. Therefore this checkpoint records the successful configured suite, but does not claim a separately inspected per-test transcript.
- **Documentation-head reconciliation:** the intermediate documentation-only head `b9f9826fba6c6bfa9e5c878cd2aa1c353ebdcfa2` reported CircleCI failure; the following documentation-only head `d300f1b62e217014d484c632e4b8680c67b7c48b` reports CircleCI success: https://app.circleci.com/workflow/074fb6b7-2c4b-434c-9fe2-f37b359e497c/job/a1489d4d-cf37-42af-baeb-7f0890371278. The exact cause of the intermediate failure remains unknown because its log was inaccessible. No source/test files changed between the successful source/test checkpoint and these documentation-only commits.

## Latest documentation-head status — 2026-11-22

- PR #97 documentation-only heads `f9d325631c9f8876fd93d59654ff83184135a3bf` and `6a712872e763d767d03e3cd82b7c4ef1ee8a0773` both reported CircleCI verify failure; exact logs were inaccessible, so the cause is unknown.
- The source/test checkpoint `41b78f895b9b7fb03cdca7f2d207c3cdca3e45a3` remains the last confirmed green source/test tree before the later targeted full-suite fixture corrections. The docs-only failures do not prove those source/test changes failed.


## 2026-11-28 — forward-only source correction required

- PR #202 exact head `78676ad8df7c482c28b3b10356ffc28fcb71c8d8` was inspected: `src/lib/api/order.functions.ts` sets `commissionSnapshotRequired = 1` unconditionally, and migration 0296 requires a complete exact TAHAWY snapshot on every new idempotent insert. This violates Issue #79 while the gate is OFF.
- PR #204 exact head `e14beeb98911c1ad6f4c9db848be0711d0024eb4` also bypasses the protected preview gate in the storefront and repeats unconditional API/database snapshot behavior. Issue #207 tracks this conflict; the PR #202 finding was added to that issue on 2026-11-28.
- Required correction: use the protected server binding and exact-match fail-closed helper; preserve ordinary order placement and immutable commercial/currency snapshots while OFF; persist `commission_snapshot_required=0`, the `commission_basis_minor=0` database-only sentinel and V1 referral provenance; keep commission destination/policy/rate/payer/split/amount and TAHAWY snapshot fields NULL; reject stale-page new submissions after resolving committed idempotent retries; add a forward-only migration replacing the 0296 insert guard so it accepts only fully snapshotless OFF rows or complete exact ON snapshots. Do not edit migration 0296 and do not weaken the fulfillment guard.
- Keep the gate OFF. No collection, settlement, payout, production D1 migration, deployment or public release is authorized.


## Historical-vs-current reading rule — 2026-11-28

Sections explicitly labeled historical/superseded preserve the 2026-11-24 implementation proposal and source evidence. They do not authorize fulfillment of snapshotless orders, unconditional commission snapshots while OFF, or commission preview while OFF. The current OFF/ON contract is the controlling rule at the top of this document and in Issue #79. For new orders, the server must enforce that contract and the database must independently enforce it through a forward-only replacement insert guard.
