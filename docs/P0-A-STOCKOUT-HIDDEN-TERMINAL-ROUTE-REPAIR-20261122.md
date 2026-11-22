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
