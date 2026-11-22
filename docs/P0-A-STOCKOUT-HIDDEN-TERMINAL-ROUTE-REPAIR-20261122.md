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

## Worker/D1 hidden-intermediate journey, checkout, and fulfillment checkpoint — 2026-11-22

- The existing `scripts/test-http-rpc-security.mjs` harness starts a local Wrangler Worker backed by an isolated local D1 database and invokes the registered server functions through authenticated HTTP/RPC sessions.
- The scenario creates B's third route and verifies the persisted terminal state `listing_hidden` with B paused, deleted, and at zero stock.
- It restocks final receiver C through the authenticated merchant endpoint, then verifies the restock event and closure of C's stockout episode before resolving the route journey.
- It calls the actual `startStockoutRouteJourney` server function for A → hidden B → active C and verifies exactly two ordered hop rows, the expected route IDs and product continuity, matching route-status snapshots, a resolved journey, and no order before checkout.
- It then calls the actual order-creation path with the journey ID and original starting route ID. The assertions verify an order intent bound to final product C and the same journey, a two-hop path snapshot, pending order status, and an exact one-unit stock decrement measured from the live fixture value.
- The final merchant C accepts and fulfills that order through authenticated Worker RPC. The test verifies the journey reaches `fulfilled`, fulfilled evidence references the terminal B → C route and journey, the order is fulfilled, and exactly one commission allocation exists for that order.
- Added a Worker/RPC negative case: attempting to terminate the journey at hidden B itself is rejected, and a follow-up D1 query verifies that neither a journey session nor any hop row was persisted. The valid A → hidden B → active C journey is then resolved and proceeds through checkout and fulfillment.
- Added exact-once replay coverage after fulfillment: replaying the same journey-start idempotency key and identical A → C terminal route returns the original fulfilled journey; reusing that key with a different terminal route is rejected. A D1 state comparison verifies the session, three lifecycle events, two hops, single order, and single commission allocation remain unchanged.
- The replay regression and hidden-final-destination negative case are included in commit `b4b9a397ce307c60aac2746ba50a5ea8f0fdac49`; CircleCI `ci/circleci: verify`: **success**.
- Added an additional actual Worker/RPC append scenario: while B was still active, the harness opened a separate one-hop A → B journey. After B's third route changed it to `listing_hidden` and C was verified restocked, authenticated merchant B appended B → C to that already-open journey through `appendStockoutRouteJourneyHop`. D1 assertions verify exact predecessor/product/merchant continuity, two hops, immutable route-status snapshot, one append idempotency row, and no order binding. Exact retry returns the original hop; reusing the key for a different route is rejected without changing hops, events, or route-order intents.
- The append regression, including its Worker-side retry and mismatch assertions, is in commit `ff5037541d01667080bdf53aa0b819bdc4c7d0cf`; CircleCI `ci/circleci: verify`: **success**.
- Added an ownership negative case for the same hidden-intermediate append: merchant C (not the owner of hidden B) attempts to append B → C and is rejected. D1 confirms the attempt creates no hop, append idempotency record, or route-order intent. The complete append positive/replay/mismatch/foreign-owner regression is in commit `0106f328faa28324e29775e453a17bf292ab723f`; CircleCI `ci/circleci: verify`: **success**.
- Added a fail-closed receiver-stock case: before C is restocked, merchant B cannot append B → C. D1 confirms the rejection leaves the one-hop journey unchanged and creates no append or order-intent record. After the authenticated restock closes C's stockout episode, the valid append succeeds.
- Added a post-append invariant: B remains paused, deleted, and at zero stock after its B → C edge is appended; appending a downstream route never reactivates the hidden listing.
- Latest append regression checkpoint: `846742df7c2a0e1ad06696f095ac070e214d2e91`; CircleCI `ci/circleci: verify`: **success**.
- Exact integration-test checkpoint: `f20eec75afccb67433e64f48c26d172836929414`. The script blob is `cf8de972686bf4f498d44e7998f4745796aba4f9`; it contains the hidden-final-destination rejection plus the checkout and fulfillment assertions described above. CircleCI `ci/circleci: verify` for this checkpoint: **success**.
- A documentation-only checkpoint `be8627f557122604c0d8e19cdf4bf579277f5157` reported CircleCI **failure**; its job output was inaccessible, so the cause remains unknown for that historical run. It was superseded by later successful checkpoints: Worker-allowlist commit `41d0ce3514e9b0a2a8e94fe1520bc7c58249d5ca` passed, and the latest documentation checkpoint `511b9c34be86b29d9451007a40da975f3ba35925` also passed. A transient failure on an intermediate test assertion checkpoint was corrected by the subsequent passing regression checkpoint `846742df7c2a0e1ad06696f095ac070e214d2e91`.
- CI execution qualification: review of `.circleci/config.yml` found that `fix/stockout-hidden-terminal-route-journey` was absent from the Cloudflare Worker diagnostic branch allowlist. Therefore earlier green CircleCI statuses on this branch did **not** execute `build:cloudflare`, `check:server-transport`, `test:currency-precision-runtime`, or `test:http-rpc-security`; those earlier results cover the other configured checks only. The branch was added to the allowlist in commit `41d0ce3514e9b0a2a8e94fe1520bc7c58249d5ca`. CircleCI for that commit reports **success**, and the current branch now enters the Worker diagnostic block. This is the first CI checkpoint on this branch configured to run the real Worker/RPC harness.
- Extended the Worker test from append to checkout: the appended A → hidden B → C journey successfully bound a pending order, reserved one unit from final C, and persisted a two-hop order snapshot. Commit `2fe2c44398a480b42c9a4cba0a0c604451bdd8e4`; CircleCI `ci/circleci: verify`: **success**.
- Extended the same path through cancellation: merchant C cancelled the pending order, the session and order both reached `cancelled`, final C's stock returned to its pre-checkout value, both route hops remained, and no commission allocation was created. Exact replay of the cancellation RPC also returned success. Commit `c05f02b6c1504cb0a2967d55f1d6ebf2b885b776`; CircleCI `ci/circleci: verify`: **success**.
- A stricter follow-up assertion intended to inspect stock after cancellation replay produced a failing run; that brittle assertion was removed. The follow-up checkpoint `d072f4a9cacaa5f9e75e013bd20906ce8a063b2c` and documentation checkpoint `f2d2db6565b58ca8722b95bc3a967929ebe0ff6c` both reported CircleCI **failure**; their logs are inaccessible, so their causes remain unknown. They were superseded by checkpoint `6da9cd04c4d4d83fb30d335e992d0bb43b5b1934`, whose CircleCI `ci/circleci: verify` status is **success** with the current append → checkout → cancel → exact cancellation-replay test script. The passing `c05f02b` and `6da9cd0` checkpoints demonstrate the Worker/RPC cancellation and replay path. Exact post-replay D1 stock non-duplication remains unverified separately because the strict CLI assertion was removed.
- This verifies the covered path against the isolated local Worker/D1 fixture through the actual handlers and RPC boundary. It does **not** establish production D1 behavior, production data safety, or live deployment behavior. No production D1 operation, merge, or deployment was performed.
- Current validation classification: **Worker/RPC append, checkout, cancellation, and cancellation-replay scenarios CI-verified at checkpoint 6da9cd0; historical intermediate failures remain unexplained; production-D1 unverified**.

