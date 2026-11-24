# Pending Commission Vault — Design Contract (2026-11-24)

## Owner-approved behavior

The commission launch gate is a ledger-posting control, not a commerce availability control.

- Order creation, merchant acceptance, and fulfillment continue while the gate is closed.
- Every new ordinary-sale order receives the complete immutable v5 snapshot at placement: gross basis, 250bp total commission, buyer and seller shares, buyer payable, seller net, currency, and all policy versions.
- If fulfillment occurs while the gate is closed, the full commission entitlement and its complete fulfillment-time allocation plan are persisted in a dedicated pending vault in the same atomic database batch as the fulfilled transition.
- Reopening the gate permits controlled promotion of pending vault entries into the normal allocation and beneficiary ledgers, exactly once.
- The vault is an accounting hold only. It does not collect money, pay beneficiaries, release reserves, or settle a balance.
- Existing v4 historical buyer-paid snapshots remain immutable.

## Required state machine

`accepted -> fulfilled + vault_pending -> promoted`

For a gate-open fulfillment, the existing direct atomic posting path may remain, provided it has the same exact snapshot validation and conservation guarantees.

Vault row states:

- `pending`: immutable entitlement and approved allocation envelope saved; no destination ledger posting exists.
- `promoted`: all expected destination ledger records and audit evidence exist and reconcile exactly.
- `policy_review`: the payer snapshot and fulfillment evidence are preserved, but destination allocation policy is unresolved; promotion is prohibited until an owner-approved version is recorded.
- `needs_review`: promotion encountered an integrity conflict; no blind retry or partial overwrite is allowed.

A vault record must never be deleted or rewritten. State transitions are append-only events or guarded state changes with immutable transition evidence.

## Vault record contract

One unique vault record per order, protected by a unique `order_id` and deterministic idempotency key. It must bind:

1. Order ID, merchant ID, product/canonical-product identity, fulfillment event, and allocation policy version.
2. Merchant gross basis, currency, total commission, buyer commission, seller commission, buyer payable, and seller net.
3. Commission policy/rate/payer/split versions and the exact immutable order snapshot digest.
4. Destination-allocation policy identifier/version and full fulfillment-time destination plan (project, vertical referral, horizontal merchant referral, Association, Budget Surplus/review holds, referral reserve classification, and TAHAWY component values/rule version) only when the policy is owner-approved and unambiguous. If the destination policy is unresolved, preserve the full commission amount and attribution evidence in `policy_review`; do not invent component amounts.
5. Exact beneficiary/eligibility decisions and their evidence snapshots (including horizontal-route eligibility and Association identity/product matching), sufficient to preserve fulfillment-time facts if allocation must wait for policy reconciliation.
6. Canonical payload JSON, payload schema version, SHA-256 digest, creation timestamp, and source fulfillment event ID.

The envelope is a typed business snapshot, not serialized SQL statements. It must be sufficient to reproduce the exact destination rows without re-reading mutable product, merchant, referral-tree, stock, identity, or eligibility state.

## Atomic fulfillment while the gate is closed

1. Read the protected server-side gate configuration. Never trust the client boolean as authority.
2. Validate the complete v4/v5 immutable commission snapshot. For new v5 orders, `commission_snapshot_required` must always be 1 regardless of gate state.
3. Capture immutable fulfillment-time attribution/eligibility facts. Build and canonicalize a destination allocation plan only if an owner-approved, unambiguous destination policy version exists; otherwise mark the vault entry policy_review and preserve the full commission amount without inventing a split.
4. In one D1 batch: insert the unique pending vault row, transition accepted -> fulfilled under a predicate requiring that vault row, write the fulfilled event/evidence, and write a terminal conservation guard. Do not insert normal commission allocation, component accrual, beneficiary reward, reserve, or budget-surplus destination rows in this branch.
5. A replay must verify the same vault digest and fulfillment evidence; it must not create another vault row or recalculate the original plan.

## Promotion after reopening

