# P1 Stockout Route Journey — Change Impact and Source Map

**Date:** 2026-11-05  
**Status:** DESIGN / CHANGE-IMPACT REVIEW ONLY — no schema or runtime change authorized.  
**Branch:** `fix/commission-reserve-terminal-states`

## 1. Problem

The current implementation persists a reusable stockout route edge and can attach one order to one edge. It cannot prove a multi-edge horizontal path such as A → B → C for a particular order. A fulfilled order linked to B → C proves B routed that sale to C; it does not prove A was part of the same customer's journey.

The approved horizontal rule remains: only prior participating merchants on the exact verified path may share the transaction-referral pool; the final executing merchant is excluded. Path membership must never be inferred from product/merchant matches, route attempt numbers, timestamps, or order chronology.

## 2. Critical cardinality correction

A row in `stockout_referral_routes` is a reusable merchant-to-merchant route edge for an origin listing, not one customer's journey. The same edge can be used by many customers, and a downstream edge B → C may be reached from different upstream edges A1 → B and A2 → B.

Therefore:
- Do not add one globally unique chain ID or one globally unique parent route to each reusable route row.
- Do not enforce global uniqueness of `route_id` in journey membership.
- Represent each actual checkout traversal as a separate journey/session, with ordered references to reusable route edges.
- One route edge may appear in many journey sessions; one journey session has one ordered path.
- Continuity is checked per session: previous edge receiving product/merchant must exactly equal the next edge original product/merchant; canonical identity/year remain equal.
- Freeze the exact path prefix into the order intent at checkout.

This supersedes the earlier candidate that placed one `route_chain_id` and `parent_route_id` directly on `stockout_referral_routes`.

## 3. Source-of-truth map and impact

| Source | Current responsibility | Required journey-aware impact |
|---|---|---|
| `migrations/0108_stockout_referral_routes.sql` | Immutable reusable route edge; local attempt number | Keep edge identity reusable; no one-to-one journey ownership. |
| `migrations/0109_stockout_route_sequence_guard.sql` | Contiguous attempts and no repeated receiver per origin product | Preserve local attempt semantics; separately enforce per-session hop order. |
| `migrations/0110`–`0119`, `0123`–`0129` | Identity/year, sales, notification, listing-hide and intent guards | Preserve existing gates; journey tables must not bypass them. |
| `migrations/0120_stockout_route_order_evidence.sql` | One order intent and fulfilled evidence, each linked to one route | Add nullable journey/session and immutable path snapshot; preserve legacy single-edge evidence. |
| `createStockoutReferral` in `src/lib/api/commerce.functions.ts` | Authenticates origin merchant; derives `attempt_no`; writes edge + notifications + status | Remains edge creator; it must not infer customer journey ancestry. |
| `listStockoutReferralCandidates` | Returns eligible receiver products for one origin | Keep trusted candidate filtering; client does not own path resolution. |
| `listPublicStockoutRouteOptions` | Lists individual edges whose receiver currently has stock | Extend with journey-aware resolution; current stock-positive filter hides intermediate edges after their receiver stocks out. |
| `src/routes/index.tsx` storefront | Shows an optional single-edge route dropdown when the selected product is the receiver product | Replace/extend the one-edge dropdown with a server-resolved route journey; show the actual terminal product/merchant and preserve the journey token across checkout retry. |
| `tests/stockout-route-storefront-contract.test.ts` | Static contract asserts one-edge `stockoutRouteId` selector and route filtering | Replace assertions with journey-aware storefront contract after API/UI design is approved; do not loosen the test before the new behavior exists. |
| `placeOrder` | Accepts one `stockoutRouteId`; validates one edge and writes one intent | Resolve the selected path server-side; bind order to immutable path prefix and reject unavailable intermediate products. |
| `updateOrderStatus` fulfillment | Writes one edge-level fulfilled-evidence row and checks it in final sentinel | Bind fulfillment evidence to journey, terminal hop and unchanged path snapshot. |
| `scripts/test-http-rpc-security.mjs` | Real local Worker RPC covers one-edge route → checkout → fulfillment and replay | Add multi-hop, shared-edge reuse, substitution, intermediate stockout and rollback tests. |

