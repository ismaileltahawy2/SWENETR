# SWENETR Merchant Association Pool — Approved Architecture Addendum

**Decision status:** OWNER-APPROVED CONCEPT; implementation pending code review and acceptance tests.  
**Decision date:** 2026-10-20 05:43:58 UTC.  
**Canonical name:** جمعية SWENETR (Merchant Association Pool).  
**Scope:** A distinct accounting/reward subsystem inside the SWENETR network, connected to commerce by explicit, auditable events. It is not a separate disconnected product.

## 1. Approved commission split

The owner explicitly selected the second option: split the **total commission charged on a completed eligible sale** into:
- **50% — SWENETR project share**
- **40% — referral-user share**, payable only where valid referral attribution is established under the referral policy
- **10% — Merchant Association Pool**, shared equally among eligible merchants who listed the same exact product and specifications, excluding the merchant who completed the sale.

The commission remains 1% of the eligible gross sale value, consistent with the existing approved model. For a 1,000 EGP fulfilled sale, commission is 10 EGP: project 5 EGP, referral share 4 EGP, association pool 1 EGP. If 20 eligible other merchants qualify, each receives 0.05 EGP (5 piastres), subject to the payout and rounding controls below.

**Important boundary:** 50/40/10 is a split of the commission, not of the product's gross sale value. Never charge the buyer an extra association fee beyond the approved commission model.

## 2. Membership and eligibility

- Successful merchant onboarding automatically enrolls the merchant in the Association subsystem, subject to the platform's merchant eligibility, verification and terms.
- Membership alone does not guarantee rewards, sales, income, or a fixed return.
- A reward candidate must be a distinct eligible merchant other than the merchant of record for the fulfilled order.
- The candidate must have an active, non-deleted listing for the same canonical product identity before the qualifying transaction's eligibility cutoff. Preserve an auditable listing/identity snapshot.
- Match exact product identity and specification, not loose title similarity. The identity model should support brand, model, variant/SKU/GTIN when available, storage/RAM/capacity, color, condition (new/used/refurbished), region/version and other category-relevant attributes. Use a reviewed canonical product identity and validated attributes; uncertain matches require moderation and must not receive automatic rewards.
- Exclude duplicate listings/accounts controlled by the same merchant/beneficial owner, self-referrals, seller's own listing, inactive/deleted listings, invalid merchants, seeded/demo products, cancelled/unfulfilled orders and suspicious/manipulated activity.
- The reward pool is divided equally among the qualifying distinct merchants, not among listings. A merchant with multiple matching listings still counts once per order/product identity.

## 3. Ledger and calculation invariants

- Compute in integer minor currency units (for EGP, piastres); never use floating-point money.
- Establish the qualifying gross amount from the immutable order price/quantity snapshot. Calculate the existing 1% commission once, using a documented rounding rule.
- Allocate the commission to the 50/40/10 buckets using a deterministic integer-minor-unit algorithm (largest-remainder or equivalent), with a strict conservation invariant: project + referral/reserve + association pool = commission total.
- Create a unique, immutable commission allocation record per qualifying order, with currency, basis, rule version, component amounts, status, timestamps and references. Prevent duplicate processing using a unique order/idempotency key.
- Create one association reward record per qualifying merchant per order/product identity. Store the matching evidence and the eligibility snapshot needed for audit.
- Divide the association pool equally in minor units. Any indivisible remainder must follow a documented deterministic fairness rule and remain fully accounted for; do not silently discard or transfer it. A merchant must never receive duplicate shares for duplicate listings.
- If no valid referral is attributed, keep the 40% referral bucket unallocated/reserved pending an approved policy; do not silently transfer it to the project or association.
- If no eligible matching merchants exist, keep the 10% association bucket in a visible, reconciled reserve/undistributed state; do not silently reassign it.
- Commission and reward states must be explicit (e.g. pending, eligible, held_for_review, cancelled/reversed, payable, paid) and separate from order state. Only the verified fulfillment/settlement policy may move them toward payable.
- Cancellation, refund, return, chargeback or a reversed/invalid fulfillment must reverse or hold the relevant allocations exactly once. Every transition needs an append-only audit event. Never pay solely because a client reports an order as fulfilled.

