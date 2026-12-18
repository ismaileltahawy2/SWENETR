## 2026-12-18 — HTTP/RPC fulfilled-route cancellation D1 readback decoder

- Exact failing workflow: GitHub Actions run `50128303111`, job `154568536447`. All preceding UI/adaptation, lint, typecheck, complete Bun tests, local D1 migration/stockout contracts, FNF/FNF React/Quanta, production build, generated server-function transport and Cloudflare Worker build steps passed. The first failure was the post-fulfillment cancellation state assertion in `scripts/test-http-rpc-security.mjs`.
- The cancellation RPC was correctly rejected. The diagnostic D1 result showed the order remained `fulfilled`, one immutable pending-vault row remained, receiver stock remained 4, one journey and one fulfilled journey state remained, and no cancellation order/journey events were added. The failure was the harness readback path: this compound scalar assertion used the legacy non-JSON Wrangler output reader, unlike the strict JSON scalar reader already used elsewhere in the harness.
- Replaced that readback with `runD1ScalarValue(... AS state)`, which requires valid JSON, exactly one result row, and exactly one result column. Added a source-contract regression that prevents this assertion from reverting to raw `runWrangler`.
- Code commit: `af38463fd6f6831fd8165d3a5aa9a9d3ecf79c14`. Regression contract commit: `e8e9c3000d2a689ff50f6aafff7a2b4106b3f473`.
- Static review only. No test, D1 replay, Worker/HTTP-RPC, build, lint, typecheck, or Android verification was run after this correction. Do not infer a pass. Keep PR #238 Draft/open/unmerged until comprehensive source review is complete and the verification hold is explicitly lifted.

## 2026-12-14 — merchant route history transport coverage

- Added the client-facing `listMyStockoutReferrals` endpoint to the transport verifier target list. Associated push workflows were skipped; no test execution.


## 2026-12-14 — HTTP/RPC transport verifier omitted exercised endpoints

- The HTTP/RPC harness dynamically resolved 31 unique server functions, but the preflight transport verifier checked only 15. Eighteen endpoints used by the harness were therefore not validated for generated client/server ID parity.
- Added the missing functions to `targetFunctions` and a static regression test that compares all `findRpcId()` calls against the verifier list and rejects duplicates. NOT VERIFIED: no build or test execution.


## 2026-12-14 — route currency atomicity verification state

- The regression now requires current currency-version checks in the actual D1 batch boundary for route creation and hop append as well as preflight reads.
- Associated GitHub Actions push workflows all reported `skipped`; no runtime test evidence exists. Keep this item NOT VERIFIED.


## 2026-12-14 — route creation currency TOCTOU window

- After adding current-version preflight joins, a currency registry pointer could still change before the route batch because the route row used a plain `VALUES` insert. Converted it to a conditional `INSERT ... SELECT` that rechecks both origin and receiver against the active registry inside the batch; the existing route commit sentinel fails closed if no row is inserted.
- Added static regression assertions for both active-version predicates in the atomic insert. NOT VERIFIED: no runtime test executed.


## 2026-12-14 — stale currency version could enter route APIs

- Candidate listing already joined the active currency registry, but direct `createStockoutReferral`, public route-path discovery, `startStockoutRouteJourney`, and `appendStockoutRouteJourneyHop` had missing or incomplete current-version checks. A stale origin, receiver or intermediate listing could therefore bypass the candidate-list filter through a direct API or existing route edge.
- Added current-registry joins at preflight and atomic write/read points for origin, receiver, intermediate and final products. Added static regression coverage for all route API surfaces and included it in the focused D1 test command.
- NOT VERIFIED: source and test changes are authored only; no test or build was run.


## 2026-12-14 — historical terminal route identity in RPC readback

- Added an explicit D1 assertion that the previous attempt-3 terminal route remains attached to a closed episode while episode 2 is closed by ordinary `merchant_restock`. This distinguishes correct historical isolation from accidental route deletion or rebinding.
- Source-only assertion; no Worker/D1 execution.


## 2026-12-14 — later-cycle RPC stockout fixture aggregate-stock correction

- The new HTTP/RPC case initially depleted only the replacement listing, but merchant B also had a separate active canonical listing with one unit remaining. That would correctly prevent aggregate stockout episode creation and make the test fixture invalid.
- The fixture now depletes both merchant-B canonical listings before requiring episode 2 to open. No production code change was needed; no test was executed.


## 2026-12-14 — Worker RPC later-cycle ordinary restock coverage

- The HTTP/RPC harness previously exercised terminal-cycle recovery through `new_listing_stock`, but did not verify that a terminal route bound to a closed prior episode leaves ordinary restocking available in the next episode.
- Added a real Worker RPC restock scenario: after the replacement listing's first cycle closes, deplete it to open episode 2, call `restockMerchantProduct`, and verify one ordinary `merchant_restock` event closes only episode 2 with exact stock and idempotency evidence.
- NOT VERIFIED: the Worker/RPC harness and D1 assertions have not run.


## 2026-12-14 — stockout episode transition coverage gap

- The prior replacement-listing test proved a new route sequence after a terminal episode but did not explicitly assert route-to-episode identity across all three cycles or ordinary replenishment during episode 2 while episode 1 still contains a terminal route.
- Expanded the regression to assert old routes remain on episode 1, replacement route binds to episode 2, ordinary merchant restock closes episode 2, and a subsequent depletion opens episode 3 with a fresh attempt-1 route bound to episode 3.
- Added the full merchant stockout episode migration test and stockout route migration test to the focused D1 regression command. This is authored coverage only; tests remain NOT VERIFIED.


## 2026-12-14 — stockout terminal-hide exception episode isolation

- Migration 0392's exception allowed a terminal attempt-3 route from a prior closed episode to authorize listing pause in a later open episode. Migration 0393 now joins the terminal route to the exact active episode.
- Follow-up review found a second bypass: an unbound legacy route could be covered by the outer conservative lock but implicitly waived by a current-episode terminal route. Migration 0393 now explicitly disallows the exception while any matching unbound legacy route remains in a lock-bearing status.
- Added SQLite regression source for historical terminal isolation, current terminal authorization, unbound legacy fail-closed behavior, and preservation of the independent delete lock.
- Source commits: 7bbf55d5, 2a46a281, 6b87380d, 04843358, 3d7de8b3. Local isolated SQLite predicate experiment passed; repository Bun test, full migration replay, D1, HTTP/RPC, and CI execution remain NOT VERIFIED. Integration-branch GitHub Actions push runs are skipped because the repository workflows target main only.


## 2026-12-14 — partial-cancellation transport coverage reconciliation

- Correction to the earlier 2026-12-13 gap statement: the current `scripts/verify-server-function-transport.mjs` target list **does include** `partiallyCancelOrder`; the current `scripts/test-http-rpc-security.mjs` invokes it and checks the resulting D1 state. The earlier statement that the endpoint was absent from both is stale and must not be used as the current defect description.
- Existing authored Worker/D1 scenarios cover unauthenticated denial, non-owning merchant denial, authenticated customer success, authenticated merchant success through the concurrent case, exact same-key replay, cross-actor replay denial, changed-payload replay rejection, concurrent same-key convergence, rejection of a quantity that would close the entire remaining order, immutable original order quantity/gross, exactly-once stock restoration, one append-only adjustment/event, minor-unit commission conservation, exact TAHAWY payer conservation, and rollback after an injected stock-restoration failure.
- The 2026-12-14 limiter additions cover attempts 1–20 reaching the ownership-scoped lookup, attempt 21 denial, no mutation for the missing order, exact committed replay after limiter exhaustion, and an isolated bucket remaining at exactly 21.
- Migration 0390 backfill coverage was also strengthened: `tests/stockout-referral-routes-migration.test.ts` now checks exact timestamp-based binding to the sole matching episode, the single-open-episode legacy fallback, immutable episode identity after migration, and the existing ambiguous adjacent-episode case remaining unbound. This is authored regression coverage only; no SQLite/Bun/D1 test has been executed.
- Migration 0391 now has a runtime SQLite regression case asserting a newly opened verified stockout episode receives a nonempty timestamp accepted by SQLite `datetime()`. The helper exposes `opened_at` for the assertion. This test has not been run.
- Guest-checkout ownership is now explicitly represented in the HTTP/RPC harness: an authenticated customer attempts partial cancellation of the unclaimed `rpc-order-own` fixture (`customer_user_id IS NULL`), and the harness checks the ownership-scoped denial plus unchanged status, quantity, gross, stock, adjustment count, and partial-cancellation event count. This is authored regression coverage only; it has not executed.
- The HTTP/RPC harness now also races two different idempotency keys against the same two-unit remaining balance. It requires exactly one successful cancellation and one safe rejection, then verifies one additional stock restoration, a second append-only adjustment/event, and exactly one unit remaining, ordered adjustment sequences 1 and 2, and cumulative minor-unit plus TAHAWY payer conservation for both adjustment snapshots. This is authored regression coverage only; it has not executed.
- **Verification status remains NOT VERIFIED:** these are source/test assertions only. No HTTP/RPC Worker run, generated transport build check, D1 migration replay, Bun suite, lint, typecheck, build, or Android acceptance is claimed for this source checkpoint. Keep the verification hold until the comprehensive static review is closed and the owner authorizes verification.
- The authenticated restock HTTP/RPC path remains covered for concurrent exact retries, altered-key payload rejection, wrong-owner denial, and atomic episode closure; that is separate from partial-cancellation acceptance.


## Same-origin architecture traceability count and signal correction — 2026-12-10

**Source review checkpoint:** `3e7f2c80877c8dba8e8b0a03743bb77c08f553b7`.

- Reconciled the policy-to-architecture traceability addendum with `tests/server-function-same-origin-contract.test.ts`: the contract enumerates 50 POST server functions, not the previously documented 48.
- Corrected the security description to match `src/lib/server/identity-context.server.ts` and `src/lib/server/same-origin.server.ts`: Origin is checked against the actual Request URL; Referer is the fallback; Fetch Metadata is used only when both are absent. No Host-header comparison is performed.
- The contract still requires the shared guard before sensitive work in every exported POST handler. This was a documentation reconciliation, not a runtime security acceptance.
- No tests, build, lint, typecheck, migration replay, HTTP/RPC, Worker, provider, or device verification were run. Verification remains held; pending CI is not a pass.

## Partial-cancellation replay lookup fail-closed correction — 2026-12-10

**Source checkpoint:** `bd676f74de9f116509d6b1c87b6a2a17c8713a66`.
**Regression-contract checkpoint:** `28109b2ca41a911a766d3db7deb7ed994eff7ae9`.

- Static review found that the initial idempotency lookup used `.catch(() => null)`. A lookup/database error was therefore indistinguishable from “no prior adjustment”, allowing the handler to proceed into order reads and attempt a new write without first establishing replay state.
- Changed the initial lookup to fail closed with a generic response before order reads, stock restoration, adjustment insertion, or event insertion. The post-batch recovery lookup remains best-effort because the atomic write batch has already failed and the handler returns the generic failure if replay cannot be confirmed.
- Added a source-contract assertion requiring the explicit fail-closed branch and prohibiting the swallowed initial lookup pattern.
- This is a narrow source correction; it does not replace the unique idempotency constraint, immutable adjustment/event guards, or atomic D1 batch.
- No tests, migration replay, lint, typecheck, build, HTTP/RPC, Worker, or Android verification were run. All verification remains held; skipped checks are not passes.

## Partial-cancellation replay evidence actor binding — 2026-12-10

**Source checkpoint:** `e0d4eb94d2ff571917f03927caaa07343f2b42f0`.

- Hardened the idempotent replay lookup so the `partially_cancelled` event must match the adjustment's `actor_user_id` as well as its adjustment ID, order ID, and event type. The database event trigger already enforces this on writes; the read path now independently requires the same identity proof before returning a successful replay.
- Added a static source assertion for the actor-bound join.
- Reconciled the API adjustment INSERT against the rebuilt migration table: 51 explicit columns, 51 placeholders, and 51 bound arguments; every non-default adjustment column is supplied, with `created_at` left to its database default.
- No tests were run.

## Migration 0353 legacy payer-injection case isolation — 2026-12-10

**Source checkpoint:** `0acfdaf7d27449399d1e68c5828ff6c4e9672315`.

- Tightened the legacy no-TAHAWY negative case so its minor-unit projections remain valid under the historical pre-TAHAWY v5 ceil/floor rules while its supplied v3 TAHAWY fields are internally coherent for the same gross.
- This makes the expected rejection target the existing parent-version absence branch, rather than allowing the ordinary legacy commission arithmetic guards to reject the row first.
- No tests were executed.

## Migration 0353 pre-existing child-reference preservation test — 2026-12-10

**Source checkpoint:** `1dd3f15ca3854c13c194778f6af37b011fe9f98d`.

- Strengthened the migration fixture from a post-migration insert-only FK check to a true pre-existing-reference rebuild case. Before 0353 runs, the fixture now creates a valid snapshotless order, inserts its immutable quantity adjustment, and inserts the corresponding `order_events` row referencing that adjustment.
- After the table drop/rebuild/rename, the contract verifies both pre-existing rows remain, the event still references the canonical adjustment ID, the child FK target remains correct, and `PRAGMA foreign_key_check` returns no violations. It also exercises the surviving event identity and append-only triggers.
- This closes the gap between merely testing a newly inserted child reference and testing preservation of an already-populated dependent FK during the actual rebuild. No test was run.

## Migration 0353 snapshotless-state compatibility contract — 2026-12-10

**Source checkpoint:** `122927599ced29fd2865a972f1217d101a13f1dd`.

- Confirmed that 0353's snapshotless guard preserves both approved states: the historical all-NULL order snapshot and the current exact zero-basis sentinel with its approved referral-tree and distribution-policy versions.
- Added direct static assertions for both branches and clarified the SQLite contract's test name; the SQLite fixture already inserts a valid current zero-sentinel order and rejects unknown/mixed states after applying 0353.
- No tests were executed.

## Migration 0353 legacy TAHAWY-field absence coverage — 2026-12-10

**Source checkpoint:** `adb67ef530f3ed9f99558208bd566e3cbbc89967`.

- Full-trigger review confirmed the existing exact-payer guard has two complementary branches: current v3 orders require a complete matching TAHAWY snapshot; orders whose parent TAHAWY rule version is NULL reject every non-NULL TAHAWY adjustment field. The migration was already enforcing this; no SQL change was required.
- Added static assertions for all 16 payer/version fields in the NULL-parent branch and an SQLite case that attempts to inject a mathematically coherent v3 payer snapshot onto a legacy pre-TAHAWY v5 order. The expected outcome is rejection by the existing parent-version guard.
- These are authored assertions only. No test execution occurred.

## Migration 0353 child audit-trail preservation extension — 2026-12-10

**Source checkpoint:** `d2c8f272bad49542f39b1c3bd58522e057083d98`.

- Added the two production append-only `order_events` triggers from migration 0135 to the isolated fixture. Post-rebuild assertions now reject both event updates and deletes, in addition to duplicate adjustment events and cross-order event references.
- Added a static migration-copy contract: the 52 destination columns and 52 SELECT expressions must match positionally, preventing silent loss or permutation of adjustment history during the table rebuild.
- The complete 0353 source contract now checks the exact 19-trigger inventory, trigger-body clauses, seven snapshotless guard groups, original-order gross consistency, and copy-list alignment. These checks have not been executed as tests.

## Migration 0353 order-event dependent objects coverage — 2026-12-10

**Source checkpoint:** `3bc2466218c07fddbb0d5b42f6df272b003ffaac`.

- Expanded the SQLite fixture to include the production `order_events` dependent objects introduced by migration 0295: the `quantity_adjustment_id` FK, unique partial index, and `trg_order_event_quantity_adjustment_guard`.
- The post-rebuild SQLite contract now inserts a valid partial-cancellation event, rejects a duplicate adjustment event, rejects an event whose order does not match the referenced adjustment, verifies the child FK still targets the canonical adjustment table, and checks `PRAGMA foreign_key_check`.
- No tests were run; these assertions are authored coverage pending the planned consolidated verification phase.

## Migration 0353 production order-event FK fixture correction — 2026-12-10

**Source checkpoint:** `5a9b3641324c500add3006f6dcf9b36b216a16e1`.

- The intermediate decision to rename the dependent table as synthetic was incorrect. Migration 0353 itself explicitly identifies `order_events.quantity_adjustment_id` as a child foreign key that must remain bound to the canonical `order_quantity_adjustments` table after the rebuild.
- Restored the fixture to the production table name and modeled the order-event columns/index established by the commerce schema, plus the `quantity_adjustment_id` FK required by migration 0353. The test inserts a real parent order, adjustment, and child event, then checks the FK target and `PRAGMA foreign_key_check` after rebuild.
- The test fixture is now aligned with the migration's documented dependent-FK contract; no test was run.

## Migration 0353 original-order gross guard confirmation — 2026-12-10

**Source checkpoint:** `9eee7338824000412a83ef1ecc308448c80efa9e`.

- A preliminary excerpt-based review appeared to show that the 0307 invariant `o.total_minor=o.unit_price_minor*o.quantity` had been lost. Inspection of the complete 0353 sequence trigger confirmed that the condition is already present; no migration change was needed.
- The existing SQLite contract already rejects an inconsistent order gross (`total_minor=301` for `unit_price_minor=100`, `quantity=3`). Added the same exact invariant to the 0353 static trigger contract so future changes cannot silently remove it.
- This correction supersedes the preliminary concern; no new runtime or migration test was run.

## Migration 0353 fixture integrity follow-up — 2026-12-10

**Source checkpoint:** `b1191237c827a740d0af2c5baa25d7d71289cd62`.

- Static reconciliation found the test helper omitted the mandatory `sequence_number` column from its insert even though it populated the sequence value in the fixture object. Added the column and bound value in the same position; the helper now supplies all 49 non-default columns in the rebuilt table, with `created_at` intentionally using its migration default.
- Corrected the dependent-FK fixture to model the production `order_events` table, including `order_id`, `event_type`, `note`, `actor_user_id`, `created_at`, the order index, the unique partial `quantity_adjustment_id` index, its foreign key, the immutable-adjustment event trigger from migration 0295, and the append-only update/delete triggers from migration 0135.
- Reconciled all 50 rebuilt-table columns against the fixture insert, all trigger `NEW.*` references against the rebuilt table, all `o.*` references against the order fixture, and all 19 trigger names against the static contract inventory. The 7 snapshotless guard assertion groups and all 23 literal trigger assertions match the migration source.
- These are static source checks only. No test, migration replay, or runtime verification was run.

## Migration 0353 SQLite coverage correction — 2026-12-10

**Source checkpoint before this triage update:** `97f3c446ab83ef703b86e44e63f08abfe0d0620f`.

- The previous checkpoint overstated the existing 0353 SQLite coverage: the pre-existing `snapshotless-order-partial-cancellation.sqlite.test.ts` stopped at migration 0351. Corrected that gap instead of treating it as covered.
- The isolated SQLite fixture now enables foreign keys, creates the production-shaped `order_events` table, including its `quantity_adjustment_id` dependent foreign key, supplies every column required by the 0353 rebuild, and applies migration 0353 inside an explicit transaction after 0351. Authored assertions verify the child FK still targets the canonical table, `PRAGMA foreign_key_check` is clean, and update/delete remain blocked by append-only guards.
- The same SQLite contract now includes a current v3 exact-TAHAWY order with two valid cancellation sequences, checks cumulative TAHAWY conservation, and rejects an off-by-one payer amount that preserves simple sums but violates exact 1.25% gross arithmetic. Existing snapshotless and legacy v5 fixtures continue through the new migration path.
- Added `order-quantity-adjustment-migration-0353-contract.test.ts`, which inventories the complete 19-trigger set and asserts the append-only, identity, sequence/quantity, snapshotless, commission arithmetic, exact-payer conservation, and exact-gross invariants.
- Static column reconciliation confirms the 0353 trigger bodies' referenced `orders` and `NEW` columns exist in the SQLite fixture; referenced tables are present. This is source/fixture review only. **No test was run.**
- The SQLite contract exercises key trigger paths, but does not execute every recreated trigger body or replace the full D1 migration replay, rollback, backup, and restore checks. On HEAD `97f3c446`, all four push workflows completed as `skipped`; PR #238 remains open, Draft, and unmerged.

## Exact-payer read-model audit closure — 2026-12-10

**Source checkpoint before this triage update:** `f1f4e4fb63bf06f60990dcd6e7e43926561d80a1`.

- A deeper consumer pass found three unsafe projection edges missed by the earlier sweep: order creation/idempotency responses could fall back to minor projections when a non-null TAHAWY version was unsupported or its exact fields were incomplete; merchant dashboard masking applied only to the known v3 version; customer order history/detail could leave unvalidated TAHAWY values in the response and derived payables from conservation alone.
- Extracted pure, testable projections:
  - `order-payer-response.ts` validates exact v3 payer amounts against `splitCommissionPayersTahawy`, masks minor payer fields, and rejects missing, noncanonical, unversioned, or unsupported TAHAWY data.
  - `merchant-order-payer-projection.ts` masks all minor payer projections for every non-null version, validates exact remaining TAHAWY amounts against remaining gross, and clears all payer fields on unsupported/incomplete/inconsistent data. Legacy minor projections survive only when the version is null and no TAHAWY values exist.
  - `customer-order-payer-projection.ts` applies the same rules to both customer order history and detail, including exact recomputation of buyer payable and seller net.
- Updated `order.functions.ts`, `merchant-dashboard.functions.ts`, and `customer-orders.functions.ts` to use those projections. Added focused tests for exact, legacy, unsupported-version, incomplete, inconsistent, and unversioned cases. Tests have not been run.
- Reconciled the remaining read surfaces: account/dashboard display exact TAHAWY for v3 and have no minor fallback; storefront checkout displays the buyer fee separately from the merchant-listed price; the gate-off checkout state shows no commission preview or snapshot and says the existing order will be reactivated in place. The success response is an order confirmation, not a receipt; the current route tree contains no receipt route. Pending TAHAWY panel reads exact ledger amounts and source-currency basis without claim, conversion, or payout actions.
- Rechecked ledger consumers: commission ledger and budget-surplus views keep `currency_minor` and `tahawy_units` separate; referral settlement read models preserve separate amount fields; the V4 canonical audit now rejects foreign-domain amounts on both source rows and projected rows. `commission_total_minor` remains a compatibility/distribution-pool total, not buyer/seller payer authority. New fulfillment uses independent V4 vertical/horizontal pools; the V3 sole-mechanism transfer writer is not used for new fulfillment.
- **The source-level exact-payer read-model audit is closed at this checkpoint.** This does not close the full architecture review: the isolated 0353 SQLite contract does not execute every recreated trigger body, and full D1 replay/rollback/backup/restore remains a separate required verification path.
- No tests, lint, typecheck, build, D1, Worker, HTTP/RPC, or Android verification was run. PR #238 remains open, Draft, and unmerged; skipped/held checks are not passes.

## Pre-verification static review checkpoint — 2026-12-10

**Source checkpoint before this triage update:** `fa225697865fac663c9b967261864ac1cbd4c6f0`.

- The shared mutation boundary now uses exact incoming-request origin comparison and signal precedence: Origin when present; otherwise same-origin Referer; otherwise only `Sec-Fetch-Site: same-origin`. A present malformed or mismatched Origin is never overridden by weaker headers. Rejections set HTTP 403 before throwing. All 50 exported POST server functions across 25 API modules were statically re-inventoried; both previously omitted endpoints are guarded before authentication, request-IP/rate-limit, bindings, or database work. The 15 route files contain only two server routes, both GET; no POST server route was found.
- The HTTP/RPC harness sends Origin and Referer on ordinary POSTs; its cross-origin case and its no-Origin/no-Referer case remain negative fixtures. Pure contract coverage now includes Origin, Referer-only, Fetch-Metadata-only, scheme/port/host mismatch, malformed signals, and 403 status. All remain authored-only.
- Exact TAHAWY payer validation is version-aware: current v3 rows require floor/floor minor projections; historical ceil/floor is confined to pre-TAHAWY snapshots; unknown versions fail closed. V4 referral reconciliation now rejects foreign-domain amounts on both projected lines and canonical source rows, while reading only the amount field for the declared unit domain.
- Production `wrangler.jsonc` and `wrangler.cloudflare.jsonc` do not set the commission-launch or V3 opt-in flags. The explicit `true` values occur only in HTTP/RPC test configurations; those workflows remain held. Guest claim delivery remains disabled pending the provider-confirmed receipt contract.
- On this checkpoint, the two push-triggered workflows (`Verify SWENETR source` and `DroidRunner branch verification`) concluded `skipped`; neither ran verification. PR #238 remains open, Draft, and unmerged. No tests, lint, typecheck, build, D1, Worker, HTTP/RPC, or Android verification was executed.

## HTTP rejection status hardening — 2026-12-10

**Source checkpoint before this triage update:** `a7e0eb611ae74217e8e85260600f457b5aec99b3`.

- The explicit same-origin guard now sets HTTP 403 before throwing, so a defense-in-depth rejection remains a client authorization failure rather than becoming a generic 500 if the global middleware does not intercept first. This matches the existing HTTP/RPC security harness's 4xx rejection contract for cross-origin and signal-free POSTs.
- The TanStack Server Entry documentation confirms response-helper status metadata is preserved when an error is converted to an HTTP response. The code path has been source-reviewed only; no transport test was run. <Cite refs={["turn392519search2"]}/>

## Same-origin signal compatibility follow-up — 2026-12-10

**Source checkpoint before this triage update:** `08697f04cbf35a5ac44639c0a70c90dab6cf5cea`.

- Aligned the explicit API guard with TanStack Start's documented same-origin signal precedence: a present Origin is authoritative; only when Origin is absent may a same-origin Referer be used; if both are absent, only `Sec-Fetch-Site: same-origin` is accepted. A malformed or mismatched present Origin never falls back to a weaker signal. This preserves legitimate same-origin browser requests under restrictive Referrer-Policy settings while rejecting cross-origin or signal-free requests.
- The HTTP/RPC security harness already supplies Origin and Referer on normal POSTs; its cross-origin negative case supplies an attacker Origin with no Referer, and its missing-signal negative case removes both Origin and Referer. The authored pure-contract cases cover the Referer-only and Fetch-Metadata-only fallback branches. No HTTP/RPC or unit test was run.
- TanStack's current Server Functions guide documents `createCsrfMiddleware` and states that Origin/Referer checks compare against the incoming request URL origin; the app's `src/start.ts` already installs that middleware for server functions. The explicit 50-handler guard remains defense-in-depth. <Cite refs={["turn392519search0"]}/>

## Exact-payer validation and V4 referral-domain audit follow-up — 2026-12-10

**Source checkpoint before this triage update:** `6e25a5a1e2c36ecfd35d0786604cafdec5d0f734`.

- Tightened the immutable order snapshot validator: an exact v3 TAHAWY payer snapshot now accepts only the current floor/floor minor-unit compatibility projection. The historical ceil/floor projection remains accepted only for pre-TAHAWY rows with no payer snapshot version; unknown non-null versions fail closed. Regression cases were added but not run.
- Tightened `auditPendingReferralV4CanonicalProjection`: currency-minor referral pools now read only `amount_minor`, TAHAWY pools read only `amount_tahawy`, and a non-null value from the foreign unit domain is reported as a reconciliation failure. This removes a nullish-fallback path that could conceal cross-domain contamination. Regression cases were added but not run.
- Rechecked the active fulfillment call path: new order fulfillment builds the V4 evidence and independent currency/TAHAWY destination plans. The V3 `sole-available-mechanism-transfer` writer is not called for new fulfillment; V3 enrollment readers are used for historical replay integrity. The production `wrangler.jsonc` does not enable the V3 opt-in flag. The V3-specific test config is not a production activation and remains unexecuted under the current hold.
- The four push-triggered workflow runs on this source checkpoint completed with conclusion `skipped`; they did not execute verification and are not passes. PR #238 remains open, Draft, and unmerged. No tests or other verification were started.

## Full origin-tuple correction and financial projection boundary — 2026-12-10

**Source checkpoint before this triage update:** `32a94c76aecc75f487f6327ab0c74e83c7f01bdf`. The earlier 48-endpoint host-only review below is superseded by this complete inventory and correction.

- A second-pass security review found that the earlier validator compared `Origin` host to the `Host` header but omitted the scheme. That is not the complete browser origin tuple: `http://same-host` and `https://same-host` are different origins. Replaced the host-only comparison with `isSameOriginRequest`, which compares the canonical HTTP(S) Origin against the authoritative incoming `getRequest().url` origin, including scheme, host, and port. A present malformed, opaque, credentialed, path-bearing, unsupported-scheme, or mismatched Origin fails closed without fallback. When Origin is absent, a same-origin Referer is accepted; when both are absent, only Sec-Fetch-Site: same-origin is accepted. If all same-origin signals are absent or invalid, the request fails closed. The global TanStack CSRF middleware remains in place; this is the explicit API-level defense-in-depth boundary.
- Re-inventoried every `src/lib/api/*.functions.ts` file: 25 modules contain 50 exported POST server functions. The earlier 48 count omitted `example.functions.ts` and `public-message.functions.ts`; both handlers now invoke the shared guard before bindings, IP/rate-limit work, or database access. Static source inspection confirms 50/50 handlers have the guard before the sensitive operations reviewed. This is source inspection, not test execution.
- Expanded `tests/server-function-same-origin-contract.test.ts` to inventory all 50 endpoints, enforce guard ordering before authentication/bindings/rate limits/database access, and cover scheme changes, port changes, missing/opaque/malformed origins, credentials, and host mismatch. The test has been authored but not run.
- Financial source review found that `hasValidBuyerPaidCommissionOrderSnapshot` accepted the historical ceil/floor minor projection even when an exact v3 TAHAWY payer snapshot was present. It now accepts only floor/floor compatibility projections for exact v3 snapshots, limits the historical ceil/floor exception to pre-TAHAWY rows, and rejects unknown non-null payer snapshot versions. Added regression cases; not executed.
- Static read-model inspection confirms customer order history/detail suppress lossy minor-unit payer fields for exact TAHAWY rows and derives payables from equal exact TAHAWY values; merchant dashboard similarly nulls the minor payer projections and shows exact TAHAWY values or an explicit unavailable state. Partial-cancellation source and migrations 0352/0353 retain immutable original payer snapshots, append exact payer deltas, and guard exact 1.25% arithmetic against remaining and cancelled gross. These conclusions remain source-level only.
- Guest claim remains deliberately unavailable: `GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY = false`. Migration 0357 requires delivery confirmation before minting new opaque tokens; 0358 preserves already-issued pre-0357 tokens only when bound to the same challenge, order, and requester. No provider, delivery receipt contract, pepper, or runtime acceptance is claimed. The previously approved guest-claim direction remains unchanged.
- The current source tree contains 343 numbered migration files, with 0358 as the highest migration. This supersedes earlier dated inventory counts; historical counts remain historical records, not current totals.
- All nine GitHub Actions no-test guards remain active across the seven workflows. CircleCI `ci/circleci: build-and-test/verify` remains an approval gate. No tests, lint, typecheck, build, D1 replay/rollback/backup/restore, Worker runtime, HTTP/RPC, or Android verification was run. Skipped/held/absent checks are not passes.
- PR #238 remains open, Draft, and unmerged. Do not merge, activate finance behavior, or authorize verification until the comprehensive static review is closed.

## Agent control-plane cross-origin mutation boundary — 2026-12-10

**Source checkpoint:** `dc976da470508f1e573c2d406ac32e9e26b7e298`.

- Static endpoint inventory found a wider gap than the initial agent-only review: browser-callable POST server functions across the API modules lacked a consistent Origin/Host check. SameSite=Lax constrains ordinary cross-site POSTs, but same-site sibling origins remain a CSRF boundary. Session authentication and owner/role authorization do not replace origin validation.
- Centralized strict Origin/Host validation in `src/lib/server/identity-context.server.ts` and applied it to every exported API POST server function: account registration/login/logout, order placement/acceptance/fulfillment/cancellation, guest-order claim, inventory and product writes, notification acknowledgement, owner finance controls, referral settlement, route operations, TAHAWY operations, and agent-control operations. Missing Origin/Host, non-HTTP(S) schemes, and host mismatch fail closed.
- Added `tests/server-function-same-origin-contract.test.ts`, which scans all API function modules and requires every POST handler to invoke the shared validator; retained the more detailed agent-control-plane contract test.
- Static source review across 16 API modules confirms 48/48 POST handlers have exactly one same-origin guard. This is not runtime verification.
- No tests, build, Worker, D1, HTTP/RPC, or device verification were executed. GitHub workflow runs on this checkpoint are skipped/held and are not passes.

---

## Private API response-cache boundary — 2026-12-10

- Static review found authenticated customer/merchant/owner/reviewer GET handlers returning personal orders, merchant dashboards, notifications, TAHAWY/commission records, owner previews, and agent approval/task metadata without an explicit private no-store response policy.
- Added shared `src/lib/server/response-cache.server.ts` and applied `setPrivateNoStore()` to those private GET handlers, including all 11 owner/reviewer reads and all 16 owner/reviewer mutations in the agent control plane. Authentication and guest-claim POST responses now also carry private no-store headers because they set cookies or carry opaque request tokens. Owner referral settlement preparation, materialization, audit, and evidence-preview POST responses are also private no-store. Public aggregate/product/route endpoints retain their public-data behavior; public currency definitions retain their explicit short public cache. The contract file covers authentication, guest claim, customer/merchant inboxes, account identity, owner financial previews, and all agent control-plane reads.
- Added `tests/private-api-cache-contract.test.ts` to assert the cache policy across these API boundaries. The agent control-plane contract also verifies all 11 protected GET handlers use the helper.
- Authored coverage only; no tests, build, HTTP/RPC, D1, or hosted workflow was executed.

---

## Migration filename/order audit — 2026-12-10

- Static inventory found 343 migration files from `0001` through `0358`, with no duplicate full filenames. Eight numeric prefixes are reused by distinct full filenames: `0116`, `0117`, `0118`, `0119`, `0122`, `0123`, `0218`, and `0268`. There are also numeric gaps; neither gaps nor reused prefixes alone justify renumbering historical migrations.
- The repository's D1 test harness orders migration filenames lexicographically. The duplicate-prefix groups were inspected for dependencies and trigger replacement: the `0118` stockout-notification definitions are deliberately normalized by `0119_scope_notification_audit_guards.sql`; the `0218_z_retire_oversized_agent_effect_attempt_context_guard.sql` deliberately replaces the oversized trigger with a fail-closed bridge until `0335` installs bounded guards. Other same-prefix files create distinct objects.
- Ordered static trigger-name analysis across migrations `0345`–`0358`, accounting for triggers removed with rebuilt tables, found no live duplicate trigger definitions. This is a source-level audit only; no D1 migration replay or foreign-key check was executed.

---



**Workflow hold consistency:** removed stale comments claiming D1 and focused workflows had been re-enabled while their job-level `if: false` gates remained active. The gates remain intentionally closed; latest observed Actions runs are `skipped`, and CircleCI build-and-test remains on hold.

## Guest-claim identity-link transaction rollback repair — 2026-12-10

**Source checkpoint:** `9d2f248cd5bf3b33187ee78286b61d9686880670`.

- Static review found that the three-statement verification batch could commit challenge consumption and evidence insertion even when the conditional `orders.customer_user_id` update affected zero rows. A zero-change UPDATE is not itself a D1 batch error, so checking `results[2].meta.changes` after the batch did not undo the earlier writes.
- Added a fourth rollback sentinel to the same D1 batch. It inserts an intentionally invalid `order_events` row only when the exact evidence-backed link to the authenticated customer is absent. The NOT NULL constraint aborts the batch, rolling back challenge consumption and evidence together. A replay whose order is already linked to that same customer remains a non-mutating, non-error outcome.
- Extended the SQLite contract fixture with a competing-identity scenario: the order becomes linked to a different customer after the verification pre-read; the sentinel aborts the transaction and the challenge remains unconsumed with no evidence row. The D1 smoke harness now asserts that the source retains this sentinel.
- This is authored source and regression coverage only. No test, D1, Worker, HTTP/RPC, build, or device execution was performed.

---

## Guest-claim delivery provider contract — blocking architecture finding — 2026-12-10

