# Stockout hidden-terminal route traversal repair — 2026-11-22

## Finding

Migration `0115_stockout_final_route_hides_origin_product.sql` pauses and soft-deletes the origin listing after the third referral is notified. Several route-discovery and journey SQL joins still required every origin/intermediate/receiving listing to remain active and not deleted. That contradicted the route-state rule: the listing must disappear from merchant/public product boards, while the already-created referral edge remains usable to route a customer to an in-stock destination.

The same condition affected multi-hop journeys when an intermediate merchant's listing had itself reached its third hidden route.

## Change

On branch `fix/stockout-hidden-terminal-route-journey`, `src/lib/api/route.functions.ts` now permits a paused/deleted route node only when an attempt-3 `listing_hidden` route exists for that exact original product and merchant. The guard is applied to:

- Public route-option discovery, including prior alternatives and recursive intermediate nodes.
- Customer journey path resolution, including the initial receiving product and recursive hops.
- Atomic journey-hop persistence.
- Appending a route hop after an intermediate product has been hidden, including the server preflight that runs before its atomic SQL batch.

The final customer destination remains required to be active, not deleted, and in stock. Existing open-episode, aggregate-zero-stock, canonical identity, fulfilled-sales, route-status, notification, and hop-count checks remain in place.

## Regression coverage

- `tests/stockout-referral-routes-migration.test.ts`: confirms all three route alternatives remain discoverable after attempt three hides the origin and checks journey seed eligibility for all three.
- `tests/stockout-hidden-intermediate-route.test.ts`: focused Bun SQLite regressions confirm (1) a two-hop route can traverse a paused/deleted intermediate product only after its third route reaches `listing_hidden`, (2) earlier alternatives become valid journey starting edges only after the same terminal state exists, and (3) the append preflight admits a hidden source only when that terminal route exists.

## Verification and boundaries

- Exact final code/test head: `04f1d73846c219877514fbb9beaf4a0599473f67` (append-preflight correction: `3f1083aedf8598ecfedd5304e3db18470a7d123e`).
- CircleCI `ci/circleci: verify`: **success** for final code/test head `04f1d73846c219877514fbb9beaf4a0599473f67`.
- No migration, commission rate, referral percentage, eligibility threshold, three-route cap, ledger, order, or production data was changed.
- No merge, deployment, public release, or production D1 operation was performed.
- Live Worker/D1 and browser end-to-end behavior remain unverified; this checkpoint records repository CI and isolated Bun SQLite regression coverage only.

## Counter boundaries retained

The three relevant counters remain separate and unchanged:

- `attempt_no` is a per-origin-product route-edge counter (`UNIQUE(original_product_id, attempt_no)`, attempts 1–3); it is not an entitlement counter and is not reset by the stockout-episode table.
- Customer journey length is separately capped at four total hops (the initial edge plus up to three downstream edges).
- Horizontal commission entitlement is separately counted per merchant + canonical product + stockout episode; verified restock closes that episode and a later episode receives a fresh three-entitlement allowance.

Preserve these independent scopes in future changes. Do not reinterpret route `attempt_no` as journey `hop_index` or as the per-episode commission entitlement sequence.


## Follow-up lifecycle audit

A follow-up source inspection covered the journey start resolver, journey-hop batch persistence, append preflight and batch, order binding, and the home-page route selector.

- `startStockoutRouteJourney` accepts a hidden initial receiving node only when the exact product + merchant has an attempt-3 `listing_hidden` route; recursive source/receiving checks use the same terminal-state exception. Its final-product join still requires an active, non-deleted, positive-stock destination.
- Journey-hop persistence retains the hidden-terminal exception for both origin and receiving nodes. The positive-stock guard is applied to the final hop only; the preceding edge and route continuity checks keep hidden nodes intermediate rather than final.
- `appendStockoutRouteJourneyHop` checks the hidden-terminal exception in both its server preflight and conditional insert SQL. The next receiving product must still be active, non-deleted, and in stock.
- `order.functions.ts` validates the persisted ordered hop chain, predecessor links, route snapshots, canonical product identity, and final receiving product. It does not impose an active-listing requirement on intermediate hop products; ordinary order creation and final fulfillment still require the actual ordered product to be active and available.
- `src/routes/index.tsx` selects route options by the final `receiving_product_id`; it does not expose a hidden intermediate listing as the selected purchase destination.

### Verification qualification

The current Bun regression file uses an in-memory SQLite fixture that reproduces the relevant recursive SQL predicates and preflight condition. It does **not** invoke the production server-function handlers or execute the exact production D1 batch statements. Therefore it is useful isolated regression coverage, but it is not a production-query integration test. CircleCI success confirms the configured repository job passed; it does not close this test-provenance gap or establish live Worker/D1 behavior.

### Remaining validation gate

Before treating this route lifecycle as production-verified, add an integration-level test that executes the actual production SQL/handler path against a schema built from the relevant migrations, including the full persisted journey and order snapshot. Then verify the same path in a controlled Worker/D1 environment. Until those checks exist, retain the status as **CI-verified / production-D1-unverified**.

## Follow-up regression checkpoint — 2026-11-22

- Added a negative regression in `tests/stockout-hidden-intermediate-route.test.ts`: even when a paused/deleted final candidate has its own attempt-3 `listing_hidden` terminal route, it must not be returned as the final journey destination.
- The test deliberately exercises the distinction between a hidden node that may be traversed as an intermediate and a final destination, which must remain active, non-deleted, and in stock.
- Test-only commit: `a8831bc31177cb2984ad18b71c1ece8c7cf7d81a`.
- CircleCI `ci/circleci: verify` for that commit: **success**.
- This is still isolated Bun SQLite regression coverage. It does not close the production-handler / exact D1 batch integration gap described above.

## Worker/D1 journey integration checkpoint — 2026-11-22

- Extended the existing `scripts/test-http-rpc-security.mjs` harness rather than creating a parallel test runner. The harness starts a local Wrangler Worker backed by an isolated local D1 database and invokes the registered server functions through the HTTP/RPC boundary with authenticated merchant sessions.
- The added scenario creates the third route for intermediate merchant B, verifies that B is durably paused/deleted with `listing_hidden`, then calls the actual `startStockoutRouteJourney` server function for the earlier A → B → C route.
- The integration assertions verify that the persisted journey contains exactly two ordered hops, the first edge terminates at B, the second edge starts at B and terminates at C, route status snapshots match their persisted route rows, and the journey resolves without an order. The final C destination remains active and in stock.
- The test fixture performs a verified restock of final receiver C through the authenticated merchant server function before starting the journey, and checks that the stockout episode closes. This avoids relying on a stock value left behind by preceding scenarios in the long-running integration script.
- Exact checkpoint commit: `26368c6a4abb25e25d433d917bd1f3e40d5581e7`; CircleCI `ci/circleci: verify`: **success**.
- The earlier checkout-and-fulfillment extension was not retained: its CI run failed, and the available status endpoint did not expose the job failure output needed to attribute the cause. No claim is made that checkout or fulfillment through a hidden intermediate has passed this integration scenario.
- This materially closes the journey-resolver handler gap for a local Worker/D1 fixture, but does not establish production D1 behavior, production data safety, or the complete order/fulfillment path. Retain the status as **Worker/D1 journey integration CI-verified / production-D1 and hidden-intermediate checkout unverified**.
