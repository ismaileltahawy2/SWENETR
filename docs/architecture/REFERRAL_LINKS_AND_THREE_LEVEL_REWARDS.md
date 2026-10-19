# SWENETR — Separate Referral Links & Three-Level Sales Rewards

**Status:** Proposed architecture / awaiting explicit approval of the exact payout rates.  
**Scope:** A referral/partner network, distinct from primary/secondary account management.  
**Branch:** `feat/primary-secondary-accounts`  
**Safety:** Documentation only. This change does not implement payouts, alter production data, or enable financial transactions.

## 1. Two different systems — never merge their meaning

### A. Secondary accounts (workspace access)
- A primary account can invite secondary users to help operate its own workspace.
- Access is governed by roles, permissions, owner approval, and revocation.
- Secondary users are not automatically referral partners and earn no referral commission merely by being created.

### B. Referral links (commercial attribution)
- Any eligible Customer, Merchant, or Supplier account may have a separate referral link/code.
- A referred person creates and owns their own independent account and selects their own role: Customer, Merchant, or Supplier.
- Referral attribution is stored separately from workspace membership and permissions. A referral must never grant access to the inviter's account, store, private data, or financial controls.
- Each account may share its own link; an eligible referred account may later receive its own link, enabling a maximum three-level referral chain for sales rewards.
- Do not permit self-referrals, circular attribution, retroactive link hijacking, or changing a locked attribution after a qualifying transaction without an audited support process.

## 2. Historical allocation proposal — superseded by the fixed-cap rule in section 9

The 0.25% / 0.125% / 0.0625% schedule below is retained only as historical context. It is **superseded and must not be implemented as the active rate card**. The owner-approved rule is a fixed 1% total transaction fee split into 0.5% for SWENETR and a maximum combined 0.5% referral pool; see section 9.

SWENETR's current commercial baseline is a 1% platform fee on qualifying gross sales processed through the SWENETR-provided merchant system. To protect merchants and preserve platform sustainability, referral rewards should be funded **from within that existing 1% SWENETR fee**, not added on top of the merchant's agreed fee.

Suggested maximum three-level schedule, calculated against the qualifying sale value:
- Level 1 — direct referrer: **0.25%** of qualifying sale value.
- Level 2 — referrer one level above: **0.125%** of qualifying sale value.
- Level 3 — referrer two levels above: **0.0625%** of qualifying sale value.
- Total possible referral payout: **0.4375%** of qualifying sale value.
- Remaining platform fee before operating costs, refunds, payment-provider costs, taxes, and other obligations: **0.5625%** of qualifying sale value.

Example on a fully qualifying EGP 1,000 sale: Level 1 = EGP 2.50; Level 2 = EGP 1.25; Level 3 = EGP 0.625; total referral allocation = EGP 4.375. The platform's remaining portion of the original 1% fee is EGP 5.625 before costs. Currency rounding and minimum payout thresholds must be defined before implementation.

These figures are a conservative starting proposal only. They are not activated and must not be advertised as guaranteed income until explicitly approved, financially modelled, and checked against applicable law and payment/tax obligations.

## 3. Only genuine commerce earns rewards

- No payment for merely recruiting, registering, inviting, or buying a membership.
- A reward becomes eligible only after a real, fulfilled qualifying sale and successful collection of the platform fee.
- Canceled, fraudulent, unpaid, fully refunded, or chargeback transactions earn no final reward. Reversals must be ledgered, not silently deleted.
- Define treatment of partial refunds, discounts, taxes, shipping, returns, chargebacks, and sales outside the SWENETR-provided system before launch.
- Avoid multi-level compensation beyond the specified three levels. No guaranteed returns or claims that income is passive or assured.
- Add fraud controls for self-referral, duplicate identities, collusion, fake orders, circular referrals, and referral spam.

## 4. Ledger and transaction integrity requirements

- Record attribution at account creation or explicit consented referral acceptance; retain timestamp, source code, and immutable audit trail.
- Use a server-generated referral code/token; do not expose sequential account IDs or private information in public links.
- Use an append-only, idempotent reward ledger with states such as pending, eligible, payable, paid, reversed, and disputed.
- Use integer minor currency units and explicit rounding rules; never use floating-point arithmetic for money.
- Prevent duplicate rewards under retries and concurrent order events with a unique idempotency key tied to the qualifying order, beneficiary, and reward level.
- Compute and validate all rewards server-side. The client may display estimates only.
- Payouts require identity/eligibility checks, minimum payout rules, auditability, and a manual review path for suspicious activity.
- Protect account privacy: each referrer sees only their own attributed referrals and reward records, not private customer or merchant information.

