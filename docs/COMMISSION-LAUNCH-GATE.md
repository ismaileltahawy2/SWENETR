# Commission launch gate — default closed with in-place order activation

> **Owner-approved amendment — 2026-11-28:** The default-closed proposal is approved with one required lifecycle correction: orders created while the gate is OFF remain the original orders and are activated in place after the protected gate opens. The system must never ask the customer to create a replacement order.

> **Storage-sentinel reconciliation — 2026-12-04:** This notice supersedes every conflicting statement below that says `commission_basis_minor` must be NULL while the gate is OFF. The current forward migration chain (0316, tightened by 0329) uses `commission_snapshot_required=0` and `commission_basis_minor=0` as a database storage sentinel only, while requiring the exact closed-state V1 registration-tree and V1 referral-distribution identifiers as the pre-activation compare-and-set condition. On activation, the same order retains registration-tree V1 and advances referral distribution to V2 plus destination policy V2. The sentinel is not gross, commission basis, fee, payable amount or entitlement. All other commission destination/policy/rate/payer/split/amount and TAHAWY payer snapshot fields remain NULL. Snapshotless orders remain blocked from fulfillment while OFF.

> **Guest-order identity blocker — 2026-12-09 (owner decision required):** The in-place activation state machine is currently usable only for orders that already carry a valid authenticated customer identity. Ordinary non-stockout guest checkout can create an order with `customer_user_id=NULL`; migrations 0070 and 0317 make that field immutable after insertion, and the fulfillment API rejects a NULL customer identity before checking the commission gate. Registration/login do not attach existing orders, and customer order history filters by the authenticated customer ID. Therefore a guest order may be accepted but cannot currently be fulfilled or claimed later, whether it was created while the commission gate was OFF or ON. This document does not silently change that policy. Owner must decide whether guest checkout is disabled, a verified one-time account-claim mechanism is approved, or guest fulfillment without buyer-side ancestry is explicitly approved with its vertical-pool treatment. Do not bypass the immutable identity guard or infer a financial fallback.

> **Database arithmetic hardening — 2026-12-09:** Forward-only migrations 0343/0344 strengthen the database boundary for existing-order activation. During the only permitted `commission_snapshot_required: 0 → 1` transition, the effective trigger recomputes each equal TAHAWY payer share as stored gross minor units × 1,250,000, verifies the combined total as twice either share, requires zero payer-split surplus, and rejects a missing or unsupported v3 TAHAWY payer-rule version. These guards supplement the 0305/0310/0339 snapshot/identity/compare-and-set chain; they do not open the gate or authorize fulfillment, collection, posting, promotion, settlement, payout or deployment. Source/test presence is not verification: the current exact-head jobs remain held/skipped pending owner authorization.

The gate controls commission preview, creation of commission snapshots, and fulfillment eligibility. OFF permits ordinary order creation and merchant acceptance using immutable commercial price/currency snapshots, but leaves commission-specific fields NULL and blocks fulfillment. Once ON, the next authorized fulfillment attempt activates the same accepted order by attaching the complete v5 and exact TAHAWY snapshots from its stored gross, quantity, currency precision, and currency-definition version; it then continues the original fulfillment flow. Activation is compare-and-set, append-audited, and idempotent. It must not change order ID, idempotency key, merchant gross, quantity, currency, currency precision, currency-definition version, stock reservation, customer, or referral attribution.

The gate opening does not itself authorize collection, payout, settlement, reserve release, pending-vault promotion, deployment, or public release. Pending-vault and financial operations remain subject to their separate approval and evidence requirements.

## Purpose and scope

The protected launch gate controls buyer-facing commission preview, creation of commission-specific order snapshots, and eligibility for fulfillment. It does not disable ordinary commercial order creation or merchant acceptance. It does not authorize collection, payout, settlement, reserve release, pending-vault promotion, production deployment, or public launch.

The active ordinary-sale policy remains 2.50% of merchant gross, with the buyer and seller each bearing 1.25%. The exact TAHAWY payer snapshot is the authoritative precision record when the gate is ON. Existing historical v4/v5 snapshots are immutable; this amendment does not rewrite them.

## Authoritative switch

The server reads the protected Worker binding `SWENETR_COMMISSION_LAUNCH_ENABLED`.

- Only the exact string `true` opens the gate.
- Missing, empty, malformed, differently cased, whitespace-padded, or any other value means OFF.
- Browser input is never authoritative.
- A page loaded under one gate state must be rejected for a new submission if the protected server state has changed.
- An already committed idempotent replay is resolved against its original immutable order state before comparing the current page's observed gate state.

The binding must remain unset/false until the owner explicitly authorizes opening the gate.

## OFF behavior — default state

1. Hide the buyer-facing commission preview and fee line.
2. Allow ordinary commercial order creation and merchant acceptance under their normal validation, inventory, currency, and idempotency rules.
3. Persist the immutable commercial snapshot only: merchant unit price, quantity, merchant gross total, currency, currency precision, and currency-definition version.
4. Set `commission_snapshot_required=0`.
5. Persist **no commission snapshot**: `commission_basis_minor=0` is the storage sentinel required by the current database guard, not a commission basis or fee. Require the exact closed-state V1 registration-tree and V1 referral-distribution identifiers in the activation compare-and-set; activation retains registration-tree V1 and advances referral distribution/destination policy to V2. Commission destination/policy/rate/payer/split/amount fields, TAHAWY payer fields and commission preview values remain NULL.
6. Do not infer a commission amount from the commercial total, and do not create a pending-vault entitlement.
7. Block fulfillment of snapshotless orders at both the API and database boundaries while OFF.
8. Preserve full and partial cancellation rights while OFF. A partial cancellation is an append-only commercial adjustment with zero commission deltas because no commission snapshot exists yet; it does not rewrite the original order snapshot.
9. When the gate later opens, the next authorized fulfillment attempt activates the same accepted order in place from its original commercial snapshot. It derives commission only for the remaining quantity after validating the pre-gate adjustment chain. Do not create a replacement order, re-reserve stock, or change its idempotency key.