### Concrete storefront traversal gap

For an A → B edge, the public options query requires B's current stock to be positive. If B later stocks out and B → C exists, the A → B edge is filtered out because B now has zero stock; the B → C edge is not selected by the storefront's current dropdown for product B because that dropdown filters on `receiving_product_id === selectedProduct.id` (C, not B). Thus the current single-edge selector cannot traverse the path to C even though both route-edge records may exist. A journey resolver must start from the selected route/product context and follow the exact receiving-product/merchant handoff through valid downstream edges, then expose the actual terminal product and merchant for checkout.

## 4. Candidate additive data contract

### `stockout_route_chain_sessions`

One row per customer/checkout route traversal: stable journey ID, starting route ID, unique idempotency key, immutable resolution-policy version, constrained lifecycle state and creation timestamp. It represents one attempted traversal, not a global route edge.

### `stockout_route_chain_hops`

One row per selected reusable edge in a journey: `id`, `chain_id`, `hop_index`, `route_id`, nullable `predecessor_hop_id`, and immutable snapshots of route/product/merchant/canonical identity/year facts.

- Unique `(chain_id, hop_index)` and unique `(chain_id, route_id)`.
- No global unique constraint on `route_id`: the same edge may appear in multiple customer journeys.
- Enforce contiguous hop numbers, same-session predecessor, no repeated edge/cycle, and exact product/merchant handoff.
- If multiple downstream edges are eligible, use the already-approved trusted-merchant selection rule (origin merchant selection or system recommendation); never choose an arbitrary SQL row or trust a client-supplied path.

### Order intent and fulfillment evidence

Extend `stockout_route_order_intents` additively with nullable journey ID, terminal hop ID/index, and canonical immutable path snapshot (or a normalized immutable snapshot relation). Enforce one intent per order and exact equality with persisted journey hops at intent creation.

Extend `stockout_route_fulfilled_evidence` with the same journey identity and snapshot version/hash. Evidence insertion requires the same order, allocation, intent, terminal hop, receiving product/merchant, canonical identity, and unchanged path. Existing rows without a journey remain historical single-edge evidence and are not upgraded by guessing.

## 5. Server flow and trust boundaries

1. Client requests a starting route; client-supplied route IDs are requests only, not trusted attribution.
2. Server reads every route and downstream candidate from D1. Revalidate route status/notifications, product and owner rows, merchant role, stock, canonical identity and manufacturing year.
3. If the receiver still has stock, it is a terminal execution candidate. If it has become out of stock, continue only through a valid downstream edge for that exact receiving product and merchant.
4. If multiple downstream edges qualify, apply the existing trusted selection policy and persist that decision; do not let an untrusted client redefine it.
5. Reject cycles, missing links, stale notifications, changed identity, paused/deleted products, invalid merchant roles and paths beyond the approved reroute limit. Keep `attempt_no` local to each origin product; `hop_index` is per journey.
6. Persist session, ordered hops, pending order, stock reservation, creation event and order intent atomically. Same idempotency key + same path returns the same order; same key + different path rejects.
7. Fulfillment creates allocation and immutable journey evidence in the existing atomic financial transaction. This does not create referral rewards or release reserves.

## 6. Migration and compatibility

- Add journey/session and hop tables additively; keep existing route rows untouched.
- Add nullable journey references to existing intent/evidence relations; no destructive rewrite.
- Legacy single-edge intents/evidence remain auditable but are insufficient for multi-hop attribution.
- Never backfill journeys by joining on canonical product, merchant, `attempt_no`, timestamps or order chronology.
- Keep the single-edge API during compatibility rollout, but explicitly treat it as single-edge evidence.
- Add triggers for same-session predecessor, exact handoff, immutable snapshot and order/evidence binding.
- No production/preview migration or data mutation is authorized.