1. Require the protected server-side launch gate to be exactly enabled.
2. Select bounded pending rows; claim each row using a compare-and-set transition and a unique promotion idempotency key.
3. Revalidate the vault digest, order snapshot digest, fulfillment event, payload schema, and all amount/currency conservation equations.
4. Reconstruct the normal allocation and destination ledger rows exclusively from the immutable envelope. Do not query mutable eligibility sources to recalculate shares.
5. Before promotion, require both the gate to be open and a reconciled, owner-approved destination-allocation policy version. If that policy remains unresolved, leave the entry in policy_review; gate reopening alone does not authorize guessed allocation. When eligible, insert allocation, component accruals, beneficiary rewards, reserves, surplus/review holds, and audit events in one atomic transaction per vault entry (or a transactionally equivalent D1 batch).
6. Verify exact destination totals and row cardinalities; only then mark the vault row promoted with destination allocation ID and promotion evidence.
7. On uncertain outcome, inspect the persisted allocation and all expected rows. If the full destination set matches, record successful replay; if no destination rows exist, retry safely; if partial or conflicting rows exist, move to `needs_review` and do not guess.

Promotion is idempotent across process restarts, concurrent workers, repeated gate-open events, and gate close/reopen cycles. Closing the gate does not reverse already-promoted rows.

## Historical and compatibility behavior

- v4 buyer-paid snapshots stay byte-for-byte immutable and retain their existing retry/fulfillment semantics.
- v5 shared-payer snapshots apply to new ordinary-sale orders. The gate does not alter the 250bp total or 125bp/125bp payer policy.
- The payer split is independent from destination allocation. The legacy 50/20/20/10 destination schedule is not treated as current until reconciled with the later 20% total referral-pool direction.
- No historical order is backfilled into the vault and no old commission is repriced by this work.


## Destination-allocation policy dependency — owner-policy conflict

The current payer split (buyer 1.25% / seller 1.25%) is independent of the internal destination allocation. Existing 50/20/20/10 destination documentation conflicts with the later owner direction for one 20% total referral pool split into 10% vertical customer path and 10% horizontal merchant path. Until the full destination percentages are reconciled and versioned, the vault must preserve the exact commission amount and fulfillment-time evidence but must not invent a final allocation. Gate reopening is necessary but not sufficient for promotion; an approved destination-allocation version is also required. This policy-review hold does not block order creation or fulfillment.

## Required verification matrix

- Gate closed: create order, accept order, fulfill order, and confirm the order reaches fulfilled.
- Gate closed: complete v5 snapshot is stored and gross remains unchanged.
- Gate closed: one vault row exists; no destination allocation/component/reward/reserve/surplus rows exist.
- Gate closed: fulfillment and client retries reconcile to the same vault row/digest.
- Gate open: ordinary direct allocation path remains unchanged and does not create a vault row.
- Reopen with a reconciled destination policy: pending entry promotes exactly once and destination sums equal the commission snapshot.
- Reopen while destination allocation remains unresolved: entry stays in policy_review; no guessed component or beneficiary rows are created.
- Concurrent promotion and repeated promotion: no duplicate destination rows.
- Promotion interruption before commit and after commit: safe recovery by persisted evidence.
- Tampered payload, snapshot mismatch, partial destination rows: fail closed into review.
- Close/reopen cycles: pending rows remain pending while closed; promoted rows remain promoted.
- v4 historical buyer-only order compatibility and immutability.
- Adaptation contract validates the new gate-independent snapshot and vault state machine.


## Verified implementation touchpoints — source review 2026-11-24

The following files were read directly on the audited branch. These are implementation dependencies, not claims that the new behavior is already implemented.