## 4. Separation of concerns and security

The Association is separate from referral attribution and from the project's revenue ledger, but shares a common commission-allocation event and canonical product identity service. It must not modify the existing 1% commission basis or merchant order ownership rules.

Suggested logical records (final schema must follow migration review):
1. **Canonical product identity / validated attributes** — durable product matching independent of merchant-owned listing records.
2. **Association membership** — merchant, status, enrollment time, terms/policy version and eligibility state.
3. **Commission allocation ledger** — unique order, gross basis, commission total, currency, 50/40/10 component amounts, rule version, idempotency key and lifecycle status.
4. **Association pool/reward ledger** — order, canonical product identity, qualifying merchant, source listing, minor-unit amount, eligibility evidence, lifecycle state and reversal linkage.
5. **Audit events / reconciliation** — immutable actor/event/time/reason records and a reconciliation path from each order to all component allocations and paid/reserved balances.

Use foreign keys, uniqueness constraints, transactional/atomic writes where supported, server-side authorization, least-privilege access, duplicate/self-trade checks, and reconciliation queries. Never expose other merchants' personal, financial or customer/order data through public pages. Merchant dashboards should expose only that merchant's own reward details plus aggregate, non-sensitive network metrics.

## 5. Policy, legal and launch gates

Before any real payouts or public claim of financial benefit:
- Legal review of the name and operating model in each launch jurisdiction, including Egyptian consumer, e-commerce, tax, payments, privacy and promotional/reward rules as applicable.
- Publish understandable terms: eligibility, calculation, timing, reversals, rounding, disputes, tax responsibility, abuse/fraud, account suspension and no-guaranteed-income disclosure.
- Confirm whether “جمعية” could be misunderstood as a rotating savings/credit, deposit, investment or loan product. Until legal review, describe it as a merchant reward pool, and explicitly state it is not a savings circle, deposit, investment, loan or guaranteed-return scheme.
- Define fulfillment evidence and refund/return/chargeback waiting window, merchant verification, payout provider, minimum payout threshold, fees and KYC/tax requirements. No payment/payout integration is assumed to exist today.
- Keep the subsystem disabled for real-money settlement until schema migrations, automated tests, independent review and legal/policy gates pass.

## 6. Required acceptance tests before implementation is considered complete

1. 1,000 EGP qualifying sale → 10 EGP commission, 5 EGP project, 4 EGP referral, 1 EGP association pool.
2. Twenty distinct eligible matching merchants → 5 piastres each; shares sum to exactly 1 EGP.
3. Zero matching merchants → 1 EGP remains visible as undistributed reserve.
4. No valid referral → referral 4 EGP is reserved and not silently reallocated.
5. Seller is excluded; a merchant with two matching listings counts once; different color/storage/condition/model/version does not match.
6. Same canonical product identity with unvalidated/ambiguous attributes is held for review, not auto-rewarded.
7. Duplicate fulfillment events/retries cannot create duplicate commission or rewards (idempotency).
8. Pending/accepted/cancelled/unfulfilled orders do not produce payable rewards; refunds/chargebacks reverse or hold allocations once.
9. Integer-minor-unit and odd-cent cases preserve exact conservation; deterministic remainder policy is tested.
10. A merchant cannot read, edit or claim another merchant's reward; public APIs disclose no private ledger details.
11. SQLite/D1 migration parity, unique constraints, foreign keys and transaction/batch semantics are tested against the supported runtime; isolated SQLite tests alone do not prove live D1 behavior.
12. Terms/policy version, audit history and reconciliation output are testable.

## 7. Code audit before implementation (2026-10-20)

