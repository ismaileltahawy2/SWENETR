# Stockout Route, Association and Retroactive Commission Read-Boundary Audit

Date: 2026-11-14
Classification: static source inspection; no operational changes.

## 1. Public stockout route discovery

`listPublicStockoutRouteOptions` is a public GET projection. It returns a bounded set (up to 300) of route ID, receiving product ID, original product title, original merchant display name and attempt number. It joins the legacy route link to the normalized chain/hop and verifies the route prefix, parent continuity, canonical identity, root lineage, receiving listing ownership/activity/stock and verified identity. It only returns routes in `restock_notified` or `listing_hidden` states under the source's stockout/terminal conditions.

This is discovery/display data, not a reservation or authorization token. `placeOrder` revalidates a supplied route ID through `findValidStockoutRouteIntent` and stores route intent plus immutable route/hop snapshots with the order. The query module explicitly does not create routes, reserve stock or mutate financial state.

## 2. Merchant route command and private route history

The stockout referral command is merchant-only and uses a first-primary session. It requires the source listing to belong to the actor, be active, non-deleted, out of stock, identity-verified, and have at least three fulfilled sales for the exact canonical product. A receiver must be another merchant with an active, non-deleted, in-stock listing of the same canonical identity and at least three fulfilled sales.

A new route is appended to the same chain only when the current actor/listing is the last receiving hop. A chain is limited to three hops; an alternate chain is rejected when lineage already exists. The command writes chain/hop/legacy link/route/notifications/status in a single batch and uses exact idempotency readback after ambiguous acknowledgement. The third hop hides the origin listing and notifies both parties.

`listMyStockoutReferrals` is merchant-only and returns routes where the actor is the origin, recipient, or root chain owner, bounded to 100. `listStockoutReferralCandidates` is merchant-only, scoped to the actor's owned source listing, and returns only eligible receiver listings. These are separate read and command surfaces.

## 3. Route-related order privacy and evidence

The customer order timeline exposes only created/accepted/fulfilled/cancelled lifecycle events and excludes operational route/referral details. Merchant order summaries omit customer contact and delivery fields. Route records are visible to involved merchants through their own route-history projection; the public discovery projection is narrower and does not return customer identity or order data.

Order placement stores a route intent and route snapshots. Fulfillment writes separate route fulfillment evidence. The route display projection must not be treated as proof of a fulfilled sale; only the order/allocation-linked fulfillment evidence is authoritative for that fact.

## 4. Retroactive commission analysis boundary

`retroactive-commission-readonly.ts` is a pure analysis module: callers provide a complete paginated population and scan proof. It verifies snapshot identity, page sequence, monotonic cursors, expected/scanned row counts, unique allocation IDs and first/last cursor consistency before classifying rows.

Rows already using the current policy are excluded. Other rows are classified as eligible for read-only reconciliation, excluded, unresolved, unverifiable or mismatched. Currency provenance must be verified, immutable and tied to a release ID; legacy-unknown or invalid provenance cannot be treated as eligible. The calculated difference is explicitly labeled raw minor units only—not payable, collectible or a balance. The report returns `financialActionAuthorized: false`.

The module itself performs no database scan, writes no ledger entries, collects no difference and does not authorize retroactive repricing. No API endpoint importing this module was found in the inspected `commerce.functions.ts`; treat it as an analysis primitive, not an exposed reconciliation workflow.

## 5. Owner-only Budget Surplus and policy metadata

`getOwnerBudgetSurplusLedger` uses a first-primary session and fails closed unless the authenticated actor matches `SWENETR_OWNER_USER_ID`. It returns up to 500 minor-unit detail rows, totals grouped by currency/bucket/precision, up to 500 exact-string TAHAWY entries, counts grouped by currency/component, project-share exception state and the latest 20 audit events.

The read model currently groups minor-unit totals without currency-definition release identity. TAHAWY counts/details also do not carry a release ID. This is a provenance gap already recorded in the currency-lineage audit; it is not evidence of an existing collision or incorrect stored amount.

`updateOwnerProjectShareException` is a separate owner-only command. It requires a confirmation phrase, reason and idempotency key, rate-limits attempts, records actor-bound versioned audit evidence, and changes policy metadata only. It does not move funds or bypass payout/reversal guards. Keep policy administration distinct from financial settlement.

## 6. Association projection boundary

Association minor-unit rewards, TAHAWY rewards, held reserves and Budget Surplus are produced during fulfillment with write-time revalidation and conservation checks. The inspected API exposes no separate general-purpose Association payout/release command; migration guards keep payout disabled. TAHAWY aggregation choice is a separate claim-only action with paired Association precision/status checks and no issuance or live-currency settlement.

## 7. Architectural conclusions

- Public route discovery is intentionally a limited display projection; order placement must continue to revalidate route identity and eligibility.
- Merchant route commands, route history and receiver candidate discovery must remain actor-scoped and primary-backed.
- A route option is not a stock reservation, sale, fulfillment or financial entitlement.
- Retroactive commission calculation must remain non-operative until complete population proof, immutable currency release lineage, reviewed eligibility, owner authorization and an append-only compensation writer exist.
- Owner Budget Surplus access and project-share policy mutation are separate capabilities; neither implies payout authority.
- Association accrual, held reserves, TAHAWY claims and actual payout are separate lifecycle states. Do not infer payout availability from a visible reward or a successful claim.

## 8. Verification boundary

Inspected `commerce.functions.ts`, `stockout-route-queries.ts`, `retroactive-commission-readonly.ts`, `budget-surplus-access.ts`, `association-tahawy-conservation.ts`, customer/merchant order query modules and the existing route/fulfillment architecture records.
Static inspection only. No tests run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.
