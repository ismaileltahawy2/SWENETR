# Commission launch gate — proposed default-closed policy (owner approval pending)

> **Approval status:** This is the proposal implemented by PR #210, not an owner-approved policy. It reverses the previously approved contract in which the gate controls commission-ledger posting/promotion only, while order creation, acceptance, and fulfillment continue with immutable commission snapshots and pending-vault treatment. Do not merge or deploy this reversal until the owner explicitly approves it.

**Controlling owner amendment — 2026-11-28.** This amendment supersedes the 2026-11-24 gate-independent snapshot/fulfillment behavior recorded in earlier sections and design drafts. The 2026-11-24 text is historical only wherever it conflicts with this document.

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
5. Persist **no commission-specific basis or snapshot**: `commission_basis_minor` remains NULL, as do commission policy/rate/payer/split/amount fields, destination-policy snapshots, TAHAWY payer fields, and commission preview values.
6. Do not infer a commission amount from the commercial total, and do not create a pending-vault entitlement.
7. Block fulfillment of snapshotless orders at both the API and database boundaries. An order created while OFF remains snapshotless and unfulfillable even if the gate is later switched ON. The customer must create a new order after the gate is explicitly enabled.
8. Do not backfill, upgrade, or mutate an OFF order during idempotent replay or when the gate changes.

The commercial `unit_price_minor` and `total_minor` remain intact. `commission_basis_minor` is a commission-only field and must remain NULL while OFF.

## ON behavior — only after explicit owner authorization

1. Show the buyer-facing preview using the server-authorized launch state.
2. For each new order, persist the complete immutable v5 shared-payer snapshot: 250 basis points total, 125 basis points buyer, 125 basis points seller, buyer payable total, seller net, currency and policy versions.
3. Persist the exact v3 TAHAWY payer snapshot and its canonical JSON/hash, bound to the idempotency key, merchant, gross, currency precision, and currency-definition version.
4. Persist the approved destination-policy version and evidence-bound plan required by the pending-vault contract.
5. Reject stale pages, incomplete snapshots, mismatched hashes, unsafe arithmetic, and any payer/split mismatch.
6. Permit fulfillment only after the complete order snapshots pass server and database guards. Fulfillment writes the immutable entitlement and destination evidence to the pending vault/subledgers atomically.

Opening the gate does **not** authorize buyer collection, beneficiary payout, settlement, reserve release, pending-vault promotion, production migration, deployment, or public release. The pending vault remains an accounting hold in `policy_review` until its destination, settlement, recovery, and promotion implementation is separately accepted.

## Fulfillment and replay invariants

- Snapshotless OFF orders cannot transition to fulfilled; the API rejects them before building a ledger batch and the database fulfillment trigger independently rejects them.
- A later gate opening does not create snapshots for existing OFF orders.
- A new order created while ON must carry both the complete v5 snapshot and exact TAHAWY payer snapshot.
- Idempotent replay returns the original persisted commercial/commission state. It never recalculates a fee or upgrades a snapshotless order.
- Fulfilled-order replay is read-only and validates the persisted vault/ledger evidence; it never rebuilds or duplicates the entitlement.
- No order snapshot, currency definition, payer snapshot, or fulfillment evidence is rewritten in place.

## Forward-only database corrections

- Migration 0302 replaces the historical exact-TAHAWY payer insert guard from migration 0296. OFF idempotent orders must have a NULL commission basis and no TAHAWY payer snapshot; ON orders must carry the exact complete TAHAWY snapshot.
- Migration 0303 replaces the historical v5 idempotent-order insert guard from migration 0279. OFF idempotent orders must be fully snapshotless for commission purposes; ON orders must carry the complete exact v5 shared-payer snapshot.
- Migrations 0296 and 0279 remain unchanged. Existing fulfillment guards remain in force and continue blocking snapshotless orders.
- The source API and storefront use the protected server setting. The order-fulfillment API explicitly blocks `commission_snapshot_required !== 1` before constructing the pending-vault batch.

## Superseded 2026-11-24 behavior

The following earlier statements are no longer controlling and must not be reintroduced:
- “The gate controls posting/promotion only.”
- “Every new order receives a complete v5 snapshot regardless of gate state.”
- “Fulfillment continues while the gate is closed.”
- “A gate-closed fulfillment writes an entitlement to the pending vault.”

Those statements describe the previously approved gate-independent design. PR #210 proposes reversing that contract; the reversal remains unapproved pending explicit owner decision.

## Verification status

The proposal is being reviewed on `fix/commission-default-closed-policy-20261128`. Its OFF/ON guards, storefront preview condition, snapshotless fulfillment rejection, and regression fixtures are not owner-approved and remain blocked from merge or deployment.

**No tests have been run on this correction branch yet.** The prior full-suite failures are being addressed at source and fixture level before any test execution, as directed. Do not describe the branch as passing, verified, or ready to merge until the exact-head test run finishes with exit code 0 and the full required checks are evidenced.

No merge, production migration, collection, payout, settlement, pending-vault promotion, deployment, or public release is authorized by this document.
