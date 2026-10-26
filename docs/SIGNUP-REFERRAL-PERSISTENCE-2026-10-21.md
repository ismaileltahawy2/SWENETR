# Signup referral attribution — 2026-10-21

## Implemented on `fix/fulfillment-allocation-atomicity`

- Migration `0010_signup_referral_attributions.sql` adds a unique referral-code column to accounts, assigns codes to existing accounts, and adds an append-only-by-application signup-attribution table keyed by the newly registered account.
- Registration accepts an optional referral code. The code is normalized and resolved against the database; the submitted link-owner role is never trusted from the client.
- Account role remains selected independently. Referral signup does not qualify a commission or alter the 1% sale commission and 50% / 40% / 10% allocation.
- Account creation, initial session, own share code, and optional incoming attribution are persisted in one D1 batch.
- The registration page accepts `?ref=...` or `?referralCode=...` and also allows manual entry.
- The dashboard displays the user's share code and offers to copy a shareable registration link.

## Safety and scope boundaries

- Signup attribution records who introduced the account; it is not proof of a sale and creates no ledger earning or payout.
- The recorded owner role is a database-resolved snapshot for auditability. It does not decide the new account's role.
- The table prevents duplicate attribution for the same referred account and prevents self-referral through a database check.
- Invalid referral codes fail registration with a user-facing message. Leaving the field blank remains supported.
- This change does not yet connect signup attribution to online or direct/in-person completed-sale attribution, referral commission eligibility, reversal processing, or payout.
- The company/business-entity role remains deferred; current account roles are customer, merchant, and supplier.
- No production migration, deployment, merge, or payment has been performed.

## Verification

The first full HTTP verification run exposed a test-harness gap: the isolated migration script only applied `000*.sql`, so it skipped migration `0010` and then failed when runtime code selected `users.referral_code`. The migration runner now applies all four-digit numbered migrations and explicitly asserts the referral column, attribution table, and unique-code index exist before proceeding. The next CI run must confirm this correction; the earlier failure is not treated as a successful test.

GitHub Actions verification was triggered by these commits. The latest result must be checked on the final commit before this work is considered verified. The live Higgsfield login issue is a separate deployment/runtime issue and is not claimed as fixed by this change.


## Follow-up test coverage added — 2026-10-21

- Isolated D1 atomicity test now creates a referral owner with a database-stored share code, attaches that resolved owner ID and code to an order, fulfills the order, and asserts the commission allocation retains the owner ID.
- The same test asserts the 40% referral share stays in a review reserve and does not become budget surplus while entitlement rules remain unresolved.
- A cancellation scenario reserves one inventory unit, cancels a referral-attributed pending order, and asserts stock is restored exactly once, order commission status is cancelled, and no commission allocation, referral reserve, or budget-surplus entry is created.
- These are committed test changes, not a claim that the new CI run has passed. Verify the latest branch-head workflow before treating the added coverage as green.


## Additional hardening — 2026-10-21

- Checkout now rejects a calculated order total unless it is a non-negative safe integer in minor currency units. This prevents an order from being accepted with an amount that the exact-integer commission ledger cannot represent safely.
- The isolated migration test now exercises immutability for both `orders.referral_user_id` and `orders.referral_code`, not just the owner ID.
- Latest code commits: `121dea5` (referral-code immutability assertion), `4c16010` (safe integer checkout total guard).
- CI status for these new commits has not yet been confirmed; no claim of a passing run is made.

## Verification update — 2026-10-21

- GitHub Actions run [39525209276](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39525209276) completed successfully on the branch under test.
- Confirmed green steps: UI/adaptation contracts, TypeScript typecheck, automated tests, isolated D1 migration smoke test, Cloudflare Worker bundle, generated TanStack server-function transport inspection, built Worker HTTP smoke test against disposable D1, unauthenticated server-function mutation over real HTTP, and production bundle build.
- This verifies the tested branch snapshot only. It does not prove the live Higgsfield deployment/login loop is fixed, and it does not mean referral commission eligibility, generation-tree attribution, merchant reroute attribution, reversals, or payouts are fully integrated. No production migration, deployment, merge, or payment has been performed.
