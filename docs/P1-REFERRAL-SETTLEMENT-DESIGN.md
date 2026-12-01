# P1 Referral Settlement — Design Gate

**Status:** Design required; payout remains disabled.  
**Scope:** Registration-tree 20%, transaction-referral 20%, combined 40% reserve, Budget Surplus, and stockout route evidence.  
**Non-goal:** This document does not authorize payouts, money movement, SWENETR issuance, or production deployment.

## Confirmed current behavior

1. Fulfillment creates one `commission_reserves` row with `bucket_key='referral'` for the combined 40% pool.
2. `referral_tree_rewards` and `transaction_referral_rewards` have separate 20% component caps and a shared aggregate cap.
3. Migrations `0103` and `0104` count both reward tables, referral reserves, and referral Budget Surplus toward the same aggregate pool. The current triggers do not exclude a reserve based on its status.
4. Reserve status transitions to `released` and `reversed` are fail-closed pending reviewed controls; reserve financial facts are immutable.
5. Consequently, a future implementation cannot insert reward rows alongside the existing full-size reserve. That would double-count the same pool. The guard must not be removed as a shortcut.

## Required settlement transaction contract

A reviewed settlement operation must atomically resolve the entire allocation's referral pool (or explicitly model component-level partial settlement with a separately conserved residual). It must have a unique idempotency key and immutable audit evidence. It must:

1. Verify the allocation is the expected v2 `commission-split-v2-50-20-20-10` version, the order is fulfilled, and the source reserve is the exact referral reserve for that allocation/order/currency.
2. Resolve registration ancestry from trusted `referral_tree_edges` rows using only verified edges; reject cycles, duplicate child edges, reversed/rejected/held links, and excessive depth. Do not infer registration ancestry from `orders.referral_code`.
3. Independently prove transaction-referral attribution from persisted, verified stockout/reroute evidence and eligible merchants. A text referral code or caller-supplied merchant ID is not proof.
4. Calculate the tree pool from `referral_tree_share_minor` only and the transaction pool from `transaction_referral_share_minor` only. Enforce each 20% cap plus the shared aggregate 40% cap. All arithmetic must remain safe-integer exact.
5. Create held reward rows with immutable ancestry/route snapshots and attribution evidence. If no beneficiary qualifies for a component, direct that component to the allowed referral Budget Surplus reason only after proving it is unearned. Allocate indivisible minor-unit remainders deterministically and account for every unit.
6. Reclassify/consume the reserve under a new reviewed database contract in the same atomic batch, so a unit is counted exactly once across active reserve, held rewards, and surplus. The operation must fail and roll back if any conditional insert/update affects zero rows or any expected row count/amount is not reconciled.
7. Keep all payout status changes blocked. This work only establishes held entitlements; payout requires a distinct later approval/reconciliation workflow with beneficiary authorization, reversals/compensation, audit, and idempotency.
8. Ensure duplicate requests return the prior result, competing requests cannot over-allocate, and failed/partial batches leave the original reserve and all ledger facts unchanged.

## Additional evidence gap found during route-schema review (2026-10-27)

The current `stockout_referral_routes` schema (migration `0108`) records the original/receiving products and merchants, canonical identity, attempt number, and notification/routing status. It has **no order ID, fulfilled-sale ID, or immutable link to a downstream order**. A route in `restock_notified` therefore proves that a matching product route was recorded and both merchants were notified; it does not prove that a buyer purchased the receiving product or that the sale fulfilled.

Consequences and guardrails:

- Do not create a transaction-referral reward from route existence, route count, a product match, or a caller-supplied order/merchant ID alone.
- Before any transaction-referral settlement, design a durable route-to-order evidence contract that links a specific receiving-product order to a specific route, verifies the order's merchant/product/canonical identity and fulfilled terminal state, and handles cancellations, returns, duplicate orders, and repeated route attempts.
- Preserve append-only route facts and immutable order snapshots. If the relationship needs a new table, prefer a dedicated evidence/link table with unique constraints and explicit reversal/compensation semantics rather than mutating historical route identity.
- Update the route-to-order contract, shared 40% reserve reclassification, payout gates, migration tests, and rollback tests as one reviewed design change. Do not add a reward writer or weaken conservation triggers before that contract is approved.

This is a confirmed schema-level blocker, not a test failure: no runtime test was run as part of this review.

### Proposed route-to-order evidence contract (design only; not migrated)

A future implementation should use two dedicated append-only relations rather than adding mutable attribution fields to historical route rows: one for the route selected when an order is created, and one for evidence that the same order later reached fulfilled state. A single row cannot truthfully represent both a pending intent and a completed sale without a mutable status field. Candidate minimum facts:

- Route-intent relation: stable intent ID, `route_id`, `order_id`, idempotency key, and immutable route/product/merchant identity snapshot captured when the pending order is created. Enforce one route intent per order and ensure the order is for that route's receiving product and merchant.\n- Fulfilled-evidence relation: stable evidence ID, `route_id`, `order_id`, `allocation_id`, evidence timestamp, and a canonical JSON snapshot of the verified checks; require a matching prior intent.
- A unique constraint on `order_id` so one order cannot be attributed to multiple stockout routes. Do not make `route_id` unique without an explicit business decision: one reroute may plausibly result in more than one independent customer order.
- Insert fulfilled evidence only after the order is `fulfilled`, the commission allocation exists for that same order, the order product equals the route's receiving product, the order merchant equals the route's receiving merchant, and the product canonical identity equals the route identity.
- Verify route state is `restock_notified` or `listing_hidden`; a bare `created` route is not sufficient evidence.
- Preserve a snapshot of the route/order/allocation identifiers and the exact eligibility rule version. The caller must not supply trusted merchant, product, allocation, fulfillment, or canonical identity facts without the database resolver independently matching them.
- Keep reversal/return handling in a separate append-only compensating evidence/ledger path; do not delete or rewrite a fulfilled-order evidence row. The eventual reward writer and reserve reclassification must share one transaction and idempotency contract.

Before implementing this candidate, review the cardinality and lifecycle against the approved transaction-referral policy and existing order/commission state machine. This section is a proposed design contract, not evidence that the table or runtime resolver exists.

## Required database invariants and regression cases

- Component totals never exceed the immutable tree or transaction 20% share.
- Rewards + active reserve + referral surplus equal the immutable aggregate 40% share exactly once.
- A released reserve is never counted both as an active reserve and as the replacement reward/surplus entries; historical reserve facts remain immutable.
- Every reward order/allocation/currency agrees, and beneficiaries differ from the child/referred-to party as required by the rule.
- No unverified or reversed ancestry/route can produce a reward.
- Test both write orders (reserve first and reward first), zero/one/multiple beneficiaries, odd minor units, duplicate idempotency keys, concurrency, conditional zero-row writes, failed audit writes, and rollback.
- Migration tests must run the full ordered chain on disposable SQLite/D1-compatible storage before any live integration is considered.

## Implementation sequence

1. Keep `src/lib/commerce/referral-ancestry.ts` as a pure, tested-in-source building block; do not treat it as wired into the server.
2. Add repository-level data resolvers for ancestry and route attribution with explicit trusted database row types.
3. Design the reserve reclassification schema and transition guards together with conservation-trigger changes and regression tests. Do not patch one trigger in isolation.
4. Implement one idempotent server settlement transaction for held entitlements and reconcile every amount.
5. Only after all evidence exists, separately design payout authorization and review.

## Evidence boundary

The ancestry resolver and its tests were committed to the active branch, but this environment did not execute Bun, SQLite migration tests, lint, typecheck, or CI. Treat all test cases as unexecuted until a real run result is attached.


### Integration sequence before any schema migration

The current `placeOrder` request accepts `productId` and a free-text `referralCode`, but no stockout route identifier. The fulfillment path allocates commission and reserves the full aggregate referral share before any route-specific evidence is resolved. Therefore the evidence table alone would be inert and would not fix attribution.

Implementation must be staged in this order:

1. Add an optional `stockoutRouteId` to the order request contract only if a user enters the receiving product through a route-aware flow. Keep ordinary orders unchanged; never infer a route from `referralCode`.
2. In the server transaction, resolve the route from the database and verify its status, receiving product, receiving merchant, canonical identity, and exact order product. Ignore any client-supplied merchant or fulfillment claim.
3. Insert the order and a separate immutable route-intent row atomically, with a unique order attribution and stable idempotency behavior. Because order creation starts at `pending`, do not insert fulfilled-sale evidence at this stage. Later, the fulfillment batch inserts a separate evidence row after the allocation and fulfilled transition are valid.
4. During the existing accepted-to-fulfilled batch, create fulfilled evidence only after the matching commission allocation and fulfilled status are present. A guard must reject evidence if any link or terminal state is absent. Keep cancellation and return/reversal as compensating records, never as destructive edits.
5. Only after route evidence and reserve consumption are part of the same atomic, retry-safe settlement design may the 20% transaction-referral pool be reclassified into held beneficiary rewards or Budget Surplus. Do not count the full referral reserve and new rewards simultaneously under the 40% conservation triggers.
6. Add migration-level tests for forged route IDs, mismatched receiver/product/merchant/canonical identity, pending or cancelled orders, duplicate order attribution, idempotent retries, missing audit rows, cancellation/return compensation, and rollback when any financial/audit write fails.

This sequence is a design gate. No route ID has been added to the API and no route evidence migration or reward writer has been implemented by this documentation change.


### Existing order-terminal guard interaction (2026-10-27)

The current schema rejects cancellation of an order once a commission allocation exists (`0012_allocated_order_cannot_be_cancelled.sql`). The proposed route evidence must preserve this invariant; it must not introduce a path that rewrites a fulfilled order to cancelled or deletes its evidence. If return/refund support is added later, it requires an explicit compensating financial event and its own state machine rather than reusing ordinary order cancellation. Route-intent rows must also be append-only and protected from deletion, while fulfilled-evidence inserts must be bound to the existing allocation and exact fulfilled order in the same atomic batch.


### Order-creation implementation gate: idempotency and stock reservation

Inspection of `placeOrder` confirms the idempotency replay comparison currently covers product, customer/contact/address, quantity, referral code, and authenticated customer ID, but there is no route identifier in the request. When route-aware orders are implemented, `stockoutRouteId` must be included in the idempotency equivalence check in both the initial replay and concurrent-race reconciliation; otherwise the same key could be replayed with a different route intent and incorrectly return success. A non-route request and a route-aware request using the same key must not be treated as equivalent.

The route must be resolved server-side before inventory mutation. For a route-aware order, require:
- the route exists and is in `restock_notified` or `listing_hidden` (not `created`);
- the selected product is exactly `receiving_product_id`, and its owner is exactly `receiving_merchant_id`;
- the route's canonical identity equals the order product's canonical identity, and that identity remains verified;
- the route identity snapshot is read from the database, not supplied by the client;
- the order, created event, and route-intent row commit atomically with the stock decrement sentinel.

The ordinary no-route order path must remain behaviorally unchanged. Add tests for route ID omitted/present across retries, a changed route under a reused idempotency key, route/product mismatch, original product supplied instead of receiver product, a route still in `created`, and a concurrent duplicate request. Do not implement referral reward writes in this stage.


### Implementation checkpoint — route intent and fulfilled-sale evidence (2026-10-27)

The first implementation slice now adds `migrations/0120_stockout_route_order_evidence.sql`, optional `stockoutRouteId` validation in `placeOrder`, route/product/merchant/canonical-identity checks before stock reservation, an append-only route-intent row in the same atomic order-creation batch, and fulfilled-sale evidence in the same fulfillment batch as the allocation and fulfilled status. The creation sentinel requires the intent when a route ID is supplied; the fulfillment sentinel requires evidence for any order with an intent. Initial and concurrent idempotency reconciliation compare the requested route ID with the persisted intent.

This checkpoint links route intent to completed-sale evidence only. It does **not** yet resolve the route-specific 20% transaction-referral beneficiaries or reclassify the held 40% referral reserve. The existing reserve remains held for review, payout remains disabled, and no referral reward is inferred from the evidence row alone. The new SQLite migration tests have been added but not executed in this environment; review migration application, all fixture assumptions, TypeScript checks, and the full Bun suite before calling this slice verified.


### Status reconciliation — route-intent implementation supersedes earlier gate text

