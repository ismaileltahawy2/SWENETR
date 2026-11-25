# Commission Currency Precision Snapshot — 2026-11-25

## Status

Architecture gap identified during review of PR #169 at commit `3af77956393580fdfd1d0502cd2b3b97a50e5d72`.

**Implementation gate: blocked pending a canonical, versioned currency-definition source.** No precision value is inferred from a currency code, formatted display, locale, or current runtime library.

## Evidence from the current schema and flow

- `migrations/0002_commerce_core.sql` stores `products.currency` and `orders.currency` as three-character currency codes; it has no minor-unit precision or currency-definition version.
- `migrations/0279_commission_pending_vault_and_gate_independent_snapshots.sql` copies the currency code into the pending commission vault and binds it to the order, but does not snapshot precision.
- `migrations/0281_pending_destination_and_budget_surplus_ledgers.sql` stores currency code and `amount_minor` in destination and pending Budget Surplus rows, but no precision or definition-version reference.
- `src/lib/api/order.functions.ts` reads the product currency and uses the product's minor-unit price directly. It does not load a currency precision definition.
- `src/lib/commerce/commission-pending-destination-ledger-writer.ts` currently receives the currency code and writes it to pending rows; it has no precision input or immutable order precision to bind against.

## Required design

1. Add a canonical currency-definition registry with:
   - ISO-style currency code;
   - integer minor-unit precision;
   - immutable definition version;
   - explicit approval/active state and source/evidence reference;
   - append-only history. A definition change creates a new version; it never rewrites old definitions.
2. At order creation, resolve exactly one approved active definition server-side. Reject unsupported, ambiguous, inactive, or missing definitions before stock reservation.
3. Snapshot the resolved currency code, precision, and definition version onto the order in the same atomic order-creation batch. Bind idempotent retries to the same snapshot.
4. Copy the exact snapshot into the pending commission-vault envelope and its integrity hash. Do not recalculate old orders from the current registry.
5. Persist the same precision and definition version on every pending destination line and pending Budget Surplus entry. Insert guards must prove equality with the immutable order and vault snapshots.
6. Include precision/version in the destination-plan evidence digest and commit marker. Reconciliation must reject mixed versions or any line whose currency, precision, or definition version differs from its order.
7. Keep FX/display conversion completely separate. FX rates must not participate in commission calculation or ledger precision.
8. Preserve integer minor-unit arithmetic. Precision defines the scale used to interpret minor units; it must not change the amount or distribute a remainder differently.
9. Keep pending entitlements separate from collected cash. This design does not authorize promotion, posting, collection, payout, settlement, or owner disposition.

## Migration and rollout constraints

- Legacy orders and vault records remain explicitly unversioned; never backfill them by consulting today's currency registry.
- New commission-bearing orders must fail closed if no approved currency definition exists.
- A new forward-only migration must add order snapshot fields, vault snapshot fields, pending-line fields, and pending-surplus fields, with immutable/no-replace guards and exact cross-table matching.
- Order placement, idempotency reconciliation, pending-vault creation, fulfillment batching, migration fixtures, and changelog must be updated together.
- Currency registry administration must be server-side and owner-authorized. A client-supplied precision is never authoritative.
- Before authoring the migration, locate or establish the canonical source and approval workflow for currency definitions. Do not seed arbitrary global currency precisions or silently assume every three-letter code is supported.

## Verification contract (authored only until the owner resumes tests)

Required tests include: approved definition resolution; unknown/inactive/ambiguous definition rejection before stock decrement; immutable order precision/version; idempotent retry snapshot equality; vault/order mismatch rejection; pending destination and surplus precision equality; old-order snapshot preservation after a new currency-definition version; mixed-version reconciliation rejection; and no writes to collected-cash ledgers.

Automated tests remain paused by owner direction. No test execution is implied by this document.
