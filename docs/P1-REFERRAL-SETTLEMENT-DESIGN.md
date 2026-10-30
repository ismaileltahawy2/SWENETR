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

## Owner decision gate — transaction-referral beneficiary after stockout reroute

**Decision status: unresolved; do not encode an attribution rule in a runtime settlement writer yet.** When an original merchant's product is out of stock and the order is completed by a rerouted merchant, the 20% transaction-referral component needs an explicit owner-approved beneficiary rule. The currently documented evidence proves which route and fulfilled order are linked; it does not itself decide who owns the commission.

Options to decide explicitly:

1. **Original merchant** — the merchant who initiated/accepted the reroute receives the transaction-referral component.
2. **Fulfilling merchant** — the merchant whose inventory actually fulfilled the order receives it.
3. **Defined split** — divide the component between original and fulfilling merchant(s), with exact percentages, eligibility rules, and deterministic minor-unit remainder handling written down.

Before implementation, record the selected option, whether it applies identically across all reroutes (up to the existing route limit), how ineligible parties are handled, and whether the component becomes Budget Surplus when no eligible beneficiary exists. Preserve the existing 20% component cap and combined 40% reserve regardless of the choice. This is a policy decision, not something to infer from route evidence or caller input.

## Route-to-order evidence — reconciled checkpoint (2026-10-29)

The original 2026-10-27 note below described a gap in migration 0108. That gap has since been partially closed by migration 0120, `stockout_route_order_evidence`, and the fulfillment path in `src/lib/api/commerce.functions.ts`. Treat the older note as historical, not as a statement of current schema.

Verified by source inspection:

- `stockout_route_order_intents` links one pending order to a route, snapshots original/receiving products and merchants, canonical identity, manufacturing year, and idempotency key; `order_id` and `idempotency_key` are unique.
- `stockout_route_fulfilled_evidence` links the route intent, fulfilled order, and commission allocation; `order_id`, `allocation_id`, and `route_intent_id` are unique.
- Insert guards verify the pending/fulfilled order, receiving product and merchant, canonical identity, route state, and matching commission allocation. Both evidence tables are immutable and append-only.
- The fulfillment transaction inserts the fulfilled evidence only when the matching route intent and fulfilled order/allocation are present.
- The schema and writer establish route-to-order evidence; they do **not** implement the complete transaction-referral settlement writer or authorize payouts.

Remaining limits:

- Do not create transaction-referral rewards from route existence alone. A future writer must consume the persisted fulfilled-evidence row and independently resolve the eligible merchants from trusted database facts.
- Keep registration-tree ancestry separate from transaction-referral route attribution.
- The 40% reserve must not coexist with replacement rewards/surplus as double-counted active value. Reclassification, reward creation, surplus creation, settlement commit, and idempotency must remain atomic and conserved.
- Return/cancellation/reversal compensation and concurrent duplicate settlement behavior still require explicit end-to-end coverage before settlement is accepted.
- No runtime test was run as part of this documentation review; these findings come from reading migration 0120, the fulfillment writer, and existing test source.

The following earlier proposal is retained as history of the design idea. Its two-table route-intent/fulfilled-evidence structure is now represented by migration 0120, but the remaining settlement and compensation gates above are still open.

### Historical proposed route-to-order evidence contract

The design called for two append-only relations: one for the route selected when an order is created, and one for evidence that the same order later reached fulfilled state. A single row should not represent both a pending intent and a completed sale through a mutable status field.

- Route-intent relation: stable intent ID, `route_id`, `order_id`, idempotency key, and immutable route/product/merchant identity snapshot captured when the pending order is created.
- Fulfilled-evidence relation: stable evidence ID, `route_id`, `order_id`, `allocation_id`, evidence timestamp, and verified route/order identity; require a matching prior intent.
- A unique constraint on `order_id` prevents one order from being attributed to multiple routes. `route_id` is not unique because one route may plausibly lead to multiple independent customer orders.
- Insert fulfilled evidence only after the order is `fulfilled`, the commission allocation exists for that same order, and product, merchant, canonical identity, and route intent all match.
- Preserve append-only evidence and use a separate compensating path for returns or reversals. The eventual reward writer and reserve reclassification must share one transaction and idempotency contract.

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