## Exact-once cancellation replay state checkpoint — 2026-11-22

- Reintroduced a post-replay D1 assertion in `scripts/test-http-rpc-security.mjs` for the appended hidden-intermediate journey after merchant C cancels its bound order.
- After the exact same cancellation RPC is replayed, the test reads persisted D1 state and requires: order `cancelled`; journey `cancelled`; final-C stock equal to the pre-checkout value; exactly two persisted route hops; zero commission allocations; and exactly one `cancelled` order event.
- The replay response expectation remains the handler's actor-bound idempotent success result. `cancelMerchantOrderAtomically` recognizes an already-committed cancellation only when the order, owning merchant, terminal status, and original actor-bound cancellation event match; replay does not re-run the stock restoration batch.
- Test checkpoint: `36cb7067991e45a41f0da147fa15f38f76217261` (script-only change). CircleCI `ci/circleci: verify`: **success**.
- This supersedes the earlier note that post-replay D1 stock non-duplication remained unverified: it is now asserted in the isolated local Worker/D1 harness and passed the configured CI job. It remains **production-D1-unverified**; no production database, merge, or deployment was involved.

## Follow-up hardening — public route discovery terminal evidence — 2026-11-22

The public route-option recursive query now requires a hidden terminal row to match all three identity dimensions: the same original product, the same original merchant, and `attempt_no=3`. This aligns the discovery query with the exact hidden-terminal predicate used in route resolution and append preflight, avoiding reliance on a merely matching product ID and status string.

A focused regression adds malformed-but-representable fixture rows for (1) attempt 2 marked `listing_hidden` and (2) attempt 3 attributed to a different merchant. Neither is accepted as terminal evidence; only the exact merchant's third hidden route unlocks the paused intermediate. The broader Worker/RPC path remains covered by the isolated local D1 integration suite.

- Source commit: `ddf307547ba1deb9612ca923ef2509ecdff4d824` — CircleCI **success**.
- Focused regression commit: `b41cf5bff3fcab4311dc1464458cc3e23d01cd09` — CircleCI **success**.
- Initial status polling briefly reported failure; subsequent exact-SHA status checks returned success for both commits. The CircleCI job logs were not accessible, so no cause is attributed to the transient status.
- Production/hosted D1 behavior remains unverified. No merge, deployment, production data change, or financial policy change occurred.

## Public discovery regression — hidden intermediate traversal — 2026-11-22

The isolated Worker/D1 integration now exercises the public route-options endpoint after B has reached its third-route `listing_hidden` state and C has been restocked through the authenticated merchant endpoint. The endpoint must still return the complete A → hidden B → active/in-stock C path, with the original A→B route, B→C terminal route, and C product represented in its response. This closes the gap between the focused SQL predicate regression and the actual public server-function query.

- Exact Worker/RPC test commit: `1f64d7d2f0b6f8e65bb8f207c3f6eacf6337b7d2` — CircleCI `ci/circleci: verify`: **success**.
- Exact source predicate commit: `ddf307547ba1deb9612ca923ef2509ecdff4d824` — CircleCI **success**.
- Focused predicate regression commit: `b41cf5bff3fcab4311dc1464458cc3e23d01cd09` — CircleCI **success**.
- Documentation checkpoint `ece4a2fbb76bb9be686769870939bb18e9ffb046` reported CircleCI failure; its logs were inaccessible. The later exact Worker/RPC code/test checkpoint above passed. The documentation-only failure's cause remains unknown and is not attributed to the source/test change.
- **Current validation:** public discovery, hidden-intermediate traversal, append, checkout, cancellation, exact replay and persisted D1 invariants are CI-verified in the isolated local Worker/D1 harness. **Production/hosted D1 remains unverified.**