| Layer | Current source | Required change |
|---|---|---|
| Order placement | src/lib/api/order.functions.ts | It currently sets commission_snapshot_required from the protected gate, requires a client-observed commissionLaunchEnabled boolean, rejects stale page/gate mismatch, and leaves all snapshot amounts NULL when OFF. New orders must persist v5 snapshots independent of the posting gate; the stale client flag must not block commerce. |
| Order schema | migrations/0277_immutable_order_merchant_gross_snapshot.sql and migrations/0278_shared_commission_payer_split.sql | 0277 freezes merchant gross. 0278 accepts v4/v5 snapshots, but still permits a snapshotless insert when the required flag is 0; its fulfillment trigger requires a matching commission_allocations row. A forward-only migration must replace the fulfillment guard with an allocation-or-vault evidence predicate. Do not edit 0277/0278. |
| Fulfillment coordinator | src/lib/api/order-fulfillment.functions.ts | It currently builds the normal allocation insert and full allocation/settlement evidence path for fulfillment. Add a gate-off vault branch while preserving route/eligibility evidence and all existing retry guards. |
| Atomic plan / transition | src/lib/commerce/order-fulfillment-atomic-statement-plan.ts and src/lib/commerce/order-fulfillment-transition-writer.ts | The plan inserts commission_allocations before accepted→fulfilled; the transition SQL requires an allocation ID. Refactor the transition to accept exactly one valid financial anchor: a normal allocation or a pending-vault row. |
| Route evidence | route-fulfilled-evidence-writer.ts and route-chain fulfillment/event writers | Existing evidence binds to commission allocation IDs. The vault branch needs a durable order/fulfillment evidence binding without fabricating an allocation ID. Preserve the stockout journey and executor/participant facts. |
| UI/read models | src/routes/index.tsx, src/routes/account.tsx, src/routes/dashboard.tsx | The homepage currently hides the preview while OFF; account/dashboard display fee shares when snapshot_required=1. Separate stored snapshot presence from whether the held fee is currently displayed as payable/posted. No fee display/collection behavior is inferred from the vault decision alone. |
| Tests/adaptation | tests/commission-launch-gate.test.ts, tests/commerce-security.test.ts, tests/order-merchant-gross-snapshot.test.ts, tests/buyer-paid-commission-pricing.test.ts, scripts/check-adaptation.mjs | The gate unit test checks only exact-string parsing. Commerce-security and adaptation checks currently encode snapshotless OFF behavior and must be revised. Add placement/fulfillment/vault/replay/concurrency/promotion tests. |
| Build/CI | package.json, .circleci/config.yml, .circleci/test-suites.yml | The test command discovers tests/*.test.ts; all 200 current test files use that suffix. The active CircleCI job includes build, tests, local D1 migration/rollback/backup-restore, and Worker/RPC tests for this branch. |

**Critical schema coupling:** the route-fulfilled evidence and route-chain event model currently references commission allocation identity. A vault implementation cannot simply skip allocation insertion and still reuse the existing route evidence writers unchanged. The migration and atomic writer must explicitly model the vault as an alternative financial anchor while preserving the same order/journey/merchant/route attribution and terminal-state guards.


## Current source-level defect (confirmed by static review)

The branch now sets `commission_snapshot_required=1` for new idempotent orders regardless of the commission gate and calculates the v5 shared-payer snapshot in transaction-currency minor units. Migration 0279 adds an immutable `commission_pending_vault`, allows the vault as the alternative fulfillment anchor, and extends stockout journey evidence to support that anchor. The fulfillment handler writes the vault row, order transition, route evidence (when applicable), and terminal guard in one D1 batch; retries verify payload/snapshot hashes and the terminal evidence. Because the destination-allocation policy remains unresolved, current v5 entries are stored in `policy_review` even if the gate is open. No promotion worker/API exists yet. CircleCI verify passed on exact PR head 6b5d407942926ba365ea1d424a596635bda0cb7f: https://app.circleci.com/workflow/fbc55c53-8c4b-4184-84f8-82c8da6a7a00/job/13397881-3ef9-4a39-bca9-658b36c191a9. The source/test tree was unchanged from the preceding 406d5ee source head. Base PR #97 remains failed. No local Bun/Termux run or separate manual D1 replay is claimed.

## Safety boundary

This design does not authorize launch-gate activation, live payment collection, payout, escrow, settlement, reserve release, production migration, deployment, or PR merge. The pending vault is not a wallet and does not represent money already collected.
