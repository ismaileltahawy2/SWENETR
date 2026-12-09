> **Owner amendment — 2026-11-28 (controlling):** The commission gate is default-OFF. OFF orders may be created and accepted with immutable commercial price/currency snapshots but no commission snapshots; they cannot be fulfilled while OFF. After the protected gate opens, the next authorized fulfillment attempt activates the same accepted order in place by attaching the complete v5 and exact TAHAWY snapshots from the original stored gross, quantity, currency precision and currency-definition version. The order ID, idempotency key, merchant price, quantity, currency, stock reservation and attribution remain unchanged; no replacement order is created. Activation is one-way, compare-and-set, append-audited and idempotent. The subsequent fulfillment writes the pending vault according to this design. Gate opening alone does not authorize collection, payout, settlement, reserve release or pending-vault promotion.

# Pending Commission Vault — Design Contract (2026-11-24)

## Database-boundary hardening addendum — 2026-12-09

The following forward-only guards strengthen existing exact TAHAWY source invariants; they do not change the owner-approved commission rate, payer split, destination split, or vault state machine.

- Migration 0341 corrects the horizontal 20% largest-remainder tie rank so the equal vertical remainder retains its earlier priority. This fixes a false rejection of a valid conserved plan; it does not authorize a different allocation.
- Migration 0342 binds the v3 partial-cancellation remaining payer share and incremental cancelled payer share to their respective exact gross values at 1.25% each. Existing 0297–0299 rules continue to require an immutable order snapshot, complete canonical decimal fields, equality of payer shares and sequential conservation. Historical rows without the v3 rule remain on their original compatibility path.
- Migrations 0343/0344 bind the one-way activation of an existing gate-OFF order to exact equal 1.25% TAHAWY shares, a total equal to twice either share, zero payer-split surplus, and an exact supported v3 payer-rule version. These guards are additional to the 0305/0310/0339 activation snapshot and compare-and-set guards.
- The commission launch gate remains OFF. No commission snapshot is attached, entitlement is posted/funded, vault is promoted, reserve released, beneficiary settled or paid by the creation of these migrations.
- Regression sources cover exact values, one-unit tampering, legacy NULL-version compatibility, unsupported/missing activation versions, and the maximum safe gross boundary. The integrated gate test applies the 0343/0344 triggers after 0339.
- Verification for the latest source/test SHA `8eaff44cc54d5ed32f6385b18622b692babd9b87` remains incomplete: Verify SWENETR and DroidRunner runs `48226056647` and `48226056648` are skipped by the explicit no-tests hold. No Bun suite or D1 replay/rollback/backup result is claimed. Skipped jobs are not passes.

## Owner-approved behavior

The commission launch gate is a ledger-posting control, not a commerce availability control.

- Order creation and merchant acceptance continue while the gate is closed; fulfillment does not.
- New OFF orders retain the immutable commercial gross, quantity, currency precision and currency-definition version, while all commission-specific snapshot fields remain NULL and `commission_snapshot_required=0`.
- Once the gate is ON, the authorized fulfillment path activates the same accepted order in place. It computes the v5 and exact TAHAWY snapshots solely from the stored commercial snapshot, validates gross conservation, and atomically records the one-way snapshot update plus `commission_snapshot_activated` event. A compare-and-set conflict or partial prior snapshot fails closed; no second order is created.
- The same fulfillment request then continues through the existing atomic vault flow. The vault stores the immutable commission entitlement and fulfillment-time evidence with the fulfilled transition. Existing pre-0280 vault rows remain `not_snapshotted` in `policy_review`; do not infer or rewrite their historical plan.
- Pending vault promotion remains a separate, exactly-once operation requiring its own approved policy and evidence; opening the gate does not promote or pay anything.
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
- Record each transfer atomically and idempotently with source allocation, amount, transaction currency, reason code, evidence/reference and policy version. Keep Budget Surplus separate from TAHAWY and user wallets.

### Preservation and implementation boundary
- This owner decision governs new policy versions only. Existing order, allocation, ancestry, reserve, and settlement snapshots remain immutable; do not rewrite or retrospectively redistribute historical rows without a separate explicit restatement instruction.
- The payer split (new v5 buyer 1.25% / seller 1.25%) is independent of this destination allocation.
- This approval resolves the destination percentages and beneficiary routing rules. It does not claim that code, migrations, UI, tests, or CI already comply. Keep payout/promotion disabled until the versioned implementation, migration compatibility, conservation, idempotency, and recovery tests pass.

