# Commission launch gate — default closed

**Status:** implementation and configured CI verification passed on source/test head `41b78f895b9b7fb03cdca7f2d207c3cdca3e45a3`. The intermediate documentation-only head `b9f9826fba6c6bfa9e5c878cd2aa1c353ebdcfa2` reported CircleCI failure, but the next documentation-only head `d300f1b62e217014d484c632e4b8680c67b7c48b` reports CircleCI success: https://app.circleci.com/workflow/074fb6b7-2c4b-434c-9fe2-f37b359e497c/job/a1489d4d-cf37-42af-baeb-7f0890371278. No source/test files changed between the successful source/test checkpoint and these documentation-only commits. No deployment or financial activation is authorized.
**Decision date:** 2026-11-21.

## Purpose

The approved 2.5% buyer-paid commission policy and its existing calculation, allocation, and immutable snapshot model remain intact. This gate controls only when the buyer-facing preview and order-level commission snapshot may operate. It is not a commission-rate change and does not authorize deployment, public release, collection, payout, or settlement.

## Authoritative switch

The server reads the protected Worker variable `SWENETR_COMMISSION_LAUNCH_ENABLED`. The gate opens only when its value is exactly the string `true`. Missing, empty, malformed, differently-cased, or otherwise unexpected values are treated as OFF. The value is never accepted from browser input. The variable must remain unset/false until the project owner explicitly orders launch.

## OFF behavior

- Storefront commission preview is hidden. The UI obtains the status from a cache-disabled server function; request failure also results in a hidden preview.
- The order-creation server function independently evaluates the protected switch. Hiding the UI is not treated as authorization.
- Each new order request also carries the launch state observed by the page. The server compares it with the protected switch and rejects a new submission if the setting changed after the page loaded; this prevents an unseen fee or stale preview. Existing idempotent retries are reconciled first and retain their original immutable terms.
- Orders may retain their merchant-listed gross price, but the order insert writes `commission_snapshot_required=0` and NULL for every commission policy, payer, rate, split, and amount snapshot field.
- The database's existing snapshot insert guard accepts this snapshotless form. The order-creation audit sentinel checks the expected OFF state and still verifies the creation event and any stockout-route evidence.
- The existing fulfillment database guard continues to prevent fulfillment of an order without a complete buyer-paid snapshot. This invariant is intentionally unchanged; snapshotless pre-launch orders cannot enter commission allocation or fulfillment until separately reconciled under an approved process.

## ON behavior after explicit owner authorization

The existing 2.5% calculation and immutable buyer-paid snapshot path remains in force. The server continues to reject unsupported currency precision, and the snapshot records 250 basis points. Existing order lifecycle, stock reservation, route evidence, idempotency, allocation, and historical snapshots are not redesigned.

## Verification requirements

Run the focused commission-gate and order-snapshot tests, then typecheck, UI checks, lint, and the relevant full test suite. Record exact commands and results. A code commit or a CI run without executed steps is not evidence of passing tests. Keep the branch unmerged and do not deploy until separately authorized.


## Static lifecycle audit — 2026-11-21

This section records source inspection only; it is not a runtime or database test result.

- **Order creation:** `placeOrder` is defined in `src/lib/api/order.functions.ts` and re-exported by `commerce.functions.ts`. The storefront is the inspected UI caller and supplies the status observed from `getCommissionLaunchStatus`; the server independently reads the protected Worker binding and compares the observed state for new requests. The branch's route inventory found no second direct order-insert writer in the inspected API and route modules. This does not certify uninspected external workers, dynamically constructed SQL, or future writers.
- **Merchant acceptance:** `updateOrderStatus` delegates acceptance to `acceptMerchantOrderAtomically`. That helper changes only the order state and appends an actor-bound acceptance event. It does not create commission allocation, accrual, reserve, or snapshot rows. Thus a snapshotless pre-launch order may be accepted, but acceptance does not authorize financial completion.
- **Merchant cancellation:** cancellation delegates to `cancelMerchantOrderAtomically`, which atomically cancels pending/accepted orders, restores inventory, and appends the actor-bound event; route journey cancellation is also recorded where applicable. No commission snapshot or payout is created by this helper.
- **Fulfillment:** the `fulfilled` branch in `order-fulfillment.functions.ts` loads the complete commission snapshot and calls `hasValidBuyerPaidCommissionOrderSnapshot` before allocation planning. Missing or invalid snapshots return a fail-closed response before financial allocation. The existing database guard remains an independent invariant.
- **Customer order history:** `getMyOrders` and `getMyOrderDetails` return commission fields as nullable snapshot data. `src/routes/account.tsx` renders the commission and buyer-payable lines only when `commission_snapshot_required === 1`; it does not display a zero or estimated commission for snapshotless pre-launch orders.
- **Merchant dashboard:** `orderAmount` uses the commission snapshot display path only when `commission_snapshot_required === 1`; otherwise it displays the merchant-listed amount with the existing historical-precision caveat.
- **Public launch status:** `getCommissionLaunchStatus` returns only the boolean `enabled` and sets `Cache-Control: private, no-store`. The protected environment variable itself is not returned.

### Lifecycle conclusion and unresolved operating constraint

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

- Current PR #97 head `f9d325631c9f8876fd93d59654ff83184135a3bf` reports CircleCI `ci/circleci: verify = failure`; the exact failed-job log is inaccessible, so the cause remains unknown.
- Compared with the green source/test head `41b78f895b9b7fb03cdca7f2d207c3cdca3e45a3`, the only changed file is this document. Compared with the preceding docs-only green head `d300f1b62e217014d484c632e4b8680c67b7c48b`, the only delta is two documentation-line edits.
- This status does not change the independently green source/test checkpoint, but the current exact PR head is not considered green until its own verify job succeeds.
