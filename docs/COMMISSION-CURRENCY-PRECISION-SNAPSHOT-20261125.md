> **Current gate clarification — 2026-11-28:** Currency-definition snapshots are commercial integrity data and remain mandatory for ordinary product/order creation whether the commission gate is OFF or ON. OFF orders retain merchant unit price, quantity, gross total, currency, precision and immutable currency-definition version; commission-only basis and all v5/TAHAWY payer fields remain NULL. After explicit gate authorization, the same accepted order may be activated in place using only those stored commercial snapshots; the original currency definition is never re-read from mutable product state or changed. See [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md).

# Commission Currency Precision Snapshot — 2026-11-25

## Status

Architecture gap identified during review of PR #169 at commit `3af77956393580fdfd1d0502cd2b3b97a50e5d72`.

**Owner authorization expanded on 2026-11-25:** the owner has expressly approved enabling all currencies recognized by the current ISO 4217 currency list, not EGP alone. SIX Group is the official ISO 4217 Maintenance Agency and publishes current List One (currency/fund codes and minor units) free of charge. The implementation must ingest the complete current official list, distinguish actual currencies from fund codes, precious-metal codes, testing codes and other non-currency entries, and activate only valid current currency entries with their published numeric code and minor-unit precision. EGP remains verified as numeric 818 / minor unit 2. This is a blanket owner approval for the official currency set; it does not authorize arbitrary three-letter codes or guessed precision. The current source code and migration still seed EGP only, so broad activation is **not implemented yet**.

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
4. Copy the exact snapshot into the pending commission-vault envelope and its integrity hash. All currently listed ISO 4217 currencies are in the owner-approved scope, but each must be imported from the official source and validated before activation. Do not recalculate any already-created order from the current registry. Product-price entry and validation must use the selected currency's registered precision; no path may retain a hardcoded `* 100` assumption.
5. Persist the same precision and definition version on every pending destination line and pending Budget Surplus entry. Insert guards must prove equality with the immutable order and vault snapshots.
6. Include precision/version in the destination-plan evidence digest and commit marker. Reconciliation must reject mixed versions or any line whose currency, precision, or definition version differs from its order.
7. Keep FX/display conversion completely separate. FX rates must not participate in commission calculation or ledger precision.
8. Preserve integer minor-unit arithmetic. Precision defines the scale used to interpret minor units; it must not change the amount or distribute a remainder differently.
9. Keep pending entitlements separate from collected cash. This design does not authorize promotion, posting, collection, payout, settlement, or owner disposition.

## Migration and rollout constraints

- SWENETR is still being built and has no business orders. Every order created after launch must carry its approved currency precision/version snapshot from inception; no legacy-order compatibility path is part of the intended product behavior.
- New commission-bearing orders must fail closed if no approved currency definition exists.
- A new forward-only migration must add order snapshot fields, vault snapshot fields, pending-line fields, and pending-surplus fields, with immutable/no-replace guards and exact cross-table matching.
- Order placement, idempotency reconciliation, pending-vault creation, fulfillment batching, migration fixtures, and changelog must be updated together.
- Currency registry administration must be server-side and owner-authorized. A client-supplied precision is never authoritative.
- Import the complete current SIX ISO 4217 List One dataset; retain the exact source-list URL, source release/retrieval timestamp, numeric code, minor-unit precision, and immutable definition version for each eligible currency. Exclude non-currency code classes (including fund, precious-metal, testing and no-currency entries) from transaction-currency activation. The owner's blanket approval applies to eligible currencies in the official list; future source releases may add or retire entries only through a verified, append-only import/reconciliation. Never infer precision for missing, withdrawn, or ambiguous entries. SIX source: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html ; official amendment evidence for EGP 818 / minor unit 2: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/amendments/dl_currency_iso_amendment_70.pdf .

## Verification contract (authored only until the owner resumes tests)

Required tests include: approved definition resolution; unknown/inactive/ambiguous definition rejection before stock decrement; mandatory precision/version on every order; immutable order precision/version; idempotent retry snapshot equality; vault/order mismatch rejection; pending destination and surplus precision equality; mixed-version reconciliation rejection; and no writes to collected-cash ledgers.

Automated tests remain paused by owner direction. No test execution is implied by this document.

## 2026-11-25 implementation checkpoint

