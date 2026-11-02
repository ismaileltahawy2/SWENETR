# P1 Stockout Route Orchestration — Design Gate

**Status:** Database contracts and a server-side create/list/notification workflow exist; integration and runtime verification remain incomplete.  
**Scope:** Out-of-stock rerouting, exact identity, three-attempt limit, in-app notifications, and hiding the original listing after the third notified attempt.  
**Non-goal:** This design does not grant commission or Association rewards and does not publish the site.

## Existing durable and server contract

- `stockout_referral_routes` records the origin/receiver products and merchants, canonical identity, manufacturing year, confirmed fulfilled-sale count, stock-at-route snapshot, attempt number, idempotency key, and route status.
- SQL guards require zero stock at the origin, active matching canonical products, a verified canonical identity, the matching manufacturing year, at least three persisted fulfilled sales for the original merchant across orders sharing the same canonical product identity; each qualifying order need not reference the origin listing itself, and a receiving account whose role is `merchant`.
- Attempts must be contiguous from 1 through 3 and cannot reuse a receiving merchant for the same origin product.
- Attempt 2 or 3 cannot be created until the prior attempt is `restock_notified`.
- The origin listing may become hidden only after notification on attempt 3; the database then pauses/hides the origin product.
- `user_notifications` is durable and unique per route/recipient/kind.
- `stockout-referral-eligibility.ts` supplies pure exact-specification and eligibility checks only. It does not persist routes, send notifications, or mutate inventory.
- `createStockoutReferral` already authenticates merchant actors, derives the attempt from persisted route history, validates trusted product/identity/sales data, batches route + two notifications + status transitions, and uses an idempotency key. Candidate listing, route history, and personal notifications also exist.

## Server operation — implemented, acceptance still open

`createStockoutReferral` is present in `src/lib/api/commerce.functions.ts`. It authenticates merchant actors, reads authoritative identity/sales/stock facts from the database, derives the attempt from route history, batches route creation with both notifications and terminal-state changes, and uses an idempotency key. The requirements below are the acceptance contract for that implementation; they are not a claim that runtime/API tests have passed. The client must not choose authoritative sales counts, verified identity, route attempt number, or current stock as trusted facts.

1. Authenticate the acting original merchant or an explicitly authorized owner/admin. Reject unauthorized origin-product access.
2. Require a caller idempotency key and derive a stable operation identity. A replay must return the existing route/result rather than create a second attempt or notification.
3. In one database transaction/batch, read the origin and receiver rows and canonical identity from trusted storage. Require different merchants, distinct products, active receiver with positive stock, origin stock zero, exact complete specification match, and verified canonical identity.
4. Count fulfilled orders from persisted order records and verify the exact product identity and manufacturing year from the trusted canonical identity; never accept client-supplied counts or flags as evidence.
5. Derive the next attempt from persisted route history. Enforce maximum 3, contiguous order, no repeated receiving merchant, and previous-attempt notification before allowing the next attempt.
6. Insert the immutable route record and all required recipient notifications atomically. Notifications must use `UNIQUE(route_id,user_id,kind)`; failure to create the required notifications must roll back the route record so a later attempt cannot skip notice.
7. For attempt 3, perform the `restock_notified` → `listing_hidden` transition only after notification rows are durably committed. Verify the origin product was paused/hidden by the database trigger. Do not let attempt 1 or 2 hide the listing.
8. Return a minimal route receipt. Do not create commission rewards from this operation; transaction-referral eligibility and the required three-sale rule need their own immutable evidence and accounting transaction.

## Transaction and idempotency requirements

- Re-read route count and stock under the same atomic transaction as insertion to avoid competing callers creating the same attempt.
- Require exactly one route insertion and the expected notification count. Any zero-row conditional write, unique conflict not matching the same idempotent replay, or notification failure aborts the operation.
- A repeated request with the same idempotency key must not duplicate routes or notifications.
- Two concurrent attempts for the same origin must serialize through the unique `(original_product_id, attempt_no)` constraint and sequence guard.
- A receiver product that becomes unavailable or paused between selection and insertion must fail closed.
- Do not modify or delete route facts. Correct errors through a reviewed compensating/audit event, not by rewriting history.

## Regression tests required before wiring

