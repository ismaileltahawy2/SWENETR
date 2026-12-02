# Commission launch gate — default closed with in-place order activation

> **Owner-approved amendment — 2026-11-28:** The default-closed proposal is approved with one required lifecycle correction: orders created while the gate is OFF remain the original orders and are activated in place after the protected gate opens. The system must never ask the customer to create a replacement order.

The gate controls commission preview, creation of commission snapshots, and fulfillment eligibility. OFF permits ordinary order creation and merchant acceptance using immutable commercial price/currency snapshots, but creates no commission snapshot and blocks fulfillment. In the current #218 schema, `commission_basis_minor=0` is a storage sentinel for this no-snapshot state; it is not a commission basis, charge, merchant gross, or entitlement. Other commission policy/rate/payer/split/amount fields, destination-policy snapshots, and TAHAWY payer snapshot fields remain absent. Once ON, the next authorized fulfillment attempt activates the same accepted order by attaching the complete v5 and exact TAHAWY snapshots from its stored gross, quantity, currency precision, and currency-definition version; it then continues the original fulfillment flow. Activation is compare-and-set, append-audited, and idempotent. It must not change order ID, idempotency key, merchant gross, quantity, currency, currency precision, currency-definition version, stock reservation, customer, or referral attribution.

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
5. Persist **no commission snapshot**. Set `commission_basis_minor=0` as the schema's no-snapshot sentinel; this zero is not a fee basis or amount. Leave commission policy/rate/payer/split/amount fields, destination-policy snapshots, TAHAWY payer fields, and commission preview values absent.
6. Do not infer a commission amount from the commercial total, and do not create a pending-vault entitlement.
7. Block fulfillment of snapshotless orders at both the API and database boundaries while OFF.
8. Preserve full and partial cancellation rights while OFF. A partial cancellation is an append-only commercial adjustment with zero commission deltas because no commission snapshot exists yet; it does not rewrite the original order snapshot.
9. When the gate later opens, the next authorized fulfillment attempt activates the same accepted order in place from its original commercial snapshot. It derives commission only for the remaining quantity after validating the pre-gate adjustment chain. Do not create a replacement order, re-reserve stock, or change its idempotency key.

The commercial `unit_price_minor` and `total_minor` remain intact. While OFF, `commission_basis_minor=0` is only the no-snapshot storage sentinel; it must never be interpreted as the commercial gross or as a commission amount.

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
- Activation requires the recognized OFF sentinel state (`commission_snapshot_required=0`, `commission_basis_minor=0`, and no other commission/payer/TAHAWY snapshot fields), exact v5 and TAHAWY snapshot validation, a compare-and-set predicate, and preservation of all commercial order fields. Partial or conflicting states fail closed for review.
- A new order created while ON must carry both the complete v5 snapshot and exact TAHAWY payer snapshot at placement.
- Idempotent replay never creates a replacement order, changes the original idempotency key, or recalculates an already activated snapshot.
- Fulfilled-order replay is read-only and validates persisted vault/ledger evidence; it never rebuilds or duplicates the entitlement.
- Existing activated snapshots and currency definitions are immutable except for separately governed append-only quantity-adjustment revisions.

## Forward-only database corrections

- Migration 0302 replaces the historical exact-TAHAWY payer insert guard from migration 0296. Its original NULL-based OFF contract is historical; migration 0316 supersedes the OFF basis representation with `commission_basis_minor=0` while retaining the no-snapshot requirement for TAHAWY payer fields.
- Migration 0303 replaces the historical v5 idempotent-order insert guard from migration 0279. Migration 0316 forward-updates the OFF guard to accept the zero-basis sentinel while requiring all other commission snapshot fields to remain absent; ON orders must carry the complete exact v5 shared-payer snapshot.
- Migrations 0296, 0279, 0302, and 0303 remain unchanged as historical migration records. Migration 0316 is the active forward correction for the zero-basis OFF sentinel and its activation/cancellation guards; do not edit applied migrations.
- Migration 0305 established the one-way `commission_snapshot_required` 0-to-1 activation transition. Migration 0316 updates the related guards for the zero-basis sentinel while preserving original commercial order fields and requiring a complete exact v5/TAHAWY snapshot.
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