- Added migration `0282_currency_definition_precision_snapshots.sql` with an append-only `currency_definition_versions` registry. The migration currently seeds only EGP / numeric 818 / precision 2, with SIX provenance, in `source_verified_pending_owner_approval` state. No owner identity or approval is fabricated. Following the owner's blanket approval of all ISO 4217 currencies, this EGP-only seed and activation workflow must be generalized before the full currency set is available.
- Added owner-only status and approval server actions plus a private owner-center control. The owner can inspect the current EGP definition state; approval requires `SWENETR_OWNER_USER_ID`, a written reason, and an explicit confirmation phrase. It appends a separate approved version and updates existing EGP product definition pointers in the same D1 batch. It does not rewrite any order.
- New product creation requires an approved registry version. New idempotent commission orders snapshot precision and definition version before inventory decrement; the database guard rejects missing/mismatched snapshots.
- Pending commission vault, destination lines, and pending Budget Surplus entries now carry the same precision/version pair. Migration 0283 makes the snapshot mandatory for every newly created order, including orders without a commission snapshot.
- Authored migration tests for source-pending state, pre-approval rejection, post-approval acceptance, all-order snapshot enforcement, and vault-payload equality. Updated destination-writer fixtures and added a static contract test.
- **Not verified:** no tests, lint, typecheck, build, migration execution, CI, or live D1 operation was run. These changes remain unverified source edits on the draft PR. No money movement or cash posting was enabled.


## 2026-11-25 — Owner blanket approval for ISO 4217 currencies

- The owner expressly approved all currencies recognized by the current ISO 4217 currency list, not EGP alone.
- This approval covers official currency entries and their source-published numeric codes and minor-unit precision. It does not cover fund codes, precious-metal codes, testing/no-currency codes, arbitrary three-letter values, or guessed metadata.
- Implementation follow-up: import and classify the complete current SIX List One dataset; append immutable source-versioned definitions; activate eligible currency entries under this blanket owner authorization; generalize product-price entry, validation, order snapshots, commission vault, destination and pending Budget Surplus paths to each currency's precision.
- Current source implementation still seeds EGP only. The blanket authorization is recorded as a decision, not misrepresented as completed multi-currency support. Tests and CI remain paused; no test execution, cash posting, collection, payout, settlement, merge or deployment is authorized.


## 2026-11-25 implementation follow-up — multi-currency product entry

- Added `scripts/sync-iso4217-currency-list-one.mjs` to download the official SIX List One XML, verify its ISO 4217 root/publication date and minimum completeness, reject malformed/conflicting metadata, preserve three-digit numeric codes as strings, and produce a source-hashed normalized JSON snapshot for review.
- The importer excludes fund entries, precious-metal codes, bond-market units, testing code XTS, no-currency code XXX, and entries without a numeric 0–4 minor-unit precision. It does not use runtime `Intl` metadata as the source of truth. The generated snapshot is not yet imported or activated in the database.
- Product creation now accepts a currency code, resolves its approved definition on the server, and converts the entered major-unit price using that definition's precision. It no longer hardcodes two decimal places in the product API.
- Added an approved-currency read endpoint and a merchant dashboard currency selector populated only from that endpoint. The selector will remain empty for currencies not yet imported and approved in the registry.
- Added authored tests for the SIX XML normalizer and product-currency registry contract. Tests were not run per the owner's pause instruction.
- **Remaining activation gap:** migration 0282 still seeds only EGP in pending-owner-approval state. The official List One snapshot has not yet been downloaded into the repository or transformed into a reviewed database seed. Therefore the product UI/backend are registry-generic, but no additional transaction currency is enabled by this code change.
- **Not verified:** no tests, lint, typecheck, build, migration execution, CI run, or live database operation was performed. No financial posting, settlement, payout, merge, or deployment was performed.


## 2026-11-25 implementation follow-up — owner bulk ISO import

