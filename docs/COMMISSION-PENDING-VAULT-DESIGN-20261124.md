> **HISTORICAL DESIGN — NOT THE CURRENT LAUNCH-GATE CONTRACT (2026-11-28).** This 2026-11-24 design records a superseded gate-independent snapshot and gate-closed fulfillment model. Do not implement its statements that orders may be fulfilled while the gate is OFF, that new orders always receive commission snapshots, or that such fulfillment writes pending-vault rows. The controlling current behavior is [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md): OFF allows ordinary order creation/merchant acceptance without commission, payer, split, amount or TAHAWY snapshots; snapshotless orders are blocked from fulfillment. ON allows the current versioned snapshot path for new orders. Pending-vault promotion, funded posting, reserve release, settlement and payout are separate gates. The 50/10/20/20 destination policy and independent V4 referral pools remain defined by [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). All remaining sections below are retained as dated design/source history, not current operational acceptance criteria.


# Pending Commission Vault — Design Contract (2026-11-24)

## Owner-approved behavior

The commission launch gate is a ledger-posting control, not a commerce availability control.

- Order creation, merchant acceptance, and fulfillment continue while the gate is closed.
- Every new ordinary-sale order receives the complete immutable v5 snapshot at placement: gross basis, 250bp total commission, buyer and seller shares, buyer payable, seller net, currency, and all policy versions.
- If fulfillment occurs while the gate is closed, the full commission entitlement and immutable fulfillment-time attribution evidence are persisted in a dedicated vault in the same atomic database batch as the fulfilled transition. New orders snapshot the owner-approved destination-policy version at placement; migration 0280 adds a conserved destination plan/hash and evidence digest to new vault rows; migration 0281 writes every normalized destination line and the pending Budget Surplus entitlement subset, then commits a completeness marker in that same atomic batch. Existing pre-0280 vault rows remain not_snapshotted in `policy_review`; do not infer or rewrite their historical plan.
- Reopening the gate permits controlled promotion of pending vault entries into the normal allocation and beneficiary ledgers, exactly once.
- The vault and its pending destination/Budget Surplus subledgers are accounting holds only. Pending Budget Surplus is an unfunded entitlement classification, not collected cash or a spendable balance. They do not collect money, pay beneficiaries, release reserves, or settle a balance.
- Existing v4 historical buyer-paid snapshots remain immutable.

## Owner-approved destination allocation — 2026-11-24 (supersedes conflicting drafts)

The owner has explicitly resolved the full destination allocation of the 2.50% gross-sale commission. Percentages below are percentages of the **total commission amount**, not of gross sale value:

| Destination | Share of total commission |
|---|---:|
| SWENETR project | 50% |
| Merchant Association | 10% |
| Horizontal transaction referral — merchants only | 20% |
| Vertical registration/referral trees of the two transaction sides | 20% |
| **Total** | **100%** |

The resulting amounts relative to gross sale value are respectively 1.25%, 0.25%, 0.50%, and 0.50% when the total commission rate is 2.50%.

### Horizontal merchant referral
- The horizontal 20% pool is exclusively for eligible merchants participating as prior/referring merchants in the transaction route.
- The merchant executing the transaction is excluded and receives no share from this pool.
- Preserve the existing eligibility, distinct-merchant deduplication, route evidence, stockout/restock entitlement limits, and equal division among eligible entitled merchants.
- If no eligible horizontal merchant exists, transfer the entire unearned horizontal amount immediately to the SWENETR Budget Surplus ledger.

### Vertical referral — two-sided allocation
- The vertical 20% pool is initially divided equally between the two transaction sides: 10% of the total commission pool per side.
- The executing account on either side is excluded. Distribution starts at the first eligible verified vertical referrer above/after that executor in that side's actual ancestry chain.
- Within each eligible tree, apply the previously approved geometric root-to-leaf weights 1:2:4:8:...; the closer/lower referrer receives twice the immediately higher ancestor's weight. Normalize over the actual eligible ancestry chain and use deterministic integer-minor-unit remainder allocation.
- If one side has no eligible vertical tree, reallocate that side's entire 10% share to the other side's eligible vertical tree, so that tree receives the full 20% vertical pool.
- If neither side has an eligible vertical tree, transfer the entire vertical 20% pool immediately to Budget Surplus.
- Any residual amount for which no eligible beneficiary exists is transferred immediately to Budget Surplus; never pay an executor or unrelated/ineligible account.