## 7. Acceptance tests before implementation is complete

**Worker/D1 RPC:** A → B → C yields two ordered edges and prior referrers [A,B] when C executes; A → B executed by B yields [A]; same A → B edge reused by two customers without cross-attribution; A1 → B → C and A2 → B → C share downstream B → C without mutating each other's snapshots; intermediate stockout resolves downstream without reserving unavailable stock; multiple candidates follow trusted selection; client path tampering rejects; missing predecessor, non-contiguous hop, wrong handoff, cross-session hop, cycle, repeated edge, stale notification, changed identity/year and invalid receiver all fail closed; B → C can have local `attempt_no=1` while journey `hop_index=2`; same-key/different-path rejects; snapshot survives later route/stock changes; injected failure leaves no partial session/hop/order/event/reservation/evidence; fulfillment replay does not duplicate evidence or financial rows.

**Database:** clean and populated upgrade; uniqueness and FK checks; same-session predecessor; contiguous hops; no cycles; exact handoff; immutable snapshots; concurrent same/different-key resolution; local Worker/D1 rollback proof (SQLite-only tests are insufficient).

## 8. Explicit non-goals / unresolved design gates

- No new reroute count; retain the approved three-reroute policy and existing per-origin attempt guards.
- No new customer authority to select merchants where the current rule assigns selection to the origin merchant or system.
- The current storefront exposes only an optional single-edge route dropdown. A multi-hop UI must not be built by simply allowing the browser to submit an array of trusted route IDs; server-side journey resolution and selection policy must be designed first.
- Exact terminal-session lifecycle states and retention require review with cancellation/return/dispute lifecycle.
- No rewards, reserve reclassification, payouts, historical restatement or deployment.

## 9. Evidence boundary

The current local built-Worker HTTP/RPC suite proves a **one-edge** route creation → checkout → fulfillment path on disposable local D1, including replay and 2.5% allocation. It does not prove multi-edge journey identity, shared-edge reuse, cross-customer isolation, multi-hop resolution, or remote/production D1 concurrency. The next implementation must add those cases to the same isolated Worker/D1 harness and record the exact CI commit.


## Downstream authorization and reroute-counter boundary — 2026-11-05

The latest writer and migration inspection sharpens the journey contract:

- `createStockoutReferral` only creates a fresh edge for the authenticated owner of the origin listing. It validates origin stock=0, active/non-deleted state, verified canonical identity, manufacturing year, and at least three persisted fulfilled sales for that merchant/canonical identity. It accepts no journey ID or predecessor hop and therefore cannot prove that a downstream actor owns the receiving product of the prior hop.
- `attempt_no` is a **per-origin-product edge counter**, persisted under `UNIQUE(original_product_id, attempt_no)`; migration `0109` enforces contiguous product-local numbering and prevents reuse of a receiving merchant for that origin. Migration `0113` requires the preceding product-local route to be notified. These guards must remain intact for legacy edge creation; they are not a customer-journey reroute counter.
- The approved journey limit must be represented separately as at most three appended reroutes per journey (initial merchant plus up to three downstream receiving merchants). Use a journey-scoped count/constraint and preserve legacy `attempt_no` values without reinterpretation.
- A downstream append must authenticate the current merchant as owner of the predecessor's receiving product, require that exact predecessor to be the current terminal hop, revalidate intermediate stockout and all existing identity/sales/receiver conditions, and atomically append one successor. A compare-and-set or unique successor constraint must reject competing forks.
- Candidate discovery remains advisory; only the append writer revalidates and commits authoritative state. The original merchant's prohibition on canceling/changing an existing route remains unchanged.

### Existing Worker/D1 evidence clarified

