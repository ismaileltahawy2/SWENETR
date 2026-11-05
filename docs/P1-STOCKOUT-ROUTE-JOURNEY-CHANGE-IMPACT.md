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
