# P1 Stockout Route Orchestration — Design Gate

**Status (2026-11-16):** Sequential route orchestration, immutable order snapshots, fulfillment evidence, recommendation parity, route-selection parity, concurrency, notification rollback and terminal-attempt Worker/D1 acceptance are implemented and verified on the active branch. Issues #61 and #73 are closed. Financial reward settlement remains a separate gate.  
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

## Server operation — implemented and Worker/D1 acceptance verified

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

This paragraph is the historical 2026-10-27 evidence boundary and is superseded by the 2026-11-16 Worker/D1 acceptance reconciliation below.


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


## Local Worker/D1 one-edge acceptance checkpoint — 2026-11-05

The built-Worker HTTP/RPC harness now exercises the one-edge lifecycle using disposable local D1:
- three origin-merchant fulfilled sales are created through the actual fulfillment RPC and then independently counted from persisted rows;
- an ineligible/self/foreign-origin route request is rejected without route or notification writes;
- a valid route creates one edge and exactly two recipient notifications;
- same-key/same-payload replay is idempotent; changed origin or receiver under the same key is rejected;
- checkout using that route creates one order intent, creation event and one stock reservation;
- checkout replay does not reserve stock twice;
- receiving merchant accepts and fulfills the routed order; one commission allocation and one edge-level fulfilled-evidence row persist;
- the fixture confirms the 2.5% commission and 50/20/20/10 component allocation;
- terminal fulfillment replay does not duplicate allocation, component accruals or route evidence.

This closes the earlier one-edge RPC coverage gap recorded in the 2026-10-27/28 notes. It does **not** prove notification-failure rollback, competing route-creation concurrency, multi-hop A → B → C journey identity, shared-edge reuse across customers, route-path selection, or remote/production D1 behavior. Those remain open. The exact CI commit and job must be recorded in the execution register before this checkpoint is called CI-verified.

## Multi-hop journey design correction — 2026-11-05

The route table stores reusable edges, not customer journeys. A route edge can be reused by multiple customers and can be shared by different upstream paths. Therefore, a global `route_chain_id` or `parent_route_id` on `stockout_referral_routes` would impose incorrect one-parent/one-journey cardinality and is superseded.