The local built-Worker RPC harness in `scripts/test-http-rpc-security.mjs` already exercises the complete **single-edge** path: three real Worker-fulfilled sales establish eligibility; authenticated route creation persists one route and two recipient notifications; same-key replay does not duplicate them; mismatched payload replay is rejected; routed checkout writes one intent and reserves stock once; receiving merchant accepts/fulfills; exactly one commission allocation and one fulfilled-route evidence row persist; terminal replay does not duplicate allocation, component accruals, or evidence. This is local disposable D1 evidence only. It does not cover multi-hop resolution, downstream append authorization, shared-edge reuse across journeys, journey counter limits, cross-customer isolation, or concurrent successor forks.

### Next acceptance slice — before runtime implementation

1. Add local Worker/D1 fixtures for A→B and B→C, where B owns the intermediate product and only B can append C after its product stocks out.
2. Prove A cannot impersonate B; C cannot append on B's behalf; a merchant unrelated to the predecessor is rejected; and a valid B append preserves the same journey ID and exact predecessor reference.
3. Prove one reusable B→C edge can be referenced by separate journey sessions without sharing journey snapshots or attribution.
4. Prove the journey count allows three reroutes and rejects a fourth, independently of product-local `attempt_no` values; verify a multi-hop journey may legitimately have local `attempt_no=1` on different origin products.
5. Race two successors from the same terminal hop and prove exactly one commits. Retry same idempotency key/same actor/payload and prove same receipt; substitute journey, predecessor, actor or receiver and prove rejection.
6. Inject failure after an early journey/hop/notification/order write and verify the actual local Worker/D1 transaction leaves no partial rows or inventory reservation.

No schema, route writer, storefront, or financial behavior changed in this review.

## Journey-session lifecycle proposal — 2026-11-05 (design only)

The journey is an order-scoped traversal record; it must not inherit the lifecycle of a reusable route edge. Proposed state machine, limited to states already supported by the reviewed order API:

| Journey state | Meaning | Allowed next state |
|---|---|---|
| resolved | Server has resolved and persisted a verified ordered path; no order is bound yet | order_pending |
| order_pending | Exactly one pending/accepted order and immutable route intent are bound | fulfilled or cancelled |
| fulfilled | The bound order reached fulfilled with its allocation and exact path evidence | terminal |
| cancelled | The bound order was cancelled before allocation | terminal |

Do not add rejected, returned, refunded, or expired as journey/order states in this slice. The current order state machine does not define those workflows; journey expiry/abandonment policy and retention are unresolved. A session resolved but never bound to an order must not be silently treated as cancelled or expired until a product policy defines that transition.

### Atomic binding and terminalization

1. Journey resolution creates the session and ordered hops from server-read reusable edges. A unique session idempotency key returns the same resolution; changed path under the same key fails.
2. Order placement binds exactly one order to the session, terminal hop, and immutable path snapshot in the same atomic batch as stock reservation, order creation/event, and route intent. The session transitions resolved → order_pending only if every required row is present.
3. Merchant cancellation while the order is pending/accepted must update the order, restore reserved stock exactly once, append the cancellation event, transition only the bound session order_pending → cancelled, and append a journey-state audit event in the same D1 atomic batch. A sentinel must fail the whole batch if any exact order/session/intent/event binding or stock restoration is absent.
4. Fulfillment must transition the order, create its allocation, create the immutable journey evidence, transition the exact session order_pending → fulfilled, and append the journey-state audit event in the same guarded batch. Replay verifies all persisted facts and creates no new rows.
5. The journey state transition must be compare-and-set from the expected prior state and bound order ID. No route edge status is changed by either cancellation or fulfillment; other customers may continue using the same eligible reusable edge.
6. A cancelled session cannot be rebound to another order or reopened. A new checkout requires a new session and idempotency key. A fulfilled session cannot be cancelled or reclassified as returned by the ordinary cancellation endpoint.

### Required schema guards and tests