## Required state machine

`pending/accepted (gate OFF, snapshotless) -> accepted + in-place snapshot activation (gate ON) -> fulfilled + vault_pending -> promoted`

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

## Gate-closed order retention and in-place activation

1. The protected server-side switch is authoritative; never trust a browser-supplied gate value.
2. While OFF, order placement stores the merchant's original gross, quantity, currency, precision and approved currency-definition version. Commission basis, v5 policy/payer fields, TAHAWY payer snapshot and commission snapshot-required flag remain NULL/0.
3. Merchant acceptance may proceed while OFF. Fulfillment must stop before inventory/accounting finalization and must not create a pending-vault row. Full cancellation remains available; partial cancellation remains append-only and records zero commission deltas while the order is snapshotless.
4. After ON, the merchant's next fulfillment attempt targets the same accepted order ID and idempotency key. If pre-gate partial adjustments exist, derive their effective commission/TAHAWY impact from the newly activated original snapshot without rewriting those adjustment rows. Re-read the protected switch and original order row, require every commission snapshot field to be NULL, and derive the v5 + exact TAHAWY snapshots only from the immutable stored commercial fields.
5. In one atomic compare-and-set batch, transition `commission_snapshot_required` from 0 to 1, persist every validated commission/payer/referral-policy field, and append `commission_snapshot_activated`. Preserve the original order ID, product, merchant, customer, gross, unit price, quantity, currency, currency precision/definition, referral attribution and stock reservation.
6. If another request wins the compare-and-set, do not overwrite it. Re-read and validate the already activated snapshot or return a retry/review response. Never calculate a second snapshot over a partial or conflicting state.
7. Continue the same request through the normal atomic vault fulfillment flow. Vault insertion, fulfilled transition, fulfillment evidence, destination-plan projections and terminal guards retain their existing atomic/idempotent guarantees.
8. The activation transition does not collect commission or create funded beneficiary, reserve, settlement, payout or Budget Surplus cash entries. Those remain subject to separate authorization.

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
- The payer split is independent from destination allocation. New destination allocation is owner-approved at 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical. Existing V3 broad-mechanism transfers are historical and must not be used for new V4 plans.
- No historical order is backfilled into the vault and no old commission is repriced by this work.


## Destination-allocation policy dependency — approved policy, implementation incomplete

The payer split (buyer 1.25% / seller 1.25%) is independent of destination allocation. The owner approved the complete 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical schedule on 2026-11-24, including immediate Budget Surplus routing for every amount without an eligible beneficiary. Pure destination and V4 minor-unit/TAHAWY planners now exist, but are not integrated into the order snapshot, fulfillment, enrollment or settlement writers. Gate reopening is necessary but not sufficient for promotion: each vault record must carry the exact approved destination-policy version and a persisted complete destination plan. Existing rows without that version remain in policy_review; this hold does not block order creation or fulfillment.

## Required verification matrix

- Gate closed: create and accept the order; retain original gross/currency snapshots, leave all commission snapshots NULL/0, and do not fulfill or create a vault row.
- Gate closed: repeated placement/acceptance attempts resolve to the same order ID and idempotency key without duplicate stock reservation.
- Gate open: fulfillment of the previously accepted OFF order activates that same order in place; no replacement order is created and all commercial fields remain unchanged.
- Activation: reject partial snapshot state, tampered commercial fields, unapproved currency-definition version, wrong gate value, and concurrent compare-and-set conflicts; append exactly one activation audit event.
- Activation replay: validate the existing complete snapshot and continue/reconcile the same order without duplicating the activation event or commission snapshot.
- Gate open: a new order created after opening receives complete v5 + exact TAHAWY snapshots at placement.
- After activation: one vault row is written atomically with fulfillment; no funded collection, payout or settlement occurs.
- Reopen with a reconciled destination policy: pending entry promotes exactly once and destination sums equal the commission snapshot.
- Reopen before V4 enrollment/settlement and atomic Budget Surplus writer integration is accepted: entry stays in policy_review; no financial postings are created.
- Concurrent promotion and repeated promotion: no duplicate destination rows.
- Promotion interruption before commit and after commit: safe recovery by persisted evidence.
- Tampered payload, snapshot mismatch, partial destination rows: fail closed into review.
- Close/reopen cycles: pending rows remain pending while closed; promoted rows remain promoted.
- v4 historical buyer-only order compatibility and immutability.
- Adaptation contract validates OFF snapshotless retention, ON in-place activation, and the pending-vault state machine.