- Unauthorized merchant; wrong origin owner; same merchant; same product; missing or unverified canonical identity.
- Inactive/deleted receiver, zero receiver stock, nonzero origin stock, mismatched complete specs or manufacturing year.
- Fewer than three persisted fulfilled sales; caller-supplied inflated sales count ignored.
- Attempt 1, attempt 2 without previous notification, attempt 4, duplicate receiver, duplicate idempotency key, and concurrent same-attempt requests.
- Notification failure rolls back route creation; duplicate notification is prevented; notification replay is idempotent.
- Attempts 1/2 cannot hide; attempt 3 cannot hide before notification; after third notified attempt origin listing is paused/hidden.
- No reward or Association ledger writes occur in the route handler.
- Full migration chain and all tests run against disposable SQLite/D1-compatible storage; lint/typecheck/build and CI evidence recorded.

## Implementation sequence

1. **Next:** add API-level tests for cross-merchant replay denial and same-owner replay, and verify idempotency behavior against the handler.
2. Add a failure-injection test proving notification failure rolls back route + notification writes through the handler's database batch.
3. Add concurrency/duplicate-attempt coverage proving the unique attempt constraint and sequence guards fail closed under competing requests.
4. Review the merchant UI wiring only after API acceptance tests pass.
5. Integrate transaction-referral eligibility later as a separate financial workflow; route existence alone must not imply a commission entitlement.

## Evidence boundary

This document records source review, not runtime proof. The current branch has route tables/triggers, the pure eligibility helper, and the `createStockoutReferral` server handler. Migration-level regression cases exist, but automated API-level coverage and end-to-end runtime acceptance remain open. No local runtime test execution is claimed here.


## Source review update — 2026-10-27

- Fixed an idempotent-replay authorization gap in `createStockoutReferral`: replay lookups now include the immutable `original_merchant_id` and return route details only to the original merchant. The catch/retry path applies the same ownership check.
- The handler still needs automated API-level tests for cross-merchant replay denial, same-owner replay, notification failure atomicity, and competing attempts. Migration tests alone do not prove the server handler behavior.
- The current handler selects candidates by canonical identity ID; this relies on the canonical identity record being the authoritative exact specification key. Keep this invariant explicit in API tests so no alternative matching path can weaken exact-spec rules.
- No runtime test execution is claimed for this source change.


### Receiver-role boundary — 2026-10-27

- Added migration `0116_stockout_receiver_must_be_merchant.sql` so a product owned by a supplier/customer cannot be used as a stockout route receiver merely because it matches the canonical identity.
- The candidate-list and route-creation API queries now join the owning user and require `role='merchant'`.
- Added a migration regression case that creates a supplier-owned matching product and asserts route insertion is rejected. This test has not been executed in this environment.


### Candidate-list eligibility hardening — 2026-10-27

- Candidate listing now returns no options once three routes have been recorded for the origin product.
- It excludes receiving merchants already used for that origin, matching the database's no-repeat-recipient rule. Server-side insertion guards remain authoritative.
- These are source changes only; API behavior has not been runtime-tested.


### Atomic batch completion guard — 2026-10-27

- `createStockoutReferral` now appends a NOT NULL sentinel insert to the same batch. It intentionally violates the `user_id NOT NULL` constraint if the expected route status or both recipient notifications are missing; for attempt 3 it also requires the origin listing to be paused/hidden with zero stock.
- The sentinel is a transaction-level rollback guard for conditional statements that may report zero changed rows without aborting D1 batch execution.
- Runtime verification remains pending; this is not a claim that the workflow has passed tests.


### Idempotency replay integrity — 2026-10-27

- Both the initial idempotency lookup and the conflict/retry reconciliation now verify that the stored route is in its expected completed state, exactly two notifications exist for the origin and receiving merchants, and (on attempt 3) the origin listing is actually paused/hidden with zero stock.
- A pre-existing but incomplete route record now fails closed with a review-required message instead of being reported as a successful replay. This protects against legacy/corrupt rows and makes the API response reflect persisted completion state.
- Runtime/API tests remain unexecuted in this environment.


### Database-enforced notification prerequisite — 2026-10-27