## 5. Suggested user experience

- Account dashboard section: **Referral & Earnings**, separate from **Team / Secondary Accounts**.
- Show the user's personal referral link, copy/share action, attribution status, eligible referral count, pending rewards, payable rewards, paid rewards, and reversal history.
- Make the three levels and exact rate visible before the user participates.
- Signup via link asks the invitee to confirm the referral attribution; role selection remains independent.
- Do not show earnings as available cash until the qualifying sale, collection, refund window, and required review conditions are satisfied.

## 6. Required acceptance tests before release

1. Referral links work for Customer, Merchant, and Supplier signups.
2. A referral link never creates workspace access or secondary-account membership.
3. Secondary-account invitations never create referral attribution by themselves.
4. Direct, second-level, and third-level attribution is correct and never exceeds three levels.
5. No fourth-level reward is generated.
6. Self-referral, circular chain, and attribution overwrite attempts are rejected.
7. Registration/invitation alone generates zero monetary reward.
8. Only qualifying collected sales produce pending rewards.
9. Cancel, full/partial refund, chargeback, and failed collection follow the defined reversal rules.
10. Retried or concurrent order events cannot duplicate a reward.
11. Currency rounding is deterministic, including fractions of a minor unit.
12. Total referral allocation never exceeds the configured cap or the collected platform fee.
13. User A cannot read User B's referral or earnings records.
14. Client-side tampering cannot change the beneficiary, rate, or payout amount.
15. Audit events capture attribution changes, reward creation, reversal, and payout without logging secrets.
16. Payout and accounting reports reconcile against the qualifying order and platform fee ledger.
17. Rate/configuration changes apply prospectively and retain the historical rate on existing reward entries.
18. Tests call the actual service/transaction code where possible, not just duplicate SQL statements.

## 7. Rollout constraints

- Keep this proposal separate from the primary/secondary-account implementation.
- Before coding migrations, reconcile the current schema with the actual production migration history; do not assume repository migrations equal production schema.
- Add feature flags and ship the display/attribution read path before enabling money movement.
- Do not merge, deploy, run production migrations, or initiate payouts without explicit authorization and passing tests.
- Final rate percentages remain **proposed** until the project owner explicitly approves them.


## 8. Owner-directed requirement — unlimited referrals and cross-role acquisition (2026-10-19)

**Requirement status: approved product direction; payout rates remain a separate proposal.**

- Referral-link creation and the number of people an account may directly invite must have **no arbitrary product-imposed numeric cap**. A customer, merchant, or supplier can share their own referral link with any number of people, subject to proportionate anti-abuse controls and applicable law.
- The referral network may grow to any depth; do not cap the number of referral descendants or require an inviter to be a merchant. This is distinct from the proposed **maximum three reward levels per qualifying sale**. Unlimited network growth does not mean commissions are paid indefinitely through every ancestor.
- Cross-role referrals are valid: a customer may refer someone who registers as a merchant, and a merchant may refer someone who registers as a customer (and eligible supplier signups are also supported). The invitee independently selects their account role; the link must not force the inviter's role onto them.
- Example acquisition path: a young person shares their link with the local supermarket; the supermarket independently registers as a merchant and uses SWENETR's store/POS/accounting tools. The young person receives only the referral rewards that are explicitly approved and earned from qualifying real sales; SWENETR earns its agreed fee on eligible sales processed through its system.
- No reward is paid for signup or recruitment alone. Do not promise income from inviting a shop; earnings depend on eligible, completed/collected commerce, refunds, attribution rules, approved rates, and applicable legal/tax/payment requirements.
- Prevent self-referral, fabricated identities, circular attribution, spam, coercion, referral-code hijacking, fake transactions, and collusive orders. Apply rate limits to abusive request patterns, not a blanket cap on legitimate referrals. Risk controls must not silently convert an unlimited-referral policy into a hidden referral-count quota.
- Track each referral edge with immutable attribution evidence and timestamps. The first valid confirmed attribution is locked according to published rules; disputes require an audited support process. The inviter must never gain access to the invitee's account, store, customer records, or funds.
- The owner-directed unlimited referral count/depth is approved as a product requirement. The exact commission rates (0.25% / 0.125% / 0.0625%) remain **proposed and not approved**; the maximum three-level reward design also remains subject to final financial/legal sign-off before any payout implementation.

