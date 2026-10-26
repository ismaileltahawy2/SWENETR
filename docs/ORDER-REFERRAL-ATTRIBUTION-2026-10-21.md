# Order referral attribution — 2026-10-21

## Added on the working branch

- Migration `0011_order_referral_owner.sql` adds `orders.referral_user_id`, backfills it only when an old order's code matches an account-owned code, indexes it, and prevents silent edits to referral attribution.
- Checkout normalizes an optional order referral code, resolves it to the real account in the database, and rejects a non-empty code that does not exist. The client cannot submit a claimant user ID or role.
- The order stores both the normalized owner code snapshot and resolved account ID.
- Fulfillment copies that resolved account ID into the immutable commission allocation record.
- A resolved claimant's 40% referral bucket is held with reason `held_for_review` until the actual mechanism eligibility is proven. An order with no resolved claimant follows the current unclaimed-share policy. No payout is created by this change.
- Added schema tests for the full migration sequence, owner resolution, and immutability of the order's referral code/owner attribution.

## Important limits

- This does not yet prove generation-tree entitlement or merchant reroute entitlement. It records the actual account behind the submitted code, then holds the referral share pending review.
- The two mechanisms' combined 40% split (20% + 20% when both qualify) remains the approved policy; this change does not mark either mechanism eligible.
- Direct/in-person transactions are not yet represented by an equivalent verified transaction flow.
- All changes remain on the draft working branch. No production migration, deployment, merge, or payout has occurred.