The design now places journey identity in separate per-checkout session/hop relations. Each session composes reusable route edges, validates exact product/merchant handoffs, and freezes the path prefix into the order intent. See `docs/P1-STOCKOUT-ROUTE-JOURNEY-CHANGE-IMPACT.md` and the corrected model in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`. No migration or runtime writer has been added.


---

## Current acceptance reconciliation — 2026-11-07

This section supersedes the earlier statement that no Worker/API-level stockout-route coverage exists. The active CircleCI Worker RPC suite now exercises the actual createStockoutReferral endpoint and route-aware order path.

### Covered by Worker RPC tests

- Unauthenticated caller rejected without route/notification ledger changes.
- Customer role rejected from merchant-only horizontal route creation.
- Authenticated merchant cannot route another merchant's origin product or route a product to itself.
- Ineligible origin rejected without ledger writes; three exact-canonical fulfilled sales are created through the actual Worker fulfillment RPC before the eligible route case.
- Eligible route creation writes the expected route state and both notifications.
- Same-owner idempotent replay returns the existing route without duplicate notifications.
- Reusing the idempotency key with a different origin or receiving product is rejected without changing route/notification counts.
- A valid route is consumed by route-aware checkout; the pending order, route intent, one-hop journey session, immutable snapshot, and order-pending event are bound atomically.
- Same-payload checkout replay does not duplicate order/intent or reserve stock twice.
- A second customer can reuse the same reusable route edge in a separate journey.

The suite is part of the branch's CircleCI Worker/RPC security job. These cases are local Wrangler D1 Worker integration, not remote/production D1 proof.

### Worker/D1 route-specific acceptance — completed

- [x] Worker-level failure injection aborts the receiving-merchant notification on a third route attempt and proves the route plus notification writes roll back; CircleCI passed at `5c21fc00d131c6fc2c5e1dc9dfff777648c4b832`.
- [x] A different authenticated merchant replays another merchant's idempotency key and receives a generic denial without the route ID; route and notification evidence remains unchanged; CircleCI passed at `db493a036a9f0401ff2f73a342bdb135df9c8b0d`.
- [x] Competing `createStockoutReferral` calls for the same origin/attempt produce exactly one attempt-2 route and exactly two recipient notifications; CircleCI passed at `ade877aeb6d1e05828272cffff61b418ccf02b3a`.
- [x] The actual Worker RPC creates attempt 3, emits both notifications, hides/pauses the origin listing, and returns an idempotent exact terminal replay without duplicate records; CircleCI passed at `9502882c14cc51296c574510ff009c5300987984`.
- [x] Manual route selection and the public system-recommended option invoke the same `startStockoutRouteJourney` writer. The test compares their persisted first-hop product/merchant/identity/year/status evidence; CircleCI passed at `ae371f5f97801163f8507a298f675535b54c2b1c`.
- [x] Public route recommendations and journey resolution share aggregate-stock, stockout-episode, ownership, canonical-identity and manufacturing-year guards; positive aggregate stock suppresses stale recommendations.
- [x] Four-hop acceptance, fifth-hop rejection, exact/mismatched replay, earlier-order snapshot immutability and same-canonical independent graph isolation are verified through the actual local Worker/D1 RPC harness.

All listed route-specific Worker/D1 acceptance cases are covered by passing exact-commit CircleCI verify jobs. Financial attribution/reward settlement remains a separate integration gate and is not activated by route evidence. No production D1 operation, payout, reserve release, or deployment is authorized.


## Migration 0162 — merchant stockout episode and restock foundation

Migration 0162 adds:
- merchant_product_stockout_episodes, one open episode per merchant + verified canonical product, immutable identity/sequence, close-only-through-restock guard;
- merchant_product_restock_events, append-only explicit replenishment evidence with owner, product, canonical identity, quantity, before/after stock, idempotency key and actor;
- automatic episode opening on a positive-to-zero stock transition when aggregate non-deleted inventory for the merchant/canonical product reaches zero;
- conservative rollout backfill for verified canonical products with zero aggregate stock and at least three fulfilled sales;
- route insert guard requiring an open episode and zero aggregate inventory.

The application adds a merchant-owned restock API and records positive initial stock for newly created listings. Cancellation stock restoration does not close an episode. The migration and D1 smoke checks passed at branch head 96354329eed255292e2742fcea3e6ab59bb4efe6.

This migration is inventory/episode infrastructure only. It does not create the horizontal entitlement counter or V3 financial reward lines.


## 2026-11-16 Worker/D1 acceptance reconciliation

- [x] Four persisted hops A→B→C→D→E are accepted through journey-start plus authenticated append RPCs; the fifth append is rejected with no hop, idempotency, event, route, notification, order or stock mutation. Exact CI commit: `d2e15b26c32a285a760d703cc22df2e836ec2979`.
- [x] An earlier fulfilled A→B order retains its one-hop snapshot after B→C is appended; separate same-canonical/year route graphs cannot mix.
- [x] Manual and public system-recommended selection share the same journey writer and matching immutable first-hop evidence. Exact CI commit: `ae371f5f97801163f8507a298f675535b54c2b1c`.
- [x] Public recommendations apply the same aggregate-stock, open-episode, ownership, canonical identity and manufacturing-year guards as journey resolution.
- [x] Concurrent route creation commits one attempt; foreign-owner idempotency replay is denied without identity disclosure; injected notification failure rolls back the route batch; attempt 3 hides/pauses the origin listing and exact replay does not duplicate effects.
- [x] CircleCI `ci/circleci: verify` passed for the exact code/test commits cited in `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md` and `docs/EXECUTION-REGISTER.md`.
- [ ] Financial reward settlement, reserve release, payout and production activation remain separate, unapproved gates. Route existence alone is not a financial entitlement.