### Association and Budget Surplus
- The Association receives 10% of the total commission pool, distributed under the existing exact verified product-identity/specification and merchant-eligibility rules. If no eligible Association beneficiary exists, transfer that amount immediately to Budget Surplus.
- General rule: **any commission amount with no eligible entitled beneficiary is transferred immediately to the separate SWENETR Budget Surplus ledger.** Do not leave it pending for a hypothetical claimant, redirect it to an ineligible recipient, or classify it as an ordinary operating budget.
- Record each transfer atomically and idempotently with source allocation, amount, transaction currency, reason code, evidence/reference and policy version. Keep Budget Surplus as a distinct destination separate from user wallets; TAHAWY is exact sub-minor-unit precision within the original currency context, not a parallel ledger.

### Preservation and implementation boundary
- This owner decision governs new policy versions only. Existing order, allocation, ancestry, reserve, and settlement snapshots remain immutable; do not rewrite or retrospectively redistribute historical rows without a separate explicit restatement instruction.
- The exact payer split (new v3 TAHAWY buyer 1.25% / seller 1.25%) is independent of this destination allocation; legacy v5 integer-minor fields are compatibility projections only.
- This approval resolves the destination percentages and beneficiary routing rules. It does not claim that code, migrations, UI, tests, or CI already comply. Keep payout/promotion disabled until the versioned implementation, migration compatibility, conservation, idempotency, and recovery tests pass.

## Required state machine

`accepted -> fulfilled + vault_pending -> promoted`

For a gate-open fulfillment, the existing direct atomic posting path may remain, provided it has the same exact snapshot validation and conservation guarantees.

Vault row states:

- `pending`: immutable entitlement and approved allocation envelope saved; no destination ledger posting exists.
- `promoted`: all expected destination ledger records and audit evidence exist and reconcile exactly.
- `policy_review`: no financial destination has been posted. A new row may have `destination_plan_status='snapshot_approved_pending'` and a verified immutable plan/hash, but remains in policy_review until V4 allocation/enrollment/settlement and Budget Surplus posting are integrated and accepted. Pre-0280 rows remain `not_snapshotted` and require explicit audited reconciliation; never infer their destination policy.
- `needs_review`: promotion encountered an integrity conflict; no blind retry or partial overwrite is allowed.

A vault record must never be deleted or rewritten. State transitions are append-only events or guarded state changes with immutable transition evidence.

## Vault record contract

One unique vault record per order, protected by a unique `order_id` and deterministic idempotency key. It must bind:

1. Order ID, merchant ID, product/canonical-product identity, fulfillment event, and allocation policy version.
2. Merchant gross basis, currency, total commission, buyer commission, seller commission, buyer payable, and seller net.
3. Commission policy/rate/payer/split versions and the exact immutable order snapshot digest.
4. Destination-allocation policy identifier/version and full fulfillment-time destination plan (project, vertical referral, horizontal merchant referral, Association, Budget Surplus/review holds, referral reserve classification, and TAHAWY component values/rule version) for new V2 orders. The plan and evidence hashes are stored in the vault envelope; pre-0280 orders with no destination version remain not_snapshotted in `policy_review`.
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
- v3 exact TAHAWY payer snapshots apply to new ordinary-sale orders. Legacy v5 integer-minor fields are compatibility projections only. The gate does not alter the 250bp total or 125bp/125bp payer policy.
- The payer split is independent from destination allocation. New destination allocation is owner-approved at 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical. Existing V3 broad-mechanism transfers are historical and must not be used for new V4 plans.
- No historical order is backfilled into the vault and no old commission is repriced by this work.


## Destination-allocation policy dependency — approved policy, implementation incomplete

The exact v3 TAHAWY payer split (buyer 1.25% / seller 1.25%) is independent of destination allocation. The owner approved the complete 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical schedule on 2026-11-24, including immediate Budget Surplus routing for every amount without an eligible beneficiary. Pure destination and V4 minor-unit/TAHAWY planners now exist, but are not integrated into the order snapshot, fulfillment, enrollment or settlement writers. Gate reopening is necessary but not sufficient for promotion: each vault record must carry the exact approved destination-policy version and a persisted complete destination plan. Existing rows without that version remain in policy_review; this hold does not block order creation or fulfillment.

## Required verification matrix

- Gate closed: create order, accept order, fulfill order, and confirm the order reaches fulfilled.
- Gate closed: complete v3 exact TAHAWY payer snapshot is stored, legacy v5 minor-unit projections remain non-authoritative, and gross remains unchanged.
- Gate closed: one vault row exists; no destination allocation/component/reward/reserve/surplus rows exist.
- Gate closed: fulfillment and client retries reconcile to the same vault row/digest.
- Gate open: ordinary direct allocation path remains unchanged and does not create a vault row.
- Reopen with a reconciled destination policy: pending entry promotes exactly once and destination sums equal the commission snapshot.
- Reopen before V4 enrollment/settlement and atomic Budget Surplus writer integration is accepted: entry stays in policy_review; no financial postings are created.
- Concurrent promotion and repeated promotion: no duplicate destination rows.
- Promotion interruption before commit and after commit: safe recovery by persisted evidence.
- Tampered payload, snapshot mismatch, partial destination rows: fail closed into review.
- Close/reopen cycles: pending rows remain pending while closed; promoted rows remain promoted.
- v4 historical buyer-only order compatibility and immutability.
- Adaptation contract validates the new gate-independent snapshot and vault state machine.


