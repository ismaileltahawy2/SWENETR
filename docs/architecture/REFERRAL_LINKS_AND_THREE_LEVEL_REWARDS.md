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

## 2. Recommended reward model (proposal, not yet an approved financial commitment)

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