- Repository-wide tree and code search found no implementation of `GUEST_ORDER_CLAIM_DELIVERY` and no `guest-order-claim-delivery.internal` service handler. `app.manifest.json` opts into D1 only; it does not declare a delivery service binding. This confirms the provider is not part of the checked-in application configuration, not that no external service exists outside this repository.
- `src/lib/api/guest-order-claim.functions.ts` currently treats `response.ok` from the internal service binding as sufficient to persist `delivery_confirmed_at` and mint a request token. HTTP 2xx alone does not establish whether the provider delivered the OTP, accepted it for dispatch, or merely queued it.
- Do not configure the binding, pepper, or feature in any deployed environment until the provider owner supplies a versioned contract that defines the exact success response, delivery/acceptance semantics, provider message identifier, idempotency behavior, retry behavior, and failure/timeout semantics. Then change the application to validate that exact response schema before recording confirmation.
- Until that contract and implementation are reviewed, guest-order claim is additionally hard-disabled by `GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY = false`; even a manually injected binding and pepper cannot dispatch OTPs or mint request tokens; the disabled path returns a generic unavailable response so the account UI does not display a fake OTP input. Generic acknowledgements now omit `requestToken` entirely; the account UI opens the OTP input only when a real token was persisted for a usable challenge. The app manifest also does not declare the binding. No provider or OTP delivery is claimed. No tests, workflows, D1, build, or runtime verification were executed.

---

## Guest-claim legacy token compatibility repair — 2026-12-10

**Source repair:** migration `0358_preserve_legacy_guest_claim_tokens.sql`.

**Latest source checkpoint:** `ec8c25cf0ac5419f1792faf6aa39c1da4f3012b9`.

- Static review found that 0357's state trigger contradicted its own compatibility comment: pre-0357 opaque request tokens remain in `guest_order_claim_challenge_tokens`, but legacy challenges have `delivery_confirmed_at IS NULL`; the 0357 attempt and consume branches required a non-NULL confirmation marker. Such a request could never complete verification.
- Added forward-only migration 0358. The attempt and consume transitions now accept either a provider-confirmed challenge or an already-persisted token bound to the exact challenge, order and requesting customer. Existing expiry, attempt-count, terminal-state and timestamp checks remain in force.
- New token insertion remains guarded by migration 0357 and still requires `delivery_confirmed_at IS NOT NULL`; migration 0358 does not weaken token issuance or alter historical rows.
- Extended the SQLite contract fixture to create a token before applying 0357, then apply 0358 and cover attempt increment, one-time consumption, immutable evidence insertion and the one-way order identity link. D1 smoke now inspects the legacy-token exception predicate.
- No test, D1, Worker/provider, HTTP/RPC, build or device execution was performed. The verification hold remains in place; skipped workflows are not passes.

---

## Guest-claim delivery-confirmation state constraint repair — 2026-12-10

**Latest source checkpoint:** `c51592ed1d56dc0fc4a9bd7701e3585a617dbca0`.

- Static review found a direct contradiction in migration 0357: the new `delivery_confirmed_at` column CHECK required `consumed_at`, `superseded_at`, and `delivery_failed_at` to remain NULL for the lifetime of a confirmed challenge, while the state trigger intentionally permits a confirmed challenge to be consumed or superseded. A valid OTP claim or cooldown replacement would therefore fail at the table CHECK boundary.
- Corrected the 0357 column CHECK to enforce only the immutable timestamp lower bound (`delivery_confirmed_at >= created_at`). The state trigger remains responsible for legal transition combinations and enforces the upper time bound; terminal-state transitions preserve the confirmation timestamp.
- Expanded `tests/guest-order-claim-contract.test.ts` with direct SQLite cases for confirmed-to-consumed and confirmed-to-superseded transitions, and scoped static assertions to the column CHECK expression rather than accidentally matching trigger predicates.
- Corrected the fixture's active-challenge setup: the previous active challenge is now terminalized as delivery-failed before inserting the separate undelivered challenge, respecting the one-active-challenge-per-order unique index. The undelivered challenge fixture uses an explicit historical `created_at` and elapsed `resend_after` so its later supersession satisfies the real cooldown trigger without sleeping or weakening the guard.
- No tests, D1 migrations, Worker/provider delivery, HTTP/RPC, build, or Android checks were run. GitHub Actions run `48527864486` completed as **skipped** with no execution steps; CircleCI `ci/circleci: build-and-test/verify` remains **pending / Needs Approval**. Neither state is a pass.
- Continue the static review. Keep all verification held, PR #238 Draft/open/unmerged, delivery binding and pepper unconfigured, and guest fulfillment blocked until the complete acceptance gates pass.

---

## Current controlling triage checkpoint — 2026-12-10

**Working review line:** `integration/issue-202-218-architecture-20261203`  
**Latest source checkpoint reviewed:** `2bc1b87f0618a0eb4c27873ad1d1c920d8ca4828`..  
**Integration review:** PR #238 remains open / Draft / unmerged. The migration trees of #237 and the selected integration line remain divergent and must not be concatenated.

**Verification hold restored:** a fresh inspection found that the seven verification workflow files no longer contained the nine job-level `if: false` guards described by the prior checkpoint; three D1 workflows explicitly stated they had been re-enabled. The hold has now been restored across all seven workflow files and all nine jobs. On current head `e249b56d632d4e5c64dc627e8a395ee9e917275f`, GitHub Actions run `48535286640` has its only `verify` job completed as **skipped** (workflow-level completion metadata is still pending); D1 and DroidRunner runs `48535277508`, `48535277390`, and `48535277707` are **skipped**. CircleCI `ci/circleci: build-and-test/verify` remains **pending / Needs Approval**; the separate `verify-execution` success context is not evidence that downstream tests ran.