### Additional acceptance tests

19. A single account can refer more than any previous arbitrary threshold without being blocked solely because of its referral count.
20. A referral chain can extend beyond three generations, while sale rewards are generated only for the configured maximum three reward levels.
21. Customer → merchant and merchant → customer referrals both preserve the invitee's independent role choice.
22. Referral signup and unlimited descendant growth do not create workspace membership or private-data access.
23. Anti-abuse throttles target suspicious behavior and do not impose a hidden blanket cap on legitimate referrals.
24. A referred merchant's qualifying sale can produce the configured, approved reward to its valid referrer chain exactly once; signup alone produces zero reward.

## 9. Owner-approved commission cap — fixed 1% total fee (2026-10-19)

**This section supersedes any conflicting proposed rate schedule earlier in this document.**

The owner has explicitly set the following commercial rule for eligible transactions:

- **Total deduction / platform commission: 1% of the qualifying transaction's gross value.** This is the combined total, not 1% plus referral rewards.
- **SWENETR project share: 0.5% of transaction value.**
- **Referral network pool: at most 0.5% of transaction value in total**, regardless of how many referral generations exist or how many eligible referrers are in the chain.
- Referral payouts must never cause the total deduction to exceed 1%. If a transaction is not eligible for a referral reward, do not automatically treat the unused referral pool as an additional fee.
- The referral network may grow without a generation cap, but a given sale may reward only the levels and beneficiaries allowed by the finalized reward rules. The total for all referral beneficiaries on that sale must remain within the 0.5% pool. The exact allocation across levels is **not yet specified**; do not assume equal per-level shares or revive the old 0.25% / 0.125% / 0.0625% schedule.
- These percentages are transaction-value shares, not percentages of the 1% fee. Apply the rule only to the defined qualifying gross transaction amount, with the treatment of taxes, shipping, discounts, partial refunds and chargebacks specified before implementation.
- Example: on a qualifying EGP 1,000 transaction, total fee cap = EGP 10; SWENETR share = EGP 5; all referral rewards combined can be no more than EGP 5. No additional referral charge is added to the customer or merchant beyond the fixed 1% total.
- Currency calculations must use integer minor units and a documented rounding/residual policy. Any rounding must preserve the hard cap: platform share plus all referral allocations must not exceed the total 1% fee.
- This commercial split is now owner-approved as a product requirement. Actual collection, legal/tax treatment, payout eligibility, payout timing and production activation still require implementation, reconciliation and compliance review; no payouts are active by this documentation update.

### Additional acceptance tests for the fixed cap

25. For every eligible transaction, combined project fee and all referral rewards never exceed 1% of the defined qualifying transaction value.
26. The project share is 0.5% and the maximum combined referral pool is 0.5%, irrespective of referral-chain depth.
27. A chain longer than three generations does not increase the per-sale referral pool above 0.5%.
28. When no referral is eligible, no referral reward is paid and no fee above the fixed 1% is created.
29. Rounding, partial refunds and chargeback reversals cannot cause the net fee/reward totals to exceed the applicable cap.
30. The prior 0.25% / 0.125% / 0.0625% proposal is not treated as an active schedule after this owner-approved cap.


## Owner-approved superseding policy update — 2026-10-19

The latest owner decision **supersedes conflicting percentage values and payout assumptions above**:

- Total fee ceiling remains **1.00%** of qualifying transaction value.
- SWENETR allocation is now **0.60%**.
- The aggregate allocation for all eligible referral users is now **0.40%**, regardless of referral-tree depth; this is included within, not added to, the 1% total.
- For a qualifying EGP 1,000 transaction: total ceiling EGP 10.00, project target EGP 6.00, referral pool ceiling EGP 4.00.
- Referral generation allocations are intended to follow a geometric relationship: each prior generation receives half the next generation's allocation. The owner-provided three-generation example is 20, 10 and 5 piastres, but this totals 35 piastres, not the 40-piastre pool. This mismatch is a **blocking owner decision** for the exact finite-chain formula and residual treatment; do not normalize, redistribute, or silently retain the difference without approval.
- Round generation amounts down to the nearest piastre and record residuals explicitly. Use integer minor-unit arithmetic.
- The planned Accounting Agent must calculate each beneficiary's own statement from immutable, idempotent ledger events, reconcile sales/refunds/merchant settlement/provider records, and avoid duplicate credits.
- Settlement is intended on a calendar-month cadence (month-end according to 28/29/30/31 days), with the final payout window and eligibility holds published only after reconciliation and payment-provider timing are confirmed.
- Real-money payouts remain disabled until the allocation ambiguity, qualifying-value base, refunds/chargebacks, tax/accounting treatment, legal review and licensed payment-provider requirements are resolved.