- Added migration `0117_stockout_route_notification_status_guard.sql`: a route cannot transition from `created` to `restock_notified` unless both the original and receiving merchants already have durable, route-linked stockout notifications.
- This closes a database-boundary gap where a future writer could mark a route as notified without creating the notifications, which otherwise could unlock the next reroute.
- Updated migration tests to create both notifications before valid status transitions and added a negative test for status advancement without them. Tests have not been executed in this environment.


### Notification audit retention — 2026-10-27

- Added migration `0118_stockout_notifications_are_append_only.sql`. Route-linked stockout notifications retain immutable identity/content and cannot be deleted; recipients can still update `read_at`.
- Updated migration tests to cover reassignment/deletion rejection while preserving the normal read-state update.
- The sentinel rollback fixture now tests a partial notification set without trying to delete an audit record. Runtime tests remain pending.


### Scope correction for notification retention — 2026-10-27

- Review found that migration `0118` initially applied its immutability/deletion triggers to all notification rows, not just stockout route audit records. Migration `0119_scope_notification_audit_guards.sql` drops and recreates those triggers scoped to `kind='stockout_referral'` with a non-null `route_id`.
- The current `user_notifications` schema permits only `stockout_referral` rows and requires a route ID, so a separate `system`-notification fixture would violate the existing schema. The migration is scoped defensively for future notification kinds; tests cover immutable stockout records and mutable `read_at` instead.
- This is an additive correction; the earlier migration is not rewritten. Runtime tests remain pending.


### Canonical identity acceptance clarification — 2026-10-28

- Migration `0123_stockout_route_requires_real_sales.sql` counts persisted `fulfilled` orders by original merchant and canonical product identity; it does not restrict qualifying sales to the original listing ID. The handler and migration tests should preserve this rule.
- The local D1 smoke harness now also asserts that `trg_stockout_route_verified_year_guard` exists after migration application, alongside the sales and notification guards. This is a source change only; the local D1 harness has not been executed in this session.

### Replay notification recipient reconciliation — 2026-10-28

- Static review found that the idempotency replay and conflict-reconciliation queries counted notification rows, not distinct recipients. A corrupted/legacy state with two matching notifications for only one merchant could therefore satisfy the count check despite the other merchant having no notification.
- Updated both replay queries in `createStockoutReferral` to count distinct `user_id` values among the original and receiving merchants. Because the handler rejects same-merchant receivers, the required count of two now represents both distinct recipients.
- This is source-level hardening only. No local tests, lint, typecheck, or CI run are claimed; API-level replay, failure-atomicity, and concurrency tests remain the next verification work.

## Route-lineage gap before referral settlement — 2026-10-31

A focused trace of migrations 0108/0109/0120/0123 and `commerce.functions.ts` found that the current stockout data model does not yet prove the owner's sequential per-sale route semantics:

- `stockout_referral_routes` stores each attempt with the same `original_product_id` and `original_merchant_id`; attempt numbers are unique per origin product. Each new attempt is another origin-to-receiver row. There is no `parent_route_id` or previous-receiver source identity linking hop N to hop N+1.
- `stockout_route_order_intents.order_id` is unique and stores one `route_id` per order. A sale can therefore reference one selected route row, not a persisted ordered list of all hops in a sequential chain.
- The settlement attribution query currently reconstructs participants by reading fulfilled evidence for every route row with the same original product, original merchant, canonical identity, manufacturing year, and attempt number up to the current attempt. It consequently includes evidence from other orders on earlier attempts. The current unit test explicitly expects `prior-order` and `second-order` evidence to enter the same cohort.
- This is not equivalent to proving that a specific sale traversed A → B → C. The current route rows model alternative origin-to-receiver attempts; they do not record B becoming the source merchant/product for the next hop. Product identity equality and attempt ordering alone are not proof of a sale-specific path.

### Required architecture before financial attribution

The route workflow needs an explicit chain and hop model, rather than inferring the path from all fulfilled orders sharing an origin product:

1. A durable route-chain identity bound to the original product, original merchant, canonical identity, and manufacturing year.
2. Each hop records its exact source product/merchant and destination product/merchant, its sequence number, and its parent/previous hop. For a sequential A → B → C path, hop 2 must prove B is the source of the handoff to C.
3. A sale-specific immutable route snapshot records the ordered hops selected for that order. It must be created from server-verified chain state for both manually selected and system-recommended routes.
4. Fulfilled route evidence is tied to that order snapshot and its exact hop IDs. Settlement attribution reads only the current order's snapshot; it must not import participants from another order merely because they share a product or route-chain history.
5. Enforce the maximum three reroutes, no repeated receiving merchant, contiguous hop order, authorized system/merchant actor, and immutable source/destination facts at the database boundary.

The existing product-level attempt history and UI options may remain useful for candidate discovery, but they are not sufficient financial evidence for a sequential per-sale route. Do not wire transaction-referral reward writes until the chain/hop model and order-specific snapshot exist and tests prove both positive A → B → C attribution and exclusion of unrelated orders, unrelated chains, and later hops. No commission percentage or approved beneficiary rule changes here; the confirmed horizontal rule remains equal shares across distinct merchants actually present in that sale's verified route.

### Proposed additive data model for sequential, sale-specific routing — design only

The following is the recommended architecture to close the lineage gap. It is a design proposal, not an implemented migration:

**A. Route chain header**
- `stockout_route_chains`: immutable chain ID, root/original product and merchant, canonical product identity, manufacturing year, lifecycle status, creation actor/source, and timestamps.
- A new chain represents one stockout-routing episode. It is not inferred from product attributes or reused across unrelated stockout episodes.

**B. Sequential hop ledger**
- `stockout_route_hops`: immutable hop ID, chain ID, hop number, nullable parent hop ID, source product/merchant, receiving product/merchant, canonical identity, manufacturing year, idempotency key, and route status.
- Hop 1 source must equal the chain root product/merchant.
- Hop N source must exactly equal hop N-1's receiving product/merchant. This is the database proof for A → B → C.
- Enforce contiguous hop numbers, maximum three reroutes, no repeated receiving merchant within the chain, and exact canonical identity/specification continuity.
- The original merchant cannot rewrite or cancel a committed hop. Only an authorized system workflow or an explicitly permitted source-side action may append the next hop.

**C. Order-specific path snapshot**
- At checkout, persist one immutable order-route snapshot containing the selected chain, selected terminal hop, and the ordered hop IDs from root through that terminal hop.
- A child relation such as `stockout_order_route_hops(order_id, hop_id, sequence_no)` preserves each hop independently and prevents one order from borrowing another order's route history.
- Both manually selected routes and system-recommended routes must resolve to the same chain/hop IDs and use the same server-side snapshot writer.

**D. Fulfillment evidence and financial read model**
- Fulfillment writes evidence tied to the exact order snapshot and exact ordered hop set in the same fulfillment transaction as the commission allocation.
- Settlement attribution reads only the current order's snapshot/evidence. It must not query other orders to infer this sale's participants.
- The horizontal cohort is the distinct source/receiving merchants in that order's verified hop list. The original merchant and each actual receiving merchant appear once; equal distribution and the full ordered path evidence are retained.
- Legacy route rows without parent-hop and order-snapshot proof remain non-attributable for this new settlement rule until an explicit, reviewed compatibility/backfill policy exists. Never synthesize historical hop links from attempt numbers alone.

**Acceptance tests**
1. A → B → C order snapshot includes exactly A, B, C in hop order; horizontal equal shares conserve the full component.
2. An order terminating at B includes A, B only, even if C is later added to the chain.
3. Another order using the same product or chain does not contribute its order evidence to this order's cohort.
4. A different chain with identical canonical product/year does not contribute any hop.
5. Missing parent hop, wrong source merchant/product, skipped sequence, repeated receiver, later hop, altered snapshot, or unverified system recommendation fails closed.
6. A system-selected hop creates the same immutable order snapshot and fulfilled evidence as a manually selected hop.

Implementation remains a separate P1 route-orchestration branch/PR. Do not fold this migration into PR #60's settlement-audit branch; PR #60 remains focused on referral settlement planning/audit and must stay blocked from writer integration until the route PR is merged/rebased and verified.


## Implementation checkpoint — 2026-11-01 09:14 UTC

**Integrated base inspected:** `feat/stockout-route-chain-snapshots-prstack-20261101` at `a18af8313ca6e75a5c61a44f13bb92d7c6dbe5a7`. This is the current PR #60 stack candidate, not a green CI head. No route-chain code or migration has been written in this checkpoint.

