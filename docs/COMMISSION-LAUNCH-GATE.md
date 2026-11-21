# Commission launch gate — default closed

**Status:** implemented on `fix/commission-reserve-terminal-states`; verification pending.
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
