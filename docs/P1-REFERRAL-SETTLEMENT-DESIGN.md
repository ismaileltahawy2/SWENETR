

## 0. Current-policy override and legacy-reader warning — 2026-11-27

This file is a historical V2/V3 implementation and compatibility record. The following statements anywhere below are **not** instructions for new orders, new writers, or new settlement: combined 40% referral reserves as a policy model; `commission-split-v2-50-20-20-10` as current semantic authority; cross-mechanism transfer between vertical and horizontal; 4:2:1 new-order weighting; old three-path V3 enrollment/settlement acceptance; or claims that the full V3 three-path settlement is the current policy. Preserve those behaviors only when replaying records whose immutable snapshots explicitly select those versions.

For all new orders, use the canonical 2.50% gross commission, buyer 1.25% / seller 1.25% payer split, and destinations 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical two-sided. Horizontal and vertical are independent; verified absence is resolved only inside its own mechanism, and unverified evidence is held. Vertical weighting is root-to-leaf 1:2:4:8:... with one verified ancestor per depth and executor/principal exclusions. Budget Surplus receives only policy-confirmed unearned components and genuine indivisible allocation remainders. The active V4 pending-plan contract and its implementation/acceptance status are described in the canonical baseline and architecture governance queue; this historical document does not establish V4 persistence, funded journal posting, promotion, payout, or runtime acceptance.