See [Commission Accounting and Monthly Settlement Policy](COMMISSION_ACCOUNTING_AND_MONTHLY_SETTLEMENT.md) for the canonical detailed policy and release gates.


**Arithmetic clarification:** On EGP 1,000, 0.60% is EGP 6.00 (600 piastres), and 0.40% is EGP 4.00 (400 piastres). The illustrative 60-piastre / 40-piastre split in the request would total EGP 1.00 and corresponds to 0.06% / 0.04%, not 0.60% / 0.40%. The documented rate percentages and EGP 6 / EGP 4 values are used as the internally consistent interpretation; confirm this before any payout implementation.

## Owner confirmation — 2026-10-19

The owner confirms that the 60/40-piastre wording was an unintended typo; the authoritative intended rates are 0.60% and 0.40% respectively. For EGP 1,000 this is EGP 6.00 (600 piastres) for SWENETR and EGP 4.00 (400 piastres) for the aggregate referral pool. Do not treat the piastre wording as a rate change.


## Owner-confirmed generation formula — 2026-10-19

The owner approved the textual rule that each later eligible generation receives twice the previous generation's allocation. For `N` eligible generations on a finite transaction chain, use weights `1:2:4:...:2^(N-1)` from the direct referrer outward, normalized to the transaction's aggregate 0.40% referral pool. Calculate with exact integer/rational arithmetic and round each generation down to the nearest piastre; record the unallocated rounding residual explicitly.

For EGP 1,000 with three eligible generations, the 400-piastre pool yields 57 piastres to the direct referrer, 114 to the next generation, and 228 to the third generation; the remaining 1 piastre is an explicit rounding residual. The old 20/10/5-piastre illustration is superseded. Unlimited tree depth means no arbitrary cap on legitimate referral relationships; each individual transaction's eligible ancestor chain is finite and its pool is normalized across that chain. No eligible referrer means no referral payout. The total referral allocation remains capped at 0.40% and the total project-plus-referral fee at 1.00%. See [Commission Accounting and Monthly Settlement Policy](COMMISSION_ACCOUNTING_AND_MONTHLY_SETTLEMENT.md).

## Owner-approved onboarding choice — optional referral or direct registration (2026-10-19)

**Approved requirement:** Registration is optional with respect to referral attribution. Every new user must be able to choose either path:

1. **Direct registration:** create an account without a referral link/code. Do not block signup, account activation, or access to otherwise available core features because the user has no referrer.
2. **Referral-link registration:** open a valid referral link and register an independent account. Show/record the referral attribution according to the published confirmation and locking rules.

Both paths must support the invitee's independent role choice (customer, merchant, or supplier), the same applicable identity/security checks, and versioned Terms/privacy flows. A referral link must not silently change the chosen role, grant workspace access, or be required to proceed. Direct signup creates no referral beneficiary/ancestor and earns no referral reward merely for registering. Referral signup also creates no reward merely for registering; any reward is tied only to a real qualifying transaction under the approved 0.60% project / maximum 0.40% aggregate referral allocation policy.

### Acceptance tests for optional registration

31. A visitor can complete direct registration when no referral parameter or code is present.
32. A valid referral link records the intended attribution without forcing the inviter's role onto the invitee.
33. An invalid, expired, or malformed referral code does not prevent direct registration; clearly explain the issue and let the user continue without referral attribution unless a published security rule requires otherwise.
34. Removing or editing an optional referral query parameter cannot grant account/workspace access or alter another user's data.
35. Direct and referred signup both enforce the same authentication, validation, privacy and Terms requirements.
36. Neither path generates a reward from signup alone.

