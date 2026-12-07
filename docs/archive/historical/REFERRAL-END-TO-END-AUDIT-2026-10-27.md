> **ARCHIVED — 2026-12-07.** Historical referral audit; current acceptance gates are in the governance queue.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# Referral end-to-end audit — 2026-10-27

## Scope and evidence

This audit inspects the branch `fix/commission-reserve-terminal-states` at commit `331cac5be75ff99f4bbe78de52c5e6080bb2a73f`. It is a source review, not a claim that tests were run.

Reviewed:
- `src/lib/api/commerce.functions.ts`
- `src/lib/commerce/referral-distribution.ts`
- `src/lib/commerce/stockout-referral-eligibility.ts`
- `migrations/0066_referral_tree_foundation_and_payout_gates.sql`
- `migrations/0067_referral_component_caps.sql`
- `migrations/0071_referral_tree_reward_tahawy.sql`
- `migrations/0103_referral_rewards_share_pool_conservation.sql`
- `migrations/0104_budget_surplus_referral_share_conservation.sql`
- `tests/referral-distribution.test.ts`
- `tests/stockout-referral-eligibility.test.ts`

## Findings

### P0 — Registration attribution is not proven end-to-end

Migration 0066 explicitly states that a referral-tree edge must be created by an authenticated server flow after code validation; it does not infer ancestry from an order's free-text `referral_code`. The inspected application source does not show a registration flow that inserts and verifies `referral_tree_edges`. Treat ancestry as unavailable until a concrete authenticated write path and its tests are found.

Acceptance evidence required:
- Valid referral code is resolved server-side to an active code owner.
- Account creation, initial session creation, and ancestry-edge insertion are atomic or use a verified compensation protocol.
- Self-referral, already-attributed child, disabled/unknown code, cycles, and concurrent registration fail closed.
- The edge's immutable snapshot identifies the validated code and rule version.
- Tests prove rollback and idempotent retries.

### P0 — Transaction-referral event provenance is missing from the inspected fulfillment path

`stockout-referral-eligibility.ts` contains pure guards and explicitly does not create referral events or mutate inventory. The tests exercise eligibility predicates, not persisted reroute history. In the inspected `updateOrderStatus` fulfillment path, the 20% registration-tree and 20% transaction-referral amounts are calculated separately, but the combined referral amount is held in `commission_reserves` for review. The path does not insert recipient rows into `referral_tree_rewards` or `transaction_referral_rewards`.

Acceptance evidence required:
- A durable, immutable stock-out reroute event records source product, original merchant, chosen recipient, sequence (maximum three), verified exact-product snapshot, and actor/system provenance.
- Original merchant cannot mutate a system-created route.
- The transaction-referral recipient set is derived only from verified events and the approved three-completed-sales rule.
- No reward is inferred merely from a customer-supplied order referral code or an eligibility helper result.

### P0 — Transaction-referral TAHAWY recipient ledger is incomplete

The inspected transaction-referral reward schema path does not provide a corresponding per-recipient `amount_tahawy` field, while the aggregation-choice API accepts only `association_reward_tahawy` and `referral_tree_reward`. The existing distribution helpers support exact integer allocation and return remainders, but this is not wired into the order fulfillment path.

Acceptance evidence required:
- Add a migration-compatible exact-integer TAHAWY representation for transaction-referral entitlements only after source attribution and the denomination rule are reconciled.
- Preserve historical rows and current component caps; do not rewrite historical split versions.
- Record allocation remainder explicitly in the existing appropriate surplus/remainder ledger, with source currency and reason, rather than silently discarding it.
- Add recipient-level ownership, idempotency, reversals, and conservation checks.

## Financial safety invariants

- Keep all recipient entitlements held until attribution, conservation, ownership, reversal, and reconciliation gates pass.
- Do not mark any row payable or paid; migration 0066 deliberately blocks these statuses until its gates pass.
- Do not enable live-currency settlement, SWENETR issuance, or market trading.
- Do not convert between live currency and SWENETR or infer a 1:1 exchange rate.
- Do not merge draft PR #35 or deploy as part of this audit.
- Existing pure distribution helpers and unit tests are necessary but do not constitute end-to-end acceptance.

## Next implementation order

1. Locate or implement the authenticated registration attribution write path and its atomicity tests.
2. Define and persist transaction-referral reroute events and verify the three-sale/exact-product policy at the write boundary.
3. Wire each 20% component to its own recipient-level entitlement records, exact TAHAWY values, explicit remainder accounting, and idempotent reversals.
4. Add populated D1/Worker integration tests for concurrency, rollback, duplicate submissions, cross-account access, cancellation/reversal, and full conservation.
5. Re-run lint, type-check, full tests, adaptation/security checks, and migration acceptance; record results for the exact commit only.


## Follow-up implementation — stock-out routing and notifications

**Verified implementation snapshot:** `fe2d67bbf477c927c7e36ac6a2af6dd15a03da91`  
**CI:** `ci/circleci: verify` — success for this exact implementation commit. This confirms the repository's configured checks passed; it does not imply production deployment or end-to-end testing against a live D1 database.

Implemented on this branch:
- Added manufacturing year to canonical product identity and merchant product entry. The year is part of the normalized identity key.
- Added database guards requiring a verified canonical identity, matching manufacturing year, and at least three persisted fulfilled orders for the origin product before a stock-out route can be inserted.
- Added sequential route-attempt and recipient uniqueness guards, notification-before-next-attempt requirements, and a hard maximum of three attempts.
- Added authenticated `createStockoutReferral` server flow. It checks merchant ownership, zero origin stock, verified identity, three completed sales, and a distinct active receiver product with stock and the same canonical identity.
- Added durable per-recipient in-app notifications, an authenticated inbox, and read-state updates.
- The third route can transition to `listing_hidden` only after the notification state; a database trigger then pauses and soft-deletes the original listing so it is removed from the merchant board and public listing.
- Added migration tests for persisted fulfilled-sale fixtures, receiver uniqueness/sequencing, notification deduplication, final-attempt hiding, and rejection of a fourth attempt.
- Added merchant dashboard controls for choosing an eligible receiver, viewing/reading notifications, and reviewing route history limited to routes where the signed-in merchant is the origin or recipient. Candidate discovery returns only matching eligible products and does not expose other merchants' internal IDs through the public product listing.

Remaining gaps — do not mark the overall referral feature complete:
- The route ledger and notifications are now connected, but recipient-level 20% transaction-referral reward creation, exact TAHAWY amounts, remainder treatment, reversals, and full conservation checks remain separate acceptance work.
- `route_status='restock_notified'` currently acts as the durable notification-completed transition for reroute sequencing; its name should be reviewed before expanding any distinct physical-restock notification workflow.
- The migration/test suite is covered by CircleCI on the recorded commit; a populated real Cloudflare D1/Worker integration run is still needed before claiming runtime acceptance.