- Added an owner-authenticated server action that fetches the current SIX List One XML directly, validates the source document, publication date, size, row completeness, numeric code shape, minor-unit precision and duplicate consistency, then computes a SHA-256 source digest.
- The action excludes fund records, precious-metal codes, bond-market units, testing/no-currency codes, and rows without a published 0–4 minor-unit value. It preserves ISO numeric codes as three-character strings.
- The action records each eligible definition as an approved immutable version with the authenticated owner ID, written approval reason, approval timestamp, SIX source URI, source publication release and content digest. Existing approved codes with conflicting numeric code or precision stop the whole action before writes.
- Existing products are rebound to the approved definition for their own currency in the same D1 batch. Orders and commission snapshots are not rewritten.
- The private owner center now exposes one explicit bulk-import/approval control requiring a written reason and the exact phrase `اعتماد جميع عملات ISO 4217`. The merchant product form receives only approved currency codes from the registry.
- This action is available but has **not been invoked**. No currency import, approval, or database write was executed in this work session. The full current SIX list is therefore not yet active in the database.
- Source refreshes that withdraw a currency or alter an already-approved definition still require a separate append-only retirement/supersession design; this action fails closed on changed metadata for an already-approved code rather than silently replacing it.
- Tests for the import parser, owner authorization and UI contract were authored but not run. No lint, typecheck, build, migration, CI, cash posting, settlement, payout, merge or deployment was run.


## 2026-11-25 implementation follow-up — precision-aware storefront and merchant views

- Public product reads and merchant workspace product reads now return the persisted currency precision and definition-version reference alongside integer minor-unit prices.
- The merchant price formatter now accepts the immutable precision supplied by the product/order record, supports 0–4 decimal places, and does not infer non-EGP precision from runtime `Intl` metadata.
- Storefront product cards, order modal prices, buyer commission previews, merchant inventory and merchant order summaries now use the persisted precision. Commission arithmetic remains integer-minor-unit based and independent of display formatting.
- This closes the earlier gap where a registry-approved foreign-currency product could be stored but its original price was hidden by the EGP-only formatter.
- These are source changes only. No tests, lint, typecheck, build, CI, or runtime database action was executed. The bulk ISO import action remains uninvoked.


## 2026-11-25 correction — every order is precision-bound before launch

- Corrected the owner bulk-import action's inline XML regular expressions. The prior escaping matched literal backslash sequences rather than XML whitespace/digit characters, so a valid SIX response could be rejected or parsed incorrectly. The source parser now matches the ISO publication header, CcyNtry rows, numeric codes and tag attributes as intended.
- Added migration `0283_all_orders_require_approved_currency_snapshot.sql`. Every newly inserted order, including an order with no commission snapshot, must now match the product's approved immutable currency definition, precision and version ID. The check is enforced by SQLite/D1, not only by the application.
- This is a pre-launch build: no business orders have been created. The earlier test fixture that simulated a historical order was removed; migration tests now exercise product setup and order creation gates without inventing a historical-order population.
- Added authored regression assertions for the XML parser expressions and a migration contract test for non-commission orders. Tests remain unexecuted under the owner-directed pause.
- No currency import was invoked; no new currency is claimed active. No database migration was applied to a live database, and no tests, lint, typecheck, build, CI, financial posting, settlement, payout, merge or deployment was run.


## 2026-11-25 implementation follow-up — complete registry visibility and removal of EGP-only approval

- Replaced the owner center's EGP-only currency status read with a protected full-registry summary: all approved ISO currency codes, numeric codes, minor-unit precision, source release, and counts of pending/revoked definitions.
- Removed the separate one-currency owner approval action. The only approval path exposed by the server is now the explicit owner-authorized bulk import of the current eligible SIX List One set.
- The owner center displays the approved currency registry instead of presenting EGP as the sole currency requiring attention.
- Added authored contract assertions to prevent reintroducing the EGP-only approval path. Tests remain unexecuted.
- The bulk action has not been invoked and the live database has not been migrated. The policy is designed for all eligible transaction currencies, but actual activation still depends on executing the owner control against the target D1 database.


## 2026-11-25 implementation follow-up — re-approval and bounded registry verification

- Bulk import now generates a fresh immutable definition-version ID for each approval attempt. If a currency was previously revoked and appears in the current official SIX list again, its prior revoked row remains untouched and a new approved version can be appended.
- Post-import reconciliation now passes the complete code set as one JSON bind and expands it with SQLite `json_each`, avoiding a large dynamically generated SQL parameter list for the full international currency set.
- Added authored contract assertions for the unique-version and bounded-verification behavior. Tests remain unexecuted.


## 2026-11-25 implementation follow-up — order-entry boundary contract

- Added a source-level contract test proving the order API resolves an approved product currency definition and verifies precision/version before the first stock decrement statement.
- The database trigger in migration 0283 remains the independent enforcement layer for every order writer.
- Tests were authored only; none were executed.