The order-creation gate above records the pre-implementation state and is retained as design history. It is superseded for the specific route-ID integration items by the implementation checkpoint below: `placeOrder` now accepts `stockoutRouteId`, checks the persisted route and verified canonical identity before inventory mutation, and compares the route ID in both idempotency replay paths. This does not close the remaining runtime-verification or financial-settlement gates.

A migration regression test now also constructs a notified route, exact receiving-product order intent, matching commission allocation, and fulfilled order, then inserts the immutable fulfilled-evidence row. It asserts the evidence points to the exact route/order/allocation/intent and rejects update/delete attempts. This covers the schema-level evidence chain; it does not replace API integration tests or beneficiary-attribution and reserve-reclassification tests.


### Reserve reclassification database constraints confirmed by migration audit

The existing reserve is an immutable financial fact, not a mutable balance:

- `0015` requires reserve rows to start in `reserved` status.
- `0033` prevents changing a reserve's allocation or bucket; `0036` protects its ID; `0090` enforces exact safe-integer amount updates; and `0040` makes terminal `released`/`reversed` statuses immutable.
- `0029` explicitly blocks transition to `reversed` until a reviewed reversal workflow exists. The current guards do not provide an approved consume/release path.
- `0103` and `0104` currently sum the **gross amount of every referral reserve row**, regardless of status, alongside rewards and Budget Surplus. The fulfillment sentinel in `commerce.functions.ts` separately expects referral reserve + referral surplus to equal the allocation's aggregate referral share.

Therefore the settlement implementation must not reduce the original reserve amount, relabel it, or mark it terminal as a shortcut. A new append-only, idempotent reclassification/consumption ledger and a coordinated additive migration are required. That migration must update the shared-pool triggers **and** the fulfillment reconciliation predicate to calculate the unconsumed reserve exactly once, while preserving the original reserve snapshot. It must bind each consumed minor-unit amount to a specific held reward or permitted referral-surplus entry, require exact currency/allocation/order matches, enforce the 20% component ceilings and aggregate 40% ceiling, and use an atomic final reconciliation guard so no partial/orphan consumption can commit. Existing immutable reward/surplus rows and payout-blocking triggers remain in force. Design and migration tests must cover both write orders, duplicate idempotency keys, competing settlements, missing destinations, rollback, safe-integer overflow, and reversal/compensation before any runtime settlement writer is enabled.


### Storefront route-selection integration checkpoint (2026-10-27)