**Guest-claim follow-up:** migration 0358 now preserves already-issued pre-0357 tokens through attempt and consume transitions only when the immutable token row is bound to the same challenge, order and requester. New token issuance remains blocked without provider-confirmed delivery. The regression fixture and local D1 smoke assertions were extended; execution remains held. Skipped/empty status is not a pass. The CircleCI `verify` workflow had also been excluded on this branch, producing misleading green contexts without accepted verification evidence. Branch-scoped approval variants still allowed a separate CircleCI pipeline to post `ci/circleci: verify` success on intermediate SHAs. Those results are discarded. Replaced the conditional workflows with one repository-wide approval gate. The approval job now owns the required `verify` name, while the executable job is `verify-execution`; the required `ci/circleci: build-and-test/verify` context is **pending**. Exact CircleCI pipeline [#22825](https://app.circleci.com/pipelines/gh/ismaileltahawy2/SWENETR/22825/workflows/91dbe792-8487-465d-9c8c-4d331c998658) shows **Needs Approval**: the approval step is waiting and the downstream `verify-execution` job remains **New**. Separate `verify-github-actions` bridge workflows produced a `verify-execution` success context in about one second; this is not the downstream test job and is not accepted as verification. No green `ci/circleci: verify` context exists; intermediate green statuses are discarded.  Do not launch Bun, D1, Worker, HTTP/RPC, build, or Android verification while this static review remains open.

**Harness and regression-contract cleanup:** removed the duplicate invocation of `tests/commission-pending-vault-contract.test.ts` from `scripts/test-d1-local.sh`. Added `migrations/0353_non_allocating_partial_cancellation_projection_constraints.sql` after identifying that the original 0295 table CHECK constraints still required exact minor-unit payer sums, contradicting 0349/0351 floor/floor projections. The forward rebuild preserves all 52 columns, both table indexes, all 19 table triggers, append-only history, and the order-event child reference; it changes only projection-conservation tolerances to permit the approved unallocated remainder while retaining exact gross/commission totals and TAHAWY checks. Expanded `tests/legacy-shared-payer-projection-cancellation.sqlite.test.ts` and kept it in the focused D1 suite: it now exercises the old-schema rejection, 0353 rebuild, foreign-key/history preservation, guard inventory, v4 compatibility, historical v5 ceil/floor, current v5 floor/floor, cross-generation rejection, over-allocation rejection, and sequential incremental/cumulative deltas. The D1 smoke harness now also checks all 52 rebuilt columns and 16 TAHAWY evidence columns, the six projection-conservation bounds, exact gross and total-commission conservation, all 19 restored table triggers, both adjustment indexes, and the external order-event trigger/index after the real migration replay. The isolated SQLite regression also verifies the child event foreign key and historical event survive the table swap. These regression contracts have not been executed; verification remains deliberately held. A second root cause was found in guest-order claim reissuance: API code used `consumed_at` to supersede a challenge, while migrations 0348/0350 correctly forbid consumption after five attempts or expiry; the old partial unique index then permanently reserved the order. Added `migrations/0354_guest_order_claim_supersession_state.sql` with a distinct `superseded_at` state, cooldown-bound database transition, active-index correction and evidence rejection for superseded challenges. A further audit found delivery failure was still being mislabeled as successful OTP consumption; added `migrations/0355_guest_order_claim_delivery_failure_state.sql` with a distinct irreversible `delivery_failed_at` terminal state, active-index release, and evidence rejection. A separate anti-enumeration review found the stable internal challenge ID was returned during cooldown retries, creating an order-existence side channel. Added `migrations/0356_guest_order_claim_opaque_request_tokens.sql`: each request now receives a fresh HMAC-backed opaque token stored in an append-only token table, while verification resolves that token to the internal challenge. The API now returns bilingual response fields and the account UI selects the correct language. Updated SQLite contracts and D1 smoke assertions for token ownership, append-only behavior, terminal-state rejection, and retry token rotation. A cross-layer precision mismatch was also corrected: `snapshotCommissionPayerTahawyOrderLine` accepted currency precision 0–6 while the persisted schema and approved currency registry permit only 0–4. The helper now rejects values above 4 and its unit contract records the boundary. This is source/fixture work only; no D1, Worker/provider or HTTP/RPC run has been executed. The D1 harness already contains a post-replay `pragma_foreign_key_check` assertion; this is an explicit final-schema check, unlike the non-failing `PRAGMA foreign_key_check` statement inside migration 0352. No test suite was intentionally launched by me during this static review. CircleCI did start verification on intermediate commits while the branch-scoped gate was being corrected; those runs are not accepted as evidence. The current repository-wide approval gate blocks further verification until source reconciliation is closed. Latest exact-head CircleCI status remains pending at `ci/circleci: build-and-test/verify`; the executable verification job has not been approved or run.

**Static review remains open:** the 0349–0356 payer-projection, partial-cancellation, pending-vault and guest-claim lifecycle correction lineage is present, and migration 0352 statically drops 21 dependent triggers and recreates all 21 plus 30 additional vault guards (51 total). This count is lexical inventory only, not SQL execution or foreign-key acceptance. Continue reviewing the full migration body, trigger semantics, application/API boundaries, fixtures, and all workflow/harness contracts before authorizing any verification.

---


**Working review line:** `integration/issue-202-218-architecture-20261203`  
**Latest inspected review baseline:** `0654ae1a9879bbde27448c158a90a8462fcb4798`  
**Integration review:** PR #238 remains open / Draft / unmerged, based on `fix/shared-commission-payer-split-20261124`.  
**Current disposition:** the comprehensive static review is NOT closed. The current authoritative review head is `2bc1b87f0618a0eb4c27873ad1d1c920d8ca4828`. Nine explicit no-test job guards remain active across all seven GitHub Actions workflows; current-head source, D1, and DroidRunner runs `48536243846`, `48536231730`, and `48536231601` completed as skipped, not passed. CircleCI `ci/circleci: build-and-test/verify` remains pending approval; no downstream test execution is established. No tests, lint, typecheck, build, D1, Worker, HTTP/RPC or Android verification is authorized during this review phase.

**Static review evidence and limitations**
- Latest inspected tree contains 1,778 paths / 1,640 files / 138 directories, 341 numbered SQL migrations through 0356, 252 files in `tests/`, 391 in `src/`, 427 in `packages/`, 18 in `scripts/`, and seven GitHub Actions workflow files. The tree response was not truncated.
- The 341 active migration filenames were inventoried. Duplicate prefixes and gaps are documented history, not permission to rename, renumber or backfill. All 27 migrations 0330–0356 received a lexical parenthesis-balance pass; this is not SQLite parsing or D1 acceptance.
- A route/API/server boundary review and selected security/financial source review are in progress. The review has not yet proved every source/test/package file or every migration body free of static defects.
- The adaptation workflow previously failed because its broad compatibility-facade text scan misclassified a contract test that reads the facade export surface without importing it. The scanner now rejects executable imports while permitting that static export-surface assertion.
- The Android ARM64 run failed while downloading Bun 1.4.5 from the npm registry (curl exit 56), before dependency installation, source checks or tests. This is a runner/network failure, not a source test result.
- A dead copied Budget Surplus helper block was removed from `fx-display.functions.ts`; the cleanup is recorded below. No test or build was run to validate it.
- The current tree's no-test guards remain active. CircleCI excludes this integration branch; a green CircleCI context is not accepted as branch verification.

### P0 — exact blockers

| ID | Defect / work item | Current evidence | Required closure |
|---|---|---|---|
| TRIAGE-2026-01 | Mission-cancellation finalization revision binding | The 0214 quiescence counter and 0216 request-creation race counter remain distinct. The incorrect 0337 conflation was removed. The correction is source-reviewed; the current no-tests hold means no fresh full-suite acceptance is claimed. | Preserve the split-counter regression; include focused and full-suite verification in the owner-authorized final run. |
| TRIAGE-2026-02 | Full migration lineage and populated-upgrade acceptance | Exact current integration inventory is 341 numbered SQL migration files through 0356. A static filename/trigger audit reconfirmed eight repeated-prefix groups (0116, 0117, 0118, 0119, 0122, 0123, 0218, 0268). The material same-name trigger transitions are ordered lexically and explicit: 0118's broad notification guards are dropped and narrowed by 0119; 0122 replaces Association eligibility guards; 0123 replaces referral reserve aggregate caps and separately replaces the stockout route insert guard; 0218's `z_` migration replaces the oversized effect-attempt context guard with a fail-closed bridge until 0335. Other repeated-prefix files add distinct triggers. The later depth repairs are also ordered coherently: 0335 installs eight bounded agent-attempt context guards, 0336 reasserts them after the 0218 fail-closed bridge, 0337 adds bounded pending-vault guards without dropping the vault trigger, 0338 splits the monolithic partial-cancellation insert guard, and 0339 splits the monolithic commission-snapshot activation guard. No migration was renamed or reordered. #237 is a divergent alternative tree with 319 files and 11 differently named overlapping-prefix migrations; do not concatenate the trees. No D1 harness execution has occurred for the current chain. | Preserve the integration lineage; prove clean replay, populated upgrade, second-apply no-op, exact migration ledger, FK checks, effective trigger set, rollback and backup/restore. |
| TRIAGE-2026-03 | Android/Termux full-suite acceptance | DroidRunner run #905 on implementation checkpoint `e1fda43d09c2a66f7ddac246d1dbc496364efe19` is skipped; no exact-head device exit code 0 is recorded. | On the exact frozen SHA, run all required Android checks and retain the raw report after explicit owner authorization. |
| TRIAGE-2026-04 | #202/#218 integration graph | #202/#218 remain Draft/open. #238 is the existing integration review; do not treat source reconciliation or mergeable metadata as acceptance. | Exact ancestry, migration-lineage and 16-source/27-test static diff reconciliations are recorded. Preserve the selected integration tree; only a separate human merge decision remains. |
| TRIAGE-2026-05 | Worker/D1/security/build acceptance | Nine explicit workflow holds are active on the current review head. Earlier source workflow attempts are not acceptance; CircleCI excludes this branch. | Require exact-head runs with all required steps completed, no skips and zero failures; separately inspect local D1, Worker/HTTP-RPC, package, build and Android evidence. |
| TRIAGE-2026-06 | Guest orders have no safe fulfillment or account-claim path | Owner explicitly approved option 2 on 2026-12-09. Migrations 0345/0346 preserve immutable order email/phone snapshots; migration 0347 adds challenge storage, append-only claim evidence and the narrowly scoped evidence-backed `NULL -> customer_user_id` trigger transition; 0354 separates cooldown supersession from successful consumption, 0355 records delivery failure as a distinct terminal state, and 0356 stores fresh per-request opaque tokens instead of exposing stable challenge IDs. `guest-order-claim.functions.ts` now provides authenticated customer issuance/verification handlers, and `/account` exposes a bilingual customer flow to request and verify the claim without collecting or displaying the stored contact value using HMAC digests, an eight-digit CSPRNG code, expiry, bounded attempts, IP/account/order/destination rate limits, resend cooldown, explicit supersession and delivery-failure terminal states, generic issuance responses and an internal Worker delivery binding. | **DECISION RESOLVED / SOURCE IMPLEMENTATION ADDED; RUNTIME ACCEPTANCE OPEN.** `GUEST_ORDER_CLAIM_DELIVERY` and `SWENETR_GUEST_ORDER_CLAIM_PEPPER` are optional and fail closed when absent. No real delivery provider is configured or verified in this source tree. The migration and handlers have not been executed or tested; D1 batch/trigger semantics, Worker service-binding contract and provider acknowledgement remain unverified. Guest fulfillment still rejects NULL customer identity.

**Implementation boundary review (2026-12-09):** the source now contains HMAC-SHA256 challenge/contact digests keyed by `SWENETR_GUEST_ORDER_CLAIM_PEPPER`; rate-limit keys are also HMAC-derived rather than plain SHA-256 hashes, a rejection-sampled eight-digit `crypto.getRandomValues` code, generic issuance acknowledgement, rate limits for IP/account/order/destination, resend cooldown, irreversible `superseded_at` and `delivery_failed_at` states, fresh opaque per-request tokens, append-only token ownership, and one-active-challenge-per-order index that excludes terminal challenges, same-flow cooldown recovery, five-attempt challenge ceiling, and an internal `GUEST_ORDER_CLAIM_DELIVERY` Worker service binding. Migrations 0347/0356 store only HMAC digests for contact, challenge and request-token evidence, constrain challenge-state advancement, preserve append-only evidence/tokens, and replace the historical absolute identity trigger with the evidence-backed one-way transition. `tests/guest-order-claim-contract.test.ts` now includes a SQLite execution fixture covering the 0347 evidence boundary plus 0348/0350 attempt and expiry guards, 0354/0355 terminal challenge states, and 0356 append-only request-token ownership, alongside static API/UI/D1 contracts. The verify handler batches challenge consumption, evidence insertion and identity update; the evidence insert depends on `changes()=1` from the immediately preceding challenge update. **These semantics are source-authored, not runtime-proven.** Confirm D1 `batch()` change metadata and SQLite `changes()` behavior in the exact D1 harness, execute trigger adversarial cases, validate the internal delivery service's 2xx contract and configure a high-entropy secret pepper. Until those checks pass, keep the delivery binding absent and fulfillment's NULL-identity rejection intact.

### P1 — already-built domain closure

1. Commerce order/stock/fulfillment/cancellation atomicity and replay.
2. Shared commission payer snapshots, default-closed launch gate, pending-vault evidence and canonical journal reconciliation.
3. Independent V4 horizontal/vertical referral persistence, exact TAHAWY conservation, Association exclusions and Budget Surplus handling.
4. Stockout route eligibility, exact canonical matching, fulfilled-sales evidence, route participant attribution, notification/episode lifecycle and journey completion.
5. Agent control-plane approvals, task/lease/effect lifecycle, independent verification, secret quarantine and cancellation finalization.
6. Currency registry precision and display-only FX boundaries.

**Current source-only fixes recorded on this branch:** migration 0341 corrects a horizontal largest-remainder tie-rank false rejection; 0342 binds exact TAHAWY cancellation deltas to remaining/incremental-cancelled gross; 0343/0344 bind existing-order activation to exact TAHAWY gross and fail closed on missing/unsupported payer rule versions. The integrated closed-gate fixture applies the 0316 zero-sentinel order guards and then composes 0339 with 0343/0344. Its 0332-only basis fixture is explicitly scoped as a single-trigger test, not full migration replay. HTTP/RPC guest and merchant rejection fixtures now compare route-hop/event counts as well as inventory/order/intent/journey state; the merchant case also attempts a spoofed customer principal and must still be rejected based on the server session role. A separate focused fixture runs migration 0316's actual AFTER INSERT basis-default trigger to assert modern zero-sentinel retention and legacy non-idempotent gross initialization. Order placement and storefront preview are now also source-contract checked against the protected Worker binding and uncached status read. These changes are CODED / NOT TESTED.

**Source evidence for TRIAGE-2026-06**
- `migrations/0070_order_customer_account_link.sql` adds nullable `orders.customer_user_id`, requires any supplied ID to be a distinct customer account at INSERT, and rejects every later change to that identity. Migration `0317_order_customer_identity_immutable_after_rebuild.sql` restores the same UPDATE guard after orders-table rebuilds.
- `src/lib/api/order.functions.ts` sets the field from `currentUser()` only when the authenticated role is customer. Ordinary and stockout-route guest checkout both remain available; authenticated non-customer roles are rejected for routed purchases. Guest orders store NULL and cannot be fulfilled or allocated until verified contact ownership is claimed. The earlier route-guest checkout rejection was superseded.
- `src/lib/api/order-fulfillment.functions.ts` rejects a NULL customer identity before its commission-gate activation branch, even when the protected gate is ON.
- `migrations/0345_immutable_order_contact_email.sql` adds optional `orders.customer_email`, checks its bounded trimmed shape, and blocks all updates to the recorded value. Migration `0346_immutable_order_contact_phone.sql` blocks all updates to the recorded phone number, preserving the SMS claim destination. `src/lib/api/order.functions.ts` accepts it only as optional validated input, persists it, and binds it into both prior and concurrent idempotency replay comparisons. `src/routes/index.tsx` exposes an optional email field; `src/lib/api/merchant-dashboard.functions.ts` removes the field before returning merchant order rows.
- `src/lib/api/identity.functions.ts` registration/login flows do not bind existing orders; `src/lib/api/customer-orders.functions.ts` reads only rows whose customer ID equals the authenticated session ID.
- This remains a live lifecycle blocker, not a rejection of guest checkout. The owner decision is resolved. The first safe prerequisites are implemented: optional email capture is stored immutably and included in order idempotency; the phone number is immutable; and the merchant dashboard redacts email. A fresh source review also confirmed that fulfillment reads only the required order identity/financial fields and still rejects NULL customer identity before any commission activation; customer order history remains session-scoped, and public statistics expose aggregates only. No claim endpoint or challengee delivery is implemented because the current Worker bindings provide no real email/SMS delivery service. Implementation must remain fail-closed until a provider-backed delivery contract is configured.

No unapproved feature work is part of this queue. The approved guest-order claim path is a P0 implementation item. Historical triage entries below remain provenance and must not be read as current branch/head status without a fresh exact-SHA check.

---


**Working review line:** `integration/issue-202-218-architecture-20261203`  
**Last source/test SHA:** `d9f36bd25cf2a32b16dfa53fabfaf1d34ab9ddcd`  
**Source/test status:** CircleCI SUCCESS; GitHub Actions exact-SHA full-suite and Android/DroidRunner acceptance are not established.

### P0 — exact blockers

| ID | Defect / work item | Current evidence | Required closure |
|---|---|---|---|
| TRIAGE-2026-01 | Mission-cancellation finalization revision binding | SHA `65dad20...` failed four finalization tests. The source distinguishes the 0214 quiescence counter from the 0216 request-race counter. The incorrect 0337 change that conflated them was removed; tests now exercise different values in both domains. | Run focused finalization tests and complete Bun suite on exact SHA `d9f36bd...`; require zero failures and inspect the trigger/evidence rows. |
| TRIAGE-2026-02 | Full migration lineage and populated-upgrade acceptance | 321 numbered SQL files, eight repeated-prefix groups, one archived migration artifact. Source-level inventories exist; this audit did not execute the local D1 harness on the corrected SHA. | Prove clean replay, populated upgrade, second-apply no-op, exact migration ledger, FK checks, effective schema/triggers, rollback and backup/restore. |
| TRIAGE-2026-03 | Android/Termux full-suite acceptance | Issue #215 remains open; no exact-head device exit code 0 was found. | Full test and local D1 workflow on exact source SHA; keep all tests enabled and preserve the raw report. |
| TRIAGE-2026-04 | #202/#218 integration graph | #202/#218 remain Draft/open/unmerged; #218 is non-mergeable against its recorded base; #238 is the existing Draft integration review. | File-level reconciliation and exact-head verification; no bulk merge/rebase/retarget or branch deletion. |
| TRIAGE-2026-05 | Worker/D1/security/build acceptance | The preceding GitHub Actions run skipped FNF/FNF React/Quanta, D1 migration, rollback, backup/restore, Worker, transport, currency, HTTP/RPC security and production build after the Bun suite failed. | Run every gate on the exact corrected SHA; distinguish local D1 from production D1 and SQLite from Worker behavior. |

### P1 — already-built domain closure

1. Commerce order/stock/fulfillment/cancellation atomicity and replay.
2. Shared commission payer snapshots, default-closed launch gate, complete pending-vault evidence and canonical ledger replay.
3. Independent V4 horizontal/vertical referral persistence, TAHAWY exact-unit conservation, Association exclusions and Budget Surplus handling.
4. Stockout route eligibility, exact canonical matching, real fulfilled-sales evidence, route participant attribution, notification/episode lifecycle and journey completion.
5. Agent control-plane approvals, task/lease/effect lifecycle, independent verification, secret quarantine and cancellation finalization.
6. Currency registry precision and display-only FX boundaries.

No new feature work is part of this queue. Historical triage entries below remain provenance and must not be read as current branch/head status without a fresh exact-SHA check.

---

# SWENETR — Error Triage and Cleanup Register

**Updated:** 2026-11-25  
**Working branch:** `fix/shared-commission-payer-split-20261124`  
**Exact current evidence:** PR #97 current head `41e9bbf724538f7891b7072d016fdf7145cf004c` reports CircleCI failure at https://app.circleci.com/workflow/4ebc723d-591a-4f9e-a370-369c9e50d02e/job/d275db5a-88dd-4d57-95a7-0e4d0ba27efa. PR #169 current head is `f23b16f2ddebda9637dd1b4711745be6f2646550`; its latest CircleCI status is failure at https://app.circleci.com/workflow/9de9e9d4-4023-4269-a966-19eab9055a3e/job/e439b67a-0032-4f73-b85a-48878bf21f1f. The last known successful PR #169 source/test checkpoint is `5a734a261feaf0e5df43fc88ee073c1cbf8c4927`; the later migration-0281 trigger qualification and fulfillment response-text changes are candidates only, not proven causes. Raw CircleCI logs are inaccessible through the connected GitHub interface. Issue #170 has zero runner comments/results; no Termux run is claimed. PR #169 remains Draft/open/unmerged and its recorded base `79c5168...` is behind the current PR #97 head `41e9bbf...`; no rebase/retarget has been performed. No populated remote D1 upgrade or production acceptance is claimed. Older branch checkpoints below remain historical evidence unless explicitly reconciled here.

## Exact verification correction — 2026-11-25

- PR #97 exact current head `41e9bbf724538f7891b7072d016fdf7145cf004c`: CircleCI **failure** at 2026-11-24 23:22:16 UTC. Job: https://app.circleci.com/workflow/4ebc723d-591a-4f9e-a370-369c9e50d02e/job/d275db5a-88dd-4d57-95a7-0e4d0ba27efa. Earlier `8951db4...` success is not current-head evidence. PR #97 remains Draft/open/unmerged.
- PR #169 exact current head `c27a854b87af6141dc84a52dd3c847642f4833a8`: CircleCI **failure** at 2026-11-24 22:50:26 UTC. Job: https://app.circleci.com/workflow/672f6eb9-6d84-40d0-b8b2-366ab1962334/job/f882ae8e-568f-4aff-90a6-43c0cae4a4d1. Previous source/test head `5a734a2...` passed. The later changes include a migration-0281 trigger qualification and a fulfillment message update; neither is established as the failure cause. Raw CircleCI logs remain unavailable through the connected GitHub interface.
- PR #169 base SHA `79c5168...` is behind PR #97's current head `41e9bbf...`; do not treat the old base as current or rebase without exact diff/ancestry review.
- Issue #170 has no runner comments/result; Termux verification remains untested.
- No D1/production writes, deployment, financial activation, payout, or public release is claimed.

This is the single current index for error triage. It supplements (does not replace) the cumulative execution register, master plan, migration history, or regression tests.

## Current audit checkpoint — 2026-11-24 (supersedes older status snapshots where they conflict)

**Repository graph (2026-11-25 API snapshot):** 89 branches; 65 open PRs, all Draft; 39 PRs have recorded base SHAs that differ from their current base-branch heads; 24 branches have no open PR head. These are structural counts; each relationship still requires diff/ancestry review. Current branch/PR ancestry and exact disposition are in REPOSITORY-INVENTORY-AND-RECONCILIATION.md. Do not mass-close or delete by age, Draft status or stale base SHA.

**Current P0 queue:**

| ID | Priority | Item | Evidence / next action | Status |
|---|---|---|---|---|
| TRIAGE-021 | P0 | Integration graph and base-branch verification | Active chain remains PR #169 → PR #97 → fix/commission-reserve-terminal-states. PR #97 current head `41e9bbf...` has CircleCI verify failure. PR #169 current head `f23b16f...` also has CircleCI verify failure. Its recorded base is `79c5168...`; PR #97 has three commits after that common ancestor (`8951db4`, `ae6e462`, `41e9bbf`). PR #169 is therefore behind PR #97 by three commits and diverged; no rebase/merge/retarget was performed. Preserve both PRs as Draft/open/unmerged. | OPEN — ancestry/status reconciliation continues |
| TRIAGE-022 | P0 | Commission gate-closed order lifecycle | Owner decision: order creation and fulfillment continue while gate is closed. New v5 orders always preserve immutable 2.50% total / buyer 1.25% / seller 1.25% snapshots. Fulfillment while closed must atomically store the full immutable entitlement/allocation envelope in a pending vault; reopening promotes exactly once. Migrations 0279/0280 and source writers implement a policy_review vault anchor, gate-independent v5 snapshots, immutable destination-policy version at order placement, and an evidence-bound conserved destination plan/hash in the same vault/fulfillment batch. Pre-0280 orders remain not_snapshotted. No V4 settlement/promotion writer or atomic Budget Surplus ledger exists yet. PR #169 exact-head CircleCI is failure on `f23b16f...`; prior source/test head `5a734a2...` passed, while the later migration/message changes and subsequent docs-only commits failed. Raw logs are inaccessible; do not infer a cause. Populated pre-0279 database upgrade, concurrency/replay under real Worker/D1, and production acceptance remain open; promotion is blocked by TRIAGE-030. | CODED — exact-head CI pending; V4 settlement writer/runtime/production acceptance and promotion remain outstanding |
| TRIAGE-023 | P0 | Migration lineage and recovery proof | Current tree has 270 SQL migrations and 262 unique numeric prefixes; duplicate groups 0116, 0117, 0118, 0119, 0122, 0123 and 0268; observed gaps 0054, 0137–0152, 0169 and 0174. Prove clean local D1 replay, second-apply no-op, populated-upgrade preservation, foreign-key checks and interrupted recovery. No production D1 writes. | OPEN — structural inventory only |
| TRIAGE-024 | P0 | Worker/D1 commerce and security acceptance | Source and SQLite tests do not prove authenticated Worker/RPC, D1 batch rollback, concurrent stock/order transitions or populated database compatibility. Run the focused suite in a supported environment and capture exact SHA/log evidence. | OPEN — runtime evidence incomplete |
| TRIAGE-025 | P1 | Referral/Association/TAHAWY financial stack | Continue the successor chain #60 → #64 → #65 → #66 → #68 → #69 → #70 → #72 as one stack. #67 is an earlier writer candidate, not a parallel merge target. #71 is explicitly superseded but its PR description requires retention until #72 is accepted; keep it as historical evidence. Reconcile documented referral-pool/weighting conflicts before allocation or settlement. | OPEN — dependent on P0 |
| TRIAGE-026 | P1 | Stockout route lifecycle and fulfillment attribution | Verify the three-reroute cap/episode distinction, exact canonical product matching, route participant attribution, executor exclusion, immutable journey binding and fulfillment evidence. | OPEN — source inventory exists; full acceptance not established |
| TRIAGE-027 | P2 | Product UI and role journeys | Do not treat screens as operational until each route has server authorization, data contract, loading/error handling and interaction tests. Start only after owning domain/API contracts are accepted. | QUEUED |
| TRIAGE-028 | P3 | Release acceptance | Legal/privacy/accounting, security/accessibility, full E2E, cost review, design/build completion and explicit owner authorization remain release gates. No public exposure. | BLOCKED / NOT ACCEPTED |
| TRIAGE-029 | P0 | Destination-allocation policy conflict | RESOLVED AT POLICY LEVEL by owner on 2026-11-24: 50% project / 10% Association / 20% horizontal merchant-only (executor excluded) / 20% vertical split 10% per transaction side; if one side lacks a tree, its share moves to the other eligible tree; if both lack trees, vertical amount goes immediately to Budget Surplus. Any other amount without an eligible beneficiary also moves immediately to Budget Surplus. Historical 50/20/20/10 snapshots remain immutable. | OWNER DECISION RECORDED — implementation tracked by TRIAGE-030 |
| TRIAGE-030 | P0 | Implement approved commission destination allocation and immediate Budget Surplus fallback | Added `commission-destination-allocation-v2.ts` and focused tests; new order placement now snapshots the V2 destination-policy version; migration 0280 adds immutable order/vault columns and database conservation/evidence/recipient guards; gate-closed fulfillment builds the plan from role ancestry, horizontal eligibility and Association evidence, hashes it, and stores it with the pending-vault envelope atomically. Pre-0280 orders remain not_snapshotted. Still missing: V4 allocation/enrollment/settlement persistence, atomic/idempotent Budget Surplus posting, promotion worker, replay/concurrency/populated-D1 tests. | IN PROGRESS — order/vault plan snapshot path implemented in source; latest exact-head CI failure; no hosted D1 or runtime acceptance |
| TRIAGE-031 | P0 | V3 settlement planner crosses independent vertical/horizontal pools | Existing V3 planner calls `resolveReferralMechanismPoolsV3Minor`, which transfers an authoritatively absent vertical pool into horizontal or vice versa. Preserve V3 policy and historical rows unchanged. Added V4 pure minor-unit and TAHAWY planners/tests with no cross-mechanism transfer; equal vertical remainders route to the same unit's Budget Surplus. The V5 fulfillment vault now captures the V2 destination plan and evidence digest, but the live V3 settlement writer is still not replaced. | OPEN — pure V4 planning and V5 vault snapshot committed; V4 enrollment/settlement tables, writer and Budget Surplus posting remain unimplemented |
| TRIAGE-032 | P0 | Complete V4 destination posting and vault promotion | Implement immutable allocation destination snapshots, parallel V4 enrollment/evidence/settlement persistence, atomic/idempotent Budget Surplus postings for all source components and TAHAWY separation, then exactly-once promotion from policy_review. V2 destination plan is now captured in new v5 vault rows but no financial destination is posted. Preserve historical V3 rows and keep promotion fail-closed until populated D1, replay, concurrency and exact-head CI acceptance. | OPEN — snapshot capture complete; financial ledger/promotion integration pending |

**Current test/migration counts:** 204 test files and 270 migration files (262 unique numeric prefixes) are structural counts only. PR #97 exact current head `41e9bbf...` reports CircleCI failure. PR #169 exact current head `f23b16f...` reports CircleCI failure. The last known successful PR #169 source/test checkpoint is `5a734a2...`; no successful CI is established for later source changes. Issue #170 has no Termux runner result. Do not infer a test result for a commit from another head. The pure destination planner plus V4 minor-unit and TAHAWY settlement planners/tests are committed but not yet integrated into runtime writers, enrollment or migrations. Do not infer test outcomes or merge readiness from prior heads.

**Historical status note:** TRIAGE-001 through TRIAGE-020 and dated checkpoints below preserve their original branch/SHA context. Where an older entry says buyer-pays-full-commission, 150 migrations, 155 test files, or cites a 2026-11-07 current branch, those statements are historical and do not override the current 2026-11-24 owner policy/inventory above.

## Status rules

- **OPEN** — reproducible defect or required acceptance work not yet verified.
- **FIX COMMITTED / CI UNCONFIRMED** — code/test change exists, but the latest relevant validation has not passed.
- **VERIFIED CLOSED** — regression test and a successful relevant run or equivalent direct evidence confirm the fix.
- **HISTORICAL / DUPLICATE** — retained only as historical evidence; do not keep it in active work queues.
- Never delete regression tests, migrations, financial/security decisions, or audit evidence just to reduce file count. Remove duplicate trackers/configurations only after verifying the canonical replacement.

## Current blockers, in execution order

| ID | Priority | Item | Evidence / next action | Status |
|---|---|---|---|---|
| TRIAGE-001 | P0 | Historical CircleCI failure on prior head | Prior head `00d1f523` reported failure (run 435); its exact assertion remains inaccessible. The current implementation head `ea0ab2880941d749f7a714ec27248496f83000b9` passed CircleCI `ci/circleci: verify` (https://app.circleci.com/workflow/79e68a64-d453-4558-93a3-d74988a291b0/job/05f1b139-cb55-420a-91b8-0126ba95eb2d). Preserve the old failure as historical evidence; do not classify its root cause without logs. | OPEN — historical cause unknown |
| TRIAGE-002 | P0 | Real Worker/RPC integration coverage | Current built-Worker suite covers generated RPC ID mapping; registration/login cookies and atomic session rollback; logout/replay; missing IP, CSRF, role/ownership and expired sessions; invalid products; checkout final-unit concurrency/idempotency and injected checkout rollback; acceptance/cancellation/fulfillment retries and terminal race; exact 2.5% commission split/reserve/component conservation; injected fulfillment-ledger rollback; eligible Association reward, duplicate-listing deduplication, fractional-minor-unit Budget Surplus and TAHAWY conservation; membership eligibility race rollback; and a fulfillment response-drop/replay test that compares persisted order, inventory, allocation, reserve, surplus and component state before and after retry. Latest evidence: code commit [`2e04ee5`](https://github.com/ismaileltahawy2/SWENETR/commit/2e04ee5ed4ddaad8c13c0c69baf733990e625f37), CircleCI success ([run](https://app.circleci.com/workflow/08d49cc4-c5dd-4c92-830a-8db0b5614fe3/job/f014c50c-8e3b-4d22-8fc7-60578351a4ed)). | VERIFIED CLOSED — listed local Worker/D1 integration cases pass; remote/production readiness remains separate |
| TRIAGE-003 | P0 | Open pull requests/branches are fragmented | Many draft PRs overlap in order, ledger, security, association, and CI work. Inventory dependency/base/head/checks before closing or deleting any branch. Do not merge as part of cleanup. | OPEN |
| TRIAGE-004 | P0 | Repository status documents contradict each other | `docs/REPOSITORY-STATUS.md` and `docs/COMPREHENSIVE-AUDIT-2026-10-18.md` contain older validation claims that predate the current CircleCI branch and newer migration/test layers. Preserve them as dated historical evidence; add current links/status rather than silently rewriting history. | OPEN |
| TRIAGE-005 | P1 | Migration numbering collision at prefix `0024` | The current active branch contains only `0024_gold_reference_conversion_rule_version.sql`; the former `0024_currency_conversion_canonical_identity.sql` is not present in this branch's current migration directory. Preserve the old cross-branch collision note as historical evidence. Recheck the other branch's migration ledger before any future integration; no active 0024 collision exists on this branch. | OPEN — naming/history cleanup deferred |
| TRIAGE-006 | P1 | Duplicate CircleCI configuration | Removed redundant root `circleci/config.yml` in commit `60bc034`. Canonical `.circleci/config.yml` remains and includes local D1 smoke validation. | VERIFIED CLOSED — cleanup only |
| TRIAGE-007 | P1 | Historical reported validation error `value must be <=` | The master execution register still lists it without a current reproducible request/field. Search current validation code/tests and reproduce before marking closed or changing validation. | OPEN |
| TRIAGE-008 | P1 | Security and commerce acceptance gates remain | Server-side owner authorization, login/IP rate limits, order snapshot integrity, idempotent stock restoration, ledger conservation, and payout/legal gates remain separate acceptance tasks. A passing unit suite alone does not close them. | OPEN |
| TRIAGE-009 | P1 | Public source archive exposure concern in old audit | The 2026-10-18 audit says an uploaded source archive URL appeared publicly reachable and provider purge was not verified. Treat this as unresolved until provider-side evidence proves otherwise; do not infer deletion from repository changes. | OPEN |
| TRIAGE-010 | P0 | Merchant-listed pricing and commission separation requires Worker/D1 end-to-end acceptance | Current policy: the storefront and merchant dashboard display the exact merchant-listed price; the buyer bears SWENETR commission separately and it is not automatically added to the merchant price. The current commission rate is 2.5% of eligible gross sale value, with 50/20/20/10 distribution; 1% is superseded historical policy only. `placeOrder` preserves the listed unit price and quantity total while `commission_basis_minor` records the eligible gross sale basis separately. The built Worker/D1 local RPC suite now verifies the current 2.5% allocation and component split, reserves, replay safety, and rollback; response-loss/replay evidence is recorded on code commit [`2e04ee5`](https://github.com/ismaileltahawy2/SWENETR/commit/2e04ee5ed4ddaad8c13c0c69baf733990e625f37) ([CircleCI](https://app.circleci.com/workflow/08d49cc4-c5dd-4c92-830a-8db0b5614fe3/job/f014c50c-8e3b-4d22-8fc7-60578351a4ed)). Remaining acceptance: verify migration against a real populated pre-migration D1 database and complete the broader remote/production readiness gates before closing the full pricing/financial acceptance item. | OPEN — local Worker/D1 coverage verified; populated-upgrade and remote/production acceptance pending |
| TRIAGE-011 | P1 | Duplicate numeric migration prefixes in the active chain | The current 150-file inventory has duplicate prefixes 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, and 0123×2; missing prefixes through 0160 are 0054 and 0137–0152. The migration inventory test still verifies unique full filenames and the known duplicate prefixes. Migration 0160 is the latest unique migration filename. Do not rename potentially applied migrations or backfill gaps; any cleanup requires a separate D1-ledger/dependency review. | OPEN — inventory/test contract corrected; history cleanup deferred |
| TRIAGE-012 | P1 | Horizontal stockout referral chain durable identity | Resolved by migration `0136_stockout_route_journey_sessions.sql` and subsequent route resolver/checkout/fulfillment integration: journey sessions and ordered hops are order-scoped, reusable route edges remain independent, full path snapshots are bound to order intents and fulfilled evidence, and final executing merchant is excluded by the attribution projection. Worker RPC coverage includes A → B → C, shared-edge reuse, rollback after injected journey writes, concurrent append/fork rejection, and idempotent fulfillment evidence. Exact CI checkpoints: `e908469cd6933dd3246b9a6a2ea4a4abcdc741f6` and `1305dc5b54babe756fe166794860089ea577d9ed`. Remaining separate blocker: V3 horizontal attribution loader/planner are not wired to an atomic V3 financial writer or reserve reclassification; see `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md` and `docs/P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md`. | VERIFIED CLOSED — durable journey identity and route-aware order evidence; financial settlement remains gated |

## Recent code changes — not yet eligible for “verified closed”

These commits show recent fixes or regression coverage in the current branch. The latest recorded CircleCI run #454 for commit `41df146` is **success**, including typecheck, automated tests, local D1 migration smoke test, and build. This verifies that commit's suite, but does not close unrelated integration/security acceptance work.

- `6ab12a6` — runtime conversion-purpose validation.
- `880447c`, `338bed0`, `abb663a`, `887202d` — explicit gold timestamp timezone-offset parsing and regex/capture corrections.
- `4647029`, `adda734`, `2f3b2ce` — FX amount lower/upper boundary regression coverage.
- `00d1f52` — equivalent negative timezone-offset regression coverage.

## Cleanup decisions

1. Keep `.circleci/config.yml`; it is the active configuration path.
2. Remove only the redundant root `circleci/config.yml` after recording its drift here.
3. Do not delete migrations, source tests, or old audit reports. They are evidence, not temporary error notes.
4. Consolidate future task status here and link to this file from the master execution register; do not create another per-error markdown file.
5. A task leaves the active queue only after its fix is evidenced. Keep the short closure note (test + commit + run) in this register, and retain deeper historical context in the existing dated audit/register.

## Closure log

- **TRIAGE-006 — duplicate CircleCI config:** deleted root `circleci/config.yml` in commit `60bc034e2504204681879af4aca67c298b5289e6`; retained canonical `.circleci/config.yml`. This closes the duplicate-config cleanup only, not any application defect.
- No application defect is marked closed by this cleanup. The earlier failed run's exact cause remains unknown despite the newer green status.

## 2026-10-24 follow-up — timestamp validation fix verified

- CircleCI run [#451](https://circleci.com/gh/ismaileltahawy2/SWENETR/451) identified a failing regression in `tests/gold-reference-conversion.test.ts`: `-00:00` was accepted despite the invalid-offset guard.
- Root cause: `assertEffectiveTimestamp` destructured the timestamp regex match with an extra skipped capture slot, so `zone` and `zoneSign` received the wrong capture groups and the negative-zero offset check did not match.
- Fix: commit [`19faa89`](https://github.com/ismaileltahawy2/SWENETR/commit/19faa89c742827849647263cea5265d33cd1c46a) aligns destructuring with the regex capture groups.
- Verification: commit [`41df146`](https://github.com/ismaileltahawy2/SWENETR/commit/41df146f6cca73991b67c35c8a4815106fca6621) passed CircleCI run [#454](https://circleci.com/gh/ismaileltahawy2/SWENETR/454). The suite includes invalid `-00:00` for source and target timestamps, `+05:60`, offsets beyond ±14:00, and equivalent valid offsets. Mark this timestamp-validation defect **VERIFIED CLOSED** for that commit.
- Conversion-identity changes `e6c5341` and `3f22229` were present in the tested branch head; run #454 is the relevant current full-suite result. Do not infer that unrelated open Worker/RPC, security, payout, or legal acceptance items are closed.
- Migration numbering: the two `0024` files are both discovered and applied successfully by the local D1 smoke test on run #454, including a second no-op application. Their shared numeric prefix remains a naming/history concern, not a demonstrated migration execution failure. Avoid renaming existing migration files without a ledger-aware plan.


## 2026-10-25 follow-up — current merchant-listed pricing regression verified

- CircleCI run [#967](https://circleci.com/gh/ismaileltahawy2/SWENETR/967) failed after a new SQL-level test was added; the exact failure was later supplied as a stale source assertion in `tests/commerce-security.test.ts`, which expected the legacy `calculateIncludedOrderPrice` call although current `placeOrder` correctly uses `calculateMerchantListedOrderPrice`.
- Updated the assertion and added direct safety/overflow coverage against the current helper. Also found and corrected a second stale worker-contract SQL test that still used the legacy included-price helper and expected a 505 EGP unit price / 1515 EGP total for a 500 EGP × 3 order. The current contract now verifies 500 EGP × 3 = 1500 EGP payable, with the 15 EGP SWENETR commission calculated separately and allocated 7.50 / 6.00 / 1.50 EGP (represented in minor units in tests).
- Verification: commit [`0c690e7`](https://github.com/ismaileltahawy2/SWENETR/commit/0c690e799ca5794e185e0f769bbbc04d074a6192) passed CircleCI run [#969](https://circleci.com/gh/ismaileltahawy2/SWENETR/969). This verifies the automated suite on that commit only; authenticated Worker/D1 end-to-end acceptance remains open.


## 2026-10-25 follow-up — atomic order creation and cancellation guards

- During source audit, found two conditional D1 batch paths where a conditional `INSERT ... SELECT` could affect zero rows without raising an SQL error. In order placement, a successful stock decrement could therefore have been committed without a matching order/creation event if a later conditional statement silently no-op'd. In cancellation, the final sentinel checked for the absence of the generated event ID but did not require the event to be present for the attempted transition.
- Updated order placement to give the creation event a stable per-request ID and append a fail-closed NOT NULL sentinel. The batch can now commit only when the order and its exact `created` event both exist for the expected merchant; otherwise the sentinel causes the entire batch to roll back.
- Updated cancellation's final sentinel to require the exact `cancelled` event for the current attempt and order state. Added source-contract regression assertions for both guards in `tests/commerce-security.test.ts`.
- Verification: CircleCI passed on commit [`3f0682a`](https://github.com/ismaileltahawy2/SWENETR/commit/3f0682a8c3551cf751e74e18a8481e4c659bae0e), run [#973](https://circleci.com/gh/ismaileltahawy2/SWENETR/973). These are regression checks; real Worker/RPC integration and concurrent transition acceptance remain open.


## Current branch checkpoint — 2026-10-26 05:15 UTC

- Latest inspected branch head before this triage update: `94734f5928789b49b3c1f31274493447526fa903`; CircleCI verify run #1347 was **pending** at inspection. The CircleCI page could not be read through the available page fetch, so no pass/fail conclusion is inferred.
- Static source audit: `validateCurrencyConversionWrite` **is present** in `src/lib/commerce/currency-conversion-idempotency.ts`; it validates the frozen snapshot and delegates retry identity/payload comparison. The canonical conversion rule version in source and current writer tests is `fx-minor-units-v1`. The earlier report of a missing validator / alternate version string is therefore not reproduced by the files inspected on this branch; CI confirmation is still required.
- Static source audit: `tests/commission-reserve-terminal-states.test.ts` contains explicit terminal-state, immutable-facts, direct-terminal-insert, and reserve-pool conservation tests. Some tests temporarily remove guards only to seed an otherwise unreachable terminal fixture and restore the guards; do not remove these tests or weaken the production triggers without a demonstrated failing assertion.
- Current next actions:
  1. Read the latest CI result after it finishes and inspect exact failure logs if red.
  2. If green, run/verify the latest source-level validation evidence and proceed to the isolated Worker/D1 handler gap (TRIAGE-002).
  3. Only after the P0 queue is understood, audit the schema for a dedicated SWENETR-path TAHAWY aggregation book before proposing any new migration.
- This checkpoint is source inspection only; no code tests were executed by this review and no implementation is marked tested or production-verified.


## Aggregation-book schema inventory — 2026-10-26

- The current branch tree contains the TAHAWY component accrual migration `0068_exact_tahawy_component_accrual_ledger.sql`, Association reward ledger migration `0069_association_reward_tahawy_ledger.sql`, referral-tree TAHAWY migration `0071_referral_tree_reward_tahawy.sql`, and the existing Budget Surplus migrations.
- No migration filename or dedicated schema artifact clearly identifies the required per-account TAHAWY aggregation book for the future SWENETR path. This is a preliminary tree inventory, not a complete SQL/schema proof; inspect table definitions and handlers before designing a migration.
- Do not repurpose `commission_component_accruals`, the Association reward ledger, `referral_tree_rewards`, `budget_surplus_entries`, or `budget_surplus_tahawy_entries` as the aggregation book without an explicit schema-level fit review; their existing purposes and invariants must remain intact.
- **Status:** aggregation book remains a P1 design/implementation task. The P0 current CI result is still pending on the latest inspected head, so no new migration is added in this checkpoint.

## Current branch checkpoint — 2026-10-26 21:18 UTC

- Latest inspected head: `fd7e07337e1183033970f474b2ba97273c75aebe` — `test: isolate referral update caps from aggregate guard`.
- CircleCI `ci/circleci: verify` is **success** for this exact commit (job [1613](https://circleci.com/gh/ismaileltahawy2/SWENETR/1613)).
- The run verifies the current repository pipeline after isolating the transaction-referral UPDATE component-cap assertion from the aggregate referral-share guard. The test also separately isolates the exact-safe-integer assertion while restoring the production triggers in `finally`.
- No production migration or commission policy changed in this fix. The pass is not proof of real Worker/RPC end-to-end acceptance.
- Next P0 execution priority remains **TRIAGE-002**: implement the isolated real Worker/D1 request-path integration suite described in `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md`. Do not claim this integration suite exists or has passed until it is actually implemented and run.


## Current branch checkpoint — 2026-10-26 21:28 UTC

- Latest inspected head: [`5ce564c`](https://github.com/ismaileltahawy2/SWENETR/commit/5ce564cdeeac68fc5e9c94274e69cb3e8b8cf219).
- CircleCI `ci/circleci: verify` reported **success** for this exact commit: [run details](https://app.circleci.com/workflow/7959fae3-357d-4bb8-971f-80f0a11851c3/job/b02f9b37-79a4-4c5d-9c2e-d763985fd418).
- Added a generated-transport contract check that derives `loginAccount`, `logoutAccount`, and `updateOrderStatus` IDs from the built server bundle and confirms matching references in the client bundle.
- Added an isolated HTTP RPC security smoke test using the built Worker entry and a temporary local D1 persistence directory. It verifies same-origin unauthenticated denial, cross-origin rejection, missing-Origin/Referer rejection, and unchanged order/event/allocation counts.
- This is a verified **partial** Worker/RPC gate. It does not yet test authenticated sessions, role/ownership cases, checkout concurrency, terminal transition races, or transaction rollback. TRIAGE-002 remains OPEN.


## Current branch checkpoint — 2026-10-26 21:36 UTC

- Latest inspected head: [`84987cd`](https://github.com/ismaileltahawy2/SWENETR/commit/84987cdf027cc15bc72b144625ebcc6eb3dbd967).
- CircleCI `ci/circleci: verify` reported **success** for this exact commit: [run details](https://app.circleci.com/workflow/314a4e29-a0b6-40cb-82d7-99ba708dcc9c/job/141d7065-a88b-4ec8-8801-ff821b8904eb).
- The isolated built-Worker RPC harness now exercises session lookup, role/merchant ownership, successful order acceptance, logout invalidation and stale-cookie replay, cancellation idempotency/stock restoration, fulfillment idempotency/commission allocation, and cancellation-versus-fulfillment concurrency.
- The test continues to reject cross-origin and missing-Origin/Referer mutation requests using a real session cookie and verifies persisted D1 state.
- Remaining P0 acceptance work: actual login/registration session issuance, checkout stock race via RPC, deterministic failure injection proving full batch rollback, and Association eligibility races. No production/preview database or deployment is used.


## Current branch checkpoint — 2026-10-26 21:44 UTC

- Latest tested code head: [`20d6a6e`](https://github.com/ismaileltahawy2/SWENETR/commit/20d6a6eb5c8897faaf02bf24fadcf86b17019c96).
- CircleCI `ci/circleci: verify` reported **success** on that exact code commit: [run details](https://app.circleci.com/workflow/d8996642-256b-4f5c-b861-187e2aae2316/job/75665a0a-fc9f-4882-9561-91db3d152169).
- The local built-Worker RPC suite now also tests final-unit checkout concurrency, idempotent checkout retry, and a forced order INSERT failure. The injected failure must leave stock unchanged and create no order/event; the concurrent checkout must create one order/event and reserve the final unit exactly once.
- Remaining targeted coverage gaps are registration/login cookie issuance and the Association eligibility race between candidate discovery and reward write. TRIAGE-002 remains open until those are tested.


## Current branch checkpoint — 2026-10-26 21:49 UTC

- Inspected branch head: [`6130532`](https://github.com/ismaileltahawy2/SWENETR/commit/613053271213445be503d2a1e774705035ca5341) — `test: assert exact commission split and reserve conservation over RPC`.
- GitHub's `ci/circleci: verify` status for this exact SHA is **success** (status timestamp 2026-10-26 21:49:24 UTC): [CircleCI job](https://app.circleci.com/workflow/28cace72-2783-4519-910b-53c4ad4450e3/job/fe005d6d-e4a1-4010-a8bc-9911ecaeaccc).
- Recent commits on the same branch add real built-Worker/RPC assertions for login missing-IP fail-closed behavior, registration/session batch rollback, Association eligibility changing during fulfillment, invalid checkout product rejection, Association remainder conservation, and exact commission split/reserve/component-accrual conservation. The current RPC test script includes deterministic local-D1 triggers for registration-session failure and Association membership suspension during allocation; the latter must roll back fulfillment and restore the prior membership state.
- The latest exact-split assertion checks a 1,000 EGP gross basis represented as 1000 minor units, 10 minor units commission, project/referral-tree/transaction-referral/Association shares of 5/2/2/1 minor units, and reserve/component-accrual conservation. This is test fixture arithmetic only, not a live payout or production financial operation.
- **Verification boundary:** this green CircleCI status confirms the configured job for this exact SHA. It does not establish production acceptance, live D1 migration compatibility, payout readiness, or legal approval. Do not merge or deploy on the strength of this status alone.
- Remaining P0/P1 work: review the exact configured job steps/logs if a new failure appears; inspect whether the dedicated per-account TAHAWY aggregation book has an existing schema/handler equivalent before proposing any additive migration; retain conversion reporting-only and settlement-disabled; continue reconciliation and owner-only access verification. SWENETR buying/selling remains prohibited and issuance/settlement remain disabled.


## 2026-10-26 follow-up — aggregation-book schema/source audit

- Correction to the earlier preliminary aggregation-book inventory above: the current branch **does contain** migration `0072_tahawy_aggregation_book.sql`, with hardening in migrations `0074`, `0075`, and `0077`–`0080`. The dedicated append-only table is `tahawy_aggregation_book_entries`; it enforces source ownership/amount/currency matching, single claims per source entitlement, exact compensating reversals, immutable rows, and no-delete behavior. Do not add a duplicate table or repurpose Budget Surplus.
- The current API exports `getMyTahawyAggregationLedgerStatus` as a read-only account-scoped status query. Static inspection of `src/lib/api/commerce.functions.ts` found no insert/write path to `tahawy_aggregation_book_entries`; the SQL tests seed the table directly. Therefore the book schema and read-only summary exist, but authenticated account-holder claim/choice recording through the real Worker/D1 handler remains unimplemented/unverified.
- The table currently accepts only `association_reward_tahawy` and `referral_tree_reward` source types. Before expanding it, map each other approved TAHAWY source to its actual beneficiary, exact amount, currency context, terminal/reversal state and idempotency evidence. In particular, do not treat the project-owned commission component or an unverified transaction-referral string as a customer entitlement.
- The new write path, if designed, must record a user's explicit choice and claim an eligible source entitlement atomically; exact retries must reconcile to the same row, conflicting retries must fail closed, and no SWENETR issuance, market trading, Budget Surplus mutation or live-currency settlement may be enabled by recording a choice. Buying/selling SWENETR remains prohibited.
- Verification: the prior code head `613053271213445be503d2a1e774705035ca5341` had a green CircleCI status. The documentation-only follow-up commit is `47872416332697e029b97d1d421df2a1c9fd6159`; its CI status was checked as success before this correction was prepared. Re-check the final correction commit's status before treating the documentation update as verified.
## Current branch checkpoint — 2026-10-26

- Latest tested code head: [`6130532`](https://github.com/ismaileltahawy2/SWENETR/commit/613053271213445be503d2a1e774705035ca5341).
- CircleCI `ci/circleci: verify` reported **success** for that exact code commit: [run details](https://app.circleci.com/workflow/28cace72-2783-4519-910b-53c4ad4450e3/job/fe005d6d-e4a1-4010-a8bc-9911ecaeaccc).
- TRIAGE-002 is closed for the explicitly listed local Worker/D1 integration scope. This does not close separate security/compliance, remote D1, production, payout, or PR-head verification gates.
- PR #21 and other overlapping draft PRs remain untouched; the suite must be present and green on a PR's exact head before that PR can rely on this evidence.

## Architecture-first queue alignment — 2026-10-27

- Canonical task ordering now lives in `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`; it supersedes earlier conflicting immediate-work lists for ordering only.
- Current branch checkpoint recorded in `docs/EXECUTION-REGISTER.md`. Latest verified documentation head at that checkpoint: `153acf3c17e4cfaa62a1abad4555afdff353a23e`, CircleCI success. Later documentation edits require a fresh status check; never reuse that green status as evidence for a newer commit.
- Current binding commission split is **50% project / 20% registration-referral tree / 20% transaction referral or reroute / 10% Merchant Association**. Historical 50/40/10 statements must not be used to implement or test current allocation behavior.
- Repository documentation scope is now aligned: root `AGENTS.md` explicitly scopes its inherited scroll-scrub/Higgsfield instructions as legacy scaffold text, and the current Master Plan labels earlier deployment claims as historical while matching the README's blocked/not-deployable release gate. The underlying source/configuration/platform-binding completeness is still unverified; do not treat the wording correction as proof of deployability.
- Progress percentages must be calculated only after task scope and denominators are reconciled. Until then, use evidence-based statuses (coded, tested, reviewed, blocked) rather than invented whole-project percentages.


## 2026-10-27 — Active baseline: governance scoped; latest CI still pending

- Root `AGENTS.md` now contains an opening scope notice: inherited scroll-scrub/Higgsfield instructions are preserved as legacy scaffold notes and do not govern SWENETR architecture or task scope. The underlying text was not deleted.
- Latest commit at the time of this update: `ce28d95e770766ec6aa67393138dfe12f91330c4`; CircleCI `ci/circleci: verify` was **pending** (run 1751). Re-check the exact head/status before using this as current evidence.
- The preceding commit `f2df1f6b4c7e8ad8fb83d53e5e718e6d0b8b7a9d` had a CircleCI **failure** (run 1748). Its public pipeline page requires login, so the failing step/assertion could not be inspected. Cause remains **unknown**; do not label this a docs-only issue or a flaky test without evidence.
- `README.md` readiness statement remains the active release gate: full source migration is described as incomplete. The Master Plan now explicitly treats old deployment records as historical and agrees with that gate. The AGENTS scope notice only scopes inherited instructions; neither documentation change establishes deployability.
- Next active P0: get exact step logs if authenticated access is available; otherwise run/reproduce checks with logs, then audit ordered migrations and local Worker/D1 behavior. Keep financial activation disabled.


## P0 — Migration sequence history gap (newly observed 2026-10-27)

- Static inventory found 106 migration files numbered through `0107`, with `0054` absent between `0053` and `0055`.
- Status: **OPEN / investigate history**. This alone does not prove Wrangler will fail; do not create or renumber a migration without determining whether a migration was intentionally removed, renamed, or never committed.
- Acceptance: inspect migration file history and the repository's Wrangler migration ledger expectations; run the existing local-only D1 harness twice from a clean test environment; confirm the second application is a no-op and the required triggers/schema exist. Do not use remote/production D1.
- Separate observation: `0062_order_snapshot_immutable.sql` allows only the narrow pre-allocation legacy initialization from zero commission basis to order total. Review all later exceptions and dependent triggers before changing snapshot rules.


## 2026-10-27 — Update: customer identity guards verified behaviorally

- `tests/schema.test.ts` now checks insert-time role/distinct-account enforcement and post-insert identity immutability for `orders.customer_user_id`.
- Presence-only D1 smoke assertions for the two trigger names caused CI failure on the commits that introduced them; after removing those assertions while retaining the column smoke check and behavioral test, commit `339822cfdbb70d4888c91d8c91c4e8d7654307cc` passed CI. CircleCI logs were login-gated, so do not claim a specific failing command beyond this controlled comparison.
- The `0054` numbering gap is not a violation of current `tests/schema.test.ts`, which requires unique numeric prefixes but not contiguous numbering. No migration placeholder/renumbering is warranted absent evidence of a ledger incompatibility.


## P0 — Concurrent order idempotency must bind to customer identity (fixed, CI green)

- Review of `placeOrder` found that the initial idempotency replay path compared `orders.customer_user_id` with the authenticated customer, but the concurrent-retry reconciliation path did not select or compare that field.
- Fix: concurrent reconciliation now reads `o.customer_user_id` and requires it to equal the current authenticated customer identity before treating the prior order as the same request. Added a regression assertion in `tests/commerce-security.test.ts`.
- Verification: implementation commit `2894541c768f0fb8f8c16092b3cc2e4e9c896b55` passed CircleCI; regression-test commit `891679319455dac669b86d42ba28fe1e4b102b30` also passed CircleCI. This closes this specific retry identity mismatch; it does not close the broader P0 transaction/security audit.


## P0 — Current verification correction (2026-10-27)

- Earlier status checks for the customer-bound retry change were later reported as failed; do not rely on the earlier transient green observations recorded above.
- Investigation found an existing source-contract assertion expected the concurrent retry comparison to end at the referral-code clause. Adding the customer identity comparison changed that exact text, so the regression assertion was updated and consolidated with the existing idempotency test.
- `scripts/check-adaptation.mjs` now also requires the concurrent retry query to select `customer_user_id` and compare it with `customerUserId`.
- Latest code/test-contract commit `c5fefc2223ed4851ed431012bf61528e8389c475` has CircleCI **success** at the latest status query. Recheck on subsequent commits; this validates the current commit, not the entire P0 audit.


## 2026-10-27 — Merchant dashboard security test contract corrected (CI green)

- The failure reported by CircleCI run #1858 was a brittle source-string assertion in `tests/commerce-security.test.ts`: it expected the unqualified literal `WHERE owner_id=?`, while the implementation correctly qualifies ownership predicates as `p.owner_id=?` and `products.owner_id=?`.
- Updated the test to assert the concrete product-list predicate `FROM products p WHERE p.owner_id=? AND p.deleted_at IS NULL` and the aggregate predicate `WHERE products.owner_id=?`. Existing checks for authenticated merchant role, bound `user.id`, order ownership and product/order join ownership remain intact.
- Code implementation was not changed; no tenant-scope relaxation was made.
- Verification: commit [`01f6437`](https://github.com/ismaileltahawy2/SWENETR/commit/01f6437767db7d324b6e2c18e671afde48a500c7) has `ci/circleci: verify` **success** (CircleCI [#1859](https://circleci.com/gh/ismaileltahawy2/SWENETR/1859)). This closes the exact assertion failure only; broader P0 authorization and Worker/D1 integration gates remain open.

## P0 — TAHAWY minor-unit scale conflicts with planned SWENETR denomination (2026-10-27)

- **Observed source evidence:** `src/lib/commerce/tahawy-units.ts` defines `TAHAWY_PER_MINOR_UNIT = 100_000_000n`; `src/lib/commerce/tahawy-aggregation.ts` separately defines `TAHAWY_PER_PLANNED_SWENETR = 100_000_000n`. The current tests explicitly map one minor unit for EGP, USD, and JPY to the same TAHAWY count. These are different semantic units and must not be treated as interchangeable just because the integer scale currently matches.
- **Policy risk:** the commission entitlement document contains older, conflicting wording about the TAHAWY-to-SWENETR ratio and the 100-unit threshold route. The owner-approved 2026-10-27 clarification appended to `docs/COMMISSION-ENTITLEMENT-CORE.md` establishes the active interpretation: TAHAWY's 100,000,000 scale is per underlying live-currency minor unit; SWENETR's future denomination must be explicitly reconciled and versioned separately; a 100-SWENETR threshold choice is only a future gated option; buying/selling SWENETR remains prohibited.
- **Safe current state:** no SWENETR issuance/mining or real-money settlement may be enabled. The pure aggregation helper is not evidence of an authorized conversion or a live balance.
- **Required next steps:** audit all call sites, schema, migrations, route-choice handlers, tests, and documentation that use `TAHAWY_PER_PLANNED_SWENETR` or assume the same 100,000,000 scale means both a live-currency minor unit and a SWENETR unit. Propose an additive, typed/versioned denomination contract and migration-compatible test plan before changing code. Preserve historical ledger facts; never rewrite balances or retroactively reinterpret stored values without a reviewed reconciliation plan.
- **Acceptance evidence:** unit tests for currency-specific TAHAWY scale and SWENETR denomination separation; D1/Worker integration tests for threshold and route choice; idempotency/concurrency/reversal proofs; successful branch CI. No local test or database run is claimed by this static audit.

## P0 — TAHAWY route choice could be recorded before sale fulfillment (2026-10-27)

- **Observed:** `recordMyTahawyAggregationChoice` previously loaded reward rows and rejected only cancelled/reversed statuses. The source query did not join the associated order, so a held entitlement attached to a pending/accepted order could be claimed into the aggregation book before the sale was finalized.
- **Fix:** server handler now requires `orders.status = 'fulfilled'` for both referral-tree and Association sources. Additive migration `0117_tahawy_claim_requires_fulfilled_order.sql` enforces the same invariant at the database boundary for new claim rows. Historical rows are not rewritten.
- **Regression test:** `tests/tahawy-aggregation-book.test.ts` verifies a source order reset to `accepted` cannot create a claim. The first attempt used a duplicate migration number, which was corrected by moving the guard to `0117_tahawy_claim_requires_fulfilled_order.sql`; final CI verification is tracked against the current branch commits, not the superseded migration commits.
- **Remaining boundary:** this records only a route choice after order fulfillment. It does not make a held reward payable, issue SWENETR, settle live currency, or close the broader D1 populated-migration/concurrency/reversal acceptance gates.

## P0 — Aggregated reward could also be released through the legacy payout state machine (2026-10-27)

- **Observed:** the aggregation endpoint rejected cancelled/reversed source rows but did not require the reward to still be in the `held` state. A source that had already moved to `eligible`, `payable`, or `paid` could be considered for a route claim, risking double use across the aggregation and legacy reward flows.
- **Fix:** handler commit `c60829c90383adb298eb7650d5801949cd3c5183` now accepts only `held` sources. Migration `0116_tahawy_aggregation_source_reservation.sql` adds a database guard requiring a held beneficiary-owned source for claims and prevents claimed rewards from transitioning to `eligible`/`payable`/`paid` through legacy status updates.
- **Regression coverage:** `tests/tahawy-aggregation-book.test.ts` verifies a non-held source cannot be claimed and a claimed source cannot later be released through the legacy status workflow. The test drops the existing payout gate only inside the isolated test to prove the new reservation guard itself. The source-reservation migration is now `0116_tahawy_aggregation_source_reservation.sql`; integrated regression-test commit `6dd8985c18c65fba383a1de0f02ef18c95ffa8e8` subsequently passed CircleCI after the migration inventory was made unique.
- **Guardrails:** source cancellation/reversal still requires a compensating aggregation-book reversal under migration `0079`; terminal source states remain immutable under `0080`. This remains a record-only lock: no payout, issuance, or settlement is enabled.

## Migration sequence audit — 2026-10-27

- The branch inventory now contains 116 SQL migrations numbered through `0117`, with no duplicate numeric prefixes. The TAHAWY additions use `0116` and `0117`; older duplicate-numbered draft files were removed. Keep numeric migration prefixes unique and re-check this inventory after adding migrations.

## Follow-up on TAHAWY CI failure — test fixture correction (2026-10-27)

- Static review found the new unfulfilled-order regression test was changing a seeded `fulfilled` order back to `accepted`, which conflicts with the order state machine's terminal-state invariant. The fixture now accepts an explicit initial order state and seeds `accepted` directly for this test; no production state-machine rule was weakened.
- Corrective test commit: `4ea0219b8a69893b2ce9ed8e9a9915f31a76a829`. CircleCI run #1898 was pending at last check. This is a plausible test-fixture defect found by static review, not a confirmed root cause from CircleCI logs; the private job log remains inaccessible through the available inspection path.

## Current integrated verification — provisional SWENETR threshold fail-closed (2026-10-27)

- `getMyTahawyAggregationLedgerStatus` now explicitly marks the displayed unit estimate as `planningOnly: true`, returns `swenetrDenominationReconciled: false`, and forces the operational `choiceThresholdReached` flag to `false` until the SWENETR denomination is reconciled. The pure arithmetic helper remains provisional only; it does not authorize a choice or financial action.
- Integrated code commit `366752fa2ced066f357faf1c42f8ed0a7680d9e4` later reported CircleCI failure (run #1901), so its earlier success is not treated as final evidence. The later branch head `201a1ea55b093c0a2f22dc530674af52b5e05438` passed `ci/circleci: verify` (https://app.circleci.com/workflow/1fb38eb8-ea21-4993-8650-34d0f6790586/job/21c90f19-c6eb-4373-a0b8-a116268f3a88) after the wallet policy wording was reconciled. No local test execution or live D1 test is claimed.


## Migration-prefix collision audit — 2026-10-27

- **Observed on current branch tree:** migration filenames had duplicate numeric prefixes `0116`, `0117`, `0118`, and `0119`. The duplicate `0121_budget_surplus_referral_fractional_remainder.sql` was removed on 2026-10-27 because the branch already contains the broader `0121_budget_surplus_referral_remainder_reason.sql` migration.
- **Impact:** fresh SQLite test helpers sort filenames lexicographically and execute migration files in that order. A duplicate `0121` could apply conflicting trigger definitions, and the removed file used a reason value that did not match the broader migration's allowed referral reason. This was a concrete same-prefix conflict, distinct from the earlier `0116`–`0119` naming cleanup concern.
- **Safe handling:** do not silently rename historical `0116`–`0119` files. Verify Wrangler's local migration ledger and any deployed migration history before considering a compatibility-preserving normalization.
- **Verification boundary:** CircleCI passed for implementation/test commit `2891f5133241d7ad0259fc1978d01078241780e9`. The latest correction removes the duplicate `0121` and aligns the Budget Surplus regression test to `referral_minor_unit_remainder`; its CircleCI run is pending. No local Bun execution or production database migration was performed in this session.
- **Next action:** wait for CI on the correction commit, fix any reported failure, and keep settlement/payout disabled until the full atomic reserve-reclassification contract is implemented and tested.


## Order idempotency typecheck — stock-out route identity (2026-10-27)

- **Observed CI failure:** CircleCI verify run #2112 failed in `bun run typecheck` because the concurrent-order result type omitted `stockout_route_id`, while the query selected the route identity and the idempotency comparison read it.
- **Correction:** commit `00e48398b99c4a937f10ba6e48052c7d7d148b39` adds `stockout_route_id: string | null` to the explicit concurrent-order type. The SQL scalar subquery already returns this field and the matching prior-order query already typed it the same way; this aligns the declaration rather than weakening the comparison.
- **Verification boundary:** CircleCI verify run #2119 was pending at the latest status check. Treat the type correction as applied, not yet CI-verified; do not claim typecheck or tests passed until the run completes.


## 2026-10-28 follow-up — Association eligibility guard precedence verified

- The 0122_association_requires_three_fulfilled_sales.sql guard now applies the three-sale threshold only when the reward's order, allocation, currency, active membership, active listing, and verified canonical-product context are otherwise valid. Invalid writes therefore continue to reach the established ledger guards and report the relevant order/currency/amount/pool failure instead of being masked by the new eligibility message.
- Updated Association fixtures in tests/tahawy-aggregation-book.test.ts, tests/schema.test.ts, tests/budget-surplus-ledger.test.ts, and tests/commerce-ledger-sqlite.test.ts to seed three completed sales by the receiving merchant for the exact verified canonical product when testing a different financial invariant.
- Commits: c2cb2bdde0f5637525bf19975b5d236ba02748f4 (migration), 742311ccb0fc0d63ec14c85476a591b0587e227b, 24c00e0b8670feba9ba80bee8e748541cef6708c, 0c1ca88c9a4b6cf2ad38d4c7a056ba4768819594, and 4c344d4c53f19af10d5165d56d2b372279352840 (latest test fixture update).
- Verification: CircleCI ci/circleci: verify reported SUCCESS for commit [4c344d4c53f19af10d5165d56d2b372279352840](https://github.com/ismaileltahawy2/SWENETR/commit/4c344d4c53f19af10d5165d56d2b372279352840) ([exact CircleCI job](https://app.circleci.com/workflow/dfa13273-a918-49e8-af0c-26db7d96ffc2/job/df5bc78d-f530-4648-a6ca-0f6af74edeac)). Mark this regression VERIFIED CLOSED for that tested commit. This does not close the broader authenticated Worker/D1, payout, or production-acceptance gates.


## P1 — Runtime Intl precision differs from supplied ISO_4217 minor-unit data (2026-11-05)

- **Observed:** A local diagnostic compared the user-supplied `ISO_4217` XML (declared publication date `2026-09-17`) with Node.js `Intl.supportedValuesOf("currency")` and `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` in Node 22.16.0. Of 156 codes present in both sets, 13 numeric precision values differed. Examples: AFN XML=2/runtime=0; ALL=2/0; IQD=3/0; IRR=2/0; LBP=2/0; SYP=2/0; YER=2/0. The XML contains 178 distinct non-empty codes; the runtime list contains 162. This is diagnostic evidence from Node, not a Bun/CircleCI runtime test.
- **Affected source paths identified:** `getCurrencyMinorDigits` is called by the authenticated reporting-conversion action for both source and target currencies, by `currency-conversion-writer.ts` as a persistence guard, and by TAHAWY aggregation claim creation for the source reward currency. Current product creation remains EGP-only and hardcodes 2 digits; current EGP behavior is not shown to be affected by this mismatch.
- **Risk:** Runtime formatting metadata is not a stable ISO accounting minor-unit authority. A reporting conversion involving a mismatched currency may use the wrong target/source scale or be rejected against runtime-derived digits. Historical persisted values remain unchanged; do not mass-rewrite them.
- **Status:** INVESTIGATING / BLOCKED on approved authoritative registry provenance, source licensing/reuse terms, currency classification, and a reviewed migration strategy. The supplied XML has been recorded as analysis evidence only; it has not been vendored or seeded.
- **Next safe actions:** confirm the exact runtime behavior under the repository's supported Bun version; enumerate currencies actually used by existing financial records and tests; define a reviewed allowlist for each use; design the versioned registry and legacy-provenance treatment; then add regression tests for all observed mismatches and the clean/populated migration paths.
- **Not authorized or claimed:** no added transaction currencies, no change to EGP-only product creation, no reporting conversion behavior change, no TAHAWY settlement, no SWENETR issuance, and no cash movement.


## Repository-wide reconciliation update — 2026-11-05

See `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md` for the 906-file / 142-migration snapshot, all 53 open Draft PRs, 69 branches, and the dependency-ordered work queue.

| ID | Priority | Item | Evidence / next action | Status |
|---|---|---|---|---|
| TRIAGE-013 | P0 | Settlement/route PR stack is not merge-ready | Exact-head combined statuses and base/head comparisons: #60 CircleCI failure; #64 failure; #65 success; #66 failure and diverged 33 ahead / 43 behind; #67 success but diverged 22 ahead / 5 behind; #68 success; #69 success but diverged 11 ahead / 40 behind; #70 failure; #71 success but superseded/diverged; #72 success but stacked on failed #70. Inspect failed CircleCI runs #3146, #3204, #3316, and #3574; reconcile migration 0150 variants and route evidence before any merge. | OPEN — integration blocked |
| TRIAGE-014 | P0 | Inventory/documentation count drift | Current tree has 142 numbered migrations, not the older 135/128 counts in historical docs; 69 branches and 53 open Draft PRs. Current snapshot recorded in repository inventory; historical observations remain dated and are not silently rewritten. | IN PROGRESS — inventory recorded; branch-by-branch disposition remains open |
| TRIAGE-015 | P0 | Current documentation checkpoint CI | Inventory and execution-plan/register commits were made on the working branch. Inventory documentation checkpoint commit `0e3b809458e48c7700d7602f2ede2b9a598432e9` reported `ci/circleci: verify = success` on 2026-11-05. This is a historical checkpoint, not the current branch head or a full-project/production acceptance result. | IN PROGRESS — CircleCI pending |


## P0 — Referral settlement migration 0150 collision across stacked PRs (2026-11-05)

- **Observed directly from the open PR file lists:** PR #65 adds `migrations/0150_transaction_referral_target_and_participant_evidence.sql` (blob `f25761c73cad4065a0b00739b61c92bd71f6487c`) and PR #66, whose base is PR #65's branch, adds a second file with the same numeric migration prefix: `migrations/0150_transaction_referral_target_and_route_roles.sql` (blob `0f0398edc0275e546a70d39c4f49f64a4f4c6d95`). These are different SQL implementations, not duplicate names, and both would enter the same stacked migration directory if the PR chain were integrated unchanged.
- **Behavioral difference:** both rebuild `transaction_referral_rewards` to allow a NULL terminal target and add immutable route-role evidence, but they use different table/evidence contracts and settlement commit guards. They cannot be assumed interchangeable or applied together based on matching intent.
- **CI snapshot:** PR #65 exact head `a6167c6f032988dda9c39e14edc5653313dcbc3c` = success; PR #66 exact head `3c4d2b491289daf44e07a1491852879a254777b3` = failure. PR #66 must not be merged until one canonical migration is designed and the downstream code/tests are reconciled against it.
- **Required resolution:** compare all schema objects, triggers, constraints, writer/read-model consumers, historical-row preservation, and migration tests; produce one additive, uniquely numbered canonical migration (only after confirming no deployed migration ledger contains either draft); consolidate tests for both source/receiver role completeness and first-outgoing-hop projection; then run clean and populated SQLite/D1-compatible migration tests twice and exact-head CI.
- **Not done:** no migration renumbering, deletion, merge, deployment, or financial activation. The two draft files remain untouched pending canonical reconciliation.

- **Additional executable conflict confirmed:** the two files both create `transaction_referral_reward_route_participants` and reuse trigger names including `trg_transaction_referral_reward_facts_immutable`, `trg_transaction_referral_route_participant_source_guard`, `trg_transaction_referral_route_participants_immutable`, and `trg_transaction_referral_route_participants_no_delete`. Applying both unchanged would fail on duplicate SQLite objects, not merely produce a duplicate numeric prefix. Their reward-table strategies also differ: PR #65 archives legacy scalar targets in `transaction_referral_reward_legacy_targets`; PR #66 rebuilds the reward table as `transaction_referral_rewards_nullable_target` and reinstalls a wider guard set.
- **Existing regression contract:** current `tests/schema.test.ts` asserts the known duplicate-prefix set is exactly 0116/0117/0118/0119/0122/0123. The combined PR chain would add a second 0150 and invalidate that contract. Do not simply edit the expected list to bless the collision; consolidate the schema into one migration first.


## P0 — Commission policy branch conflicts with owner decisions (2026-11-05)

- **PR #30 is obsolete for the active commission rate:** its `src/lib/project-pricing.ts` hard-codes 100 basis points (1.00%), and migration `0015_order_separate_commission.sql` rejects any new commission snapshot whose rate is not 100 bps. Its exact head is CircleCI **failure**. Do not merge this 1% implementation into the current policy line.
- **PRs #50 → #51 → #52 contain a separate policy/runtime chain:** #50 adds a 250-bps ordinary-sale calculator but divides the total equally between buyer and seller (1.25% each); #51 adds immutable payer/rate order snapshots; #52 wires those snapshots into order placement/fulfillment. Exact-head CI: #50 **failure**, #51 **failure**, #52 **success**. #52 is stacked on #51 and cannot be treated as independently merge-ready.
- **Owner-decision mismatch:** the recorded owner decision for ordinary sales is that the **buyer bears the commission**. The #50 calculator instead sets `buyerCharge=(commission+1)/2` and `sellerCharge=commission/2`. This is a material payer-policy conflict; do not adopt the equal-payer implementation or its UI copy. Keep the approved 50/20/20/10 internal allocation distinct from who pays the fee.
- **Auction policy not established by the available owner decision:** #50 introduces a 10.00% auction rate and allocates 100% to the project. The established auction decision says auction commission replaces ordinary-sale commission and is paid after deal completion; it does not establish this 10% rate or the 100%-project allocation. Treat those values as unapproved proposal until explicitly confirmed; do not implement or collect them.
- **Historical 1% → 2.5% direction:** the owner approved an auditable retrospective adjustment from 1.00% to 2.50%, while preserving immutable historical ledger rows and requiring an append-only restatement/reconciliation path. The #50 policy document says existing orders retain their original rate and does not implement that approved restatement. Keep the restatement as a separate gated workstream; never rewrite old rows or run a financial restatement from these PRs.
- **Required resolution:** reconcile payer responsibility, ordinary-sale 250-bps rate and 50/20/20/10 internal split, auction rate/allocation, and retrospective restatement into one versioned policy specification; update calculator, snapshot schema, runtime writer, UI, tests, and migration guards as one coordinated chain; then exact-head CI and local clean/populated D1 tests. No merge, payout, or financial activation is authorized by this triage entry.


## P0 — Current order payable amount omits the buyer-paid commission (2026-11-05)

- **Current working-branch source:** `src/lib/commerce/merchant-listed-price.ts` explicitly sets `payableUnitMinor = listedUnitMinor` and `payableTotalMinor = listedUnitMinor * quantity`; `src/lib/api/commerce.functions.ts` persists that amount as `orders.total_minor`. The order snapshot has a separate `commission_basis_minor`, but no immutable buyer commission amount/policy-version/payer snapshot is written by this path.
- **Policy mismatch:** the owner-selected ordinary-sale payer is the buyer, and the active total commission rate is 2.50% of eligible gross sale value. The current order-placement amount therefore does not yet include the buyer's separate commission line in the buyer payable total. This is a missing implementation contract, not permission to add the fee to the merchant-listed product price.
- **PR lineage:** PR #50/#51/#52 attempts to add order snapshots and runtime use, but its equal 1.25% buyer/seller split conflicts with the buyer-pays decision; #52's green status is insufficient because #50 and #51 are failing ancestors. PR #30's 1% implementation is obsolete.
- **Required safe implementation:** define an immutable order policy snapshot containing merchant gross, 250-bps total fee, buyer-paid fee, buyer payable total, policy version, currency precision/version and payer identity; preserve merchant-listed price unchanged; make idempotent retries return the original snapshot; bind fulfillment allocation to the same gross and policy snapshot; prove exact minor-unit conservation and failure rollback in Worker/D1. Do not calculate from seller profit or apply 2.5% to a total already including the fee.
- **Boundary:** no payment collection, seller payout, reserve release, historical restatement, or real-money movement is authorized by this source audit. Historical 1% → 2.5% remains an append-only preview/reconciliation/reversal workstream; no historical rows are rewritten.


## P0 — Independent legacy PR lines reuse migration prefixes (2026-11-05)

- **Prefix 0005 appears in three independent open branches:** PR #9 adds `0005_referral_codes.sql`; PR #21 adds `0005_merchant_association_pool.sql`; PR #24 adds `0005_product_owner_history_guard.sql`. Their SQL objects are different, but a combined migration directory violates the repository's unique-prefix contract and deterministic migration sequence.
- **Prefixes 0014 and 0015 also collide:** PR #30 adds `0014_order_price_uplift_snapshot.sql` and `0015_order_separate_commission.sql`; PR #21 adds `0014_order_commission_status_consistency.sql` and `0015_commission_reserve_amount_guards.sql`. These migrations have different purposes and cannot be treated as alternate filenames for the same schema change.
- **Branch context:** PR #9, #21, #24, and #30 are separate histories/base lines. PR #21 is 508 commits ahead / 15 behind its reported base and has exact-head CI success; PR #9 has no reported exact-head status; PR #24 and #30 are failing. PR #21's green result does not establish compatibility with the other branch histories.
- **Required resolution:** establish the canonical ancestry and migration ledger for the target integration branch; determine which migration bodies are already present/applied; combine their SQL changes in dependency order under unique new prefixes only where safe; preserve deployed migration names; add populated-database upgrade fixtures and exact-prefix tests; then run the local Wrangler D1 harness twice. Do not simply renumber all old migrations or merge these PRs as a batch.


## Latest working-branch verification — 2026-11-05

- Exact branch head at this checkpoint: `16e07aaf2eee3870905951775d9e198890d28b86`.
- Exact-head combined status: CircleCI `ci/circleci: verify = success`.
- This checkpoint includes buyer-paid 2.5% order snapshots, owner-only persisted/read-only historical restatement previews, paginated batch preview, Worker/D1 checkout snapshot assertion, API fulfillment validation, and database-level fulfillment plus allocation matching guards. CircleCI ran the full test suite, adaptation/UI checks, local D1 apply-twice smoke test, Worker build and RPC harness.
- This does not establish production D1 concurrency, production migration, payment collection, payouts, or historical financial restatement.
- The PR matrix is a point-in-time snapshot. Recheck every PR head/base and status before any integration decision.


## P0 — Referral PR stack uses a second, incompatible stockout-route schema (2026-11-05)

- **Current working branch:** migration `0136_stockout_route_journey_sessions.sql` and current `src/lib/api/commerce.functions.ts` use `stockout_route_chain_sessions`, `stockout_route_chain_hops`, and `stockout_route_chain_events`; the API references these session/hop tables throughout the order journey.
- **PR #64 route model:** migration `0146_stockout_route_chains_and_order_snapshots.sql` introduces a different model: `stockout_route_chains`, `stockout_route_hops`, `stockout_route_order_snapshots`, and `stockout_route_order_snapshot_hops`, with separate legacy-hop links and normalized snapshot evidence. Its exact head is CircleCI **failure**.
- **Downstream dependency:** PR #65's migrations 0148–0151 and the PR #66 migration 0150 reference the PR #64 snapshot/hop model. They are not a drop-in extension of the current 0136 session/hop model. Their tests and writers must be ported or the target architecture explicitly changed before integration.
- **Assessment:** these are two competing implementations of the same owner requirement to preserve the complete ordered stockout route and immutable fulfillment evidence. Do not install both models as parallel production systems merely to make the referral PR stack apply.
- **Required resolution:** compare the current 0136 session/hop state machine with PR #64's normalized snapshot design; select one canonical model based on route immutability, three-reroute limit, order binding, fulfillment evidence, and readback completeness; port the missing guarantees into the selected model; then reconcile PR #65/#66 route-role evidence and the 0150 collision against that canonical schema. Require clean/populated migration tests and exact-head CI. No migration or runtime change was made in this audit.


## P0 — Open PR histories are divergent from the working branch (2026-11-05)

- Compared all 53 open PR head SHAs against working-branch baseline `5f45f84a54b64a5971bf024f362d9006cc1085b3`; the full per-PR table is in `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md`.
- PRs #60–#72 are all divergent: their heads contain 293–905 commits not in that working baseline, while the working baseline contains 451 commits not in those PR heads. This is not a simple rebase or fast-forward situation.
- Older histories are even more distant: #21/#35 are 2,475 working-only commits behind; #15 is 2,652 behind; several early PRs are 2,817 behind. PRs #17/#13/#12 are already behind the working baseline with zero PR-only commits in this comparison.
- Working branch vs `main` at the same snapshot: 2,817 ahead / 28 behind, with merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`.
- **Required resolution:** use the current working branch only as the active audit/work target; no permanent canonical-branch policy is recorded. Do not merge main wholesale or merge Draft PRs. Obtain an explicit owner decision before changing the long-term branch strategy. Port only individually reviewed requirements/patches into the selected target, resolve schema/migration/test conflicts, and re-run exact-head CI. The cross-branch comparison predates the later buyer-paid helper/docs commits and must be refreshed before any future integration.


## 2026-11-07 — Current-branch status refresh

This section supersedes older status statements above only where the active branch now has newer implementation or inventory evidence. Historical failures and divergent PR evidence remain preserved.

### TRIAGE-010 — buyer-paid commission snapshot implementation

- The specific earlier defect that order payable amount omitted the buyer-paid commission is now **implemented on the current branch**: migration 0153 stores the immutable 250bp buyer-paid order snapshot; migration 0154 binds commission allocation and fulfillment to that snapshot; the API computes and persists buyer payable total separately from merchant-listed gross.
- Current ordinary order and commission transaction currency remains EGP. Product creation hardcodes EGP/two digits; order placement rejects non-EGP before price/commission calculation and stock reservation.
- Source/test coverage includes populated legacy migration preservation, immutable order snapshot and allocation matching, current buyer-paid 250bp arithmetic, and foreign-currency order rejection before stock reservation.
- **Disposition:** the narrow missing-snapshot defect is resolved in the active branch. Keep the broader acceptance item OPEN until populated pre-migration D1 verification and the remaining remote/production security and transaction acceptance gates are separately evidenced. No payment collection or payout is enabled.

### TRIAGE-011 / TRIAGE-005 — migration inventory correction

- The current active branch contains **150** numbered SQL migrations, highest prefix **0160**.
- Current duplicate prefixes are `0116`×2, `0117`×2, `0118`×3, `0119`×2, `0122`×2, `0123`×2. Missing prefixes through 0160 are `0054` and `0137`–`0152`.
- The current branch contains only one `0024_` migration (`0024_gold_reference_conversion_rule_version.sql`); the older `0024_currency_conversion_canonical_identity.sql` collision is not present in this branch's current migration directory. Preserve the old branch-history note as historical; do not rename or backfill migration numbers.
- Migration inventory and full-filename lexical ordering remain covered by `tests/tahawy-aggregation-book.test.ts`; the refreshed inventory is documented in `docs/P0-A-FX-SCOPE-BOUNDARY-AND-REGISTRY-RECONCILIATION.md`.

### P0-A — currency precision and FX boundary

- New `reporting` and `comparison` financial conversion writes are blocked by application code and migration 0158. Historical conversion rows remain immutable/read-only.
- Migration 0159 rejects FX evidence on new TAHAWY aggregation claims. Migration 0160 additionally requires EGP and exactly two minor digits for new claims. Historical foreign-currency claims are unchanged and exact compensating reversals remain possible.
- Legacy financial conversion idempotency and TAHAWY FX arithmetic helpers are deprecated/non-production. Storefront price formatting suppresses unapproved foreign minor-unit values; a future original-currency display requires an authenticated precision tuple, and an optional converted equivalent requires a separate display-only quote.
- **Open dependencies:** written source reuse/licensing clearance for the authoritative currency-precision and FX quote sources; immutable precision release/entry/activation design; customer display-currency preference; isolated read-only quote/cache and freshness policy. No provider, registry seed, foreign-currency commerce, settlement FX, or payout is active.

### Current exact-head evidence

- Reviewed implementation head `ea0ab2880941d749f7a714ec27248496f83000b9` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/79e68a64-d453-4558-93a3-d74988a291b0/job/05f1b139-cb55-420a-91b8-0126ba95eb2d.
- This verifies the configured CI steps for that exact head only. It does not establish production D1 concurrency, populated remote D1 acceptance, legal source rights, or release readiness.
- The register update itself is a documentation-only change and must receive its own exact-head CI check before being called verified.

| TRIAGE-016 | P1 | V3 referral financial persistence and reserve conservation | V3 role-bound ancestry loaders, horizontal journey loader, evidence validators, and pure planner exist and have regression coverage, but the active commerce API does not call them. V2 migrations 0122/0123 and their reserve-balance view only understand the two V2 components and cannot safely host the three-path V3 ledger. Complete the migration/trigger inventory and add a separate V3 ledger, net-reserve accounting, trusted evidence orchestration, and atomic held-settlement writer before any financial activation. See `docs/P1-V3-REFERRAL-LEDGER-MIGRATION-INVENTORY.md`. | OPEN — design/source audit completed; writer and schema not implemented |
| TRIAGE-017 | P1 | Horizontal merchant post-stockout eligibility allowance | Resolved in the current two-component referral path: migrations 0162–0164 persist merchant/product stockout episodes, explicit restock events, immutable per-order/per-merchant eligibility decisions, allocation snapshots, and database guards. Fulfillment writes each prior merchant's decision atomically; settlement preview verifies the snapshot and filters to eligible prior merchants. Remaining acceptance is populated-D1 replay/concurrency and full V3 three-path integration, tracked separately in TRIAGE-016 and docs/P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md. | CLOSED FOR CURRENT HORIZONTAL ELIGIBILITY PATH — V3 financial activation remains blocked |

| TRIAGE-018 | P0 | Latest CircleCI failure on documentation-only head | Commit `c50c0ef1993ff74041be9760387719a9d42f8739` changes only `docs/ERROR-TRIAGE.md`; GitHub combined status reports `ci/circleci: verify = failure` (run 5526). The immediately preceding commit `692805055a648dc15ba5c4558969bb2eca078208` reports success. The job's failing step/logs are not accessible through the current connected GitHub status surface. Do not infer a source regression or dismiss this as flaky. Retrieve the exact CircleCI job output through the owner's CircleCI account/API, identify the failing step, then rerun only after diagnosis. | OPEN — failure observed; root cause unverified |


| TRIAGE-019 | P1 | No authoritative merchant restock operation / stock-episode source | Resolved by migration 0162 and the merchant restock API: verified merchant/canonical-product episodes, immutable restock events, aggregate stock depletion, explicit-restock-only closure, and idempotent owner-authorized stock addition are implemented and CI-verified. The remaining horizontal entitlement counter is tracked separately in TRIAGE-017. | CLOSED — exact CircleCI verify passed at 96354329eed255292e2742fcea3e6ab59bb4efe6 |

The detailed architecture and current implementation audit are in docs/P1-HORIZONTAL-REFERRAL-STOCKOUT-ENTITLEMENT-DESIGN.md and docs/P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md. The restock/episode source and per-order horizontal eligibility counter are implemented; the remaining blockers are populated-D1 concurrency/replay acceptance and separate V3 financial persistence.


### Horizontal referral eligibility implementation checkpoint — 2026-11-07

- The versioned pure policy evaluator and route-beneficiary filter are implemented in src/lib/commerce/horizontal-referral-eligibility.ts.
- Dedicated regression coverage is in tests/horizontal-referral-eligibility.test.ts.
- Exact branch head e21a11c404563cf766438c0cbc0c5d15b3f49424 passed CircleCI verify.
- The policy is not wired into the current settlement loader/writer. No stockout episode, explicit merchant restock event, or per-merchant post-stockout entitlement ledger exists.
- The current route-attempt limit is not the post-stockout entitlement counter. No reserve release, payout, production migration, merge, or deployment was performed.


| TRIAGE-020 | P1 | Fulfillment-time horizontal eligibility snapshot and per-episode entitlement counter missing | Resolved: migrations 0163/0164 and the active fulfillment API persist the allocation snapshot and one immutable eligibility decision per prior merchant/order, with unique episode sequences 1–3. Settlement preview revalidates those persisted decisions and filters beneficiaries; it does not recalculate eligibility from current stock. Remaining populated-D1 replay/concurrency acceptance is listed in the current integration audit. | CLOSED — source integration and exact-head CI verified |


### Horizontal eligibility integration reconciliation — 2026-11-07

Migrations 0162–0164 and the active commerce API now implement and persist the stockout/restock episode, three-entitlement-per-episode decision, immutable allocation snapshot, and settlement-preview eligible-merchant filter. TRIAGE-017 and TRIAGE-020 are closed for the current two-component referral path. This does not close TRIAGE-016: the active API still does not call the separate V3 three-path settlement planner/writer or load a distinct merchant registration ancestry. See docs/P1-HORIZONTAL-REFERRAL-CURRENT-INTEGRATION-AUDIT.md.


### Latest horizontal entitlement and V3 preflight verification — 2026-11-07

- The focused SQLite guard suite now exercises migrations 0163/0164: three distinct post-stockout entitlements, fourth ineligible decision with no sequence, stale concurrent count rejection with rollback, duplicate replay rejection, and fresh sequence after a new episode.
- The suite exposed and fixed the migration 0164 route-intent column mismatch: `intent.session_id` was corrected to the schema's `intent.journey_id`.
- The composed V3 accepted-order preflight tests now cover verified absence across all three paths, a valid customer vertical edge, a valid horizontal journey with final-executor exclusion, role mismatch, missing customer principal, and database failure.
- V3 evidence-validator and pure-plan tests cover approved three-path provenance, rejection of accepted-preflight evidence as fulfilled proof, unverified holds, independent vertical/horizontal pool behavior, and no cross-mechanism transfer.
- Exact test/source commits `5eb1f6456632d0d5a2ab936c18c67a6211286fc6`, `306a6e7f73c93186044cde88db464c52054f7fd7`, `e92d28a6637aaffc4547bbafed6a1ba187b33183`, and `91e9fde25b6e11ced6777c501f6f4021381207de` passed CircleCI.
- These tests do not close TRIAGE-016: the V3 preflight remains read-only and the active commerce API still uses the legacy two-component settlement planner/writer. V3 evidence snapshot persistence, merchant/customer vertical integration, V3 line ledger, reserve accounting, and populated-D1 end-to-end acceptance remain open.

### Branch ancestry and D1 migration-lineage reconciliation — 2026-12-09

- Exact GitHub compare evidence confirms the integration branch contains the current #202 head `2c8f53acf67a5247a3f912f1ea1801eb987ffe22` and #218 head `8a411356eb71a219decc8503e07ea137c6462369` as ancestors: integration is respectively 1,346 and 820 commits ahead, with zero commits behind and each merge base equal to the corresponding PR head.
- #237 is not an ancestor of the integration branch. Comparing #237 head `eade25efd9c62d41ceca791be1c9ccf049a6d55a` with integration reports a diverged graph (integration ahead 973 / behind 146; merge base `037b5e1563d286e5318ddf356fedf1b1dc6c9729`). Do not describe #238 as containing #237 history or merge/cherry-pick/rebase #237 to make the graph appear linear.
- The relevant D1 repair is represented directly in the integration tree: migration 0215 is a bounded fail-closed bridge (blob `f2b47e665a3ce0fdf688c708191f0a89c735847b`), followed by migration 0333 (blob `3291a08ba1cdce54439012cc8eb779858b413d34`) which installs the split D1-safe finalization guards before retiring the bridge/legacy monolithic trigger. Migration 0333 is absent from #237's current head, whose 0215 still contains the larger monolithic trigger (blob `b54096d705c257e883dd506b3425c252c02cc962`).
- Migration 0133 is byte-identical on both refs (blob `57b0a8c8d550f232a4c60f5d013a39784db7eb3d`). Integration additionally contains forward migrations 0341–0344, including the fail-closed TAHAWY activation rule-version guard; these are not present on #237's current head.
- All seven current verification workflow files were read from the integration head. Every executable job is explicitly guarded by `if: false` with the [NO-TESTS-HOLD] authorization comment. No test, migration rehearsal, build, Worker run, or DroidRunner job was started during this review.
- #202, #218, #237 and #238 remain Draft/open/unmerged. This reconciliation establishes source ancestry and the selected forward D1 repair, not runtime acceptance or authorization to merge.

### Source-policy drift against #237 — 2026-12-09

A focused byte-level source comparison was performed for the application files that differ between the integration branch and #237's head. The integration versions preserve several required controls that are absent or weaker on #237; therefore #237 is not a safe replacement source tree and must not be merged/cherry-picked into this integration branch without a separate reviewed reconciliation:

- Superseded by the approved guest-compatible route checkout policy: `src/lib/api/order.functions.ts` allows guest route orders, rejects authenticated non-customer principals before route lookup/writes, and persists `customer_user_id=NULL`; migration 0361 and fulfillment API reject fulfillment/allocation until verified one-time guest claim.
- `src/lib/api/order-fulfillment.functions.ts`: reject fulfillment of an unclaimed guest order before creating commission/referral/Association effects; reject unversioned TAHAWY payer data; pass a non-account guest principal only to Association candidate loading so it cannot be mistaken for a merchant buyer identity.
- Association candidate discovery, reward statement planning, replay validation, and migration 0330 consistently exclude both transaction principals (the executing seller and persisted buyer). The integration branch has explicit buyer-exclusion DB triggers and tests for insert/update attempts against both reward ledgers; #237 lacks migration 0330 and its source snapshots permit buyer eligibility.
- `src/lib/api/order-partial-cancellation.functions.ts` accepts only the complete legacy NULL provenance tuple or the explicit current zero-sentinel/V1 tuple, rejecting mixed provenance; it also fails closed on unversioned TAHAWY payer fields. #237 has the weaker mixed-field emptiness predicate.
- Agent approval source binds approvals to exact `effect_id` as well as effect digest; #237's compared code relies on digest-only joins in several paths. The integration cancellation finalizer also retains the DB rejection diagnostic while returning a fail-closed result.
- Integration includes the merchant restock UI/API entry point in `src/routes/dashboard.tsx`, absent from #237's compared dashboard file. Referral geometric weighting validation is also consistently 1:2:4:8 in the integration source, versus 1:2:4 in #237.

The integration head's source/test changes above were reviewed statically only. No tests or migration execution were run; these findings are source-level risk controls, not runtime acceptance. The follow-up review now covers all 16 source and 27 test files that differ from #237; the migration tree remains deliberately divergent and must not be combined.

### CI status interpretation — 2026-12-09

The current integration head has no GitHub Actions push workflow runs returned for the recorded documentation commit. Its combined status contains only the legacy `ci/circleci: verify` success context. That context is not accepted as evidence for current D1 migration, Worker, HTTP/RPC, security, build, or Android/Termux acceptance. All such gates remain NOT ACCEPTED while their workflows are deliberately held.

### D1 migration namespace collision between the divergent trees — 2026-12-09

The two refs do not merely differ by a few forward migrations. The integration tree has 331 migration files; #237 has 319. The integration-only sequence includes 0218_z, 0325–0328, 0329, 0330–0346. #237 instead contains 11 differently named migrations with overlapping numeric prefixes, including alternate 0325, 0326, 0329, 0330, 0331, and 0332 files. These are not safe to concatenate: inspected examples explicitly DROP and recreate the same agent-approval and cancellation-finalization trigger names under different migration bodies. Applying both lineages would make execution order and final trigger definitions depend on the merged filename set, not on either reviewed branch's intended sequence. Preserve the integration migration tree as-is; do not merge the alternate #237 migration files into it. A deliberate migration-lineage reconciliation would require a separate forward-only plan and clean/populated D1 replay evidence, neither of which is accepted yet.
### Static source/test reconciliation completed — 2026-12-09

- Completed focused static comparison of the divergent trees: the initial comparison covered 13 application source files and 25 test files; the subsequent guest-email implementation added three more changed source files and two tests. The current comparison inventory is 16 source files and 27 test files, all statically reviewed.
- The integration-only test evidence now explicitly covers the D1-bounded approval/effect-identity migration chain (0325–0328, 0334), the D1-safe mission-cancellation finalization guards (0333), and split effect-attempt guards (0218/0331/0335/0336). #237 lacks several of these exact migration/test artifacts and uses alternate migration names with overlapping prefixes.
- Commerce test deltas cover both-principal Association exclusion at SQL insert/update boundaries (0330), exact guest principal handling in Association planning, exact legacy/current zero-sentinel cancellation provenance (0329/0338), gate-OFF basis immutability and activation composition (0339, 0343/0344), exact TAHAWY adjustment arithmetic (0342), destination pool weights/tie-break (0340/0341), and pending-vault guard composition (0337). Stockout storefront and HTTP/RPC contracts assert guest-compatible route checkout, reject authenticated non-customer principals, and block unclaimed guest fulfillment without side effects.
- The source diffs were checked against these test contracts, including the optional email snapshot, request-idempotency binding, and merchant-payload redaction. No contradictory contract was found in the reviewed changed hunks; this is not a claim that all application behavior is correct or that tests pass. Full-file review of unrelated unchanged code and all runtime/upgrade behavior remain outside this static comparison.
- Git compare from source/test checkpoint 33e48665cf2e30dfaac1f4be60f2e5b640ff4024 to documentation checkpoint 9128af20d4c942f837b92e2412658b46bccb76f8 reports exactly eight changed files, all under docs/; no source, migration, test, workflow, or fixture file changed in this interval.
- Verification remains held. No Bun tests, D1 migrations, HTTP/RPC, Worker, build, or DroidRunner jobs were executed. Do not merge or mark runtime gates accepted based on static review.
### Guest-order contact and account-claim implementation — 2026-12-09

- Forward migrations 0345/0346 preserve optional `orders.customer_email` and immutable `orders.customer_phone`. Legacy orders retain NULL email and their existing phone values; ordinary guest checkout remains available. Checkout captures an optional email, idempotency binds it exactly, and merchant payloads redact it.
- Migration 0347 adds expiring one-active-challenge persistence, HMAC digest fields, append-only claim evidence, and the evidence-backed one-way `NULL -> customer_user_id` transition. The server handlers use CSPRNG codes, HMAC-SHA256 digests and rate keys, bounded attempts, expiry, resend cooldown, and a server-only delivery binding.
- Delivery and pepper configuration are intentionally absent; issuance fails closed with an enumeration-resistant acknowledgement, and no real OTP delivery or claim completion is currently available. Guest fulfillment continues to reject NULL customer identity.
- Static review then identified a database-boundary gap: migration 0347 allowed a direct state transition to consume a challenge after its fifth failed attempt, and the evidence trigger did not independently reject exhausted challenges. Migration 0348 replaces both guards so consumed challenges and claim evidence require attempts below five.
- `tests/guest-order-claim-contract.test.ts` now applies both migrations in an isolated SQLite fixture and adds exhausted-challenge rejection coverage. This test has been authored but NOT executed; no D1 migration rehearsal, Bun suite, HTTP/RPC, Worker, build, or Android verification was run.
- Current implementation checkpoint: `dbc9c6f85597677a38219a83c65a3999b3342b86`; regression-contract checkpoint: `f55b5865abde8d57a0664efc189395fe62bf5951`. Static source review only; runtime acceptance remains open.

### Updated divergent-tree diff inventory — 2026-12-09

- Current integration compared with #237: 999 commits ahead / 146 behind, merge base `037b5e1563d286e5318ddf356fedf1b1dc6c9729`, 179 changed files total.
- The compared diff includes 16 application source files, 27 test files, and 32 migration files. The source/test files have received focused static review; the competing migration trees remain intentionally separate because same-prefix files redefine common triggers.

### Guest-order attempt-exhaustion guard — 2026-12-09

- Migration 0348 supersedes the 0347 challenge-state and evidence-insert triggers. It prohibits consumption once attempts reach five and independently requires `c.attempts < 5` before evidence insertion.
- The regression fixture applies 0347 followed by 0348, proves a valid under-limit claim remains possible, and rejects both direct consumption and evidence insertion for an exhausted challenge.
- No test was run; no verification gate is accepted from this source-only correction.


### D1 harness coverage for guest claim guards — 2026-12-09

- Extended `scripts/test-d1-local.sh` to inspect the effective migrated SQL for both guest claim triggers and require the attempt ceiling predicates (`OLD.attempts<5` and `c.attempts<5`).
- Added `tests/guest-order-claim-contract.test.ts` to the focused D1-depth regression list. This is source/harness wiring only; the D1 workflow remains held and no test command was run.
- Script correction checkpoint: `cebc81abc946c21be93a632fa15b7194cfe3d6c1`.


### Guest-claim concurrent issuance failure isolation — 2026-12-09

- Static review found that two simultaneous OTP issuance requests for the same order could race between cooldown lookup and the partial unique active-challenge index. The losing request could propagate a D1 constraint error through the server function.
- The challenge-consume/insert batch is now caught and returns the same generic acknowledgement used for other non-eligible issuance cases. It does not expose the order, challenge conflict, or database error; the winning issuance remains the only active challenge.
- Added a focused source-contract assertion for the concurrent-issuer fallback. No tests or D1 execution were run.
- Source correction: `1cf600dd9cfd15e25fcb3218f07ac3ec2d9a7c85`; regression contract: `16e6d6e06d60f6d4ce15467ee0c9138ecaf07e32`.


### Guest-claim HTTP/RPC transport coverage — 2026-12-09

- Extended the isolated real-Worker HTTP/RPC security harness to derive the generated IDs for `requestGuestOrderClaim` and `verifyGuestOrderClaim`, then exercise both without an authenticated session.
- The harness requires issuance to return the generic acknowledgement without a `code` field and verification to return a normal fail-closed result, with neither request surfacing HTTP 5xx. It deliberately does not configure a delivery provider or OTP pepper and does not claim an authenticated delivery/claim scenario.
- Harness source checkpoint: `217a7edb1dcaee0aa4222ac593e22af8c923e8d5`. No build or HTTP/RPC run was performed.


### Guest-claim generated transport registration — 2026-12-09

- Added `requestGuestOrderClaim` and `verifyGuestOrderClaim` to the generated server-function transport contract. After a future build, the script will require each endpoint's generated ID to exist in both the server bundle registration and client bundle reference.
- This is build-contract coverage only; no build or transport verification was run.
- Checkpoint: `7b8ffa36925d482dbeafe676d9f15aaddc58fa6a`.

### Guest-claim handler failure containment and concurrent issuance hardening — 2026-12-09

- Both guest-claim RPC handlers now have an outer fail-closed boundary around session resolution, protected bindings, IP/account/order/destination throttles, D1 reads and writes, and delivery dispatch. Request-side infrastructure failures return the same generic acknowledgement; verification-side failures return the generic unavailable result. No contact value, OTP, or raw database error is returned.
- Concurrent issuance no longer invalidates a challenge inserted by a request that won the race. The consume-old statement is constrained to unconsumed challenges whose `resend_after` has elapsed. A concurrent second insert encounters the one-active-challenge partial unique index and receives the generic acknowledgement without dispatching another OTP.
- The regression contract now seeds the historical absolute `trg_order_customer_identity_immutable` trigger before migration 0347, then proves the forward migration replaces it with the evidence-backed one-way claim path. The valid path inserts evidence using the same immediate `changes()=1` gate as the RPC writer. The fixture reproduces a five-attempt consumed challenge under 0347, applies 0348, and verifies the tightened evidence guard rejects it; a post-0348 challenge also cannot be consumed at five attempts.
- Static source checks confirm the D1 harness inspects both effective attempt-ceiling predicates and includes the guest-claim contract, the HTTP/RPC harness covers both unauthenticated RPC endpoints, and the generated transport contract includes both function names.
- Source checkpoint: `c32bdf30a902fcac491cbaf1b8de76772ef24d3f`; regression-contract checkpoint: `377dd93ca99bab040f7cfe54131b3ed0bbc24ff3`.
- No tests, shell checks, build, migration replay, Worker execution, or Android verification were run. The only combined status currently visible is the legacy CircleCI success context, which is not accepted for this integration branch because its configuration excludes the branch. All seven verification workflows remain under the explicit `[NO-TESTS-HOLD]`; skipped or absent checks are not passes.
- The delivery service binding and protected HMAC pepper remain unconfigured. Therefore actual OTP delivery and successful guest-order claim are not available; guest fulfillment continues to reject unclaimed orders. This requires owner-managed provider and secret configuration followed by runtime verification. PR #238 remains Draft/open/unmerged.

### HTTP/RPC fulfillment fixture identity preflight — 2026-12-09

- Static source review found seven existing-order fixtures used by the commission-component rollback, concurrent fulfillment, cancellation-versus-fulfillment race, and Association eligibility/remainder scenarios without `customer_user_id`. The authenticated fulfillment guard would reject these requests before the intended fault/concurrency/Association branch, allowing the harness to report a misleading expected rejection without exercising its stated scenario.
- Bound exactly these seven scenario rows to the existing authenticated test customer `rpc-customer-a`: `rpc-order-fulfill-failure`, `rpc-order-fulfill-concurrent`, `rpc-order-race`, `rpc-order-association-valid`, `rpc-order-association-remainder`, `rpc-order-association-no-eligible`, and `rpc-order-association-race`. Guest and CSRF/unauthenticated fixtures were not blanket-converted.
- Added a seed-SQL preflight to `scripts/test-http-rpc-security.mjs`. Before the local D1 seed or Worker scenarios begin, it parses each relevant order INSERT, checks column/value cardinality, and requires all seven exact order IDs to bind to `rpc-customer-a`. Missing rows, missing identity columns, or wrong principals abort before the HTTP/RPC scenario can produce misleading results.
- Independent static extraction/review of the seed SQL confirmed all seven rows have equal column/value counts and the exact authenticated principal. The separate 13-stockout-order preflight remains intact.
- Fixture source checkpoint: `48502c6e894f3e242caf8cac369dee2bb821054e`; preflight correction: `743ad197cba3a6e61f9867dc8894f2c09e1d9541`; regex correction: `bdb88d0c28d7cc5f9c6095be57b7cf210b0edf14`.
- This is static fixture/harness reconciliation, not runtime acceptance. No HTTP/RPC harness, D1 migration replay, tests, lint, typecheck, build, Worker, or Android verification was run. All seven workflow files remain under the explicit no-tests hold. PR #238 remains Draft/open/unmerged.

### Guest-claim concurrent challenge preservation contract — 2026-12-09

- Extended the isolated SQLite contract to apply the same cooldown-constrained consume-old statement used by the issuance handler while a challenge is still inside its resend window.
- The fixture requires the first challenge to remain unconsumed after that statement, then attempts the competing insert and confirms the one-active-challenge unique index rejects it while the original challenge remains the only active row.
- This complements the source assertion for `resend_after<=datetime('now')`; it is contract code only and has not been executed. No new runtime/CI acceptance is claimed.
- Regression-contract commit: `b72d93eb49faa9bed787e1a62043ac924bc988fd`; stale assertion cleanup: `200191ebe524ded08b75acc10b9b0b9a17c32526`.

### Mission-cancellation revision-domain static reconciliation — 2026-12-09

- Re-read migrations 0214, 0215, 0216 and 0333 plus `tests/agent-cancellation-finalization-d1-migration.test.ts` at the integration head.
- The 0214 `agent_mission_cancellation_source_revisions` counter remains the post-fence quiescence/snapshot revision. The 0216 `agent_mission_cancellation_request_source_revisions` counter remains the pre-request source-capture CAS domain. Migration 0333's bounded finalization source guard reads only the 0214 table and requires exact equality with `NEW.source_revision`; it does not read or compare the separate request counter.
- The focused SQLite contract uses distinct values (quiescence revision 9; request revision 23), confirms changing the request counter to 24 does not block a still-current quiescence snapshot, and separately confirms changing the quiescence revision to 10 blocks finalization. The contract also verifies that the 0215 bridge holds insertion until all 14 bounded guards are installed and that audit-write failure rolls back the finalization state.
- No trigger, migration, or application source change was required by this static review. The contract was not executed, D1 was not run, and no runtime acceptance is claimed. Keep the D1 and full-suite workflow hold in place.

### Final static sweep — FX API ownership boundary — 2026-12-09

- Full source review of `src/lib/api/fx-display.functions.ts` found an unrelated copied Budget Surplus correction helper block (`compareCanonicalPositiveIntegerText`, `BudgetSurplusCorrectionSource`, and `loadBudgetSurplusCorrectionSource`) that had no call sites in the FX API module. It duplicated implementation owned by `budget-surplus.functions.ts` and obscured the FX module's actual scope.
- Removed the dead helper block. The customer display-currency read/write handlers and the intentionally disabled legacy reporting-conversion endpoint remain unchanged; no financial conversion behavior was activated.
- Static source cleanup commit: `3bdbbd7676dafecdc8c9d1facce66dbca9b534d4`.
- No lint, typecheck, build, tests, D1, Worker, or runtime verification was run. The explicit no-tests workflow hold remains active.

### Order idempotency — exact stockout journey identity — 2026-12-09

- Static review found `matchesOrderPlacementRequest` treated a missing request `stockoutJourneyId` as a wildcard even when the persisted order was bound to a journey. That contradicted the helper's exact-original-request contract and could allow an incomplete retry payload to be accepted before the later route validation path.
- Changed the comparison to require exact equality between stored and requested journey IDs, including `null`. Existing legacy route-only orders with both stored/request journey IDs NULL remain replayable; a request omitting a journey for a journey-bound order is now rejected.
- Corrected an inconsistent no-route fixture that nulled the route ID but left a journey ID, and added a negative case for an omitted journey ID. The commerce source-contract test also explicitly forbids the wildcard predicate.
- Source fix: `861c5d21cd4fc8967991e94ad7513b9e4b4ca89d`; focused fixture: `0937f1bacd8f790bebeb949ae51247225210aae4`; source-contract guard: `2eecc3179fde6bcf3360a2f4818233b286eea1f9`.
- Static source/fixture correction only. No Bun test, lint, typecheck, build, D1, Worker or HTTP/RPC run was performed. Keep the no-test hold active.

### Shared commission whole-minor projection — preserve equal TAHAWY liabilities — 2026-12-09

- Static arithmetic review found that the shared 2.50% commission can produce an odd integer-minor projection (for example, 25 minor units) even though the approved payer rule is exactly equal 1.25% / 1.25% in TAHAWY. Assigning the odd minor remainder to the buyer would create a payer asymmetry in the compatibility projection; requiring the two integer-minor payer fields to sum to the rounded total would also misrepresent the exact payer ledger.
- New v5 integer-minor payer values are now floor/floor projections; the unassigned remainder is commissionMinor - buyerCommissionMinor - sellerCommissionMinor (0 or 1). Buyer payable and seller net use only their respective projection. Exact liabilities and conservation remain in the authoritative TAHAWY snapshot and memo ledger; the whole-minor remainder is not assigned to either payer and is not a TAHAWY Budget Surplus allocation.
- Historical immutable v5 snapshots using the former ceil/floor projection remain readable; they are not rewritten. Historical v4 buyer-pays-full snapshots retain their separate compatibility rule. New partial-cancellation projection deltas are independently floored, while the exact cancelled/remaining payer amounts continue to be checked in TAHAWY.
- Forward-only migration 0349_non_allocating_minor_payer_projections.sql replaces the effective order-insert, activation and quantity-adjustment arithmetic guards. It keeps v4 buyer-pays compatibility, rejects noncanonical new v5 projections, and does not mutate existing order or adjustment rows.
- Source commits include the pricing helper, unified commission engine, partial-cancellation writer and migration 0349. Contract fixtures were aligned to floor/floor projection semantics, including odd fee and one-minor-unit cases. These contracts remain unexecuted; no Bun, SQLite, D1, Worker, HTTP/RPC or build result is claimed.
- **Open audit item:** verify every API read model, receipt/display projection, pending-vault payload and ledger consumer treats commission_total_minor as a compatibility total and exact TAHAWY as payer authority. Do not remove this hold based only on the helper and trigger changes.

### TAHAWY read-model projection boundary — merchant dashboard — 2026-12-09

- Static consumer review found the merchant dashboard query used `orders.*`, so it returned original `buyer_commission_minor`, `seller_commission_minor`, `buyer_payable_total_minor` and `seller_net_minor` alongside exact TAHAWY fields for current payer-rule orders. Those minor values are lossy projections and may also be stale after partial cancellation.
- The server projection now explicitly nulls those four original minor payer/payable fields whenever the exact V3 TAHAWY payer rule is present. The dashboard already displays the exact remaining seller share and seller net from TAHAWY; historical rows without a TAHAWY payer snapshot continue to use their recorded minor-unit compatibility fields.
- Added a source-contract assertion to `tests/merchant-dashboard-attribution.test.ts`. Customer order history already masks minor payer values for exact-TAHAWY rows, and the account UI selects exact TAHAWY without fallback for those rows.
- D1 smoke harness now checks the effective 0349 order insert, activation and quantity-adjustment guards for floor/floor non-allocating projections and rejects the old ceil predicate; the partial-cancellation contract binds these checks to the script. A database migration test also seeds a historical ceil/floor v5 row under migrations through 0348, applies 0349, and proves the stored snapshot is unchanged.
- Source: `15014a90ce4e01213b70e153d68a5c218e6868ea`; merchant read-model contract: `bf6c1c1319ec8327aa9b739ebbb2cf0d2375ed9d`; D1 smoke source: `4c42560b789ae7a2ba002a932428d84f832d61e0` and formatting correction `f08105fb4ae97f383652b1b7836cef1de52cb033`; smoke contract: `bec958c66d4e21cb0fd236a5c812f4a4376c17f3`; historical-row migration contract: `d5ff7d1ca83f8e4a88926fd8b64f07732644c9b0`.
- No tests, D1 replay, lint, typecheck, build, Worker, HTTP/RPC or Android verification was run. Keep all nine workflow no-test guards active until the full static consumer audit is closed.

### Guest-order claim expiry — database state-machine enforcement — 2026-12-09

- Static review of the 0347–0348 guest-claim state machine found that the HTTP verifier already refused expired challenges, and the evidence trigger refused expired evidence, but the database state trigger itself still permitted direct writes to increment attempts or consume a challenge after its expiry. Such a consumed row could not create evidence, but the persisted state transition contradicted the one-time challenge expiry invariant.
- Added forward-only migration 0350_guest_order_claim_expiry_state_guard.sql. Attempt increments now require OLD.expires_at > datetime('now'); consumption requires attempts below five, NEW.consumed_at < OLD.expires_at, and NEW.consumed_at <= datetime('now'). No historical challenge/evidence rows are rewritten.
- Extended the isolated SQLite contract with an expired challenge and direct SQL attempts to increment and consume it; both must abort and leave attempts/consumed_at unchanged. Extended the local D1 smoke checks to require the effective expiry predicates.
- Migration 0350 lexical scan: balanced parentheses, no negative nesting, no unterminated quote/block comment. This is not SQLite/D1 execution. No tests or runtime checks were run.

### Historical v5 payer projection during partial cancellation — preserve legacy shape — 2026-12-09

- Static cross-layer review found a compatibility mismatch introduced by the new floor/floor projection rule: the customer order-history query intentionally continues to render historical v5 orders with the original ceil/floor buyer/seller projection when no current TAHAWY payer snapshot is present, but the partial-cancellation helper and migration 0349 were recalculating those same immutable historical rows as floor/floor. This could make the adjustment record disagree with the read model and fail to conserve each historical payer's original minor projection.
- The revision helper now detects an immutable pre-TAHAWY v5 snapshot (payer-rule version NULL), including even original commission totals, and preserves that historical shape for remaining and cancelled currency-minor projections. New floor/floor v5 snapshots still leave the whole-minor remainder unassigned; v4 buyer-pays snapshots retain their full buyer / zero seller rule. Exact payer liabilities remain TAHAWY-authoritative regardless of projection shape.
- The partial-cancellation API now computes historical incremental payer deltas as previous remaining projection minus new remaining projection. Current floor/floor v5 orders continue to use floor of the incremental commission total.
- Added forward-only migration 0351_preserve_legacy_shared_payer_projection_cancellation.sql to replace the two effective quantity-adjustment guards. It recognizes only a v5 order whose exact TAHAWY payer-rule version is NULL as legacy; it preserves original payer-projection conservation for that case and keeps floor/floor behavior for current snapshots. It does not rewrite existing order or adjustment rows.
- Updated unit expectations and source-contract coverage for the legacy branch; D1 smoke now checks the effective 0351 compatibility predicate separately from the strict floor/floor insert/activation guards. Migrations 0350 and 0351 both pass lexical delimiter/quote checks; neither has been executed.
- No tests, lint, typecheck, build, D1 replay, Worker, HTTP/RPC or Android verification was run. Keep all nine no-test workflow guards active.
### P0 — pending-vault non-allocating projection and trigger-graph rebuild — 2026-12-10

- Static review identified the original 0279 table CHECK, which required buyer + seller minor projections to equal the commission total, as incompatible with 0349's approved floor/floor projection when the total is odd. It also found historical v5 rows without an exact TAHAWY payer-rule version must retain ceil/floor, while v3 TAHAWY rows use floor/floor and v4 retains buyer-pays-full.
- Added forward-only migration 0352_pending_vault_nonallocating_payer_projection_rebuild.sql. The rebuilt table permits only a zero-or-one unassigned minor-unit remainder and copies all 50 original/forward columns. It follows the repository's 0133 deferred-FK/legacy-alter rebuild pattern: keep child references pointed to the canonical table name, DROP the original table, and rename the replacement to the same canonical name.
- The migration detaches 21 external triggers which read the pending vault before the table swap and reinstalls them after the new table and 30 table-bound guards are present. The external set includes the fulfillment/order-event gates, route evidence/session guards, destination and TAHAWY plan guards, V4 referral guards, currency precision checks, and canonical journal source guard. The exact payer ledger capture is sourced from 0320 so currency precision and source-amount provenance remain intact.
- Updated both fulfillment transition writers to branch by immutable policy history: v4 buyer-pays-full; historical v5 with NULL exact TAHAWY payer-rule version uses ceil/floor; current v3 exact TAHAWY uses floor/floor. The order-insert and vault guards retain their matching policy-aware predicates.
- Extended tests/commission-pending-vault-contract.test.ts with a populated SQLite table-swap/FK regression, historical odd-fee preservation, valid current floor/floor remainder, and rejection of a remainder greater than one. Extended scripts/test-d1-local.sh to require all 30 direct and 21 external trigger dependencies and verify canonical payer-journal currency provenance.
- These are source and test-authoring corrections only. No Bun test, D1 migration replay, rollback, backup/restore, HTTP/RPC, Worker, build, lint/typecheck, or Android run has yet executed. The nine workflow jobs remain intentionally held until the static reconciliation is complete; skipped is not success.

### P0 — exact-payer read models, migration lineage and verification-hold syntax — 2026-12-10

- Static read-model sweep covered `order.functions.ts`, `customer-orders.functions.ts`, `merchant-dashboard.functions.ts`, `order-partial-cancellation.functions.ts`, `order-fulfillment.functions.ts`, and the account, dashboard, checkout, developer and pending-TAHAWY UI surfaces. Exact V3 payer-rule orders mask lossy buyer/seller minor payer values in customer history and merchant dashboard; account/dashboard use exact remaining TAHAWY without a minor-unit fallback; checkout displays the buyer fee separately from the merchant-listed price; the pending panel reads TAHAWY ledger amounts plus source-currency basis and exposes no claim, conversion or payout action.
- Fulfillment's use of `commission_total_minor` as the distribution-pool basis is distinct from payer liability: exact TAHAWY snapshots remain authoritative for buyer/seller shares. Partial cancellation keeps historical pre-TAHAWY v5 ceil/floor projections separate from current v3 floor/floor projections, and writes exact TAHAWY deltas independently. Migration 0353's incremental remainder bound (commission delta minus buyer and seller projections must be 0 or 1) matches the current floor/floor writer and rejects over-allocation; the sequential current-v5 fixture expects 6/6 for a 13-minor-unit delta.
- Static migration reconciliation confirmed 0352 copies all 50 vault columns and restores all 21 detached external triggers; 20 definitions match their latest prior versions, while the destination-ledger capture trigger explicitly carries the source currency and vault payload digest required by the 0320 journal guard. Migration 0353 copies all 52 adjustment columns in order, preserves both adjustment indexes and the order-event child reference, and recreates 19 table triggers. The D1 smoke source includes final FK, trigger and index assertions; none has been executed.
- The isolated 0353 SQLite contract exercises the table-swap core and 0351 projection guards and statically inventories the 0353 trigger set. It does not execute every recreated 0353 trigger body. The full D1 smoke replay is the separate full-chain migration path and remains held; this test-coverage boundary must remain visible in the final review.
- A static review found the CircleCI workflow hold had been changed to raw string expressions under workflow-level `when`, which is not a CircleCI logic-statement mapping. Restored the valid `equal` / `not.equal` condition mappings in `.circleci/config.yml`. The resulting commit's CircleCI context is now **pending** on `integration-review-hold/review-hold`; the `verify` job has not started and no tests were authorized.
- Source checkpoint: `a677800fc05c2f50e545f1c62a305408918d466a`. No tests, lint, typecheck, build, D1 replay, Worker, HTTP/RPC or Android verification was run. All nine GitHub workflow no-test guards and the CircleCI approval hold remain active. PR #238 remains Draft/open/unmerged.

### P0 — adjustment index-key preservation and final consumer reconciliation — 2026-12-10

- A second index-level comparison found that 0353 initially recreated `idx_order_quantity_adjustments_order_created` as `(order_id,created_at)`, omitting the original `id` tie-break key. Corrected the migration to preserve the full original key `(order_id,created_at,id)`; the actor index remains `(actor_user_id,created_at)`.
- Extended the isolated 0353 SQLite contract to assert the exact ordered columns of both rebuilt adjustment indexes, in addition to the already covered external order-event FK, event guard, event index and final foreign-key check. The D1 smoke inventory continues to require all three index names.
- The API/read-model sweep and 0352/0353 trigger/table reconciliation are recorded above. No financial policy or production behavior was changed in this index correction.
- Fix: `17303cb5674fc3709c344f1765705a4bf561cc2e`; exact-index regression: `4b5baa6ad5a11ec79979b533e22676297ed27010`.
- No tests or runtime verification were run. All nine GitHub workflow guards remain disabled; CircleCI is pending only on `integration-review-hold/review-hold`, and the `verify` job has not started. PR #238 remains Draft/open/unmerged.

### P0 — guest-claim terminal states, opaque request handles and currency precision boundary — 2026-12-10

- Guest-order claim state now distinguishes successful OTP consumption, cooldown supersession and provider delivery failure. Migrations 0354 and 0355 keep those terminal states separate, release the active-challenge slot only for superseded/failed challenges, and prevent either state from producing claim evidence. Provider failure does not consume the OTP.
- Migration 0356 adds append-only per-request opaque tokens. Only lowercase 64-character HMAC digests are stored; the public request token is distinct from the challenge primary key and is bound to order, challenge and requesting customer. Verification resolves only that exact tuple and rejects expired, consumed, superseded, delivery-failed or exhausted challenges. The account UI now carries the request token rather than an internal challenge ID and renders both success and failure messages in the selected language.
- Regression source coverage now checks token ownership/binding, digest format, immutable token rows, challenge terminal states, reissue after expiry/exhaustion, delivery failure without consumption, localized success, and the currency precision boundary. The commission-payer snapshot helper now enforces the same 0–4 precision range as the persisted currency registry and unified commission engine.
- Static inspection also checked order contact snapshots and their immutable email/phone triggers, guest-order placement/idempotency binding, the 0353 adjustment rebuild column/index/FK inventory, and the exact 1.25% TAHAWY partial-cancellation arithmetic. This does not replace full SQLite/D1 execution of every recreated trigger.
- Exact current head: `e344fbda3fd96753e166b7c14f15689461bd7cd0`. PR #238 remains Draft/open/unmerged. CircleCI #22830 is **Needs Approval** on `build-and-test/verify`; `verify-execution` is the approval-gate context only. GitHub's source workflow is **skipped**. No test, lint, typecheck, build, migration replay, Worker, HTTP/RPC or Android execution is claimed. Keep all nine no-test workflow guards and the CircleCI approval gate in place.

### P0 — opaque-token contract parity and final static checkpoint — 2026-12-10

- Expanded the guest-claim SQLite contract to prove a token cannot resolve across a different order or requesting account, and that malformed uppercase/non-hex digests are rejected by the database constraint. Corrected a stale source-contract assertion that still expected the earlier direct response-object shape instead of the current generic `requestAcknowledged(requestToken)` helper; a source-to-test literal audit now finds no mismatched `toContain` expectations in the guest-claim contract.
- Corrected an incomplete comment in migration 0356. Static D1 smoke inspection confirms the token table/index/three guards are included and the guest-claim and legacy projection SQLite contracts are listed in the D1 test invocation. No tests were run.
- Source checkpoint before this documentation commit: `095b30b121e9bc47bd8c2f423ab3b1f1e367bd8d`. All nine GitHub no-test workflow guards remain active. CircleCI build-and-test is still **Needs Approval**; the source workflow is skipped. Do not interpret the separate successful approval-gate context as execution. PR #238 remains Draft/open/unmerged.


## Guest-order claim lifecycle and delivery-gate static reconciliation — 2026-12-10

**Source checkpoint:** `66bddf42d8a0bf86e6e96605f4b6326f02ac04dd`.

- Reconciled migrations 0345–0358 with `order.functions.ts`, `guest-order-claim.functions.ts`, and `guest-order-claim-contract.test.ts`. Checkout persists the optional email and immutable phone into the order snapshot; migrations 0345–0346 prevent later contact redirection. The claim path compares the normalized current order contact to its HMAC digest before accepting a code.
- The challenge lifecycle is monotonic across attempt, consume, supersede, delivery-failure, and delivery-confirmation states. Migrations 0354–0355 release the one-active-challenge-per-order slot only through explicit terminal state; 0356 makes request tokens opaque, order/requester-bound, immutable, and append-only.
- Migration 0358 preserves already-issued pre-0357 token flows through the token-existence compatibility branch while preventing those legacy challenges from minting new tokens without delivery confirmation. New token inserts require a non-expired, active, confirmed challenge. The verification handler binds the opaque token to order and requester, rechecks the immutable contact, and performs challenge consumption, evidence insertion, identity linking, and rollback-sentinel validation in one D1 batch.
- **Release blocker remains intentional:** `GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY` is hard-coded false. The current handler's provider-response `response.ok` path is therefore unreachable. A real versioned provider receipt contract (accepted-versus-delivered semantics, stable message identity, idempotency, retry/failure semantics, and receipt validation) is still required before enabling new OTP delivery. Do not flip the readiness constant based on HTTP 2xx or the database timestamp alone.
- This was a static source/migration reconciliation only. No test, migration replay, build, typecheck, lint, HTTP/RPC, provider, or runtime verification was executed; no release readiness is implied.


## Partial-cancellation projection and migration 0353 static reconciliation — 2026-12-10

- Reconciled migrations 0349, 0351, 0352, and 0353 with `order-partial-cancellation.functions.ts`, the commission pricing engine, and the focused migration/SQLite contract tests.
- Migration 0353 rebuilds the append-only adjustment table with 52 explicitly copied columns in matching source/destination order. It preserves the child `order_events.quantity_adjustment_id` relationship using the legacy-alter-table rebuild sequence, restores the adjustment indexes, and reinstalls the 19 named guards after the table replacement.
- The new minor-unit constraints permit only a 0–1 unassigned projection remainder at the original, remaining, cancelled, and incremental-adjustment levels. They do not transfer the remainder to either payer. The 0351 branch preserves the historical pre-TAHAWY v5 ceil/floor projection; current TAHAWY-backed v5 rows use floor/floor projections. Exact payer liabilities remain checked independently against 1.25% TAHAWY arithmetic and sequence conservation.
- The dedicated `order-quantity-adjustment-migration-0353-contract.test.ts` checks the 19-trigger set, 52-column copy order, identity/sequence guards, snapshotless states, payer projections, and exact TAHAWY arithmetic. `snapshotless-order-partial-cancellation.sqlite.test.ts` applies the 0353 migration in SQLite and checks foreign-key preservation, immutable event linkage, duplicate event rejection, and legacy/current payer cases. `test-d1-local.sh` separately checks the final migrated database's foreign-key integrity; the migration's standalone `PRAGMA foreign_key_check` output is not itself a migration-abort mechanism.
- Static source review found no additional justified source edit in this slice. This is not runtime verification: none of these tests, migrations, D1 smoke checks, or the full suite was executed in this review pass.


## Fulfillment and full-cancellation cross-check against partial adjustments — 2026-12-10

- Reconciled `order-fulfillment.functions.ts`, `order-cancellation.functions.ts`, migrations 0352–0353, and the focused fulfillment/adjustment contract tests.
- Fulfillment reloads adjustment rows in sequence order, validates cumulative remaining quantity, reconstructs the current minor-unit payer projection from the immutable original order snapshot, independently reconstructs exact TAHAWY payer balances, and binds the ordered adjustment IDs plus a digest into the pending-vault payload. A previously fulfilled order is not treated as a fresh fulfillment; its vault evidence is re-read and reconciled.
- Full merchant cancellation restores only `original quantity - sum(accepted partial-cancellation quantities)`. Its stock update and actor-bound cancellation event are in the same D1 batch; the event is conditional on the stock update changing one row, and the final sentinel requires the cancellation event and any route-session cancellation evidence. Replay detection requires the cancelled order and the same merchant's immutable cancellation event.
- Static review found the partial/full cancellation and fulfillment boundaries consistent: partial cancellation is pre-fulfillment and blocked by any pending vault or posted allocation; full cancellation uses only remaining quantity; fulfillment uses the immutable original quantity plus the complete adjustment sequence. No source change was justified in this slice.
- No runtime claim: fulfillment, cancellation, concurrency, D1 migration, or regression tests were not executed during this review pass.


## Commission destination policy V2 static policy check — 2026-12-10

- Reconciled `commission-destination-allocation-v2.ts`, `referral-channel-allocation.ts`, and their focused allocation tests against the approved independent-pool policy.
- The planner keeps project 50%, Association 10%, vertical 20%, and horizontal 20% as separate source components. If both vertical role paths are present, vertical is split between them; if only one is verified present, that path receives the full vertical pool; if both are verified absent, the vertical component goes to Budget Surplus. Horizontal absence sends only the horizontal component to Budget Surplus. Neither channel receives the other's absent share.
- Unverified evidence is held rather than treated as absence. Transaction executors are excluded from merchant/customer referral and Association rewards. Weighted vertical ancestry requires contiguous root-to-leaf depths; fractional distribution remainders are recorded against their own component as Budget Surplus. The planner verifies total accounted minor units equal the full commission.
- The focused tests explicitly cover independent absence behavior, one-sided vertical paths, unverified holds, executor exclusion, Association remainder, geometric weighting, and whole-minor conservation. Historical V1/V3 resolver functions remain compatibility code; new destination V2 requires the approved dual-vertical independent-channel rule.
- Static review found no justified source change in this slice. No allocation tests, ledger integration tests, or runtime settlement were executed; the planner is not evidence of live payout enablement.


## Referral V4 persistence and fulfillment evidence static check — 2026-12-10

- Reconciled `referral-v4-settlement-plan.ts`, `commission-pending-referral-v4-fulfillment-evidence.ts`, `commission-pending-referral-v4-writer.ts`, migration 0285, and the focused V4 writer/atomic integration contracts.
- V4 currency-minor and TAHAWY referral plans retain separate vertical and horizontal input pools and persist no cross-channel pool transfers. Verified absence sends only that mechanism's own pool to Budget Surplus; unverified evidence holds that mechanism's pool. Vertical is split between merchant and customer trees only when both are verified present, otherwise the sole verified-present tree receives the whole vertical pool. Horizontal rewards are equally apportioned, with indivisible remainders sent to that mechanism's Budget Surplus.
- Fulfillment evidence binds the order and role-specific ancestry; guest orders receive explicit, digest-bound customer-principal absence evidence. Horizontal evidence distinguishes verified absence at accepted-order preflight from a fulfilled, order-bound route and eligibility evidence. The V4 writer builds statements only; the fulfillment caller appends currency and TAHAWY plan statements to the same atomic order/vault batch and requires both commit sentinels.
- Migration 0285 keeps V4 pending plans separate from cash/posted allocation ledgers, binds plans to the exact fulfilled V2 destination commit and approved currency snapshot, validates line-level beneficiary exclusions and depth, requires exact source-pool conservation, and makes plans/lines/surplus/commits append-only.
- Focused tests cover the independent-pool behavior, guest absence evidence, route binding, commit ordering, and replay reconstruction. Static review found no justified source change in this slice. No tests or settlement/payout operation were run; reserve release and payouts remain outside this review.


## Pending commission vault migration 0352 rebuild cross-check — 2026-12-10

- Audited the full migration 0352 table-swap boundary. The rebuild copies all 50 vault columns in identical source/destination order, permits only a 0–1 unassigned minor-unit projection remainder, and preserves historical ceil/floor rows and current floor/floor rows without rewriting them.
- The migration detaches and reinstalls 21 external trigger dependencies around the vault table replacement; its final SQL creates 51 triggers in total (30 vault-table triggers and 21 external dependents), plus the replacement state index. The SQLite regression isolates and executes the table-swap core, checks the dependent child foreign key and post-swap `PRAGMA foreign_key_check`, and proves legacy/current/invalid projection behavior. The D1 harness checks the effective trigger graph and final database foreign-key integrity.
- The migration's internal `PRAGMA foreign_key_check` is observational rather than aborting on returned rows; the final D1 smoke assertion and focused SQLite regression are the enforcing checks. No runtime execution was performed in this review.


## Stockout referral creation abuse control — 2026-12-10

- Static review of `route.functions.ts` found that journey start and hop append were rate-limited, but initial merchant referral creation had no request throttle despite creating two durable notifications and changing route/listing state.
- Added a fail-closed Cloudflare client-IP requirement and a 10-attempt/15-minute limiter keyed by both authenticated merchant ID and client IP. The existing idempotency replay check deliberately remains before the limiter, so a retry can reconcile a committed referral after a lost response without consuming another creation attempt.
- Added a focused storefront contract asserting merchant+IP keying, throttle placement after replay, and before origin lookup/route writes.
- Source commit: `2eaadb8583cee922b3c3438a33eaa3efbd0fa0ed`; contract commit: `bf25d20f6f07b0883a896d17c51aa47a81833f08`.
- Static edit only. No route tests, HTTP/RPC checks, or runtime behavior were executed.


## Stockout journey retry ordering correction — 2026-12-10

- Extended the idempotency-before-throttling rule to both `startStockoutRouteJourney` and `appendStockoutRouteJourneyHop`. Previously, each endpoint charged the IP/merchant rate bucket before looking up its stable idempotency key, so a legitimate retry after a lost response could be rejected by the limiter even though the operation had already committed.
- Existing committed sessions/hops are now reconciled first; new journey or hop mutations still require a verified client IP and remain limited to 30 attempts per 15-minute bucket. This does not bypass throttling for new writes.
- Added contract assertions that both replay branches precede their respective limiter checks.
- Source commit: `e52df5bac21e89c683d78014c5f570d24b8cea00`; contract commit: `6b3fea120d0155311ed8d69910a701d3462ad18d`.
- Static change only; no route, HTTP/RPC, or runtime tests were run.


## Stockout episode and explicit restock boundary review — 2026-12-10

- Reconciled migration 0162 with `inventory.functions.ts`, `route.functions.ts`, and the storefront route contracts. Merchant-level episodes open only when aggregate stock across the merchant's canonical-product listings reaches zero for a verified identity; cancellation-restored reservations do not close an episode.
- Explicit restock updates the owner-controlled listing with an expected-stock predicate, then writes an immutable merchant restock event in the same batch. The event trigger closes the matching open merchant/canonical-product episode; the stock update, event insertion, and fail-closed sentinel prevent a partial restock from being reported as success.
- Referral creation requires the open merchant-level episode, zero aggregate canonical stock, verified identity, at least three fulfilled canonical-product sales by the origin merchant, a distinct receiving merchant, and positive stock on the matching canonical product. The third notified attempt hides the origin listing; journey edges preserve the exact product/merchant/canonical identity handoff and are bounded to four hops.
- No further source change was justified in this stockout/restock slice after the creation throttle and retry-order corrections. No SQLite migration tests, route tests, or runtime workflows were executed.

## Stockout candidate enumeration abuse control — 2026-12-10

- Static API inventory found that `listStockoutReferralCandidates` is a POST endpoint whose response is read-only, but each eligible request performs multiple ownership, canonical-stock, fulfillment-count, route-count, currency-registry, and candidate enumeration queries. Same-origin validation and merchant authorization were present, but repeated authenticated requests had no request throttle.
- Added a fail-closed Cloudflare client-IP requirement and a 60-attempt/15-minute limiter keyed by authenticated merchant ID plus client IP. The limiter runs after merchant authorization and before the first origin/candidate database read. Requests without a verified edge IP return an empty candidate list and do not query the candidate data.
- Added a source contract asserting same-origin validation, merchant authorization, merchant+IP keying, the 60-attempt ceiling, and limiter placement before expensive reads.
- Source commit: `d006713a54e281febc4746275b937b178e5e99d3`; contract commit: `20469e3e4859ffab47fe9cba228f98d91c56915d`.
- Static edit only. No tests, HTTP/RPC checks, or runtime behavior were executed.

## Merchant restock mutation abuse control — 2026-12-10

- Static review of `restockMerchantProduct` confirmed same-origin validation, merchant ownership checks, immutable restock-event evidence, stock compare-and-set, and atomic stock/event/sentinel batching. The endpoint had no request throttle, however, so an authenticated merchant could repeatedly submit new idempotency keys against the inventory mutation path.
- Added a fail-closed Cloudflare client-IP requirement and a 30-attempt/15-minute limiter keyed by merchant ID plus client IP. Existing idempotency replay remains ahead of the limiter, preserving safe lost-response reconciliation without consuming another attempt. New mutations are throttled before product lookup and stock writes.
- Added a focused source contract for merchant authorization, same-origin validation, replay-before-throttle ordering, the 30-attempt limit, and placement before product/stock mutation.
- Source commit: `7e5466bfe54ebd9d4709d003c89f0c64e36b080d`; contract commit: `5027ad40e9cb189b0b882eddc6b85021f7ec4b03`.
- Static edit only. No tests, stock mutation, HTTP/RPC checks, or runtime verification were executed.

## Merchant product mutation abuse controls — 2026-12-10

- Static API inventory found that merchant product creation, repricing, and deletion already enforced same-origin requests and merchant-role authentication, but did not throttle repeated authenticated writes.
- Added fail-closed Cloudflare client-IP checks and independent merchant+IP 15-minute buckets: 20 new product creations, 60 repricing requests, and 30 deletion requests. Each limiter executes after merchant authorization and before currency/product reads or mutation statements. Owner-only currency import and canonical-identity review paths were not changed by this merchant-scope patch.
- Added a contract test covering the three endpoints, exact bucket names/ceilings, same-origin validation, merchant authorization, and limiter placement before the relevant database operation.
- Source commit: `e42430dc25b2c4e88d5ade618b932c9fc20f3803`; contract commit: `68b5dd0e89764b4b07138d398eef441c343a702a`.
- Static edit only. No product creation, repricing, deletion, tests, HTTP/RPC checks, or runtime verification were executed.
- Contract precision follow-up: bounded each product mutation assertion to its own handler by using the actual newline boundary between exported functions, preventing a later handler from satisfying an earlier handler's assertion. Contract correction commit: `fb257dd2593472ecfc31df53b5e46d8156a9fd51`.

## Merchant order fulfillment API abuse control — 2026-12-10

- Static review of `updateOrderStatus` found that fulfillment is substantially more expensive than a normal status transition: it loads immutable order, currency, referral, ancestry, association and route evidence, constructs pending commission/TAHAWY plans, and submits a multi-statement atomic batch. The endpoint had same-origin and merchant-role checks but no request throttle on the fulfillment path.
- Added a fail-closed Cloudflare client-IP requirement and a 20-attempt/15-minute bucket keyed by merchant ID plus client IP. The guard applies only to `status="fulfilled"`; acceptance and cancellation retain their existing atomic transition/replay helpers. The throttle runs before loading the order and its fulfillment evidence.
- Added a focused source contract asserting same-origin validation, merchant authorization, fulfillment-only scope, exact bucket/limit, and placement before the expensive order evidence read.
- Source commit: `0439e560e4c214efe3051dd058f333f824a1795d`; contract commit: `7b9f1096f64f79c2823631af0ce6d3f878c6c3e8`.
- Static edit only. No fulfillment, commission posting, tests, HTTP/RPC checks, or runtime verification were executed.

## Notification read mutation abuse control — 2026-12-10

- Static API inventory found `markMyNotificationRead` was a same-origin, authenticated, user-scoped POST mutation, but repeated requests with arbitrary notification IDs had no request throttle.
- Added a fail-closed Cloudflare client-IP requirement and a 120-attempt/15-minute bucket keyed by user ID plus client IP. The guard runs after authentication and before the notification update. The read-only notification listing remains unchanged.
- Added a source contract asserting same-origin validation, authentication, exact user+IP bucket/ceiling, and placement before the write.
- Source commit: `c6b7cd269fa4063ce77f7148ea502aa6e45f5d7b`; contract commit: `00cc7f32b8c6847605d2891cf4b0e168d7708a3c`.
- Static edit only. No notification state, tests, HTTP/RPC checks, or runtime verification were executed.

## TAHAWY aggregation and compensation API abuse controls — 2026-12-10

- Static review found three authenticated POST paths with material evidence/database work but no request throttle: recording a TAHAWY aggregation choice, opening a TAHAWY compensation review case, and owner approval of a compensation case.
- Added fail-closed Cloudflare client-IP checks and independent 15-minute user+IP buckets: 20 aggregation-choice attempts, 10 compensation requests, and 10 owner compensation approvals. Existing idempotent choice/request/approval replay branches remain ahead of their corresponding limiter; only new source validation and write attempts consume capacity.
- Added contract assertions for exact bucket names and ceilings, verified-IP requirements, and replay-before-throttle ordering. The compensation approval path remains owner-only and still validates the immutable source snapshot before the atomic compensation batch.
- Source commit: `1f69cc2035881d915d01c927881c503f88943d4f`; compensation contract commit: `0e79a412ada1b033c451469f3a1b0ec38b8ff97a`; aggregation-choice contract commit: `439448a6f8ce1889bacc242069401c9b69fcc1da`.
- Static edit only. No TAHAWY aggregation, compensation request, approval, reversal, cash return, tests, or runtime verification were executed.

## Owner referral settlement API abuse controls — 2026-12-10

- Static review identified four same-origin owner-only POST endpoints performing settlement preparation, legacy entitlement materialization, settlement reconciliation, or evidence preview without a dedicated request ceiling.
- Added one shared fail-closed verified-IP limiter helper with independent owner+IP buckets: 10/15 minutes for V3 preparation and V2 materialization, and 30/15 minutes for read-only audit and evidence preview. Each endpoint checks owner authorization before invoking the helper; the helper refuses requests without a verified client IP and hashes the bucket key.
- Added source contracts for all four endpoint scopes, ceilings, verified-IP behavior, and limiter placement before the corresponding evidence/settlement work. Existing settlement policy guards and payout-disabled boundaries remain unchanged.
- Source commit: `2c2f7b2af9ef919f1295104a64e8b69fa4c32c1f`; contract commit: `c177f6157f6f5fa779b17d422095eafc4572fae6`.
- Static edit only. No settlement preparation/materialization, reserve release, payouts, tests, or runtime verification were executed.

## Historical commission restatement preview abuse control — 2026-12-10

- Static review found the owner-only historical commission preview creation endpoint performed source-allocation lookup, legacy-policy validation, split recomputation, and reconciliation-batch preparation without a dedicated request ceiling.
- Added a fail-closed Cloudflare client-IP requirement and a 10-attempt/15-minute owner+IP bucket after owner authorization and the existing-preview reconciliation return, but before creating a new preview batch. A replay of an already balanced preview does not consume another attempt. The endpoint remains preview-only: no receivable, collection, beneficiary payable, settlement, or payout behavior was enabled.
- Added a source contract asserting same-origin validation, owner authorization, exact bucket/ceiling, and limiter placement before source lookup.
- Source commit: `10efc82a4b06a15c7c006e386b1c53b77488ddf1`; contract commit: `c9f47e3ad73e8ede2fe7393a053bf76b4b0b3f00`.
- Static edit only. No preview creation, financial posting, tests, or runtime verification were executed.
- Contract cleanup: removed an unused local handler binding from the referral-settlement throttle test to keep the source contract compatible with strict unused-local TypeScript checks. Test-only correction commit: `520b530d5f2d0c8e8374b4d15db3da89e2a616ed`.
- Follow-up static inspection found a second occurrence of the same unused binding in the newly added referral throttle contract; removed it as well. Test-only correction commit: `05956d9841b6756ea2c565238772f5ce70921a67`.
- Replay-order correction: moved the preview throttle after the existing balanced-preview replay branch, and tightened the contract to assert replay-before-throttle and throttle-before-new-batch ordering. Source correction commit: `994a5272ebd9677329046d64d9060d2a3a2ac7a9`; contract correction commit: `89a2da3d31a86829d529bf88340805ffba473147`.

## Budget Surplus correction API request isolation — 2026-12-10

- Static review found correction-request and owner-approval rate buckets were keyed only by actor ID. This allowed one noisy client to consume another client's shared per-account budget and did not fail closed when the edge client IP was unavailable.
- Added a shared guard requiring the Cloudflare client IP and hashing an independent actor+IP key per action. Request ceiling remains 5/15 minutes; owner approval remains 10/15 minutes.
- Existing idempotency replay by request/approval key remains before the limiter. New request source reads and new approval case reads occur only after the limiter.
- Added a source contract covering IP requirement, key scoping, ceilings, replay ordering, and gate placement. Corrected its helper-boundary assertion before any test execution.
- Source commit: `455d2429790cd76d53051ab827d2ff68183f42b0`; initial contract: `ae116fdf61863a3e4d7c3fa2e0c97b4b75d89115`; contract boundary correction: `df6ba6eb2e02da31c6309b874014a5abaf874651`.
- Static edits only. No correction was requested or approved, no ledger rows were changed, and no tests were executed.

## Owner currency registry and canonical identity mutation ceilings — 2026-12-10

- Static review found two high-authority mutation endpoints without dedicated request ceilings: canonical product identity review and the owner-triggered SIX ISO 4217 import/approval workflow. The latter performs a remote source fetch, parses the full registry, compares current state, and prepares a large D1 batch.
- Added a shared fail-closed owner+verified-IP limiter. Canonical identity review is capped at 30 attempts/15 minutes; currency import/approval is capped at 2 attempts/15 minutes before the remote fetch.
- Existing owner/admin authorization remains mandatory. Currency activation policy, source validation, approval phrase, append-only registry evidence, and batch semantics are unchanged.
- Added source contracts for helper key scoping, ceilings, and limiter placement before identity lookup or remote fetch. Corrected the helper-boundary assertion before running tests.
- Source commit: `88860a87af98e12ee3e4e0c5e0c8e133b421ee39`; contract: `9de52aed4677e260bf9a6a67240aaace0e197b7a`; contract boundary correction: `f0edcf0628c03f3586fb48ee7ab3f3d00371f3b4`.
- Static edits only. No canonical identity was reviewed, no currency registry was imported or activated, and no tests were executed.

## Expensive owner Budget Surplus read ceilings — 2026-12-10

- Extended the verified-IP actor-scoped limiter to the owner legacy commission-snapshot gap preview and the multi-query Budget Surplus ledger read. Both endpoints previously performed aggregate and paginated/canonical-ledger reads without their own request ceiling.
- Both reads now require owner authorization, then a verified Cloudflare client IP, then a 30-attempt/15-minute actor+IP bucket before database aggregation begins.
- Renamed the shared helper to `allowBudgetSurplusOperation` because it now protects both mutations and reads; existing correction request/approval ceilings and replay-before-limit ordering remain unchanged.
- Added source contracts asserting owner authorization, exact scopes/ceilings, and limiter placement before the expensive read queries.
- Source commit: `1a13257b9c2aaae29ad1d1e32b54bbbd6149bde9`; contract commit: `1259f957a94cb9a78a091031603844f3222bc544`.
- Static edits only; no ledger or preview data changed and no tests were executed.

## Customer display-currency preference write abuse control — 2026-12-10

- Static review of `setMyDisplayCurrencyPreference` confirmed same-origin validation, customer-only authorization, and approved display-currency validation. The authenticated preference write had no per-client request ceiling.
- Added a fail-closed Cloudflare client-IP check and a 60-attempt/15-minute bucket keyed by customer ID plus client IP. The limiter runs after authentication and currency validation, and before the preference update. This remains a display-only preference; it does not change order, checkout, commission, settlement, ledger, or payout currency.
- Added a source contract asserting same-origin validation, customer authorization, approved-currency validation, verified-IP requirement, actor+IP keying, exact ceiling, and limiter placement before the update.
- Source commit: `75b16027bfb5595a9e8af72173b5d1701da81db3`; contract commits: `570227f8648132178e4e165451b01314aba11e70` and `8d414df7b7ebe3087131f423918cfc14381d913a`.
- Static edits only. No preference was changed and no tests or runtime checks were executed.

## Customer Budget Surplus correction-history read ceiling — 2026-12-10

- The authenticated correction-history endpoint was already requester-scoped and bounded to 100 rows, but its multi-table status/reversal join had no per-client request ceiling.
- Added a fail-closed verified-IP limiter using the shared actor+IP helper, capped at 60 attempts per 15 minutes. Authentication and limiter checks precede the bounded join; the endpoint remains read-only and cannot approve, reverse, or mutate a correction.
- Added a source contract asserting authentication, requester scoping, the row bound, exact rate scope/ceiling, and gate-before-query ordering.
- Source commit: `da7a52f33c35dc405c0fcd3d2c5391f25ea12f83`; contract commit: `787d4079cd08fb4b45a51f33a51bc78dedd466b8`.
- Static edits only. No correction records changed and no tests were executed.

## Customer order history and detail read ceilings — 2026-12-10

- Static review confirmed both customer order read models were authenticated, customer-role restricted, and owner-scoped. The history query is bounded to 50 orders, while detail reads combine a correlated order projection with a bounded lifecycle-event query; neither had an independent request ceiling.
- Added a shared fail-closed verified-IP helper with independent customer+IP buckets: 60 history reads and 120 detail reads per 15-minute window. Both checks run after customer authorization and before their first database query. History remains capped at 50; detail and event visibility remain scoped to the authenticated customer.
- Added a source contract covering helper IP/key behavior, independent scopes/ceilings, limiter-before-query ordering, and owner scoping.
- Source commit: `2d1d404094f56427a3a4d8eedd45979c85439fdd`; contract commit: `663240dd888a42cdfd11cc276191aa8db26e230e`.
- Static edits only. No order history was queried through the application and no tests were executed.

## Partial order-cancellation mutation abuse control — 2026-12-10

- Static review found `partiallyCancelOrder` already performed same-origin validation, customer/merchant authorization, and a fail-closed idempotency replay check, but new arbitrary idempotency keys could still reach the order/stock/commission evidence path without a request ceiling.
- Added a verified Cloudflare client-IP requirement and a 20-attempt/15-minute bucket keyed by actor ID plus IP. The committed-replay branch remains before throttling; only new cancellation attempts consume capacity. The limiter runs before the order lookup and atomic quantity/stock/commission adjustment batch.
- Added a source contract asserting same-origin validation, verified-IP behavior, exact actor+IP scope/ceiling, and replay-before-throttle-before-order-read ordering.
- Source commit: `95b6d87a2e85d8a2070421bbaaf3c52030027f65`; contract commit: `b12d265a6c2f6debb5f34d0993e0ef0a245ddcc6`.
- Static edits only. No order quantity, stock, commission snapshot, or cancellation ledger changed; no tests were executed.

## Merchant acceptance and cancellation mutation ceilings — 2026-12-10

- Static review of the merchant order-status endpoint found fulfillment already had a 20-attempt/15-minute verified-IP ceiling, while acceptance and cancellation delegated to atomic helpers without equivalent protection.
- Added independent merchant+IP buckets for new acceptance and cancellation mutations, each capped at 30 attempts per 15 minutes. The checks live inside the atomic helpers after their actor-bound committed-event replay checks and before the new write batch. Thus a lost-response replay remains reconcilable without spending another attempt; missing IP or limiter failure blocks a new mutation.
- Passed the request IP from the same-origin authenticated endpoint into both helpers and added contracts for replay-before-throttle-before-write ordering and endpoint wiring.
- Helper commits: acceptance `6b928240fbc855e8865e818670403dbef7451310`, cancellation `af00abb55fd012364c18cc8dcca10ef3d6b24906`; endpoint commit: `a4b50655f84729b2394fd95b6668e43662bc7341`; contract commit: `e0bc34cc0d95148b096aa5b36e50433df4f0da2f`.
- Static edits only. No order state, inventory, commission, or ledger rows changed; no tests were executed.

## Merchant dashboard aggregate-read ceiling — 2026-12-10

- Static API review found the merchant dashboard combines two bounded 50-row projections with correlated product/order subqueries and an unbounded aggregate count over the merchant's products/orders. It was authenticated and merchant-scoped but had no read ceiling.
- Added a fail-closed Cloudflare client-IP check and a 60-attempt/15-minute merchant+IP bucket before the three-query dashboard batch. On missing IP or exhaustion, the endpoint returns its existing empty dashboard shape and performs no dashboard queries.
- Added a source contract asserting merchant authorization, verified-IP throttling, exact ceiling, and gate-before-query-batch ordering.
- Source commit: `1d1e822128ac78cac7905f63f427d7444acbb4ba`; contract commit: `f3c70b2359bc648b5c05f6a168b991dbd73225f4`.
- Static edits only. No merchant dashboard data was changed and no tests were executed.

## Partial order-cancellation mutation ceiling — 2026-12-10

- New partial-cancellation attempts now require a verified client IP and use a customer/merchant actor+IP bucket capped at 20 attempts per 15 minutes. The gate is after committed idempotent replay resolution and before loading the target order or preparing stock/commission adjustment writes.
- Existing retries remain replayable without consuming the new-attempt bucket; mismatched replay keys remain rejected. The same-origin boundary and atomic append-only cancellation path are unchanged.
- Added a source contract for verified-IP fail-closed behavior, actor+IP keying, the 20-attempt ceiling, and replay-before-limiter-before-order-read ordering.
- Source commit: `95b6d87a2e85d8a2070421bbaaf3c52030027f65`; contract commit: `f31f15193c6745a161ecd8e594ca43baeb0bc908`.
- Static edits only. No cancellation was performed and no tests were executed.

## Owner project-share exception mutation protection — 2026-12-10

- The owner-only project-share exception already required same-origin, configured-owner authorization, a confirmation phrase, a reason, an idempotency key, and immutable versioned audit evidence. Its limiter was keyed only by owner ID and did not fail closed when the request IP was unavailable.
- Bound the existing 10-attempt/15-minute ceiling to a verified client IP using a digest of owner ID plus IP. Exact idempotent replay remains before the limiter; the current-setting read and any audit/settings writes remain after it. No policy value, project-share entitlement, or financial allocation rule was changed.
- Added a source contract for same-origin, owner authorization, actor+IP digest, ceiling, and replay-before-limiter-before-setting-read order.
- Source commit: `1ff5790df220fc110e0cf78f545e95c3d303a4c8`; contract commit: `12cd96043902e18a84b040dfc7b977163ede1a14`.
- Static edits only. No owner policy was changed and no tests were executed.

## Public aggregate statistics read ceiling — 2026-12-10

- The public statistics endpoint exposes only aggregate counters, but executes four table-wide COUNT queries without authentication. Added a fail-closed verified-IP bucket capped at 60 reads per 15 minutes before those counts.
- The endpoint's response shape and aggregate-only data boundary are unchanged. Missing IP or exhausted capacity returns zeroed aggregate values rather than executing the queries.
- Added a source contract for verified-IP handling, the exact ceiling, and limiter-before-count ordering.
- Source commit: `5d1a98f19cc22eae9bd74e0aa493cd81e2bf0e3e`; contract commit: `89cc7b8274425f8b9f7ee35765e1315bc0116e8f`.
- Static edits only. No production counters were read and no tests were executed.

## Agent control-plane authenticated request ceilings — 2026-12-10

- Static review found 27 authenticated agent control-plane handlers sharing two central session-authentication helpers but no common request ceiling. Several endpoints perform multi-query owner-console reads, review inbox/detail reads, credential operations, or grant/approval mutations.
- Added fail-closed verified-IP throttling centrally after session identity is confirmed: configured owner 60 requests/15 minutes; authenticated human reviewer 120 requests/15 minutes. Each bucket is keyed by actor ID plus client IP. This protects all handlers using the respective central helper without duplicating per-endpoint gates.
- Authorization and tenant/resource-grant checks remain in their existing handlers and services. No agent, capability, grant, credential, approval, or workload state was changed.
- Added source contract coverage for both helper boundaries, verified-IP requirement, separate key scopes, exact ceilings, and authentication-before-limiter ordering.
- Source commit: `2ea58474237279469187293afb96f679c1a5cc49`; contract commit: `5151ce48a036f00376d743d6d09885ae1b9d8ce6`.
- Static edits only. No tests or runtime operations were executed.


## Verified agent-effect finalization SQL newline defect — 2026-12-10

- Static source review found a literal backslash-plus-`n` sequence inside the SQL template in `commit-verified-agent-effect.server.ts`, between the executor lifecycle field and its independence-domain field. That sequence is not SQL whitespace and can make the finalization SELECT fail to parse when executed.
- Replaced the literal escape characters with an actual source newline, preserving the selected columns and all authorization/evidence predicates.
- Added a source contract that rejects the escaped sequence and requires the valid SQL line boundary.
- Static edits only. No verifier action, effect finalization, database operation, or test execution was performed.

## Owner agent-effect approval expiry-coverage gap — 2026-12-10

- Static comparison of the owner and tenant-human approval handlers found that the human path required the lease, dispatch, workload identity, workload grant, and (when bounded) policy decision to remain valid through the effect's full expiry, while the owner path checked only that those authorities were valid at the instant of approval.
- An owner could therefore create an approval record for an effect whose execution authority expired before the effect itself. This produced a misleading approved/authorized state that could not satisfy the same full-lifetime authorization boundary used by the human path.
- Added the same full-effect-lifetime coverage checks to owner approval while retaining the existing current-time, active-state, task-deadline, and requester-separation checks. No authority was widened; invalid short-lived scopes are now rejected before an approval record is written.
- Added a source contract requiring each of the five authority-expiry checks. Static edits only; no tests, approvals, or effect executions were performed.

## D1 approval authority full-lifetime guard gap — 2026-12-10

- A deeper comparison of migration `0328` with both approval handlers showed that its exact-effect lease, dispatch, workload, capability-grant, and policy guards proved validity at approval creation, but did not independently require those authorities to last through the approved effect's expiry. The task deadline was also checked by the handlers but not by the approval triggers.
- Added forward-only migration `0361` with seven small, independently correlated guards keyed by immutable `NEW.effect_id`. They require the lease, dispatch, workload identity, capability grant, bounded policy decision, optional task deadline, and (for human approvals) the exact reviewer grant to cover the complete effect validity interval.
- Kept the guards separate to avoid recreating the D1 SQLite expression-depth problem that motivated the 0326–0328 split. The migration is additive and does not rewrite historical migrations or approval records.
- Extended the migration-depth contract to require all seven exact-effect guards and reject trigger replacement in this migration. Both owner and human approval APIs apply matching full-lifetime checks before writing their approval records.
- Added an isolated SQLite behavior contract that proves the seven guards accept fully covered owner/human approvals and reject each early-expiring authority independently, and preserve valid unbounded-policy/absent-deadline cases. This contract has not been executed.

- A follow-up schema/fixture cross-check caught and corrected an important boundary mistake in the first draft of 0359: comparing credentials with NEW.expires_at_epoch_seconds would only cover the approval-record window, which may be shorter than the effect. All seven triggers now compare against the exact joined effect row's e.expires_at_epoch_seconds, including the human-only reviewer-grant guard. The SQLite fixture deliberately gives the approval a shorter expiry than the effect so it cannot mask this distinction.
- Static edits only. Migration application, SQLite/D1 execution, and tests have not been run.

## No-approval authorization race replay bypassed live-authority revalidation — 2026-12-10

- Static review of authorize-no-approval-agent-effect.server.ts found that the normal idempotent replay path required liveAuthority, but the catch/recovery path after a concurrent insert returned already_authorized using matching persisted identifiers and effect.status alone.
- The race-recovery branch previously compared persisted identifiers and effect.status but did not require the same liveAuthority predicate used by the ordinary existing-record replay branch. That allowed the two replay paths to produce different results when the initial authority snapshot was already invalid.
- The recovery branch now requires the same previously computed liveAuthority predicate before returning already_authorized. This aligns both replay paths; the subsequent read/execution boundaries continue to perform their own live-authority checks. It does not authorize or execute any new effect.
- Added a source contract that checks the catch/recovery branch specifically. Static edits only; tests and D1 execution were not run.

## Approval revocation read-path concern — disproved on 2026-12-10

- A preliminary source-only comparison suggested the final effect-read gate omitted explicit revocation-event checks. Cross-checking migrations `0196_agent_approval_revocation_boundary.sql` and `0198_tenant_scoped_human_reviewer_authority.sql` disproved the concern: owner approval revocation atomically changes the authorized effect to `rejected`, and human reviewer-grant revocation records an immutable effect event and also changes affected authorized effects to `rejected`.
- The read gate already requires `effect.status='authorized'`, so both revocation paths are blocked before the payload is returned. The temporary redundant event-query changes and their source contract were reverted. No defect remains in this area; no migration or test was executed.

## Scheduled mission recovery silently treated failed D1 selection as an empty pass — 2026-12-10

- Static review of `run-scheduled-mission-recovery.server.ts` found that candidate selection consumed `results ?? []` without checking D1's `success` flag or confirming that `results` was an array. A failed/unconfirmed read could therefore be reported as a successful sweep with zero examined tasks.
- Added an explicit fail-closed check before building the recovery summary. The scheduler now throws when D1 does not confirm candidate selection and only reports an empty pass after a confirmed empty result.
- Added a focused behavior contract for both failed-read rejection and confirmed-empty success. No scheduled recovery or test execution was performed.
- Applied the same confirmed-read requirement to tenant-scoped `recoverExpiredMissionWork` for both dispatch and lease candidate queries. Its contract now covers failure at either selection stage; no recovery loop starts on an unconfirmed selection.
- Applied the same boundary to `dispatchReadyMissionTasks`: failed or malformed task/dependency reads now abort scheduling instead of deriving an incomplete dependency graph and reporting a misleading schedule result. The shared contract covers both read failures.
- A projection mismatch in the same coordinator also omitted `tenant_id` from the outer candidate SELECT even though `tenantsExamined` counted that field. The SELECT now returns the tenant ID, and a source contract prevents the summary from silently collapsing a multi-tenant pass to one undefined tenant.

## Agent control-plane reads masked D1 failures as empty lists — 2026-12-10

- Static review of the owner overview and agent review-list handlers found multiple D1 `.all()` calls that returned `results ?? []` without checking `success`. A failed query could therefore appear as an empty queue, empty grant list, empty quarantine list, or partially empty owner overview rather than a failed read.
- Added success and result-array checks to the nine-query owner overview and to the human approval queue, reviewer grant list, review notification list, verifier quarantine list, verifier quarantine identity lookup, and tenant-scoped human task review inbox. Unconfirmed reads now fail closed instead of presenting incomplete state as authoritative.
- Added source contracts that isolate the affected endpoints and require both the D1 success flag and an array result. Static edits only; tests and database calls were not run.

## Mission progress and aggregate synchronization accepted unconfirmed task/dependency reads — 2026-12-10

- Snapshot-bound human task resolution now requires all five D1 batch results (resolution row, task transition, task event, case transition and case event) before reporting success. The review UI contract asserts the complete batch count.
- The same aggregate synchronizer now also requires both results from its task-status update plus audit-event batch. A shortened batch response cannot be reported as an updated aggregate without the corresponding event; the mission read-model contract covers this case.

- Static review found that `readAgentMissionProgress` and `syncAgentMissionAggregate` both consumed D1 `.all()` results with `results ?? []` and did not inspect the D1 success flag. In the write path, an unconfirmed task/dependency read could be converted into an incomplete progress snapshot and potentially drive a parent mission status update from incomplete source facts.
- Both read models now require `success === true` and an array result for both task and dependency reads. The progress reader returns `conflict`; the aggregate synchronizer returns `conflict` before any compare-and-set write.
- Added focused contracts for task-read and dependency-read failure in both services, including an assertion that aggregate synchronization performs no write after an unconfirmed read. Tests were not executed.

## Agent control-plane mutations returned success without confirming all batch writes — 2026-12-10

- Static review of owner draft creation and lifecycle/grant mutations found that some handlers awaited D1 batches but did not verify the returned result count, per-statement success flags, or matching audit-row changes. Draft creation could return `ok: true` without confirmed insert/audit persistence; lifecycle and grant mutations could misreport an unconfirmed batch as an ordinary no-op or success.
- Added a shared result validator for the six affected handlers. Draft and grant creation now require both the state row and audit row to be confirmed; conditional lifecycle/revocation batches require the audit change count to match the state transition count. Unconfirmed batches now fail rather than returning a success-shaped response.
- Added a source contract requiring each affected handler to use the result validator. Static edits only; no D1 writes or tests were run.

## Reconciliation evidence batch accepted missing D1 result arrays — 2026-12-10

- The four-read reconciliation evidence batch already rejected successful envelopes with missing per-query result arrays, but it did not validate the outer batch result count before destructuring. A truncated successful batch could therefore throw while dereferencing an absent dispatch result instead of returning the declared `integrity_error` state.
- The reader now requires exactly four batch envelopes before destructuring, then validates each success flag and result array. Added a focused contract for both a missing per-query result array and a truncated three-envelope batch. No tests or D1 reads were executed.

## Mission-draft replay returned empty task IDs after an unconfirmed D1 read — 2026-12-10
- A further replay-integrity check now requires the returned task IDs to contain exactly the task-key set from the validated proposal, with no duplicates or blank IDs. This prevents a successful but incomplete D1 result from masquerading as a complete mission replay.

- Both the ordinary existing-mission replay and the concurrent-winner recovery path in `createAgentMissionDraft` consumed task-list query results with `results ?? []` without checking D1 success. A failed read could therefore be returned as `already_exists` with an empty task-ID map.
- Both branches now require `success === true` and an array result before returning replay data; otherwise they return `conflict`. A source contract verifies both replay branches enforce the check. No tests were executed.
- The mission creation transaction also now requires the D1 batch to return exactly one successful, single-row result for every submitted mission/task/dependency/event insert. A truncated or partially confirmed batch returns `conflict` rather than `created`; a source contract covers the result-count and per-statement checks. No tests or D1 writes were run.

## Agent capability authorization returned a decision without confirming D1 persistence — 2026-12-10
- The independent verifier evidence insert now also checks `D1Result.success` in addition to requiring exactly one changed row; a source contract prevents a failed result envelope from being reported as `recorded`.

- Static review found that `authorizeAgentCapability` awaited policy-decision/audit batches but ignored the returned D1 result envelopes. Its two early denial-audit writes also ignored `.run()` success/change metadata. A nominally returned authorization decision could therefore be detached from confirmed durable policy/audit evidence if D1 returned an unsuccessful result without throwing.
- The main decision path now requires exactly two successful writes with one changed row each before returning allow/deny. Both early denial paths require one confirmed audit insert. Any unconfirmed write fails closed by throwing to the caller.
- Added source contracts for both early denial writes and the paired decision/audit batch. Tests and D1 operations were not run.

## Agent effect preparation accepted an incomplete D1 batch envelope — 2026-12-10

- `prepareAgentEffect` checked success flags and the two mandatory effect/audit insert change counts, but did not require the batch result array to contain all three submitted statements. A truncated envelope could be mistaken for a complete preparation while the reviewer-notification statement had no confirmed result.
- The preparation boundary now requires exactly three successful result envelopes and exactly one changed row for the effect and audit inserts. The notification insert remains optional by design but its statement result must be present and successful.
- Added a source contract for the complete batch shape and mandatory writes. No tests or database operations were run.

## Mission cancellation decision accepted incomplete D1 evidence batch — 2026-12-10

- Static review found that decideAgentMissionCancellation checked the success flag of its eleven-query D1 batch but did not verify the batch contained all eleven result envelopes or that each envelope contained a results array. Later optional reads could silently substitute empty task/lease/effect evidence or dereference a missing result, undermining the request-time snapshot comparison.
- The decision service now requires exactly eleven successful result envelopes with arrays before interpreting any cancellation evidence. Its final decision insert also requires D1 success plus exactly one changed row before returning decided.
- Added a source contract for the full read envelope and final insert confirmation. Static edits only; no tests or database operations were run.

## Agent credential and cancellation batches accepted incomplete D1 envelopes — 2026-12-10

- Static review found several related persistence boundaries that checked only the first row's change count or only the success flags: verifier/workload credential provisioning could overlook an unconfirmed audit insert, lease heartbeat and reconciliation writers did not require the exact batch result count, cancellation quiescence reads did not validate all ten result arrays, and finalization checked changes without checking D1 success.
- Credential provisioning now requires exactly two successful one-row writes before retaining the secret; otherwise its existing compensation/quarantine path runs. Heartbeat, quiescence persistence, task reconciliation persistence, and cancellation finalization now verify their complete write envelopes. The quiescence reader requires ten successful result arrays before interpreting its snapshot.
- Added focused source contracts for these batch boundaries. Static edits only; no credential provisioning, cancellation, database operation, or test was executed.
- The same incomplete-envelope pattern was also present in execution-outcome recovery, terminal task-review resolution, expired-dispatch recovery, and expired-lease recovery. Each now requires exactly three successful one-row D1 writes before reporting a transition. The batch contract suite now covers all four paths; no tests or recovery actions were run.
- The same envelope check was added to the core task/effect transition batches: dispatch (5 writes), claim (4), start (2), verified commit (3), completion (4), and failure (3). Each transition now rejects a truncated result list before interpreting per-statement changes. The D1 batch contract suite covers all six counts; no execution or tests were run.

## Mission cancellation request accepted an incomplete snapshot batch — 2026-12-10

- `requestAgentMissionCancellation` consumed eight D1 snapshot reads after checking only each `success` flag. It did not require the exact eight-result batch or an array for every read, and its final request insert checked `meta.changes` without checking `success`. An incomplete read envelope could therefore be folded into a cancellation evidence digest, or an unsuccessful insert envelope could be reported as requested.
- The request path now requires exactly eight successful read envelopes with result arrays before deriving the snapshot, and requires a successful one-row insert before returning `requested`.
- Added a source contract for both boundaries. Tests and database operations were not run.


## Destination-pool largest-remainder rank correction — 2026-12-10

- Static arithmetic review of migrations `0340` and `0341` found that the project remainder was compared to the vertical/horizontal remainder in the wrong direction in the vertical and horizontal allocation expressions. This could reject valid planner output or accept a non-matching destination split for some minor-unit remainder classes.
- Added forward-only migration `0360_correct_destination_pool_remainder_rank.sql` to replace the final vault insert guard with the approved deterministic rank order: project, association, vertical, horizontal. The project and association comparisons retain their strict/non-strict priority semantics; vertical now counts project and association remainders that are greater than or equal to its own; horizontal additionally yields the equal vertical remainder.
- Updated `commission-destination-snapshot-migration.test.ts` to apply migration 0360 after the historical guards and retain the exhaustive 1–100 minor-unit comparison against the application planner, plus the malformed conserved-plan rejection case.
- Static reasoning only. No tests, migration replay, D1 operation, or deployment was run. Existing verification holds remain in place.


## Verification workflow path filters excluded migrations and workflow changes — 2026-12-10

- Static review found that `.github/workflows/verify.yml` ignored migration files and D1 test scripts on push, and ignored migration files, D1 scripts, and workflow definitions on pull requests. A migration-only change or a verification-workflow correction could therefore fail to schedule the source verification workflow after its deliberate hold is lifted.
- Removed those path-ignore filters so migration, D1 harness, and workflow changes participate in normal verification triggering. The job-level `if: false` review hold remains unchanged; this correction does not start tests.
- Static workflow edit only. No CI run was triggered or treated as verification.

## Guest order claim D1 write-envelope confirmation — 2026-12-10

- Static review found that the initial challenge-creation batch ignored its returned D1 result envelopes, and the cooldown token insert returned a request token without checking the insert result. This could send an OTP after an unconfirmed challenge write or expose a handle that was not durably persisted.
- Challenge creation now requires exactly two successful batch envelopes and one confirmed challenge insert before provider dispatch. Cooldown token issuance requires one confirmed insert before returning the opaque handle.
- Delivery-confirmation batching now validates the complete two-statement envelope and both successful writes. Failed-delivery state and failed-code attempt increments also require confirmed one-row updates.
- The final guest-order claim batch now requires exactly four successful envelopes, one changed row for challenge consumption, evidence insertion, and account linking, plus zero changes from the rollback sentinel before reporting success.
- Added source-contract coverage for these D1 boundaries. The delivery integration remains deliberately disabled pending a reviewed provider receipt contract. Static review only; no tests, provider calls, or database operations were run.

## Partial-cancellation D1 result-envelope confirmation — 2026-12-10

- Static review found that `partiallyCancelOrder` awaited its six-statement atomic D1 batch but returned success without validating the returned result envelope. The rollback sentinels protect conditional row-count failures when SQLite executes the batch, but the handler still lacked an explicit check for a truncated result list, unsuccessful result envelope, or mismatched per-statement change count.
- The handler now requires exactly six successful results in the expected order: adjustment insert = 1 change; adjustment sentinel = 0; stock restoration = 1; stock sentinel = 0; actor-bound event insert = 1; event sentinel = 0. Any mismatch enters the existing fail-closed/replay-reconciliation path before a success response.
- Added a source contract for the exact result count, success flags, all six change counts, and confirmation-before-success ordering.
- Source commit: `26e3c30ff3170e0201d3aa69ed0adc2a50e2d272`; contract commit: `aab6a10da1cd43dc199810a5e239a098a12482aa`.
- Static source edit only. No tests, D1 batch, migration replay, Worker, HTTP/RPC, build, or Android verification was run.

## Migration 0360 arithmetic reassertion classification — 2026-12-10

- Compared the complete effective trigger body in migration 0360 with migration 0341 after normalizing whitespace and SQL comments: the bodies are identical. Migration 0360 therefore reasserts the existing guard; it does not alter the vertical/horizontal remainder expressions relative to 0341.
- Independently compared the four SQL remainder-rank expressions with the planner's largest-remainder ordering (project, Association, vertical, horizontal) for commission values 1 through 10,000. No arithmetic mismatch was found in that range. This is an offline arithmetic cross-check, not SQLite/D1 execution or a test pass.
- Do not describe 0360 as a proven behavioral correction to 0341. Keep the migration history immutable; classify 0360 as a redundant forward reassertion unless a distinct defect is demonstrated.

## CircleCI branch-filter claim reconciliation — 2026-12-10

- Re-inspected the complete checked-in `.circleci/config.yml` on the integration branch. It contains no branch filter or explicit exclusion for `integration/issue-202-218-architecture-20261203`; the workflow defines a manual `verify` approval job and makes `verify-execution` depend on that approval.
- Therefore the earlier statement that the checked-in config explicitly ignores this integration branch is unsupported by the current file and must not be used as evidence. Repository configuration alone also cannot establish whether external CircleCI project-level settings filter branches.
- The exact-head GitHub Actions push run for documentation checkpoint `383575011132d16cf49d1cb0f24e28ba75e036d7` completed as `skipped`. The nine explicit no-test guards remain active across seven GitHub workflows. No test, build, D1, Worker, HTTP/RPC, or Android verification was executed.
- Verification remains unaccepted. Do not infer a CircleCI pass from a green status context without the exact workflow/job execution evidence and its approval path.

## Commerce mutation D1 result-envelope audit — 2026-12-10

- Extended the result-envelope review beyond partial cancellation. Merchant acceptance now requires all three successful D1 results with exact transition/event/rollback-sentinel change counts. Merchant full cancellation requires all six successful envelopes and confirms the order transition, stock restoration, cancellation event, and zero-change rollback sentinel before reporting success; route statements remain allowed to affect their applicable zero-or-more rows, with the database guard preserving route consistency.
- Budget Surplus correction requests now require both case and requested-event inserts to be confirmed. Both normal and concurrent-recovery idempotency reads require the actor-bound `requested` event, preventing a case row without its audit event from being reported as a valid request.
- TAHAWY compensation requests now fail closed on an unsuccessful/malformed existing-case read, require both case and `opened` event writes to be confirmed, and require that same actor-bound opening event in normal and concurrent-recovery replay reads.
- Added `tests/order-mutation-d1-batch-envelope-contract.test.ts` to lock the exact statement counts, success flags, required change counts, and replay-event evidence for these paths. The partial-cancellation contract separately covers its six-statement batch.
- Current source/test checkpoint: branch head `1131ab9f7cb1d0bd8e22472ef1fa32ece3a8a1e6`. These are static source and contract edits only. No tests, D1 batches, migration replay, Worker, HTTP/RPC, build, or Android verification were run. The nine no-test guards remain active.

## Fulfillment and TAHAWY reversal batch-envelope closure — 2026-12-10

- Order fulfillment's gate-reopening activation batch now requires exactly two successful results and one confirmed row change from both the order snapshot update and its activation event.
- The main fulfillment transaction now requires a complete result array matching the dynamically assembled statement count, with every result successful, before evaluating the existing mandatory fulfillment, route, horizontal-eligibility, V4, and vault-guard change counts.
- TAHAWY compensation approval now validates the complete dynamic batch (five statements without a cash return, six when the cash return applies); every statement must succeed and change exactly one row. Both ordinary replay and concurrent-recovery paths now require the reversal row and the exact expected return-entry count, rather than returning success with a missing reversal or incomplete return set.
- Extended `tests/order-mutation-d1-batch-envelope-contract.test.ts` for the fulfillment activation/main batch and TAHAWY approval/replay boundaries.
- Current branch checkpoint before this documentation update: `61423263eacc79ef335578639360a4b863857954`. Static source/contract changes only. No tests, D1, Worker, HTTP/RPC, build, or Android verification was run; the nine explicit no-test guards remain active.

## Budget Surplus owner-approval batch confirmation — 2026-12-10

- Extended the D1 result-envelope audit to the owner approval path. The four-statement atomic batch must now return exactly four successful result envelopes, each with exactly one changed row: approval, approved event, source-bound reversal entry, and reversed event.
- A malformed, incomplete, failed, or zero-change result no longer reaches the success response. The existing post-error recovery query still requires the approver-bound approval, terminal event, and exact source/allocation/component/currency/amount match before it can report a replay.
- Added a source-contract assertion for the exact four-result approval envelope and all-success/all-one-change checks.
- Static source and test-contract edits only; no tests, D1 execution, migrations, build, Worker, HTTP/RPC, or Android verification was run.


## Atomic account-registration result-envelope repair — 2026-12-11

- Static API review found that `registerAccount` committed account, session, and optional referral ancestry in one D1 batch but issued the session cookie without checking the returned statement envelope.
- Registration now confirms the exact expected result count and per-statement changes: account/session inserts must each change one row; referral registration additionally requires one verified ancestry edge and a zero-row rollback sentinel.
- If the batch acknowledgement is missing, malformed, or throws after a possible commit, the handler reconciles the account identity, unexpired session, and session-bound referral evidence from D1 before issuing the cookie. Unconfirmed persistence fails closed.
- Added `tests/identity-registration-d1-envelope-contract.test.ts` for the result-envelope and persisted-evidence contract.
- Source commit: `a3e1b862633c3504bb32c41b6812f5089b525639`; contract commit: `5e01f4f9a0dd6a66e7303a1c906e7d7f354b3d8f`.
- Static authoring/review only. No tests, lint, typecheck, build, D1 replay, Worker, HTTP/RPC, or Android verification was run. The verification hold remains active; skipped is not success.


## Identity-session and merchant-product D1 confirmation hardening — 2026-12-11

- Login now validates the session INSERT result and reconciles an uncertain acknowledgement against the exact persisted, unexpired session before setting the cookie. Account-rate-limit cleanup is best-effort and no longer blocks a valid login.
- Logout no longer clears the browser cookie until the server confirms that the session is absent; a failed or unconfirmed revocation preserves the local cookie and returns a failure.
- Product creation now validates the complete listing/initial-stock batch envelope and reconciles both the owned product snapshot and its idempotent restock event before reporting success.
- Merchant repricing and product removal now validate the D1 write result and reconcile the exact persisted state after an uncertain acknowledgement.
- Canonical product identity review now validates all three batch results, including the zero-row rollback sentinel, and reconciles the exact status plus actor-bound audit event if acknowledgement is uncertain.
- Added `tests/identity-and-product-d1-envelope-contract.test.ts` covering login, logout, product creation, repricing, removal, and identity-review result contracts.
- Identity source commit: `47b1eb61afe356765a6538ae3cb388bc705f98a6`; product source commits: `c88d6696a3441f291bfc58bfbf6ff2de319df2ad`, `e09b2358c2a9c293cae64a1b9704c000896d0360`, `daf86bc2ffa6b00bdaed5dc408cb66d1d0ba413c`; contract commits: `6059b829c49c35b4457c69632986b143c9531229`, `ccf691810f261659a4928876a86e63f76238dbb5`.
- Static authoring/review only. No tests, lint, typecheck, build, D1 replay, Worker, HTTP/RPC, or Android verification was run. The verification hold remains active; skipped is not success.


## Canonical product identity readback gate — 2026-12-11

- Product creation previously treated a missing canonical-identity lookup as an optional identity and could continue creating a listing with a NULL canonical product reference even when brand and model were supplied.
- The creation path now requires an exact canonical-key readback after `INSERT OR IGNORE`; if the identity cannot be confirmed, product creation stops before listing or stock writes. The response now returns the persisted identity verification status rather than hard-coding `unverified`.
- Extended `tests/identity-and-product-d1-envelope-contract.test.ts` with the canonical-identity precondition.
- Source commit: `4295a612c57c0ea4272d07bcd4f1e7ee1a5fb2a8`; contract commit: `c4da62a92e06ab6d5d2dcea662693d81428bc6a1`.
- Static review only; no tests or runtime verification were executed.


## ISO 4217 bulk-approval source and event readback guards — 2026-12-11

- Static review found the owner bulk-approval path could derive withdrawal decisions from an unchecked current-registry read, and its post-write definition readback did not require a successful complete D1 read envelope.
- The path now fails before writing if the current registry read is unsuccessful or malformed, and fails after writing unless every imported currency's active definition can be read back.
- It now verifies the exact expected activation/supersession/withdrawal event IDs, rather than returning success based only on active definition rows.
- Extended `tests/iso4217-owner-bulk-approval-contract.test.ts` with the read-envelope and event-evidence requirements.
- Source commit: `43ff4dc03e2672c48dfc45737c3a87f5902495a6`; contract commit: `a62fdbb732fa726368509e117f0bd3fe1fecdaef`.
- Static review only. No tests, lint, typecheck, build, D1 replay, Worker, HTTP/RPC, or Android verification was run.


- Follow-up: the bulk-approval response now also requires successful final summary reads and a source/actor event count at least as large as the exact expected event-ID set. This prevents a successful approval response with missing summary evidence. Source commit: `1ff07136495ebb75fc3f4b648f2e2ebdfa8b2585`; contract commit: `9d39d02d7ad6de8d5897194ca11d07a8beeca6d3`. Static only; no tests or runtime verification were run.


## API mutation result-envelope sweep — 2026-12-11

- Public message submission now validates the INSERT result and reconciles the exact persisted message before issuing a reference code.
- Merchant restock now requires the complete three-statement D1 result envelope, including the expected zero-change rollback sentinel, before reporting a new restock. Existing idempotency readback remains the recovery path for a competing request or uncertain acknowledgement.
- Notification-read mutation now validates the UPDATE envelope and, on uncertainty, confirms the notification is read and belongs to the authenticated actor before returning success.
- The owner-only project-share exception mutation now validates both audit/settings batch results and requires exact actor/action/version/idempotency/reason audit readback alongside the persisted policy version.
- Added `tests/api-write-result-envelope-contract.test.ts` for these four mutation contracts.
- Source commits: public message `04e0fec4150c47e62e539868acc6a00f28f13ff6`; restock `b9cc7b7304b0f89e4174c6a0c73f2eded7c8c02f`; owner policy `3f002ada2a8f413b1f700f7b78476e851a1749fe`, `7ae1859cd2a86012b62bb3b57add74b4b381909f`; notification `b112be1b01c5be79e18f757e332feb2151b9d0ac`; contract `3df90173887f988c27b47df7eac8f16195b1239e`.
- Static authoring/review only. No tests, lint, typecheck, build, D1 replay, Worker, HTTP/RPC, or Android verification was run.


## Stockout route mutation batch-envelope hardening — 2026-12-11

- Stockout referral creation now validates the complete D1 result envelope: route row, both recipient notifications, route status transition, optional final-attempt listing hide, and the zero-row commit sentinel. Envelope mismatch enters the existing idempotent readback/reconciliation path rather than returning a success or an unreconciled false result.
- Route-journey creation now validates the session insert, every ordered hop insert, the resolved event, and the zero-row fail-closed sentinel. Uncertain/malformed results are reconciled against the persisted resolved session, terminal hop, resolved event, and exact hop count.
- Route-journey hop append now validates the hop insert and its zero-row sentinel, with the existing exact idempotency-key readback retained for acknowledgement uncertainty.
- Added `tests/stockout-route-d1-result-envelope-contract.test.ts` for all three route mutation envelopes.
- Source commit: `0695b3f9a5f83c80bb94394b5e590efc7a77aaca`; contract commit: `723009fb79ca25d9331afed015d63f38de6ecf70`.
- Static review only. No tests, lint, typecheck, build, D1 replay, Worker, HTTP/RPC, or Android verification was run.


- Owner-policy replay follow-up: the uncertain/malformed batch acknowledgement recovery branch now confirms that the persisted policy setting still matches the replayed audit event's exact version before returning replay success. Added a corresponding contract assertion. Source commit: `671b6f24ec8847ba4bd0c819f3717e309a4341da`; contract commit: `f60714778f42c05840c168f23461396c5b38f0ea`. Static only; no tests or runtime verification were run.

## Guest fulfillment must require verified claim at the D1 boundary — 2026-12-11
Static review found that the API had begun rejecting unclaimed guest orders, but the database still allowed a direct pending-vault insert or a legacy commission-allocation insert for an order whose `customer_user_id` was NULL. Migration 0322 also accepted either a legacy allocation or a pending vault as the fulfillment anchor, so an alternate/legacy write path could bypass the API-only claim check.

- The approved guest-checkout policy remains: checkout as guest is allowed; fulfillment and commission processing require the later one-time verified claim to bind the immutable order to a customer account. The OTP delivery contract remains disabled until its provider receipt contract and protected secret are configured.
- `order-fulfillment.functions.ts` now rejects a NULL customer identity before activation, replay or financial writes, uses only the real claimed customer ID for Association and TAHAWY principal exclusion, and requires a non-null customer ancestry snapshot.
- Forward migration `0361_guest_fulfillment_requires_verified_claim.sql` adds D1 guards on direct fulfilled-order insertion, order fulfillment transition, pending-vault insertion and legacy allocation insertion. A pre-existing legacy allocation does not bypass the order transition guard.
- Added `tests/guest-order-fulfillment-claim-gate.sqlite.test.ts`; updated both V4 guest integration contracts; added all three effective-trigger assertions and the focused fixture to `scripts/test-d1-local.sh`.
- Source correction: `88076833b2c10733d10aad5cc2d0e585aa13c242`; customer ancestry non-null follow-up: `f9c55e26da1c945773636c5dca0bda784eca1524`; migration: `a36e356177ae8de818fa700259ce701b2442de4d`; SQLite contract: `8d32e5fd6e01d52d2c249c3f707b996618ec44ca`; D1 harness: `fd322244fdba837a0d967ae48ff354c4601689a9`.
- Static authoring/review only. No Bun test, D1 migration replay, lint, typecheck, build, Worker, HTTP/RPC or Android verification was run. All verification holds remain active; skipped Actions are not passes.


## CI failure-contract reconciliation — 2026-12-13

- Reconciled the order acceptance/cancellation helper fixture with the current security boundary: test requests now supply a deterministic documentation-range client IP, and the in-memory D1 adapter answers the rate-limit cleanup, increment, and read statements. Production IP requirements and rate ceilings are unchanged.
- Corrected the guest/customer V3 evidence fixture to use the accepted-preflight, order-bound customer ancestry provenance recognized by the evidence validator.
- Updated the fulfilled-order replay contract to include the preceding v5 pending-vault fail-closed guard instead of slicing from the later legacy replay reader. The production v5 guard remains unchanged.
- Updated the fulfillment replay throttle contract to distinguish the completed-order replay quota from the new accepted-order attempt limiter; the latter is expected before adjustment and vault reads.
- Aligned the owner restatement-preview contract with the existing predeclared previewId assignment, and aligned the fulfillment batch contract with the final atomic-batch success branch.
- Corrected the partial-cancellation SQLite fixture: migration 0135 makes all order events append-only, so ordinary events are verified as insertable rather than mutable.
- Isolated blank/whitespace idempotency-key and empty-attribution negative settlement cases against a second fulfilled allocation with its own full held referral reserve. This lets the intended source guard be reached rather than an earlier duplicate-settlement no-replacement guard. Earlier wrong-currency, order-mismatch, and direct-commit assertions remain strict.
- These are test/fixture/contract reconciliations. No production source, commission policy, stockout lifecycle, migration guard, payout behavior, or financial activation was changed in this checkpoint. Runtime verification has not yet been rerun on this head; prior failures remain unaccepted pending exact-head results.
- Parent checkpoint: 7a500a2fb028d9d150db1b6df48d7571774934ac.

## Partial-cancellation Worker transport and D1 coverage — 2026-12-13

- Added `partiallyCancelOrder` to the generated server/client transport contract target list, so the built transport check must derive its server-function ID and prove that the client bundle references it.
- Added authenticated customer-owned partial-cancellation fixtures for ordinary success, same-key concurrency and an injected stock-restoration failure. The fixtures carry the current shared-payer order snapshot and exact TAHAWY payer snapshot.
- Extended the HTTP/RPC Worker harness to cover unauthenticated denial, cross-merchant denial, customer success, exact replay, changed-payload replay rejection, concurrent same-key convergence, immutable original order quantity/gross, exactly-once stock restoration, append-only adjustment/event evidence, minor-unit commission conservation, exact TAHAWY payer conservation and D1 batch rollback after an injected stock update failure.
- Commits: transport target `f6b3331d54176551cddefa35dddc573c578c85a7`; fixture seed `001b1c5b1873e6f5fbc0842fa4cde5bf19757721`; Worker scenarios `b08c39b633eacf4e286cb2814b48ff75dd377dfe`; exact TAHAWY conservation assertion `10aa86c50fd62fc578904335662fb614dbb8df8f`.
- Static review only. The HTTP/RPC script, transport build check, D1 migration replay, tests, lint, typecheck and build have not been run. Verification holds remain active; no result is being reported as passed.

- Follow-up UI defect found during cross-layer review: the merchant dashboard previously cleared its partial-cancellation idempotency key before refreshing the order projection. If refresh failed after a committed cancellation, retry could generate a new key. The dashboard now retains the key until refresh completes; `tests/partial-order-cancellation.test.ts` asserts this ordering. Source commit `f17e49e7a57f1efb7da90833ce22e5d526a7e8e5`; contract commit `fd6bb4a2fcbf43bfec5feee62525c34f2cbc834a`. Static only; no test was run.

- Customer account follow-up: the account screen previously cleared the cancellation key and displayed success even when the post-mutation order-detail readback returned `ok: false`. It now retains the key and reports an unconfirmed readback until the refreshed order detail succeeds. The partial-cancellation contract test now guards both customer and merchant UI key-retention ordering. Source commit `bf468ba4b54a30312b75737b750af1aefedbf394`; contract commit `f56585e3a76ca32bcdc7df635ffbd8196b74f7e8`. Static only; no tests were run.

- Dashboard readback hardening follow-up: `refresh()` previously swallowed its read failure and returned `undefined`, so merely awaiting it could not prove that the order projection was refreshed. It now returns an explicit success boolean, and fails the readback on dashboard read errors or a missing/non-merchant session; the cancellation handler retains its idempotency key unless that result is true. Source commits `b636a1060ae0e5710b817280636c1933babe6a08` and `1d67c54d3c3e070714013f57812af8bc3eb362c3`; contract commit `180aab5bc65e5a7a59273e51c1ee7937fc0479c8`. Static only; no tests or build were run.

- Readback semantics were tightened once more after inspecting the dashboard loader: it previously swallowed `getMerchantDashboard()` failures and returned no status. The loader now returns an explicit boolean and treats a missing or non-merchant session as an unsuccessful readback; the partial-cancellation handler clears its key only on `true`. Source commits `b636a1060ae0e5710b817280636c1933babe6a08` and `1d67c54d3c3e070714013f57812af8bc3eb362c3`; contract commit `180aab5bc65e5a7a59273e51c1ee7937fc0479c8`. Static review only.

- Added a pre-Worker D1 fixture preflight for all three partial-cancellation scenarios. It now refuses to start the HTTP/RPC worker unless each fixture has the authenticated customer principal, exact current minor-unit and TAHAWY payer snapshots, and the expected pre-reserved stock. Commit `ab3cd69d7fd35df6357e834ee0ada4915192f0a1`. Static only; no tests were run.

- Added an HTTP/RPC boundary case proving that a partial-cancellation request equal to the entire remaining quantity is rejected without changing stock, adjustment rows or events. Commit `a0aeecabbf9254d46e99e3ba7ed6ff8e55fffa9a`. Static only; the Worker script remains unexecuted pending completion of the review hold.

- The partial-cancellation UI contract now also asserts that the merchant dashboard refresh API exposes an explicit `Promise<boolean>` result, so the handler cannot regress to treating a swallowed read failure as a successful readback. Contract commit `1eb6e9c33fc348f19e15b96e651b6af350d53fc0`. Static only.

- Added a cross-actor replay boundary to the HTTP/RPC suite: after a customer commits a partial cancellation, a different authenticated merchant attempts to reuse the same key and payload; the request must be denied, and the subsequent D1 evidence check must still show one stock restoration, one adjustment and one event. Commit `eda00b60279fc2b75e757377b27317783b88bc62`. Static only; no tests run.

## Replacement-listing restock HTTP/RPC coverage — 2026-12-13

- Extended the Worker HTTP/RPC harness beyond migration-only coverage for terminal stockout recovery: it creates a distinct listing for the same verified canonical identity, restocks it through the authenticated merchant endpoint, and checks the exact new_listing_stock event closes the prior episode while the terminal origin remains paused and deleted.
- Added concurrent exact retries, exact replay, changed-payload replay rejection, and denial of restock against the permanently retired origin listing.
- Test-harness commits: 2467a4e737a76f88fca4e25c903f5392140cade1, 45c0ea9b816c1ac38f4c70a6499a99b0aeb4f7f5.
- Static review only. HTTP/RPC, D1 replay, test, lint, typecheck and build execution remain unverified on this head; skipped workflows are not passes.

## Terminal stockout hide deferral across HTTP/RPC order lifecycle — 2026-12-13

- Extended the independent merchant-F stockout chain to replenish its origin through the real restock RPC, reserve the final unit through authenticated customer checkout, and prove the third referral attempt is rejected while the order remains pending. The D1 assertion requires the original two routes only, no third-route notifications, an active zero-stock origin, and an open second stockout episode.
- The same order is then accepted and fulfilled through the merchant Worker RPC. Two concurrent requests with the exact third-route key must converge on one terminal route, persist both notifications, and retire the origin; the final assertion also requires the order to be fulfilled and no pending/accepted origin orders to remain.
- HTTP/RPC harness commits: 11b05bd3d2ecad4d4bbbd6f1d659a399d1d1e250, ef6566c37ce8565cc4c79760180c33579918d806, c989312dd24dcafc65b8d2d69a2a97a14b418dd2.
- Static review only. The HTTP/RPC harness, D1 replay, tests, lint, typecheck and build have not been executed on this head.

## Pending-order protection for terminal stockout hide — 2026-12-13

- Extended the Worker HTTP/RPC scenario for the third referral attempt: replenish the origin, place a real customer order against its last unit, verify the third attempt is rejected while pending, cancel through the merchant RPC, replay the cancellation and verify the reserved unit is restored exactly once with one durable cancellation event, place a second order against that restored unit, verify the guard again while pending and after acceptance, then fulfill through the merchant RPC and retry the same third-attempt idempotency key concurrently.
- The migration contract also proves a cancelled order no longer blocks terminal hide once the restored stock has been consumed again; the final D1 assertion verifies one terminal route, two recipient notifications, a paused/deleted zero-stock origin, and no remaining pending/accepted orders; exact terminal replay must not duplicate records.
- This is source-level test coverage only until the Worker HTTP/RPC harness and its D1 fixtures are executed successfully.

## Partial-cancellation HTTP/RPC rate-limit boundary — 2026-12-14

- Added a real Worker RPC boundary scenario to `scripts/test-http-rpc-security.mjs` using an isolated authenticated customer/IP pair.
- The scenario requires attempts 1–20 to reach the ownership-scoped order lookup, attempt 21 to be rejected by the partial-cancellation limiter, and zero adjustment or `partially_cancelled` event evidence for the deliberately missing order.
- This closes a transport-level coverage omission for the endpoint's existing 20-attempt ceiling; production limiter policy and behavior were not changed.
- Commit: `f96cd2918f9ba6f4e013e16c13d19ce747f6e7a3`.
- Static review only. The HTTP/RPC harness remains unexecuted; no test pass is claimed. Keep verification held until the consolidated source/fixture review is complete.


## Partial-cancellation replay after limiter exhaustion — 2026-12-14

- Extended the real Worker HTTP/RPC limiter scenario to replay an already committed customer partial cancellation after the same actor/IP bucket has reached attempt 21 and been denied.
- The replay must still return the previously committed result, proving that the idempotency recovery path remains ahead of new-attempt throttling and does not require the user to generate a new key after an uncertain acknowledgement.
- Added a source-contract assertion that binds the post-limit replay to the same authenticated customer, exact committed payload, and isolated limiter IP.
- Commits: `f5efd1ad792f17bb1645d376e4e8117057ee39c5` (Worker scenario) and `357f77842f5b1bb71ddece2375d0a4f38658dea7` (source contract).
- Static review only. No Bun test or HTTP/RPC Worker execution was run; verification workflows remain held and skipped is not a pass.


- Follow-up fixture isolation: the Worker scenario now asserts that its actor/IP limiter bucket starts at zero, persists exactly 21 attempts after the 20 allowed lookups and one denial, and remains at 21 after the committed replay. This prevents prior fixture traffic from silently changing the boundary and proves replay does not consume a new attempt. Commits: `680b6704dce882f891412707c0f5d31016dc0777` (Worker fixture) and `c35711739145548842cf0d7040e6e56df82686d3` (source contract). Static only; no runtime verification.


## Stockout route-to-episode migration acceptance coverage — 2026-12-14

- Static review of migrations 0390 and 0391 found that the D1 acceptance harness inventoried the older journey/session guards but did not require the new exact route-to-episode identity trigger family or the explicit episode-opening timestamp definition.
- Extended `scripts/test-d1-local.sh` to require the route identity immutability and insert guards, episode-bound session/hop/order-intent/status/terminal-hide guards, episode update guard, and explicit `opened_at` assignment in the depletion trigger.
- Added a full-migration SQLite contract in `tests/merchant-product-stockout-episodes-migration.test.ts` to assert the installed trigger definitions retain those bindings.
- This is acceptance-harness and regression-contract hardening only; no stockout business rule or production migration was changed. No tests, D1 replay, HTTP/RPC, lint, typecheck, build, or Android run was started. Verification remains held; skipped is not success.
- Commits: `9c3b1fd666f805f9ed3d618ecc278dfbc3b790e9` (initial D1 inventory), `12cc4f62aca5b142a21517b61c7d82cb946873ef`, `e685dda4cd005f5f0e8c926302f824be5f2e689f`, `8621c9bbd90a956ae0589de0d4cfa7ba3503c26f` (D1 harness corrections), and the associated SQLite contract update.


## Horizontal eligibility — closed route episode boundary — 2026-12-14

**WITHDRAWN / SUPERSEDED — 2026-12-18.** The conclusion below incorrectly cleared the horizontal entitlement cursor when a route's episode closed. Owner clarification in Issue #242 (2026-12-12 09:35 UTC) explicitly requires a pending order created from episode 1 to remain bound to episode 1 through fulfillment/settlement after episode 1 closes, even if episode 2 is open. The bullets below document the intermediate mistaken interpretation only; they are not current policy. See the corrected 2026-12-18 entry at the end of this file.

- Reviewed the route-owned horizontal eligibility cursor across the evidence resolver, pending-vault writer, permanent decision writer, and migrations 0386/0391. The active entitlement cursor is taken only from the exact episode captured by the route while that episode remains open. A closed route episode is evaluated against current in-stock status with no episode cursor; the resolver does not borrow a newer open episode for the same merchant/product. This matches the approved reset-on-verified-restock model and preserves cycle boundaries.
- Added two regression cases to the existing `tests/horizontal-referral-eligibility.test.ts`: a closed route whose merchant has exhausted stock must fail closed rather than borrow a later episode; a closed route with replenished stock is evaluated as in-stock and remains unbound to another episode. Added an explanatory source comment to `horizontal-referral-eligibility-evidence.ts`.
- Source/test commits: `324c55e14f00b1b7b0b31d098b3c3137f9d7e7fb` (resolver boundary comment), `e1a5a238c1be4affceeb465642708311fd93bec4` (new regression cases), `4fb5965437fe36ee2989b2ea97d56e35a003c280` (test imports), `63c94411a7d8017796df35eab8dc79433534d5a7` (typed mock boundary).
- These cases are authored but not executed. No Bun, SQLite, D1, Worker, HTTP/RPC, build, lint, typecheck, or CI workflow was run. Verification remains held; skipped is not a pass.


## Exact stockout episode listing-lock scope — 2026-12-14

- Static reconciliation found that the origin listing database locks and `hasOpenOriginStockoutRoute` API preflight joined routes to any open merchant/canonical episode, rather than the exact `stockout_episode_id` captured by that route. After a verified restock closed episode 1 and a later depletion opened episode 2, a route from episode 1 could therefore keep the listing locked during episode 2. This contradicted the existing acceptance contract that explicit closure lifts the old episode's lock and the exact route-to-episode model introduced in migration 0390.
- Added forward migration `0392_scope_origin_listing_lock_to_route_episode.sql` to replace both database locks. A route now locks only its own open episode; an unbound legacy route remains conservative and locks while any matching episode is open. Updated the product API preflight to use the identical predicate.
- Added SQLite regressions proving (a) a known closed historical route does not lock a later open episode and (b) an unbound legacy route still fails closed. Extended `scripts/test-d1-local.sh` to require both installed trigger definitions and their exact-episode/null-legacy clauses.
- Commits: `4b9206d8e9ba6ae6b2843f097ba7bd7429056d8d` (migration), `4836741e22a9081bee0a33a3baf0d6708732e247` (API), `ae5ecad418fce9fd779142c102065b1cdfc7bada` (SQLite regression), `ff28922258dc90bb0d2a63b91ac719a2bc772585` (D1 gate).
- No migration replay, SQLite/Bun tests, D1 smoke, Worker, HTTP/RPC, build, lint, typecheck, or CI job was run. Verification remains held; authored coverage is not a pass.


- Follow-up to the 0392 lock correction: error text now explicitly covers unresolved/unbound legacy routes, not only a known exact episode. The SQLite expectation was aligned. Commits: `3e7824902f6c67aeadb2251f5f280196b2b79d57` (migration message) and `a99f179c0a72a6f533e20bd804f54bd90afe31d8`, `1cffe89e0dfebcabd56f54519b30ea4593c0b29b` (test expectations). No runtime test was run.


## Stockout route creation — different-key sequence race — 2026-12-14

- Added a Worker HTTP/RPC concurrency scenario for merchant F's independent stockout origin. Two requests with distinct UUID idempotency keys and different receiving merchants now race for the same second route attempt. The harness requires exactly one successful response and one safe rejection, then queries D1 to require exactly one attempt-2 route, one committed candidate idempotency key, exactly two recipient notifications for the winner, zero route rows and zero notification rows for the loser, and the exact winning receiver.
- The later third-attempt scenario now selects the other unused receiver dynamically, preserving the per-origin no-repeat receiver rule regardless of which concurrent request wins. Existing pending/accepted-order terminal-hide deferral, cancellation stock-restoration, fulfillment, same-key final retry, and exact replay scenarios remain in the sequence.
- This exercises migration 0109's independent database sequence/recipient guard through the real Worker RPC path. Authored source checkpoints: `2452677d1427f898c5dc7f96851cdf96fc433791` (different-key race and dynamic receiver), `a95746da19b2bd99f77cdad9f206c6bab1014b40` (explicit loser notification absence and winner receiver assertions).
- No HTTP/RPC Worker, D1, Bun, migration, SQLite, build, lint, typecheck, CI, or Android test was run. The scenario remains NOT VERIFIED and all verification holds remain active.


## Route-sequence coverage correction — 2026-12-14

- Supersedes the immediately preceding proposed different-key concurrent route-creation scenario. The two RPC requests could be serialized before the second request's attempt-count read; in that valid interleaving the calls are attempt 2 and attempt 3, not two competitors for attempt 2. Requiring exactly one winner without an explicit synchronization barrier would therefore make the harness nondeterministic and could incorrectly treat a valid third attempt as a defect.
- Removed that nondeterministic scenario and restored the existing sequential HTTP/RPC attempt-2/attempt-3 flow. Replaced its static contract with deterministic assertions for migration 0109's contiguous per-origin sequence and receiving-merchant non-reuse guards, the API's matching attempt calculation and limit of three, and the Worker harness's sequential second/third route evidence.
- Commits: `d302674978a2227729c0c89eb4d6adf4a711a959` (restore deterministic Worker harness) and `6e6d5c516dcd87c5956f35001a1987ee467801e5` (deterministic source contract).
- No test was run. Do not interpret the discarded concurrent experiment as current coverage; current route coverage is the sequential Worker RPC flow plus deterministic source contract.


## 2026-12-14 — HTTP/RPC and stockout migration failure reconciliation

**PARTIALLY WITHDRAWN — 2026-12-18.** The fixture notification-order correction and stale error-message reconciliation remain historical work. The route-table rebuild, episode-scoped attempt sequence/receiver guards, and API reset-by-episode described below were based on the withdrawn assumption later closed by Issue #242. Do not treat those bullets as authorization or current behavior: attempts remain lifetime-per-listing, and current migration 0394 only reasserts guards in place.

- Inspected the exact source-workflow log for commit `071672adc2510c6be5b7a229374dff03fa8e1be3` (run `49338834938`): 2,540 passed and 4 failed. The four failures were: 0390's legacy fixture inserted attempt 2 before durably notifying attempt 1; two stale error-message expectations in the 0362/0363 origin-listing guards; and the 0372 replacement guard blocking attempt 1 in a later episode.
- Corrected the 0390 fixture to call the durable notification helper for the predecessor route before inserting attempt 2. Aligned 0393's denial message with the existing stable listing-lock contract.
- Added forward migration 0394 to rebuild the route table with uniqueness on `(original_product_id, stockout_episode_id, attempt_no)`, scope sequence and prior-notification guards to the exact episode, and scope REPLACE rejection to the exact episode. Updated the route-creation API to count attempts by both original listing and open episode. Historical rows and child-ledger foreign keys are retained and checked during the rebuild.
- Added focused regression assertions for the new schema and all three episode-scoped guards, and added matching D1 smoke-harness assertions. The previous CI result is the baseline only; no verification pass is claimed for these corrections until the exact new head completes the relevant gates.
- D1 migration replay, HTTP/RPC Worker execution, full suite, Android, and build remain pending. Do not merge or deploy based on the earlier 2,540/4 baseline.


## 2026-12-15 — migration 0396 D1 acceptance inventory gap

- Migration 0396 replaces the monolithic partial-cancellation TAHAWY payer predicate with seven bounded triggers to avoid SQLite expression-tree depth failures.
- Static review found that `scripts/test-d1-local.sh` required only the primary payer trigger and did not require the six companion triggers. A partial or incomplete application of 0396 could therefore evade the D1 smoke inventory.
- Updated both effective-schema trigger inventories to require all seven trigger names. Added a regression contract in `tests/partial-order-cancellation.test.ts` that checks the seven migration definitions, their key payer/required-field/canonical-integer/sequence/legacy-absence predicates, and their presence in the D1 harness.
- Commits: `8ab0f7b3fdedffb0c7aa21c785fd3acf1c7b662d` (D1 inventory) and `e6d70fe3c61bbb9693b68bd39626375d02053311` (regression contract).
- Static review only. No Bun test, D1 replay, HTTP/RPC Worker, lint, typecheck, build, or Android verification was run. The explicit verification hold remains active; skipped jobs and source assertions are not runtime acceptance.


- Follow-up strengthening: the D1 harness now reads the installed SQL body for each of the seven 0396 triggers and requires its specific payer identity, required-field, canonical-integer, sequence-continuity, or legacy-absence predicate. The regression contract also locks those seven SQL fragments into the harness. Commits: `76916082f19be644b660ac6861b5c05bebfb6ca0` (effective SQL checks) and `59d29e3956fec31fe90f1056359fcc24334ff5f5` (contract assertions). Static review only; runtime verification remains held.


## 2026-12-18 — correction: lifetime route attempts and episode-bound horizontal entitlements

- **Correction:** the preceding stockout-candidate note was based on an incorrect assumption and is withdrawn. Issue #242 is the controlling owner-approved policy.
- Referral attempts are numbered 1–3 across the lifetime of each original product listing. The receiving merchant cannot be reused anywhere in that listing's route history. A verified restock closes a stockout episode but does not reset either route-attempt rule. A genuinely new product listing has its own independent attempt history.
- Horizontal referral entitlements are a separate counter, scoped to the merchant, exact canonical product, and the immutable stockout episode captured by that route. A verified restock opens a later episode with a fresh horizontal allowance. A pending order that was created from an earlier route remains bound to that earlier episode through fulfillment and settlement, even if the earlier episode has since closed. It must never borrow the newer episode's counter.
- Restored the route-creation API and candidate enumeration to count route attempts by `original_product_id` only. The receiving-merchant no-repeat rule remains lifetime-per-listing. The route row's `stockout_episode_id` remains immutable provenance for journey and horizontal entitlement evidence.
- Replaced migration 0394's route-table rebuild and episode-scoped attempt constraints with in-place trigger reassertion. The original lifetime sequence/recipient guards from migrations 0109, 0113, and 0372 remain authoritative. Horizontal decision guards now retain the exact route episode after closure; route/session/order-creation gates still require an open episode when a new journey/order is started.
- Added or corrected source contracts, a SQLite candidate-query regression, horizontal eligibility regressions for closed historical episodes, and D1 SQL-body checks. These changes are **authored only and have not been executed**.
- GitHub Actions had zero in-progress runs at the last direct check. Older source runs `50259575943` and `50259570137` ended `cancelled`; D1 run `50261977790` ended `skipped`. Neither state represents a passing test.
- No Bun, SQLite, D1 migration replay, HTTP/RPC Worker, build, lint, typecheck, Android, or CircleCI test was run during this review. The verification workflows remain held. CircleCI's required `ci/circleci: build-and-test/verify` context remains an approval gate; PR #238 must remain Draft and unmerged until the owner authorizes execution and all required verification passes.



## 2026-12-18 — 0395/0396 migration consistency review

- Corrected migration 0395's header: it reasserts route-eligibility and terminal-hide triggers after 0394's in-place trigger refresh; 0394 does not rebuild the route ledger.
- Compared 0396's seven dropped/recreated bounded TAHAWY payer guards with the original 0353 definitions. The split preserves the exact-payer identity guard, required-field guard, three canonical-integer guards, sequence-continuity guard and legacy-absence guard.
- The separate 0353 cross-field payer conservation trigger and 0342 exact 1.25% gross-arithmetic trigger are retained; 0396 does not drop or replace them. Other 0353 parent identity, quantity/sequence, snapshotless state, commission-required and commission-math guards remain installed. The D1 smoke harness asserts all seven 0396 SQL-body predicates, the retained conservation/gross-arithmetic guards, and the related append-only indexes.
- This was static migration/source comparison only. No Bun/SQLite migration, D1, HTTP/RPC, build, lint, typecheck or Android check was executed. All workflow jobs remain held; skipped jobs are not passes.



## 2026-12-18 — repeated migration-prefix inventory

- Static inventory of the 114 numbered migration files found four repeated numeric prefixes: 0218, 0390, 0391, and 0392. File names are distinct.
- The paired 0390 files create different trigger sets (terminal listing lifecycle vs. route/episode binding); the paired 0391 files create different trigger sets (horizontal eligibility binding vs. explicit episode-open timestamp); the paired 0392 files create different trigger sets (commission ledger source projection vs. exact-episode listing locks). No trigger-name collision exists within those three pairs.
- The 0218 pair intentionally redefines one trigger: `0218_z_retire_oversized_agent_effect_attempt_context_guard.sql` drops and recreates `trg_agent_effect_attempt_context_guard` after the base 0218 file installs the earlier form. This is an explicit late retirement/simplification migration, not an accidental duplicate definition.
- Static inspection only; no migration was executed. The actual ordered migration replay remains part of the held D1 verification gate.



## 2026-12-18 — pending-vault cursor across closed route episodes

- Added `tests/pending-horizontal-eligibility-closed-episode.test.ts`. It extracts and executes the actual `trg_pending_horizontal_eligibility_insert_guard` from migration 0394 against a SQLite fixture with episode 1 closed and episode 2 open.
- The fixture exercises both ledgers: episode 1 already has a permanent entitlement and a pending entitlement; a later pending order created from the episode-1 route receives sequence 3 after episode 1 closes. A separate episode-2 route starts at sequence 1 without inheriting episode 1's cursor.
- Negative controls reject a decision that substitutes episode 2 for an episode-1 route and reject importing episode 1's consumed count into episode 2. The test also asserts that the pending guards in 0391 and 0394 bind to `route.stockout_episode_id` and do not require the historical episode to remain open.
- The test is authored only and has not been executed. It does not enable or dispatch a test workflow. The global verification hold remains unchanged.


## 2026-12-18 — route-creation lease aligned to lifetime attempt scope

- A source-only concurrency review found that migration 0399 originally keyed active creation leases by `(original_product_id, stockout_episode_id)`, while the approved route-attempt counter and receiver non-reuse rule are lifetime-scoped to `original_product_id`. If an earlier episode remained leased while a later episode opened, the composite key admitted a second concurrent lease for the same listing.
- Changed migration 0399 to enforce one lease per original product listing. The episode ID remains captured on the lease row as immutable request provenance, not as a second lease namespace. Expired-lease cleanup now deletes by original listing; release remains protected by the exact episode and unguessable lease token.
- Added source/SQLite contract coverage for cross-episode lease exclusion, lifetime-listing expiry cleanup, and the exact D1 schema/source predicates. No test, D1 replay, Worker, build, lint, typecheck, or Android verification was executed.
- Current verification hold remains active. No Actions run is in progress; skipped runs are not passes. PR #238 remains Draft/open/unmerged pending owner authorization and complete exact-head verification.


## 2026-12-18 — D1 harness project-root correction

- Static review of the new 0399 lease assertion found that it referenced `$ROOT`, but the harness already initializes `PROJECT_ROOT` and runs with `set -u`. The undefined variable would abort the D1 script before the assertion.
- Replaced the path with the existing `$PROJECT_ROOT` and extended the lease contract to require the initialized project-root declaration. No runtime or test command was run.
- All GitHub Actions verification jobs remain held; current Actions in-progress count is zero. CircleCI status is checked separately and is not treated as a passing result.


## 2026-12-18 — D1 route-attempt guard body coverage

- Extended the local D1 smoke harness beyond trigger-name/presence checks. It now verifies the contiguous lifetime sequence formula, lifetime receiving-merchant non-reuse, previous-attempt notification prerequisite, and append-only duplicate-attempt identity predicates in the effective installed trigger bodies.
- Added a source-contract regression requiring all six SQL fragments to remain in the D1 harness. This is authored source only; no SQLite/D1/Bun command was executed.


## 2026-12-18 — 0396 D1 effective-body verification gap closed

- Static audit found that the 0396 D1 section verified the seven replacement trigger names but did not actually assert their SQL bodies, despite the earlier execution note saying it did.
- Added a reusable effective-trigger-body assertion and checked all 15 canonical integer payer fields, the shared-payer identity equalities, required-field presence, contiguous sequence linkage, and legacy TAHAWY-field absence. Added a focused source-contract regression for those predicates.
- This strengthens the D1 verification harness only. It remains unexecuted; no SQLite/D1/Bun test was started.


## 2026-12-18 — authoritative guest stockout-route checkout policy

- Stockout-route purchases support guests as well as authenticated customers. An authenticated non-customer principal (merchant/owner) cannot impersonate a buyer on a routed purchase.
- Guest route orders persist with `customer_user_id=NULL`; migration 0361 and the fulfillment API prevent fulfillment and commission allocation until the one-time verified phone/email ownership claim binds the order to a customer account. A failed/unavailable claim does not silently grant fulfillment.
- The HTTP/RPC harness covers successful guest route order creation and reservation, the unclaimed fulfillment denial with no side effects, and cancellation/restoration. Live OTP delivery remains unavailable while the protected provider binding and HMAC pepper are absent.
- This supersedes earlier dated notes that rejected guest stockout-route checkout. No tests were run during this source/documentation review.


## 2026-12-18 — verification hold and stale queued workflow

- Current branch workflow jobs remain guarded with `if: false`; current-head verification check-runs are skipped. No GitHub Actions run is executing a job at the last check.
- A separate old run, `47900148105`, remains queued since 2026-12-07 on SHA `5dd89ee9ad4c0d4fa65debaf424990e7adad0588`. Its old `verify.yml` still contains enabled full-suite, D1, build, and HTTP/RPC steps. It has no job records yet, so it is not currently executing, but it must be cancelled before verification is re-enabled or the queue is considered clean.
- The newer current-head run `50273589226` completed with conclusion `skipped`; that is not a test pass. No test, build, lint, typecheck, migration replay, Worker, or Android command was started during this review.
- The GitHub connector available here is read-only for workflow runs. Browser cancellation was attempted but did not start because the TinyFish wallet balance was insufficient; manual cancellation in GitHub Actions or a funded browser session is required.


## 2026-12-18 — focused D1 stockout regression inventory completion

- The source-only review found that three newly authored stockout regressions were not invoked by the focused Bun suite inside `scripts/test-d1-local.sh`: lifetime-listing creation-lease exclusion/expiry, lifetime candidate attempt-cap behavior, and pending horizontal eligibility remaining bound to a closed historical route episode.
- Added all three test files to the focused D1 Bun command. Added source-contract assertions in `tests/stockout-route-creation-lease.test.ts` so the three entries remain required.
- Commits: `ed06b5fa87d6906943d76d3ccf64b5dac084c2fd` (D1 focused test inventory) and `84b1ab1a9ce197f3ae1f39cee838e735aee3ad60` (inventory regression contract).
- This closes a test-inventory omission only; it does not establish runtime correctness. No tests, D1 migration replay, Worker/HTTP-RPC run, build, lint, typecheck, or Android verification was executed. The verification hold remains active; skipped workflows are not passes.


## 2026-12-18 — focused D1 SQLite migration coverage reconciliation

- Continued the source-only audit of newly added PR tests and found five additional Bun SQLite regressions omitted from `scripts/test-d1-local.sh`: migration 0364's odd-minor-unit commission floor/floor activation rule; migration 0379's order/product snapshot REPLACE protection; migration 0373's partial-cancellation evidence REPLACE protection (with 0135 append-only event setup); migration 0308's V4 currency/TAHAWY pending persistence, rollback and replay protection; and migration 0384's account-identity REPLACE protection.
- Added those five tests and the already identified migration 0359 full-lifetime authority SQLite test to the focused D1 command. Added `tests/d1-focused-runner-inventory.test.ts`, which parses the actual `bun test` command block and requires these six tests plus the three stockout lifecycle tests to remain in its executable inventory.
- Implementation commits: `6f831d7d6cae8d206c776a6e323d6b3ec8f1da75` (0359 SQLite test inclusion), `8543c7155b50b24d03daa80da4bf00456589fab0` (0359 inventory contract), `9023c2ad8c7d5e3c8a5b884e0a86520038305fd3` (focused inventory contract), `4c6536b7849b609284c8b1d0cf388f3aa2ed5c84` (inventory parser correction), `eceb52e0d438ac64a1eba73c2c8080122b454624` (parser cleanup), and `d805b6d5a138c807eb4a69f1db48b86b2ee881c6` (five omitted SQLite tests added to runner).
- This is test-inventory/source work only. No Bun test command, local/remote D1 migration replay, Worker/HTTP-RPC, build, lint, typecheck, or Android check was executed. The new inventory contract is authored but unexecuted. The verification hold remains active; current-head GitHub checks are skipped, and CircleCI `ci/circleci: build-and-test/verify` remains pending. Skipped is not pass.


## 2026-12-18 — D1 SQLite inventory expansion and duplicate-guard cleanup

- A source scan of the 81 test files added in PR #238 found 13 further database-backed SQLite regressions absent from the focused D1 Bun command. Added coverage for migration 0359 full-lifetime approval authority; 0364 floor/floor commission activation; 0345/0346 immutable guest contact snapshots; 0309 canonical commission-ledger source digest; 0375/0377/0378 append-only pending, legacy-referral and core-financial ledgers; 0373 partial-cancellation evidence; 0379 order/product snapshots; 0383 product REPLACE prevention; 0384 user-account identity; 0308 V4 currency/TAHAWY atomic pending plans; and the terminal stockout-origin retirement lifecycle spanning 0362/0363/0366/0371/0376/0383/0385/0388/0390/0391.
- Added `tests/d1-focused-runner-inventory.test.ts` as an executable contract. It parses the actual `bun test` command block, requires these 13 cases plus the three stockout lifecycle regressions already added earlier and itself, and rejects duplicate trigger names inside the D1 harness's trigger-presence loops.
- Static inspection also found `trg_commission_pending_vault_quantity_adjustment_snapshot_guard` repeated in one pending-vault trigger-presence loop. Removed the redundant entry; no guard was added or removed from the database schema. The new inventory contract checks trigger-list uniqueness.
- Before any execution, source-level parsing confirmed 55 test paths in the focused Bun command, all 17 paths required by the inventory contract are present, and the 27 trigger-presence loops contain no duplicate names. This is static inspection, not a test result.
- Follow-up parser review found and corrected trailing-space normalization in the new inventory contract. The contract source is now normalized before set membership comparisons; it remains unexecuted.
- Commits: `fbb31eb7bfbd0e0f11a9da54acf6d55a139e452b`, `a3cc172fe65956e048bbdccf06b30dd58cfa6c27`, `9ca5a781920b2c4df336e8e9e56feb9b70c5774f`, `6276a4d8f43e474df6522097fd1af1d55cb2c8b6`, `2d89fdf4c058e3376aed2d74d24f0792755f46c1`, `8be20026617c12b1af6fd430ff108a9c59cd177d`, `45d46086bd13f8916910f697815d660e58a4b25f`, `4791008f470f5ddcefe8342e41c598f186db2483`, and `eb989da07b1e9a18ebcc05d04a8f9ab081bce5bd`.
- No Bun tests, shell execution, Wrangler/D1 migration replay, Worker/HTTP-RPC, build, lint, typecheck, backup/restore, or Android verification was executed. The verification hold remains active; skipped GitHub checks and pending CircleCI are not passes.


## 2026-12-18 — migration inventory and open stockout REPLACE guard reconciliation

- Recounted the checked-in `migrations/` directory at this exact source checkpoint: 387 numbered `*.sql` files, 375 distinct four-digit prefixes, and 11 repeated-prefix groups. The earlier current-state note saying 114 numbered files after 0399 was incorrect and is superseded by this inventory. The 24 unused numeric slots through 0399 are filename gaps, not permission to backfill or rename any potentially applied migration.
- Repeated-prefix groups are: 0116, 0117, 0118, 0119, 0122, 0123, 0218, 0268, 0390, 0391 and 0392. The 0390 pair affects terminal product lifecycle guards versus route/episode identity; the 0391 pair affects horizontal eligibility versus explicit episode timestamps; the 0392 pair affects canonical pending-ledger projections versus origin-listing episode locks. Source comparison found no duplicate trigger definitions between each of these three new same-prefix pairs. Preserve all filenames and ordering; no migration renaming or re-numbering was performed.
- Inspected the open-stockout product REPLACE boundary. Migration 0372 installs `trg_products_reject_replace_open_stockout_origin`; migrations 0373–0399 do not drop it. Later generic product REPLACE guards intentionally leave open-episode handling to this specialized trigger. The D1 harness already checked trigger presence; it now also verifies the effective SQL includes the product-ID match, merchant/canonical-product joins, and open-episode predicate.
- Extended `tests/stockout-origin-listing-lock.test.ts` to execute the exact specialized trigger SQL from 0372 and assert that `INSERT OR REPLACE` cannot replace the origin product while the stockout episode is open, with the original row preserved. The existing test file is already in the focused D1 command and is now required by the inventory contract.
- Static source parsing after this change found 55 focused Bun test paths, all 18 required regression paths present, and no duplicate names within the 27 D1 trigger-presence loops. This is source inspection only, not test execution.
- Commits: `3b79a8f0c6a56c15072e66a499c26eccc328695a` (open-episode REPLACE regression), `4861272cdf0b7f30164202e606176633229d188d` (inventory requirement), and `781bedccbbf8d7691e3aea75d0a206eff1e07d62` (effective D1 guard-body assertion).
- No Bun tests, shell execution, Wrangler/D1 migration replay, Worker/HTTP-RPC, build, lint, typecheck, backup/restore, or Android verification was executed. The verification hold remains active; skipped GitHub checks and pending CircleCI are not passes.


## 2026-12-18 — stockout route creation lease fencing correction

- Static review of migration 0399's 120-second listing-scoped lease found that `createStockoutReferral` claimed a lease before candidate/attempt preflight but the final `stockout_referral_routes` INSERT did not re-check that the request still owned the lease. A slow request could continue after expiry/reclamation and lose the mutual-exclusion guarantee even though its cleanup was token-scoped.
- The route INSERT is now an `INSERT ... SELECT` whose predicates require a live row for the same original product, the same captured stockout episode, the same lease token, and `expires_at>unixepoch()`. The check executes in the same D1 batch as route/notification writes. The handler also narrows and requires a non-null active lease before constructing the batch. This fences a stale request after a newer request has reclaimed the listing lease.
- Extended `tests/stockout-route-creation-lease.test.ts` to extract the actual SQL text from `createStockoutReferral`, prepare that SQL against SQLite fixtures, and prove that an expired token and a superseded token insert zero route rows while the current token inserts exactly one. The source contract also requires the matching listing/episode/token/expiry predicates and the active lease bindings. The existing D1 focused suite includes this test.
- Commits: `817fe7d7acc742a493b79efb7b2a5da9531a9608` (lease-fenced route INSERT), `674bbe9b9d039c9609db60c48991375c478f81e5` (explicit active-lease narrowing), and `dacf3ec8dcf34d189e29a3d71a42655627d54ef2` / `9c120e72720b2f36da72e6edfab5cf9d9420b707` (SQLite race regression and binding contract).
- Static source reconciliation confirmed 18 SQL placeholders match 18 bound arguments in the extracted route statement; the exact predicate is present, and the regression file remains in the 55-path focused D1 Bun command. This is not a test pass.
- No Bun tests, shell execution, Wrangler/D1 migration replay, Worker/HTTP-RPC, build, lint, typecheck, backup/restore, or Android verification was executed. The verification hold remains active; skipped GitHub checks and pending CircleCI are not passes.


## 2026-12-18 — same-origin POST endpoint count reconciliation

- Audited every `src/lib/api/*.functions.ts` file with the exact declaration matcher used by `tests/server-function-same-origin-contract.test.ts`. The current source contains 51 exported POST server functions, not 50.
- The source scan found a shared `requireSameOriginRequest()` guard in all 51 handlers, before the first identity, database, binding, or other sensitive operation detected by the contract's operation list. The test's hard-coded count of 50 was stale and would fail despite the source coverage being complete.
- Updated the contract count to 51. The test remains in the focused D1 test command; it has not been run.
- Commit: `a6d2c1a69b0c9fd8be40e9d311e2355c0873a275`.
- This is a source/test contract correction only. No Bun, D1, Worker/HTTP-RPC, build, lint, typecheck, backup/restore, or Android verification was executed. The verification hold remains active.


## 2026-12-18 — focused D1 security-contract inventory completion

- Added `tests/server-function-same-origin-contract.test.ts`, `tests/http-rpc-transport-coverage.test.ts`, and `tests/private-api-cache-contract.test.ts` to `scripts/test-d1-local.sh` and to `tests/d1-focused-runner-inventory.test.ts`. These cover same-origin ordering across all API POST handlers, built server/client RPC ID parity, and private GET cache headers.
- Static source parsing confirmed the same-origin contract expects the exact current count of 51 POST endpoints; all 51 expose the shared guard before sensitive operations. The focused D1 command contains 58 paths; all 21 required regression paths are present, no duplicate test paths exist, and no trigger-presence loop contains duplicate trigger names.
- Commits: `a6d2c1a69b0c9fd8be40e9d311e2355c0873a275` (same-origin count correction), `8fa1f0b7e25af98511473c83012d27631a339c77` (security contracts required in inventory), and `79c2179fa5c0a9ec3ec0b7871c635620f15d1466` (security contracts included in D1 command).
- Source inspection only. No test, D1, Worker/HTTP-RPC, build, lint, typecheck, backup/restore, or Android verification was executed. The verification hold remains active.

## Private POST response cache-boundary correction — 2026-12-18

- Static review enumerated all 50 exported POST server functions across src/lib/api/*.functions.ts and compared each handler with the shared setPrivateNoStore() response boundary and the existing Same-Origin guard.
- Found 21 private or user-submitted-data endpoints that had Same-Origin protection but did not set the private no-store response headers: stockout route creation/journey/candidate handlers; order placement and status mutation; partial cancellation; merchant restock; notification-read mutation; owner project-share exception; commission restatement preview; disabled reporting-conversion endpoint; public contact-message submission; product create/price-update/delete and owner product/currency approvals; and three TAHAWY choice/compensation operations.
- Added the shared setPrivateNoStore() guard to those handlers, importing the helper where needed. Added 21 explicit endpoint assertions to tests/private-api-cache-contract.test.ts. The public, stateless getGreeting example remains outside the private-data list; every scanned POST still has the shared Same-Origin guard.
- Source corrections were committed on the existing integration branch, with final code/test checkpoint 03fa5df7e04bea2bb7d679dd1cd79c9d44b8b856. The subsequent review found and fixed one missing setPrivateNoStore import in public-message.functions.ts before the final checkpoint.
- Static re-scan confirmed all 50 detected POST handlers retain Same-Origin checks and 49/50 now set private, no-store; the sole excluded getGreeting handler is a stateless example response. The cache-contract test now explicitly covers the 21 corrected handlers.
- No tests, lint, typecheck, build, D1 migration/replay, Worker/HTTP-RPC, or Android verification were run. These changes are authored but unexecuted. GitHub verify jobs remain skipped under the review hold; the required CircleCI approval context remains pending.
- PR #238 remains Draft/open/unmerged. No merge, deployment, production migration, publication, or financial activation is authorized.

## Private API cache-contract scanner repair — 2026-12-18

- Review of the cache-boundary contract found its dynamic GET scanner had doubled backslashes in its regular-expression literal and doubled backslashes in the handler-boundary string. The newly added POST scanner repeated the same escaping defect. Those patterns could fail to enumerate declarations or could slice a whole file instead of one handler.
- Corrected the GET and POST declaration regexes to use actual regex whitespace/parenthesis escapes and corrected both handler boundary lookups to use a newline separator. The POST contract now scans every exported POST handler and allows only the explicitly stateless example endpoint getGreeting to omit the private response-cache helper.
- Static evaluation using the corrected expressions found 50 POST handlers, with 49 of them setting private, no-store and only example.functions.ts:getGreeting excluded. A separate scan found 29 GET handlers using direct authenticated/owner/reviewer markers; all 29 set private, no-store. This was source parsing, not a test-suite execution.
- Contract scanner correction commit: 4dc1b914aad647e90a3a0ebc55093ac36e5611a2. Previous cache source/test checkpoint: 03fa5df7e04bea2bb7d679dd1cd79c9d44b8b856; latest docs commit will supersede these exact-head references.
- No Bun tests, lint, typecheck, build, D1 migration/replay, Worker/HTTP-RPC, or Android verification were run. PR #238 remains Draft/open/unmerged and verification remains held.

## Private POST rejection-response cache ordering — 2026-12-18

- The response-cache audit was extended from helper presence to execution order. When `requireSameOriginRequest()` throws, a cache helper placed after it is never reached; private denial responses could therefore miss the explicit no-store headers.
- Moved `setPrivateNoStore()` ahead of the Same-Origin guard in all 34 affected private POST handlers across the API modules. Endpoints that already had the correct order were preserved. The stateless `example.functions.ts:getGreeting` remains the only POST without a private cache directive.
- Strengthened `tests/private-api-cache-contract.test.ts`: its repository-wide POST scan now requires a Same-Origin guard on every POST and requires `setPrivateNoStore()` to appear before that guard for every private POST. The explicit 21-endpoint regression list remains.
- Static re-scan of the exact source head found 50 exported POST handlers; 49 private handlers now apply no-store before Same-Origin, and the sole excluded greeting example remains public/stateless. This is source parsing only; the contract has not been executed.
- Source ordering correction commits include `103741fa796057ce92a0b8525c81279e623feb61`, `eeca36a68bef12e05302c46bd0132401842d05e1`, `c5f7a47a685862d90140f1e03e166295f1280843`, `24e6283bafc57f324fe154c23f16d3eb34e9c6ed`, `bc3886bf78f19fb364588850d91838f0134d5d12`, `a44294f9675eaab9d7e688a1d815a28d3e4d47be`, `289883905aabfdba70168346164122f00754974f`, `74d61e194a7ac491e63e2e9242381f5f9b7042d7`, `b7ee6cbcb800635912b06ddd61134044ecd73ce7`, `c926389e0fc278c741ecf92a4f386f8a2eed8d42`, `f2f0d22a4a6de3da38d392531c028ef6a8dc040a`, `ead0fe5faca1c79910d1637c5e21252e845920a0`, `0d21bbc4c64596b1a214bc988a00ef2d3c01e102`, `9dacfb4a2bc91a0ef2c9b0f4f517ea7663a0bc69`, `3b4bd3c31a2da2b41ae9c46872e62e6105df7be1`, `54123e5423e6ec0da25b29ad23534061e2f2e462`, `36b147fdb714ec6eac4d73e869da1d9b20696106`, and contract commit `7acfec1fb8139085065cb67ade54119b274891a8`.
- No tests, lint, typecheck, build, D1 replay, Worker/HTTP-RPC, or Android verification were run. Exact PR head remains Draft/open/unmerged; verification is still intentionally held.

## Private POST no-store import and duplicate-call verification — 2026-12-18

- Re-read every exported POST handler after the ordering correction. Static checks confirmed no duplicated `setPrivateNoStore()` calls, no missing helper import in any source file that uses it, and no private POST handler without exactly one cache-boundary call. The public `getGreeting` example is the sole zero-call exception.
- The three source groups contained 24, 7, and 19 exported POST handlers respectively (50 total); the result is consistent across the current exact branch head. No runtime test was performed.
- Authorization source review also traced configured-owner gating and exact effect/reviewer-grant binding for human approval. No further source change was made in that review pass; corresponding tests remain unexecuted.

## Repository-wide API cache-contract expansion — 2026-12-18

- Enumerated all 25 files ending in `.functions.ts` under `src/lib/api` and statically extracted their exported server-function declarations with the corrected GET/POST patterns.
- The complete scan found 50 POST handlers. All 50 require the Same-Origin guard; 49 private/stateful handlers set `private, no-store` before that guard. The one explicit exception is `example.functions.ts:getGreeting`, a stateless example response that still requires Same-Origin.
- The full scan found 29 identity/owner/reviewer-bound GET handlers; all 29 set `private, no-store`. The dynamic GET contract was expanded to classify direct `canReadBudgetSurplus` calls and explicit `SWENETR_OWNER_USER_ID` / `SWENETR_ADMIN_USER_ID` binding references in addition to current-session and reviewer/owner helper calls.
- Static scan was split over all 25 API modules: POST counts were 28 + 11 + 11 = 50; private GET counts were 22 + 4 + 3 = 29. No missing or misordered private cache boundary was found. This is source parsing, not execution of Bun tests.
- Expanded GET-marker contract commit: `caa6fc1b662a18dc0728cadc9962dd83828a60ff`. Exact-head docs update follows. Tests, lint, typecheck, build, D1, Worker/HTTP-RPC, and Android verification remain unrun and held.

## Same-Origin POST inventory assertion correction — 2026-12-18

- The repository-wide API inventory was reconciled by explicit handler name across all 25 `*.functions.ts` files. The exact count is 50 exported POST declarations: 28 in the first ten modules, 11 in the next ten, and 11 in the final five.
- `tests/server-function-same-origin-contract.test.ts` still expected 51 declarations, which no longer matched the current repository. Updated the exact inventory assertion to 50. Its dynamic loop still checks every extracted handler for Same-Origin before auth, binding, rate-limit, or database operations.
- Test source correction commit: `209d363e15f398a1ba86dd3251d7949f30bd2c2c`. This corrects the contract's expected inventory count only; no test was executed.
- No Bun tests, lint, typecheck, build, D1, Worker/HTTP-RPC, or Android verification were run. The verification hold remains in force.

## HTTP/RPC fixture currency and identity preflight hardening — 2026-12-18

- Hardened `addApprovedCurrencySnapshotToProductInserts` in `scripts/test-http-rpc-security.mjs`: precision and currency-definition version columns must be supplied together exactly once; every explicit `VALUES` tuple must match its column count; every inserted currency value must be a three-letter uppercase ISO code; empty/unparseable tuple lists fail closed.
- Snapshot injection now resolves precision and version only through the active registry pointer joined to an `approved` immutable currency definition. Three-letter but unapproved/unknown codes are not silently accepted: the subqueries yield no approved snapshot and the D1 constraints remain responsible for rejecting the negative fixture.
- Static parser scan across all `INSERT INTO products/orders` statements in the HTTP/RPC harness found 85 currency-bearing inserts: 84 auto-enriched explicit-`VALUES` statements covering 93 tuples and one explicit statement already carrying both snapshot columns. No partial/duplicate snapshot columns, malformed tuple arities, invalid currency literals, or unsupported insert-select cases were found.
- Added contract assertions in `tests/http-rpc-transport-coverage.test.ts` for paired snapshot columns, tuple arity, strict currency syntax, approved-version joins, and fail-closed parser conditions. Added a fixture contract checking the nine authenticated fulfillment/legacy order IDs and the 13 authenticated stockout sale rows are verified before the corresponding D1 seed/Worker execution.
- Static fixture mapping also found no multi-row order insert that mixes current-policy rows with `rpc-order-legacy-*` rows, so the legacy enrichment skip cannot discard current-row snapshots in the current fixture source. All 13 stockout-sale tuples across four INSERT statements are covered by the pre-seed count and post-seed `13|13|13` state checks.
- Source/test commits: currency parser `0da3c7ef3500773a20b353d6b723e11f81b94647`, approved-registry query `bdfcd5968374230a2de32af24ab04862eb7d27c9`, currency contract `54f7a1de08e181e65cfac8ef1b4efbef101ddc1a` / `cf681b81d9357292746537f1ab4bce3685ed1765` / `c13c2b96b87bcbb184e6df1ee1cefe1e4d6ecb78`, fixture contract `0a2b118aa316aed933fbf43bfd92478f3913605c` with literal/boundary repair `3ecf2bd2e68a75095e0fd8289960ead3960bfe43`.
- Source parsing and fixture-text preflight inspection only. No Bun test, HTTP/RPC execution, D1 migration replay, Worker build, lint, typecheck, production build, or Android verification was run. All verification remains held; PR #238 remains Draft/open/unmerged.

## HTTP/RPC legacy decoder, response classification, and cleanup hardening — 2026-12-18

- Static inspection found the legacy Seroval envelope fallback used truthiness-like checks for `error`, so legacy envelopes with `error=null` or `error=false` could be classified as success; an error-only legacy envelope with `error=undefined` could also lose its thrown status because the branch only handled a present result key.
- Added `classifyLegacyServerFunctionEnvelope` and changed the legacy envelope path to detect `result` and `error` key presence independently. A present non-undefined falsey error (`null`, `false`, or `0`) now wins over a conflicting result; `error: undefined` with a result remains a success; an error-only envelope remains thrown even when its value is undefined. The harness's pre-Worker decoder self-check now covers these cases.
- Tightened HTTP/RPC result predicates: success now requires an integer 2xx status; rejection/controlled-business-denial requires a real integer 2xx–4xx response. Status 0, redirects, and 5xx transport/server failures cannot be presented as successful business outcomes or ordinary denials.
- Hardened Worker lifecycle cleanup. Spawn errors are captured and reported with the startup failure; a child with no PID is not signalled or waited on; proxy shutdown and Worker termination now run in nested `finally` blocks so a proxy-close failure cannot skip Worker termination, and D1 persistence cleanup runs after the stop attempt.
- Added source-contract coverage for legacy falsey/error-only envelopes, HTTP response status boundaries, Worker spawn failure capture, no-PID shutdown behavior, and outer cleanup ordering. Contract source was corrected after inspection so the finalizer selector points to the outer `finally` rather than the innermost cleanup block.
- Script changes: `ce57d5681af059522f82f49d47fa61b599a50a87` (legacy envelope handling), `030e64b64eb1369f309fee9e6b7d1124fd15ab43` (HTTP status classes), `a8ccc6d6e8b3d222a76695b2ad4068265b594ae7` (decoder/status self-checks), `19677623c7aa0125b689b7d7bfd92559aee8626a` (Worker lifecycle). Contract changes: `02f931f171635a0c704f5664ec3a824c27a4e75f`, `5ad629341de1df45d9ca27b959e660030c93862a`, and `e864d9de256d306f95da658d1c1c21f5586f952a`.
- Static source inspection only. No Bun tests, Worker execution, D1 migration replay, HTTP/RPC run, lint, typecheck, build, or Android verification was performed. Verification remains intentionally held; PR #238 remains Draft/open/unmerged.

## No-approval authorization schema/service mismatch — 2026-12-18

- Found a concrete D1 schema defect while tracing idempotent no-approval authorization: `authorize-no-approval-agent-effect.server.ts` selects `authorization.grant_id` and `authorization.policy_decision_id`, compares them on replay, and inserts both columns, but the original `agent_effect_no_approval_authorizations` table created in migration 0218 did not define either column. The 0245/0328/0334 forward guards did not add them. This would make the authorization SELECT/INSERT fail with missing-column errors.
- Added migration `0400_persist_no_approval_authorization_authority_snapshots.sql`: adds both columns with foreign keys, backfills existing immutable evidence from the exact referenced effect intent, temporarily drops only the immutable-update trigger for that backfill, restores immutability, and rejects new rows whose grant/policy snapshots are null or differ from the referenced effect.
- Added `tests/no-approval-authorization-authority-snapshot-migration.test.ts` covering backfill, immutable evidence, rejection of missing/mismatched snapshots, and service-query/source alignment. The existing 0334 guard suite remains unchanged.
- Migration commit: `3f736a7d817a42ac3f1628925c0118d8e66cbe8e`; regression-test commit: `a058efa4c5371354ab9a16512f69c80c3907dbfe`.
- No tests, lint, typecheck, build, D1 replay, Worker/HTTP-RPC, or Android verification were run. This is a source/migration correction awaiting full verification.

## Focused D1 runner coverage for authorization snapshot migration — 2026-12-18

- Added the new 0400 authorization snapshot migration regression to `scripts/test-d1-local.sh` and to `tests/d1-focused-runner-inventory.test.ts`, so the new migration test cannot silently remain outside the focused D1 regression command.
- Runner inclusion commit: `d21472cb75b6443dea73e9c9dd06828973e87a56`; inventory-contract commit: `bbee8b11ce3607c921e94feb1ecfca443455484f`.
- No tests were run; runner membership was checked by source inspection only.

## D1 smoke assertions for no-approval authority snapshot schema — 2026-12-18

- Extended the local D1 smoke phase to require both `grant_id` and `policy_decision_id` columns on `agent_effect_no_approval_authorizations` and to require the migration 0400 authority-snapshot insert guard in `sqlite_master`.
- Smoke assertion commit: `86110a00dd325196fdd02df84c7161a61b72d419`. The shell script was edited and source-inspected only; no D1 command or test was executed.

## Authorization snapshot foreign-key regression assertions — 2026-12-18

- Strengthened the 0400 migration regression to assert both new foreign-key relationships via `PRAGMA foreign_key_list` and to require an empty `PRAGMA foreign_key_check` after backfilling existing evidence.
- Regression assertion commit: `1d9d4ab3dd022c0e45ecf4b16a92cde3cb559bf8`. Not executed; source-only change.

## D1 smoke summary alignment — 2026-12-18

- Updated the focused D1 smoke comments and terminal PASS summary to explicitly include migration 0400's grant/policy snapshot columns and exact-effect insert guard. This is reporting/coverage-label alignment only; no command was run.
- Script update commit: `c9a56d093ac88072312870fcc28f139ffda267c2`.

## No-approval authorization live-scope revalidation — 2026-12-18

- Static review found that the no-approval authorization service's joined read proved the effect/task/mission and workload/agent relationships, but did not independently constrain the dispatch, lease, grant, capability, and policy rows to the same exact task/tenant/resource/operation tuple on every authorization and idempotent-replay read.
- Tightened the service query to require the exact dispatch→task/workload/grant/policy links, lease→task/dispatch/workload links, grant→workload/tenant/capability/resource/operation/version links, and policy→workload/grant/tenant/capability/resource/operation/version links. Existing database insert guards remain authoritative; the read now independently revalidates the same scope before returning authorization.
- Added a regression contract to tests/no-approval-authorization-authority-snapshot-migration.test.ts requiring each relationship predicate to remain in the service query.
- Code commit: 8d58315fed8d6067d315c7b9ed83ad2c98fc681c; contract commit: 40ad076d3808828c1d685f8ca58888d68eec476b.
- Both changed files were fetched again at exact contract commit; all required source predicates and test assertions were confirmed present. Static inspection only: no Bun test, migration replay, D1, Worker, HTTP/RPC, lint, typecheck, build, or Android verification was run. Exact-head CircleCI contexts remain pending; this is not a passing verification result.