Read-only inspection of `src/lib/api/commerce.functions.ts`, `migrations/0002_commerce_core.sql`, `tests/schema.test.ts` and `tests/commerce-security.test.ts` on `fix/minimum-product-price` found:

- **Present:** orders store a product/merchant, quantity and unit/total price snapshot, currency, referral-code text and a coarse `commission_status`; order status transitions include conditional referral eligibility on fulfillment and cancellation handling; schema tests cover order lifecycle/inventory behavior.
- **Remaining/not complete:** verified referral attribution and buyer/self-referral controls; automatic verification of canonical product identities; refund/chargeback/reversal lifecycle; release/payout/reconciliation. The branch now contains the allocation ledger, product identity capture/matching query, membership, equal distribution helper, held reward records and fail-closed review endpoint.
- The existing `referral_code` is optional text and must not be treated as verified attribution. `commission_status` alone cannot represent three independently accounted shares.
- Existing tests are mostly source-contract checks plus in-memory SQLite schema/lifecycle tests. They do not yet test any 50/40/10 arithmetic or association eligibility and do not prove production D1 atomicity.

**Implementation status: FULFILLMENT ALLOCATION FOUNDATION WIRED ON ISOLATED BRANCH; END-TO-END FEATURE NOT IMPLEMENTED.** The branch contains an additive schema migration, merchant auto-enrollment trigger, pure integer commission allocator, equal-share distribution helper, initial tests, and a fulfillment transition that writes a unique commission allocation and explicit referral/Association reserves in the same database batch as the order-state transition. The 40% referral share remains reserved because referral-code-to-user verification is not implemented; a supplied referral string no longer changes `commission_status` to eligible. Product entry captures exact specification fields and attaches/reuses an unverified canonical identity; a fail-closed, audited review endpoint can verify/hold/reject identities when `SWENETR_ADMIN_USER_ID` is securely configured. Fulfillment queries only verified identities, deduplicates eligible merchants, excludes the seller and creates held reward rows or an explicit reserve for the remainder. New identities stay unverified by default, so no automatic rewards become payable. No rewards are payable, no live migration was applied, and no production money movement, deployment or merge occurred. CI passed on commit `d1a1b51e5ae9d50cc278f00531872c5dd3bcbdef` (run [39379617887](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39379617887)), including TypeScript, automated tests, Cloudflare Worker bundle and production bundle. SQLite tests do not prove live D1 batch semantics.


### 2026-10-20 — product identity and reward-distribution foundation

- Merchant product entry now accepts brand, model, variant, capacity, memory, color, condition, region/version and optional barcode. When brand and model are present, it creates/reuses a canonical identity key and attaches the product; new identities default to **unverified**.
- Order creation snapshots the product's canonical identity. On fulfillment, the allocation code checks that the identity is verified, selects active non-deleted matching listings from active Association members, groups by distinct merchant (so duplicate listings count once), excludes the selling merchant, and creates held reward-ledger rows using the equal-share helper. Any undistributed remainder is explicitly reserved.
- **No automatic verification or payout is enabled.** There is not yet a trusted moderation workflow to promote an identity to verified, a verified referral-code-to-user mapping, or a release/payout workflow. Until those exist, new products remain unverified and the Association bucket remains reserved; no earnings are guaranteed.


## Controlled identity review (2026-10-20)

The feature branch adds an audited review endpoint and `canonical_product_identity_events` table. Only the authenticated account whose ID matches protected server binding `SWENETR_ADMIN_USER_ID` may mark an identity verified, held or rejected. The handler fails closed when no admin binding is configured, does not accept the reviewer ID from client input, and records the prior/new status and review note. **Not enabled in production:** the binding is not configured by this code change, and no live D1 migration/deployment occurred. CI passed on commit `e6a71341275d8f863e5f571c2f8fc61b3d6ed6cc` ([run 39379213207](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39379213207)): TypeScript, automated tests, Worker build and production build succeeded.