> **HISTORICAL IMPLEMENTATION / V2–V3 COMPATIBILITY RECORD — NOT CURRENT POLICY AUTHORITY (2026-11-27).** The detailed V2/V3 design below is retained to explain existing schema, historical snapshots and replay compatibility. New referral policy and new-policy architecture are governed by [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and the independent V4 planner. V3 cross-mechanism transfer semantics must not be used for new allocations.

# Current owner-policy amendment — 2026-11-24

The destination policy for new settlement versions is resolved: 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical, with the vertical pool split 10% per transaction side. If one vertical side is authoritatively absent, its share moves only to the other eligible vertical side; if both are absent, the full vertical pool moves to Budget Surplus. Horizontal and vertical pools are independent and never transfer between one another. Any amount without an eligible beneficiary goes immediately to the separate Budget Surplus ledger. Both transaction principals are excluded from referral rewards; the executing merchant receives no horizontal share. An indivisible remainder from the equal vertical split goes to Budget Surplus.

Historical V3 settlement plans retain their original cross-mechanism transfer semantics and must not be reinterpreted. New policy uses the pure V4 minor-unit and TAHAWY planners in `src/lib/commerce/referral-v4-settlement-plan.ts`. These planners and tests are committed. Migrations 0280–0281 and gate-closed fulfillment snapshot the approved destination version and evidence-bound V2 plan in the pending vault, normalize every destination line, and persist a separate pending Budget Surplus entitlement subledger; pre-0280 orders remain not_snapshotted. These pending entries are not funded cash. The V4 referral planners are not yet connected to complete all-destination settlement persistence, funded cash/TAHAWY posting, exactly-once promotion or reconciliation. This document's older V2/V3 implementation checkpoints remain historical. No payout, reserve release, production migration or financial activation is authorized.

---

# P1 Referral Settlement — Design Gate

**Status:** V3 persistence and held-settlement implementation present behind opt-in; payout and production activation remain disabled. Historical design-gate sections below are retained as audit history and are superseded by the 2026-11-08 controlling checkpoint.  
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

### Route-chain model correction — per-journey path, reusable route edges (2026-11-05)

A deeper source/lifecycle review exposed a cardinality issue in the earlier candidate above: `stockout_referral_routes` represents a reusable merchant-to-merchant route edge for a stockout listing, not one customer's route journey. The same edge may legitimately be used by many customers and may be reached from different upstream routes. Therefore, putting one globally unique `route_chain_id` and one `parent_route_id` directly on the route edge would incorrectly force a reusable edge to have only one parent and would prevent independent journeys from sharing it. **The earlier candidate to store a single chain/parent on each route row is superseded and must not be implemented.**

The durable chain identity belongs to a specific route traversal / customer order intent. Keep `stockout_referral_routes` as reusable immutable route edges. Add a separate journey/path relation that composes selected edges for one checkout attempt:

1. `stockout_route_chain_sessions` — stable journey ID, starting route ID, session idempotency key, initiating actor/customer context where appropriate, status, created timestamp, and a versioned resolution policy. It represents one attempted traversal, not a global route edge.
2. `stockout_route_chain_hops` — one row per selected route edge in that journey, with `chain_id`, `hop_index`, `route_id`, and nullable `predecessor_hop_id`. Enforce unique `(chain_id, hop_index)` and unique `(chain_id, route_id)`; do **not** make `route_id` globally unique and do not enforce one global child per route. The same reusable route edge may appear in multiple independent journey sessions.
3. Validate each consecutive handoff inside one session: previous edge's receiving product ID and receiving merchant ID must exactly equal the next edge's original product ID and original merchant ID; canonical identity and manufacturing year must remain equal; hop indexes must be contiguous; reject repeated edges, cycles, and any cross-session attachment.
4. A journey session is created/resolved server-side from the selected initial route and the currently valid downstream route choices. Client-supplied route IDs are requests only; the server must re-read every route, status, merchant, product, stock, canonical identity, and notification facts. If multiple downstream routes are eligible, use the already-approved trusted-merchant selection rule (origin merchant selection or system recommendation); do not silently pick an arbitrary row or let an untrusted client redefine the route.
5. Bind the pending order intent to exactly one journey session and its terminal hop. Store an immutable ordered path snapshot with every route ID, hop, origin/receiving product and merchant, canonical identity, manufacturing year, route status/evidence, and resolution-rule version. The snapshot is the exact prefix used for that order; later route creation, stock restoration, or another customer's journey cannot rewrite it.
6. Fulfilled evidence must bind the same order, allocation, intent, journey ID, terminal hop, and unchanged path snapshot. A missing predecessor, invalid handoff, stale/unnotified route, stock/merchant mismatch, or changed snapshot fails closed. Reversal/return evidence remains separate and append-only.

**Lifecycle implications from the current code:**

- `createStockoutReferral` creates reusable route edges and notifications. It currently derives `attempt_no` per `original_product_id`; this local counter is not a customer journey hop.
- `listPublicStockoutRouteOptions` currently returns individual route edges and filters for a receiver with positive stock. It cannot represent a complete multi-edge path where an intermediate receiver has since become out of stock.
- `placeOrder` accepts one `stockoutRouteId`, validates one edge, and writes one `stockout_route_order_intents` row.
- Fulfillment writes one edge-level `stockout_route_fulfilled_evidence` row. Neither intent nor evidence currently records a complete multi-edge journey.
- A route edge may be shared by many customers and may be reached from different upstream routes. Journey/path rows must therefore be separate from reusable route-edge rows.

**Counter semantics:** preserve `attempt_no` exactly as the per-origin-product route-attempt sequence. The proposed `hop_index` is per journey session and counts selected edges along one customer's actual path. These are not interchangeable. The approved three-reroute rule remains authoritative; the resolver must enforce the existing per-origin attempt guards and the approved overall reroute ceiling without inventing an alternate limit.

**Migration and rollout order:**
- Add nullable journey references / new path tables additively; do not backfill legacy route edges into guessed journeys. Existing order intents/evidence remain valid single-edge historical evidence, not full-chain evidence.
- Add a server-side path resolver that begins with a selected eligible route, follows only valid, explicitly selected or policy-resolved downstream edges, and persists the journey + ordered hops + order intent atomically.
- Extend checkout idempotency to bind the same journey/path snapshot; same key with a different route path must reject. The order must not reserve stock against an intermediate product that is currently unavailable.
- Extend fulfillment evidence and terminal sentinel checks to verify the exact journey and immutable path snapshot before the order can be considered fully evidenced.
- Keep the existing one-edge route API compatible during additive rollout; mark it legacy/single-edge and never claim it proves a multi-hop path.
- Only after populated-upgrade, replay, cross-customer isolation, shared-edge reuse, multi-candidate selection, failure injection, and real Worker/D1 concurrency/rollback tests pass may the referral resolver consume journey snapshots. Reserve reclassification and payout gates remain unchanged.

**Required adversarial tests:** A → B → C yields one journey with two ordered edges and prior referrers [A,B] when C executes; a sale executed by B on A → B yields [A]; the same A → B edge may be reused by two customers without cross-attribution; two different upstream paths may share the same downstream B → C edge without mutating each other; same-canonical-product but non-contiguous product/merchant handoffs reject; two eligible downstream routes require the approved selection policy and cannot be selected by a tampered client; duplicate hop/cycle/cross-session attachment rejects; checkout idempotency key cannot be reused with a different path; `attempt_no=1` on B → C can still be journey hop 2; order snapshot remains unchanged after new routes are added or inventory changes; missing predecessor evidence rejects; and no order is reserved on an intermediate product that is out of stock.

This is a corrected design-only contract. No journey migration, backfill, route resolver, order writer, reward resolver, or financial entitlement was changed or enabled.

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

The owner has resolved horizontal referral eligibility: the 20% horizontal pool is shared equally among verified distinct prior/referrer merchants participating in the order-bound stockout/reroute path; the executing/fulfilling merchant is excluded. It is not a referral-code or customer-link path. The current V2 destination planner receives the eligible merchant IDs from the fulfillment-time channel-availability snapshot and captures them with the vault plan. Production reward posting remains disabled until V4 settlement persistence and Budget Surplus writers are implemented and verified. Registration-tree attribution remains independently resolvable from the fulfilled customer's `customer_user_id` and verified `referral_tree_edges`; absent/invalid ancestry routes that component to the truthful referral-surplus reason rather than a partial reward.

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


### Runtime contract gap confirmed in source — 2026-11-05

The journey-session design above is not implementable by adding tables alone. A source review of `src/lib/api/commerce.functions.ts`, `src/routes/index.tsx`, migrations `0108` and `0120`, and `tests/stockout-route-storefront-contract.test.ts` confirms these current single-edge contracts:

- `listPublicStockoutRouteOptions` returns individual route IDs and requires each selected edge's receiving product to have positive stock. It does not return a validated downstream path or a journey/session identifier.
- The storefront submits one `stockoutRouteId`; `placeOrder` accepts and validates one route edge only.
- `stockout_route_order_intents` and `stockout_route_fulfilled_evidence` persist one `route_id` each. The fulfillment guard verifies evidence for that one edge, not an ordered multi-hop path.
- The existing route-choice query is not a path resolver. In particular, it cannot safely continue through an intermediate merchant/product that has become out of stock, nor prove that the next edge is a valid handoff from the preceding edge.

Required runtime/API contract before any multi-hop reward attribution:

1. Replace the public single-edge option contract with a server-resolved route journey preview. The request may identify the initial product/route and customer intent, but the server must discover and validate the full currently eligible path; the browser must not define trusted participants or hop order.
2. Return an opaque journey/session ID plus a display-only ordered preview. Do not expose a client-authoritative list that can be edited and submitted as entitlement evidence.
3. Change order placement to bind the idempotency key to the journey/session ID and terminal product. Replays with a different journey, terminal product, or path version must fail closed. A retry with the same key must return the same order and same immutable path snapshot.
4. At each hop, validate exact product/merchant handoff, canonical identity, manufacturing year, route notification/status, stockout condition for continuation, and the approved maximum of three reroutes. If multiple downstream edges qualify, apply the owner-approved trusted-merchant selection rule or return an explicit ambiguity requiring system resolution; never choose an arbitrary SQL row.
5. Store the resolved path snapshot atomically with the order intent. Fulfillment evidence must reference the same session, intent, allocation, terminal hop, and snapshot hash/version. It must not reconstruct the path from current product or route rows after checkout.
6. Update storefront contract tests, API retry tests, migration tests, and authenticated Worker/D1 integration tests together. Required cases include A→B→C, two customers sharing the same reusable edges, two unrelated journeys for the same canonical product, intermediate stockout, stale notification, ambiguous downstream choice, idempotency-key substitution, terminal merchant exclusion, and failure after an early D1 batch write.

**Implementation status:** source inspection and design contract only. No journey tables, path resolver, storefront changes, order API changes, or multi-hop evidence writer have been implemented by this review. The existing single-edge path must remain the only accepted behavior until the new contract is implemented and verified end-to-end. No reward settlement or payout is authorized.


### Additive schema design constraints — 2026-11-05

The migration must model a customer/order journey separately from reusable route edges. The existing `stockout_referral_routes` row is an immutable merchant-to-merchant edge and may be referenced by more than one independent customer journey. Therefore, do **not** add a single `journey_id` column to that edge as its ownership key, and do not impose global uniqueness on `route_id` in the journey-hop relation.

Proposed additive relations (names are design identifiers, not yet migration files):

- `stockout_route_journeys`: one row per checkout journey; opaque ID, initial product and merchant, canonical product identity, manufacturing year, state, creation timestamp, and a unique journey-creation idempotency key. Journey identity and initial product facts are immutable.
- `stockout_route_journey_hops`: one row per selected edge in a journey; journey ID, zero-based or one-based documented hop index, existing route ID, predecessor hop/route reference, original and receiving product/merchant IDs, canonical identity, manufacturing year, and creation timestamp. Enforce unique (journey_id, hop_index) and unique (journey_id, route_id); permit the same route_id in different journeys.
- Order-intent linkage: one immutable intent per order, binding the journey ID, terminal hop, and a canonical serialization/hash of the ordered hop snapshot. Existing single-edge intent rows remain readable and must not be backfilled into journeys unless a complete historical path is provable from source evidence.
- Fulfillment evidence: bind the order, commission allocation, journey, intent, terminal hop, and exact snapshot hash. A current route row or product listing must never be used to reconstruct historical participants.

Database invariants to prove before migration acceptance:

1. Hop indexes are contiguous and ordered; each hop's receiving product/merchant equals the next hop's original product/merchant.
2. All hops preserve canonical product identity and manufacturing-year identity; product IDs may differ while the verified canonical identity remains the same.
3. A journey cannot repeat a merchant or product in a way that forms a cycle. The maximum is three reroutes (four merchant positions including the origin), and this must be distinguished from the existing per-product `attempt_no` cap.
4. A route edge is reusable across independent journeys; journey-specific participation and eligibility are not stored on the edge.
5. Journey and hop identity are append-only. A journey may advance through explicit state transitions, but prior hop facts cannot be edited or deleted.
6. A journey's terminal product must be the product on the final hop's receiving side. The final executing merchant is excluded from horizontal referrer rewards; only eligible preceding participants are considered.
7. Legacy single-edge intents and evidence continue to pass existing guards unchanged. No inferred multi-hop backfill is permitted.
8. Journey creation, hop append, order reservation, intent, and immutable snapshot must have a clearly defined transaction boundary. Because D1 batch semantics must be proven in Worker integration, schema-level design must not claim atomic rollback based on SQLite-only tests.

**Open design question for implementation:** the current route creation API is authenticated as the original merchant and requires that merchant's original product to have zero stock. A downstream hop must be created by the merchant who owns the intermediate product after that product itself becomes out of stock, while the journey identity is carried forward server-side. The API must authenticate the current hop owner and validate the predecessor edge/session before appending; it must not permit the original merchant to impersonate a downstream merchant or restart the journey. The original merchant's existing prohibition on cancelling/changing a route remains intact.

No schema or runtime code is changed by this design note. Existing single-edge order flow remains the only active behavior until the additive migration, writer, storefront contract, and Worker/D1 tests are implemented together.


### Downstream-hop authorization and counter semantics confirmed in writer — 2026-11-05

A direct review of `createStockoutReferral` and `listStockoutReferralCandidates` confirms two further constraints:

**1. The current attempt counter is product-scoped, not journey-scoped.** The writer computes `attempt_no` as `COUNT(*)` over all `stockout_referral_routes` for the same `original_product_id`, then rejects values above 3. The candidate query independently uses the same product-scoped route count. This is not the approved maximum of three reroutes in one customer journey. A popular product can consume the current counter across unrelated customers, while one journey spanning different product listings can have a separate counter at every hop. Preserve this legacy counter's existing semantics for old single-edge behavior; introduce a distinct journey-scoped reroute counter/constraint for the new flow. Do not reinterpret or rewrite historical `attempt_no` values.

**2. Downstream merchants can create a new edge only as a fresh origin operation.** The current writer authenticates the actor as merchant and requires `originalProductId` to be owned by that actor, active, not deleted, zero-stock, identity-verified, and backed by at least three fulfilled sales. It then selects an available receiving product of the same canonical identity. There is no predecessor edge/session input, no proof that the actor is the receiving merchant of the preceding hop, and no durable linkage to the earlier edge. The idempotency key protects one edge creation, not a multi-hop journey.

Required authorization model for the new journey-aware operation:

- Accept an opaque journey/session identifier and predecessor hop/route identifier; do not accept a client-supplied journey participant list as authority.
- Authenticate the current merchant and verify they own the predecessor hop's receiving product and are its receiving merchant.
- Verify the journey is in an appendable state, the predecessor is its current terminal hop, and no competing successor has already been committed.
- Verify the intermediate product is now out of stock and still active/not deleted, and re-run the existing identity/three-fulfilled-sales eligibility rules for that product. Verify the next receiving product is active, available, owned by a different merchant, and has the exact same verified canonical identity and manufacturing year.
- Atomically append exactly one next hop, persist notifications, and advance the journey version/state. A unique (journey_id, predecessor_hop_id) constraint or equivalent compare-and-set must prevent concurrent forks. A replay with the same idempotency key and same actor/input returns the committed hop; a changed predecessor, journey, product, or actor must fail closed.
- Count reroutes on the journey, independently of each edge's legacy product-scoped `attempt_no`. Enforce no more than three reroutes per journey (initial merchant plus at most three receiving merchants), and stop further append attempts at the terminal limit.
- Keep the original merchant's existing inability to cancel or alter a created route. Downstream continuation is a separate authorized append operation, not mutation of the prior edge.

The current candidate API is merchant-origin/product scoped and cannot safely be reused as a journey continuation API without adding predecessor/session validation. Candidate discovery can remain advisory; the authoritative append operation must revalidate all facts server-side at commit time.

**Implementation status:** confirmed from current source, documented as design constraints only. No counter semantics, permissions, or route creation behavior has been changed.


## Order and route lifecycle boundary — 2026-11-05

Source review of `src/lib/api/commerce.functions.ts` and migrations `0010`, `0012`, `0108`, `0112`, `0113`, `0117`, `0120`, `0129`, and `0135` establishes the following current contract:

- The order state machine is exactly `pending → accepted → fulfilled` or `pending/accepted → cancelled`. There is no persisted `rejected` or `returned` order state in the reviewed schema/API.
- Merchant cancellation is allowed only while pending or accepted. The handler batches the order transition, one-time stock restoration, and append-only cancellation event; a guard rejects a batch unless the exact event and cancelled order are present.
- Migration `0012` prohibits cancellation after a commission allocation exists. Fulfillment creates the allocation and moves the order to fulfilled in one guarded batch. Fulfilled/cancelled are terminal under migration `0010`.
- Order events are append-only under migration `0135`. No customer cancellation endpoint, rejection workflow, return workflow, refund workflow, or post-fulfillment compensation writer was identified in the reviewed commerce handler.
- A stockout route edge has only `created`, `restock_notified`, and `listing_hidden` states. Its identity is immutable and it has no order-specific consumed/cancelled/expired state. Route intents are immutable and bind one pending order; fulfilled evidence is append-only and requires a fulfilled order plus allocation.
- The public route-option query does not consume or disable an edge after an order is cancelled. This is consistent with reusable-edge semantics: cancelling one customer's order must not globally terminate a route that may serve another customer. Do not add a global terminal state to `stockout_referral_routes` to represent one customer's journey.

### Required journey-session lifecycle (design gate; not implemented)

- A future journey/session is per checkout attempt/customer path, distinct from the reusable route edge.
- If the journey-bound order is cancelled before allocation, the same atomic cancellation boundary must also terminalize that exact journey/session and append its audit fact. The route edge remains reusable by other journeys.
- If the journey-bound order is fulfilled, the journey becomes terminal-success only when the same atomic fulfillment commit proves allocation and journey-bound immutable path evidence.
- Rejection is not an existing order state. Do not simulate it as cancellation without an explicit product decision and a defined actor/stock-restoration contract.
- Returns/refunds are not supported by the reviewed state machine. After fulfillment/allocation, any future return/refund must use a separately designed, authorized, idempotent compensating-ledger workflow and append-only events; never rewrite the fulfilled order, allocation, reserve, or original evidence.
- Journey expiry, customer-initiated cancellation, merchant rejection, return eligibility/windows, refund amounts, and post-fulfillment referral reversal remain unresolved product/accounting decisions. No migration or runtime writer is authorized by this source review.

Acceptance tests required before journey lifecycle implementation: cancel pending journey; cancel accepted journey; reject cancellation after allocation; exact-once stock restoration and cancellation event; same reusable route edge used by a second independent journey after the first is cancelled; fulfilled journey terminal replay; no invented rejected/returned transition; no route-edge mutation; and compensation-only handling for any future post-fulfillment return.

### Journey-session lifecycle proposal — 2026-11-05

The journey is order-scoped and must remain separate from reusable route edges. Proposed states for the currently supported order lifecycle only: resolved → order_pending → fulfilled or resolved → order_pending → cancelled. Fulfilled and cancelled are terminal. No rejected, returned, refunded, or expired state is proposed because the current order API/schema has no corresponding workflow; unresolved abandonment/expiry policy must not be invented.

Order placement must bind one session to one order, terminal hop and immutable path snapshot in the same atomic batch as stock reservation, order creation/event and route intent. Pre-allocation merchant cancellation must atomically restore stock once, cancel the order, terminalize only that session and append its journey audit fact. Fulfillment must atomically persist allocation, immutable path evidence, session terminal-success state and audit fact. Both paths require exact compare-and-set/sentinel guards. Neither changes the reusable route edge; another session may reuse it. A cancelled or fulfilled session cannot be rebound or reopened. Returns/refunds require a separate authorized compensating-ledger design.

This remains a design proposal. Add Worker/D1 failure-injection tests for every partial-write boundary, route reuse across two sessions, cancelled-session non-reuse, fulfilled replay and cancellation-after-allocation rejection before implementing the migration/writers.


### Multi-hop journey runtime checkpoint — 2026-11-05

The journey-session design now has a first multi-hop runtime implementation. Public route discovery resolves continuous edges up to four merchant positions; checkout receives the starting and terminal route IDs, persists all ordered hops, and binds the order to the terminal edge and immutable full-path snapshot. Intermediate merchants create their own route edges through the authenticated stockout-route writer; the resolver does not fabricate edges or infer missing links.

Worker RPC coverage exercises A→B→C, including merchant B's authenticated downstream route creation, final product C checkout, and fulfillment by merchant C. CircleCI passed for commit `1305dc5b54babe756fe166794860089ea577d9ed`.

This does **not** implement or prove referral reward calculation across every saved hop, horizontal participant attribution, reserve allocation/reclassification, or payout. Those remain separate financial-ledger gates. Failure injection, concurrent graph mutation, and remote/production D1 concurrency also remain outstanding. Existing order/commission ledgers were not settled or rewritten.


### Journey rollback and append-race checkpoint — 2026-11-05

The Worker RPC suite now injects failures at journey resolution and checkout binding. Failure at the resolved-event insert leaves no partial session/hops; failure at the order_pending event rolls back the order, route intent, session transition and stock reservation, and the same order idempotency key succeeds after the fault is removed. Two concurrent downstream append attempts against one predecessor persist exactly one successor. CircleCI passed for `e908469cd6933dd3246b9a6a2ea4a4abcdc741f6`.

These are local Wrangler D1 Worker tests, not remote/production D1 concurrency proof. Referral reward attribution over all hops, reserve reclassification, reward ledger writes and payouts remain unimplemented and held; this checkpoint does not authorize any financial settlement.


### Horizontal journey participant projection — 2026-11-05

Added pure helper `deriveHorizontalRouteReferrers` and focused tests. It accepts ordered persisted-hop facts, validates contiguous hop indexes, exact product/merchant handoff, canonical identity and manufacturing-year continuity, supported route states, cycle/duplicate rejection, and the four-hop ceiling. It emits each hop's origin merchant as a `horizontal_route_referrer`; the final hop's receiving/executing merchant is excluded. CircleCI verify passed for `b686198a7d5a1968fc55bf75e92953a246b56c4c`.

This is a deterministic attribution projection only. It does not query or authenticate the database, create referral reward rows, calculate/settle rewards, reclassify held reserves, or authorize payout. It must only be called with rows read from a persisted validated journey. Integration into fulfillment's held-referral settlement writer remains outstanding.


### Verified attribution-plan composition — 2026-11-05

Added a pure composition boundary that consumes the existing verified registration-ancestry result and ordered horizontal journey-hop facts. It derives horizontal merchant beneficiaries from hop origins, excludes the final executing merchant, and feeds both independent channels into the existing deterministic 20% + 20% settlement planner.

The composition rejects held/reversed/invalid registration ancestry instead of misclassifying it as absent attribution and therefore avoids sending an unverified tree share to Budget Surplus. Only the explicit `no_referral_attribution` result may be treated as an empty tree. The existing planner continues to enforce component caps, safe-integer arithmetic, deterministic equal merchant apportionment, remainder accounting, and aggregate 40% conservation.

Tests cover A→B→C attribution (A and B only), verified vertical ancestry, truly absent ancestry, invalid/unverified ancestry fail-closed behavior, malformed horizontal handoff rejection, and aggregate conservation.

**Boundary:** this is still a pure planning layer. Its caller must obtain ancestry and journey facts from trusted server-side readers and bind them to the same fulfilled order/allocation. It does not itself prove order-to-journey binding, create reward rows, write attribution snapshots, reclassify the held reserve, or release funds. Those require one atomic, idempotent Worker/D1 writer and failure-injection coverage. No financial rows or balances were changed.


### Order-bound settlement evidence contract — 2026-11-05

Added a pure validator for a server-loaded evidence bundle. It requires the same fulfilled order and allocation, matching currency, both held referral component accruals with exact component amounts/rule version, and the full referral reserve row in `reserved` state with `held_for_review` reason and exact allocation amount. When a stockout journey is present, its fulfilled session, terminal hop, snapshot hash and fulfillment evidence must all bind to that same order/allocation. A journey cannot be silently omitted when horizontal hop facts are supplied.

This validator returns only a validated identity tuple; it performs no database reads or writes. The production caller/loader is still outstanding and must load these facts from trusted D1 queries, including all journey hops and referral-tree edge statuses, then pass the result into the pure attribution planner. The evidence contract is covered by tests for cross-order binding, incorrect reserve amount, non-held accruals, mismatched journey evidence, unfulfilled order and component-total mismatch. No settlement or reserve reclassification is executed.


### Trusted D1 evidence preview — 2026-11-05

Added an owner-only read-only server endpoint that accepts an order ID only. It loads the order and requires exactly one allocation; loads both referral component accruals and the exact referral reserve; loads the full persisted registration ancestry edge set; and, for route-bound orders, loads the order intent, journey session, all ordered hops and fulfilled evidence. It validates the immutable JSON path snapshot by rebuilding it from the persisted hops and checking its SHA-256, including the starting route, contiguous predecessor chain, terminal hop, and terminal product/merchant against the fulfilled order. The ancestry resolver is run against server-loaded edges, not client-provided beneficiary lists.

The endpoint is restricted to the project owner and returns only a deterministic read-only preview plus an evidence digest. It requires the 2.5% rate rule and 50/20/20/10 split rule versions. Component accrual checks use their persisted TAHAWY amounts, while reserve conservation is checked in live-currency minor units. It does not create a settlement row, rewards, reclassification rows, or payout. Live D1 execution and adversarial integration tests remain required before this preview is treated as a settlement authorization.

The reader also recomputes the approved 2.5% commission and fixed 50/20/20/10 allocation from the order's immutable commission basis, checks the `commission:<orderId>` idempotency identity, and rejects any mismatch before constructing an attribution preview.


The read-only reader now also maps D1 reserve columns into the evidence contract explicitly, accepts the legitimate zero-referral-share case only when no reserve row exists, and requires the exact append-only `order_pending` → `fulfilled` journey event for route-bound orders. CI passed on commit `577f040312efd6619b2fc85b63b754f312901b11`; this is not a live D1 concurrency or payout test.


### Worker/D1 RPC verification — 2026-11-05

The owner-only preview was exercised through the built Cloudflare Worker against the disposable local D1 database. The RPC harness verifies that a non-owner is denied, the configured owner can preview an ordinary fulfilled sale, a one-hop route journey and a multi-hop route journey, and aggregate order/commission/reserve/component/reward/surplus counts remain unchanged across the preview calls. The preview RPC uses POST with an order-ID validator. CircleCI passed commit `e53b15e8866c2a9381ac3f0e3928361dac884576`, including the Worker RPC security harness. This is local D1 integration evidence, not production D1 concurrency or settlement authorization.


### Worker/D1 preview adversarial checks — 2026-11-05

The local Worker + D1 RPC harness now exercises owner-only access, ordinary fulfilled orders, one-hop and multi-hop route journeys, a corrupted multi-hop snapshot, and removal of the terminal `order_pending` → `fulfilled` journey event. The preview must reject the two corrupted journey cases and preserve counts for orders, allocations, reserves, component accruals, rewards and Budget Surplus rows. A repeated identical preview must produce the same evidence SHA-256. These checks run against Wrangler's local D1 emulator; they are not production D1 concurrency evidence. The settlement writer remains disabled.


### Preview evidence hardening — 2026-11-05

The owner-only evidence reader now fails closed when any referral settlement header or reserve-reclassification row already exists for the allocation, including an interrupted preparing header. It also detects pre-existing referral reward rows and minor-unit/TAHAWY referral surplus rows, preventing a new preview from masking prior materialization.

Registration ancestry loading is now bounded to the order customer's parent chain (maximum 64 edges) instead of scanning the entire referral-edge table. The loader includes non-verified statuses and rejects malformed/sentinel rows, duplicate parents, cycles, excessive depth, missing customer identity and database read errors. A known customer with no edge remains distinct from missing customer identity.

For route-bound orders, the reader requires exactly one intent, one matching journey session and one fulfillment-evidence row; it rejects missing/extra journey evidence before reconstructing the hop snapshot. Worker/local-D1 adversarial tests now cover missing fulfillment evidence, tampered reserve/accrual facts, held ancestry, existing settlement headers, and complete before/after snapshots of financial, surplus, settlement and reclassification facts. CircleCI passed on 7484b9cb297e34c534418163f130d762fb93ed63.

These are still disposable local D1 Worker tests, not production D1 concurrency evidence. The endpoint remains read-only; no settlement writer, reserve release, reward creation or payout is enabled.


## Atomic beneficiary-settlement writer contract — 2026-11-05

**Status: design gate completed; runtime writer not implemented.** The owner-only evidence preview is now a trusted read-only input boundary. Its exact-head branch checkpoint passed CircleCI after the four-component accrual completeness hardening. This section defines the next implementation slice without authorizing payout or changing any financial row.

### Required source snapshot

The writer must reuse the same server-side order evidence loader and validator as the preview; it must not accept beneficiary IDs, route hops, ancestry, commission amounts, reserve IDs, currency, or policy versions from the client. Before planning, it must verify:

- One fulfilled order and exactly one matching allocation; order gross basis, 250-basis-point commission, policy version, 50/20/20/10 allocation and currency agree with the immutable order/allocation snapshots.
- All four component-accrual rows exist exactly once: `project`, `referral_tree`, `transaction_referral`, and `association`. Every row must match the allocation/order, currency, held state, rule version, deterministic idempotency key and exact TAHAWY amount persisted on the allocation. The evidence digest binds all four rows; the referral planner consumes only the two referral components.
- The combined referral reserve exists exactly once when the aggregate referral share is positive; it must match the allocation, use bucket `referral`, reason `held_for_review`, status `reserved`, and equal the complete combined referral share. A zero referral share is a no-reserve no-op, not a synthetic reserve.
- Registration ancestry is loaded from the fulfilled order's customer ID, following at most 64 parent edges and including all statuses. Only verified ancestry is eligible. A known customer with no edge is distinct from missing customer identity; missing, malformed, held, rejected, reversed, cyclic, duplicate, excessive-depth or unreadable ancestry fails closed.
- Horizontal merchant beneficiaries are derived only from the same order's fulfilled journey snapshot. Validate exactly one intent/session/fulfillment-evidence row, the full ordered hop chain, predecessor links, canonical product/year continuity, terminal product/merchant against the fulfilled order, snapshot JSON and SHA-256. Each hop's origin merchant may participate; the final executing merchant is excluded.
- No prior reward, referral-surplus, settlement-header or reserve-reclassification destination may exist for the allocation. A partially materialized or interrupted `preparing` settlement is a conflict requiring reconciliation, never a clean retry.

### One-batch write order

The eventual implementation must use one atomic D1 batch/transaction for the complete allocation referral pool. Preserve the migration's required ordering:

1. Insert one `commission_referral_settlements` header in `preparing` state, with unique allocation/order/reserve/idempotency identities, currency, immutable canonical attribution snapshot and evidence digest.
2. Insert append-only `commission_reserve_reclassifications` rows for every positive beneficiary reward and every positive Budget Surplus destination. Each row must carry the exact component, destination kind/ID, positive safe-integer minor-unit amount, currency and deterministic unique idempotency key. The two component sums must remain within their independent 20% caps.
3. Insert each destination reward/surplus row as a held, non-payable entitlement, with the beneficiary and immutable attribution facts derived from the verified server-side plan. For Budget Surplus, preserve the planner's reason exactly: `no_referral_attribution` only when that component has no eligible beneficiary; `referral_minor_unit_remainder` only for an indivisible remainder after eligible recipients exist.
4. Update the same header from `preparing` to `committed` last, setting `committed_at`. The existing database guard must independently prove that the tree reclassifications equal the tree component, transaction reclassifications equal the transaction component, total reclassifications equal the full reserve, every destination row exists with matching order/allocation/currency/amount and held status, and no unreferenced reward/surplus destination exists.

Do not mark the reserve `released` or `reversed`. Its financial facts remain immutable; the reclassification ledger and net-pool view account for the consumed amount. Do not weaken migrations 0122/0123 or bypass their triggers to make a writer pass.

### Idempotency and failure behavior

- Derive the settlement idempotency key from the allocation identity and a fixed writer contract version; derive each destination/reclassification key from allocation, component, destination kind and stable beneficiary/destination identity. Never accept a caller-chosen key as the authority for a different payload.
- On a unique-key conflict, re-read the existing settlement and all destinations. Return a replay only if the committed header, canonical evidence digest, plan, beneficiaries, amounts, component identities and destination rows match exactly. A `preparing` header, partial destination set, changed attribution, or mismatched payload must fail closed for manual reconciliation.
- Inject failure after the header, after each reclassification group, after each destination group, and immediately before the commit transition. Every failed attempt must leave the original reserve untouched, no settlement header, no reclassification rows, no reward/surplus rows, and unchanged four component accruals.
- Race two identical requests and two different payloads for the same allocation. Exactly one complete settlement may commit; the other request must resolve to the exact committed replay or fail closed. Never permit two headers, forks, partial materialization or aggregate over-allocation.
- Keep reward rows held. This writer does not release entitlements, transfer cash, convert TAHAWY to live currency, issue SWENETR, or authorize payouts.

### Required Worker/D1 acceptance matrix

1. Verified registration chain with no horizontal journey; verify weighted tree beneficiaries and final amounts.
2. No registration edge with a verified horizontal A→B→C journey; verify A and B receive equal horizontal shares and executing merchant C is excluded.
3. Both paths present; verify each independent component cap and aggregate 40% conservation.
4. Missing one path; the current v2 allocation persists fixed registration-tree and transaction-referral component amounts, and the pure planner accounts for those two components independently. Do not transfer an unused component into the other or alter the current 50/20/20/10 allocation without a newer explicit owner-approved policy version and corresponding migration/ledger-guard changes; test each component's own beneficiary and surplus behavior.
5. No eligible beneficiary for one or both components; verify only that component's amount reaches Budget Surplus with the correct reason.
6. Equal-split minor-unit remainder; verify deterministic recipient ordering and exact remainder destination.
7. Zero referral share; verify no header, reserve, reward or surplus row is fabricated.
8. Exact idempotent replay after commit; same key with changed evidence/beneficiary/amount; interrupted `preparing` header; pre-existing partial reward/surplus; all must be covered.
9. Concurrent same-payload and conflicting-payload requests for one allocation.
10. Failure injection at every batch boundary, with complete before/after snapshots of orders, allocations, four component accruals, reserve, settlement headers, reclassifications, both reward ledgers and both referral Budget Surplus ledgers.
11. Direct-SQL attempts to bypass the API, commit incomplete components, reuse destinations, change immutable facts, reopen committed headers, or delete append-only rows must fail under migrations 0122/0123.
12. Verify the actual Worker RPC path on the disposable local D1 harness and separately label remote/production D1 concurrency as unverified until a permitted environment is available.

### Explicitly excluded from this slice

No historical 1%→2.5% restatement is performed here. The earlier restatement workflow is superseded and inert: no qualifying historical sales exist, no restatement is due, and preview/restatement records must not be created under the current owner direction. No cancellation, return, refund, post-fulfillment clawback, beneficiary cash payout, reserve release, live-currency settlement, SWENETR issuance, or production deployment is added. Those require separate approved contracts and tests.


### Database-trigger contract review — 2026-11-05

The current migrations `0122_referral_reserve_reclassification_ledger.sql` and `0123_referral_reserve_net_pool_conservation.sql` were read directly at the working-branch head. Their useful guarantees are:

- Settlement source insert binds one allocation/order/reserve, fulfilled order state, v2 50/20/20/10 rule, currency, and the complete held referral reserve.
- Reclassification insert binds the preparing settlement, allocation and reserve; limits component keys to the two persisted referral components; rejects non-positive/non-integer/unsafe amounts; prevents per-component and aggregate over-allocation; and rejects destination-ID collisions.
- Commit transition requires exact component totals, exact aggregate reserve conservation, matching held reward/surplus destination rows, no unreferenced referral destination rows, and total reward plus referral-surplus conservation.
- Reclassification facts are append-only; settlement header can transition only from preparing to committed; the net-pool view accounts for pending reclassifications without releasing the underlying reserve.

**Application-only invariants that the SQL triggers do not independently prove:** the full server-derived registration ancestry and its status/weighting; the ordered horizontal route attribution and executing-merchant exclusion; canonical evidence digest correctness; the exact 2.5% calculation and all four commission accrual rows; and deterministic replay equivalence. These must be validated by the shared server-side evidence loader/planner and covered by Worker/D1 adversarial tests. The database guard is a conservation and destination-completeness backstop, not an authorization engine for beneficiary identity.

**Writer acceptance additions before implementation:**

1. Attempt a settlement insert with a valid-looking reserve but malformed/empty/non-canonical attribution snapshot; prove the API rejects it before the batch. The database only enforces non-empty snapshot text.
2. Attempt reclassification with wrong settlement/allocation/reserve combinations, wrong currency, wrong component/destination-kind pairing, duplicate idempotency, unsafe integer, fractional amount, negative amount and over-cap amounts; require each to fail without changing any financial row.
3. Attempt commit with missing destination, wrong destination order/allocation/currency, non-held reward, wrong surplus bucket/reason, duplicate or extra destination, and a destination that is not present in the canonical attribution plan.
4. Verify the 0121 reason-scoped uniqueness contract: one Budget Surplus destination row per allocation/bucket/reason; multiple component reclassification rows may point to the same destination when their reason matches, while different reasons require separate destination rows. The reclassification ledger must retain each component's amount provenance.
5. Verify direct SQL cannot create an extra referral reward or referral surplus after a committed settlement, cannot reopen or delete a settlement, and cannot change any reclassification fact.
6. Prove the exact migration behavior on both a clean D1 database and a populated pre-0122 fixture, with apply-twice checks and a complete before/after financial snapshot.

**Implementation decision:** no writer source was added in this pass. The current branch's 0136 journey-session model differs from the route-chain/snapshot schema used by the open referral-settlement PR stack. Porting that stack wholesale would create competing route models and conflicting migration 0150 contracts. Continue with a narrow port against the existing 0136 model only after the current SQL contract and populated migration fixture pass. Keep all rewards held and all payout/release operations disabled.


### Budget Surplus reason-scoped destination cardinality verified — 2026-11-05

Migration `0121_budget_surplus_referral_remainder_reason.sql` rebuilds `budget_surplus_entries` with `UNIQUE(allocation_id,bucket_key,reason)`, replacing the older one-row-per-bucket uniqueness. This permits separate referral surplus destinations for `no_referral_attribution` and `referral_minor_unit_remainder` within one allocation, while preventing duplicate rows for the same reason. If both referral components share a reason, they may share one Budget Surplus destination ID; the two `commission_reserve_reclassifications` rows preserve component-specific amounts and sum to that destination amount under the 0123 trigger. If reasons differ, create one destination per reason. A populated SQLite test now verifies both cases and the 40-minor-unit cap. This resolves the design question without another migration; it does not implement the writer.


### Pure settlement destination projection implemented — 2026-11-05

Added `buildReferralSettlementDestinations` as a pure, non-persisting adapter between the verified attribution plan and future ledger rows. It binds each tree beneficiary to the immediate child in the root-to-leaf chain (the last child is the sale customer), maps each horizontal beneficiary to the next merchant in its persisted hop, and rejects the executing merchant as a beneficiary. It builds immutable ancestry/attribution/eligibility snapshot strings, groups Budget Surplus by reason while retaining per-component amount provenance, and checks tree, transaction and aggregate conservation independently. No IDs, SQL writes, reward rows, reserve reclassification, or payout are generated by this helper. Focused tests cover A→B→C, immediate-child binding, same-reason coalescing, mixed-reason separate destinations, invalid ancestry and executor mismatch. CircleCI passed exact commit `17412890e654d2717e34ad16c4aea69e59135c31`.

This completes destination-payload preparation only. The trusted D1 loader/writer, deterministic destination IDs, exact replay, atomic batch, failure injection and concurrent-writer tests remain outstanding.


### Populated pre-0121 referral-ledger upgrade verification — 2026-11-05

Added `tests/referral-settlement-populated-upgrade.test.ts`. The test creates a populated database at migration 0120, seeds a fulfilled 2.5% / 50-20-20-10 allocation with an existing held referral reserve and an existing referral Budget Surplus row, then applies migrations 0121–0123. It verifies the historical reserve and surplus facts remain byte-for-value unchanged, the new reason-scoped uniqueness permits the remaining minor unit under a distinct remainder reason, the aggregate referral pool remains exactly conserved, duplicate reasons are rejected, and a separate fully reserved allocation cannot accept an over-cap surplus entry. It also confirms the upgrade creates no settlement or reclassification rows.

Exact commit `a604c3287c54136ac4fbf01afeb8bda47cc076f3` passed CircleCI `ci/circleci: verify`. This closes the populated SQLite upgrade fixture for migrations 0121–0123 only; it is not remote D1 migration or concurrency evidence and does not implement the runtime writer. No financial record, reserve, payout, or live balance was changed outside the disposable test database.

**Next implementation slice:** reuse the owner-only trusted evidence loader/validator, then add the deterministic held-destination writer in one D1 batch. Preserve the 0136 per-journey model, require exact replay readback, and add injected rollback plus same-allocation competing-request tests before considering the writer verified. Keep payout, reserve release, and historical restatement disabled.


### Owner-only held-entitlement materializer — 2026-11-05

Implemented `materializeOwnerReferralEntitlements` in `src/lib/api/commerce.functions.ts`. It reuses the existing trusted owner-only evidence loader and the 0136 journey evidence contract, derives deterministic destination IDs and idempotency keys, inserts the preparing settlement header and per-component reclassification rows before held destination rows, then commits the header last in one D1 batch. After the batch it performs exact readback of the header, reclassifications, tree rewards, transaction rewards, and referral Budget Surplus rows. Existing committed settlements are accepted only when the recomputed evidence snapshot and every destination match exactly; competing requests reconcile to the same committed result.

The endpoint is intentionally limited to held entitlement materialization. It does **not** release the referral reserve, change accrual payout states, transfer live currency, or enable payouts. The source reserve remains `reserved`; created reward rows remain `held`.

Worker/D1 RPC integration coverage was added to `scripts/test-http-rpc-security.mjs` and passed CircleCI at exact commit `4dcf86c359da57a6da68fffeaa82b2b6d60b6a2c` (`ci/circleci: verify`). The test verifies non-owner denial; injected destination failure rolling back the header and earlier reclassification rows; two competing requests yielding one create and one exact replay; deterministic retry; a verified vertical ancestry reward; one-hop A→B reward to A with B excluded; and multi-hop A→B→C rewards to A and B only, with C excluded. The multi-hop 5-minor-unit transaction pool is deterministically apportioned 3/2; the separate tree component is conserved to Budget Surplus when no customer ancestry exists. All entitlements remain held and the reserve remains reserved.

This is local Wrangler D1 integration evidence on disposable test data, not remote/production D1 proof. No live financial data or payout was changed. The populated 0121–0123 SQLite migration fixture remains separately verified. **Next:** add a dedicated post-materialization reconciliation/read-only audit view and immutability assertions, then perform remote D1 migration/concurrency verification before any reserve-release or payout work is considered.


### Read-only settlement reconciliation and immutable-ledger checks — 2026-11-05

Added owner-only `getOwnerReferralSettlementAudit`. It reloads the trusted evidence with existing materialization allowed, rebuilds the deterministic expected destinations, verifies exact header/reclassification/reward/surplus readback, and returns reserve status, per-component reclassification totals, destination details, and an explicit no-payout/no-release/no-transfer boundary. It fails closed on missing, incomplete, or mismatched committed state and performs no writes.

The Worker/D1 RPC suite now verifies non-owner denial, owner access, exact conservation of the 10-minor-unit referral share into the 5/5 components, unchanged ledger state across audit reads, and database rejection of direct update/delete attempts against committed settlement headers and reserve-reclassification facts. Exact commit `17b29bfa9fdf4ee672d2854c0bd75f143f5dbe9e` passed CircleCI `ci/circleci: verify`. All evidence remains local Wrangler D1 on disposable fixtures; production/remote D1 is still unverified.


### Owner decision resolved: independent vertical and horizontal referral pools — 2026-11-05

The owner confirmed that SWENETR has two independent referral mechanisms, each worth 20% of total commission:
- Vertical referral: 10% merchant subpath + 10% customer subpath.
- Horizontal referral: 10% merchant subpath + 10% customer subpath.

Within each mechanism only, if both subpaths have verified eligible participants, retain 10%/10%; if exactly one is verified and available, assign that mechanism's complete 20% to the available subpath; if neither has an eligible beneficiary, route that mechanism's 20% to Budget Surplus. Invalid/incomplete evidence is not confirmed absence and remains held for review. Never transfer value between vertical and horizontal mechanisms.

Vertical eligible chains retain ascending root-to-leaf weights: each lower level receives twice the immediately higher level (1:2:4:8… from oldest/root participant to newest eligible participant; use 1:2:4 for three levels). The arithmetic helper and ordinary-currency/TAHAWY tests encode this direction. Horizontal merchant-route rewards are shared equally among prior participating merchants, excluding the final executing merchant. Horizontal attribution is derived from the persisted order journey, not a referral code. Customer horizontal eligibility must be established by order-bound journey evidence; otherwise hold for review. Horizontal merchant-route rewards are shared equally among prior participating merchants, excluding the final executing merchant. Horizontal customer-path attribution must be independently evidenced; it cannot be inferred from merchant route evidence or vertical ancestry.

**Implementation audit:** the current branch has one customer registration-tree resolver and one horizontal merchant-route resolver. It does not yet have four independent subpath evidence streams. The branch's V2 helper instead combines the vertical and horizontal 20% pools when one mechanism is absent, which directly contradicts the clarified policy. V2 is therefore superseded and blocked from new production use. No production migration, settlement, payout, or historical restatement is authorized under that behavior.

Required implementation work: model four subpaths (vertical merchant, vertical customer, horizontal merchant, horizontal customer); derive each from trusted role- and order-bound evidence; apply redistribution only within its own vertical/horizontal mechanism; preserve separate component-level held/surplus facts; version the corrected rule append-only; add pure arithmetic, populated migration, Worker/D1 security, replay, concurrency, and rollback tests. Until these are complete, keep new financial activation blocked.


### Append-only referral channel rule version — 2026-11-05

Migrations 0155–0157 introduced immutable channel-version snapshots and currently require new allocations to store `referral-channel-v2-full-share-to-sole-verified-path`. That V2 behavior is now superseded by the owner's 2026-11-05 clarification: it incorrectly transfers value between the vertical and horizontal 20% mechanisms. Existing V1/V2 rows must retain their stored interpretation; never rewrite them. Before any new production allocation, add a new append-only rule-version migration and update the writer/replay/audit guards so the corrected four-subpath rule is explicitly stored. The current 0157 V2 insert guard is a known blocker and must be superseded by a later migration, not bypassed.

Local D1 migration smoke checks now assert that the column exists and that the database default preserves V1. Worker RPC coverage asserts that a newly fulfilled V2 allocation persists the V2 identifier while its verified vertical path receives the full referral pool. The D1 harness remains strictly local-only; no remote or production migration has been applied.


### Immutable referral policy snapshot guard — 2026-11-05

Added migration `0156_commission_referral_channel_rule_version_immutable.sql`. The stored channel rule version is now immutable after allocation creation, preventing direct SQL or later application code from rewriting a historical allocation from V1 to V2 (or vice versa). The local D1 smoke suite checks that the trigger exists, and the Worker RPC security suite attempts a direct mutation of a committed V2 allocation and requires the database trigger to reject it. This remains local disposable-D1 verification only.


### New-allocation policy enforcement — 2026-11-05

Added migration `0157_new_allocations_require_current_referral_channel_rule.sql`. V1 remains available only as the read/replay interpretation for pre-existing allocations; every newly inserted commission allocation must explicitly carry V2. This prevents an older or incomplete writer from silently creating new fixed-10/10 rows through the V1 database default. The local D1 migration smoke suite asserts the insert-guard trigger exists.


### Route-to-order product binding — 2026-11-05

Strengthened fulfillment-time route verification to require the terminal journey hop's receiving product and canonical product to match the exact product snapshot on the executing order, in addition to the terminal merchant, route intent, session, event, allocation, and path digest checks. A route that is internally consistent but attached to a different order product cannot activate the horizontal referral channel.


### Owner clarification — vertical direction and horizontal attribution — 2026-11-05

The correct vertical referral weights are root-to-leaf **1:2:4:8…**. Each level lower in the tree receives twice the immediately higher level's entitlement; for three levels, use integer weights **1:2:4**. This supersedes any conflicting 4:2:1 or parent-half-child wording above. Apply consistently to ordinary-currency minor units and exact TAHAWY arithmetic.

Horizontal referral attribution is derived from the persisted **order journey/route**, not a referral code. The order-bound journey is the source of truth for participating merchants and their roles. Exclude the final executing merchant from horizontal merchant rewards. Do not require or invent a horizontal referral code. Where the journey does not establish a customer-path beneficiary or is incomplete/ambiguous, keep that subpath held for review; do not infer absence or invent attribution.


### Owner-approved V3 four-subpath policy clarification — 2026-11-06

The earlier two-channel settlement design (registration tree + transaction-referral route) is not a complete representation of the owner's final four-subpath rule. Treat this section as the controlling V3 design direction for new allocations; do not reinterpret historical V1/V2 allocations.

The referral 40% is composed of two immutable, independent mechanism pools:
- Vertical mechanism: 20% of total commission, internally divided between vertical merchant ancestry and vertical customer ancestry.
- Horizontal mechanism: 20% of total commission, internally divided between horizontal merchant journey and horizontal customer journey.

Within each mechanism only:
- Both subpaths positively verified: split that mechanism's pool equally.
- Exactly one subpath positively verified and the other positively proven absent: the verified subpath receives the complete mechanism pool.
- Both subpaths positively proven absent: route that mechanism's pool to its own Budget Surplus component with an explicit absence reason.
- Either subpath unverified, incomplete, contradictory, or unavailable for verification: hold the complete mechanism pool. Do not treat uncertainty as absence.
- No value may move between vertical and horizontal mechanisms.

Evidence requirements:
1. Vertical merchant ancestry must be a verified merchant-to-merchant registration/referral chain. Customer ancestry must not be repurposed as merchant ancestry without role-verified edges.
2. Vertical customer ancestry must be a verified customer registration chain bound to the order's authenticated customer identity.
3. Horizontal merchant attribution must come from the exact persisted order journey, retain all prior eligible participants and roles, and exclude the final executing merchant.
4. Horizontal customer attribution requires its own persisted, order-bound customer journey evidence. It must not be inferred from merchant route hops, registration ancestry, or the order's free-text `referral_code`.
5. Each evidence resolver must return a three-state result (verified-present, verified-absent, unverified) with immutable evidence IDs, rule version, and snapshot digest. A missing row is not automatically proof of absence unless the authoritative source can positively establish that no qualifying edge/path exists.

Implementation boundary and migration strategy:
- The current `commission_allocations` schema snapshots only V1/V2 channel versions; migration 0155 CHECK permits V1/V2 and migration 0157 requires V2 for new inserts. V3 must not be written until an append-only migration safely updates both constraints while retaining migration 0156 immutability and all unrelated allocation triggers.
- Existing `commission_referral_settlements` and `commission_reserve_reclassifications` model only `referral_tree` and `transaction_referral`. They cannot be silently reused as four independent destination channels. A V3 settlement contract must account for four subcomponents and preserve per-mechanism surplus/held balances without weakening the existing 40% conservation guards.
- Existing reward ledgers cover registration-tree users and horizontal-route merchants only. V3 needs explicit merchant/customer role attribution and independently constrained destination identities for all four subpaths, or a rigorously typed shared ledger with equivalent uniqueness, role, evidence, and replay protections.
- Fulfillment currently writes V2 allocation snapshots and one combined referral reserve. Replay and settlement-preview validation accept only V1/V2 and use V2 channel arithmetic. They must branch strictly by the immutable allocation rule version: V1/V2 retain their historical formulas; V3 uses the four-subpath snapshot and must never reinterpret an old row.
- The pure V3 arithmetic helpers are present in `referral-channel-allocation.ts`; they are not connected to trusted evidence loading, the fulfillment writer, reserve construction, settlement replay, or persisted V3 destinations. Their existence is not evidence of financial activation.

Required proof before V3 activation: populated disposable D1 migration test; four independent evidence loaders; order/customer/merchant identity binding; four-way held-reserve and surplus conservation in minor units and TAHAWY; immutable snapshots; idempotent retry and concurrent fulfillment tests; replay tests across V1/V2/V3; rollback tests; and CI success on the exact final commit. No production migration, reserve release, settlement, payout, restatement, or deployment is authorized by this design clarification.


### V3 pure planner implementation checkpoint — 2026-11-06

The following pure planning layer has now been added, without enabling financial writes:

- `src/lib/commerce/referral-v3-order-evidence.ts` validates that all four evidence results bind to the same order and the correct merchant/customer principal. Verified absence requires an authoritative-complete source, unique evidence/query IDs, and a source snapshot digest. Its canonical material is not itself a cryptographic digest; the persistence adapter must hash and retain it.
- `src/lib/commerce/referral-v3-settlement-plan.ts` accepts four separately loaded recipient lists and creates a conserved plan in minor units or exact TAHAWY bigint units. Vertical chains use root-to-leaf weights 1:2:4:8…; horizontal participants are apportioned equally. Integer minor-unit remainders use largest-remainder apportionment with ties preserving source order.
- An unverified subpath holds its entire vertical or horizontal mechanism pool. Two verified-absent subpaths send only their own mechanism pool to Budget Surplus. A sole verified-present subpath receives the complete pool for that mechanism. No value crosses between vertical and horizontal mechanisms.
- Tests were added to `tests/referral-channel-rule-version-migration.test.ts` for evidence binding, verified-absence proof, unverified holds, duplicate evidence IDs, weighted/equal apportionment, mechanism isolation, Budget Surplus, and TAHAWY conservation. They are not marked passed until CI confirms the exact commit.

### V3 persistence contract — design gate, not yet migrated

V3 must use a new settlement header and a new append-only line ledger; do not widen or reinterpret the V2-only `commission_referral_settlements` and `commission_reserve_reclassifications` tables in place. The proposed V3 ledger contract must include:

- One settlement header per allocation/order/reserve with a unique idempotency key, immutable V3 rule version, currency, evidence snapshot canonical material, cryptographic digest, and preparing/committed state.
- Immutable lines with mechanism key (`vertical` or `horizontal`), subpath key (one of the four named paths for beneficiary lines), disposition (`reward`, `budget_surplus`, or `held`), beneficiary user identity where applicable, beneficiary role, amount in minor units and TAHAWY, currency, ancestry depth or journey ordinal, evidence IDs/digest, and unique idempotency identity.
- Mechanism-level held/surplus lines must be distinguishable from beneficiary lines and must retain the exact mechanism pool. A committed settlement must prove each mechanism independently: beneficiary rewards + that mechanism's surplus + that mechanism's held balance = that mechanism's original pool.
- A V3 line must be tied to the exact allocation, order, reserve, and immutable evidence snapshot. The same beneficiary cannot receive duplicate lines for the same subpath/allocation; a customer identity cannot be used as a merchant beneficiary (or vice versa) without role-verified source evidence.
- V2 settlement tables and all V1/V2 allocation rows remain unchanged and replayable.

Migration 0155 places a V1/V2-only CHECK on `commission_allocations.referral_channel_rule_version`; migration 0157 has a V2-only insert trigger; migration 0156 freezes the stored version. The safe route still requires a later append-only migration that preserves 0156 immutability while rebuilding/replacing the CHECK and V2-only guard. Before authoring it, inventory the complete `commission_allocations` table definition, every dependent index, trigger, foreign key, and migration-time side effect, then prove the rebuild on a populated disposable D1/SQLite database. No V3 version is currently inserted, and no production migration is authorized.


### Role-bound ancestry loader checkpoint — 2026-11-06

A V3-only loader, `src/lib/commerce/referral-v3-role-ancestry-loader.ts`, now provides role-specific registration ancestry evidence. It binds the requested user to a fulfilled order (`merchant_id` for merchant ancestry or `customer_user_id` for customer ancestry), checks the principal's stored role, and verifies that every parent/child edge belongs to the same required role. NULL-parent sentinel edges remain visible and fail closed. A completed empty chain is verified absence; database errors, malformed or non-verified edges, role mismatches, cycles, and depth overflow remain unverified. The ordered evidence snapshot is SHA-256 hashed.

This is a standalone V3 loader and is not yet used by fulfillment or replay. The existing V2 path remains unchanged. Horizontal merchant route validation currently exists inline in the V2 preview/writer path and must be adapted to the V3 four-subpath snapshot. Horizontal customer journey evidence still has no independently persisted source. Do not substitute any other attribution source for it.


### V3 horizontal merchant evidence adapter checkpoint — 2026-11-06

A pure adapter, `src/lib/commerce/referral-v3-horizontal-merchant-evidence.ts`, now converts already-loaded, order-bound stockout journey evidence into the V3 horizontal-merchant subpath contract. It requires exactly one route intent and one journey for a present path, a fulfilled event, matching order/allocation/journey identities, matching fulfillment-evidence digest, and a SHA-256 digest that recomputes from the canonical ordered persisted hops. It derives beneficiaries from prior hop origin merchants and excludes the final executing merchant. A verified-absent result requires zero route intents and zero journeys plus a query evidence ID; unverified results remain unverified.

This is an adapter, not a database loader, and it is not yet called from the financial writer or replay. The existing V2 inline route verifier remains unchanged. The adapter's inputs must only be populated from the server-side persisted journey verifier, never from client-provided hop arrays.


### Existing Budget Surplus constraint discovered during V3 schema inventory

Migration 0121 rebuilds `budget_surplus_entries` with a referral-reason CHECK that permits `no_referral_attribution` and `referral_minor_unit_remainder`, and a uniqueness key on `(allocation_id, bucket_key, reason)`. Therefore, two separate V3 mechanism-level surplus rows cannot both be inserted under the same referral reason for one allocation. Preserve the vertical/horizontal distinction in the V3 line ledger and, if using the existing Budget Surplus table, create at most one aggregate referral surplus destination per allocation whose amount equals the sum of the V3 mechanism-level surplus lines. Do not silently widen or rebuild the Budget Surplus table unless a separately tested migration proves preservation of its own indexes and all triggers attached to other ledgers that reference it.

Migration 0121 is also a warning for SQLite rebuild sequencing: it explicitly drops triggers attached to other tables that query `budget_surplus_entries`, swaps the table, then recreates those triggers. The V3 commission-allocation version migration must follow the same complete dependent-trigger inventory discipline.


### V3 reserve-conservation integration blocker

The current V2 reserve accounting is not isolated to the two settlement tables. Migration 0123 creates `commission_referral_reserve_balances` from `commission_reserve_reclassifications`, and replaces aggregate caps on referral-tree rewards, transaction-referral rewards, Budget Surplus entries, and commission reserves. Those triggers count the V2 destination tables and V2 reclassification rows. A V3 line ledger alone would not be included.

Consequently, V3 cannot safely materialize rewards or surplus until a later migration adds a V3-aware reserve-balance view and replaces the relevant aggregate-cap / reclassification guards while preserving V1/V2 behavior. The V3 commit proof must reconcile, separately for vertical and horizontal mechanisms, original pool = reward lines + mechanism-level surplus + held balance; total reclassified value must equal only reward + surplus lines, leaving held value reserved. Budget Surplus referral caps must account for V3 reclassification consumption without double-counting the full raw reserve. The migration must retain the old V2 view/guards or branch their logic by immutable rule version so historical V2 settlements remain replayable.


### V3 beneficiary identity binding and combined digest — 2026-11-06

The V3 evidence contract now carries an ordered `beneficiaryIds` list on every subpath. A verified-present result must contain a non-empty unique list; verified-absent and unverified results must contain none. Verified source digests must be lowercase 64-character SHA-256 values; unverified evidence cannot carry a trusted digest. The role ancestry loader derives beneficiary IDs from the exact parent-edge snapshot, and the horizontal merchant adapter derives them from the exact canonical route-hop snapshot.

The settlement planner now requires each recipient list to match the corresponding evidence-bound beneficiary IDs exactly and in source order before calculating shares. It also rejects the order principal as its own beneficiary. `digestReferralV3OrderEvidenceSnapshot` hashes the canonical serialization of all four independent evidence paths; changing a beneficiary identity changes the combined digest. The persistence writer must store this combined digest with the immutable snapshot and allocation.

These checks bind the pure planner to loader outputs, but do not make the loaders or planner a database transaction. Server-side source queries, snapshot persistence, allocation creation, reserve construction, V3 ledger writes, and replay remain separate integration work.


## Owner correction: horizontal referrals are merchant-only — 2026-11-06

This clarification supersedes every earlier V3 design statement that modeled a horizontal-customer subpath or required four referral evidence streams.

- The referral model has exactly **three** eligible attribution paths: vertical merchant ancestry, vertical customer ancestry, and horizontal merchant order-journey attribution.
- There is **no horizontal customer referral path**. Customers do not earn commissions for sharing product links, recommending products, or suggesting purchases. A customer's role in a transaction is purchasing; customer referral entitlement exists only through the separately verified vertical registration ancestry.
- The horizontal mechanism's 20% pool belongs exclusively to eligible merchants participating before the final executing merchant in the persisted stockout-rescue route. The final executing merchant is excluded from this horizontal referral reward.
- A verified merchant route is apportioned equally among its eligible prior merchant participants. A complete authoritative query proving that no route exists sends the horizontal mechanism pool to its own Budget Surplus destination. Incomplete or unverified route evidence holds that pool; it is not treated as absence.
- The vertical mechanism retains its independent merchant/customer split and its existing verified-presence/verified-absence/held rules. No amount moves between vertical and horizontal mechanisms.
- Remove `horizontal_customer` from V3 evidence contracts, canonical snapshots, settlement inputs, planner lines, and tests. Do not build a customer link-sharing tracker or a customer-horizontal evidence loader.
- This clarification does not authorize writer/replay activation, schema migration, reserve release, settlement, payout, historical restatement, or deployment. Historical V1/V2 records retain their immutable historical interpretation.

The three-path pure contract and planner are source-level changes only. Database persistence, V3-aware reserve/reclassification, fulfillment writer, replay, and end-to-end financial verification remain blocked and must be completed before activation.


### Owner clarification — exact registration-ancestry beneficiary set — 2026-11-07

For a registration event, the vertical reward beneficiaries are the actual verified ancestors of the newly registered account: **one account per level on that account's unique parent chain**. The resolver must walk the referred account's parent edges only. It must not query or reward all accounts at the same depth, siblings, cousins, or other users sharing a parent. The newly registered account is not its own ancestor and is excluded.

Apply the approved normalized geometric weights only to this ordered root-to-leaf ancestor list. If the chain is missing, ambiguous, cyclic, duplicated, or otherwise unverifiable, fail closed; do not replace missing ancestors with peers or create a level-wide distribution. Preserve the existing undistributed/held or truthful-surplus handling for an unqualified component.

Required regression: construct a branching tree in which two accounts occupy the same depth, then register a child under only one branch. Assert that only the actual ancestors on that child's chain receive the vertical share and that the same-depth sibling branch receives zero. Also assert that a missing/ambiguous parent edge produces no invented beneficiary. This clarification does not alter pool amounts, channel allocation, weighting ratios, integer apportionment, historical versioning, or payout gates.


---

## Controlling reconciliation — current branch state as of 2026-11-07

This section supersedes conflicting historical checkpoints above. Earlier sections are retained as audit history, not as statements of current implementation.

### Current owner-approved referral policy

- Registration referral is vertical. It rewards only the actual verified ancestor chain of the newly registered account, one account per level; peers/siblings at the same depth are never beneficiaries.
- Current new-order tree weighting is v2 root-to-leaf 4:2:1 for three levels (each lower level receives half the immediately higher level). Historical v1 root-to-leaf 1:2:4 remains immutable for pre-rollout orders and records.
- Horizontal transaction referral is merchant-only and derives from the exact persisted order journey. Every eligible prior merchant receives an equal integer share; the final executing merchant is excluded. Indivisible minor-unit/TAHAWY remainder stays in the horizontal component as Budget Surplus, not as an extra reward to the first merchant.
- There is no horizontal customer-referral path. Customer referral entitlement exists only through the independently verified vertical customer registration ancestry.
- Vertical merchant ancestry, vertical customer ancestry, and horizontal merchant journey are independent evidence paths. No pool value may move between the vertical and horizontal mechanisms.

### Implemented on the active branch

1. Migration 0161 adds immutable algorithm-version snapshots to orders, allocations, registration-tree rewards, and referral settlement headers. Current order placement explicitly stamps v2; legacy defaults remain v1; fulfillment copies the order version; settlement preview/materialization/read-back bind to the stored version.
2. The versioned pure tree allocator and V3 planner use the persisted version for vertical ancestry and exact integer arithmetic for both minor currency and TAHAWY.
3. V3 horizontal merchant allocation is now exact equal-share with any indivisible remainder emitted as a horizontal Budget Surplus line.
4. Route-to-order intent and fulfilled-sale evidence exist (migration 0120), and per-checkout journey sessions/hops/events plus multi-hop resolver/checkout/fulfillment integration exist (migration 0136 and subsequent code checkpoints). The horizontal attribution helper and V3 horizontal evidence adapter are pure attribution components.
5. CircleCI verify passed on the active branch through the versioned-tree and horizontal equal-share implementation. The latest documentation-only branch head must be checked separately after each documentation update.

### Still not implemented or not proven — do not activate financial writes

1. The V3 evidence loaders are not yet integrated as one trusted server-side settlement resolver for all three paths. The V3 planner and adapters are pure components; their presence does not prove a trusted DB evidence snapshot is loaded and hashed within the settlement transaction.
2. No V3 persistence line ledger, V3-aware reserve-balance/reclassification accounting, or V3 financial writer/replay path has been activated. Existing V2 reserve guards count the existing V2 destination tables; inserting V3 lines beside the full immutable referral reserve would double-count the pool.
3. The existing owner settlement preview/materializer/read-back is version-aware for the registration-tree algorithm, but that alone does not constitute activation of the full three-path V3 allocation contract or release of held reserves.
4. Full Worker/D1 financial acceptance remains required: populated migration, three evidence paths, order/principal/role binding, retry/idempotency, concurrency, rollback, replay across historical V1/V2 and new V3, exact pool conservation in minor units and TAHAWY, and no payout reinterpretation. The acceptance inventory must use three paths only.
5. Payout, reserve release, production migration, merge, and deployment remain disabled/not authorized.

### Current execution order

1. Finish source/schema inventory for V3 persistence and reserve conservation, including all triggers/views that count reserves, V2 reward rows, and Budget Surplus.
2. Design and test the additive V3 ledger and reserve reclassification migration on a populated disposable D1 database. Preserve V1/V2 replay and all immutable historical rows.
3. Implement trusted database evidence loaders for vertical merchant ancestry, vertical customer ancestry, and horizontal merchant journey; bind each to the same order/allocation and persist one canonical combined evidence digest.
4. Add one idempotent atomic V3 settlement operation that creates held lines, consumes/reclassifies only reward + surplus amounts, leaves held value in reserve, and reconciles each mechanism independently.
5. Wire preview, materialization, replay, read-back, and Worker RPC tests to the same persisted version/evidence snapshot. No payout state transition in this phase.
6. Separately resolve the three-entitlement same-product stockout compensation semantics before designing its ledger. It is not part of ordinary horizontal referral attribution.

No earlier historical text in this file authorizes horizontal customer rewards, 1:2:4 for new orders, customer link-sharing rewards, or V3 financial activation.

### Owner clarification — horizontal merchant eligibility after stockout — 2026-11-07

The prior wording "three-entitlement compensation" is superseded. This is not a compensation pool or extra reward. It is an eligibility continuation limit for ordinary horizontal referral commission.

- A merchant must have at least three prior fulfilled sales of the exact canonical product to qualify for horizontal referral commission.
- When that merchant's stock reaches zero, the merchant remains eligible for only three further qualifying horizontal referral entitlements for that product.
- After the third entitlement, horizontal eligibility is suspended until stock is replenished. Replenishment restores eligibility; the next stockout begins a new three-entitlement allowance.
- Apply to every merchant whose stock is exhausted, whether route origin or prior referred merchant.
- Keep the sales qualification counter separate from the post-stockout entitlement counter. Scope the latter to merchant + canonical product + stock episode and bind each entitlement idempotently to a fulfilled order/allocation and verified route.
- The final executing merchant remains excluded from horizontal referral rewards. This clarification does not alter vertical registration referral, the three-route-attempt cap, Association eligibility, or commission pool percentages.

The inventory-restock source of truth and current horizontal beneficiary eligibility resolver must be inspected before implementation. No synthetic sales, duplicate rewards, or new compensation ledger are permitted.


### Horizontal stockout eligibility integration checkpoint — 2026-11-07

The owner-approved policy is now represented by a pure evaluator and boundary tests. The evaluator is deliberately not connected to the live settlement writer.

Source audit found that current horizontal attribution maps every prior route-hop origin merchant to a reward candidate, while the current stockout route-attempt limit counts route edges/attempts. Neither applies the newly clarified per-beneficiary sales threshold or the three post-stockout commission-entitlement limit.

The current API has no merchant restock operation. It only creates listings with initial stock, reserves stock at order placement, and restores stock on cancellation. A new immutable restock event/stock-episode record is required to reset the entitlement allowance safely. Do not treat cancellation stock restoration as replenishment and do not reuse the route-attempt count.

Next: inspect the full product/order stock mutation schema and migration runner, then design a unique additive inventory episode/entitlement migration on a populated disposable D1 database. No financial writer integration or payout activation in this checkpoint.


## 13. Final broad-mechanism transfer amendment — 2026-11-07

**This section is the latest controlling owner-approved broad-mechanism rule for V3 and supersedes the earlier statements in this document that prohibited transfer between the vertical and horizontal mechanisms.** The earlier four-subpath design is also superseded as to horizontal customer attribution: current V3 has exactly three evidence paths—vertical merchant registration ancestry, vertical customer registration ancestry, and horizontal merchant stockout-rescue journey. There is no horizontal-customer reward path.

The existing commission split is unchanged: 50% project, 20% registration-referral tree, 20% transaction referral/reroute, and 10% Association. The two original referral source pools are therefore:
- Vertical source pool: the immutable `referral_tree_share_minor` / TAHAWY allocation component (20% of commission).
- Horizontal source pool: the immutable `transaction_referral_share_minor` / TAHAWY allocation component (20% of commission).

The aggregate referral envelope remains 40% of commission. The owner-approved transfer changes only which broad mechanism may receive an absent source pool; it does not change the total commission, split, or source-pool provenance.

| Vertical mechanism evidence | Horizontal mechanism evidence | Required disposition |
|---|---|---|
| Verified present | Verified present | Each mechanism receives its own original 20%-of-commission source pool |
| Verified present | Verified absent | Transfer the complete horizontal source pool to vertical; vertical receives the aggregate 40%-of-commission referral envelope |
| Verified absent | Verified present | Transfer the complete vertical source pool to horizontal; horizontal receives the aggregate 40%-of-commission referral envelope |
| Verified absent | Verified absent | Each original source pool remains separately identified in Budget Surplus |
| Verified present | Unverified | Vertical original pool may be allocated; horizontal original pool remains held |
| Unverified | Verified present | Horizontal original pool may be allocated; vertical original pool remains held |
| Verified absent | Unverified | Transfer the absent vertical source pool to horizontal; the combined amount remains held |
| Unverified | Verified absent | Transfer the absent horizontal source pool to vertical; the combined amount remains held |
| Unverified | Unverified | Both original source pools remain held separately |

Vertical subpath allocation remains merchant/customer registration ancestry only. If both are verified present, they split the effective vertical pool equally; if one is authoritatively absent, the other receives the complete effective vertical pool; if either is unverified, the effective vertical pool is held. Horizontal rewards remain equal among eligible prior merchants in the persisted stockout route, excluding the final executing merchant. The existing minimum of three fulfilled sales of the exact canonical product remains part of merchant eligibility.

A transfer must be an immutable, separately persisted source-to-destination fact. The settlement ledger must reconcile each original source pool independently to transfer-out plus lines funded from that source, and each destination mechanism to its original pool plus transfer-in. A transfer into an unverified mechanism remains held. The pure V3 minor-unit and TAHAWY planners implement this rule; the live fulfillment writer and V3 financial ledger remain inactive until the populated disposable-D1, atomic evidence, idempotency, concurrency, rollback, reserve read-back, and V1/V2 compatibility acceptance gates pass.


---

## Controlling implementation checkpoint — 2026-11-08

The older sections in this document that describe route-chain evidence, V3 evidence loaders, V3 persistence, or the financial writer as missing are historical checkpoints and are superseded by the implementation now present on the active branch.

Current branch evidence includes:

- Route-to-order intent and fulfilled evidence (migration 0120), journey sessions/hops/events (migration 0136), and accepted-order preflight plus atomic fulfillment evidence guards.
- Versioned registration weighting (migration 0161), merchant/canonical-product stockout episodes and explicit restock events (migration 0162), and immutable horizontal eligibility snapshots/decision guards (migrations 0163–0164).
- V3 enrollment and immutable three-path evidence snapshots (migration 0166), V3 settlement-plan/line/transfer persistence (migration 0167), and database exclusion of legacy V2 referral writers for enrolled allocations (migration 0168).
- Subsequent V3 TAHAWY hold, aggregation-source, reserve-conservation/lock, and TAHAWY-only settlement/claim migrations (0170–0180), with corresponding writer, replay, SQL-boundary, SQLite, and disposable local Worker RPC tests.

The actual V3 fulfillment handler is exercised through the built local Worker RPC harness with the test-only exact opt-in binding. The tests prove default-off configuration in tracked Wrangler files, fulfilled-order source-pool preservation, immutable evidence/enrollment, held reserve/component state, TAHAWY claim ownership/idempotency, and synchronized duplicate fulfillment convergence.

**Current limits remain strict:**
- V3 is opt-in and remains disabled in deployed configuration; the test-only Worker config is not production activation.
- Local Worker/D1 and SQLite evidence is not hosted Cloudflare D1 isolation/concurrency acceptance.
- The owner preparation/settlement-plan path does not authorize reserve release or beneficiary payout.
- No SWENETR issuance, live-currency movement, production migration, merge, or deployment is authorized by this checkpoint.

See `docs/FINANCIAL-LEDGER-ACCEPTANCE-MATRIX-2026-11-08.md` and `docs/P1-V3-LIVE-FULFILLMENT-INTEGRATION-AUDIT.md` for invariant-level evidence and exact environment boundaries.


### 2026-11-08 — mixed vs TAHAWY-only writer acknowledgement recovery

A focused source-level comparison of the two V3 persistence writers found an operational asymmetry:

- `persistReferralV3SettlementPlan` (mixed cash + TAHAWY) catches a batch exception and attempts exact committed readback before returning failure. Its readback checks the immutable header, canonical plan digest, transfer rows, and line rows.
- `persistReferralV3TahawyOnlySettlementPlan` (cashless TAHAWY-only) performs exact readback after a normally returned batch, but its outer catch returns `settlement_unverified` without attempting readback.
- Therefore, if a D1 batch commits successfully but its acknowledgement is lost, the cashless writer may report failure despite a fully committed settlement. A subsequent retry should discover the existing committed row and converge idempotently, but the original caller does not get the same acknowledgement-recovery behavior as the mixed writer.
- Existing tests cover cashless claim/reversal integrity and mixed-writer simulated lost acknowledgement. The dedicated TAHAWY-only writer test file does not currently contain a lost-acknowledgement writer test.

**Recommended P0/P1 hardening before hosted D1 validation:** give the TAHAWY-only writer the same catch-path exact readback semantics as the mixed writer, and add a deterministic test adapter that commits the batch then throws. Assert that the first call returns the verified committed result, that a replay returns `repeated: true`, and that header/line/transfer tampering or partial commit still fails closed. This is a caller-observability and retry-recovery consistency improvement; it must not release a claim, pay a beneficiary, mutate the hold, or alter the financial policy.

This is a source/test coverage finding only. No runtime code or database schema was changed in this checkpoint. Hosted independent-client D1 concurrency and production recovery remain separate gates.


### 2026-11-08 — cashless acknowledgement recovery implemented

The TAHAWY-only settlement writer now mirrors the mixed writer's recovery contract: after any exception occurring once its exact readback verifier has been constructed, it attempts a readback and returns success only if the committed header, immutable plan facts/digest, complete line set, and complete transfer set match the intended payload exactly. If the batch rolled back, the row is absent, or any persisted fact differs, it remains fail-closed as `settlement_unverified`.

Regression coverage was added to `tests/referral-v3-settlement-writer.test.ts`:
- Commit-then-throw adapter simulates a lost batch acknowledgement; the first call recovers the committed result and a replay remains idempotent.
- Injected cashless settlement-line insert failure verifies transaction rollback and fail-closed behavior; the independent TAHAWY hold remains held.
- The tests assert one settlement header and one line after recovery, with no duplicate persistence.

Implementation commits:
- `745b219a91aa84d3d43a7456bd2442edd41f9df5` — recovery readback path.
- `ac67068f0b6a9d358396790f63c18285e7b5a2f6` — regression tests and injected failure adapter.
- `b1887188c0bcd90ce9aa51292aa925065f02b077` — recovery verifier scope correction so the catch path can invoke it.

CircleCI `ci/circleci: verify` passed on `b1887188c0bcd90ce9aa51292aa925065f02b077`. This is repository CI evidence for the configured suite; it is not evidence of independent-client hosted D1 concurrency or production database behavior. No payout, hold release, reserve release, remote migration, merge, or deployment occurred.


### 2026-11-08 — TAHAWY claim/reversal lifecycle cross-check

Reviewed the cashless V3 claim path in `recordMyTahawyAggregationChoice`, the account-scoped ledger summary, and migration 0180's source/claim/reversal guards.

Confirmed safeguards:
- Claim source, beneficiary, amount, source currency, fulfilled order, committed settlement, and still-held TAHAWY pool are derived/checked server-side; client input cannot choose a financial amount or beneficiary.
- The cashless V3 claim requires the exact committed reward line and matching held source-pool line; it records zero source minor units and does not require/create a cash reserve.
- A source claim is unique per entitlement; a reversal must point to the exact original claim and preserve account, route, source, amount, currency precision, FX provenance, confirmation timestamp, and policy version.
- A partial unique index permits at most one reversal per claim. Claims/reversals are append-only; source reward cannot be released or reversed until the matching compensation entry exists.
- The direct-live-currency option is explicitly rejected by the current endpoint; the ledger-choice operation is not a payout or SWENETR issuance operation.
- The account summary groups by currency and precision, does not combine unlike currencies, and fails closed if FX provenance is present pending a separately approved conversion path.

Regression test added in `tests/referral-v3-tahawy-only-settlement.test.ts`: after an exact cashless claim and valid compensating reversal, a second reversal for the same claim is rejected and the ledger still contains exactly one reversal.

Verification: CircleCI `ci/circleci: verify` passed on `ee7a5da988cd24e9cd1fc69223fd8dcf77152a9d`. The new duplicate-reversal assertion is included in that exact-head CI run. This remains repository CI evidence, not hosted independent-client D1 concurrency evidence. No source entitlement, claim, hold, reserve, payout, or wallet balance was changed by this review; no live-currency movement, issuance, merge, or deployment occurred.


### 2026-11-08 — reserve terminal-transition and V3 lock audit

Reviewed the reserve status guards (migrations 0014–0017, 0029, 0040–0041), legacy V2 reclassification (0122–0123), V3 settlement ledger (0167–0168), and TAHAWY claim locks (0172–0173).

Findings:
- New commission reserves must be inserted as `reserved`; the schema does not authorize direct insertion as released or reversed.
- Migration 0029 deliberately rejects every transition into `reversed` until a reviewed reversal/reconciliation workflow exists. The repository currently has no authorized reserve-reversal writer; this is an intentional fail-closed boundary, not a missing payout path to work around.
- Terminal `released`/`reversed` reserve states cannot be reopened (0014). Migration 0040 repeats the same trigger name with `IF NOT EXISTS`, so it does not replace the earlier definition; the earlier definition is stricter because it protects both terminal states. This is migration redundancy, not a weakened guard.
- V2 reserve reclassification is append-only and can commit only when the full reserve is exactly conserved into held reward/surplus destinations. It does not release the reserve.
- V3 enrollment prevents legacy V2 reclassification and locks any update/delete of the enrolled referral reserve. It allows at most one exact, positive, `held_for_review`, `reserved` referral reserve for the enrolled allocation.
- V3 mixed-unit settlement requires the exact reserve to remain `reserved`; TAHAWY aggregation claims recheck its identity and amount against immutable source pools. After a claim, migration 0173 blocks reserve status/fact changes and deletion. TAHAWY-only settlements use their independent TAHAWY hold and do not fabricate a cash reserve.
- No reviewed workflow currently moves a commission reserve to `released`; no payout writer was found in the reviewed V3 orchestration. Reserve release/reversal therefore remains deliberately unavailable.

Disposition: no code change is warranted in this pass. Enabling a terminal reserve transition would require a separately reviewed compensating/reconciliation design and dedicated authorization; do not weaken the existing triggers or manually update reserve rows. CI success does not establish hosted D1 concurrency or production migration state.

### 2026-11-08 — V2 fallback and enrollment-boundary audit

Reviewed the active branch's actual fulfillment and owner materialization entry points, the V3 enrollment lock migration, and the feature-flag/replay tests.

Findings:

- The active branch no longer contains the older standalone `src/lib/commerce/referral-settlement-writer.ts` module or its former SQLite test file. The legacy V2 owner materialization flow is implemented in `src/lib/api/commerce.functions.ts` (`materializeOwnerReferralEntitlements`); V3 persistence is handled by the dedicated V3 writers.
- Migration `0168_v3_enrollment_locks_legacy_referral_writers.sql` blocks V2 inserts into the legacy settlement header, reserve-reclassification ledger, tree rewards, transaction-referral rewards, referral Budget Surplus, and referral TAHAWY surplus whenever the allocation has a V3 enrollment.
- The same migration locks updates/deletes of the enrolled referral reserve. It permits only the single exact positive held referral reserve required by the atomic fulfillment batch; it rejects a second reserve. Enrollment itself is rejected if legacy settlement, reclassification, reward, or referral-surplus facts already exist.
- The V2 owner materialization endpoint may still be callable as an API operation, but its first legacy settlement/reclassification writes cannot pass the database enrollment guards. It cannot bypass the V3 ownership boundary by relying only on application-level checks.
- The fulfillment handler checks the protected V3 binding only while processing an accepted order. For an already-fulfilled retry, it independently looks up the persisted V3 enrollment, validates the original vertical/horizontal minor-unit and TAHAWY source pools against the commission snapshot, and requires the corresponding immutable V3 evidence snapshot. This replay verification does not depend on the current feature-flag value and does not create new ledger entries.
- The owner V3 preparation endpoint requires a fulfilled order joined to its exact V3 enrollment and delegates to the V3 evidence/plan writer. That writer persists a held plan; it does not release reserves or pay beneficiaries.

Regression evidence includes the integration test that attempts legacy V2 settlement, reclassification, tree reward, transaction reward, referral surplus, TAHAWY surplus, and duplicate reserve writes after enrollment and expects each to fail. The feature-flag tests verify default-off tracked configurations and exact-string opt-in. The integration adapter remains Bun SQLite/same-process evidence, not independent-client hosted D1 concurrency proof.

Disposition: no runtime change is warranted. The V2 fallback is blocked by database invariants, and disabling the V3 flag after enrollment does not convert a fulfilled V3 order into a V2 replay. Keep hosted independent-client D1 concurrency as an outstanding acceptance gate. No payout, reserve release, live-currency movement, remote migration, merge, or deployment occurred.

### 2026-11-08 — V2 horizontal eligibility filter audit

A focused source-to-ledger trace was completed for the V2-default owner materialization path:

- `loadReferralSettlementPreviewEvidence` reloads the immutable fulfillment-time horizontal decision rows and fails closed if their evidence is not verified.
- For the current horizontal eligibility policy, it supplies only the persisted `eligibleHorizontalMerchantIds` to `buildVersionedVerifiedReferralAttributionPlan`; the plan builder validates that this is a unique subset of the ordered, persisted route referrers before distributing the horizontal pool.
- `buildReferralSettlementDestinations` maps only the resulting positive plan rewards back to the corresponding persisted prior-hop merchant and its immediate receiving merchant. The final executing merchant is not emitted as a beneficiary.
- The regression tests cover a multi-hop journey with only one eligible prior merchant, zero eligible prior merchants (horizontal pool remains in its own surplus), duplicate eligibility IDs, and an outsider ID. This confirms that the legacy V2 owner materializer does not bypass the fulfillment-time three-slot eligibility ledger by rediscovering every route merchant as eligible.
- The same allocation is protected from V2 materialization after V3 enrollment by the previously audited database guards.

Disposition: no code change required. The V2 eligibility-filter path is verified by source inspection and existing unit/integration coverage. This does not extend the evidence to independent-client hosted D1 contention or production state.

### 2026-11-08 — stockout entitlement, fulfillment, and restock race audit

Reviewed migrations 0162–0164, the merchant restock endpoint, the fulfillment batch construction in `src/lib/api/commerce.functions.ts`, and the SQLite ledger-guard tests.

Findings:

- A restock is not a standalone stock update: `restockMerchantProduct` conditionally increments the exact previously-read stock value and inserts its matching idempotent restock event in the same D1 batch. Migration 0162 verifies the resulting product stock and event facts; the event trigger closes the open merchant/canonical-product episode. A later transition back to aggregate zero stock opens the next numbered episode.
- Fulfillment derives the episode ID, current aggregate stock, fulfilled-sale count, and already-consumed entitlement count before constructing the write batch. Those reads are advisory inputs only: migration 0164 rechecks the current order, route hop, verified identity, sales count, aggregate stock, open episode, current entitlement count, eligibility reason, and next sequence at the decision insert boundary.
- The eligibility decision rows, commission allocation, order transition to `fulfilled`, route fulfillment evidence/events, accruals, and the remaining commission records are submitted in the same D1 batch. The V3 path wraps the same fulfillment statements with its enrollment/settlement evidence batch plan. A failed SQL guard therefore prevents a partial order/eligibility commit; a zero-row conditional transition is checked after the batch and is not reported as success.
- Two orders that both pre-read the same entitlement count cannot both consume the same sequence: the migration has both a unique `(stockout_episode_id, entitlement_sequence)` constraint and a trigger that compares the submitted count/sequence with the currently persisted count. The second stale decision is rejected; its encompassing fulfillment batch must roll back rather than fulfill the order.
- Restock-vs-fulfillment is fail-closed at the write boundary. If restock closes the episode before the eligibility decision is inserted, the submitted episode ID no longer matches the current open episode and the decision trigger rejects it. If fulfillment commits first, the entitlement is recorded against the still-open episode and the subsequent restock closes that episode. If the fulfillment pre-read happens after restock, the in-stock state is evaluated without consuming a post-stockout slot.
- Cancellation does not delete or rewrite immutable eligibility decisions. A cancelled order therefore does not silently refund a previously consumed post-stockout entitlement; the allowance is based on recorded entitlement use, not a mutable order status counter.
- The three post-stockout entitlements are per merchant/canonical-product stockout episode and are separate from the maximum three route reroutes.

Existing regression coverage verifies exactly three eligible decisions plus an ineligible fourth, rejects a stale duplicate sequence while keeping the second order accepted, rejects duplicate decision replay, and starts a new sequence at one after explicit restock/new depletion. The API's atomic D1 batch composition and migration guards were source-audited; the SQLite test is a same-process database-boundary test, not a simulation of independent Cloudflare D1 clients contending across edge requests.

Disposition: no source defect was established in this review, so no runtime change or policy change was made. The database constraints and transaction boundary provide a coherent fail-closed design for the reviewed paths. **Hosted independent-client D1 contention remains an explicit acceptance gate**: repository CI and local SQLite tests do not prove production isolation/scheduling behavior. Do not enable V3, release reserves, pay beneficiaries, move currency, run production migrations, merge, or deploy on the strength of this audit.


### Owner decision and V2 held-component ledger — 2026-11-19

The owner approved fulfillment of an otherwise valid sale when vertical ancestry is unverified. The full vertical component is recorded as an immutable held component; it is not treated as absent and does not create a reward or Budget Surplus destination. The horizontal component remains independently reclassifiable, with no vertical/horizontal transfer.

Migration 0252 adds the V2 held-component ledger and balance view. The V2 writer inserts the held component and horizontal destinations atomically; the commit guard reconciles the two components independently; exact read-back and owner audit include the held row. The source reserve remains reserved and no payout/release is enabled.

The held component has no release workflow yet. Evidence resolution must be implemented separately with immutable evidence, idempotent resolution, and an owner audit before any held amount can be distributed or reclassified. Source tests and migration chain are authored but not executed; CI remains pending. V3 remains gated.

## 51. V3 fulfillment / held-reserve boundary checkpoint (2026-11-20)

A branch-level trace confirms that the V3 fulfillment coordinator is an evidence-and-reservation boundary, separate from the later owner-triggered settlement-plan operation:

- V3 fulfillment is enabled only by the exact opt-in Worker binding value and expected distribution policy.
- The atomic fulfillment batch creates the commission allocation, V3 enrollment, fulfillment evidence, and invariant guards. It does not create V3 settlement rows, reclassify the reserve, post legacy reward rows, or pay beneficiaries.
- The terminal invariant requires the original combined referral reserve to remain exactly one row for the allocation, at the full referral amount, with reason `held_for_review` and status `reserved`. It rejects pre-existing V3/legacy settlement, reclassification, reward, and referral-surplus rows for that allocation.
- The older `writeReferralSettlementMaterialization` writer is not imported or called by the active order-fulfillment coordinator. It is the legacy V1/V2 path and is not compatible with a V3 enrollment.

Regression coverage was added to pin the fulfillment/held-reserve boundary. This source-level test does not replace SQLite/D1 execution.

## 52. Existing V3 settlement-plan implementation and owner gate (2026-11-20)

Further repository-tree inspection located the V3 settlement implementation that was not found during the earlier path-only inspection. The controlling implementation already exists in:

- `src/lib/commerce/referral-v3-fulfillment-settlement.ts` — owner-triggered orchestration: requires exactly one V3 enrollment, validates source pools and reserve identity, loads fulfilled-order evidence, persists the immutable evidence snapshot, builds minor-unit and TAHAWY plans, and dispatches either mixed-unit or TAHAWY-only persistence.
- `src/lib/commerce/referral-v3-settlement-plan.ts` and `referral-v3-settlement-persistence-payload.ts` — mechanism transfer and recipient-line planning, exact minor-unit and TAHAWY conservation, deterministic semantic idempotency.
- `src/lib/commerce/referral-v3-settlement-writer.ts` — atomic append-only plan persistence, SQL commit guards, immutable read-back of header, reserve, transfers, and lines.
- `migrations/0167` through `0180` — V3 settlement ledger, legacy-writer locks, arbitrary-precision TAHAWY conservation, and the independent TAHAWY-only hold/claim path.
- `src/lib/api/referral-settlement.functions.ts` — `prepareOwnerReferralV3Settlement` is a separate owner-only endpoint. It requires one fulfilled enrolled allocation and returns explicit false flags for reserve release, reward payout, SWENETR issuance, and live-currency movement.

Existing SQLite integration coverage includes verified-absent paths, held unverified paths, vertical beneficiaries, horizontal stockout beneficiaries, multi-hop routes, mechanism-pool transfer, and TAHAWY-only settlement. The writer suite also covers rollback on line/commit failure, exact read-back, lost acknowledgement, concurrent same-key retries, conflicting plans, immutability, and legacy-writer exclusion. These are repository test definitions; they have not been executed in this session.

**Current boundary:** V3 settlement-plan persistence is implemented, but it is not a reserve-consumption or payout operation. The cash reserve remains `reserved`; reward lines are immutable planned entitlements, not paid balances. The TAHAWY-only path uses its separate hold ledger. Do not describe the V3 plan as cash settlement or payout.

**Next implementation gate:** verify the owner endpoint's API/UI invocation and run the existing SQLite suites on a supported Bun runtime. Then audit any missing negative cases in the V3 orchestration boundary. Keep reserve release, live-currency payout, and SWENETR issuance disabled until their separate approvals and reconciliation controls exist.

## 53. Owner workspace connection (2026-11-20)

The private `/developer` workspace now exposes the existing `prepareOwnerReferralV3Settlement` endpoint. The action requires an order ID and a typed confirmation phrase before submission, reports exact plan/transfer counts and idempotent repeats, and labels the operation as a held plan. The server still independently enforces owner authorization and fulfilled V3 enrollment; the UI is not treated as an authorization boundary.

No reserve release, reward payout, live-currency movement, or SWENETR issuance is exposed by this control. A source-boundary test pins the UI invocation and the explicit confirmation gate. Runtime UI and Bun tests remain unexecuted in this environment.

## 54. Immutable V3 settlement preparer attribution (2026-11-20)

The owner-triggered V3 plan previously persisted its evidence and plan digest without recording which authenticated owner initiated preparation. That audit gap is now closed for new V3 plan rows:

- Migration `0262_referral_v3_settlement_preparer_audit.sql` adds `prepared_by_user_id`, requires it to identify an existing user, and requires it to match `plan_json.preparedByUserId`.
- The authenticated actor ID is passed from the owner-only server function through the V3 orchestrator into the canonical, SHA-256-bound plan.
- The writer reads the actor back with the settlement header and verifies exact identity. The database prevents later actor mutation.
- Historical rows remain nullable because their original initiating actor cannot be reconstructed; they are not silently attributed to the current owner.

Regression tests cover payload binding, owner-to-orchestrator propagation, persisted actor identity, and immutability. These test definitions have not been executed in this session. This is audit attribution for plan preparation only; it does not authorize reserve release, payout, or currency movement.

## 55. Canonical V3 settlement identity guard (2026-11-20)

A consistency defect was found between the V3 payload builder and persistence writer: the builder could emit a caller-supplied settlement ID that did not equal the allocation-derived idempotency key, leaving the writer to reject the otherwise generated payload. The builder now fails at construction unless the settlement ID is exactly `referral-v3-settlement:<allocationId>`. Writer and payload fixtures now use the same deterministic identity, including transfer keys. This prevents malformed plans from progressing to persistence and makes the mismatch visible at the earliest boundary.

## 56. V3 / legacy settlement dispatch isolation (2026-11-20)

The owner-only legacy `materializeOwnerReferralEntitlements` endpoint now checks V3 enrollment cardinality before building any legacy materialization. Duplicate/ambiguous enrollment fails closed; one V3 enrollment returns `v3_settlement_requires_v3_endpoint`. This makes the separate V3 endpoint the only supported plan-preparation path for enrolled allocations and avoids relying solely on downstream legacy-writer SQL triggers to reject a mismatched policy. A source-boundary test pins the guard before the legacy writer call.


## 57. Immutable preparer attribution for TAHAWY-only V3 plans (2026-11-20)

The cashless TAHAWY-only settlement ledger now records the same authenticated preparer identity as the mixed-unit V3 settlement ledger. Migration `0263_tahawy_only_settlement_preparer_audit.sql` adds a nullable historical attribution column, requires new rows to bind it to `plan_json.preparedByUserId` and an existing user, and prevents later mutation. The V3 orchestrator passes the authenticated owner identity into the TAHAWY-only writer; the writer includes it in the canonical SHA-256-bound plan and verifies it during exact read-back. Historical rows remain nullable rather than being assigned a guessed actor.

Regression definitions now cover writer persistence/read-back and the fulfillment-to-TAHAWY-only path. This is audit attribution only: the separate TAHAWY hold remains held, no live-currency reserve is created, and no payout or SWENETR issuance is enabled. Runtime execution remains pending on a supported Bun runner.


## 58. Compensation evidence binds the original settlement preparer (2026-11-20)

The TAHAWY compensation source loader now includes the original V3 settlement preparer identity in the immutable compensation evidence snapshot for both cash-backed and cashless settlement lines. The snapshot therefore connects the claimant's source line and hold evidence to the owner identity that prepared the original plan. The attribution is nullable for historical settlement rows where the original preparer cannot be reconstructed; no identity is inferred or backfilled. This change does not alter claim eligibility, reserve balances, hold status, compensation approval authority, or payout boundaries.

## 59. Cashless settlement header read-back completeness (2026-11-20)

A source review found that the TAHAWY-only writer's canonical persisted header included `enrollment_id` in the database read but omitted it from the expected in-memory header used for exact JSON read-back comparison. This caused the header comparison to fail closed even when the settlement rows were otherwise correct. The writer now includes the enrollment identity in the expected header in the same field order as the read-back query. Regression assertions now verify the persisted preparer, hold, enrollment, committed status, and source pools. Runtime execution remains pending; do not mark this correction tested until the Bun writer and integration suites run on the exact branch head.

## 60. Owner compensation review queue and reason-bound approval (2026-11-20)

The owner now has a bounded, read-only TAHAWY compensation queue on `/developer`. The GET endpoint is owner-gated, private/no-store, returns the oldest pending requests first, and revalidates each request against the current source line, settlement, reserve/hold and evidence digest before exposing it. Any mismatch fails the queue closed.

Approval now requires a written reason (10–500 characters) and the exact typed phrase `اعتماد تعويض تجميع الطحاوي`. The reason and source evidence digest are recorded in both the approved and completed case events. Idempotent replay is accepted only when the same approver, idempotency key, reason and evidence digest match. Migration 0264 enforces reason length, approval actor, and approved-to-completed reason/digest continuity at the database event boundary. The owner UI retains the same idempotency key and draft if the response is ambiguous.

This workflow records only a linked claim reversal and exact source return entries after independent approval. It does not release a cash reserve or TAHAWY hold, move live currency, pay out, issue SWENETR, or alter Budget Surplus. API, UI and SQLite regression tests are authored; Bun and full-chain runtime execution remain NOT EXECUTED.

## 61. Exact compensation completion event linkage (2026-11-20)

The database completion guard now validates more than the approval reason and evidence digest. The completed event's `reversalEntryId` must identify the reversal that compensates the exact original claim; `returnEntryIds` must be a JSON array containing every and only the return rows persisted for that case. Array cardinality and membership are checked against the append-only return ledger using SQLite JSON functions. This prevents a completed audit event from claiming a different reversal, omitting a return leg, or listing unrelated return IDs. The focused SQLite trigger micro-test now covers ten valid/invalid cases; the Bun regression definition and full migration-chain test are authored but not executed.

## 62. Ambiguous approval retry gate (2026-11-20)

The owner UI now blocks retry after an approval request with an ambiguous network result until a fresh, successful, owner-only queue read completes. The original idempotency key and approval reason remain unchanged during this interval. If the queue confirms the case remains pending, the owner can retry using the same key; if the transaction committed, the case disappears from the pending queue. A failed or stale queue read does not unlock the retry control.

## 63. Cashless source snapshot structure and hold identity revalidation (2026-11-20)

A further source inspection found that the cashless compensation evidence object had the hold and hold-line nested under the settlement object because its settlement object was not closed before the hold fields. The snapshot is now structurally aligned with the cash-backed source shape: settlement, hold, and hold-line are sibling evidence sections. The owner queue also explicitly compares the current hold and hold-line IDs to the immutable compensation case columns, in addition to comparing the full serialized snapshot and digest. The owner review displays both cash and TAHAWY source mechanisms plus the exact hold, hold-line, and enrollment IDs.

## 64. Complete owner review source identifiers (2026-11-20)

The owner compensation queue now returns and revalidates the exact cash reserve ID (nullable only for cashless TAHAWY-only settlements), alongside the claim entry, source entitlement, settlement, enrollment, hold and hold-line IDs. The review surface displays these identifiers and labels the cash mechanism separately from the TAHAWY mechanism. Cashless claims explicitly show that no cash counterpart exists rather than presenting a misleading zero-value cash leg.

## 65. TAHAWY-only claim/compensation eligibility parity (2026-11-20)

The claim path and compensation path must agree that a TAHAWY-only V3 allocation is genuinely cashless. Previously, the compensation source loader rejected a TAHAWY-only claim if a referral cash reserve existed for the same allocation, while the claim writer did not apply the same exclusion. That could create a validly claimed source that the compensation workflow would later refuse to reverse and return. Migration 0265 now enforces this in both directions: a claim is rejected if a referral reserve already exists, and a referral reserve insert/reclassification is rejected if a TAHAWY-only claim already exists for that allocation. This closes either ordering of the race at the database boundary. The authenticated claim query applies the same referral-reserve exclusion before attempting the insert. The exclusion is scoped to `bucket_key='referral'` for the exact allocation; unrelated reserve buckets do not invalidate a cashless TAHAWY source.

## 66. Separate preparer, claimant, and approver identities (2026-11-20)

The settlement preparer remains immutable source-provenance metadata only. It is not substituted for the beneficiary/requester and does not grant approval authority. The claimant/requester is derived from the authenticated beneficiary-owned aggregation claim; the approver is independently authenticated as the configured project owner, and the database requires the approver to differ from the requester. No additional rule that the approver must differ from the settlement preparer is inferred here; that would require an explicit owner policy decision. Existing source-attribution tests keep the preparer field separate and do not use it as an authorization predicate.

The migration also exposes `tahawy_only_claim_referral_reserve_conflicts`, a read-only diagnostic view for claims that may have been created before this guard existed. It reports the exact claim, allocation, referral reserve, status, and amount without rewriting historical ledger rows. The new regression seeds a pre-existing conflicting claim and verifies that the view surfaces it; production data must still be inspected before any remediation decision.

## 67. Idempotent replay must revalidate cashless parity (2026-11-20)

The initial 0265 claim guard protects new inserts, but an idempotent retry can encounter a claim created before the guard or a legacy claim now visible in the diagnostic conflict view. Returning that row as a successful replay without rechecking reserve parity would misrepresent a currently conflicting claim as valid. Both the initial idempotency lookup and the concurrent-insert recovery lookup in `recordMyTahawyAggregationChoice` now exclude a TAHAWY-only claim whenever its source allocation has a referral cash reserve. This is fail-closed response behavior only: it does not reverse, delete, repair, or otherwise mutate historical ledger entries. The API-boundary regression pins both lookup paths. Runtime Bun and full-chain verification remain separate requirements.


## 68. Preserve legacy conflict evidence during reserve lifecycle changes (2026-11-20)

The 0265 diagnostic view is intended to keep pre-existing TAHAWY-only claim/referral-reserve conflicts visible until an explicitly audited remediation is performed. A further lifecycle check found that an existing conflicting reserve could otherwise be deleted or reclassified away from the referral bucket/allocation, making the diagnostic conflict disappear without correcting the underlying claim. Migration 0265 now rejects DELETE and UPDATE of the conflicting reserve while the linked TAHAWY-only claim exists. The new guards are narrowly scoped to already-conflicting referral reserves; ordinary reserve deletion and unrelated bucket operations remain governed by their existing lifecycle rules. Regression coverage asserts both reclassification directions (bucket and allocation), deletion rejection, and continued diagnostic visibility.

## 69. Cashless parity follows active claims, not reversed history (2026-11-20)

The claim/reserve parity rule now distinguishes active claims from claims that have a linked reversal entry. Reserve insertion, reserve reassignment/reclassification, legacy-conflict diagnostics, and legacy-conflict deletion protection apply only while the TAHAWY-only claim remains unreversed. Reversed claim rows remain immutable audit history but no longer block a later legitimate reserve lifecycle or appear as unresolved conflicts. This matches the compensation source loader, which already excludes claims with a linked reversal. Regression coverage includes an active legacy conflict that remains protected and a reversed claim whose conflict is excluded and whose reserve lifecycle is no longer blocked.