## Implementation touchpoints — source review 2026-11-24

| Layer | Current source state | Remaining acceptance |
|---|---|---|
| Order placement | `src/lib/api/order.functions.ts` always writes the v5 shared-payer snapshot for new idempotent orders. Merchant gross remains separate. The client gate boolean no longer controls snapshot creation. | Confirm through exact-head Worker/D1 execution, retries, and currency-precision coverage. |
| Order schema | Migration 0279 adds the append-only `commission_pending_vault`, validates the immutable order snapshot and JSON payload fields, blocks normal allocation insertion while an order is vault-held, and permits the vault as the alternative fulfillment anchor. | Run clean and populated D1 migration tests, foreign-key checks, second-apply, interrupted rollback and pre-0279 upgrade preservation. |
| Fulfillment coordinator | `src/lib/api/order-fulfillment.functions.ts` routes v5 orders and closed-gate orders through one atomic vault batch: vault insert, accepted-to-fulfilled transition, stockout route evidence/session/event where applicable, and terminal no-posting guard. Retry verifies payload/snapshot digests and persisted route evidence. | Exercise actual D1 batch atomicity, concurrent retries, lost responses, route/non-route fulfillment and historical v4 cases. |
| Attribution evidence | Vault payload stores route/channel evidence, Association identity/candidate evidence, and role-bound merchant/customer referral ancestry. Merchant ancestry is captured even for guest orders; guest customer ancestry is explicitly marked not applicable. Unverified/incomplete ancestry fails closed. | Prove evidence completeness and immutability under changing roles, referral edges, product identity and Association eligibility. |
| UI/read models | Homepage copy now explains that a closed gate does not block order placement and that snapshots are retained without implying collection. Merchant dashboard no longer presents destination allocation as a posted or activated entitlement; the owner-approved split remains gated until V4 integration is accepted. | Verify rendered UI and buyer/seller order-history displays against v4/v5 snapshots. |
| Tests/adaptation | Focused vault contract tests, order snapshot tests, UI copy tests and adaptation checks have been updated. | Exact-head CircleCI is currently pending; the prior source/test head reported failure. Raw logs are not accessible through the connected GitHub view. No local Bun/Termux run is claimed. |
| Promotion | No promotion worker/API exists. Vault rows are constrained to `policy_review`; no destination allocation is posted. The legacy V2 materialization and V3 preparation endpoints now explicitly reject vault-held orders before allocation/enrollment reads. | The 100% destination policy is resolved. Order and pending-vault destination versions/plans are now snapshotted for new V2 orders. Next add destination version to allocation snapshots, integrate V4 minor-unit and TAHAWY planning with evidence-bound enrollment/settlement and atomic Budget Surplus posting, then design the append-only promotion ledger/state mechanism and test exactly-once recovery. |

## Current implementation checkpoint — 2026-11-24

The source branch contains migration 0280, immutable order destination-version snapshots, gate-closed fulfillment capture of the V2 destination plan and evidence digests, normalized pending destination/Budget Surplus subledgers, and a final completeness marker. The separate exact v3 TAHAWY payer snapshot/cancellation integration is documented in the 2026-11-27 implementation updates and migrations 0296/0297; it must not be confused with completion of V4 destination enrollment/settlement persistence. Currency precision/version snapshots are checked at each pending line and again at destination-plan commit. The commit marker now freezes both normalized subledgers against later inserts, and fulfilled-order replay re-verifies the vault policy pointer, plan digest, unique commit, line totals, and Budget Surplus mirror totals. The legacy V2 materialization and V3 preparation endpoints refuse pending-vault orders; no promotion API or worker exists. The V4 minor-unit and TAHAWY settlement planners remain pure; V4 enrollment/evidence/settlement persistence and atomic Budget Surplus posting are not yet integrated. Vault rows remain in `policy_review`; `snapshot_approved_pending` means the plan was captured, not that funds were allocated or paid. Source-contract tests were added but remain unexecuted. The current CircleCI and Termux checks must be read at their exact source heads; no hosted D1 application, populated remote D1 upgrade, production migration, financial activation, merge or deployment is claimed.

## Safety boundary

This design does not authorize launch-gate activation, live payment collection, payout, escrow, settlement, reserve release, production migration, deployment, or PR merge. The pending vault is not a wallet and does not represent money already collected.