- Session identity, resolution policy, starting edge, and creation key immutable; hop rows append-only; one order per session and one session per route-aware order intent.
- State changes append-only in a dedicated journey event relation, with a constrained compare-and-set state projection. Do not use mutable order-event rewriting; migration 0135 makes order events append-only.
- Session transition guard validates exact bound order and intent; cancelled requires order cancelled and no allocation; fulfilled requires order fulfilled, matching allocation, fulfilled evidence and identical snapshot hash.
- D1 Worker tests must inject failure after each early write (stock restore/order state/session state/audit) and prove no partial commit. SQLite transaction tests alone do not prove production D1 batch semantics.
- Test same reusable route edge across two sessions: cancelling session one leaves edge and session two unchanged; a cancelled session cannot be reused; fulfilled replay is idempotent; cancellation after allocation fails; a failed session event insert rolls back the entire order cancellation/fulfillment batch.
- Keep the current one-edge compatibility path explicit. Legacy route intents without a session remain legacy single-edge evidence and are never assigned a session by inference.

This is a proposed implementation contract, not an approved product-policy change or implemented schema. Customer cancellation, merchant rejection, expiry, retention, returns/refunds, and financial compensation remain separate unresolved decisions.


## Additive journey schema checkpoint — 2026-11-05

Implemented migration `0136_stockout_route_journey_sessions.sql`:
- Added order-scoped `stockout_route_chain_sessions`, ordered `stockout_route_chain_hops`, and append-only `stockout_route_chain_events`.
- Added nullable journey, terminal-hop, and snapshot-hash references to existing route order intents and fulfilled evidence; legacy rows remain null and are not backfilled.
- Enforced session-scoped hop uniqueness, maximum four merchant positions (origin plus up to three reroutes), same-session predecessor, contiguous hop index, exact product/merchant handoff, canonical identity/year continuity, and immutable hop/event facts.
- Enforced the proposed journey states and required matching order/intent/evidence/allocation facts for terminal transitions.
- Preserved reusable route-edge rows; no route edge becomes globally consumed by a customer session.

