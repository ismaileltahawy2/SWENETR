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

- `pending`: immutable entitlement and allocation envelope saved; no destination ledger posting exists.
- `promoted`: all expected destination ledger records and audit evidence exist and reconcile exactly.
- `policy_review`: the payer snapshot and fulfillment evidence are preserved, but destination allocation policy is unresolved; promotion is prohibited until an owner-approved version is recorded.
- `needs_review`: promotion encountered an integrity conflict; no blind retry or partial overwrite is allowed.

A vault record must never be deleted or rewritten. State transitions are append-only events or guarded state changes with immutable transition evidence.

## Vault record contract

One unique vault record per order, protected by a unique `order_id` and deterministic idempotency key. It must bind:

1. Order ID, merchant ID, product/canonical-product identity, fulfillment event, and allocation policy version.
2. Merchant gross basis, currency, total commission, buyer commission, seller commission, buyer payable, and seller net.
3. Commission policy/rate/payer/split versions and the exact immutable order snapshot digest.
4. Destination-allocation policy identifier/version and full fulfillment-time destination plan (project, vertical referral, horizontal merchant referral, Association, Budget Surplus/review holds, referral reserve classification, and TAHAWY component values/rule version) when the policy is owner-approved and unambiguous. If the destination policy is unresolved, store an explicit policy-review state instead of inventing component amounts.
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
- The payer split is independent from the internal 50/20/20/10 destination allocation.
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

## Current source-level defect (confirmed by static review)

On the current PR #169 branch, order placement sets `commission_snapshot_required=0` when the gate is closed and writes null commission snapshot fields. The fulfillment handler currently always builds the normal allocation plan, and migration 0278 requires a commission allocation for fulfillment. Thus the current implementation does not satisfy the owner-approved closed-gate behavior.

## Safety boundary

This design does not authorize launch-gate activation, live payment collection, payout, escrow, settlement, reserve release, production migration, deployment, or PR merge. The pending vault is not a wallet and does not represent money already collected.