### Exact source findings

1. Migration `0108_stockout_referral_routes.sql` defines one route row with the same original product/merchant and a receiving product/merchant. It has no chain ID or parent-hop/source-product identity for a later hop.
2. Migration `0109_stockout_route_sequence_guard.sql` enforces contiguous attempt numbers and no repeated receiver per original product. It does not prove that hop N's source is hop N-1's receiver.
3. Migration `0120_stockout_route_order_evidence.sql` binds one route ID to one order intent and one fulfilled evidence row. It does not persist an ordered per-order hop list.
4. `placeOrder` accepts one optional `stockoutRouteId`, resolves one legacy route row, and inserts one route intent in the order batch.
5. The current attribution resolver's participant query scopes by original product, original merchant, canonical identity, manufacturing year, and `attempt_no <= current.attempt_no`; it does not scope the participants to the current order. The existing test fixture deliberately returns `prior-order` and `second-order` evidence, and the test expects both in the current allocation's cohort. That expectation is incompatible with sale-specific attribution.
6. Fulfillment inserts one legacy `stockout_route_fulfilled_evidence` row for the order's one route intent. It cannot prove multiple sequential hops for that sale.

### Migration numbering and compatibility

The integrated branch contains migrations through `0145_referral_settlement_multi_merchant_ancestry_guard.sql`; `0146` is the next unused numeric prefix on this branch. Confirm the directory again immediately before creating it. Do not edit or backfill legacy route rows into invented chain lineage. Existing rows lacking explicit parent-hop and order-snapshot proof remain non-attributable to the new sequential-route settlement rule.

### Ordered implementation contract

**Step 1 — additive chain and hop facts (`0146`, subject to final schema review).**
- Add immutable `stockout_route_chains` header bound to root product, root merchant, canonical product identity, manufacturing year, creation actor/source, idempotency identity, and creation timestamp.
- Add append-only `stockout_route_hops` rows with chain ID, sequence 1–3, nullable parent hop only for sequence 1, exact source product/merchant, exact receiving product/merchant, canonical identity, manufacturing year, idempotency key, actor/source, and creation timestamp.
- Database guards: sequence 1 source equals chain root; sequence N source product/merchant equals the previous hop's receiving product/merchant; no skipped/duplicate sequence; at most three reroutes; no repeated receiving merchant; no self-hop; source and receiver are active verified merchant-owned products at the required write boundary; canonical identity and manufacturing year remain unchanged; hop identity is immutable and append-only.
- Chain/hop creation must be authenticated server-side. A recommendation is not evidence until the same writer persists its selected chain/hops.

**Step 2 — immutable order-specific snapshot.**
- Add one immutable order snapshot header keyed uniquely by order and chain, with selected terminal hop, exact root identity, canonical identity, manufacturing year, snapshot version, and idempotency identity.
- Add child rows keyed by order + sequence and unique hop ID, containing the exact ordered hop IDs. The database must prove the list is contiguous from hop 1 through the selected terminal hop, all rows belong to the same chain, and the terminal hop matches the header.
- Order creation must persist the snapshot and its ordered children in the same atomic D1 batch as order creation, inventory reservation, order-created event, and any legacy intent compatibility row. Retry with the same order idempotency key must read back the exact same snapshot; a different route payload with the same key must fail.
- Manual and system-recommended routing must call the same authenticated server-side chain/hop/snapshot writer. Client-supplied hop lists are never authoritative.

**Step 3 — fulfillment evidence.**
- Fulfillment must verify the order snapshot and every referenced hop, then insert immutable fulfillment evidence tied to the exact order, allocation, snapshot, and ordered hop set in the same atomic fulfillment batch as the commission allocation and order state transition.
- A missing, altered, incomplete, or mismatched snapshot aborts fulfillment evidence creation; legacy route intent evidence alone is insufficient for the new sequential rule.