Added SQLite migration regressions for independent sessions sharing one route edge, invalid handoff rejection, and append-only session/event behavior. CircleCI `ci/circleci: verify` succeeded for commit [`4de6bcca8daf9237903a08f3200b0a324228ab4e`](https://github.com/ismaileltahawy2/SWENETR/commit/4de6bcca8daf9237903a08f3200b0a324228ab4e).

**Scope boundary:** this is schema plus SQLite migration-test coverage only. No `placeOrder` journey binding, cancellation/fulfillment session writer, path resolver, Worker/D1 RPC lifecycle test, or production migration has been implemented or run. Existing one-edge order flow remains the runtime path.


## Single-edge runtime lifecycle checkpoint — 2026-11-05

The current route-aware checkout now creates a one-hop journey session in the same D1 batch as stock reservation, pending order, creation event, route intent, and immutable one-hop JSON/hash snapshot. The same batch verifies the resolved and order_pending journey events and exact route/hop/order binding. Existing ordinary orders and legacy route intents without journey IDs remain unchanged.

The existing merchant cancellation batch now transitions only the order-bound journey to cancelled after stock restoration and the cancellation event; it appends the journey event and includes that fact in the final rollback sentinel. The existing fulfillment batch now copies journey identity/terminal hop/snapshot hash into fulfilled evidence, transitions the same session to fulfilled after allocation/evidence, appends the journey event, and requires those facts in the final fulfillment sentinel. Fulfillment replay also requires the terminal journey evidence for journey-bound orders.

Worker/D1 RPC coverage now exercises the new one-hop binding, a second customer reusing the same route edge, cancellation of only the second customer's session with exact stock restoration, fulfillment of the first session, and journey terminal-state replay evidence. CircleCI `ci/circleci: verify` succeeded for commit [`17902a5d8d141dd9f802d9ea921a905c505c0ff5`](https://github.com/ismaileltahawy2/SWENETR/commit/17902a5d8d141dd9f802d9ea921a905c505c0ff5).

**Remaining boundary:** this is one-edge journey runtime integration. Multi-hop server resolution, downstream append authorization, path extension, concurrent fork prevention, full-path snapshots, injected failure at each journey write boundary, and remote/production D1 concurrency remain unimplemented/unverified. No referral rewards, reserve release, payout, or production migration was performed.


## Multi-hop route resolver and checkout integration — 2026-11-05

This checkpoint supersedes the earlier one-edge-only runtime boundary above.

- Added recursive public route-path discovery. A customer sees the first edge and final receiving product, while the UI retains both starting and terminal route IDs.
- Added server-side path resolution with a maximum of four merchant positions (origin plus three reroutes), exact product/merchant handoff, canonical identity/year continuity, verified identity, stock/ownership checks, and cycle rejection.
- Journey creation persists every resolved hop in one D1 batch with one session and one resolved event. A path must be unique between the selected endpoints; ambiguous or missing paths fail closed.
- Route-aware checkout consumes the pre-resolved session, verifies its first and terminal edges, rechecks ordered hops and current route states, and atomically binds the order to the final route edge plus the complete JSON/SHA-256 path snapshot.
- Order idempotency preserves the starting route identity and rejects a changed explicit journey session. Legacy one-edge callers remain compatible.
- The storefront starts the journey before checkout and submits the session ID; route options expose the final product and hop count.
- Worker RPC creates an authenticated B→C route after B has three fulfilled sales, discovers A→B→C, resolves both hops, orders final product C, and fulfills through merchant C. CircleCI verify passed for commit [`1305dc5b54babe756fe166794860089ea577d9ed`](https://github.com/ismaileltahawy2/SWENETR/commit/1305dc5b54babe756fe166794860089ea577d9ed).

**Remaining P1 boundaries:** failure injection at each journey write, concurrent route-graph mutation and D1 race/fork behavior, remote/production D1 concurrency, and referral entitlement attribution/settlement over the full saved path remain unproven or unimplemented. Worker integration uses local Wrangler D1 only. No production migration, payout, reserve release, or financial restatement was performed.


## Journey rollback and concurrent append verification — 2026-11-05

Follow-up to the multi-hop resolver checkpoint:

- Journey-start Worker test injects a failure at the resolved-event write after session and hop writes; D1 batch rollback leaves zero session and hop rows.
- Checkout Worker test injects a failure at the order_pending journey-event write after order, stock reservation, route intent, and session update attempts; batch rollback leaves no order or route intent, keeps the session resolved, and preserves final-product stock. The same idempotency key succeeds after the injected trigger is removed.
- Two concurrent authenticated downstream append requests against the same predecessor produce exactly one successor and one rejected attempt; no fork is persisted.
- Every resolved hop insert now rechecks origin ownership, active state, stockout state (with the existing listing-hidden exception), exact canonical identity, merchant roles, verified identity, fulfilled-sale eligibility, receiving-product ownership/state, and final-hop stock at the D1 write boundary.
- CircleCI verify passed for commit [`e908469cd6933dd3246b9a6a2ea4a4abcdc741f6`](https://github.com/ismaileltahawy2/SWENETR/commit/e908469cd6933dd3246b9a6a2ea4a4abcdc741f6). The branch's CircleCI config runs the Worker RPC security suite on this branch.

**Still unproven:** concurrency and atomicity on remote/production D1, failure injection at every remaining cancellation/fulfillment/reconciliation write boundary, and referral participant attribution/reward settlement across the complete path. The tests above use the local Wrangler D1 Worker environment only. No production migration or financial settlement was performed.


## Horizontal referral participant projection — 2026-11-05

Added a pure projection from ordered journey-hop facts to horizontal referral participants. Each hop's origin merchant is included once; the final receiving merchant (the executing seller) is excluded. It rejects invalid order, broken merchant/product handoffs, canonical identity/year drift, cycles, duplicate identities, unsupported route states and paths longer than four hops. Tests and CircleCI verify passed for `b686198a7d5a1968fc55bf75e92953a246b56c4c`.

This helper does not authenticate or fetch rows, and is not wired to financial settlement. Only a server-side validated persisted journey may be its input. Reward creation, attribution records, reserve reclassification, idempotency/rollback integration and payout remain gated and unimplemented.
