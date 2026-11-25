# Commission Currency Precision Snapshot — 2026-11-25

## Status

Architecture gap identified during review of PR #169 at commit `3af77956393580fdfd1d0502cd2b3b97a50e5d72`.

**Source gate resolved; schema and writer propagation authored; owner activation and verification remain pending.** SIX Group is the official ISO 4217 Maintenance Agency and publishes current List One (currency/fund codes and minor units) free of charge. Its official standards page identifies SIX as the authoritative maintenance source and links current List One XML/XLS. The existing product-creation path currently hardcodes EGP and stores prices as `Math.round(price * 100)`, so the first implementation scope can be restricted to EGP only. SIX's official ISO 4217 amendment records Egypt / EGP / numeric 818 / minor unit 2. No other currency is implicitly enabled.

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
4. Copy the exact snapshot into the pending commission-vault envelope and its integrity hash. Do not recalculate old orders from the current registry. The initial allowlist must contain only EGP until other product-price entry and validation paths are converted to registry-backed minor-unit handling.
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
- Seed only the verified EGP record from SIX's ISO 4217 List One; retain the source-list URL, retrieval/effective date, numeric code 818, minor unit 2, and immutable definition version. Keep all other codes unsupported. Currency-definition activation or replacement remains owner-authorized, append-only, and evidence-backed. SIX source: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html ; official amendment evidence for EGP 818 / minor unit 2: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/amendments/dl_currency_iso_amendment_70.pdf .

## Verification contract (authored only until the owner resumes tests)

Required tests include: approved definition resolution; unknown/inactive/ambiguous definition rejection before stock decrement; immutable order precision/version; idempotent retry snapshot equality; vault/order mismatch rejection; pending destination and surplus precision equality; old-order snapshot preservation after a new currency-definition version; mixed-version reconciliation rejection; and no writes to collected-cash ledgers.

Automated tests remain paused by owner direction. No test execution is implied by this document.

## 2026-11-25 implementation checkpoint

- Added migration `0282_currency_definition_precision_snapshots.sql` with an append-only `currency_definition_versions` registry. The only seeded code is EGP / numeric 818 / precision 2, with SIX provenance. Its initial state is `source_verified_pending_owner_approval`; no owner identity or approval is fabricated.
- Added owner-only status and approval server actions plus a private owner-center control. The owner can inspect the current EGP definition state; approval requires `SWENETR_OWNER_USER_ID`, a written reason, and an explicit confirmation phrase. It appends a separate approved version and updates existing EGP product definition pointers in the same D1 batch. It does not rewrite any order.
- New product creation requires an approved registry version. New idempotent commission orders snapshot precision and definition version before inventory decrement; the database guard rejects missing/mismatched snapshots.
- Pending commission vault, destination lines, and pending Budget Surplus entries now carry the same precision/version pair. Fulfillment explicitly holds legacy orders whose currency precision snapshot is absent rather than inferring it from the current registry.
- Authored migration tests for source-pending state, legacy-order preservation, pre-approval rejection, post-approval acceptance, and vault-payload equality. Updated existing destination-writer fixtures and added a static contract test.
- **Not verified:** no tests, lint, typecheck, build, migration execution, CI, or live D1 operation was run. These changes remain unverified source edits on the draft PR. No money movement or cash posting was enabled.