**Step 4 — attribution resolver and tests.**
- Resolve participants only by joining the current allocation's order to its immutable order snapshot and fulfillment evidence. Never query other orders by origin product, attempt number, canonical identity, or year to infer this sale's path.
- The horizontal beneficiary set is the distinct original/source/receiving merchants actually present in the current order's verified ordered hops, each counted once. Preserve ordered role evidence separately from the deduplicated beneficiary set.
- Replace the fixture that currently imports `prior-order` and `second-order` into `allocation-1`. Add positive A→B→C coverage and negative unrelated-order, unrelated-chain, later-hop-after-snapshot, wrong-parent, wrong-source, skipped-sequence, duplicate receiver, fourth-reroute, identity/year mismatch, snapshot mutation, and legacy-row non-attribution cases.
- Add concurrent next-hop and duplicate-idempotency tests, plus handler-level Worker/D1 tests proving order snapshot + inventory reservation + creation event atomicity and fulfillment snapshot + evidence + allocation atomicity.

### Execution guard

Do not begin the settlement writer (#58), create transaction reward rows, release reserves, pay beneficiaries, or enable any financial state transition based on legacy route attempts. #61 must be implemented and its exact Worker/D1 acceptance evidence reviewed first. This checkpoint is a source/design review only; no tests were run and no code/migration is claimed implemented.


## Schema implementation status — 2026-11-01 09:16 UTC

Migration `0146_stockout_route_chains_and_order_snapshots.sql` and migration-level regression cases are now committed on the integrated candidate branch.

The schema deliberately keeps the legacy `stockout_referral_routes`, `stockout_route_order_intents`, and `stockout_route_fulfilled_evidence` relations intact. It does not synthesize chain/hop evidence from their product-level attempt numbers. New financial attribution must use only `stockout_route_order_snapshots`, its ordered `stockout_route_order_snapshot_hops`, and `stockout_route_order_fulfillment_evidence`.

The new migration test coverage is source code only until CI runs successfully on the exact commit. No local Bun test has been run. The API integration, fulfillment integration, current-order-only attribution rewrite, and Worker/D1 concurrency/atomicity tests are still not implemented.


## Integrated implementation and Worker verification — 2026-11-02

The earlier 2026-11-01 source/design-only checkpoint is superseded by the implementation below.

- Migrations `0146_stockout_route_chains_and_order_snapshots.sql` and `0147_stockout_route_product_chain_exclusivity.sql` now define immutable chain/hop facts, explicit legacy-route links, per-order immutable snapshots, snapshot-bound fulfillment evidence, and database-level product-chain exclusivity.
- `createStockoutReferral` now creates the first chain hop or appends only the next hop from the exact last receiver, with route notifications and compatibility evidence in one D1 batch.
- `placeOrder` now writes the selected route intent, immutable snapshot header, ordered hop IDs, inventory reservation, order, and creation event in one batch. The resolver reads only the exact order's snapshot and fulfillment evidence.
- `updateOrderStatus` writes the snapshot-bound fulfillment evidence with the allocation and fulfilled transition. Order placement and fulfillment use a `first-primary` D1 session. Fulfillment retries after a dropped caller response are idempotent only when the existing allocation, four component accruals, conservation totals, commission event, and route evidence are all confirmed.
- The CircleCI branch matrix now runs the Cloudflare Worker bundle build, server-function transport check, and `test:http-rpc-security` on this branch. The Worker/D1 RPC suite covers concurrent first-hop chain creation, same-key replay, competing next-hop requests, orders terminating at hops 1 and 2, immutable snapshots after later hops, snapshot-bound fulfillment evidence, third-hop root listing closure, and fulfillment replay after a dropped HTTP response.
- CircleCI `ci/circleci: verify` is success on exact head `708c57fc4615d0be4df13b191dc2507ee76e4b5b`. This includes the full Bun suite, local Wrangler D1 migration smoke test, Cloudflare Worker build, transport verification, and Worker/D1 RPC integration script. No local Bun run is claimed.
- A live Worker transport fault that causes D1 itself to commit and then lose its internal batch acknowledgement is not injected by the RPC suite; the shared `executeD1BatchWithReadback` helper has isolated unit coverage for that case.
- PR #64 remains draft/open and unmerged. Its base PR #60 remains draft/open with CircleCI failure on head `a18af8313ca6e75a5c61a44f13bb92d7c6dbe5a7`. Keep the settlement writer #58 blocked until the base stack failure is diagnosed, the remaining finance dependencies #62/#63 are closed, and the complete stack receives review.