The verified order evidence currently binds one order to one selected route and snapshots both `original_merchant_id` and `receiving_merchant_id`. The reward table separately stores `beneficiary_merchant_id` and `referred_to_merchant_id`, but no existing implementation defines which side of a stockout reroute is the 20% transaction-referral beneficiary. Do not infer the answer from column names or route history: it changes merchant entitlements. Before enabling the runtime writer, the owner must confirm whether the beneficiary is (a) the original merchant who initiated the reroute, (b) the receiving merchant who fulfilled the sale, or (c) an explicitly defined equal split across both/other order-evidenced route participants. Until that decision is recorded, the pure planner can be tested with verified IDs, but production attribution and reward writes must remain disabled. Registration-tree attribution remains independently resolvable from the fulfilled customer's `customer_user_id` and verified `referral_tree_edges`; absent/invalid ancestry routes that component to the truthful referral-surplus reason rather than a partial reward.

## Evidence status correction — 2026-10-28

This addendum supersedes the 2026-10-27 statements above that described route-to-order evidence as not yet migrated. The active branch now contains:

- `migrations/0120_stockout_route_order_evidence.sql`: append-only route-intent rows bind a notified route to its exact pending receiving-product order; fulfilled-evidence rows bind the same intent to a fulfilled order and its commission allocation.
- `migrations/0129_stockout_intent_order_idempotency_immutable.sql`: prevents rewriting an order's idempotency key after its route intent is recorded.
- `src/lib/api/commerce.functions.ts`: `placeOrder` accepts optional `stockoutRouteId`, resolves the route from the database, creates the intent in the order batch, and fulfillment attempts to insert the matching fulfilled-evidence row. The fulfillment guard checks that routed orders have matching evidence.
- `tests/stockout-referral-routes-migration.test.ts`: contains regression coverage for route intent identity/idempotency and fulfilled-evidence linkage.

These are repository-level implementation facts; they do not by themselves prove the live test suite passed on every branch or establish that stockout evidence is sufficient for a referral payout. The current CI status for commit `9a4b097649e0b6c7d95a2638f5b4f61c67dea1e2` is **success** as of 2026-10-28 17:00:34 UTC.

The separate beneficiary-level referral settlement writer remains unverified. Migration `0122_referral_reserve_reclassification_ledger.sql` defines the settlement/reclassification tables and fail-closed guards, but its own header explicitly says it adds no runtime writer. Do not interpret the route evidence work as enabling reward settlement or payout. Before implementing that writer, inspect the full commit-batch behavior and add end-to-end tests for atomic settlement, duplicate requests, conditional zero-row writes, and rollback. Payout remains disabled.

## Migration-test coverage audit — 2026-10-28 (historical; corrected 2026-10-29)

The initial 2026-10-28 source audit described two top-level tests. That count and its blanket coverage conclusions were superseded by the 2026-10-29 re-review below: the current `tests/referral-reserve-reclassification-migration.test.ts` on `fix/commission-reserve-terminal-states` has five top-level tests, including a populated fulfilled-allocation fixture and a successful `preparing → committed` path with conserved held destinations.

The remaining gaps are not the absence of all successful settlement coverage. They are specifically:
1. No Worker/D1-adapter proof that a later conditional write failure atomically rolls back the settlement header, reclassification, rewards, and surplus while leaving the reserve held.
2. No API-level proof that duplicate settlement requests return the prior result without duplicate ledger writes, or that a conflicting idempotency-key replay is rejected.
3. No concurrency test proving exactly one competing request can consume a reserve.
4. The owner-level beneficiary policy for stockout transaction-referral rewards remains unresolved.

These findings are from source inspection; no local Bun test run is claimed here. The migration test passing in CI does not prove runtime settlement behavior end-to-end. Do not implement the settlement writer until the integration-test gates are addressed and the beneficiary policy is explicitly owner-approved.

## Test coverage reconciliation — 2026-10-29

A fresh source review of `tests/referral-reserve-reclassification-migration.test.ts` on `fix/commission-reserve-terminal-states` finds **five top-level tests**, not the two described in the 2026-10-28 audit above. The fifth test contains a populated fulfilled-allocation fixture and exercises several additional cases, including rejection of incomplete commit, mismatched/invalid reclassification facts, duplicate reclassification idempotency/destination, successful `preparing → committed` after conserved held destinations exist, post-commit write rejection, and conservation of the full 40% reserve. The earlier audit's blanket statements that no successful populated settlement or preparing-to-committed path is covered are therefore stale and superseded by this correction.

Remaining gaps are narrower and still material: this migration test does not prove that a production runtime writer performs an atomic D1 batch with rollback after a later write fails; it does not prove API-level duplicate settlement requests return the prior result; and it does not resolve the human policy gate for who receives the transaction-referral share after stockout rerouting. SQLite migration coverage is not equivalent to Worker/D1 adapter integration. No runtime settlement writer or payout is enabled by these tests. This is a source audit only; no local Bun test run is claimed here.

## Next integration-test gate — required before any runtime writer

The next implementation step is test-first and must remain separate from payout. Add Worker/D1-adapter tests (not only raw SQLite migration tests) for these cases before writing a settlement handler:

| Case | Required assertion |
| --- | --- |
| Atomic rollback | Seed a fulfilled v2 order, exact held 40% referral reserve, and verified attribution. Force a later conditional write in the batch to fail. Assert no settlement header, reclassification, reward, or surplus write remains and the reserve remains fully held. |
| Conditional row counts | Simulate a stale/missing source reserve or a destination insert that fails its precondition. The operation must reject instead of treating a zero-row write as success. |
| Duplicate request | Repeat the same idempotency key after a successful held settlement. Return the existing committed settlement/result and do not create extra rewards, surplus, or reclassification rows. |
| Conflicting request | Reuse an idempotency key with a different allocation/order or attribution snapshot. Reject without modifying the first result. |
| Concurrent attempts | Race two requests against the same allocation/reserve. Exactly one can consume the reserve; the other returns the prior result or a controlled conflict, with aggregate conservation intact. |
| Attribution evidence | Reject a transaction-referral beneficiary without a persisted verified fulfilled-route link; do not accept a referral-code string or caller-provided merchant ID as evidence. |
| Payout boundary | Verify all created entitlements remain held and that no test path marks them paid or transfers money. |

For every failure case, assert the persisted state after the operation—not just that the promise/query throws. Keep the test fixture isolated and use the repository's actual Worker/D1 adapter and batch semantics. Until these tests pass and the transaction-referral beneficiary policy is explicitly approved, keep the runtime writer absent and the existing fail-closed guards unchanged.


## Verification status reconciliation — 2026-10-29 10:11 UTC

- Latest checked CircleCI status for this documentation branch's current head commit `0ea6af147e5bff0aec2be5d25750ba75e765c69a` is **success** (verify job: https://app.circleci.com/workflow/00c61d18-0638-4314-ac1c-1545c7b7329c/job/97f6507a-c972-4fc2-87de-1ed028d4bcfb). This supersedes the older commit-specific status noted below; it is CI evidence for this branch commit, not a claim that local tests were run or that the PR is merged.
- PR #39 commit `69ce3222450f4edc9c8d468b2a00a4a5c8177f51` currently reports **failure** in CircleCI (https://circleci.com/gh/ismaileltahawy2/SWENETR/2609). The failure details remain unavailable through the connected GitHub status response, so its cause is **unknown**, not diagnosed.
- PR #40 is a separate open draft with the stronger malformed-timestamp transition test. Its earlier reported successful CI run is separate evidence and does not repair or merge PR #39 automatically.
- No new settlement runtime code, payout path, production deployment, or live financial operation is enabled by this status update.


## Verification status reconciliation — 2026-10-29 10:14 UTC

- Documentation branch head `a74d9044e832f63a51b6eaba3848703849f848be` now reports CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/ceb0187a-918a-440d-af2d-94a027e08a2f/job/cedcecfc-da84-44ff-bfab-39e2d402d1c0. This supersedes the earlier pending observation. It verifies the configured CI job for that exact commit; no local test execution or merge is implied.
- PR #39 remains an unresolved failed CI result for commit `69ce3222450f4edc9c8d468b2a00a4a5c8177f51`. Its added malformed-timestamp assertion targets an already committed settlement, where the immutable-header guard rejects updates regardless; PR #40 separately adds a stronger preparing-to-committed transition attempt. PR #40's exact commit has a successful CI status. Keep PR #39's failure cause unknown until logs are available.
- The current schema guard validates `datetime(NEW.committed_at) IS NULL` during the permitted preparing-to-committed header update, and the transition test is on PR #40. No runtime writer, payout, merge, deployment, or live financial operation is enabled.


## Verification checkpoint — 2026-10-29 10:33 UTC

- Commit `fe94221e69cbeb5c26f03be4656df0e623c5d4a9` (owner decision gate in this document) now reports CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/c30a4a8a-4f1b-47b5-bcb1-f1dc16441210/job/76ac0079-5ca9-4c17-b20c-b61eb3441133. This status belongs to that exact commit; it does not certify later commits or imply merge.
- Source review confirms `buildReferralSettlementPlan` is a pure planner: it validates safe-integer aggregate/component conservation and produces deterministic reward/surplus plans, but does not write to a database. A repository code search did not locate a Worker/D1 settlement adapter implementing atomic reclassification, duplicate-result replay, and concurrent-settlement control. Treat this as a search finding, not proof that no implementation can exist outside the searched paths.
- The required Worker/D1 atomicity, idempotency, conflict, concurrency, and post-failure state assertions remain a release gate. No local Bun test run is claimed; no settlement writer, payout, merge, or deployment is enabled.