- Added `listPublicStockoutRouteOptions`, which exposes only route options whose receiving product is active, not deleted, in stock, and still tied to a currently verified canonical identity. For the original product, a route is offered while it remains active and out of stock; once any route for that original product reaches the third-attempt `listing_hidden` state, the earlier notified routes remain available too, so hiding the original listing does not orphan the alternative paths.
- The storefront order modal now shows an optional bilingual alternative-route selector when the selected receiving product has eligible routes. A normal order remains possible by leaving the selector empty. The selected `stockoutRouteId` is sent with `placeOrder`; the server still revalidates route/product/merchant/identity and stock atomically, so the public list is discovery only and not authority.
- The selector locks after an order attempt begins, preserving the route ID under the idempotency key; closing and reopening the modal creates a fresh key. Styling was added to keep the native selector consistent with the existing form.
- Added `tests/stockout-route-storefront-contract.test.ts` to guard the public-route filters, storefront selector/payload, and both route-aware idempotency comparisons. Added a migrated-SQLite regression in `tests/stockout-referral-routes-migration.test.ts` that executes the route-option query and proves all three route choices remain visible after the third route hides the original listing. These tests cover source wiring and schema/query behavior, not browser-level end-to-end coverage.
- CircleCI `ci/circleci: verify` reported **success** for code checkpoint [`3c290e690c78bb6383e6a291aa30cb466aece588`](https://github.com/ismaileltahawy2/SWENETR/commit/3c290e690c78bb6383e6a291aa30cb466aece588). Transaction-referral beneficiary attribution, atomic reserve reclassification, and all payout paths remain unimplemented/disabled.


### Additional schema blocker — referral minor-unit remainder reason

The pure equal-share helper intentionally returns any indivisible minor-unit remainder as `undistributedMinor`. The current `budget_surplus_entries` schema (`0063`) does not support recording that remainder honestly for the referral bucket: its reason/bucket guard allows `fractional_minor_unit_remainder` only for Association, and referral rows currently require `no_referral_attribution`. Routing a remainder through the latter would misstate why the money is unearned; placing it in bucket `other` would bypass referral-pool conservation. Before settlement can be implemented, add a reviewed schema migration that permits an explicit referral remainder reason while preserving existing rows, immutability/no-delete controls, currency matching, safe-integer checks, and all shared-pool conservation guards. A second constraint must be addressed at the same time: `UNIQUE (allocation_id, bucket_key)` currently allows only one referral-surplus row per allocation, so it cannot truthfully record both an unearned-attribution amount and a separate minor-unit remainder. Rebuild the table constraint to support one immutable row per allocation/bucket/reason (or an equivalently audited structure), with idempotency and no-double-counting guarantees. Add migration tests for allowed/refused reason-bucket combinations, multiple reasons within one referral bucket, and the remainder contributing to the same aggregate 40% pool.


### Referral Budget Surplus remainder migration checkpoint (2026-10-27)

Implemented `migrations/0121_budget_surplus_referral_remainder_reason.sql`. It rebuilds `budget_surplus_entries` while copying all existing rows, adds the explicit `referral_minor_unit_remainder` reason, changes uniqueness to `(allocation_id, bucket_key, reason)` so distinct unearned reasons can be represented without overwriting immutable facts, and recreates currency/reason/conservation/safe-integer/immutability guards. Existing triggers on the commission and reward ledgers continue to reference the stable `budget_surplus_entries` name.

Added a migration regression to `tests/stockout-referral-routes-migration.test.ts`: it creates a legacy referral-surplus row before applying migration 0121, verifies the row survives, inserts a second reason in the same referral bucket, rejects duplicate same-reason entries and mismatched bucket reasons, checks the shared referral cap still applies across reasons, and verifies update/delete remain blocked. CircleCI `ci/circleci: verify` reported **success** for implementation/test commit [`2891f5133241d7ad0259fc1978d01078241780e9`](https://github.com/ismaileltahawy2/SWENETR/commit/2891f5133241d7ad0259fc1978d01078241780e9).

This resolves the reason/cardinality schema gap only. It does not implement reserve consumption/reclassification, beneficiary attribution, or payout. The original reserve remains held and the existing aggregate guards must be updated together before held reward rows can be written.


### SQLite table-rebuild dependency correction (2026-10-27)

A follow-up migration review found that `0121`'s table rebuild must drop and recreate not only triggers attached to `budget_surplus_entries`, but also dependent triggers attached to `association_pool_rewards`, `referral_tree_rewards`, `transaction_referral_rewards`, and `commission_reserves`; SQLite validates those trigger bodies during table DDL. Migration `0121_budget_surplus_referral_remainder_reason.sql` now explicitly drops and recreates those dependent cap triggers around the table swap, preserving their existing cap semantics. CircleCI `ci/circleci: verify` reported **success** for correction commit [`0b7b1010a9a1a712eb0b0c908cff1d654d586548`](https://github.com/ismaileltahawy2/SWENETR/commit/0b7b1010a9a1a712eb0b0c908cff1d654d586548). This correction is required for reliable fresh-database migration execution; no production migration was run.


### Append-only reserve reclassification schema checkpoint (2026-10-27)

Added `migrations/0122_referral_reserve_reclassification_ledger.sql` with two append-only tables: `commission_referral_settlements` (one per fulfilled v2 allocation and its full `held_for_review` referral reserve) and `commission_reserve_reclassifications` (each source amount, component, destination kind/ID, currency, and idempotency key). Insert guards require the correct fulfilled allocation/reserve, safe-integer positive amounts, exact component caps, and unique destinations. The settlement commit guard requires both 20% components to be fully accounted, every held reward/surplus destination to match its reclassification, no unreferenced referral reward/surplus rows, and total destination amounts to equal the aggregate 40% share. Headers and reclassification facts are immutable/append-only; the reserve itself is not mutated.

Migration regression coverage was added to `tests/stockout-referral-routes-migration.test.ts` and `tests/commission-reserve-terminal-states.test.ts` for invalid component over-cap writes and attempts to commit with missing destinations. CircleCI `ci/circleci: verify` reports **success** for the current code/test checkpoint [`21c84310e97a3eeeaf8956ad8ebee180c96fb1ea`](https://github.com/ismaileltahawy2/SWENETR/commit/21c84310e97a3eeeaf8956ad8ebee180c96fb1ea).

**Status reconciliation:** this checkpoint was written before migration 0123 and is superseded by the net-reserve conservation checkpoint below. Aggregate reward/Budget Surplus caps now account for unconsumed reserve plus pending reclassification and exact destinations. The runtime settlement writer and payout remain disabled.


### Net-reserve conservation and successful full-reclassification checkpoint (2026-10-27)

Added `migrations/0123_referral_reserve_net_pool_conservation.sql`. The `commission_referral_reserve_balances` view calculates each referral reserve's gross amount less append-only reclassifications plus any reclassification whose destination has not yet been inserted. This keeps a pending amount accounted as held; when its exact reward or Budget Surplus destination is inserted, that destination replaces the pending amount without double counting. The migration updates aggregate referral caps for tree rewards, transaction-referral rewards, and referral Budget Surplus, and requires matching reclassification records whenever a full v2 `held_for_review` reserve exists. Existing reserve insert/update caps remain fail-closed; the original reserve amount/status is never mutated.

A successful migrated-SQLite regression now exercises a fulfilled v2 allocation with a full 40-minor-unit test reserve, declares exact 20/20 component reclassifications, inserts matching held reward destinations, commits the settlement, and verifies the source reserve still reads `40 / reserved` while the destination ledger totals exactly 40. A late extra reward is rejected after commit. **Verification correction (2026-10-27):** the later status lookup for checkpoint [`11b5f028b1d105499d4fca1b90f433188c0ac02a`](https://github.com/ismaileltahawy2/SWENETR/commit/11b5f028b1d105499d4fca1b90f433188c0ac02a) reports CircleCI **failure** (run #2116), not success. The failing step has not been confirmed from accessible logs; this regression is not considered CI-verified.

**Next gate:** implement server-side beneficiary resolution and the idempotent D1 batch that writes settlement header, reclassification rows, held rewards/surplus, and final commit. The resolver must use persisted fulfilled route evidence and verified ancestry, and must make the eligible route-merchant cohort explicit; do not infer beneficiaries from unverified caller-supplied IDs. The runtime writer and payout remain disabled until API-level rollback/idempotency tests pass.


### Pure referral settlement plan checkpoint (2026-10-27)

Added `src/lib/commerce/referral-settlement-plan.ts` with `buildReferralSettlementPlan`. It accepts only already-resolved, verified root-to-leaf users and eligible merchants, applies the existing deterministic tree-weight and equal transaction-referral apportionment helpers, filters zero-value reward rows, groups Budget Surplus entries by truthful reason, retains component-specific surplus reclassification lines, and verifies that each 20% component and the aggregate 40% pool reconcile exactly. Tests cover the 7/13 tree split, equal merchant shares with a two-minor-unit remainder, no-beneficiary surplus, distinct reasons for attribution failure versus remainder, duplicate IDs, untrimmed IDs, unsafe values, and mismatched components. This is a pure plan only; it does not resolve eligibility or write to the database. **Verification correction (2026-10-27):** the status lookup for helper/test commit [`2c3b17c63662595974b20d3c63b57b42f952aec2`](https://github.com/ismaileltahawy2/SWENETR/commit/2c3b17c63662595974b20d3c63b57b42f952aec2) reports CircleCI **failure** (run #2121), not success. The helper and test were not present on the active branch at that point; they have now been integrated as [`3e01d6f`](https://github.com/ismaileltahawy2/SWENETR/commit/3e01d6f721544d37c03f1bd72922c962a2d41e15) and [`790f8f5`](https://github.com/ismaileltahawy2/SWENETR/commit/790f8f535c6b5b36e7056d75b956ff65fa8d24d3). CircleCI for the integrated test commit is pending (run #2126); do not claim it passed until completion.


### Human policy gate before transaction-referral reward writes

The verified order evidence binds each fulfilled order to its selected route and snapshots both `original_merchant_id` and `receiving_merchant_id`. The owner subsequently resolved the horizontal beneficiary policy: only distinct source/original merchants that routed the sale onward participate equally in the 20% transaction-referral pool; the final receiving/executing merchant is excluded. This 2026-11-05 correction supersedes the earlier 2026-11-02 equal-cohort interpretation that included every original and receiving merchant. A separate storage semantic remains unresolved: `transaction_referral_rewards` requires one immutable `referred_to_merchant_id` for each beneficiary row, but no existing implementation defines which route merchant that field should reference when a route contains multiple attempts/receiving merchants. Do not infer this relation from column names or choose a target arbitrarily. The equal-share beneficiary cohort is approved; the per-row target-reference mapping is not. Until that mapping is defined from route evidence and tested, production transaction-reward writes must remain disabled. Registration-tree attribution is merchant-side only under the 2026-11-06 owner decision; customer ancestry and customer-side referral entitlement are excluded. Absent/invalid merchant ancestry routes that component to the truthful referral-surplus reason rather than a partial reward.

## Evidence status correction — 2026-10-28

This addendum supersedes the 2026-10-27 statements above that described route-to-order evidence as not yet migrated. The active branch now contains:

- `migrations/0120_stockout_route_order_evidence.sql`: append-only route-intent rows bind a notified route to its exact pending receiving-product order; fulfilled-evidence rows bind the same intent to a fulfilled order and its commission allocation.
- `migrations/0129_stockout_intent_order_idempotency_immutable.sql`: prevents rewriting an order's idempotency key after its route intent is recorded.
- `src/lib/api/commerce.functions.ts`: `placeOrder` accepts optional `stockoutRouteId`, resolves the route from the database, creates the intent in the order batch, and fulfillment attempts to insert the matching fulfilled-evidence row. The fulfillment guard checks that routed orders have matching evidence.
- `tests/stockout-referral-routes-migration.test.ts`: contains regression coverage for route intent identity/idempotency and fulfilled-evidence linkage.

These are repository-level implementation facts; they do not by themselves prove the live test suite passed on every branch or establish that stockout evidence is sufficient for a referral payout. The current CI status for commit `9a4b097649e0b6c7d95a2638f5b4f61c67dea1e2` is **success** as of 2026-10-28 17:00:34 UTC.

The separate beneficiary-level referral settlement writer remains unverified. Migration `0122_referral_reserve_reclassification_ledger.sql` defines the settlement/reclassification tables and fail-closed guards, but its own header explicitly says it adds no runtime writer. Do not interpret the route evidence work as enabling reward settlement or payout. Before implementing that writer, inspect the full commit-batch behavior and add end-to-end tests for atomic settlement, duplicate requests, conditional zero-row writes, and rollback. Payout remains disabled.

## Migration-test coverage audit — 2026-10-28

The current `tests/referral-reserve-reclassification-migration.test.ts` has two tests. They verify that the settlement tables/view and selected triggers are installed, and that selected append-only triggers exist. They do **not** currently exercise a fully populated successful settlement, the `preparing → committed` guard, incomplete/mismatched destination rejection, duplicate settlement idempotency, or rollback after a failed destination insert. Therefore, the migration being installed by the SQLite chain is not evidence that the complete settlement protocol works end-to-end.

Required next test slice before any runtime writer:
1. Build a valid fulfilled v2 order, allocation, and full held referral reserve using the same ordered migration chain.
2. Assert a settlement cannot commit with a missing tree or transaction component, a mismatched destination, or an unaccounted reserve unit.
3. Assert a valid complete settlement can commit exactly once, and a duplicate idempotency attempt cannot create a second settlement.
4. Exercise the intended atomic batch failure path and prove that no partial settlement/reward/surplus rows survive. If the current SQLite test harness cannot model D1 batch rollback semantics faithfully, label that test as adapter-level only and add a Worker/D1 integration gate instead of claiming parity.

This is a test-coverage finding from reading the current test source; these cases have not been executed in this review. Do not implement the writer until the beneficiary policy for stockout transaction-referral rewards is owner-approved.

### Retry and rollback recovery contract — reviewed 2026-10-30

The append-only settlement header has unique constraints on allocation, order, reserve, and idempotency key, and settlement/reclassification rows cannot be deleted. A header left in `preparing` therefore occupies the allocation/order/reserve identity permanently. A retry that blindly attempts a second header insert will fail its uniqueness constraints; it must not create a second settlement or bypass the append-only guards.

Before a runtime writer is approved, its retry contract must explicitly do one of the following:

1. Prefer a single database transaction/batch containing header creation, every reclassification row, every held reward or surplus destination, the final `preparing → committed` transition, and the required audit evidence. Any failed statement, zero-row conditional write, or audit failure must roll back the entire transaction so no partial settlement header or ledger facts remain.
2. If the selected D1 execution path cannot guarantee that full atomic boundary, implement and test a deterministic resume protocol for the same existing `preparing` header and idempotency key. The resolver must compare all immutable source and attribution facts, recognize already-inserted exact rows, reject conflicting or incomplete rows, and continue without duplicating any destination. It must never delete or replace the preparing header.

Required regression cases before wiring a writer: inject failure after header insertion; after the first reclassification; after a destination insert; immediately before commit; and during audit evidence insertion. For the atomic design, assert that each failure leaves no header, reclassification, reward, or surplus destination from the attempted settlement and that a retry with the same idempotency key can complete. For a resume design, assert that retry reuses the exact same preparing header, produces one copy of every destination, rejects changed source/beneficiary/amount facts, and commits only after full conservation. Also test two concurrent requests with the same key and two different keys for the same allocation.

This is a newly recorded implementation gate from schema inspection, not a claim that a runtime writer, rollback test, or resume protocol exists. The current migration tests exercise individual trigger rejections and conservation states; they do not demonstrate application-level multi-statement rollback or retry recovery.

### Rollback regression evidence and D1 writer boundary — 2026-10-30

The migration test suite now includes a database-transaction regression that deliberately throws after the settlement header, both component reclassification rows, and the referral Budget Surplus destination have been inserted. It asserts that the header, reclassification rows, destination, and reserve-balance changes all roll back, then retries with the same IDs/idempotency keys and asserts one committed settlement with exact 400-minor-unit conservation. The test is in `tests/referral-reserve-reclassification-migration.test.ts`, commit `311ffaf0ae2c6f6039fb3e0999c31bab5768f8a1`; CircleCI `verify` succeeded for that exact commit (job: https://app.circleci.com/workflow/06e28f22-0a11-4a8f-a6cf-bc36dc20f442/job/78810409-bb6c-4704-9cb4-3e416f028570).

Runtime architecture review found that the app uses Cloudflare D1 and already uses `db.batch([...])` for order creation and account/session creation, with conditional SQL and a NOT NULL sentinel to force rollback when a conditional statement affects zero rows. This is a viable existing application pattern to evaluate for a future referral settlement writer. It is not yet evidence that a referral writer exists, nor proof that its exact D1 batch, concurrency, ambiguous-outcome reconciliation, or audit boundary has been implemented. The new regression currently proves SQLite transaction rollback in the migration test harness only; a future writer must receive D1-adapter integration tests and same-key/concurrent retry coverage before it can be treated as production-safe.

### Local D1 settlement-schema smoke coverage — 2026-10-30

Extended `scripts/test-d1-local.sh` to verify the migrated local D1 schema contains both settlement tables, the `commission_referral_reserve_balances` view, and all 20 triggers defined across migrations 0122, 0123, 0130, 0131, and 0134. The harness remains fail-closed to its named local-only database and placeholder ID; it never targets remote/preview D1. CircleCI `verify` succeeded on exact commit `ddd3118eb6ee5298ead5a2467ba77410828748ad` (job: https://app.circleci.com/workflow/14ec45d7-426d-4ccd-b6d5-5f7238b165e7/job/88820621-1320-491e-b28f-a179723bdbee).

This is evidence that the local D1 migration harness and schema smoke checks passed on that commit. It does not prove a settlement writer, D1 transaction rollback/retry behavior for such a writer, concurrency safety, payout readiness, or production migration execution.

### Runtime-wiring audit — 2026-10-30

Reviewed the exact active-branch source after the local D1 schema smoke check:

- `src/lib/commerce/referral-settlement-plan.ts` exports a deterministic pure planner. Its inputs are already-verified beneficiary IDs; it does not query D1 or write ledger rows.
- `src/lib/commerce/referral-ancestry-loader.ts` exports a database reader for verified registration ancestry, but the active server entry point `src/lib/api/commerce.functions.ts` contains no import or call to this loader or to the settlement planner.
- That server entry point also contains no references to `commission_referral_settlements` or `commission_reserve_reclassifications`.
- The stockout fulfilled-evidence migration supplies a verified route/order/allocation/receiving-merchant link, but there is not yet a server-side resolver that turns the full eligible route history into the unique merchant beneficiary set required by the transaction-referral planner.

Therefore the current branch has schema guards, pure calculation helpers, ancestry resolution, and evidence migrations, but **no wired referral settlement writer or production call path**. The next implementation slice must be a read-only D1 attribution resolver with tests first (verified customer ancestry plus route evidence and deterministic distinct eligible merchants), followed by a separate D1 batch writer with atomic rollback, same-key retry, concurrent-request and audit-failure tests. Keep all rewards held and payout disabled. This source review is not a runtime test and does not authorize beneficiary assumptions beyond the recorded business rules.

### Read-only referral attribution resolver — 2026-10-30

Added `src/lib/commerce/referral-settlement-attribution.ts` and focused tests in `tests/referral-settlement-attribution.test.ts`.

The resolver accepts only an allocation ID and reads the held v2 source allocation, fulfilled order, matching full referral reserve, authenticated customer account, verified registration ancestry, and persisted fulfilled stockout-route evidence. It derives the transaction-referral merchant set from the same original product, original merchant, canonical identity, manufacturing year, and route attempts up to the current sale; duplicate merchants are collapsed deterministically. It does not accept caller-supplied beneficiary IDs.

Fail-closed behavior covered by tests includes non-conserving source facts, unverified ancestry, a route intent without fulfilled evidence, a route chain missing its current sale, and no-attribution cases that return empty beneficiary sets rather than fabricated identities. Route history includes prior fulfilled evidence regardless of the older order's commission rule version; only the current allocation being resolved must be held v2 and fully reserved.

CircleCI `verify` passed on exact commit `2369fae191618aa72ccb11ceddeb7bbf34153ec5` (job: https://app.circleci.com/workflow/8758a341-33b8-4d72-b2fa-f0ba1ccafa1c/job/00ba4d2a-4001-42cf-b583-140740866d46).

Scope boundary: this is a read-only attribution resolver plus automated tests. It is not wired into a production request path, creates no settlement/reclassification/reward rows, and does not enable payout. The next gate is review of the evidence-chain assumptions and then a separate atomic D1 writer with rollback, same-key retry, concurrency, and audit-failure tests.

### SQLite execution coverage for attribution SQL — 2026-10-30

Added `tests/referral-settlement-attribution-sqlite.test.ts`. Unlike the isolated reader mocks, this test applies the complete migration chain to an in-memory SQLite database, creates verified customer ancestry, three real origin-product fulfilled sales, two notified stockout route attempts, pending-to-fulfilled route orders, their allocations and immutable fulfilled evidence, and the current full held v2 referral reserve. It then executes the actual resolver SQL through a SQLite-backed reader and asserts the exact ancestry chain and distinct route merchants.

The integration fixture deliberately gives the earlier route order a v1 allocation and the current sale a v2 allocation. This verifies that the current reserve must be v2 while previously fulfilled route evidence remains usable to identify route participants.

CircleCI `verify` passed on exact commit `5bbf5ff96277bbbfa0764e771b07193ea0b40fc0` (job: https://app.circleci.com/workflow/0f136961-7824-48a9-8aa4-71c970e64f80/job/849a5aa0-bddf-4150-8093-e9406104035f). The subsequent SQLite binding type cleanup also passed on `e4e289fcfe7a4ed90752376e10d521b873d8cc1a` (job: https://app.circleci.com/workflow/0d000f5b-8a87-44da-9c41-4073d03ada6c/job/86fa2a46-40ba-4bf3-a7e2-91689c9a5fa8).

This proves the resolver SQL against the migrated SQLite schema and fixture, not against a deployed D1 binding or a production writer. No financial rows are created by the resolver.

### Route-history attribution boundary — review required before any writer

The current route schema keys attempts by `(original_product_id, attempt_no)`, requires contiguous attempts, and prevents reuse of a receiving merchant for the same origin product. It does not define a separate per-customer or per-order route-chain ID. Accordingly, the read-only resolver treats fulfilled evidence from all earlier notified attempts for that same origin product, canonical identity, original merchant, and manufacturing year as the route-participant set for the current sale, and deduplicates receiving merchants.

This matches the persisted product-level route model but is still an attribution-policy boundary: before a settlement writer is implemented, confirm that the 20% transaction-referral pool is intended to be shared across all fulfilled merchants in that product-level route history, rather than only a narrower per-order subset. Until that policy is explicitly confirmed, the resolver output is candidate attribution evidence only and must not be used to create rewards or release reserves.

### Route-attempt temporal cutoff regression — 2026-10-30

Extended the migrated-SQLite attribution fixture with a third, later route attempt and its own fulfilled order/allocation/evidence, while resolving the earlier second-attempt allocation. The expected candidate set remains limited to attempts 1 and 2; the later third-attempt merchant and route must be excluded. This specifically exercises the resolver's `attempt_no <= current.attempt_no` boundary against persisted schema/evidence rather than a mocked row set. The change is committed as `87ac9bad7938f670a5ea0e9178877115cd367126`; its CI result must be checked before treating the regression as verified. This test does not settle the business-policy question about whether earlier fulfilled route merchants share the 20% pool, and it does not authorize any writer or payout.

### Fail-closed future-attempt unit regression — 2026-10-30

Added a focused resolver unit test that injects a participant row whose attempt number is later than the current allocation's route attempt. The resolver must reject the inconsistent evidence set with `invalid_route_evidence`, rather than silently trusting a caller/test reader that returns rows outside the SQL cutoff. Together with the migrated-SQLite regression added immediately before this note, coverage now checks both the database query cutoff and the resolver's defensive row validation. Commit: `9b683199410811404f7120ffcfac1813a67c6bd0`. CI verification is pending until a status result is recorded. No business entitlement rule or payout permission is changed.

### Settlement-header idempotency regression — 2026-10-30

Added a migrated-SQLite regression proving the settlement header enforces both identity dimensions: one settlement per allocation (a second header with a different key is rejected) and global idempotency-key uniqueness across distinct fulfilled v2 allocations (a second allocation cannot reuse the first header's key). The test also verifies both rejected attempts leave exactly one preparing header and do not mutate its identity/status. Commit: `18640d7aa4c93396dba98eb491c95b9779b845c5`. This is schema-level protection only; it does not implement retry/resume behavior, write destinations, commit a settlement, or release a reserve.


### Canonical idempotency-key boundary guard — 2026-10-30

Added migration `0135_referral_settlement_idempotency_key_canonical.sql` to reject surrounding ASCII whitespace (space, tab, line feed, vertical tab, form feed, and carriage return) on settlement-header and reserve-reclassification idempotency keys. This closes the gap left by SQLite's default `trim()`, which removes ordinary spaces but does not remove tabs or line breaks. The migration adds insert-time guards only; it does not change existing rows, create a settlement writer, consume reserves, or enable payout.

Added migrated-SQLite regression coverage for leading spaces/tabs and trailing line-feed/carriage-return on both header and reclassification keys, including assertions that rejected attempts leave no partial reclassification and the source reserve remains reserved. Commit containing the migration and test: `7e50165cf36b73e2750c9341b792401ab110bc7f`. CI status must be checked on the latest branch head before marking this change verified.


The character set intentionally matches the repository's established ASCII-whitespace convention in migration `0094_tahawy_idempotency_ascii_whitespace.sql`. The follow-up regression now covers all six boundary characters in that set (space, tab, line feed, vertical tab, form feed, carriage return) for both settlement headers and reclassification rows. Test extension commit: `2c0c4d249ac4168dfdf5054b174b8ab4170870da`.



### SQLite attribution fixture migration-discovery correction — 2026-10-30

A follow-up source audit found that the migration filename filter in `tests/referral-settlement-attribution-sqlite.test.ts` was over-escaped (`/^\\\\d+_.*\\\\.sql$/`), so it did not match the repository's numeric migration filenames. Consequently, the earlier description that this specific fixture applied the complete migration chain and exercised the resolver against the migrated schema was not supported by the test source as committed. The prior green CI status must not be treated as proof that this integration fixture ran successfully; the test may not have been included in the executed test set, or would have failed if run with the empty schema.

Corrected the filter to the numeric-prefix matcher `/^\\d+_.*\\.sql$/` in commit `3bef99175f706e37d366e682dfe2a2e99b3c49e0`. This is a test-harness correction only. The corrected integration test remains **unverified** until a new CI run on the corrected commit confirms it is discovered and passes. The read-only resolver's unit tests and other existing checks must be evaluated separately; do not claim full SQLite migration-chain coverage until this exact test is observed running successfully. No settlement writer, reserve consumption, payout, or deployment is enabled.



### SQLite attribution migration-discovery verification — 2026-10-30

The corrected numeric migration filename matcher is now verified on exact commit `5c31aa54763bad7f193c49f58d277d4ba11435f7`. CircleCI `verify` succeeded for that commit: https://app.circleci.com/workflow/d47a74a4-4452-40b3-a181-d41325ab15e2/job/b8824761-32da-4571-b3db-d731757eae55.

The active `.circleci/config.yml` runs `bun run test` after the Smarter Testing step under the explicit label “Complete test suite (no selective test skipping)”; `package.json` maps this command to `bun test tests/*.test.ts`. Therefore the corrected `tests/referral-settlement-attribution-sqlite.test.ts` is included in the full test command, and its setup now selects numeric-prefix migration files using `/^\\d+_.*\\.sql$/` before executing them in order. This closes the earlier test-discovery gap for this fixture.

Verification scope remains limited to the CI test environment and its in-memory SQLite migration fixture. It is not a deployed D1 settlement-writer test, does not prove D1 multi-statement rollback or concurrent retry behavior, and does not authorize any beneficiary policy or payout. The local-only D1 schema smoke test is a separate CI step and must not be conflated with runtime settlement execution.



### Local D1 smoke-check coverage for canonical idempotency guards — 2026-10-30

Extended `scripts/test-d1-local.sh` to require both migration-0135 triggers in the local D1 schema inspection: `trg_commission_referral_settlement_idempotency_key_canonical` and `trg_commission_reserve_reclassification_idempotency_key_canonical`. This complements the existing SQLite behavior tests by checking that the local Wrangler migration path actually installs both guards. The smoke check asserts trigger presence only; rejection behavior remains covered by the SQLite migration tests, and neither check is a D1 settlement-writer or payout test.

Implementation commit: `b4a6d03f12dae29f3f227f75d285e3658a158f43`. CI status must be checked on this exact commit before marking the local D1 smoke-check extension verified.



### SQLite migration fixture avoids lossy SQL comment stripping — 2026-10-30

The SQLite attribution fixture now passes each non-empty migration file directly to SQLite instead of using a regular expression to strip `--` text before deciding whether the file is empty. SQLite itself understands SQL comments; stripping them in application code was unnecessary and could misclassify a migration containing a comment marker inside a quoted SQL literal. Migration filename discovery remains restricted to numeric-prefix `.sql` files and sorted before application.

Implementation commit: `787e65c527d15ea6c0230b3474a4945b7942d256`. This change is pending CI verification on the exact commit.

### Resolver route-evidence cross-binding defense — 2026-10-30

The read-only referral settlement attribution resolver now independently re-checks the immutable route-intent snapshot against its route, fulfilled evidence, and receiving order when loading both the current route and earlier route participants. It verifies original/receiving product and merchant IDs, canonical product identity, manufacturing year, and the receiving order's product/merchant/identity linkage. These predicates are defense in depth: migrations 0120 and 0129 already enforce insert-time evidence consistency and idempotency-key immutability, while the resolver now fails closed if legacy or corrupted rows bypassed those write-time guards.

The migrated-SQLite integration test deliberately drops the intent immutability trigger for one earlier route, mutates its original-merchant snapshot, and verifies that the resolver excludes that route's merchant while retaining the valid current route. This tests the read boundary against inconsistent persisted evidence; it does not modify production data, authorize a beneficiary policy, create settlement entries, release reserves, or enable payouts. CI verification is pending for the exact resulting branch head.


### Reversal, rollback, and retry audit — 2026-10-30

Read-only review of the active branch's reserve and referral-settlement migrations/tests confirms the following boundaries:

- Commission reserve rows must be inserted as `reserved` (`0015`); transition to `reversed` is rejected until reviewed reconciliation controls exist (`0029`); and `released` is likewise blocked by the terminal-state test's restored production guard. Once a reserve is `released` or `reversed`, its terminal status cannot be reopened (`0014`, `0040`). Reserve identity and financial facts are separately immutable.
- Commission allocations cannot transition into `cancelled` or `reversed` until a reviewed compensating-reconciliation workflow exists (`0046`). Orders with a commission allocation cannot use ordinary cancellation (`0012`). These are deliberate fail-closed gates, not implemented refund/reversal workflows.
- The referral reserve reclassification migration is append-only. A settlement can commit only when both referral components and the aggregate held reserve are fully represented by matching reward or permitted referral-surplus destinations. The shared reserve view tracks gross, consumed, and pending amounts so a reclassification is not counted twice.
- `tests/referral-reserve-reclassification-migration.test.ts` includes a transaction-failure injection after destination insertion, verifies the settlement header, reclassification rows, and surplus destination all roll back, then retries with the same idempotency keys and verifies a complete committed result and exact reserve conservation.
- `0134` rejects malformed/non-canonical settlement commit timestamps; `0135` rejects empty or edge-whitespace idempotency keys for both settlement headers and reclassification rows.

Remaining gaps and explicit non-claims:

- These are schema/migration tests and guards; no runtime settlement writer, reserve consumption executor, payout, or live-money movement is enabled.
- The rollback/retry fixture demonstrates transaction atomicity and same-key retry in SQLite, but this review did not establish concurrent settlement execution under a live D1/production database, nor did it execute the suite locally.
- The schema does not yet implement a general refund/return/reversal compensating workflow for commission rewards and route attribution. Existing gates block ordinary cancellation/reversal rather than pretending that reversal is complete. A future compensating ledger must preserve original facts, reverse prior entitlements exactly once, and reconcile reserve/reward/surplus balances atomically.
- Beneficiary ownership and route-attempt scope for the transaction-referral 20% remain owner-decision-gated. No candidate attribution list is itself an entitlement decision.

This audit records source and test coverage only. CI status is tracked against the exact branch commit separately; no local test execution is claimed.


### TAHAWY aggregation source-terminal guard chain — 2026-10-30

A focused migration/test cross-check resolved an apparent permissive condition in the earlier `0116` claim guard. That guard's `NOT IN ('held','cancelled','reversed')` condition is not the sole source-state protection: migration `0077_tahawy_aggregation_active_source_guard.sql` adds a separate BEFORE INSERT guard that explicitly rejects cancelled or reversed referral-tree sources and reversed Association sources. The current migration-chain tests in `tests/tahawy-aggregation-book.test.ts` and `tests/tahawy-aggregation-context-integrity.test.ts` exercise those rejected cases. This is a layered guard, not an unaddressed vulnerability.

The compensation chain was also checked: `0072_tahawy_aggregation_book.sql` makes claims unique per source, allows only one reversal per claim, and requires the reversal to match the original claim's account, route choice, entitlement identity, TAHAWY amount, source amount/currency/precision, FX snapshot/context, and policy version. `0079_tahawy_source_reversal_requires_compensation.sql` prevents a claimed referral or Association source from moving to its terminal reversed/cancelled state until that exact compensating entry exists. Tests cover rejection without compensation and acceptance after an exact compensation.

Scope: these are database-level TAHAWY aggregation-choice/compensation protections. They do not implement live-currency payout, SWENETR issuance, or a general order-refund/commission-reversal workflow.


### Referral entitlement lifecycle and payout-gate audit — 2026-10-30

A read-only cross-check of the current branch's migration chain confirms that the entitlement lifecycle is intentionally fail-closed; there is no enabled transition from a held reward into a payable or paid state:

- Migration `0066_referral_tree_foundation_and_payout_gates.sql` rejects inserts and status updates that would set either referral-tree or transaction-referral rewards to `eligible`, `payable`, or `paid`. Its guards require future attribution, reroute-proof, and reconciliation controls before payout can be enabled.
- Migration `0069_association_reward_tahawy_ledger.sql` applies the same `eligible`/`payable`/`paid` block to the TAHAWY Association ledger. Migration `0093_association_tahawy_settlement_fail_closed.sql` independently reiterates the fail-closed Association settlement gate.
- Migration `0116_tahawy_aggregation_source_reservation.sql` prevents a source already claimed into the TAHAWY aggregation book from later being released through the legacy reward-status workflow. This applies to both referral-tree and Association TAHAWY sources. The claim remains a ledger-choice lock, not a payout authorization.
- For v2 referral rewards, `0122` requires a preparing settlement and exact reserve-reclassification evidence before destination rows can be inserted; `0123` requires exact matching reclassification for held-reserve destinations; `0130` also requires exact reclassification evidence for protected reward amount/allocation/order/currency updates. `0131`/ `0132` preserve attribution identity, with `0132` extending immutability beyond the period when the reserve is held.
- Migration `0103` enforces the shared referral-pool ceiling across tree rewards, transaction-referral rewards, reserves, and referral Budget Surplus. The settlement commit guard in `0122` additionally requires complete, conserved held destinations for both referral components.

This means the current schema supports a guarded, auditable preparation/commit of held referral destinations, but it does **not** implement the later `held -> eligible -> payable -> paid` lifecycle. In particular, a committed reserve reclassification is not proof of payout, and the held reward row is not spendable or withdrawable.

No new runtime writer or payout path was added in this audit. The inspected migrations and existing tests establish database guard behavior; this review did not execute tests locally or verify a new CI run. Future enablement requires a separately reviewed workflow for eligibility evidence, beneficiary policy, payout authorization, idempotent payment execution, reconciliation, and compensation. The transaction-referral 20% beneficiary and route-attempt scope decisions remain unresolved and must not be inferred from the resolver's candidate set.

### Duplicate-beneficiary and attribution-proof boundary audit — 2026-10-30

A focused review of the base reward schema and settlement migrations confirms the following:

- `referral_tree_rewards` has `UNIQUE(allocation_id, beneficiary_user_id)`; `transaction_referral_rewards` has `UNIQUE(allocation_id, beneficiary_merchant_id)`. A second reward row for the same beneficiary and allocation is rejected even if it uses a different reward ID.
- The original reward-ledger financial-fact triggers make allocation/order/beneficiary/amount/currency/rule/snapshot facts immutable and prohibit deletion. The later v2 attribution guards additionally prevent moving a v2 reward to another allocation/order/currency after settlement; the v2 amount and currency update path remains subject to exact reclassification guards.
- The append-only reclassification ledger rejects duplicate destination/component identities and duplicate idempotency keys. Its insert guard binds each reclassification to the same preparing settlement, allocation, reserve, currency, component cap, and destination identity. The commit guard requires complete, conserved held destinations and rejects unmatched reward/surplus rows.

Important boundary: these database constraints establish uniqueness, immutability, and amount conservation; they do not independently prove that a reward's beneficiary is entitled under verified registration ancestry or stockout-route evidence. The settlement header's `attribution_snapshot` is currently required to be non-empty, but the schema does not parse it or compare it to the resolver's verified evidence. The future writer must therefore obtain attribution only from the read-only verified resolver, persist a canonical reproducible snapshot, and cross-check each destination beneficiary against that resolver result before inserting any reclassification or reward row. It must not accept beneficiary IDs or opaque snapshots supplied by an untrusted caller.

The amount-update guards are defense in depth, not a supported correction workflow: the original reward financial-fact immutability triggers already reject amount edits. No new amount-adjustment path is authorized by this review. Any correction must use a separately designed, append-only compensating workflow rather than editing a reward in place.

No runtime writer, payout path, or schema change was introduced by this audit. This section records source-level constraints and remaining application-layer proof requirements; it does not claim a new test execution.

## Evidence checkpoint — 2026-10-30 (documentation reconciliation)

The design above records earlier blockers and proposals. The following later work now exists on branch `fix/referral-settlement-calendar-timestamp-20261029` at commit `c76b636d3cccc034106a5013e4899ec2d99f39ef`:

- Route-to-order intent and fulfilled-sale evidence are now represented by the `stockout_route_order_intents` and `stockout_route_fulfilled_evidence` relations (migration `0120_stockout_route_order_evidence.sql`). The order/route/product/merchant/canonical-identity joins are checked by the read-only attribution resolver.
- `loadVerifiedReferralSettlementAttribution` resolves verified registration ancestry and distinct route merchants from persisted evidence. It is a read-only resolver; it does not create reward rows or move reserve value.
- `buildReferralSettlementPlan` and the distribution helpers calculate the two separate 20% components, preserve the approved geometric tree rule and equal merchant split, and reconcile every minor unit to the aggregate 40% referral component.
- Migrations `0122_referral_reserve_reclassification_ledger.sql` and `0123_referral_reserve_net_pool_conservation.sql` define the append-only settlement/reclassification ledger, held destination guards, and shared reserve accounting. Migrations `0130`–`0132` strengthen update and attribution immutability; `0134` and `0135` enforce canonical commit timestamps and idempotency-key boundaries.
- The current exact-commit CircleCI combined status for `c76b636d3cccc034106a5013e4899ec2d99f39ef` is `ci/circleci: verify = success`. This is evidence for the configured CI workflow at that SHA only.

### Still not implemented or authorized

- No runtime settlement writer currently connects the resolver and pure plan to the reclassification/destination tables. The schema is a guarded design contract, not an operating settlement service.
- No production D1/Worker concurrency proof, authenticated end-to-end test, or real payout is established by this CI result.
- Reward destinations remain held; payout, currency conversion, SWENETR issuance, deployment, and public release remain disabled.
- Before a writer is considered, its server-side transaction/batch contract must prove stable idempotent replay, concurrent allocation safety, exact affected-row reconciliation, rollback on any partial failure, immutable attribution snapshots, and a read-after-write reconciliation of the full reserve. It must use the resolver output rather than client-supplied beneficiaries.
- Keep the approved 50/20/20/10 policy unchanged. This checkpoint does not authorize a commission-rate or entitlement-policy change.

This checkpoint supersedes only the earlier evidence statements that said the route-evidence schema/resolver or all CI execution were absent. Historical findings remain preserved as history; the outstanding runtime and payout gates remain in force.

### Route-attempt ceiling enforcement — 2026-10-30

The read-only settlement attribution resolver now independently rejects persisted current route evidence with `attempt_no > 3`, and rejects any participant row outside the allowed 1–3 range or later than the current allocation's attempt. This duplicates the database route-sequence policy at the financial-attribution boundary so malformed/legacy rows fail closed rather than becoming referral candidates.

Regression coverage was added for a malformed current evidence row at attempt 4. The exact test/code commit is `845db8b8c8d356b66d8d38cabf21e32be64406ff`; its `ci/circleci: verify` status is SUCCESS. The subsequent documentation-only rate-policy gate commit `7b81dc5fa5bb0e7bf6de5633e9740ab739b9f240` also reports `ci/circleci: verify = success`.

This closes only the resolver's attempt-number boundary. It does not settle the still-open policy question of whether all earlier fulfilled route merchants, only the current route merchant, or another subset should receive the transaction-referral component. It also does not implement the settlement writer, held reward creation, payout, or deployment.

### Versioned attribution snapshot contract — 2026-10-30

Migration `0136_referral_settlement_attribution_snapshot_json_contract.sql` now requires every new settlement header to carry a versioned JSON object with this shape:

- `schemaVersion: 1`
- source identity: `allocationId`, `orderId`, `reserveId`, and `currency`, each matching the settlement header columns exactly
- `ancestry.userIds`, `ancestry.edgeIds`, and `ancestry.ruleVersions` as arrays with equal lengths
- `transactionReferral.merchantIds` and `transactionReferral.routeIds` as arrays

All array identities must be unique, non-empty, trimmed strings; malformed JSON, missing arrays, mismatched ancestry lengths, duplicate IDs, whitespace-only IDs, and source-identity mismatches are rejected before a settlement header can be inserted. The snapshot remains immutable under the existing settlement-header immutability guard.

Regression cases were added in `tests/referral-reserve-reclassification-migration.test.ts`. An isolated SQLite execution confirmed that the trigger accepts a structurally valid snapshot and rejects malformed, mismatched, duplicate, and whitespace-only identities. The full configured CircleCI verification for commit `b98e08342d9cb8d27d97e118ed00a4721c73c88a` reports `ci/circleci: verify = success`.

This validates snapshot structure and header identity only. It does not prove that snapshot values were produced by the trusted resolver, does not add a runtime settlement writer, and does not authorize held rewards or payout. The future writer must serialize the resolver output server-side and insert the header, reclassification rows, held destinations, and final commit marker in one atomic transaction.

### Atomic writer and retry contract — design gate, 2026-10-30

The settlement tables are append-only and uniquely bind one allocation, order, reserve, and idempotency key. Reclassification rows and destination rows are accepted only while the parent settlement is `preparing`; the final transition to `committed` is guarded by full component and destination conservation. These database guards are necessary but are not, by themselves, a runtime writer.

The future D1 writer must use one atomic `db.batch([...])` for the complete state transition. It must not split the operation across independent batches or leave a durable `preparing` header between requests. The ordered statements must:

1. Insert the settlement header in `preparing` with the canonical versioned snapshot serialized from the trusted server-side attribution resolver output.
2. Insert one append-only reclassification for every positive planned destination, each with a deterministic destination identity and idempotency key.
3. Insert the corresponding reward or Budget Surplus destination rows in `held` state, matching the predeclared reclassification exactly.
4. Transition the same header from `preparing` to `committed` with the canonical timestamp. The commit guard must reject any incomplete or over/under-allocated pool.
5. After the batch response, read back the settlement and full allocation-level ledger totals; do not report success based only on a submitted batch or statement count.

Retry and ambiguous-outcome rules:

- The settlement idempotency key must be deterministic and server-owned for the allocation and schema/rule version; a client must not choose a fresh key to retry the same allocation.
- Before writing, look up by idempotency key and by allocation. If a committed row exists and its immutable source identity and snapshot match the current request, return the persisted result as a replay. If the key or allocation exists with a different identity/snapshot, return an idempotency conflict and write nothing.
- If a batch outcome is ambiguous (timeout/connection loss), perform the same lookup and full read-after-write reconciliation before deciding whether to retry. Never assume that a lost response means rollback.
- Unique constraints on allocation, order, reserve, destination identity, and idempotency keys are the final concurrent-writer race guards. A uniqueness conflict must be reconciled against the persisted row; it must not be converted into a second key or a second payout.
- A failed batch must leave no partial header, reclassification, reward, or surplus rows. If that invariant cannot be demonstrated by integration tests against the deployed D1-compatible runtime, keep the writer disabled.

Open owner-policy gate: the current route resolver returns a set of merchants supported by fulfilled route evidence, but the business rule defining which of those merchants actually earn the 20% transaction-referral component remains undecided. Do not turn that candidate set into monetary beneficiaries until the owner approves the eligibility rule. Until then, no production settlement writer or payout is authorized.

Required writer tests before implementation can be called complete: exact replay; same key/different identity conflict; same allocation/different key conflict; concurrent same-allocation requests; batch failure after each statement position with full rollback; response-loss/ambiguous-outcome recovery; exact reserve and component conservation; destination snapshot equality; and read-after-write reconciliation. These tests must run in the D1-compatible integration environment, not only in pure helper tests.

### D1 transaction semantics verified against Cloudflare documentation — 2026-10-30

The chosen runtime primitive is supported by the current D1 Workers Binding API: `D1Database.batch()` executes prepared statements sequentially as a SQL transaction; if any statement fails, D1 aborts/rolls back the entire batch. Therefore the complete settlement write can be submitted as one `batch()` call, provided every statement and all decisions are prepared before submission and database triggers/constraints enforce the invariants. JavaScript must not expect to inspect an intermediate statement result and then conditionally append another statement inside the same batch.

Implementation constraints:
- Resolve attribution and build the pure settlement plan before the write. Serialize the snapshot on the server from the trusted resolver result; do not accept a client-built snapshot.
- Build all prepared statements in deterministic order and submit one `db.batch(statements)`. Use only bound values. No independent `.run()` writes before or after the batch as part of the settlement.
- Make each statement conditional and let unique constraints/triggers reject stale, duplicate, incomplete, or conflicting work. The final committed-state transition remains the last statement and must only succeed when all destination/reclassification conservation guards pass.
- Treat the batch response as an outcome, not as proof that the caller received it. A network/Worker response loss can leave the commit outcome unknown to the caller; resolve that by querying the canonical idempotency key/allocation before retrying.
- For read-after-write reconciliation where D1 read replication is enabled, use a D1 Session with sequential consistency (e.g. start with `withSession("first-primary")`, perform the batch and subsequent verification reads through that same session, and retain its bookmark when crossing session boundaries). Do not issue a fresh unconstrained read that could be served by a lagging replica.
- The D1 documentation guarantees batch rollback on statement failure and sequential execution. It does not replace our own concurrency/replay integration tests; those must still prove exactly-one settlement under concurrent same-allocation requests and correct recovery after an ambiguous response.

Official references: [D1 Database — batch() and withSession()](https://developers.cloudflare.com/d1/worker-api/d1-database/), [D1 read replication and sequential consistency](https://developers.cloudflare.com/d1/best-practices/read-replication/).


### Pure attribution snapshot builder — 2026-10-30

A server-side pure helper now exists at `src/lib/commerce/referral-settlement-snapshot.ts`:

- Accepts only the successful/verified resolver result type; it does not accept caller-supplied beneficiary IDs.
- Builds the exact versioned `0136` JSON shape with source allocation/order/reserve/currency identity and ancestry/transaction-referral evidence arrays.
- Checks source component conservation, safe integer amounts, unique non-empty trimmed identities, equal ancestry array lengths, paired route/merchant evidence, and consistency between attribution flags and the evidence arrays.
- Exposes stable JSON serialization for a future writer, but performs no database writes, reserve reclassification, reward creation, payout, or currency conversion.

Regression coverage is in `tests/referral-settlement-snapshot.test.ts` (valid snapshot, empty attribution, malformed/mismatched arrays, inconsistent flags, duplicate/whitespace identities, and unsafe/non-conserving amounts). CircleCI reports `ci/circleci: verify = success` for exact commit `cd9f1f647e78e39d00ede7ae2951f4c09cf115d7`: [verification run](https://app.circleci.com/workflow/d6d81a1e-348e-4de1-aaa4-c6b172ea14d2/job/62090242-d167-42de-92bf-a3239f43e4ad).

This closes only deterministic snapshot preparation. It does not resolve the owner-policy gate for transaction-referral beneficiaries and does not implement the settlement writer or enable any held reward/payout.



### D1 session and transport-retry evidence from the stockout Worker — 2026-10-30

The stockout route writer now provides a tested reference pattern for the future financial writer:

- `createStockoutReferral` uses `requireDb().withSession("first-primary")` for the initial idempotency lookup, atomic batch, and catch-path reconciliation. CircleCI passed on exact commit `19ceb332a452c38ea3871a6ea2fb3c341e3b67b0`.
- A local TCP proxy test consumes the completed Worker response, drops the client connection, then retries the exact route request with the same idempotency key. The durable state remains one route and two recipient notifications. CircleCI passed on exact commit `72a607c6e0826d6fd45b1bc6a1018c78c731801c`.
- The same session pattern should be used by the eventual referral settlement writer so its preflight lookup, batch, and read-after-write reconciliation do not depend on a lagging replica.
- These are stockout-route integration proofs only. They do not prove the settlement writer's concurrent allocation behavior, statement-by-statement rollback, or D1 batch-promise ambiguous outcome; those remain required writer tests.



### Ancestry boundary and snapshot positional alignment — 2026-10-30

Two resolver/snapshot integration defects are corrected in the current branch:

- The ancestry loader now permits exactly 64 verified edges by reading one final parent cursor to prove the root has no further parent; a 65th edge still fails closed. Regression tests cover both exact-boundary and over-boundary chains.
- The pure ancestry resolver now preserves one rule-version value per edge in root-to-leaf order instead of deduplicating repeated versions. The snapshot schema requires positional alignment among user IDs, edge IDs, and rule versions; deduplicating a common rule version made a normal multi-level chain impossible to serialize.
- The snapshot tests now pass actual output from `resolveVerifiedReferralAncestry` into `buildReferralSettlementAttributionSnapshot`, proving the two pure layers agree on the versioned contract.
- Code/test commits: `7821ad482baf03b6b0ed4570440a09527f1a5e9e`, `520dd7bf287d5e7a7876f8ba145929a11db1c6f9`, `ed00fc2390fd841f4d09fd254ca74f97dbdd7ace`, `23b1e93d2830bef261687ddfc81a64832c0c9871`, `0bb307e417df40ec49c9a8e22b6b65540dce72ee`.
- Integrated branch head `63ed88a7b262b7d2d83168b703c21cf0db46ab0c` includes the ancestry boundary fix, per-edge rule-version alignment, pure resolver/snapshot integration test, and database-level repeated-version regression. CircleCI reports `ci/circleci: verify = success` for that exact head: [verification run](https://app.circleci.com/workflow/98160d4a-7b2b-4227-a1c4-b4164a726a09/job/afc7993a-db0d-4a1a-868a-9e76e7c8ea06). The integrated code/test slice is execution-verified on this head.

No settlement writer, reserve reclassification, reward release, payout, rate change, or deployment is part of this correction.


### Important resolver scope limit — receiving-merchant evidence is not the approved beneficiary rule

The current read-only resolver's `eligibleMerchantIds` field is populated from `stockout_route_fulfilled_evidence.receiving_merchant_id` values only. It does not currently include `original_merchant_id` as a candidate. Therefore:

- This field represents a verified receiving-merchant evidence cohort, **not** a final entitlement decision.
- It is not sufficient to implement the still-open owner choices involving the original merchant or a split between original and receiving merchants.
- Do not pass this field directly into a production reward writer or describe its members as entitled beneficiaries.
- Before the settlement writer is built, revise the attribution snapshot to preserve the role-specific original/receiving merchant evidence and then apply only the owner-approved beneficiary rule to the pure distribution plan.

This limitation is documented now so the existing read-only resolver cannot be mistaken for having closed the transaction-referral policy gate.


### Role-specific route evidence snapshot v2 — 2026-10-30

The read-only attribution resolver now retains every verified fulfilled route-evidence row with its immutable evidence ID, route/order/allocation IDs, original merchant ID, receiving merchant ID, and attempt number. It rejects duplicate evidence IDs, malformed identities, same-party original/receiving roles, and attempts outside 1–3. The receiving-merchant summary remains a candidate/evidence cohort only; original merchants are now preserved explicitly rather than silently omitted.

The immutable settlement snapshot contract is version 2. Migration `0137_referral_settlement_role_evidence_snapshot_v2.sql` replaces the v1 trigger contract and requires role-specific participant records to be structurally valid, unique by evidence ID, consistent with the route/merchant summary arrays, and backed by the corresponding persisted fulfilled route evidence, intent, route, and fulfilled order. A fabricated participant reference fails closed. Empty route attribution is represented by three empty arrays (merchant IDs, route IDs, participant records).

This is evidence preservation, not a beneficiary decision. No original or receiving merchant is entitled merely by appearing in the snapshot. The owner-approved transaction-referral beneficiary policy remains open; the runtime settlement writer must not be enabled until that decision is recorded and the writer's atomicity/idempotency tests are complete.


### Reward beneficiary evidence guard — 2026-10-30

A further database review found that earlier reserve reclassification guards checked exact amounts, destinations, and aggregate conservation but did not bind each reward beneficiary identity to the immutable attribution snapshot. Migration `0138_referral_reward_beneficiary_snapshot_guard.sql` adds fail-closed insert guards:

- Registration-tree rewards must name a user in `ancestry.userIds` from the preparing version-2 settlement snapshot.
- Transaction-referral rewards must name a merchant appearing as an original or receiving merchant in verified `routeParticipants` evidence (or in its receiving-merchant summary).
- These checks establish evidence-backed candidacy only. They do not choose which role receives the sale-referral pool; the owner-approved entitlement policy remains unresolved and no writer may treat every candidate as automatically payable.

A migration regression seeds exact held source/reclassification facts, attempts both reward types for an unrelated merchant, and asserts both inserts fail with no reward rows created. Await full CI before treating this test as verified.


The v2 database snapshot guard also binds the participant cohort to the settlement's own source order: a non-empty route-participant list requires a route intent for the settlement order and must include that exact order/allocation evidence. Every participant must belong to the same original product, original merchant, canonical product identity, and manufacturing year as the current route chain, and cannot come from a later attempt. Conversely, a source order without a route intent must have empty transaction-route evidence. This prevents valid-but-unrelated route evidence from being attached to an otherwise valid settlement.


### Beneficiary identity immutability — 2026-10-30

The review confirmed migration `0064_fixed_commission_components_and_referral_ledgers.sql` already makes beneficiary fields immutable and prevents reward deletion for both referral reward tables. The new regression test explicitly verifies those existing protections, including that beneficiary reassignment fails and the original beneficiary remains persisted. Migration `0140_referral_reward_identity_append_only.sql` adds the missing protection for reward primary-key changes, which were not included in the original immutable-facts trigger.


### Registration ancestry database proof — 2026-10-30

Migration `0139_referral_settlement_ancestry_snapshot_evidence_guard.sql` extends snapshot v2 validation to registration ancestry. A non-empty ancestry snapshot must match the order's authenticated customer and every indexed parent/child edge, edge ID, verified status, and rule version in `referral_tree_edges`; the first/root user must have no additional parent edge. An empty ancestry snapshot is accepted only when the order's customer has no persisted referral edge. This prevents a forged snapshot from inventing an ancestor and then using the reward beneficiary guard to authorize that unrelated account.

The migration regression now seeds a real two-edge verified chain for the valid repeated-rule-version snapshot and adds a negative case referencing a nonexistent edge. CI is pending for this latest integration.


### Referral reward append-only identity — 2026-10-30

Migration `0140_referral_reward_identity_append_only.sql` prevents changing the primary key of a v2 referral-tree/transaction-referral reward. The existing migration 0064 already prevents deletion and protects beneficiary/financial facts. Reclassification rows refer to reward IDs as durable destinations; allowing an ID change could orphan a committed reserve reclassification. Recovery must use compensating accounting entries, not rewriting the original reward fact.


### D1 batch-promise ambiguous outcome — reusable readback primitive (2026-10-30)

Added `executeD1BatchWithReadback`, a small fail-closed primitive that distinguishes an acknowledged batch, a rejected batch followed by a successful durable readback, and a state where readback itself is unavailable. `createStockoutReferral` now uses it with its existing `first-primary` D1 session and exact idempotency-key lookup. If the batch promise rejects after commit, the handler reconciles the persisted route and both notifications before returning an idempotent replay; if readback is absent/incomplete or unavailable, it does not blindly retry or claim success.

Unit tests simulate (1) durable commit followed by lost batch acknowledgement, (2) normal acknowledgement without extra read, (3) failure before commit, and (4) failure of both batch and readback. This is an adapter-level simulation, not yet a fault injected into the actual D1 `batch()` transport. The Worker TCP response-drop test remains separate and already verifies client acknowledgement loss after handler completion.


### Owner-approved dual vertical registration paths — 2026-10-31

The prior single registration-ancestry model is superseded by this owner decision. The platform's vertical registration-code component remains 20% of total platform commission, but it is split into two independent paths:

- **Customer path: 10% — SUPERSEDED 2026-11-06.** Customer ancestry is no longer commission-bearing; the full 20% vertical component is merchant-side only.
- **Merchant path: 20% — ACTIVE AFTER 2026-11-06.** The full vertical component is merchant-side only. Verified upstream merchant ancestry is resolved independently for each distinct merchant in the complete route, including the final executor; customer ancestry is not loaded.
- Each path uses the approved root-to-leaf geometric weights `1:2:4:8:16...`; each lower level receives twice the immediately higher level's weight.
- Historical two-path rule — SUPERSEDED 2026-11-06. There is no active customer path; the merchant path receives the full 20% vertical pool when eligible ancestry exists.
- If the vertical pool cannot be fully distributed across active merchant ancestry chains because of indivisible minor units, the exact remainder is classified as `referral_minor_unit_remainder`.
- The horizontal sale-route component remains a separate 20% pool shared equally among distinct source/referring merchants only; the final receiving/executing merchant is excluded. The full route remains evidence, including the terminal hop.

Implementation checkpoint on `feat/referral-settlement-audit-ledger-20261031`:
- The pure settlement planner now accepts separate verified customer and seller root-to-leaf ancestry lists and applies the two-path/fallback/remainder rules without mixing the horizontal route pool.
- Historical checkpoint: the earlier resolver loaded customer and seller ancestry independently. This was superseded on 2026-11-06; the active resolver excludes customer ancestry and loads merchant ancestry for the complete route cohort.
- The immutable snapshot retains merchant ancestry; migration 0153 now requires the legacy customer ancestry slot to remain empty. Migration 0144's merchant ancestry binding remains part of the route evidence contract.
- Pure planner, attribution, snapshot, SQLite migration-fixture tests were updated. They have **not** been executed in this environment. CI status must be checked on the final branch head before describing this slice as verified.

This historical two-path design is superseded by the approved 2.5% eligible gross-sale commission and 50% project / 20% vertical merchant referral / 20% horizontal merchant referral / 10% Association split. The target semantic is implemented by migration 0150 and source-only beneficiary membership is enforced by migration 0155. No reserve release, payout, or deployment is authorized.


### Dual-path shared-ancestor persistence constraint — 2026-10-31

The planner intentionally keeps customer-path and seller-path allocations separate. The existing `referral_tree_rewards` table has `UNIQUE(allocation_id, beneficiary_user_id)` and only one `child_user_id` / `depth_from_root` pair per reward. A referrer could theoretically appear in both the customer's and seller's verified ancestry chains. In that case, creating two reward rows would violate the unique constraint, while silently dropping one path or choosing one child identity would lose attribution evidence.

Historical dual customer/seller path persistence requirement — SUPERSEDED 2026-11-06. Customer path entitlements were removed by owner decision. The active model persists merchant-only path contributions in the append-only path ledger; no customer path is materialized.


### Verification update — 2026-10-31

GitHub reports `ci/circleci: verify = success` for the current PR #60 branch head `fdd98df9928a41e117d6c4832400c51f0c70f77f`. This is the first successful status observed on the head containing the dual customer/seller ancestry planner, seller ancestry resolver, version-2 snapshot extension, migration 0144, and corresponding regression fixture updates. This CI status is evidence for that exact commit only; it does not authorize merging, deployment, reserve release, or payout. PR #60 remains Draft and unmerged.


### Owner-confirmed ancestry subject exclusion and multi-merchant vertical allocation — 2026-10-31

The owner confirmed both outstanding rules:

1. The subject account whose ancestry is being resolved is **not** a beneficiary in its own chain. For A → B → C → D → E, where E is the customer or seller account on the order, only upstream referrers A/B/C/D receive weights 1/2/4/8. E is excluded. The chain contains verified upstream accounts only; do not weaken the database self-beneficiary guard.
2. The seller-side vertical component is allocated across the separate registration ancestries of every distinct merchant in the verified horizontal route cohort (the original and receiving merchants evidenced by the fulfilled route). Each merchant with a non-empty verified ancestry contributes one active chain. Split the seller-side vertical budget equally among active chains, then distribute each chain's budget independently using root-to-leaf weights 1:2:4:8... . A merchant without verified ancestry does not dilute the active chains.

Historical two-path split — SUPERSEDED 2026-11-06. The active vertical model is merchant-only:
- Customer side: 10% — DISABLED; customers have no referral entitlement.
- Merchant side: the full 20% vertical component, split equally among active merchant ancestry chains.
- If at least one eligible merchant ancestry chain exists, the merchant side receives the full vertical 20%, split equally among active merchant chains. If no eligible merchant ancestry exists, the full vertical pool is held for no-attribution surplus.
- If no eligible merchant ancestry chain exists, the vertical 20% goes to `no_referral_attribution` Budget Surplus.
- Any indivisible minor-unit remainder from equal splitting among active merchant ancestry chains goes to `referral_minor_unit_remainder` Budget Surplus. Never favor one chain with an extra unit.

The horizontal 20% remains an independent equal distribution among distinct source/referring merchants in the verified route evidence, excluding the final executing merchant. No route cohort is inferred from customer data or registration ancestry.

Implementation requirements now enforced on Draft PR #72: resolve and snapshot each route merchant's ancestry independently, including explicit empty ancestry for merchants with no referral parent; bind every chain to its exact merchant ID and verified edge sequence; retain separate merchant-only path allocations when a referrer appears in more than one chain. The append-only path-level reward evidence table and aggregate equality guard are implemented; all rows remain held and no payout is enabled.

The customer exclusion is distinct from the decision about multiple merchant chains: each merchant chain excludes its own subject merchant, but an upstream merchant referrer can legitimately appear in several merchant chains and must retain each path entitlement separately.


### Implementation refinement: seller ancestry is a cohort, not only the fulfilled seller — 2026-10-31

The earlier implementation checkpoint that loaded only `orders.merchant_id` as the seller-side vertical chain is superseded. The owner-confirmed rule requires one independent ancestry snapshot for every distinct merchant in the full verified route (all source and receiving merchants), including the terminal executor, because vertical merchant ancestry is separate from horizontal beneficiary eligibility. The current resolver derives that cohort only from persisted fulfilled route-participant evidence, then loads each merchant's upstream registration ancestry independently. For a sale without a stockout route, the cohort is the fulfilled order's seller only.

The planner now receives `verifiedMerchantAncestries[]`, ignores empty chains when dividing the seller-side vertical amount, splits the active seller-side amount equally among active chains, and applies 1:2:4:8... independently within each chain. A chain without a verified referrer does not dilute other active chains. The snapshot stores `sellerMerchantId` plus a `merchantAncestries[]` entry for every expected route merchant (including explicit empty ancestry arrays). Migration 0145 replaces the earlier single-seller guard and checks exact route-cohort coverage plus edge-chain binding.

The subject account is excluded from its own ancestry: each list contains only upstream referrers. Path allocations remain separate even if the same user appears in multiple chains; the future writer still requires append-only path-level reward evidence before it can aggregate one beneficiary's total held reward safely. The horizontal 20% remains its own equal-share pool and is not reused as the vertical cohort.

### Schema audit: reward uniqueness and unresolved route target — 2026-10-31

A direct review of migration 0064 and the later guards confirms the exact persistence constraints:

- `referral_tree_rewards` has `UNIQUE (allocation_id, beneficiary_user_id)`. It also stores one `child_user_id`, one `depth_from_root`, one `ancestry_snapshot`, and one `attribution_evidence` value per reward row.
- `transaction_referral_rewards` has `UNIQUE (allocation_id, beneficiary_merchant_id)`. It stores one required `referred_to_merchant_id` per beneficiary row.
- Migration 0122's reclassification table additionally has `UNIQUE (destination_kind, destination_id, component_key)`, and the settlement commit guard requires every held reward destination to match its reclassification exactly.
- Migration 0138 checks tree beneficiaries against the customer ancestry snapshot and transaction beneficiaries against the route merchant evidence. Migration 0145 separately validates each merchant ancestry chain in the settlement snapshot. These guards do not themselves provide a persistence key for multiple tree paths belonging to one beneficiary.

Therefore, the newly added planner regression case (same referrer in two merchant chains) is intentionally a planning-level case, not proof that the current reward schema can persist it. The existing unique constraint prevents one reward row per path. A safe future schema must keep one aggregate reward destination per (allocation, beneficiary) while persisting every path contribution in an append-only child ledger, including path kind, merchant subject (nullable only for the customer path), child account, depth, edge IDs, rule versions, path amount, and immutable evidence. The aggregate reward amount must equal the sum of its path rows; the settlement commit guard must verify this equality and ensure no untracked path rows exist. The path ledger and aggregate destination must be written in the same atomic D1 batch.

No migration is added in this checkpoint: the existing reward row's singular `child_user_id` and the exact aggregate/path relationship need a complete schema rebuild or a rigorously additive compatibility design, including all existing triggers and foreign keys. Do not drop or weaken the current uniqueness or immutability guards as a shortcut.

The transaction reward target semantic is now defined: `referred_to_merchant_id` is the beneficiary's first direct outgoing receiver in the exact order route. The 2026-11-05 owner correction further restricts new horizontal beneficiaries to source/original merchants only, excluding the final executing merchant. Migration 0150 stores nullable target compatibility; migration 0155 validates the source-only beneficiary set. Historical terminal rows remain unchanged.

**Checkpoint outcome:** schema audit complete; no financial writer, payout, reserve release, or schema constraint change performed. The atomic writer remains blocked on (1) path-level reward persistence design and (2) an evidence-backed `referred_to_merchant_id` mapping.

### Pure beneficiary aggregation with path preservation — 2026-10-31

The planner now also emits `treeBeneficiaryAggregates[]`. It groups positive merchant-only tree allocations into one aggregate amount per beneficiary while retaining a separate `pathContributions[]` entry for every merchant ancestry path, including merchant subject, depth, weight, and amount. Customer path rows are prohibited. This is a pure calculation output; it does not write database rows or resolve the persistence ambiguity by itself.

A regression assertion covers a shared referrer appearing in two merchant chains: the planner reports one aggregate beneficiary total while retaining both merchant-specific contributions. The path-level source amounts must sum to the aggregate amount. This prepares the accounting boundary for the future one-row reward destination plus append-only path-evidence ledger, but it is not a substitute for that ledger or its database guards.

### Additional blocker: route cohort is not yet sale-specific — 2026-10-31

The route-attribution review in `docs/P1-STOCKOUT-ROUTE-ORCHESTRATION.md` supersedes any assumption that the current route evidence query proves a sequential A → B → C path for one sale. Current route rows are origin-product attempts, each linked directly to the same original merchant/product; each order intent references one route row. The resolver builds the cohort by collecting fulfilled evidence from earlier attempts, including other orders. The existing test fixture explicitly includes those other orders. This may describe product-level alternative route history, but it does not prove that those merchants participated in this order's actual sequential route.

The horizontal beneficiary policy itself is settled: equal shares among distinct source/original merchants that referred the sale onward, excluding the final executing merchant. The missing prerequisite is the evidence model: explicit chain/hop lineage and an immutable order-specific ordered route snapshot, with each hop recording source and destination merchant/product. The settlement resolver must read only that order-specific snapshot. The writer remains blocked until route orchestration and migration tests prove A → B → C attribution while excluding other orders, unrelated chains, and later hops. System-recommended routes must create the same authenticated chain/hop and order-snapshot evidence as manually selected routes.

This route-lineage gate is independent of the tree reward path-persistence gate and the unresolved `referred_to_merchant_id` row semantics. All three must be resolved before transaction reward persistence is enabled.


## Additive path-contribution ledger — 2026-11-02

The earlier statement that no migration had been added is superseded by this additive design. Migration `0148_referral_tree_path_contributions.sql` preserves the existing one-financial-reward-per-beneficiary constraint and adds an append-only child evidence ledger; it does not rebuild or weaken `referral_tree_rewards`.

- One aggregate `referral_tree_rewards` row remains the only financial destination for each (allocation, beneficiary).
- `referral_tree_reward_path_contributions` records one row for each distinct verified merchant ancestry path contributing to that aggregate. It stores settlement/allocation/order, aggregate reward ID, beneficiary, merchant-only path kind, merchant subject, normalized subject key, immediate child/path endpoint, depth, exact geometric weight numerator, amount, currency, reward rule version, ordered edge IDs, ordered rule versions, and a versioned path snapshot. Migration 0153 rejects customer path inserts.
- Deterministic path identity is the canonical JSON tuple `[allocation_id,path_kind,subject_path_key,beneficiary_user_id]`; the idempotency key is the same identity. A unique constraint prevents retries or duplicate paths from creating duplicate contribution rows.
- The immediate child is the next user in the upstream ancestry; at the final depth it is the customer account or merchant subject endpoint. The existing singular `child_user_id` and `depth_from_root` on the aggregate reward remain compatibility projections of the first deterministic path (customer first, then merchant subject ascending). The child ledger is authoritative for all paths.
- Migration 0148 replaces the older customer-only beneficiary snapshot guard so merchant ancestry beneficiaries are accepted only when present in the exact immutable `merchantAncestries` snapshot.
- Each path row must match the preparing settlement, held aggregate reward, reserve reclassification, and exact customer/merchant ancestry arrays in the immutable snapshot. It cannot invent or substitute edge IDs, rule versions, beneficiary, child, subject, depth, or weight.
- Settlement commit is blocked unless every aggregate reward has one or more path rows, the path amounts sum exactly to that aggregate reward, the aggregate compatibility projection matches the deterministic primary path, and there are no orphan or extra path rows. Path rows are explanatory evidence only; they are not separate financial destinations and do not change the 50/20/20/10 split.
- Existing historical reward rows are not backfilled with fabricated paths. A settlement containing a legacy aggregate reward without path evidence cannot pass the new commit gate; historical facts remain untouched.
- Pure helper `materializeReferralTreePathContributions` derives deterministic rows from planner aggregates plus the resolver-produced schema-v2 attribution snapshot. Tests cover one beneficiary shared across customer and multiple merchant paths, merchant-only ancestry, mismatched amounts, missing snapshot paths, invalid weights, and deterministic identities.

**Current boundary:** schema and pure row materialization are implemented on the #62 branch; the atomic settlement writer is still not implemented. No reserve reclassification, settlement commit, release, payout, production migration, or financial activation is enabled by this work. Issue #63's immutable `referred_to_merchant_id` semantics remain a separate blocker for transaction-referral reward rows.


## Transaction-referral target semantics audit — 2026-11-02

Issue #63 remains a policy/schema decision gate; no migration or writer change is made for it in this checkpoint.

Source findings:
- Migration 0064 defines one aggregate `transaction_referral_rewards` row per `(allocation_id, beneficiary_merchant_id)`, but requires `referred_to_merchant_id NOT NULL`.
- The same migration makes `referred_to_merchant_id` immutable. The settlement writer is still not implemented, and no application consumer was found in the reviewed branch that currently reads this field.
- Snapshot v2 stores role-specific route evidence (`routeId`, `originalMerchantId`, `receivingMerchantId`, local `attemptNo`) and the distinct horizontal cohort. It does not retain the chain/hop ID or chain sequence in each route participant entry.
- Under the approved source-only horizontal cohort, an intermediate merchant can be both a receiver on hop N and the source on hop N+1. The aggregate reward row is intentionally unique per merchant, so a single scalar target cannot preserve all participant roles. The terminal receiver has no outgoing hop and is excluded from new horizontal rewards.

Recommended semantics for owner approval:
- Define `referred_to_merchant_id` as the direct receiving merchant for the first ordered hop in which this beneficiary is the source merchant.
- Make this field nullable. If the beneficiary is only a receiver and has no outgoing hop in this order's immutable snapshot, its value is `NULL`; do not use a self-reference or synthetic merchant.
- Add an append-only `transaction_referral_reward_route_participants` child ledger with one row per exact beneficiary/hop/role, storing route/chain/hop IDs, sequence, source and receiving merchants, role (`source` or `receiver`), and deterministic idempotency identity. This child ledger preserves all roles while the aggregate reward remains the only financial destination.
- Extend the order-specific settlement snapshot evidence to include chain ID, hop ID, and chain sequence for every route participant. Validate the child rows only against the exact immutable order snapshot; never infer from product/year/attempt cohorts.
- Keep the 20% transaction-referral pool equally divided among distinct source/original merchants that referred the sale onward, excluding the final executing merchant. The participant child rows explain all source/receiver roles; they do not multiply or change the equal-share amount.

This is the recommended interpretation because it gives the existing column a precise direct-next-hop meaning for each source/referrer, excludes terminal executors from new horizontal entitlements, and retains every source/receiver role in an append-only relation. It requires a SQLite table rebuild or equivalent additive compatibility migration to permit NULL, plus schema/snapshot/commit guards. Do not implement until the owner approves this meaning or supplies an alternative.


## Owner decision — 2026-11-06: customer accounts are buyers only

This decision supersedes every earlier customer-side referral allocation, including the former customer 10% vertical side, customer-only fallback, and customer ancestry reward snapshots. Historical design notes remain as historical context only; they are not the active commission policy.

- Customers participate as buyers only. Customer registration ancestry, customer referral codes, customer-side sharing, and customer identity must never produce referral beneficiaries or commission entitlements.
- The vertical registration-referral component is merchant-side only. Verified upstream merchant referrers in eligible merchant registration chains receive the full vertical component, split equally between active merchant chains and then distributed by the existing geometric root-to-leaf weighting. If no eligible merchant ancestry exists, the full component remains held and is classified to the appropriate owner-only Budget Surplus reason after all accounting guards pass.
- Horizontal transaction referrals remain merchant-only and must be backed by the immutable order-specific route evidence. The customer is never a route participant or reward beneficiary.
- Merchant ancestry resolution must verify that every beneficiary account has the merchant role. A customer-role account appearing in an edge chain makes the merchant ancestry invalid; the settlement writer must fail closed and keep the reserve held.
- Schema-v2 snapshot compatibility retains the legacy ancestry slot only as an empty value. New snapshots must contain empty customer user IDs, edge IDs, and rule versions. The runtime resolver does not query customer ancestry; the snapshot builder rejects non-empty customer ancestry; the database rejects new customer path rows and customer-only reward beneficiaries.
- The approved eligible gross-sale commission rate and component split remain unchanged: 2.5% total commission, split 50% project / 20% referral / 20% transaction referral / 10% Association. Buyer-pays-commission and existing Association rules are unchanged.
- No historical allocation is silently rewritten, no customer reward is automatically clawed back, and no reserve is released or paid by this policy change. Historical rows require a separately evidenced reconciliation decision.

Implementation checkpoint: merchant-only planner, attribution resolver, snapshot builder, path materializer, held settlement writer, migration guards, and focused regression fixtures have been updated on the Draft PR #72 branch. Exact PR #72 head `e0a30ae5e3e2797f28d8b2797f6b9eb3d1205550` reports CircleCI `ci/circleci: verify = success`, including the configured full test/build/security checks. This verifies the Draft branch only, not production D1 or payout readiness. No merge, production migration, payout, reserve release, or deployment is authorized.


## Latest horizontal entitlement correction — 2026-11-05

The 2026-11-05 owner decision supersedes the earlier 2026-11-02 interpretation that every distinct original and receiving merchant shared the horizontal pool.

- Only distinct source merchants that referred the sale onward are horizontal beneficiaries.
- The final receiving/executing merchant is excluded from horizontal reward entitlement.
- A→B: A receives the horizontal pool; B executes and receives no horizontal share.
- A→B→C: A and B share equally; C executes and receives no horizontal share.
- Full ordered route evidence and all merchant ancestry snapshots remain intact, including the final executor. This exclusion applies only to the horizontal transaction-referral component; vertical merchant registration ancestry is separate.
- The v2 immutable snapshot's `beneficiaryMerchantIds` is exactly the distinct set of `originalMerchantId` values from route participants. Migration 0155 enforces this set equality at insertion so a forged terminal beneficiary cannot reach the reward writer.
- Historical terminal reward rows and nullable targets are not rewritten. No payout, clawback, or retroactive reallocation is authorized.


## Current implementation state — 2026-11-06

The following supersedes the historical checkpoints above that described customer-side vertical attribution, an unresolved transaction target, or the absence of a settlement writer:

- Customer referral ancestry and customer reward paths are disabled. The vertical component is merchant-only and uses all route merchants' verified ancestry chains (including the final executor) as independent vertical paths.
- The horizontal component is divided equally among distinct source/referring merchants only. The final receiving/executing merchant is excluded from horizontal rewards but remains in route and vertical ancestry evidence.
- Migration 0155 validates that the schema-v2 `beneficiaryMerchantIds` exactly equals the distinct `originalMerchantId` set from route participants. It rejects terminal-executor injection, duplicates, missing source merchants, and malformed beneficiary arrays.
- The planner, attribution resolver, snapshot builder, merchant-only path materializer, and held settlement writer are present on Draft PR #72. A writer-level SQLite test now includes both a merchant registration chain and a customer registration chain, asserting only the merchant ancestry generates vertical rewards.
- The branch is not merged or deployed. Exact-head CI must pass after the current policy correction. All rewards remain held; no payout, reserve release, production migration, or historical reallocation is authorized.


### Exact-head verification after source-only horizontal beneficiary correction — 2026-11-06

PR #72 exact head `e0a30ae5e3e2797f28d8b2797f6b9eb3d1205550` reports CircleCI `ci/circleci: verify = success`. This exact head includes migration 0155, source-only horizontal beneficiary derivation, full-route merchant ancestry retention for the separate vertical component, customer-only ancestry exclusion, and regression tests for A→B→C (A and B rewarded; C excluded), one-hop A→B, forged terminal-beneficiary snapshots, and writer-level merchant-only vertical settlement. No production migration, release, payout, merge, or deployment occurred.


### TAHAWY customer-path fail-closed checkpoint — 2026-11-06

A second-pass audit found that the pure TAHAWY referral planner still contained the historical customer/merchant split even though new settlement snapshots and the minor-unit planner were merchant-only. The helper is now hardened independently: it rejects non-empty customer ancestry, non-zero customerTreeShareMinor, customerTreeRewards, or non-merchant path contributions; when merchant paths exist, the full exact TAHAWY vertical pool is distributed across merchant chains, otherwise it remains unearned. The former customer/merchant TAHAWY test was replaced with merchant-only conservation and forged-customer-input rejection coverage.

Exact PR #72 head 609f9681d3196062abe6a0260296fd5781a170ad: CircleCI ci/circleci: verify = success. No TAHAWY payout, conversion, or live wallet transfer occurred.


### Source reserve status versus net consumed balance — 2026-11-08

A targeted audit of migrations 0014–0041, 0082/0090, 0122/0123 and the referral settlement reader/fulfillment guards confirms that a committed referral settlement does **not** transition the original `commission_reserves` source row out of `reserved`. That is deliberate under the current append-only source-fact model: the reserve row remains the immutable gross source record, while `commission_referral_reserve_balances` reports gross, consumed, and pending amounts. After complete reclassification, the expected balance is gross=400, consumed=400, pending=0, so the net held amount is zero even though the source row's historical status remains `reserved`.

The fulfillment/replay guards correctly consume the `pending_minor` amount plus actual held reward/surplus destination rows, rather than summing the gross source reserve again. The Association reserve path is separate and still uses its own unreclassified pool accounting. Do not add a generic reserve-status update to the referral settlement or partial-reversal writer: it would rewrite source history and conflict with terminal immutability. Any future operator-facing balance must use the net view/destination ledger, not raw reserve status alone.

Added a regression to `tests/referral-reserve-reclassification-migration.test.ts` asserting that after a fully committed 400-minor-unit referral reclassification, the source reserve remains `reserved` while its balance view is gross=400, consumed=400, pending=0 (commit `b1c06bd5895a352cc2b27a5d6e5262a0b08c0ba2`). This test documents the distinction; exact-head CI verification is required.


### Concurrent duplicate settlement attempts — 2026-11-08

Added a concurrency regression to `tests/referral-settlement-writer-sqlite.test.ts`: two simultaneous calls for the same allocation and authenticated merchant must resolve as one new commit plus one idempotent repeat, with exactly one settlement header, exactly two component reclassification rows, one Budget Surplus destination, and the conserved reserve balance `gross=400, consumed=400, pending=0`.

The test uses the repository's SQLite-backed D1 adapter and exercises application-level interleaving plus the database uniqueness/atomic-batch guards. It is **not** a live Cloudflare D1 multi-isolate or distributed-concurrency test; that remains an explicit verification gap. Exact-head CircleCI `ci/circleci: verify` succeeded on test commit `bfb1ae7a8bcc38d57d3eecaecaad9df3ed464c78`. No production writer, migration, payout, reserve release, deployment, or merge changed.


### Cross-projection rollback fault injection — 2026-11-08

Added a SQLite-backed D1-adapter fault-injection test that creates a verified merchant ancestry (therefore producing a tree reward and path contribution), then aborts the batch at the `referral_tree_rewards` insert. The assertions require rollback of the settlement header, reserve reclassification rows, Budget Surplus destination, tree reward/path projections, and audit event; the reserve balance must remain gross=400, consumed=0, pending=400. This complements the audit-insert failure test, which used an unattributed reserve and therefore did not exercise rollback after reward projection writes.

Exact-head CircleCI `ci/circleci: verify` succeeded on test commit `73703e92b8924016948d978ba34a0d39bb429e46`. This remains SQLite adapter evidence, not a live Cloudflare D1 fault-injection run. No production settlement writer, schema migration, payout, release, deployment, or merge was changed.
