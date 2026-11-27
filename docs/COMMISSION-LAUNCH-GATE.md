

## 0. Current-policy clarification — verified absence versus unverified evidence

The phrase “amount without an eligible beneficiary” in the dated checkpoints means **authoritatively verified absence under the relevant component's own evidence contract**, not missing, incomplete, ambiguous, stale or untrusted evidence. Verified absence may route only that component's amount to Budget Surplus under its approved rule. Unverified evidence remains held in `policy_review`; it must never be transferred to another component or classified as surplus. Equal-share indivisible remainders follow the canonical remainder rule and are recorded separately. The launch gate does not override these dispositions and cannot itself activate funded posting, promotion, payout, reserve release or deployment.

> **ACTIVE FINANCIAL ACTIVATION GATE — CURRENT POLICY BOUNDARY (2026-11-27).** The gate may control posting/promotion only; it must not alter the canonical 2.50% shared-payer calculation, immutable destination allocation, independent V4 referral pools or order fulfillment semantics. Current policy: [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). A pending vault record is not a collection, settlement or payout.

# Commission launch gate — default closed

## Current owner amendment — 2026-11-24

The gate controls commission-ledger posting/promotion only. It does not control whether commerce orders may be created or fulfilled, and it does not suppress the immutable commission snapshot on new orders.

- Every new ordinary-sale order must save the exact v3 TAHAWY payer snapshot (buyer 1.25% / seller 1.25%) regardless of gate state, alongside immutable currency/policy provenance. The legacy v5 integer-minor payer fields remain compatibility/display projections and must not override exact v3 payer entitlements.
- With the gate OFF, order creation, merchant acceptance and fulfillment continue. A fulfilled order's commission entitlement, normalized destination lines, and pending Budget Surplus entitlement lines are saved atomically in the pending vault/subledgers; pending surplus is not collected cash and no funded beneficiary/allocation posting is made in this branch.
- With the gate ON, pending vault entries may be promoted only after both an owner-approved destination-allocation policy and an exactly-once promotion implementation exist. Gate reopening alone is insufficient. A direct gate-open fulfillment path may post normally only after the V4 destination-policy snapshot, evidence-bound writers and ledger integration are accepted.
- The vault is an accounting hold. It is not a payment rail and does not collect fees, pay beneficiaries, release reserves or settle balances.
- Historical v4 buyer-paid-full-fee snapshots remain immutable.
- The owner-approved new destination schedule is 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical (10% per transaction side). The vertical pool redistributes only between the two vertical trees; horizontal remains independent. Any amount without an eligible beneficiary moves to Budget Surplus. Migration 0280 and gate-closed fulfillment now capture the approved destination version and evidence-bound plan in the pending vault. V4 enrollment/settlement and atomic Budget Surplus writer integration remains incomplete; keep promotion fail-closed.
- Snapshot existence does not itself authorize buyer-facing fee display, collection, payout or public launch.
- Detailed vault contract: COMMISSION-PENDING-VAULT-DESIGN-20261124.md.


**Historical implementation status (2026-11-21; superseded):** the prior default-off/snapshotless behavior passed configured CI on source/test head `41b78f895b9b7fb03cdca7f2d207c3cdca3e45a3`; that evidence validates only the old gate semantics. It is not evidence for the 2026-11-24 owner amendment or the pending-vault implementation. Current implementation and verification status are recorded below and in the pending-vault design.
**Decision date:** 2026-11-21.

## Purpose

The approved 2.50% ordinary-sale commission rate and exact v3 TAHAWY payer snapshot remain intact; legacy v5 integer-minor fields are compatibility projections only. This gate controls when fulfilled-order commission entitlements are posted/promoted into the normal commission ledgers. It does not block order creation, acceptance or fulfillment, and it does not determine whether a snapshot is calculated or retained. It does not authorize deployment, public release, collection, payout or settlement.

## Authoritative switch

The server reads the protected Worker variable `SWENETR_COMMISSION_LAUNCH_ENABLED`. The gate opens only when its value is exactly the string `true`. Missing, empty, malformed, differently-cased, or otherwise unexpected values are treated as OFF. The value is never accepted from browser input. The variable must remain unset/false until the project owner explicitly orders launch.

## OFF behavior

- The protected server-side switch remains default-off and is never accepted from browser input.
- Storefront commission preview visibility is separate from this ledger gate and remains subject to the explicit launch/disclosure decision. A hidden preview must never be used to omit the required order snapshot.
- New order placement calculates and persists the exact v3 TAHAWY payer snapshot even while the gate is OFF. The snapshot is immutable and includes merchant gross, 250bp total commission, equal 125bp payer amounts, currency precision/definition provenance and policy versions. The legacy v5 integer-minor projection cannot become the authoritative payer amount.
- Order creation and merchant acceptance continue normally, subject to their ordinary validation and stock/idempotency guards.
- Fulfillment also continues. The fulfillment batch must atomically save the complete commission entitlement and immutable fulfillment-time attribution evidence to the pending commission vault. It must not write normal commission allocation, beneficiary, reserve, surplus or settlement rows while the gate is OFF.
- Until the approved V4 destination-policy version and complete destination plan are persisted and verified, preserve the commission amount and attribution evidence in policy_review; do not invent component amounts.
- A fulfillment retry verifies the exact existing vault row, order snapshot digest and fulfillment evidence. It must not recalculate or duplicate the held entitlement.
- No commission is collected, no beneficiary is paid, and no reserve is released by writing the vault record.

## ON behavior after explicit owner authorization

- The protected server switch must be exactly true.
- New gate-open fulfilled orders may use the normal atomic commission-ledger posting path only under a reconciled, versioned destination-allocation policy.
- Pending vault rows are promoted in bounded batches using compare-and-set claims and deterministic idempotency keys. Reconstruct destination rows only from the immutable vault envelope; never recalculate using mutable product/referral/eligibility state.
- Verify all destination totals and row identities before marking a vault entry promoted. Replays must reconcile existing rows, not duplicate them. Partial/conflicting outcomes move to a review state and fail closed.
- Reopening the gate does not itself authorize collection, payout, reserve release, live settlement or deployment.

## Implementation checkpoint — 2026-11-24

- New order placement now persists the exact v3 TAHAWY payer snapshot regardless of gate state and validates the approved immutable currency-definition snapshot; v5 integer-minor payer values remain compatibility projections.
- Migration 0279 adds the append-only commission_pending_vault, permits a matching vault row as the fulfillment anchor, removes the previous EGP-only snapshot restriction, and adds a separate stockout-route vault evidence path.
- The fulfillment handler now stores the immutable snapshot/attribution envelope, transitions the order, writes route evidence when needed, and writes a terminal no-posting guard in one D1 batch. A fulfilled-order retry verifies payload and snapshot SHA-256 digests and route evidence before returning success.
- Current v5 orders are deliberately held in policy_review even if the gate is ON. New orders now carry the immutable destination-policy version and pending-vault plan snapshot, but no V4 settlement writer, atomic Budget Surplus posting or promotion worker/API exists; reopening the gate alone cannot safely allocate or promote these entries.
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
