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

### Additional blocker: horizontal route-chain identity is not persisted (2026-11-05)

The current route schema stores each individual stockout edge in `stockout_referral_routes`, then links one pending order and one fulfilled sale to that individual route through `stockout_route_order_intents` and `stockout_route_fulfilled_evidence`. The route rows contain original/receiving product and merchant IDs plus `attempt_no`, but no stable route-chain/session ID, parent-route ID, predecessor evidence ID, or immutable ordered participant-path snapshot. The order-intent and fulfilled-evidence rows likewise point to one `route_id` only.

This is insufficient to prove the full horizontal path when the customer is rerouted more than once (for example, A → B → C). A fulfilled sale on B → C proves B referred that specific sale to C; it does not by itself prove that A was an earlier participant in the same customer route. Joining unrelated route rows by product identity, merchant identity, attempt number, timestamps, or a shared canonical product would be inference and can incorrectly reward a different customer or sale.

Required design before a transaction-referral resolver or writer:
- Introduce a durable route-chain identity created at the first route and propagated unchanged through each subsequent reroute and route-aware order intent.
- Persist each edge's predecessor/parent route identity and a monotonically ordered hop index, with uniqueness constraints preventing duplicate hop numbers, forks, cycles, or cross-chain attachment.
- Bind each fulfilled order/evidence row to exactly one chain and hop; preserve the immutable complete path snapshot used for entitlement.
- Resolve eligible horizontal referrers from that verified chain only, excluding the final executing merchant as the self-referrer, and preserve each participant's role.
- Add tests for A → B → C, separate unrelated chains for the same canonical product, fork/replay attempts, route-chain ID substitution under an order idempotency key, and a downstream fulfilled order with missing predecessor evidence.

This is a schema-level evidence gap confirmed by inspecting migrations `0108` and `0120`; no route-chain identifier or predecessor relation is defined there. Do not derive a chain from `attempt_no` or timestamps. No migration or runtime behavior was changed by this finding.

### Proposed route-chain data contract — design checkpoint (2026-11-05; not migrated)

The chain must represent one stockout-routing lineage for one origin-product stockout episode, not a guessed grouping of unrelated route rows. An order may use any verified hop in that lineage. Each order's attribution evidence must snapshot the exact prefix of the lineage ending at the route edge that selected its executing merchant. This preserves the horizontal policy: for A → B, A is the prior referrer and B is the executor; for A → B → C, A and B are prior referrers and C is the executor. The final executing merchant is never included as its own horizontal referrer.

**Candidate relational model:**

1. `stockout_route_chains` — immutable chain identity, initial origin product/merchant, canonical product identity, manufacturing year, creation time, and a terminal/closed marker controlled only by a valid route transition. Chain ID is created on the first edge and is propagated unchanged.
2. Extend `stockout_referral_routes` with `route_chain_id`, nullable `parent_route_id`, and `hop_index`. Preserve existing `attempt_no` as the per-origin-product retry/route sequence; it is not the chain hop. For a root edge, parent is NULL and hop is 1. For every child edge, the parent's receiving product and merchant must exactly equal the child's original product and merchant, canonical identity/year must match, and child hop must equal parent hop + 1.
3. Enforce one edge per chain/hop, at most one child edge per parent, no self-parent, no cycles, no cross-chain parent, no chain identity substitution, and no more than the approved three reroutes. Use a partial unique index for non-NULL parent IDs plus a unique `(route_chain_id, hop_index)`; validate all lineage facts in database triggers, not only in application code.
4. Extend `stockout_route_order_intents` and `stockout_route_fulfilled_evidence` with the chain ID and terminal hop. At intent insertion, resolve the exact verified chain prefix from the selected route through its root, check that the order is for the terminal route's receiving product/merchant, and persist a canonical, ordered, immutable path snapshot containing each edge ID, hop, origin product/merchant, receiving product/merchant, canonical identity, and the attribution-rule version.
5. Fulfilled evidence must bind to the same order, allocation, route intent, chain, terminal hop, and unchanged path snapshot. A downstream order with a missing predecessor, non-contiguous hop, wrong product/merchant handoff, or mismatched snapshot must fail closed. Reversal/return evidence remains separate and append-only.

**Important separation of counters:** current `attempt_no` is constrained per `original_product_id` and records the local route attempt. It cannot be repurposed as a chain hop because A → B followed by B → C uses different origin products and can both legitimately be local attempt 1. Add `hop_index` separately; do not infer a parent from attempt number, product match, timestamp, or order chronology.

**Migration and rollout order:**
- First add nullable chain columns/tables and read-only compatibility paths; do not backfill legacy rows by inference. Mark legacy routes as `legacy_unlinked` or leave their chain ID NULL.
- Add a new server-side route-chain creator/resolver that creates root chain + first route atomically, and propagates chain ID/parent/hop on later reroutes. It must derive all product/merchant/canonical facts from database rows and preserve current origin-merchant no-cancel/no-reroute authority.
- Add chain-aware order intent and fulfilled evidence writers with immutable path snapshots. Existing route-intent rows remain legacy/unlinked and are not eligible for horizontal attribution.
- Only after populated-upgrade tests, trigger tests, real Worker/D1 batch rollback, retry/replay, concurrent reroute, and cross-chain isolation pass may the pure settlement resolver consume chain snapshots. The separate reserve reclassification and payout gates remain unchanged.

**Required adversarial tests:** A → B → C produces ordered referrers [A,B] and executor C; sale at B produces [A] and executor B; two same-canonical-product chains never cross-attribute; duplicate hop/fork/cycle/parent substitution is rejected; chain ID cannot change under route or order idempotency keys; local attempt 1 on B → C is still hop 2; missing predecessor and non-contiguous hops reject; order snapshot is immutable across later chain extension; one chain may support multiple independent order intents without duplicating the route edge; and a downstream order cannot use a chain prefix that was not the verified path at intent time.

This is a proposed schema and acceptance contract only. No migration, backfill, API writer, reward resolver, or financial entitlement was changed or enabled in this checkpoint.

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

## Migration-test coverage audit — 2026-10-28

The test suite was expanded to five tests in `tests/referral-reserve-reclassification-migration.test.ts`. The fifth test constructs a fulfilled v2 allocation with the full held referral reserve, rejects invalid source/order/currency/direct-commit attempts, rejects reward rows without exact reclassification facts, verifies exact tree and transaction component caps and aggregate conservation, rejects duplicate allocation settlement and post-commit reclassification, and commits a complete settlement only after both component totals and every held destination reconcile. It also checks append-only and immutable facts. The corrected 2.5% fixture was included in code commit `8a3910bb24bfa449ca2cc257d6e8797b3219a5da`; CircleCI `ci/circleci: verify` reported success ([run](https://app.circleci.com/workflow/22c0f226-6b9e-41a3-be60-2270db0a962b/job/b6912cd1-d221-48fd-ba26-a6bf8bab75c4)).

Remaining test gap: the suite does not prove Cloudflare D1 batch rollback semantics for a failure after one or more settlement writes. The successful SQLite migration test is database-trigger evidence, not proof of production D1 concurrency or request-path atomicity. Add a real Worker/D1 integration test that injects a failure after an early destination write and proves that no partial settlement, reward, surplus, or reclassification rows survive. Do not claim this behavior verified until that test runs against the Worker/D1 adapter.

The settlement writer also remains blocked by missing horizontal route-chain attribution evidence described below. Do not implement it until the route-chain identity and beneficiary rules are owner-approved and persisted evidence can resolve the complete path without inference.