## Implementation touchpoints — source review 2026-11-24

| Layer | Current source state | Remaining acceptance |
|---|---|---|
| Order placement | `src/lib/api/order.functions.ts` writes commercial/currency snapshots for every order; OFF orders remain commission-snapshotless, while new ON orders receive v5 + exact TAHAWY snapshots. | Verify OFF/ON inserts, idempotent replay and original commercial snapshot preservation. |
| Order schema | Migration 0279 adds the append-only `commission_pending_vault`, validates the immutable order snapshot and JSON payload fields, blocks normal allocation insertion while an order is vault-held, and permits the vault as the alternative fulfillment anchor. | Run clean and populated D1 migration tests, foreign-key checks, second-apply, interrupted rollback and pre-0279 upgrade preservation. |
| Fulfillment coordinator | While OFF, snapshotless orders cannot fulfill. After ON, the handler activates the same accepted order in place with a compare-and-set v5/TAHAWY snapshot plus audit event, then continues through the atomic pending-vault fulfillment batch. | Verify activation race/replay, commercial-field immutability, vault batch atomicity, route/non-route fulfillment and historical v4 cases. |
| Attribution evidence | Vault payload stores route/channel evidence, Association identity/candidate evidence, and role-bound merchant/customer referral ancestry. Merchant ancestry is captured even for guest orders; guest customer ancestry is explicitly marked not applicable. Unverified/incomplete ancestry fails closed. | Prove evidence completeness and immutability under changing roles, referral edges, product identity and Association eligibility. |
| UI/read models | Homepage copy explains that a closed gate does not block order placement. Merchant dashboard keeps the original accepted order available; its fulfillment action activates that same order after ON. Destination allocation remains a pending-vault hold, not a posted entitlement. | Verify rendered UI and buyer/seller order-history displays against v4/v5 snapshots and activation states. |
| Tests/adaptation | Added SQLite migration coverage and source-contract assertions for in-place activation, original gross preservation, partial-snapshot rejection and one-way gate state. | These latest activation tests have not been run in this correction pass; no local Bun/Termux result is claimed. |
| Promotion | No promotion worker/API exists. Vault rows are constrained to `policy_review`; no destination allocation is posted. The legacy V2 materialization and V3 preparation endpoints now explicitly reject vault-held orders before allocation/enrollment reads. | The 100% destination policy is resolved. Order and pending-vault destination versions/plans are now snapshotted for new V2 orders. Next add destination version to allocation snapshots, integrate V4 minor-unit and TAHAWY planning with evidence-bound enrollment/settlement and atomic Budget Surplus posting, then design the append-only promotion ledger/state mechanism and test exactly-once recovery. |

## Current implementation checkpoint — 2026-11-24

The current branch retains migration 0280, immutable destination-version snapshots, normalized pending destination/Budget Surplus subledgers and completeness markers. OFF orders are commercial-only and cannot fulfill. After ON, the same accepted order is activated in place from its original commercial snapshot and then routed through the pending-vault fulfillment coordinator; no replacement order is created. Currency precision/version snapshots are checked at pending lines and destination-plan commit. The commit marker freezes normalized subledgers, and fulfilled-order replay re-verifies the vault policy pointer, plan digest, unique commit, line totals and Budget Surplus mirrors. The legacy V2 materialization and V3 preparation endpoints refuse pending-vault orders; no promotion API or worker exists. V4 minor-unit and TAHAWY settlement planners remain pure; V4 enrollment/evidence/settlement persistence and atomic Budget Surplus posting are not yet integrated. Vault rows remain in `policy_review`; `snapshot_approved_pending` means the plan was captured, not that funds were allocated or paid. Activation regression coverage has been added but not run on this head. No local Bun/Termux run, hosted D1 application, populated remote D1 upgrade, production migration, financial activation, merge or deployment is claimed.

## Safety boundary

This design does not authorize launch-gate activation, live payment collection, payout, escrow, settlement, reserve release, production migration, deployment, or PR merge. The pending vault is not a wallet and does not represent money already collected.