## Owner-approved referral dashboard privacy and account separation (2026-10-19)

**Status: approved product requirements; documentation only.**

- Keep secondary/team workspace accounts separate from referral-attributed accounts. Each relationship has its own records and permissions. Neither relationship grants access to the other user's account, workspace, store, orders, or financial controls.
- The referrer dashboard may show a masked display derived from the referred user's existing real name, for example `ا**دم***د`.
- Do not store a duplicate nickname/pseudonym or create an extra account code solely for this display. Derive the masked display when preparing the response or rendering the view.
- Asterisks are visual masking, not encryption or guaranteed anonymization. The server/API must not disclose the unmasked name, email, phone, internal user ID, or direct identifiers to the referrer.
- Do not expose the referred user's products, orders, sales/transaction values, personal records, or the exact monetary commission attributed to that individual. Keep the referrer's own aggregate financial statement in a separate authenticated area.
- Display an applicable referral rate only if it is correctly computed under the approved formula; do not show a misleading fixed percentage where the allocation varies by eligible chain.
- Enforce authorization and response minimization server-side; hiding data only in the UI is insufficient. Test short and Arabic/Unicode names to ensure masking never accidentally returns the full name.
- Explain referral attribution and limited referrer-visible information in the privacy notice; do not claim masking is encryption or complete anonymization.

### Acceptance tests
31. Workspace membership and referral attribution remain separate and do not implicitly create each other.
32. A referrer cannot read a referred user's private account, contact details, workspace, orders, or financial controls.
33. The dashboard returns a masked display (e.g. `ا**دم***د`) without returning the original name in the referrer's API payload.
34. No duplicate nickname or extra account code is stored solely for masked display.
35. Referred-user transaction amounts, products, sales details, and individual monetary commission are not exposed.
36. Server-side authorization blocks direct API attempts to retrieve private fields.
37. Arabic/Unicode, short-name, and whitespace edge cases are tested.
38. Privacy text describes the limited disclosure accurately and does not call masking encryption.

No runtime implementation, schema change, production write, migration, deployment, or payout activation is included in this documentation update.


## Owner-approved restricted surplus budget account (2026-10-19)

**Status:** Owner-approved requirement for a future live-operation phase; documentation only, not implemented.

- Create a distinct ledger/account category named **“فائض ميزانية” (Surplus Budget)** for eligible surplus amounts, including documented commission-allocation rounding differences and other surplus amounts approved under future operating rules.
- At a future operational stage, the category is intended to be associated with a separate bank account. No bank account is currently connected or implied by this requirement.
- The application may support **credits/additions only**. It must not expose electronic debit, withdrawal, transfer, disbursement, spending, reallocation, or agent-initiated payment capabilities for this category.
- Actual disposition of funds is reserved to the project owner personally and must occur outside the application's electronic controls. No employee, merchant, referral participant, AI agent, automated workflow, or ordinary administrator role may gain a way to spend or move these funds through the application.
- Intended future development uses include server purchases, AI-agent subscriptions, and AI model subscriptions or usage costs, subject to the owner's separate decision.
- Keep this category outside the application's ordinary operating-budget available-to-spend totals and workflows. This product-design separation does **not** waive any legally required bookkeeping, financial statements, tax reporting, audit trail, or bank reconciliation. Required records must remain available without granting the application control over disbursement.
- Every credit must record its amount, currency, timestamp, source/category, reason, and the relevant transaction or allocation reference when available. Rounding residuals must be traceable and must not be silently reassigned.
- Any future connection to a bank, financial institution, or payment provider requires separate design and review; this requirement does not authorize a live connection, money movement, production schema change, or deployment.

### Acceptance criteria

1. The surplus category is distinct from referral balances, merchant funds, customer funds, and the ordinary operating budget.
2. The application has no debit/withdraw/transfer/pay/reallocate action for the surplus category, including through APIs, background jobs, or AI-agent tools.
3. Only permitted credit events can increase the recorded surplus balance, and each event has an auditable source and reason.
4. Rounding residuals and other surplus sources are explicitly recorded rather than silently redistributed.
5. Ordinary operating-budget totals exclude this category from available-to-spend calculations while required statutory/accounting records remain possible.
6. Documentation and UI wording make clear that the bank account is a future intention, not an existing integration.
7. No implementation, bank connection, production write, migration, or deployment is implied by this documentation entry.