## 2026-11-25 implementation follow-up — no inferred EGP precision

- Removed the formatter's implicit EGP two-decimal fallback. Product and order displays now require the saved precision snapshot; a missing precision is shown as unverified rather than silently interpreted.
- Removed the merchant order-summary fallback that previously assumed EGP precision for an order without a precision snapshot.
- The two merchant planning-scenario calculations retain an explicit EGP/2-decimal assumption in their own call sites; this is a local scenario model, not a product/order/commission record.
- Added authored regression assertions for the no-inference boundary. Tests remain unexecuted.


## 2026-11-25 implementation follow-up — explicit currency arguments

- Removed implicit EGP currency defaults from both storefront and merchant dashboard money helpers. Every call site must now name the currency explicitly; financial product/order call sites also supply their saved precision.
- Scenario-only calculations explicitly pass EGP and precision 2 rather than inheriting a default.
- Added authored static assertions for explicit currency arguments. Tests remain unexecuted.


## 2026-11-25 implementation follow-up — immutable version lifecycle

- Added migration `0284_currency_registry_current_version_and_lifecycle.sql`. Currency definition rows remain append-only and immutable; a separate current-registry projection identifies the one active version for each ISO currency code.
- Added an append-only lifecycle event ledger for activation, supersession and withdrawal. Every current-pointer insert/update is rejected unless its matching immutable lifecycle event already exists in the same transaction batch.
- The prior unique-approved-per-currency index is removed. Multiple historical versions may remain approved and immutable; only the current pointer is eligible for new product entry and new orders.
- Bulk import now creates deterministic source-release versions, appends activation/supersession/withdrawal events, updates the active pointer, and verifies the exact active version ID, numeric code and minor-unit precision against the SIX source.
- If a currency disappears from the current official list, it is marked withdrawn in the current projection without changing any old definition or order. New orders using it are blocked.
- If an official currency precision changes, existing product prices are not reinterpreted. Products whose stored precision no longer matches the active definition retain their old snapshot, are excluded from the public storefront, and are counted in the owner center for manual repricing/review. Products with unchanged precision can safely advance to the new metadata version.
- Historical order snapshots are never rewritten by supersession or withdrawal. Existing order amounts retain the precision/version captured at placement.
- Owner status now distinguishes unresolved pending definitions, withdrawn currencies and active products needing currency review.
- Added migration lifecycle tests for supersession, withdrawal, immutable historical orders and blocking new orders against stale product snapshots. Tests are authored only and remain unexecuted.
- Required migration order on the PR branch: 0282 currency precision snapshots, 0283 all-order snapshot guard, then 0284 current-registry lifecycle. None has been applied to a live database.
- The SIX import action remains uninvoked. No currency is claimed activated on a live database.


## 2026-11-25 implementation follow-up — merchant stale-product visibility

- Merchant inventory reads now expose whether each product's currency-definition version is still the active registry version.
- The merchant dashboard warns when a product is hidden from buyers because the official currency precision changed, and excludes stale products from stockout reroute choices.
- This does not rewrite the listed price or automatically choose a new price. Added an explicit merchant reprice action: the merchant must enter a new price and choose an active currency, and the server resolves the active precision before updating the product. The product becomes visible again only when its currency/version matches the active registry. Existing orders retain their original snapshots.
- Added authored static assertions; tests remain unexecuted.


## 2026-11-25 implementation follow-up — merchant repricing action

- Added `updateMerchantProductPrice`, restricted to the authenticated owner of the product. It resolves the current active currency definition server-side, converts the newly entered major-unit price using that definition's precision, and updates only the product listing snapshot.
- The merchant dashboard now offers an explicit reprice action for stale products. It requires a newly entered price rather than pre-filling or converting the old minor-unit amount, and lets the merchant select an active currency.
- Existing orders are not updated. The action does not touch stock, commission ledgers, pending vaults, settlement or cash.
- Added authored static contract assertions. Tests remain unexecuted.


## 2026-11-25 implementation follow-up — stockout route currency eligibility

- Stockout route candidate discovery now requires both the origin product and each receiving merchant product to match the active currency registry version. Superseded or withdrawn currency listings cannot be used to create a new reroute.
- Added a source-level regression contract for both sides of the route. Tests remain unexecuted.