The commercial `unit_price_minor` and `total_minor` remain intact. `commission_basis_minor=0` is a storage sentinel only while OFF; it must never be treated as gross, commission basis, fee or entitlement.

## ON behavior — only after explicit owner authorization

1. Show the buyer-facing preview using the server-authorized launch state.
2. For each new order, persist the complete immutable v5 shared-payer snapshot: 250 basis points total, 125 basis points buyer, 125 basis points seller, buyer payable total, seller net, currency and policy versions.
3. Persist the exact v3 TAHAWY payer snapshot and its canonical JSON/hash, bound to the idempotency key, merchant, gross, currency precision, and currency-definition version.
4. Persist the approved destination-policy version and evidence-bound plan required by the pending-vault contract.
5. Reject stale pages, incomplete snapshots, mismatched hashes, unsafe arithmetic, and any payer/split mismatch.
6. Permit fulfillment only after the complete order snapshots pass server and database guards. Fulfillment writes the immutable entitlement and destination evidence to the pending vault/subledgers atomically.

Opening the gate does **not** authorize buyer collection, beneficiary payout, settlement, reserve release, pending-vault promotion, production migration, deployment, or public release. The pending vault remains an accounting hold in `policy_review` until its destination, settlement, recovery, and promotion implementation is separately accepted.

## Fulfillment and replay invariants

- Snapshotless OFF orders cannot transition to fulfilled while the gate remains OFF.
- When ON, the authorized fulfillment path may activate an accepted snapshotless order in place, using only its immutable stored commercial snapshot. It appends `commission_snapshot_activated` in the same atomic batch as the one-way snapshot transition.
- Activation requires a fully snapshotless prior commission state, exact v5 and TAHAWY snapshot validation, a compare-and-set predicate, and preservation of all commercial order fields. Partial or conflicting states fail closed for review.
- A new order created while ON must carry both the complete v5 snapshot and exact TAHAWY payer snapshot at placement.
- Idempotent replay never creates a replacement order, changes the original idempotency key, or recalculates an already activated snapshot.
- Fulfilled-order replay is read-only and validates persisted vault/ledger evidence; it never rebuilds or duplicates the entitlement.
- Existing activated snapshots and currency definitions are immutable except for separately governed append-only quantity-adjustment revisions.

## Forward-only database corrections

- Migrations 0302 and 0303 established the earlier forward-only default-OFF insert shape. Their original NULL-basis wording is superseded by migration 0316, which adopts the zero storage sentinel and requires V1 registration-tree/referral-distribution values in the closed pre-activation state; in-place activation verifies that state and advances referral distribution/destination policy to V2 while retaining registration-tree V1. Migration 0329 narrows the closed state to exact accepted values. The current chain, not the intermediate wording here, controls the active database shape.
- Migrations 0296 and 0279 remain unchanged. Migrations 0302 and 0303 continue validating snapshotless OFF inserts and complete ON inserts.
- Migration 0305 validates the one-way 0-to-1 activation transition, preserving the original commercial order fields and requiring a complete exact v5/TAHAWY snapshot.
- Migration 0307 preserves append-only partial-cancellation eligibility for OFF snapshotless orders with zero commission deltas; after activation, fulfillment derives the effective commission for the remaining quantity without rewriting those adjustments.
- The source API and storefront use the protected server setting. The fulfillment handler rejects activation while OFF and performs in-place activation before constructing the pending-vault fulfillment batch when ON.

## Superseded 2026-11-24 behavior

The following earlier statements are no longer controlling and must not be reintroduced:
- “The gate controls posting/promotion only.”
- “Every new order receives a complete v5 snapshot regardless of gate state.”
- “Fulfillment continues while the gate is closed.”
- “A gate-closed fulfillment writes an entitlement to the pending vault.”

Those statements describe the earlier gate-independent design and are superseded by the owner-approved default-OFF lifecycle above: commercial order creation/acceptance remains available, fulfillment is blocked while OFF, and the same accepted order is activated in place after ON.

## Verification status

The implementation is committed on `fix/commission-default-closed-policy-20261128` and remains Draft/open for review. The source now performs one-way in-place activation of the same accepted order after the protected gate opens, and the migration guards preserve the commercial snapshot. The latest source-contract assertions cover the activation path and reject replacement-order instructions.

**Verification status — 2026-11-28:** GitHub reports `ci/circleci: verify` **success** on the exact current PR #213 head `d3d37cc08e7a5a27f4e05d68d06f78d262f1881b`. The checked-in CircleCI job executes UI/adaptation checks, lint, typecheck, the full `bun run test` suite, local D1 migration smoke test, interrupted-migration rollback rehearsal, backup/restore rehearsal, Cloudflare build, server transport, HTTP RPC security, currency-precision runtime checks, and production build. This exact-head success is CI evidence; it does not replace the remaining source review or constitute approval to merge. No separate local Termux run is recorded. Keep PR #213 Draft/open until source review and policy reconciliation are complete. No production migration, collection, payout, settlement, pending-vault promotion, deployment, or public release is authorized.

No merge, production migration, collection, payout, settlement, pending-vault promotion, deployment, or public release is authorized by this document.
