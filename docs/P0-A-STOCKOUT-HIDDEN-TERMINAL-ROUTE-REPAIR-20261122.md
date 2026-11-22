# Stockout hidden-terminal route traversal repair — 2026-11-22

## Finding

Migration `0115_stockout_final_route_hides_origin_product.sql` pauses and soft-deletes the origin listing after the third referral is notified. Several route-discovery and journey SQL joins still required every origin/intermediate/receiving listing to remain active and not deleted. That contradicted the route-state rule: the listing must disappear from merchant/public product boards, while the already-created referral edge remains usable to route a customer to an in-stock destination.

The same condition affected multi-hop journeys when an intermediate merchant's listing had itself reached its third hidden route.

## Change

On branch `fix/stockout-hidden-terminal-route-journey`, `src/lib/api/route.functions.ts` now permits a paused/deleted route node only when an attempt-3 `listing_hidden` route exists for that exact original product and merchant. The guard is applied to:

- Public route-option discovery, including prior alternatives and recursive intermediate nodes.
- Customer journey path resolution, including the initial receiving product and recursive hops.
- Atomic journey-hop persistence.
- Appending a route hop after an intermediate product has been hidden.

The final customer destination remains required to be active, not deleted, and in stock. Existing open-episode, aggregate-zero-stock, canonical identity, fulfilled-sales, route-status, notification, and hop-count checks remain in place.

## Regression coverage

- `tests/stockout-referral-routes-migration.test.ts`: confirms all three route alternatives remain discoverable after attempt three hides the origin and checks journey seed eligibility for all three.
- `tests/stockout-hidden-intermediate-route.test.ts`: a focused Bun SQLite regression confirms a two-hop route can traverse a paused/deleted intermediate product only after its third route reaches `listing_hidden`.

## Verification and boundaries

- Exact head: `11963dd113af868ba8770e6446f74f902ef7b0f7`.
- CircleCI `ci/circleci: verify`: **success** for that exact head.
- No migration, commission rate, referral percentage, eligibility threshold, three-route cap, ledger, order, or production data was changed.
- No merge, deployment, public release, or production D1 operation was performed.
- Live Worker/D1 and browser end-to-end behavior remain unverified; this checkpoint records repository CI and isolated Bun SQLite regression coverage only.

## Follow-up

Continue with the stockout route-cap scope audit. Current migrations count attempts against `original_product_id`; the route rows are not keyed to `stockout_episode_id`. Do not change whether the three-attempt cap resets after restock until the intended reset scope is explicitly resolved.
